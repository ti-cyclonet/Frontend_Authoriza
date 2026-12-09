import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import Swal from 'sweetalert2';
import { environment } from '../../../environments/environment';

interface StorePurchase {
  id: string; email: string | null; application: string; store: string; environment: string;
  productId: string; kind: string; description: string | null; eventType: string;
  periodType: string | null; transactionId: string; originalTransactionId: string | null;
  price: string | null; currency: string | null; takehomeRate: string | null; countryCode: string | null;
  purchasedAt: string; expiresAt: string | null; status: 'paid' | 'refunded'; renewal: string | null;
}

interface Respuesta {
  items: StorePurchase[];
  totals: Record<string, { gross: number; net: number; count: number }>;
  refunded: number; sandbox: number; activeSubscriptions: number;
}

const TIENDAS: Record<string, string> = { APP_STORE: 'App Store', PLAY_STORE: 'Google Play', MAC_APP_STORE: 'Mac App Store', STRIPE: 'Stripe' };
const RENOVACION: Record<string, string> = { active: 'Se renueva', cancelled: 'No se renovará', expired: 'Vencida', renewed: 'Renovada' };
const EVENTOS: Record<string, string> = { INITIAL_PURCHASE: 'Compra inicial', RENEWAL: 'Renovación', NON_RENEWING_PURCHASE: 'Compra' };

/**
 * Suscripciones a los planes pagadas con la tienda del celular (App Store /
 * Google Play) en las apps del ecosistema (hoy Kiri). Las monedas de Kiri ya
 * no se venden con dinero, así que aquí solo hay planes. No son facturas de CycloNet: Apple o Google
 * venden y facturan, y le pagan a CycloNet su parte. Aquí se ve cuánto pagó
 * cada cliente y cuánto le queda a CycloNet. Solo administradores de Authoriza.
 */
