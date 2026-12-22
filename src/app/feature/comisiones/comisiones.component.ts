import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import Swal from 'sweetalert2';
import { environment } from '../../../environments/environment';

interface CatalogItem { application: string; concept: string; label: string; plans: string[]; monthlyCap?: boolean }

interface Tier {
  planKey: string; minAmount: number; maxAmount: number | null; ratePercent: number;
  minFee: number; maxFee: number | null; priority: number;
}

interface Scheme {
  id: string; application: string; concept: string; name: string; validFrom: string; validTo: string | null;
  billingThreshold: number; monthlyCap?: number | null; packageId: string | null; notes: string | null; createdBy: string | null;
  state: 'VIGENTE' | 'FUTURO' | 'HISTORICO'; editable: boolean; tiers: Tier[];
}

interface SchemeForm {
  id?: string; name: string; validFrom: string; validTo: string; billingThreshold: number;
  monthlyCap: number | null;
  packageId: string | null; notes: string; tiers: Tier[];
}

interface Simulation {
  amount: number; period: string; plan: string;
  items: { application: string; label: string; schemeName: string | null; planKey: string; ratePercent: number | null; commission: number }[];
  shotraPlusMagenta: { total: number; percent: number };
}

const ESTADOS: Record<string, string> = { VIGENTE: 'Vigente', FUTURO: 'Programado', HISTORICO: 'Histórico' };

/**
 * Comisiones del ecosistema por periodo (Shotra, Magenta, InOut). Las apps
 * leen de aquí el esquema vigente. Solo administradores de Authoriza.
 */
