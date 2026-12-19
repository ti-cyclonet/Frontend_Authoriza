import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { OnpremInstallerService, OnpremRequest, OnpremSendResult } from '../../shared/services/contracts/onprem-installer.service';
import { dia, errorText, esc, ico, opHeader, showInstallerLink } from './onprem-trial-dialog';

/** Nota sugerida al inicio del correo (el administrador la puede cambiar). */
function defaultNote(r: OnpremRequest): string {
  const name = r.customerName.trim().replace(/\.+$/, '');
  return `Recibimos tu solicitud para probar InOut en el servidor de ${name}. Tu prueba es de 30 días con todas las funciones.`;
}

/**
 * Enviar el instalador a una solicitud de «InOut en mi servidor»: datos del
 * cliente precargados, correo con plantilla e instructivo adjunto, y vista
 * previa del correo tal como le llega. Devuelve true si se envió.
 */
export async function openSendInstallerDialog(service: OnpremInstallerService, r: OnpremRequest): Promise<boolean> {
  let timer: any;
  const refreshPreview = async () => {
    const frame = document.getElementById('op-preview') as HTMLIFrameElement | null;
    const box = document.getElementById('op-preview-box');
    if (!frame) return;
    box?.classList.add('op-loading');
    try {
      const p = await firstValueFrom(service.previewRequestEmail(r.id, { note: val('op-note'), email: val('op-to') }));
      frame.srcdoc = p.html;
      const subj = document.getElementById('op-subject');
      if (subj) subj.textContent = p.subject;
      const att = document.getElementById('op-attachments');
      if (att) {
        att.innerHTML = p.attachments.length
          ? p.attachments.map((a) => `<span class="op-attach">${ico('file-earmark-pdf-fill')} ${esc(a)}</span>`).join('')
          : `<span class="op-attach op-attach-missing">${ico('exclamation-triangle')} Sin instructivo en el servidor: el correo sale sin adjunto</span>`;
      }
    } catch (e) {
      frame.srcdoc = `<p style="font:14px Arial;color:#b91c1c;padding:16px">${esc(errorText(e, 'No se pudo armar la vista previa.'))}</p>`;
    } finally {
      box?.classList.remove('op-loading');
    }
  };
  const val = (id: string) => ((document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value || '').trim();

  const yaEnviado = r.status === 'INSTALLER_SENT';
  const res = await Swal.fire({
    width: 1040,
    customClass: {
      popup: 'op-popup op-popup-wide',
      confirmButton: 'op-btn op-btn-primary',
      cancelButton: 'op-btn op-btn-ghost',
      actions: 'op-actions',
    },
    buttonsStyling: false,
    html: `
      ${opHeader(yaEnviado ? 'Reenviar instalador' : 'Enviar instalador', r.customerName, `NIT ${esc(r.documentNumber)} · solicitud del ${esc(dia(r.createdAt))}`)}
      <div class="op-body op-send">
        <div class="op-send-form">
          ${r.trialUsed ? `<div class="op-alert op-alert-warn">${ico('exclamation-triangle-fill')} Este NIT ya usó su prueba (vence ${esc(dia(r.trialValidUntil))}). Si ya contrató, entrégale el instalador desde su contrato.</div>` : ''}
          ${yaEnviado ? `<div class="op-alert op-alert-info">${ico('info-circle-fill')} Ya se le envió el ${esc(dia(r.installerSentAt))}. Reenviar genera un enlace nuevo.</div>` : ''}
          <label class="op-label" for="op-to">Para</label>
          <input id="op-to" type="email" class="op-input" maxlength="255" value="${esc(r.email)}">
          <div class="op-contact">
            ${r.contactName ? `<span>${ico('person')} ${esc(r.contactName)}</span>` : ''}
            ${r.phone ? `<span>${ico('telephone')} ${esc(r.phone)}</span>` : ''}
          </div>
          ${r.message ? `<label class="op-label">Lo que escribió</label><blockquote class="op-quote">${esc(r.message)}</blockquote>` : ''}
          <label class="op-label" for="op-note">Nota personal <small>va al inicio del correo</small></label>
          <textarea id="op-note" class="op-input op-textarea" rows="4" maxlength="800">${esc(defaultNote(r))}</textarea>
          <label class="op-label">Asunto</label>
          <div id="op-subject" class="op-subject">…</div>
          <label class="op-label">Adjuntos</label>
          <div id="op-attachments" class="op-attachments">…</div>
          <p class="op-help">El enlace de descarga se genera al enviar y vence en 24 a 48 horas. Las respuestas del cliente te llegan a ti.</p>
        </div>
        <div class="op-send-preview">
          <div class="op-preview-bar"><span></span><span></span><span></span> Vista previa</div>
          <div id="op-preview-box" class="op-preview-box"><iframe id="op-preview" title="Vista previa del correo" sandbox=""></iframe></div>
        </div>
      </div>`,
    showCancelButton: true,
    confirmButtonText: `${ico('send-fill')} ${yaEnviado ? 'Reenviar al cliente' : 'Enviar al cliente'}`,
    cancelButtonText: 'Cancelar',
    focusConfirm: false,
    didOpen: () => {
      refreshPreview();
      const later = () => { clearTimeout(timer); timer = setTimeout(refreshPreview, 450); };
      document.getElementById('op-note')?.addEventListener('input', later);
      document.getElementById('op-to')?.addEventListener('change', refreshPreview);
    },
    willClose: () => clearTimeout(timer),
    preConfirm: async () => {
      const to = val('op-to');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        Swal.showValidationMessage('Escribe un correo válido para el cliente.');
        return false;
      }
      try {
        return await firstValueFrom(service.sendRequestInstaller(r.id, { note: val('op-note'), email: to }));
      } catch (e) {
        Swal.showValidationMessage(errorText(e, 'No se pudo generar el enlace del instalador.'));
        return false;
      }
    },
  });
  if (!res.isConfirmed || !res.value) return false;

  const out = res.value as OnpremSendResult;
  if (!out.emailSent) {
    await showInstallerLink(out.delivery, 'El enlace se generó, pero <strong>el correo no salió</strong>. Cópialo y envíaselo por otro medio; la solicitud sigue pendiente.');
    return false;
  }
  await Swal.fire({
    width: 560,
    customClass: { popup: 'op-popup', confirmButton: 'op-btn op-btn-primary' },
    buttonsStyling: false,
    html: `${opHeader('Instalador enviado', r.customerName)}
      <div class="op-body">
        <div class="op-alert op-alert-ok">${ico('check-circle-fill')} Se envió a <strong>${esc(out.to)}</strong>${out.attachments.length ? ' con el instructivo adjunto' : ''}.</div>
        <p class="op-help">Cuando el cliente instale te enviará el <strong>código de la instalación</strong>. Desde esta misma solicitud usa
        <strong>Emitir licencia</strong> y quedará como licenciada.</p>
      </div>`,
    confirmButtonText: 'Listo',
  });
  return true;
}

