import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import {
  OnpremInstallerService,
  TrialLicenseIssued,
  TrialLicenseRecord,
} from '../../shared/services/contracts/onprem-installer.service';

const esc = (t: unknown) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const dia = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const codigo = (c: string) => (c || '').match(/.{1,4}/g)?.join('-') || c;

function errorText(e: any): string {
  const m = e?.error?.message;
  return (Array.isArray(m) ? m.join(' ') : m) || e?.message || 'No se pudo emitir la licencia de prueba.';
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

function historyHtml(rows: TrialLicenseRecord[]): string {
  if (!rows.length) return '<p class="text-muted small mb-0">Aún no se han emitido licencias de prueba.</p>';
  const body = rows
    .map((t) => `<tr><td>${esc(dia(t.createdAt))}</td><td>${esc(t.customerName)}<br><span class="text-muted">${esc(t.documentNumber)}</span></td><td><code>${esc(codigo(t.installationCode))}</code></td><td>${esc(dia(t.validUntil))}</td></tr>`)
    .join('');
  return `<p class="small fw-semibold mb-1">Últimas emitidas</p><table class="table table-sm small mb-0"><thead><tr><th>Emitida</th><th>Cliente</th><th>Instalación</th><th>Vence</th></tr></thead><tbody>${body}</tbody></table>`;
}

/**
 * Licencia de prueba de InOut en sitio para un cliente nuevo: 30 días, todas
 * las funciones, amarrada al código de su instalación. Authoriza solo emite
 * una por documento del cliente y una por instalación.
 */
export async function openTrialLicenseDialog(service: OnpremInstallerService): Promise<void> {
  let history: TrialLicenseRecord[] = [];
  try {
    history = await firstValueFrom(service.trials());
  } catch {
    /* el historial es informativo */
  }

  const form = await Swal.fire({
    title: 'Licencia de prueba · InOut en sitio',
    width: 680,
    html: `
      <div class="text-start">
        <p class="small mb-2">30 días con todas las funciones, solo para la instalación del código indicado.
        Se emite <strong>una sola</strong> por cliente (documento) y una por instalación.</p>
        <label class="form-label small mb-1" for="tr-code">Código de la instalación</label>
        <input id="tr-code" class="form-control form-control-sm mb-1 text-uppercase" placeholder="7K2M-QX9D-4HVA-R8TN" maxlength="24" autocomplete="off">
        <p class="small text-muted mb-2">Lo muestran <code>instalar.sh</code>, <code>sh scripts/licencia.sh</code> o la pantalla Licencia de InOut.</p>
        <label class="form-label small mb-1" for="tr-doc">NIT o documento del cliente (sin dígito de verificación)</label>
        <input id="tr-doc" class="form-control form-control-sm mb-2" placeholder="900123456" maxlength="30" autocomplete="off">
        <label class="form-label small mb-1" for="tr-name">Nombre o razón social</label>
        <input id="tr-name" class="form-control form-control-sm mb-2" maxlength="200" autocomplete="off">
        <label class="form-label small mb-1" for="tr-mail">Correo de contacto (opcional)</label>
        <input id="tr-mail" type="email" class="form-control form-control-sm mb-2" maxlength="255" autocomplete="off">
        <hr>${historyHtml(history)}
      </div>`,
    showCancelButton: true,
    confirmButtonText: 'Emitir licencia de prueba',
    cancelButtonText: 'Cancelar',
    focusConfirm: false,
    preConfirm: async () => {
      const val = (id: string) => ((document.getElementById(id) as HTMLInputElement).value || '').trim();
      const body = { installationCode: val('tr-code'), documentNumber: val('tr-doc'), customerName: val('tr-name'), email: val('tr-mail') || undefined };
      if (!body.installationCode || !body.documentNumber || !body.customerName) {
        Swal.showValidationMessage('Completa el código de la instalación, el documento y el nombre del cliente.');
        return false;
      }
      try {
        return await firstValueFrom(service.issueTrial(body));
      } catch (e) {
        Swal.showValidationMessage(errorText(e));
        return false;
      }
    },
  });
  if (!form.isConfirmed || !form.value) return;

  const r = form.value as TrialLicenseIssued;
  downloadText(r.fileName, r.content);
  await Swal.fire({
    icon: 'success',
    title: 'Licencia de prueba emitida',
    html: `<div class="text-start small">
      <p>Se descargó <strong>${esc(r.fileName)}</strong>.</p>
      <p class="mb-1">Cliente: <strong>${esc(r.license.customerName)}</strong></p>
      <p class="mb-1">Instalación: <code>${esc(r.license.installationCode)}</code></p>
      <p>Vence el ${esc(dia(r.license.validUntil))}.</p>
      <p class="text-muted mb-0">Se instala en el servidor del cliente con <code>sh scripts/licencia.sh archivo.lic</code>
      o en InOut › Licencia. Solo funciona en esa instalación.</p>
    </div>`,
    confirmButtonText: 'Cerrar',
  });
}
