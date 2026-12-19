import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { OnpremInstallerService, OnpremRequest, OnpremRequestStatus } from '../../../shared/services/contracts/onprem-installer.service';
import { openManualRequestDialog, openSendInstallerDialog } from '../onprem-request-dialog';
import { errorText, openTrialLicenseDialog } from '../onprem-trial-dialog';

const STATUS: Record<OnpremRequestStatus, { label: string; cls: string }> = {
  PENDING: { label: 'Falta el instalador', cls: 'st-pending' },
  INSTALLER_SENT: { label: 'Espera el código', cls: 'st-sent' },
  LICENSED: { label: 'Licenciada', cls: 'st-done' },
  DISCARDED: { label: 'Descartada', cls: 'st-off' },
};

/**
 * Solicitudes de «InOut en mi servidor» (Contratos): las que llegan del
 * formulario de la landing con NIT y razón social, o se registran a mano.
 * Desde aquí se envía el instalador por correo y se emite la licencia.
 */
@Component({
  selector: 'app-onprem-requests-panel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './onprem-requests-panel.component.html',
  styleUrl: './onprem-requests-panel.component.css',
})
export class OnpremRequestsPanelComponent implements OnInit {
  /** Pendientes (sin instalador) para el contador del botón. */
  @Output() pendingChange = new EventEmitter<number>();
  @Output() close = new EventEmitter<void>();

  rows: OnpremRequest[] = [];
  scope: 'open' | 'all' = 'open';
  loading = true;
  error: string | null = null;
  busyId: string | null = null;

  constructor(private service: OnpremInstallerService) {}

  ngOnInit(): void {
    this.load();
  }

  get pending() { return this.rows.filter((r) => r.status === 'PENDING').length; }
  get waitingCode() { return this.rows.filter((r) => r.status === 'INSTALLER_SENT').length; }

  status = (r: OnpremRequest) => STATUS[r.status] || { label: r.status, cls: '' };
  trackById = (_: number, r: OnpremRequest) => r.id;

  daysAgo(iso: string): string {
    const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días`;
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = null;
    try {
      this.rows = await firstValueFrom(this.service.requests(this.scope));
      const open = this.scope === 'open' ? this.rows : this.rows.filter((r) => r.status === 'PENDING' || r.status === 'INSTALLER_SENT');
      this.pendingChange.emit(open.filter((r) => r.status === 'PENDING').length);
    } catch (e) {
      this.error = errorText(e, 'No se pudieron cargar las solicitudes.');
    } finally {
      this.loading = false;
    }
  }

  setScope(scope: 'open' | 'all'): void {
    if (this.scope === scope) return;
    this.scope = scope;
    this.load();
  }

  async sendInstaller(r: OnpremRequest): Promise<void> {
    if (await openSendInstallerDialog(this.service, r)) await this.load();
  }

  async issueLicense(r: OnpremRequest): Promise<void> {
    const done = await openTrialLicenseDialog(this.service, {
      documentNumber: r.documentNumber, customerName: r.customerName, email: r.email, focusLicense: true,
    });
    if (done) await this.load();
  }

  async addManual(): Promise<void> {
    if (await openManualRequestDialog(this.service)) await this.load();
  }

  async setStatus(r: OnpremRequest, status: OnpremRequestStatus): Promise<void> {
    if (status === 'DISCARDED') {
      const ok = await Swal.fire({
        icon: 'question',
        title: '¿Descartar la solicitud?',
        text: `${r.customerName} dejará de aparecer como pendiente. La puedes reabrir desde «Todas».`,
        showCancelButton: true,
        confirmButtonText: 'Descartar',
        cancelButtonText: 'Cancelar',
      });
      if (!ok.isConfirmed) return;
    }
    this.busyId = r.id;
    try {
      await firstValueFrom(this.service.updateRequest(r.id, { status }));
      await this.load();
    } catch (e) {
      Swal.fire({ icon: 'error', title: 'No se pudo actualizar', text: errorText(e) });
    } finally {
      this.busyId = null;
    }
  }

  /** WhatsApp con el número colombiano (últimos 10 dígitos). */
  waLink(phone: string): string {
    return 'https://wa.me/57' + String(phone || '').replace(/\D/g, '').slice(-10);
  }

  copy(text: string): void {
    navigator.clipboard?.writeText(text).catch(() => undefined);
  }
}