/** Solicitud que llegó por WhatsApp, llamada o correo directo. */
export async function openManualRequestDialog(service: OnpremInstallerService): Promise<boolean> {
  const res = await Swal.fire({
    width: 640,
    customClass: { popup: 'op-popup', confirmButton: 'op-btn op-btn-primary', cancelButton: 'op-btn op-btn-ghost', actions: 'op-actions' },
    buttonsStyling: false,
    html: `${opHeader('InOut en sitio', 'Registrar solicitud', 'Para pedidos que llegaron por WhatsApp, llamada o correo')}
      <div class="op-body">
        <div class="op-grid">
          <div class="op-field op-span-2"><label class="op-label" for="mr-name">Nombre o razón social</label><input id="mr-name" class="op-input" maxlength="200"></div>
          <div class="op-field"><label class="op-label" for="mr-doc">NIT o documento <small>sin dígito de verificación</small></label><input id="mr-doc" class="op-input" maxlength="30" inputmode="numeric"></div>
          <div class="op-field"><label class="op-label" for="mr-mail">Correo</label><input id="mr-mail" type="email" class="op-input" maxlength="255"></div>
          <div class="op-field"><label class="op-label" for="mr-contact">Contacto <small>opcional</small></label><input id="mr-contact" class="op-input" maxlength="120"></div>
          <div class="op-field"><label class="op-label" for="mr-phone">Teléfono <small>opcional</small></label><input id="mr-phone" class="op-input" maxlength="40"></div>
          <div class="op-field op-span-2"><label class="op-label" for="mr-notes">Nota interna <small>opcional</small></label><input id="mr-notes" class="op-input" maxlength="300"></div>
        </div>
      </div>`,
    showCancelButton: true,
    confirmButtonText: 'Registrar',
    cancelButtonText: 'Cancelar',
    focusConfirm: false,
    didOpen: () => (document.getElementById('mr-name') as HTMLInputElement | null)?.focus(),
    preConfirm: async () => {
      const val = (id: string) => ((document.getElementById(id) as HTMLInputElement).value || '').trim();
      try {
        return await firstValueFrom(service.createRequest({
          customerName: val('mr-name'), documentNumber: val('mr-doc'), email: val('mr-mail'),
          contactName: val('mr-contact') || undefined, phone: val('mr-phone') || undefined, notes: val('mr-notes') || undefined,
        }));
      } catch (e) {
        Swal.showValidationMessage(errorText(e, 'No se pudo registrar la solicitud.'));
        return false;
      }
    },
  });
  return !!(res.isConfirmed && res.value);
}
