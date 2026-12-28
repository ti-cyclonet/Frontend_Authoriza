import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import {
  OnpremInstallerService,
  TrialInstallerDelivery,
  TrialLicenseIssued,
  TrialLicenseRecord,
} from '../../shared/services/contracts/onprem-installer.service';

/** Estilos en src/styles.css (bloque «InOut en sitio», prefijo op-). */

export const esc = (t: unknown) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const dia = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export const codigo = (c: string) => (c || '').match(/.{1,4}/g)?.join('-') || c;

export function errorText(e: any, fallback = 'No se pudo completar la operación.'): string {
  const m = e?.error?.message;
  return (Array.isArray(m) ? m.join(' ') : m) || e?.message || fallback;
}

export function downloadText(fileName: string, content: string) {
  const blob = new Blob([content], { type: 'application/octet-stream' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Icono de bootstrap-icons (el sprite de la app). */
export const ico = (name: string) => `<svg class="op-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="./assets/icons/bootstrap-icons.svg#${name}"/></svg>`;

/** Encabezado de color de las ventanas de InOut en sitio. */
export const opHeader = (kicker: string, title: string, sub = '') => `
  <div class="op-head">
    <div class="op-head-kicker">${ico('hdd-network')} ${esc(kicker)}</div>
    <div class="op-head-title">${esc(title)}</div>
    ${sub ? `<div class="op-head-sub">${sub}</div>` : ''}
  </div>`;

function historyHtml(rows: TrialLicenseRecord[]): string {
  if (!rows.length) {
    return `<div class="op-empty">${ico('inbox')} Aún no se han emitido licencias de prueba.</div>`;
  }
  const hoy = Date.now();
  const items = rows
    .map((t) => {
      const vigente = new Date(t.validUntil).getTime() > hoy;
      return `<li>
        <div class="op-hist-main"><strong>${esc(t.customerName)}</strong><span>${esc(t.documentNumber)} · <code>${esc(codigo(t.installationCode))}</code></span></div>
        <div class="op-hist-meta"><span class="op-chip ${vigente ? 'op-chip-ok' : 'op-chip-off'}">${vigente ? 'Vigente' : 'Vencida'} · ${esc(dia(t.validUntil))}</span><small>Emitida ${esc(dia(t.createdAt))}</small></div>
      </li>`;
    })
    .join('');
  return `<ul class="op-hist">${items}</ul>`;
}

/** Enlace generado sin correo (botón manual o si el correo falló): para copiarlo y enviarlo a mano. */
export async function showInstallerLink(d: TrialInstallerDelivery, aviso = ''): Promise<void> {
  const mb = (d.bytes / 1024 / 1024).toFixed(0);
  const vence = new Date(d.urlExpiresAt).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
  const res = await Swal.fire({
    width: 640,
    customClass: { popup: 'op-popup', confirmButton: 'op-btn op-btn-primary', cancelButton: 'op-btn op-btn-ghost' },
    buttonsStyling: false,
    html: `${opHeader('Instalador generado', `InOut en sitio ${d.version}`, `${esc(mb)} MB · el enlace vence el <strong>${esc(vence)}</strong>`)}
      <div class="op-body">
        ${aviso ? `<div class="op-alert op-alert-warn">${ico('exclamation-triangle-fill')} ${aviso}</div>` : ''}
        <label class="op-label">Enlace de descarga</label>
        <div class="op-copy"><input class="op-input" readonly value="${esc(d.url)}" onclick="this.select()"></div>
        ${d.signatureUrl ? `<a class="op-link" href="${esc(d.signatureUrl)}" target="_blank" rel="noopener">${ico('patch-check')} Firma del paquete (${esc(d.fileName)}.firma)</a>` : ''}
        <p class="op-help">Envíalo al cliente con el instructivo. Al terminar <code>instalar.sh</code> te enviará el
        <strong>código de la instalación</strong> para emitir su licencia.</p>
        <p class="op-hash">SHA-256 <code>${esc(d.sha256)}</code></p>
      </div>`,
    showCancelButton: true,
    confirmButtonText: 'Copiar enlace',
    cancelButtonText: 'Cerrar',
  });
  if (res.isConfirmed) {
    await navigator.clipboard?.writeText(d.url).catch(() => undefined);
    await Swal.fire({ icon: 'success', title: 'Enlace copiado', timer: 1400, showConfirmButton: false });
  }
}

export interface TrialPrefill {
  documentNumber?: string;
  customerName?: string;
  email?: string;
  /** Abre directo en la licencia (el cliente ya instaló). */
  focusLicense?: boolean;
}

/**
 * Licencia de prueba de InOut en sitio para un cliente nuevo: 30 días, todas
 * las funciones, amarrada al código de su instalación. Authoriza solo emite
 * una por documento del cliente y una por instalación. Devuelve true si
 * emitió la licencia o generó el enlace.
 */
export async function openTrialLicenseDialog(service: OnpremInstallerService, prefill: TrialPrefill = {}): Promise<boolean> {
  let history: TrialLicenseRecord[] = [];
  try {
    history = await firstValueFrom(service.trials());
  } catch {
    /* el historial es informativo */
  }

  const v = (s?: string) => esc(s || '');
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
      ${opHeader('InOut en sitio', 'Licencia de prueba', '30 días con todas las funciones · una por cliente y una por instalación')}
      <div class="op-body">
        <section class="op-card">
          <div class="op-card-title">${ico('building')} Cliente</div>
          <div class="op-grid">
            <div class="op-field op-span-2">
              <label class="op-label" for="tr-name">Nombre o razón social</label>
              <input id="tr-name" class="op-input" maxlength="200" autocomplete="off" value="${v(prefill.customerName)}" placeholder="Clínica del Norte S.A.S.">
            </div>
            <div class="op-field">
              <label class="op-label" for="tr-doc">NIT o documento <small>sin dígito de verificación</small></label>
              <input id="tr-doc" class="op-input" maxlength="30" autocomplete="off" inputmode="numeric" value="${v(prefill.documentNumber)}" placeholder="900123456">
            </div>
            <div class="op-field">
              <label class="op-label" for="tr-mail">Correo <small>opcional</small></label>
              <input id="tr-mail" type="email" class="op-input" maxlength="255" autocomplete="off" value="${v(prefill.email)}" placeholder="sistemas@empresa.com">
            </div>
          </div>
        </section>

        <div class="op-steps">
          <section class="op-step ${prefill.focusLicense ? '' : 'op-step-active'}">
            <div class="op-step-num">1</div>
            <div class="op-step-body">
              <div class="op-step-title">Instalador</div>
              <p class="op-help">¿Aún no ha instalado? Genera el enlace de descarga (vence en 24 a 48 horas) con <strong>Enviar solo el instalador</strong>.</p>
            </div>
          </section>
          <section class="op-step ${prefill.focusLicense ? 'op-step-active' : ''}">
            <div class="op-step-num">2</div>
            <div class="op-step-body">
              <div class="op-step-title">Licencia</div>
              <label class="op-label" for="tr-code">Código de la instalación</label>
              <input id="tr-code" class="op-input op-input-code" placeholder="7K2M-QX9D-4HVA-R8TN" maxlength="24" autocomplete="off">
              <p class="op-help">Lo muestran <code>instalar.sh</code>, <code>sh scripts/licencia.sh</code> o la pantalla Licencia de InOut.</p>
            </div>
          </section>
        </div>

        <details class="op-details" ${history.length ? '' : 'open'}>
          <summary>${ico('clock-history')} Últimas licencias de prueba <span class="op-count">${history.length}</span></summary>
          ${historyHtml(history)}
        </details>
      </div>`,
    showCancelButton: true,
    showDenyButton: true,
    confirmButtonText: `${ico('key-fill')} Emitir licencia de prueba`,
    denyButtonText: `${ico('cloud-arrow-down')} Enviar solo el instalador`,
    cancelButtonText: 'Cancelar',
    reverseButtons: false,
    focusConfirm: false,
    didOpen: () => {
      const id = prefill.focusLicense ? 'tr-code' : prefill.customerName ? 'tr-code' : 'tr-name';
      (document.getElementById(id) as HTMLInputElement | null)?.focus();
    },
    preDeny: async () => {
      const val = (id: string) => ((document.getElementById(id) as HTMLInputElement).value || '').trim();
      const body = { documentNumber: val('tr-doc'), customerName: val('tr-name'), email: val('tr-mail') || undefined };
      if (!body.documentNumber || !body.customerName) {
        Swal.showValidationMessage('Para el instalador completa el nombre y el documento del cliente.');
        return false;
      }
      try {
        return await firstValueFrom(service.trialInstaller(body));
      } catch (e) {
        Swal.showValidationMessage(errorText(e, 'No se pudo generar el enlace del instalador.'));
        return false;
      }
    },
    preConfirm: async () => {
      const val = (id: string) => ((document.getElementById(id) as HTMLInputElement).value || '').trim();
      const body = { installationCode: val('tr-code'), documentNumber: val('tr-doc'), customerName: val('tr-name'), email: val('tr-mail') || undefined };
      if (!body.installationCode || !body.documentNumber || !body.customerName) {
        Swal.showValidationMessage('Completa el nombre, el documento y el código de la instalación.');
        return false;
      }
      try {
        return await firstValueFrom(service.issueTrial(body));
      } catch (e) {
        Swal.showValidationMessage(errorText(e, 'No se pudo emitir la licencia de prueba.'));
        return false;
      }
    },
  });
  if (form.isDenied && form.value) {
    await showInstallerLink(form.value as TrialInstallerDelivery);
    return true;
  }
  if (!form.isConfirmed || !form.value) return false;

  const r = form.value as TrialLicenseIssued;
  downloadText(r.fileName, r.content);
  await Swal.fire({
    width: 560,
    customClass: { popup: 'op-popup', confirmButton: 'op-btn op-btn-primary' },
    buttonsStyling: false,
    html: `${opHeader('Licencia de prueba emitida', r.license.customerName, `Vence el <strong>${esc(dia(r.license.validUntil))}</strong>`)}
      <div class="op-body">
        <div class="op-alert op-alert-ok">${ico('check-circle-fill')} Se descargó <strong>${esc(r.fileName)}</strong>.</div>
        <dl class="op-dl">
          <dt>Instalación</dt><dd><code>${esc(r.license.installationCode)}</code></dd>
          <dt>Vigencia</dt><dd>30 días, todas las funciones</dd>
        </dl>
        <p class="op-help">Envíasela al cliente. Se instala en InOut › Licencia o con <code>sh scripts/licencia.sh archivo.lic</code>,
        y solo funciona en esa instalación.</p>
      </div>`,
    confirmButtonText: 'Listo',
  });
  return true;
}
