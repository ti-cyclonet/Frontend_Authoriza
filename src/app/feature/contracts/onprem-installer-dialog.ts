import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { Contract } from '../../shared/model/contract.model';
import {
  InstallerDelivery,
  InstallerStatus,
  OnpremInstallerService,
} from '../../shared/services/contracts/onprem-installer.service';

const esc = (t: unknown) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const fecha = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

const mb = (bytes: number) => `${Math.round((bytes || 0) / 1048576)} MB`;

/** Solo los contratos de InOut activos pueden recibir el instalador en sitio. */
export function canOfferInstaller(c: Contract | null): boolean {
  return !!c && c.status === 'ACTIVE' && String(c.package?.targetApplication || '').toLowerCase() === 'inout';
}

function historyHtml(st: InstallerStatus): string {
  if (!st.history?.length) return '<p class="text-muted small mb-0">Este contrato aún no ha recibido instaladores.</p>';
  const rows = st.history
    .slice(0, 5)
    .map((h) => `<tr><td>${esc(fecha(h.createdAt))}</td><td>${esc(h.version)}</td><td>${esc(h.requestedBy || '—')}</td><td>${esc(fecha(h.licenseValidUntil).split(',')[0])}</td></tr>`)
    .join('');
  return `<table class="table table-sm small mb-0"><thead><tr><th>Entregado</th><th>Versión</th><th>Por</th><th>Licencia hasta</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function errorText(e: any): string {
  return e?.error?.message || e?.message || 'No se pudo completar la operación.';
}

function downloadText(fileName: string, content: string) {
  const blob = new Blob([content], { type: 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * "Descargar instalador" de un contrato de InOut en sitio: muestra si se puede
 * entregar (activo y al día), deja elegir versión y vigencia de la licencia, y
 * entrega el enlace firmado (vence en 24–48 h) más el archivo .lic.
 */
export async function openInstallerDialog(contract: Contract, service: OnpremInstallerService): Promise<void> {
  let st: InstallerStatus;
  try {
    st = await firstValueFrom(service.status(contract.id));
  } catch (e) {
    await Swal.fire({ icon: 'error', title: 'Instalador en sitio', text: errorText(e) });
    return;
  }

  if (!st.available) {
    await Swal.fire({
      icon: 'warning',
      title: 'No se puede entregar el instalador',
      html: `<p>${esc(st.reason)}</p><hr><div class="text-start">${historyHtml(st)}</div>`,
      width: 640,
    });
    return;
  }

  const options = st.versions
    .map((v) => `<option value="${esc(v.version)}"${v.version === st.latest ? ' selected' : ''}>${esc(v.version)} · ${esc(fecha(v.fecha).split(',')[0])}${v.version === st.latest ? ' (última)' : ''}</option>`)
    .join('');
  const notes = Object.fromEntries(st.versions.map((v) => [v.version, v.notas || '']));

  const form = await Swal.fire({
    title: 'Descargar instalador de InOut en sitio',
    width: 640,
    html: `
      <div class="text-start">
        <p class="small mb-2">Contrato <strong>${esc(st.contractCode)}</strong> · activo y al día.</p>
        <label class="form-label small mb-1" for="inst-version">Versión</label>
        <select id="inst-version" class="form-select form-select-sm mb-2">${options}</select>
        <pre id="inst-notas" class="small bg-light p-2 rounded" style="white-space:pre-wrap;max-height:8rem;overflow:auto">${esc(notes[st.latest || ''] || 'Sin notas.')}</pre>
        <label class="form-label small mb-1" for="inst-hasta">Licencia válida hasta</label>
        <input id="inst-hasta" type="date" class="form-control form-control-sm mb-1" value="${esc(st.suggestedValidUntil || '')}">
        <p class="small text-muted mb-2">${st.suggestedValidUntil ? 'Sugerido: fin del último periodo pagado.' : 'Sin periodo pagado vigente: indica la fecha.'} Se genera un archivo .lic con el plan del contrato.</p>
        <p class="small text-muted mb-2">El enlace de descarga vence en ${esc(st.urlHours)} horas y la entrega queda registrada.</p>
        <hr>${historyHtml(st)}
      </div>`,
    showCancelButton: true,
    confirmButtonText: 'Generar enlace y licencia',
    cancelButtonText: 'Cancelar',
    didOpen: () => {
      const sel = document.getElementById('inst-version') as HTMLSelectElement;
      const pre = document.getElementById('inst-notas')!;
      sel.addEventListener('change', () => (pre.textContent = notes[sel.value] || 'Sin notas.'));
    },
    preConfirm: async () => {
      const version = (document.getElementById('inst-version') as HTMLSelectElement).value;
      const validUntil = (document.getElementById('inst-hasta') as HTMLInputElement).value;
      if (!validUntil) {
        Swal.showValidationMessage('Indica hasta cuándo vale la licencia.');
        return false;
      }
      try {
        return await firstValueFrom(service.deliver(contract.id, { version, validUntil }));
      } catch (e) {
        Swal.showValidationMessage(errorText(e));
        return false;
      }
    },
  });
  if (!form.isConfirmed || !form.value) return;

  const r = form.value as InstallerDelivery;
  downloadText(r.license.fileName, r.license.content);
  await Swal.fire({
    icon: 'success',
    title: `Instalador ${esc(r.version)} listo`,
    width: 680,
    html: `
      <div class="text-start small">
        <p>Se descargó la licencia <strong>${esc(r.license.fileName)}</strong> (válida hasta ${esc(fecha(r.license.validUntil).split(',')[0])}).</p>
        <p class="mb-1"><a class="btn btn-primary btn-sm" href="${esc(r.url)}" target="_blank" rel="noopener">Descargar ${esc(r.fileName)} (${esc(mb(r.bytes))})</a>
        ${r.signatureUrl ? `<a class="btn btn-outline-secondary btn-sm ms-1" href="${esc(r.signatureUrl)}" target="_blank" rel="noopener">Firma (.firma)</a>` : ''}</p>
        <p class="text-muted">El enlace vence el ${esc(fecha(r.urlExpiresAt))}. No lo compartas: cualquiera con el enlace puede descargar mientras esté vigente.</p>
        <p class="mb-1">SHA-256 para comprobar el archivo:</p>
        <code style="word-break:break-all">${esc(r.sha256)}</code>
        <p class="text-muted mt-2 mb-0">Instalación: ver INSTALACION.md dentro del paquete.</p>
      </div>`,
    confirmButtonText: 'Cerrar',
  });
}
