import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface PlatformRate { platform: string; metric: string; label: string; usdPerUnit: number; }

export interface PlatformCostSettings {
  usdToCop: number;
  rates: PlatformRate[];
  budgets: Record<string, number>;
  awsAllocation: Record<string, number>;
  cloudinaryMonthlyUsd: number;
  cloudinaryUsdPerCredit: number;
}

export interface PlatformCostCard {
  platform: 'AWS' | 'CLOUDINARY' | 'GEMINI';
  costUsd: number;
  costCop: number;
  previousUsd: number;
  projectedUsd: number;
  budgetUsd: number;
  budgetPct: number | null;
  alert: boolean;
  estimated: boolean;
  services?: { service: string; usd: number }[];
  /** AWS: costo etiquetado con una app (va directo) y compartido (se reparte por %). */
  taggedUsd?: number;
  sharedUsd?: number;
  credits?: number;
  /** Gemini: se mide el consumo, pero aún no hay tarifa para estimar su costo. */
  withoutRate?: boolean;
}

/** Consumo, costo y facturación de un cliente en el mes. */
export interface ClientUsage {
  tenantId: string;
  name: string;
  applications: string[];
  costUsd: number;
  costCop: number;
  previousUsd: number;
  sesUsd: number;
  cloudinaryUsd: number;
  aiUsd: number;
  emails: number;
  uploads: number;
  uploadBytes: number;
  aiCalls: number;
  revenueCop: number;
  collectedCop: number;
  /** Facturas sin pagar a hoy, de cualquier mes. */
  pendingCop: number;
  pendingInvoices: number;
  marginCop: number;
}

export interface PlatformCostsDashboard {
  month: string;
  isCurrent: boolean;
  daysElapsed: number;
  daysInMonth: number;
  usdToCop: number;
  exchange?: { value: number; source: 'TRM' | 'manual'; date: string | null };
  totals: { costUsd: number; costCop: number; previousUsd: number; projectedUsd: number; revenueCop: number; collectedCop: number };
  platforms: PlatformCostCard[];
  byApplication: {
    application: string; awsUsd: number; awsDirectUsd: number; awsSharedUsd: number; sesUsd: number; cloudinaryUsd: number; aiUsd: number; aiCalls: number; totalUsd: number;
    costCop: number; revenueCop: number; collectedCop: number; marginCop: number; marginPct: number | null;
  }[];
  topTenants: ClientUsage[];
  usage: { emails: number; uploads: number; uploadBytes: number; aiCalls: number; aiTokens: number };
  cloudinary: { creditsUsed: number; creditsLimit: number; usedPercent: number; plan: string | null } | null;
  sources: {
    aws: { configured: boolean; appTag: string; lastSync: string | null; error: string | null };
    cloudinary: { lastSync: string | null; error: string | null };
  };
}

@Injectable({ providedIn: 'root' })
export class PlatformCostsService {
  private readonly base = `${environment.apiBaseUrl}/platform-costs`;

  constructor(private http: HttpClient) {}

  dashboard(month?: string): Observable<PlatformCostsDashboard> {
    return this.http.get<PlatformCostsDashboard>(`${this.base}/dashboard`, { params: month ? { month } : {} });
  }

  settings(): Observable<PlatformCostSettings> {
    return this.http.get<PlatformCostSettings>(`${this.base}/settings`);
  }

  saveSettings(dto: Partial<PlatformCostSettings>): Observable<PlatformCostSettings> {
    return this.http.put<PlatformCostSettings>(`${this.base}/settings`, dto);
  }

  sync(): Observable<Record<string, string>> {
    return this.http.post<Record<string, string>>(`${this.base}/sync`, {});
  }
}