@Component({
  selector: 'app-compras-tienda',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="title-container">
      <a routerLink="/setup" class="title-link">
        <svg viewBox="0 0 16 16"><use xlink:href="./assets/icons/bootstrap-icons.svg#bag-check"/></svg>
        /setup/compras-tienda
      </a>
    </div>

    <div class="card shadow m-3">
      <div class="card-body">
        <div class="az-page-header">
          <div>
            <h3 class="az-page-title">Compras en tiendas</h3>
            <p class="az-page-subtitle">
              Suscripciones a los planes pagadas desde la app del celular con App Store o Google Play. Apple o Google cobran,
              le envían el recibo al cliente y le pagan a CycloNet su parte; por eso no salen como facturas de FactoNet.
            </p>
          </div>
          <div class="ct-actions">
            <button type="button" class="btn btn-outline-secondary btn-sm" (click)="load()" [disabled]="loading">Actualizar</button>
          </div>
        </div>

        <p class="ct-muted" *ngIf="!isAdmin">Solo los administradores de Authoriza pueden ver las compras en tiendas.</p>

        <ng-container *ngIf="isAdmin">
          <form class="ct-filters" (ngSubmit)="load()">
            <label>App
              <select class="form-select form-select-sm" name="application" [(ngModel)]="application">
                <option value="Kiri">Kiri</option>
              </select>
            </label>
            <label>Tienda
              <select class="form-select form-select-sm" name="store" [(ngModel)]="store">
                <option value="">Todas</option>
                <option value="APP_STORE">App Store</option>
                <option value="PLAY_STORE">Google Play</option>
              </select>
            </label>
            <label>Desde<input class="form-control form-control-sm" type="date" name="from" [(ngModel)]="from"></label>
            <label>Hasta<input class="form-control form-control-sm" type="date" name="to" [(ngModel)]="to"></label>
            <label class="ct-check"><input type="checkbox" name="sandbox" [(ngModel)]="verSandbox"> Ver pruebas (sandbox)</label>
            <button type="submit" class="btn btn-primary btn-sm">Filtrar</button>
          </form>

          <div class="ct-kpis" *ngIf="data">
            <div class="ct-kpi" *ngFor="let t of totales">
              <small>Pagado por los clientes ({{ t.moneda }})</small>
              <b>{{ money(t.gross, t.moneda) }}</b>
              <em>{{ t.count }} {{ t.count === 1 ? 'cobro' : 'cobros' }} · a CycloNet {{ money(t.net, t.moneda) }}</em>
            </div>
            <div class="ct-kpi" *ngIf="!totales.length">
              <small>Pagado por los clientes</small><b>$0</b><em>Sin compras en este rango</em>
            </div>
            <div class="ct-kpi">
              <small>Suscripciones vigentes</small><b>{{ data.activeSubscriptions }}</b><em>Pagadas y sin vencer</em>
            </div>
            <div class="ct-kpi">
              <small>Reembolsos</small><b>{{ data.refunded }}</b><em>No suman en los totales</em>
            </div>
          </div>

          <p class="ct-muted" *ngIf="loading">Cargando…</p>
          <p class="ct-muted" *ngIf="!loading && data && !filas.length">No hay compras con estos filtros.</p>

          <div class="table-responsive" *ngIf="filas.length">
            <table class="table table-sm align-middle ct-table">
              <thead>
                <tr><th>Fecha</th><th>Cliente</th><th>Qué compró</th><th>Tienda</th><th class="text-end">Valor</th><th>Periodo</th><th>Estado</th></tr>
              </thead>
              <tbody>
                <tr *ngFor="let p of filas" [class.ct-refunded]="p.status === 'refunded'">
                  <td>{{ p.purchasedAt | date: 'dd/MM/yyyy HH:mm' }}</td>
                  <td class="ct-mail">{{ p.email || '—' }}</td>
                  <td>
                    <b>{{ p.description || p.productId }}</b>
                    <div class="ct-meta">{{ eventos[p.eventType] || p.eventType }}<span *ngIf="p.periodType === 'INTRO'"> · precio de bienvenida</span></div>
                  </td>
                  <td>
                    {{ tiendas[p.store] || p.store }}
                    <span class="ct-pill ct-sandbox" *ngIf="p.environment !== 'PRODUCTION'">Prueba</span>
                  </td>
                  <td class="text-end">
                    {{ p.price != null ? money(+p.price, p.currency) : '—' }}
                    <div class="ct-meta" *ngIf="p.price != null && p.takehomeRate != null">CycloNet {{ money(+p.price * +p.takehomeRate, p.currency) }}</div>
                  </td>
                  <td>{{ p.expiresAt ? ('hasta ' + (p.expiresAt | date: 'dd/MM/yyyy')) : '—' }}</td>
                  <td>
                    <span class="ct-pill" [ngClass]="p.status === 'refunded' ? 'ct-red' : 'ct-green'">{{ p.status === 'refunded' ? 'Reembolsada' : 'Pagada' }}</span>
                    <span class="ct-pill ct-gray" *ngIf="p.renewal && p.status !== 'refunded'">{{ renovacion[p.renewal] || p.renewal }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>
      </div>
    </div>
  `,
  styles: [`
    .ct-actions { display: flex; gap: 8px; }
    .ct-muted { color: #64748b; font-size: .9rem; }
    .ct-filters { display: flex; flex-wrap: wrap; gap: 10px 14px; align-items: flex-end; margin-bottom: 14px; }
    .ct-filters label { display: grid; gap: 4px; font-size: .8rem; font-weight: 600; color: #334155; }
    .ct-check { display: flex !important; align-items: center; gap: 6px !important; padding-bottom: 6px; }
    .ct-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-bottom: 14px; }
    .ct-kpi { border: 1px solid #e5e7eb; border-radius: 12px; padding: 10px 14px; display: grid; gap: 2px; }
    .ct-kpi small, .ct-kpi em { color: #64748b; font-size: .76rem; font-style: normal; }
    .ct-kpi b { font-size: 1.35rem; color: #0f172a; }
    .ct-table { font-size: .86rem; }
    .ct-mail { max-width: 220px; word-break: break-all; }
    .ct-meta { color: #64748b; font-size: .74rem; }
    .ct-pill { display: inline-block; font-size: .7rem; padding: 2px 8px; border-radius: 999px; margin: 1px 4px 1px 0; }
    .ct-green { background: #dcfce7; color: #166534; }
    .ct-red { background: #fee2e2; color: #991b1b; }
    .ct-gray { background: #f1f5f9; color: #475569; }
    .ct-sandbox { background: #fef3c7; color: #92400e; }
    .ct-refunded td { opacity: .65; }
  `],
})
export class ComprasTiendaComponent implements OnInit {
  private http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/store-purchases`;
  readonly isAdmin = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('user_rol') === 'adminAuthoriza';
  readonly tiendas = TIENDAS;
  readonly renovacion = RENOVACION;
  readonly eventos = EVENTOS;

  application = 'Kiri';
  store = '';
  from = '';
  to = '';
  verSandbox = false;
  data: Respuesta | null = null;
  loading = false;

  ngOnInit(): void {
    // Por defecto, el mes en curso
    // (fechas locales: toISOString daría el día siguiente después de las 7 p. m. en Colombia)
    const hoy = new Date();
    const dia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    this.from = dia(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    this.to = dia(hoy);
    if (this.isAdmin) this.load();
  }

  get filas(): StorePurchase[] {
    const items = this.data?.items ?? [];
    return this.verSandbox ? items : items.filter((p) => p.environment === 'PRODUCTION');
  }

  get totales(): { moneda: string; gross: number; net: number; count: number }[] {
    return Object.entries(this.data?.totals ?? {}).map(([moneda, t]) => ({ moneda, ...t }));
  }

  load(): void {
    let params = new HttpParams().set('application', this.application);
    if (this.store) params = params.set('store', this.store);
    if (this.from) params = params.set('from', `${this.from}T00:00:00`);
    if (this.to) params = params.set('to', `${this.to}T23:59:59`);
    this.loading = true;
    this.http.get<Respuesta>(this.url, { params }).subscribe({
      next: (r) => { this.data = r; this.loading = false; },
      error: () => { this.loading = false; Swal.fire({ icon: 'error', title: 'No se pudieron cargar las compras en tiendas' }); },
    });
  }

  money(v: number, currency?: string | null): string {
    const moneda = currency || 'COP';
    try {
      return new Intl.NumberFormat('es-CO', { style: 'currency', currency: moneda, maximumFractionDigits: moneda === 'COP' ? 0 : 2 }).format(v || 0);
    } catch {
      return `${moneda} ${Math.round(v || 0)}`;
    }
  }
}
