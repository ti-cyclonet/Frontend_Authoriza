import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { Contract } from '../../shared/model/contract.model';
import {
  InstallerDeliverBody,
  InstallerDelivery,
  InstallerStatus,
  OnpremInstallerService,
} from '../../shared/services/contracts/onprem-installer.service';
import { codigo, dia, downloadText, errorText, esc, ico, opHeader } from './onprem-trial-dialog';

const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });

const mb = (bytes: number) => `${Math.round((bytes || 0) / 1048576)} MB`;

/** Código comparable, igual que en el servidor: sin guiones, O→0 e I/L→1. */
export const normalizeCode = (c: string) =>
  String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

/** El código escrito es de un servidor distinto al autorizado en el contrato. */
export const isServerChange = (saved: string | null, typed: string) =>
  !!saved && !!normalizeCode(typed) && normalizeCode(saved) !== normalizeCode(typed);

/** Solo los contratos de InOut activos pueden recibir el instalador en sitio. */
export function canOfferInstaller(c: Contract | null): boolean {
  return !!c && c.status === 'ACTIVE' && String(c.package?.targetApplication || '').toLowerCase() === 'inout';
}

function historyHtml(st: InstallerStatus): string {
  if (!st.history?.length) return `<div class="op-empty">${ico('inbox')} Este contrato aún no ha recibido instaladores.</div>`;
  const items = st.history
    .slice(0, 5)
    .map((h) => {
      const licencia = h.licenseValidUntil
        ? `<span class="op-chip op-chip-ok">Licencia hasta ${esc(dia(h.licenseValidUntil))}</span>`
        : '<span class="op-chip op-chip-off">Solo instalador</span>';
      return `<li>
        <div class="op-hist-main"><strong>Versión ${esc(h.version)}</strong><span>${h.installationCode ? `<code>${esc(codigo(h.installationCode))}</code> · ` : ''}${esc(h.requestedBy || '—')}</span></div>
        <div class="op-hist-meta">${licencia}<small>${esc(dia(h.createdAt))}</small></div>
      </li>`;
    })
    .join('');
  return `<ul class="op-hist">${items}</ul>`;
}

