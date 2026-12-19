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
  licenseValidUntil: string;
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
  license: { fileName: string; content: string; validUntil: string };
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

/** Instalador de InOut en sitio (solo adminAuthoriza): estado y entrega con enlace firmado. */
@Injectable({ providedIn: 'root' })
export class OnpremInstallerService {
  private readonly url = environment.apiBaseUrl + '/onprem-licenses/installer';

  constructor(private http: HttpClient) {}

  status(contractId: string): Observable<InstallerStatus> {
    return this.http.get<InstallerStatus>(`${this.url}/${contractId}`);
  }

  deliver(contractId: string, body: { validUntil: string; version?: string }): Observable<InstallerDelivery> {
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
}
