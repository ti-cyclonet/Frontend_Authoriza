import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface DashboardStats {
  users: {
    total: number;
    active: number;
    inactive: number;
    unconfirmed: number;
    byRole: { role: string; count: number }[];
  };
  principalUsers: {
    total: number;
    unconfirmed: number;
    active: number;
    suspended: number;
    expiring: number;
    delinquent: number;
  };
  applications: {
    total: number;
    /** userCount: equipo; clientCount: clientes de las tiendas online (rol clienteInout). */
    byApplication: { name: string; userCount: number; clientCount?: number; roleCount: number }[];
  };
  packages: {
    total: number;
    byPackage: { name: string; contractCount: number; roleCount: number }[];
  };
  contracts: {
    total: number;
    active: number;
    expired: number;
    pendingSignature: number;
    byStatus: { status: string; count: number }[];
  };
  lastUpdated: Date;
}

export interface InvoiceStats {
  total: number;
  totalValue: number;
  paid: number;
  pending: number;
  overdue: number;
  byStatus: { status: string; count: number; value: number }[];
  monthlyRevenue: { month: string; revenue: number }[];
}

/** Resumen del Dashboard (GET /dashboard/overview), se consulta cada 30 s. */
/** Clientes de las tiendas online de InOut (rol clienteInout en el contrato de cada tienda). */
export interface CustomerStats {
  uniqueUsers: { total: number; clientsOnly: number; staffOnly: number; both: number; noRole: number };
  multiStoreClients: number;
  stores: { storeId: string; name: string; email: string | null; clients: number; new30: number; pending: number }[];
  pendingTotal: number;
}

export type ActivityKind =
  | 'payment' | 'reported' | 'invoice'
  | 'contract' | 'signed' | 'activated' | 'stopped' | 'plan'
  | 'user' | 'deleted' | 'einvoicing' | 'onprem'
  | 'access';

/** Un hecho de la actividad reciente, o varios iguales del mismo día (count). */
export interface ActivityEvent {
  id: string;
  kind: ActivityKind;
  at: string;
  /** Día en Colombia ('YYYY-MM-DD'). */
  day: string;
  /** Se sabe el día, no la hora. */
  dateOnly?: boolean;
  who: string;
  code?: string | null;
  plan?: string | null;
  fromPlan?: string | null;
  application?: string | null;
  value?: number;
  count?: number;
  people?: string[];
  business?: string | null;
  storeClient?: boolean;
  newClient?: boolean;
  pending?: 'client-sign' | 'admin-sign' | 'confirm-email' | 'approve' | null;
  status?: string;
  apps?: string[];
}

export interface DashboardOverview {
  generatedAt: string;
  revenue: {
    collectedMonth: number; collectedPrevMonth: number; paymentsMonth: number;
    billedMonth: number; billedPrevMonth: number; invoicesMonth: number;
    collectionRate: number | null; mrr: number;
  };
  receivables: { pendingValue: number; pendingCount: number; overdueValue: number; overdueCount: number; paymentReported: number };
  clients: { active: number; activeContracts: number; newContractsMonth: number; newContractsPrevMonth: number; pendingSignature: number };
  users: { total: number; active: number; unconfirmed: number; newToday: number; newWeek: number; logins24h: number; activeUsers24h: number };
  alerts: {
    expiringContracts: { id: string; code: string; endDate: string; client: string; package: string; daysLeft: number }[];
    /** Pasó su fecha de fin y siguen activos. */
    expiredContracts?: { id: string; code: string; endDate: string; client: string; package: string; daysExpired: number }[];
    overdueInvoices: { id: number; code: string; value: number; expirationDate: string; client: string; daysOverdue: number }[];
    /** Negocios que solicitaron la facturación electrónica (aún sin activar) y su avance. */
    einvoicingRequests?: { id: string; client: string; email: string; tier: string; requestedAt: string; daysWaiting: number; dataReady: boolean; numberingReady: boolean }[];
    /** «InOut en mi servidor»: PENDING = falta el instalador; INSTALLER_SENT = falta la licencia. */
    onpremRequests?: { id: string; client: string; document: string; email: string; status: 'PENDING' | 'INSTALLER_SENT'; requestedAt: string; daysWaiting: number }[];
  };
  series: {
    months: { key: string; label: string; billed: number; collected: number }[];
    /** clients: clientes de las tiendas online; others: negocios y sus equipos. */
    signups: { date: string; count: number; clients?: number; others?: number }[];
  };
  customers?: CustomerStats;
  /** Qué pasó en los últimos 30 días. Sin él, el backend es anterior y el panel no sale. */
  timeline?: ActivityEvent[];
  /** Lo último de cada tipo: el panel lo compara con la consulta anterior para avisar. */
  news?: {
    contracts: { id: string; code: string; status: string; monthly: number; client: string; package: string }[];
    invoices: { id: number; code: string; value: number; status: string; client: string }[];
    users: { id: string; name: string }[];
    payments: { key: string; id: number; code: string; value: number; status: string; client: string }[];
    onpremRequests?: { id: string; client: string }[];
  };
}

export interface EcosystemApp {
  application: string;
  up: boolean;
  detail: string | null;
  latencyMs: number | null;
  startedAt: string | null;
  usage: { active7: number; active30: number; ever: number } | null;
  metrics: Record<string, number> | null;
  deploy: { result: string; at: string; url: string } | null;
}

export type RevenueChangeType = 'NEW' | 'EXPANDED' | 'REDUCED' | 'LOST';

export interface EcosystemIndicators {
  generatedAt: string;
  apps: EcosystemApp[];
  risk: {
    days: number; count: number; monthly: number;
    clients: { contractId: string; code: string | null; client: string; application: string; packageName: string; monthly: number; lastActivityAt: string | null; days: number | null }[];
  };
  conversion: {
    started: number; converted: number; rate: number | null; converted30: number; expired: number;
    byApp: { application: string; started: number; converted: number; expired: number; rate: number | null }[];
  };
  revenue: {
    mrr: number; month: string; prevMonth: string;
    /** null mientras no haya un mes anterior guardado. */
    movement: {
      new: number; expanded: number; reduced: number; lost: number; net: number;
      changes: { type: RevenueChangeType; client: string; application: string; before: number; after: number }[];
    } | null;
    history: { month: string; value: number }[];
  };
}

@Injectable({
  providedIn: 'root'
})
export class DashboardService {
  private apiUrl = environment.apiBaseUrl + '/dashboard';

  constructor(private http: HttpClient) {}

  getStats(): Observable<DashboardStats> {
    return this.http.get<DashboardStats>(`${this.apiUrl}/stats`);
  }

  getOverview(): Observable<DashboardOverview> {
    return this.http.get<DashboardOverview>(`${this.apiUrl}/overview`);
  }

  /** Uso y salud de las apps, clientes en riesgo, conversión y movimiento del ingreso. */
  getEcosystem(): Observable<EcosystemIndicators> {
    return this.http.get<EcosystemIndicators>(`${this.apiUrl}/ecosystem`);
  }

  getRecentActivity(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/recent-activity`);
  }

  getEntityCodes(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}/entity-codes`);
  }

  /** Estadísticas de facturas en un rango de fechas (ambos opcionales: sin
   * fechas trae el histórico completo). */
  getInvoiceStats(startDate?: string, endDate?: string): Observable<InvoiceStats> {
    let params = '';
    if (startDate && endDate) {
      params = `?startDate=${startDate}&endDate=${endDate}`;
    }
    return this.http.get<InvoiceStats>(`${this.apiUrl}/invoices/stats${params}`);
  }
}