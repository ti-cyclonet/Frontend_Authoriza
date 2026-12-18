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
}
