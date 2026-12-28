import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface InstallerVersionInfo {
  version: string;
  fecha: string;
  notas?: string;
  sha256: string;
  bytes: number;
}

export interface InstallerDownloadLog {
  id: string;
  version: string;
  requestedBy: string | null;
  /** null = se entregó solo el instalador. */
  licenseValidUntil: string | null;
  installationCode: string | null;
  createdAt: string;
}

export interface InstallerStatus {
  contractId: string;
  contractCode: string;
  available: boolean;
  reason: string | null;
  latest: string | null;
  versions: InstallerVersionInfo[];
  suggestedValidUntil: string | null;
  /** Servidor autorizado del contrato; null = aún no se ha emitido su licencia. */
  installationCode: string | null;
  urlHours: number;
  history: InstallerDownloadLog[];
}

export interface InstallerDelivery {
  version: string;
  notas: string;
  sha256: string;
  bytes: number;
  fileName: string;
  url: string;
  signatureUrl: string | null;
  urlExpiresAt: string;
  /** null = se pidió solo el instalador. */
  license: { fileName: string; content: string; validUntil: string; installationCode: string } | null;
}

/** Sin validUntil se entrega solo el instalador. */
export interface InstallerDeliverBody {
  version?: string;
  validUntil?: string;
  installationCode?: string;
  changeInstallation?: boolean;
}

export interface TrialLicenseRecord {
  id: string;
  documentNumber: string;
  installationCode: string;
  customerName: string;
  email: string | null;
  validUntil: string;
  issuedBy: string | null;
  createdAt: string;
}

export interface TrialLicenseIssued {
  fileName: string;
  content: string;
  license: { validUntil: string; installationCode: string; customerName: string };
}

export interface TrialInstallerDelivery {
  version: string;
  fecha: string;
  sha256: string;
  bytes: number;
  fileName: string;
  url: string;
  signatureUrl: string | null;
  urlExpiresAt: string;
}

export type OnpremRequestStatus = 'PENDING' | 'INSTALLER_SENT' | 'LICENSED' | 'DISCARDED';

/** Solicitud de «InOut en mi servidor» (formulario de la landing o registrada a mano). */
export interface OnpremRequest {
  id: string;
  documentNumber: string;
  customerName: string;
  contactName: string | null;
  email: string;
  phone: string | null;
  message: string | null;
  source: 'landing' | 'manual' | string;
  status: OnpremRequestStatus;
  installerSentAt: string | null;
  installerSentBy: string | null;
  installerVersion: string | null;
  installerUrlExpiresAt: string | null;
  licensedAt: string | null;
  notes: string | null;
  createdAt: string;
  /** Ese documento ya tuvo su licencia de prueba. */
  trialUsed: boolean;
  trialValidUntil: string | null;
}

export interface OnpremEmailPreview {
  to: string;
  subject: string;
  html: string;
  attachments: string[];
}

export interface OnpremSendResult {
  emailSent: boolean;
  to: string;
  attachments: string[];
  delivery: TrialInstallerDelivery;
  request: OnpremRequest;
}

/** Instalador de InOut en sitio (solo adminAuthoriza): estado y entrega con enlace firmado. */
@Injectable({ providedIn: 'root' })
export class OnpremInstallerService {
  private readonly url = environment.apiBaseUrl + '/onprem-licenses/installer';

  constructor(private http: HttpClient) {}

  status(contractId: string): Observable<InstallerStatus> {
    return this.http.get<InstallerStatus>(`${this.url}/${contractId}`);
  }

  deliver(contractId: string, body: InstallerDeliverBody): Observable<InstallerDelivery> {
    return this.http.post<InstallerDelivery>(`${this.url}/${contractId}`, body);
  }

  /** Licencias de prueba de 30 días: una por documento del cliente y una por instalación. */
  trials(): Observable<TrialLicenseRecord[]> {
    return this.http.get<TrialLicenseRecord[]>(`${environment.apiBaseUrl}/onprem-licenses/trials?limit=10`);
  }

  /** Enlace del instalador para un cliente en prueba (aún sin contrato ni código de instalación). */
  trialInstaller(body: { documentNumber: string; customerName: string; email?: string }): Observable<TrialInstallerDelivery> {
    return this.http.post<TrialInstallerDelivery>(`${environment.apiBaseUrl}/onprem-licenses/trial/installer`, body);
  }

  issueTrial(body: { documentNumber: string; customerName: string; installationCode: string; email?: string }): Observable<TrialLicenseIssued> {
    return this.http.post<TrialLicenseIssued>(`${environment.apiBaseUrl}/onprem-licenses/trial`, body);
  }

  // ─── Solicitudes de «InOut en mi servidor» ─────────────────────────────

  private get requestsUrl() { return `${environment.apiBaseUrl}/onprem-licenses/requests`; }

  /** open: esperan instalador o licencia; all: también licenciadas y descartadas. */
  requests(scope: 'open' | 'all' = 'open'): Observable<OnpremRequest[]> {
    return this.http.get<OnpremRequest[]>(`${this.requestsUrl}?scope=${scope}`);
  }

  requestCounts(): Observable<{ pending: number; installerSent: number }> {
    return this.http.get<{ pending: number; installerSent: number }>(`${this.requestsUrl}/counts`);
  }

  createRequest(body: { documentNumber: string; customerName: string; email: string; contactName?: string; phone?: string; notes?: string }): Observable<OnpremRequest> {
    return this.http.post<OnpremRequest>(this.requestsUrl, body);
  }

  updateRequest(id: string, body: { status?: OnpremRequestStatus; notes?: string }): Observable<OnpremRequest> {
    return this.http.patch<OnpremRequest>(`${this.requestsUrl}/${id}`, body);
  }

  previewRequestEmail(id: string, body: { note?: string; email?: string }): Observable<OnpremEmailPreview> {
    return this.http.post<OnpremEmailPreview>(`${this.requestsUrl}/${id}/preview`, body);
  }

  /** Genera el enlace y le envía al cliente el correo con el instructivo adjunto. */
  sendRequestInstaller(id: string, body: { note?: string; email?: string }): Observable<OnpremSendResult> {
    return this.http.post<OnpremSendResult>(`${this.requestsUrl}/${id}/send-installer`, body);
  }
}