/**
 * Instalador y licencia de un contrato de InOut en sitio (activo y al día).
 * Son dos pasos: primero se entrega el instalador y, cuando el cliente tiene el
 * código de su servidor, se emite la licencia, que solo sirve en ese servidor.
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
    .map((v) => `<option value="${esc(v.version)}"${v.version === st.latest ? ' selected' : ''}>${esc(v.version)} · ${esc(dia(v.fecha))}${v.version === st.latest ? ' (última)' : ''}</option>`)
    .join('');
  const notes = Object.fromEntries(st.versions.map((v) => [v.version, v.notas || 'Sin notas.']));
  const saved = st.installationCode;
  const val = (id: string) => ((document.getElementById(id) as HTMLInputElement | HTMLSelectElement).value || '').trim();

  const deliver = async (body: InstallerDeliverBody): Promise<InstallerDelivery | false> => {
    try {
      return await firstValueFrom(service.deliver(contract.id, { version: val('inst-version'), ...body }));
    } catch (e) {
      Swal.showValidationMessage(esc(errorText(e)));
      return false;
    }
  };

  const form = await Swal.fire({
    width: 720,
    customClass: {
      popup: 'op-popup',
      confirmButton: 'op-btn op-btn-primary',
      denyButton: 'op-btn op-btn-outline',
      cancelButton: 'op-btn op-btn-ghost',
      actions: 'op-actions',
    },
    buttonsStyling: false,
    html: `
      ${opHeader('InOut en sitio', 'Instalador y licencia', `Contrato <strong>${esc(st.contractCode)}</strong> · activo y al día`)}
      <div class="op-body">
        <div class="op-steps">
          <section class="op-step ${saved ? '' : 'op-step-active'}">
            <div class="op-step-num">1</div>
            <div class="op-step-body">
              <div class="op-step-title">Instalador</div>
              <label class="op-label" for="inst-version">Versión</label>
              <select id="inst-version" class="op-input">${options}</select>
              <p id="inst-notas" class="op-help" style="white-space:pre-wrap;max-height:6rem;overflow:auto">${esc(notes[st.latest || ''] || 'Sin notas.')}</p>
              <p class="op-help">¿Aún no ha instalado? Usa <strong>Solo el instalador</strong>. El enlace vence en ${esc(st.urlHours)} horas.</p>
            </div>
          </section>
          <section class="op-step ${saved ? 'op-step-active' : ''}">
            <div class="op-step-num">2</div>
            <div class="op-step-body">
              <div class="op-step-title">Licencia</div>
              <label class="op-label" for="inst-code">Código de la instalación</label>
              <input id="inst-code" class="op-input op-input-code" placeholder="7K2M-QX9D-4HVA-R8TN" maxlength="24" autocomplete="off" value="${esc(saved || '')}">
              <p class="op-help">${saved ? 'Servidor autorizado en este contrato.' : 'Lo muestran <code>instalar.sh</code>, <code>sh scripts/licencia.sh</code> o la pantalla Licencia de InOut.'} La licencia solo funciona en ese servidor.</p>
              <div id="inst-cambio" hidden>
                <label class="op-alert op-alert-warn"><input id="inst-cambio-ok" type="checkbox"><span>El cliente cambió de servidor. La licencia anterior sigue funcionando en <code>${esc(saved || '')}</code> hasta que venza.</span></label>
              </div>
              <label class="op-label" for="inst-hasta">Válida hasta</label>
              <input id="inst-hasta" type="date" class="op-input" value="${esc(st.suggestedValidUntil || '')}">
              <p class="op-help">${st.suggestedValidUntil ? 'Sugerido: fin del último periodo pagado.' : 'Sin periodo pagado vigente: indica la fecha.'}</p>
            </div>
          </section>
        </div>
        <details class="op-details" ${st.history.length ? '' : 'open'}>
          <summary>${ico('clock-history')} Últimas entregas <span class="op-count">${st.history.length}</span></summary>
          ${historyHtml(st)}
        </details>
      </div>`,
    showCancelButton: true,
    showDenyButton: true,
    confirmButtonText: `${ico('key-fill')} Emitir licencia`,
    denyButtonText: `${ico('cloud-arrow-down')} Solo el instalador`,
    cancelButtonText: 'Cancelar',
    focusConfirm: false,
    didOpen: () => {
      const sel = document.getElementById('inst-version') as HTMLSelectElement;
      sel.addEventListener('change', () => (document.getElementById('inst-notas')!.textContent = notes[sel.value]));
      const code = document.getElementById('inst-code') as HTMLInputElement;
      code.addEventListener('input', () => {
        document.getElementById('inst-cambio')!.hidden = !isServerChange(saved, code.value);
        (document.getElementById('inst-cambio-ok') as HTMLInputElement).checked = false;
      });
    },
    preDeny: () => deliver({}),
    preConfirm: async () => {
      const installationCode = val('inst-code');
      const validUntil = val('inst-hasta');
      if (!installationCode) {
        Swal.showValidationMessage('Escribe el código de la instalación. Si el cliente aún no ha instalado, usa «Solo el instalador».');
        return false;
      }
      if (!validUntil) {
        Swal.showValidationMessage('Indica hasta cuándo vale la licencia.');
        return false;
      }
      const changeInstallation = isServerChange(saved, installationCode);
      if (changeInstallation && !(document.getElementById('inst-cambio-ok') as HTMLInputElement).checked) {
        Swal.showValidationMessage('Confirma que el cliente cambió de servidor.');
        return false;
      }
      return deliver({ validUntil, installationCode, ...(changeInstallation ? { changeInstallation } : {}) });
    },
  });
  if (form.isDismissed || !form.value) return;

  const r = form.value as InstallerDelivery;
  if (r.license) downloadText(r.license.fileName, r.license.content);
  const licencia = r.license
    ? `<div class="op-alert op-alert-ok">${ico('check-circle-fill')} Se descargó <strong>${esc(r.license.fileName)}</strong>.</div>
       <dl class="op-dl">
         <dt>Instalación</dt><dd><code>${esc(r.license.installationCode)}</code></dd>
         <dt>Vigencia</dt><dd>Hasta el ${esc(dia(r.license.validUntil))}</dd>
       </dl>
       <p class="op-help">Envíasela al cliente. Se instala en InOut › Licencia o con <code>sh scripts/licencia.sh archivo.lic</code>.</p>`
    : `<p class="op-help">Envía el enlace al cliente. Al terminar <code>instalar.sh</code> verá el <strong>código de la instalación</strong>: con él vuelves aquí y emites su licencia.</p>`;
  await Swal.fire({
    width: 640,
    customClass: { popup: 'op-popup', confirmButton: 'op-btn op-btn-primary' },
    buttonsStyling: false,
    html: `${opHeader(r.license ? 'Licencia emitida' : 'Instalador generado', `InOut en sitio ${r.version}`, `Contrato <strong>${esc(st.contractCode)}</strong>`)}
      <div class="op-body">
        ${licencia}
        <label class="op-label" for="inst-url">Enlace del instalador <small>${esc(mb(r.bytes))} · vence el ${esc(fechaHora(r.urlExpiresAt))}</small></label>
        <div class="op-copy"><input id="inst-url" class="op-input" readonly value="${esc(r.url)}" onclick="this.select()"></div>
        <a class="op-link" href="${esc(r.url)}" target="_blank" rel="noopener">${ico('cloud-arrow-down')} Descargar ${esc(r.fileName)}</a>
        ${r.signatureUrl ? `<a class="op-link" href="${esc(r.signatureUrl)}" target="_blank" rel="noopener">${ico('patch-check')} Firma del paquete</a>` : ''}
        <p class="op-help">Cualquiera con el enlace puede descargar mientras esté vigente.</p>
        <p class="op-hash">SHA-256 <code>${esc(r.sha256)}</code></p>
      </div>`,
    confirmButtonText: 'Listo',
  });
}