@Component({
  selector: 'app-comisiones',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="title-container">
      <a routerLink="/setup" class="title-link">
        <svg viewBox="0 0 16 16"><use xlink:href="./assets/icons/bootstrap-icons.svg#percent"/></svg>
        /setup/comisiones
      </a>
    </div>

    <div class="card shadow m-3">
      <div class="card-body">
        <div class="az-page-header">
          <div>
            <h3 class="az-page-title">Comisiones</h3>
            <p class="az-page-subtitle">
              Lo que cobra cada app del ecosistema, por periodo. Los cambios no son retroactivos: un esquema nuevo
              empieza el mes siguiente o después, y lo que ya se cobró conserva su tasa.
            </p>
          </div>
          <div class="cm-actions">
            <button type="button" class="btn btn-outline-secondary btn-sm" (click)="load()">Actualizar</button>
          </div>
        </div>

        <p class="cm-muted" *ngIf="!isAdmin">Solo los administradores de Authoriza pueden configurar las comisiones.</p>

        <ng-container *ngIf="isAdmin">
          <!-- Vista previa -->
          <section class="cm-sim">
            <h5>Vista previa</h5>
            <form class="cm-sim-form" (ngSubmit)="simular()">
              <label>Valor del trabajo
                <input class="form-control form-control-sm" type="number" min="1" name="simAmount" [(ngModel)]="simAmount">
              </label>
              <label>Mes
                <input class="form-control form-control-sm" type="month" name="simPeriod" [(ngModel)]="simPeriod">
              </label>
              <button type="submit" class="btn btn-primary btn-sm">Calcular</button>
            </form>
            <div class="cm-sim-out" *ngIf="sim">
              <div class="cm-sim-item" *ngFor="let i of sim.items">
                <small>{{ i.label }}</small>
                <b>{{ money(i.commission) }}</b>
                <em>{{ i.ratePercent != null ? (i.ratePercent + ' % · ' + i.planKey) : 'Sin esquema en ' + sim.period }}</em>
              </div>
              <div class="cm-sim-item cm-double">
                <small>Trabajo conseguido por Shotra y hecho con Magenta</small>
                <b>{{ money(sim.shotraPlusMagenta.total) }}</b>
                <em>{{ sim.shotraPlusMagenta.percent }} % del trabajo: el técnico paga las dos comisiones (doble cobro)</em>
              </div>
            </div>
          </section>

          <!-- Pestañas por app -->
          <ul class="nav nav-tabs mt-3">
            <li class="nav-item" *ngFor="let c of catalog">
              <button type="button" class="nav-link" [class.active]="c === tab" (click)="selectTab(c)">{{ c.label }}</button>
            </li>
          </ul>

          <div class="cm-tab" *ngIf="tab">
            <div class="cm-tab-head">
              <p class="cm-muted m-0">Mes en curso: <b>{{ currentPeriod }}</b></p>
              <button type="button" class="btn btn-primary btn-sm" *ngIf="!form" (click)="nuevo()">Nuevo esquema</button>
            </div>

            <!-- Formulario -->
            <form class="cm-form" *ngIf="form" (ngSubmit)="guardar()">
              <h5>{{ form.id ? 'Editar esquema programado' : 'Nuevo esquema para ' + tab.label }}</h5>
              <div class="cm-grid">
                <label class="cm-wide">Nombre<input class="form-control form-control-sm" name="name" [(ngModel)]="form.name" maxlength="80" required></label>
                <label>Vigente desde
                  <input class="form-control form-control-sm" type="month" name="validFrom" [(ngModel)]="form.validFrom" [min]="minStart" [disabled]="!!form.id" required>
                </label>
                <label>Hasta <small>(vacío = hasta que haya otro)</small>
                  <input class="form-control form-control-sm" type="month" name="validTo" [(ngModel)]="form.validTo" [disabled]="!!form.id">
                </label>
                <label>Umbral mensual para facturar
                  <input class="form-control form-control-sm" type="number" min="0" name="billingThreshold" [(ngModel)]="form.billingThreshold">
                </label>
                <label *ngIf="tab.monthlyCap">Tope mensual por técnico <small>(vacío = sin tope)</small>
                  <input class="form-control form-control-sm" type="number" min="1" name="monthlyCap" [(ngModel)]="form.monthlyCap" placeholder="Sin tope">
                </label>
                <label class="cm-wide">Notas <small>(opcional)</small>
                  <input class="form-control form-control-sm" name="notes" [(ngModel)]="form.notes" maxlength="500">
                </label>
              </div>

              <p class="cm-label">Tramos</p>
              <div class="table-responsive">
                <table class="table table-sm cm-tiers">
                  <thead><tr><th>Plan</th><th>Desde $</th><th>Hasta $</th><th>Tasa %</th><th>Piso $</th><th>Tope $</th><th></th></tr></thead>
                  <tbody>
                    <tr *ngFor="let t of form.tiers; let i = index">
                      <td>
                        <select class="form-select form-select-sm" [name]="'plan' + i" [(ngModel)]="t.planKey">
                          <option *ngFor="let p of tab.plans" [value]="p">{{ p }}</option>
                        </select>
                      </td>
                      <td><input class="form-control form-control-sm" type="number" min="0" [name]="'min' + i" [(ngModel)]="t.minAmount"></td>
                      <td><input class="form-control form-control-sm" type="number" min="0" [name]="'max' + i" [(ngModel)]="t.maxAmount" placeholder="Sin límite"></td>
                      <td><input class="form-control form-control-sm" type="number" min="0" max="50" step="0.01" [name]="'rate' + i" [(ngModel)]="t.ratePercent"></td>
                      <td><input class="form-control form-control-sm" type="number" min="0" [name]="'minFee' + i" [(ngModel)]="t.minFee"></td>
                      <td><input class="form-control form-control-sm" type="number" min="0" [name]="'maxFee' + i" [(ngModel)]="t.maxFee" placeholder="Sin tope"></td>
                      <td><button type="button" class="btn btn-link btn-sm text-danger p-0" (click)="quitarTramo(i)" [disabled]="form.tiers.length === 1">Quitar</button></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <button type="button" class="btn btn-outline-secondary btn-sm" (click)="agregarTramo()">Agregar tramo</button>

              <div class="cm-actions mt-3">
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="saving">{{ saving ? 'Guardando…' : 'Guardar' }}</button>
                <button type="button" class="btn btn-outline-secondary btn-sm" (click)="form = null">Cancelar</button>
              </div>
            </form>

            <p class="cm-muted" *ngIf="loading">Cargando…</p>
            <p class="cm-muted" *ngIf="!loading && !tabSchemes.length && !form">Esta app aún no tiene esquema. Crea el primero: puede empezar este mes.</p>

            <article class="cm-card" *ngFor="let s of tabSchemes" [class.current]="s.state === 'VIGENTE'" [class.past]="s.state === 'HISTORICO'">
              <div class="cm-card-head">
                <div>
                  <b>{{ s.name }}</b>
                  <span class="cm-st" [ngClass]="'st-' + s.state">{{ estados[s.state] }}</span>
                  <div class="cm-meta">
                    {{ s.validFrom }} → {{ s.validTo || 'sin fin' }} · Umbral {{ money(s.billingThreshold) }}
                    <ng-container *ngIf="tab.monthlyCap"> · {{ s.monthlyCap ? 'Tope ' + money(s.monthlyCap) + ' al mes por técnico' : 'Sin tope mensual' }}</ng-container>
                    <ng-container *ngIf="s.createdBy"> · {{ s.createdBy }}</ng-container>
                  </div>
                  <div class="cm-meta" *ngIf="s.notes">{{ s.notes }}</div>
                </div>
                <div class="cm-btns" *ngIf="s.editable">
                  <button type="button" class="btn btn-outline-secondary btn-sm" (click)="editar(s)">Editar</button>
                  <button type="button" class="btn btn-outline-danger btn-sm" (click)="borrar(s)">Borrar</button>
                </div>
              </div>
              <table class="table table-sm cm-tiers mb-0">
                <thead><tr><th>Plan</th><th>Rango</th><th>Tasa</th><th>Piso</th><th>Tope</th></tr></thead>
                <tbody>
                  <tr *ngFor="let t of s.tiers">
                    <td>{{ t.planKey }}</td>
                    <td>{{ money(t.minAmount) }} – {{ t.maxAmount != null ? money(t.maxAmount) : 'sin límite' }}</td>
                    <td><b>{{ t.ratePercent }} %</b></td>
                    <td>{{ money(t.minFee) }}</td>
                    <td>{{ t.maxFee != null ? money(t.maxFee) : 'sin tope' }}</td>
                  </tr>
                </tbody>
              </table>
            </article>
          </div>
        </ng-container>
      </div>
    </div>
  `,
  styles: [`
    .cm-muted { color: #64748b; }
    .cm-actions, .cm-btns { display: flex; gap: 8px; flex-wrap: wrap; }
    .cm-sim { border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px 16px; }
    .cm-sim h5, .cm-form h5 { font-size: 1rem; margin: 0 0 10px; }
    .cm-sim-form { display: flex; gap: 12px; align-items: end; flex-wrap: wrap; }
    .cm-sim-form label, .cm-grid label, .cm-label { display: grid; gap: 4px; font-size: .82rem; font-weight: 600; color: #334155; margin: 0; }
    .cm-sim-out { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin-top: 12px; }
    .cm-sim-item { border: 1px solid #e5e7eb; border-radius: 10px; padding: 8px 12px; display: grid; gap: 2px; }
    .cm-sim-item small, .cm-sim-item em { color: #64748b; font-size: .76rem; font-style: normal; }
    .cm-sim-item b { font-size: 1.25rem; color: #0f172a; }
    .cm-double { border-color: #f59e0b; background: #fffbeb; }
    .cm-tab { padding-top: 14px; }
    .cm-tab-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; gap: 8px; flex-wrap: wrap; }
    .cm-form { border: 1px solid #c7d2fe; background: #f8faff; border-radius: 12px; padding: 14px 16px; margin-bottom: 16px; }
    .cm-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px 14px; }
    .cm-grid small { font-weight: 400; color: #94a3b8; }
    .cm-wide { grid-column: 1 / -1; }
    .cm-label { margin: 14px 0 6px; }
    .cm-tiers { font-size: .85rem; }
    .cm-tiers input, .cm-tiers select { min-width: 90px; }
    .cm-card { border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }
    .cm-card.current { border-color: #8b5cf6; box-shadow: 0 0 0 1px #8b5cf6 inset; }
    .cm-card.past { opacity: .7; }
    .cm-card-head { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
    .cm-meta { color: #64748b; font-size: .78rem; }
    .cm-st { font-size: .72rem; padding: 2px 8px; border-radius: 999px; margin-left: 6px; }
    .st-VIGENTE { background: #ede9fe; color: #5b21b6; }
    .st-FUTURO { background: #dbeafe; color: #1e40af; }
    .st-HISTORICO { background: #f1f5f9; color: #475569; }
    @media (max-width: 900px) { .cm-grid { grid-template-columns: 1fr; } .cm-card-head { flex-direction: column; } }
  `],
})
export class ComisionesComponent implements OnInit {
  private http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/commission-schemes`;
  readonly isAdmin = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('user_rol') === 'adminAuthoriza';
  readonly estados = ESTADOS;

  catalog: CatalogItem[] = [];
  currentPeriod = '';
  tab: CatalogItem | null = null;
  schemes: Scheme[] = [];
  form: SchemeForm | null = null;
  loading = false;
  saving = false;

  simAmount = 150000;
  simPeriod = '';
  sim: Simulation | null = null;

  ngOnInit(): void {
    if (!this.isAdmin) return;
    this.http.get<{ currentPeriod: string; items: CatalogItem[] }>(`${this.url}/catalog`).subscribe({
      next: (r) => {
        this.catalog = r.items;
        this.currentPeriod = r.currentPeriod;
        this.simPeriod = r.currentPeriod;
        this.tab = r.items[0] ?? null;
        this.load();
        this.simular();
      },
      error: () => Swal.fire({ icon: 'error', title: 'No se pudo cargar la configuración de comisiones' }),
    });
  }

  get tabSchemes(): Scheme[] {
    return this.tab ? this.schemes.filter((s) => s.application === this.tab!.application && s.concept === this.tab!.concept) : [];
  }

  /** Primer mes en que puede empezar un esquema nuevo de la app seleccionada. */
  get minStart(): string {
    return this.tabSchemes.length ? this.shift(this.currentPeriod, 1) : this.currentPeriod;
  }

  load(): void {
    this.loading = true;
    this.http.get<Scheme[]>(this.url).subscribe({
      next: (r) => { this.schemes = r || []; this.loading = false; },
      error: () => { this.loading = false; Swal.fire({ icon: 'error', title: 'No se pudieron cargar los esquemas' }); },
    });
  }

  selectTab(c: CatalogItem): void { this.tab = c; this.form = null; }

  nuevo(): void {
    if (!this.tab) return;
    // Parte del esquema vigente (o del más reciente) para cambiar solo lo necesario.
    const base = this.tabSchemes.find((s) => s.state === 'VIGENTE') ?? this.tabSchemes[0];
    const validFrom = this.minStart;
    this.form = {
      name: `${this.tab.label} desde ${validFrom}`,
      validFrom,
      validTo: '',
      billingThreshold: base?.billingThreshold ?? 0,
      monthlyCap: base?.monthlyCap ?? null,
      packageId: base?.packageId ?? null,
      notes: '',
      // Solo los tramos de los planes vigentes de la app (Shotra ya no tiene PRO).
      tiers: base?.tiers.some((t) => this.tab!.plans.includes(t.planKey))
        ? base.tiers.filter((t) => this.tab!.plans.includes(t.planKey)).map((t) => ({ ...t }))
        : this.tab.plans.map((p) => this.tramo(p)),
    };
  }

  editar(s: Scheme): void {
    this.form = {
      id: s.id, name: s.name, validFrom: s.validFrom, validTo: s.validTo || '', billingThreshold: s.billingThreshold,
      monthlyCap: s.monthlyCap ?? null,
      packageId: s.packageId, notes: s.notes || '', tiers: s.tiers.map((t) => ({ ...t })),
    };
  }

  agregarTramo(): void { if (this.form && this.tab) this.form.tiers.push(this.tramo(this.tab.plans[0])); }
  quitarTramo(i: number): void { this.form?.tiers.splice(i, 1); }

  guardar(): void {
    if (!this.form || !this.tab) return;
    const f = this.form;
    const tiers = f.tiers.map((t) => ({
      ...t,
      maxAmount: (t.maxAmount as any) === '' ? null : t.maxAmount,
      maxFee: (t.maxFee as any) === '' ? null : t.maxFee,
    }));
    // Solo las apps con tope lo envían (Authoriza lo rechaza en las demás).
    const cap = this.tab.monthlyCap ? { monthlyCap: f.monthlyCap || null } : {};
    this.saving = true;
    const req = f.id
      ? this.http.patch<Scheme>(`${this.url}/${f.id}`, { name: f.name, billingThreshold: f.billingThreshold, ...cap, notes: f.notes, tiers })
      : this.http.post<Scheme>(this.url, {
          application: this.tab.application, concept: this.tab.concept, name: f.name, validFrom: f.validFrom,
          validTo: f.validTo || null, billingThreshold: f.billingThreshold, ...cap, packageId: f.packageId, notes: f.notes, tiers,
        });
    req.subscribe({
      next: () => { this.saving = false; this.form = null; this.load(); this.simular(); },
      error: (err) => { this.saving = false; Swal.fire('No se pudo guardar', this.message(err), 'error'); },
    });
  }

  async borrar(s: Scheme): Promise<void> {
    const r = await Swal.fire({
      icon: 'warning', title: `¿Borrar «${s.name}»?`,
      text: 'Todavía no se ha aplicado. El esquema anterior seguirá vigente en esos meses.',
      showCancelButton: true, confirmButtonText: 'Borrar', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc2626',
    });
    if (!r.isConfirmed) return;
    this.http.delete(`${this.url}/${s.id}`).subscribe({
      next: () => { this.load(); this.simular(); },
      error: (err) => Swal.fire('No se pudo borrar', this.message(err), 'error'),
    });
  }

  simular(): void {
    if (!(this.simAmount > 0)) return;
    this.http.post<Simulation>(`${this.url}/simulate`, { amount: this.simAmount, period: this.simPeriod || undefined }).subscribe({
      next: (r) => (this.sim = r),
      error: (err) => Swal.fire('No se pudo calcular', this.message(err), 'error'),
    });
  }

  money(v: number | null | undefined): string {
    return '$' + new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(Math.round(v || 0));
  }

  private tramo(planKey: string): Tier {
    return { planKey, minAmount: 0, maxAmount: null, ratePercent: 0, minFee: 0, maxFee: null, priority: 0 };
  }

  private shift(period: string, months: number): string {
    const [y, m] = period.split('-').map(Number);
    const total = y * 12 + (m - 1) + months;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
  }

  private message(err: any): string {
    const m = err?.error?.message;
    return Array.isArray(m) ? m.join('. ') : m || '';
  }
}
