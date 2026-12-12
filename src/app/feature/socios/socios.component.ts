import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import Swal from 'sweetalert2';
import { environment } from '../../../environments/environment';

type PayoutMode = 'UPFRONT' | 'MONTHLY';

interface Policy {
  id: string; partnerId: string | null; validFrom: string; validTo: string | null;
  ratePercent: string | number; payoutMode: PayoutMode; notes: string | null; createdBy: string | null;
}

interface Partner {
  id: string; code: string; name: string; personType: string; documentType: string; documentNumber: string;
  email: string | null; phone: string | null; status: 'ACTIVE' | 'INACTIVE'; notes: string | null; createdAt: string;
  retentionPercent?: string | number | null;
  clients?: { pending: number; active: number; completed: number; notEligible: number; cancelled: number };
  commissionTotal?: number;
}

interface Installment { number: number; period: string; amount: number; status: string; requiresFirstPayment: boolean }

interface Referral {
  id: string; contractCode: string | null; contractStatus: string | null; packageName: string | null; client: string | null;
  source: string; status: string; statusReason: string | null; capturedBase: number | null; baseValue: number | null;
  ratePercent: number | null; commissionTotal: number | null; payoutMode: PayoutMode | null; installmentsCount: number | null;
  startPeriod: string | null; originalEndDate: string | null; createdBy: string | null; createdAt: string; installments: Installment[];
}

interface PartnerDetail extends Partner { referrals: Referral[]; policies: Policy[]; portalAccess?: boolean }

interface Liquidation {
  id: string; partner: { id: string; code: string; name: string } | null; period: string;
  grossAmount: number; retentionPercent: number; retentionAmount: number; netAmount: number;
  status: 'PENDING' | 'PAID'; paidAt: string | null; paymentReference: string | null; paidBy: string | null;
  accountingVoucher: string | null; paymentVoucher: string | null; notes: string | null; createdAt: string;
  items?: { contractCode: string | null; number: number; period: string; amount: number; status: string }[];
}

const MODOS: Record<PayoutMode, string> = { UPFRONT: 'Pago único', MONTHLY: 'Mensual' };
const ESTADOS: Record<string, string> = {
  PENDING: 'Pendiente', ACTIVE: 'Generando', COMPLETED: 'Cumplido', CANCELLED: 'Cancelado', NOT_ELIGIBLE: 'No aplica',
};
const ORIGEN: Record<string, string> = { REGISTRO: 'Registro', CAMBIO_PLAN: 'Cambio de plan', ADMIN: 'Asignado' };
const CUOTAS: Record<string, string> = {
  SCHEDULED: 'Programada', ACCRUED: 'Causada', HELD: 'Retenida', LIQUIDATED: 'Liquidada', PAID: 'Pagada', CANCELLED: 'Cancelada',
};

/**
 * Socios comerciales: traen clientes con su código y reciben una comisión por
 * el primer contrato pago de cada uno. Solo administradores de Authoriza.
 */
@Component({
  selector: 'app-socios',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="title-container">
      <a routerLink="/setup" class="title-link">
        <svg viewBox="0 0 16 16"><use xlink:href="./assets/icons/bootstrap-icons.svg#people"/></svg>
        /setup/socios
      </a>
    </div>

    <div class="card shadow m-3">
      <div class="card-body">
        <div class="az-page-header">
          <div>
            <h3 class="az-page-title">Socios comerciales</h3>
            <p class="az-page-subtitle">
              Cada socio tiene un código que el cliente escribe al registrarse. La comisión se paga solo por el
              primer contrato pago del cliente, firmado y activo, sobre su valor neto. Se fija al activarse y no
              cambia si el cliente sube de plan.
            </p>
          </div>
          <div class="sc-row">
            <button type="button" class="btn btn-outline-secondary btn-sm" (click)="cargar()">Actualizar</button>
          </div>
        </div>

        <p class="sc-muted" *ngIf="!isAdmin">Solo los administradores de Authoriza pueden gestionar los socios comerciales.</p>

        <ng-container *ngIf="isAdmin">
          <!-- Política general -->
          <section class="sc-box">
            <div class="sc-head">
              <h5>Política de comisión</h5>
              <button type="button" class="btn btn-primary btn-sm" *ngIf="!policyForm" (click)="nuevaPolitica(null)">Nueva política</button>
            </div>
            <p class="sc-muted sm">La general aplica a todos los socios; un socio puede tener una excepción en su ficha.
              El cambio no afecta a los clientes que ya se activaron.</p>
            <ng-container *ngTemplateOutlet="formPolitica; context: { scope: null }"></ng-container>
            <p class="sc-muted" *ngIf="!generales.length && !policyForm">Aún no hay política general: sin ella, los clientes quedan pendientes.</p>
            <div class="sc-pols">
              <div class="sc-pol" *ngFor="let p of generales" [class.on]="vigente(p)">
                <b>{{ num(p.ratePercent) }} %</b> · {{ modos[p.payoutMode] }}
                <span class="sc-meta">{{ p.validFrom }} → {{ p.validTo || 'sin fin' }}{{ vigente(p) ? ' · vigente' : '' }}</span>
                <button type="button" class="btn btn-link btn-sm p-0" (click)="cerrarPolitica(p)" *ngIf="!p.validTo">Cerrar</button>
              </div>
            </div>
          </section>

          <!-- Asignación manual -->
          <section class="sc-box">
            <h5>Asignar un socio a un contrato</h5>
            <p class="sc-muted sm">Si el cliente olvidó escribir el código, puedes asignarlo en los primeros 30 días del contrato. Queda registrado quién lo hizo y por qué.</p>
            <form class="sc-grid" (ngSubmit)="asignar()">
              <label>Código del contrato<input class="form-control form-control-sm" name="aContrato" [(ngModel)]="asig.contractCode" placeholder="CT-0100" required></label>
              <label>Código del socio<input class="form-control form-control-sm" name="aSocio" [(ngModel)]="asig.code" placeholder="SC-0001" required></label>
              <label class="sc-wide">Motivo<input class="form-control form-control-sm" name="aMotivo" [(ngModel)]="asig.reason" maxlength="300" placeholder="El cliente lo dijo por teléfono al firmar" required></label>
              <div><button type="submit" class="btn btn-outline-primary btn-sm" [disabled]="saving">Asignar</button></div>
            </form>
          </section>

          <!-- Liquidaciones -->
          <section class="sc-box">
            <div class="sc-head">
              <h5>Liquidaciones</h5>
              <div class="sc-row">
                <select class="form-select form-select-sm sc-filter" name="liqFiltro" [(ngModel)]="liqFiltro" (ngModelChange)="cargarLiquidaciones()" aria-label="Filtrar liquidaciones">
                  <option value="">Todas</option><option value="PENDING">Por pagar</option><option value="PAID">Pagadas</option>
                </select>
                <button type="button" class="btn btn-outline-primary btn-sm" (click)="liquidarAhora()" [disabled]="saving">Causar y liquidar ahora</button>
              </div>
            </div>
            <p class="sc-muted sm">Cada día se causan las cuotas (mes terminado con el cliente activo, o primer pago del cliente en el pago único) y el día 1 se liquida lo causado, una liquidación por socio.
              FactoNet la contabiliza sola; al registrar el pago, contabiliza el egreso.</p>
            <p class="sc-muted" *ngIf="!liquidaciones.length">No hay liquidaciones{{ liqFiltro ? ' con ese estado' : '' }}.</p>
            <div class="table-responsive" *ngIf="liquidaciones.length">
              <table class="table table-sm sc-table sc-liq">
                <thead><tr><th>Mes</th><th>Socio</th><th class="r">Bruto</th><th class="r">Retención</th><th class="r">A pagar</th><th>Estado</th><th>Contabilidad</th><th></th></tr></thead>
                <tbody>
                  <ng-container *ngFor="let l of liquidaciones">
                    <tr>
                      <td>{{ l.period }}</td>
                      <td>{{ l.partner?.name }} <code>{{ l.partner?.code }}</code></td>
                      <td class="r">{{ money(l.grossAmount) }}</td>
                      <td class="r">{{ money(l.retentionAmount) }} <small class="sc-meta">({{ l.retentionPercent }} %)</small></td>
                      <td class="r"><b>{{ money(l.netAmount) }}</b></td>
                      <td>
                        <span class="sc-st" [class.st-PENDING]="l.status === 'PENDING'">{{ l.status === 'PAID' ? 'Pagada' : 'Por pagar' }}</span>
                        <div class="sc-meta" *ngIf="l.paidAt">{{ l.paidAt }} · {{ l.paymentReference }}</div>
                      </td>
                      <td class="sc-meta">
                        {{ l.accountingVoucher ? 'Causada ' + l.accountingVoucher : 'Por causar' }}
                        <ng-container *ngIf="l.status === 'PAID'"> · {{ l.paymentVoucher ? 'Egreso ' + l.paymentVoucher : 'egreso pendiente' }}</ng-container>
                      </td>
                      <td class="sc-acts">
                        <button type="button" class="btn btn-link btn-sm p-0" (click)="verLiquidacion(l)">{{ liqAbierta?.id === l.id ? 'Ocultar' : 'Detalle' }}</button>
                        <button type="button" class="btn btn-link btn-sm p-0" *ngIf="l.status === 'PENDING' && !l.accountingVoucher" (click)="cambiarRetencion(l)">Retención</button>
                        <button type="button" class="btn btn-primary btn-sm" *ngIf="l.status === 'PENDING'" (click)="registrarPago(l)">Registrar pago</button>
                      </td>
                    </tr>
                    <tr *ngIf="liqAbierta?.id === l.id && liqAbierta?.items">
                      <td colspan="8">
                        <table class="table table-sm mb-0">
                          <thead><tr><th>Contrato</th><th>Cuota</th><th>Mes</th><th class="r">Valor</th><th>Estado</th></tr></thead>
                          <tbody>
                            <tr *ngFor="let q of liqAbierta!.items"><td><code>{{ q.contractCode }}</code></td><td>{{ q.number }}</td><td>{{ q.period }}</td><td class="r">{{ money(q.amount) }}</td><td>{{ cuotas[q.status] || q.status }}</td></tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </ng-container>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Socios -->
          <section class="sc-box">
            <div class="sc-head">
              <h5>Socios</h5>
              <button type="button" class="btn btn-primary btn-sm" *ngIf="!partnerForm" (click)="nuevoSocio()">Nuevo socio</button>
            </div>

            <form class="sc-form" *ngIf="partnerForm" (ngSubmit)="guardarSocio()">
              <h6>{{ partnerForm.id ? 'Editar ' + partnerForm.code : 'Nuevo socio comercial' }}</h6>
              <div class="sc-grid">
                <label *ngIf="!partnerForm.id">Código <small>(vacío = consecutivo SC-0001)</small>
                  <input class="form-control form-control-sm" name="code" [(ngModel)]="partnerForm.code" maxlength="20" placeholder="SC-0001">
                </label>
                <label class="sc-wide2">Nombre o razón social<input class="form-control form-control-sm" name="name" [(ngModel)]="partnerForm.name" maxlength="160" required></label>
                <label>Tipo de persona
                  <select class="form-select form-select-sm" name="personType" [(ngModel)]="partnerForm.personType">
                    <option value="J">Jurídica</option><option value="N">Natural</option>
                  </select>
                </label>
                <label>Tipo de documento
                  <select class="form-select form-select-sm" name="documentType" [(ngModel)]="partnerForm.documentType">
                    <option value="NIT">NIT</option><option value="CC">Cédula</option><option value="CE">Cédula de extranjería</option>
                  </select>
                </label>
                <label>Número<input class="form-control form-control-sm" name="documentNumber" [(ngModel)]="partnerForm.documentNumber" maxlength="30" required></label>
                <label>Correo<input class="form-control form-control-sm" type="email" name="email" [(ngModel)]="partnerForm.email" maxlength="160"></label>
                <label>Teléfono<input class="form-control form-control-sm" name="phone" [(ngModel)]="partnerForm.phone" maxlength="30"></label>
                <label *ngIf="partnerForm.id">Estado
                  <select class="form-select form-select-sm" name="status" [(ngModel)]="partnerForm.status">
                    <option value="ACTIVE">Activo</option><option value="INACTIVE">Inactivo (su código deja de servir)</option>
                  </select>
                </label>
                <label>Retención en la fuente % <small>(vacío = 11 % jurídica, 10 % natural)</small>
                  <input class="form-control form-control-sm" type="number" min="0" max="100" step="0.01" name="retentionPercent" [(ngModel)]="partnerForm.retentionPercent">
                </label>
                <label class="sc-wide">Notas<input class="form-control form-control-sm" name="notes" [(ngModel)]="partnerForm.notes" maxlength="500"></label>
              </div>
              <div class="sc-row mt-2">
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="saving">{{ saving ? 'Guardando…' : 'Guardar' }}</button>
                <button type="button" class="btn btn-outline-secondary btn-sm" (click)="partnerForm = null">Cancelar</button>
              </div>
            </form>

            <p class="sc-muted" *ngIf="loading">Cargando…</p>
            <p class="sc-muted" *ngIf="!loading && !socios.length && !partnerForm">Aún no hay socios comerciales.</p>
            <div class="table-responsive" *ngIf="socios.length">
              <table class="table table-sm table-hover sc-table">
                <thead><tr><th>Código</th><th>Socio</th><th>Documento</th><th>Clientes</th><th class="r">Comisión</th><th>Estado</th></tr></thead>
                <tbody>
                  <tr *ngFor="let s of socios" (click)="abrir(s)" [class.sel]="detalle?.id === s.id">
                    <td><code>{{ s.code }}</code></td>
                    <td>{{ s.name }}</td>
                    <td>{{ s.documentType }} {{ s.documentNumber }}</td>
                    <td>{{ s.clients?.active || 0 }} generando · {{ s.clients?.pending || 0 }} pendientes</td>
                    <td class="r">{{ money(s.commissionTotal || 0) }}</td>
                    <td><span class="sc-st" [class.off]="s.status !== 'ACTIVE'">{{ s.status === 'ACTIVE' ? 'Activo' : 'Inactivo' }}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Ficha del socio -->
          <section class="sc-box sc-detail" *ngIf="detalle">
            <div class="sc-head">
              <div>
                <h5 class="m-0">{{ detalle.name }} <code>{{ detalle.code }}</code></h5>
                <span class="sc-meta">{{ detalle.documentType }} {{ detalle.documentNumber }}{{ detalle.email ? ' · ' + detalle.email : '' }}{{ detalle.phone ? ' · ' + detalle.phone : '' }}</span>
              </div>
              <div class="sc-row">
                <button type="button" class="btn btn-outline-secondary btn-sm" (click)="editarSocio(detalle)">Editar</button>
                <button type="button" class="btn btn-outline-secondary btn-sm" (click)="detalle = null">Cerrar</button>
              </div>
            </div>

            <div class="sc-head">
              <p class="sc-label m-0">Portal del socio en FactoNet
                <span class="sc-st" [class.st-PENDING]="!detalle.portalAccess">{{ detalle.portalAccess ? 'Con acceso' : 'Sin acceso' }}</span>
              </p>
              <button type="button" class="btn btn-outline-primary btn-sm" *ngIf="!detalle.portalAccess" (click)="darAcceso(detalle)" [disabled]="saving">Dar acceso</button>
              <button type="button" class="btn btn-outline-danger btn-sm" *ngIf="detalle.portalAccess" (click)="quitarAcceso(detalle)" [disabled]="saving">Quitar acceso</button>
            </div>
            <p class="sc-muted sm">Con acceso, el socio entra a FactoNet con su correo y ve sus clientes, sus comisiones y sus pagos.
              Si no tiene cuenta en CycloNet, se le crea con una contraseña temporal que le llega al correo.</p>

            <p class="sc-label">Enlaces para compartir</p>
            <div class="sc-links">
              <div *ngFor="let l of enlaces(detalle)"><span>{{ l.app }}</span><input class="form-control form-control-sm" [value]="l.url" readonly (focus)="$any($event.target).select()"><button type="button" class="btn btn-outline-secondary btn-sm" (click)="copiar(l.url)">Copiar</button></div>
            </div>

            <div class="sc-head mt-3">
              <p class="sc-label m-0">Excepción de comisión para este socio</p>
              <button type="button" class="btn btn-outline-primary btn-sm" *ngIf="!policyForm" (click)="nuevaPolitica(detalle.id)">Agregar excepción</button>
            </div>
            <ng-container *ngTemplateOutlet="formPolitica; context: { scope: detalle.id }"></ng-container>
            <p class="sc-muted sm" *ngIf="!detalle.policies.length">Usa la política general.</p>
            <div class="sc-pols">
              <div class="sc-pol" *ngFor="let p of detalle.policies" [class.on]="vigente(p)">
                <b>{{ num(p.ratePercent) }} %</b> · {{ modos[p.payoutMode] }}
                <span class="sc-meta">{{ p.validFrom }} → {{ p.validTo || 'sin fin' }}</span>
                <button type="button" class="btn btn-link btn-sm p-0" (click)="cerrarPolitica(p)" *ngIf="!p.validTo">Cerrar</button>
              </div>
            </div>

            <p class="sc-label mt-3">Liquidaciones</p>
            <p class="sc-muted sm" *ngIf="!detalleLiq.length">Aún no tiene liquidaciones.</p>
            <div class="sc-pols">
              <div class="sc-pol" *ngFor="let l of detalleLiq">
                <b>{{ l.period }} · {{ money(l.netAmount) }}</b>
                <span class="sc-meta">{{ l.status === 'PAID' ? 'Pagada el ' + l.paidAt : 'Por pagar' }} · bruto {{ money(l.grossAmount) }}, retención {{ money(l.retentionAmount) }}</span>
              </div>
            </div>

            <p class="sc-label mt-3">Clientes que trajo</p>
            <p class="sc-muted sm" *ngIf="!detalle.referrals.length">Todavía ningún cliente se registró con este código.</p>
            <article class="sc-ref" *ngFor="let r of detalle.referrals">
              <div class="sc-head">
                <div>
                  <b>{{ r.client || 'Cliente' }}</b> · {{ r.packageName || '—' }} · <code>{{ r.contractCode }}</code>
                  <span class="sc-st" [ngClass]="'st-' + r.status">{{ estados[r.status] || r.status }}</span>
                  <div class="sc-meta">{{ origen[r.source] || r.source }} · {{ r.createdAt | date: 'd MMM y' }}{{ r.createdBy ? ' · ' + r.createdBy : '' }}</div>
                  <div class="sc-meta warn" *ngIf="r.statusReason">{{ r.statusReason }}</div>
                </div>
                <button type="button" class="btn btn-outline-secondary btn-sm" *ngIf="r.status === 'PENDING'" (click)="reevaluar(r)">Volver a evaluar</button>
              </div>
              <div class="sc-nums" *ngIf="r.commissionTotal != null">
                <span>Base <b>{{ money(r.baseValue || 0) }}</b></span>
                <span>Tasa <b>{{ r.ratePercent }} %</b></span>
                <span>Comisión <b>{{ money(r.commissionTotal) }}</b></span>
                <span>{{ r.payoutMode ? modos[r.payoutMode] : '' }} · {{ r.installmentsCount }} cuota(s)</span>
                <span>Hasta {{ r.originalEndDate || '—' }}</span>
              </div>
              <div class="sc-nums" *ngIf="r.commissionTotal == null && r.capturedBase != null">
                <span>Valor neto del contrato <b>{{ money(r.capturedBase) }}</b></span>
              </div>
              <details *ngIf="r.installments.length">
                <summary>Ver cuotas</summary>
                <table class="table table-sm sc-table mb-0">
                  <thead><tr><th>#</th><th>Mes</th><th class="r">Valor</th><th>Estado</th></tr></thead>
                  <tbody>
                    <tr *ngFor="let q of r.installments">
                      <td>{{ q.number }}</td><td>{{ q.period }}</td><td class="r">{{ money(q.amount) }}</td>
                      <td>{{ cuotas[q.status] || q.status }}{{ q.requiresFirstPayment ? ' · al primer pago del cliente' : '' }}</td>
                    </tr>
                  </tbody>
                </table>
              </details>
            </article>
          </section>
        </ng-container>
      </div>
    </div>

    <ng-template #formPolitica let-scope="scope">
      <form class="sc-form" *ngIf="policyForm && policyForm.partnerId === scope" (ngSubmit)="guardarPolitica()">
        <div class="sc-grid">
          <label>Porcentaje<input class="form-control form-control-sm" type="number" min="0.01" max="100" step="0.01" name="pRate" [(ngModel)]="policyForm.ratePercent" required></label>
          <label>Desde<input class="form-control form-control-sm" type="month" name="pFrom" [(ngModel)]="policyForm.validFrom" required></label>
          <label>Hasta <small>(vacío = sin fin)</small><input class="form-control form-control-sm" type="month" name="pTo" [(ngModel)]="policyForm.validTo"></label>
          <fieldset class="sc-wide sc-modes">
            <legend>Forma de pago</legend>
            <label><input type="radio" name="pMode" value="UPFRONT" [(ngModel)]="policyForm.payoutMode"> <b>Pago único</b>: el 100 % cuando el cliente paga su primera factura</label>
            <label><input type="radio" name="pMode" value="MONTHLY" [(ngModel)]="policyForm.payoutMode"> <b>Mensual</b>: el 100 % dividido en los meses del primer contrato</label>
          </fieldset>
        </div>
        <div class="sc-row mt-2">
          <button type="submit" class="btn btn-primary btn-sm" [disabled]="saving">Guardar política</button>
          <button type="button" class="btn btn-outline-secondary btn-sm" (click)="policyForm = null">Cancelar</button>
        </div>
      </form>
    </ng-template>
  `,
  styles: [`
    .sc-muted { color: #64748b; } .sm { font-size: .82rem; }
    .sc-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .sc-box { border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px 16px; margin-top: 14px; }
    .sc-box h5 { font-size: 1rem; margin: 0 0 6px; }
    .sc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
    .sc-form { border: 1px solid #c7d2fe; background: #f8faff; border-radius: 12px; padding: 12px 14px; margin: 10px 0; }
    .sc-form h6 { font-size: .95rem; margin: 0 0 8px; }
    .sc-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 14px; align-items: end; }
    .sc-grid label, .sc-label { display: grid; gap: 4px; font-size: .82rem; font-weight: 600; color: #334155; margin: 0; }
    .sc-grid small { font-weight: 400; color: #94a3b8; }
    .sc-wide { grid-column: 1 / -1; } .sc-wide2 { grid-column: span 2; }
    .sc-modes { border: 0; padding: 0; margin: 0; display: grid; gap: 6px; }
    .sc-modes legend { font-size: .82rem; font-weight: 600; color: #334155; margin-bottom: 2px; }
    .sc-modes label { display: flex; gap: 8px; font-weight: 400; align-items: flex-start; }
    .sc-pols { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
    .sc-pol { border: 1px solid #e5e7eb; border-radius: 10px; padding: 8px 12px; display: grid; gap: 2px; font-size: .88rem; }
    .sc-pol.on { border-color: #8b5cf6; box-shadow: 0 0 0 1px #8b5cf6 inset; }
    .sc-meta { color: #64748b; font-size: .78rem; } .sc-meta.warn { color: #b45309; }
    .sc-table { font-size: .86rem; } .sc-table tbody tr { cursor: pointer; } .sc-table tr.sel td { background: #f5f3ff; }
    .r { text-align: right; }
    .sc-st { display: inline-block; font-size: .72rem; padding: 2px 8px; border-radius: 999px; margin-left: 6px; background: #dcfce7; color: #166534; }
    .sc-st.off, .st-CANCELLED, .st-NOT_ELIGIBLE { background: #f1f5f9; color: #475569; }
    .st-PENDING { background: #fef3c7; color: #92400e; } .st-ACTIVE { background: #ede9fe; color: #5b21b6; } .st-COMPLETED { background: #dcfce7; color: #166534; }
    .sc-detail { border-color: #c4b5fd; }
    .sc-links { display: grid; gap: 6px; }
    .sc-links div { display: grid; grid-template-columns: 90px minmax(0, 1fr) auto; gap: 8px; align-items: center; font-size: .85rem; }
    .sc-ref { border: 1px solid #e5e7eb; border-radius: 10px; padding: 10px 12px; margin-top: 8px; }
    .sc-nums { display: flex; gap: 6px 16px; flex-wrap: wrap; font-size: .85rem; color: #334155; margin-top: 6px; }
    .sc-filter { width: auto; }
    .sc-liq td { vertical-align: middle; }
    .sc-liq tbody tr { cursor: default; }
    .sc-acts { display: flex; gap: 10px; align-items: center; justify-content: flex-end; flex-wrap: wrap; }
    details summary { cursor: pointer; font-size: .82rem; color: #4f46e5; margin-top: 6px; }
    @media (max-width: 900px) { .sc-grid { grid-template-columns: 1fr; } .sc-wide2 { grid-column: auto; } .sc-links div { grid-template-columns: 1fr; } }
  `],
})
export class SociosComponent implements OnInit {
  private http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/business-partners`;
  readonly isAdmin = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('user_rol') === 'adminAuthoriza';
  readonly modos = MODOS;
  readonly estados = ESTADOS;
  readonly origen = ORIGEN;
  readonly cuotas = CUOTAS;
  socios: Partner[] = [];
  generales: Policy[] = [];
  detalle: PartnerDetail | null = null;
  partnerForm: any = null;
  policyForm: { partnerId: string | null; ratePercent: number | null; validFrom: string; validTo: string; payoutMode: PayoutMode } | null = null;
  asig = { contractCode: '', code: '', reason: '' };
  liquidaciones: Liquidation[] = [];
  liqFiltro = '';
  liqAbierta: Liquidation | null = null;
  detalleLiq: Liquidation[] = [];
  private readonly liqUrl = `${environment.apiBaseUrl}/partner-liquidations`;
  loading = false;
  saving = false;
  private readonly mes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);

  ngOnInit(): void {
    if (this.isAdmin) this.cargar();
  }

  cargar(): void {
    this.loading = true;
    this.http.get<Partner[]>(this.url).subscribe({
      next: (r) => { this.socios = r || []; this.loading = false; },
      error: () => { this.loading = false; this.fallo('No se pudieron cargar los socios'); },
    });
    this.http.get<Policy[]>(`${this.url}/policies`).subscribe({
      next: (r) => (this.generales = (r || []).filter((p) => !p.partnerId)),
    });
    this.cargarLiquidaciones();
    if (this.detalle) this.abrir(this.detalle);
  }

  cargarLiquidaciones(): void {
    const q = this.liqFiltro ? `?status=${this.liqFiltro}` : '';
    this.http.get<Liquidation[]>(`${this.liqUrl}${q}`).subscribe({
      next: (r) => (this.liquidaciones = r || []),
      error: () => this.fallo('No se pudieron cargar las liquidaciones'),
    });
  }

  verLiquidacion(l: Liquidation): void {
    if (this.liqAbierta?.id === l.id) { this.liqAbierta = null; return; }
    this.http.get<Liquidation>(`${this.liqUrl}/${l.id}`).subscribe({
      next: (d) => (this.liqAbierta = d),
      error: (e) => this.fallo('No se pudo abrir la liquidación', e),
    });
  }

  liquidarAhora(): void {
    this.saving = true;
    this.http.post<{ accruals: { accrued: number }; period: string; liquidations: number }>(`${this.liqUrl}/run`, {}).subscribe({
      next: (r) => {
        this.saving = false;
        Swal.fire({ icon: 'success', title: 'Listo', text: `Cuotas causadas: ${r.accruals?.accrued ?? 0}. Liquidaciones de ${r.period}: ${r.liquidations}.` });
        this.cargar();
      },
      error: (e) => { this.saving = false; this.fallo('No se pudo liquidar', e); },
    });
  }

  async cambiarRetencion(l: Liquidation): Promise<void> {
    const r = await Swal.fire({
      title: `Retención de ${l.partner?.name || 'el socio'}`, input: 'number', inputValue: String(l.retentionPercent),
      inputLabel: 'Porcentaje de retención en la fuente', inputAttributes: { min: '0', max: '100', step: '0.01' },
      showCancelButton: true, confirmButtonText: 'Guardar', cancelButtonText: 'Cancelar',
    });
    if (!r.isConfirmed) return;
    this.http.patch(`${this.liqUrl}/${l.id}/retention`, { retentionPercent: Number(r.value) }).subscribe({
      next: () => this.cargarLiquidaciones(),
      error: (e) => this.fallo('No se pudo cambiar la retención', e),
    });
  }

  async registrarPago(l: Liquidation): Promise<void> {
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
    const r = await Swal.fire({
      title: `Pagar ${this.money(l.netAmount)} a ${l.partner?.name || 'el socio'}`,
      html: `<p style="margin:0 0 8px;font-size:.9rem">Liquidación de ${l.period}: bruto ${this.money(l.grossAmount)}, retención ${this.money(l.retentionAmount)}.</p>`
        + `<label style="display:block;text-align:left;font-size:.85rem">Fecha del pago<input id="pagoFecha" type="date" class="swal2-input" value="${hoy}"></label>`
        + `<label style="display:block;text-align:left;font-size:.85rem">Referencia (transferencia o comprobante)<input id="pagoRef" class="swal2-input" maxlength="120"></label>`,
      showCancelButton: true, confirmButtonText: 'Registrar pago', cancelButtonText: 'Cancelar', focusConfirm: false,
      preConfirm: () => {
        const paidAt = (document.getElementById('pagoFecha') as HTMLInputElement)?.value;
        const reference = (document.getElementById('pagoRef') as HTMLInputElement)?.value.trim();
        if (!paidAt || !reference) { Swal.showValidationMessage('Escribe la fecha y la referencia del pago.'); return false; }
        return { paidAt, reference };
      },
    });
    if (!r.isConfirmed || !r.value) return;
    this.http.post(`${this.liqUrl}/${l.id}/pay`, r.value).subscribe({
      next: () => { Swal.fire({ icon: 'success', title: 'Pago registrado', text: 'FactoNet contabilizará el egreso en la próxima sincronización.' }); this.cargar(); },
      error: (e) => this.fallo('No se pudo registrar el pago', e),
    });
  }

  abrir(s: Partner): void {
    this.http.get<PartnerDetail>(`${this.url}/${s.id}`).subscribe({
      next: (d) => (this.detalle = d),
      error: () => this.fallo('No se pudo abrir el socio'),
    });
    this.http.get<Liquidation[]>(`${this.liqUrl}?partnerId=${s.id}`).subscribe({
      next: (r) => (this.detalleLiq = r || []),
      error: () => (this.detalleLiq = []),
    });
  }

  nuevoSocio(): void {
    this.partnerForm = { code: '', name: '', personType: 'J', documentType: 'NIT', documentNumber: '', email: '', phone: '', notes: '' };
  }

  editarSocio(s: Partner): void {
    this.partnerForm = { ...s };
  }

  guardarSocio(): void {
    const f = this.partnerForm;
    if (!f) return;
    this.saving = true;
    const body = { ...f, code: f.code || undefined };
    const req = f.id ? this.http.patch<Partner>(`${this.url}/${f.id}`, body) : this.http.post<Partner>(this.url, body);
    req.subscribe({
      next: (s) => {
        this.saving = false;
        this.partnerForm = null;
        Swal.fire({ icon: 'success', title: f.id ? 'Socio actualizado' : `Socio creado con el código ${s.code}`, timer: 2200, showConfirmButton: false });
        this.cargar();
        if (!f.id) this.abrir(s);
      },
      error: (e) => { this.saving = false; this.fallo('No se pudo guardar el socio', e); },
    });
  }

  nuevaPolitica(partnerId: string | null): void {
    this.policyForm = { partnerId, ratePercent: null, validFrom: this.mes, validTo: '', payoutMode: 'MONTHLY' };
  }

  guardarPolitica(): void {
    const f = this.policyForm;
    if (!f) return;
    this.saving = true;
    this.http.post(`${this.url}/policies`, { ...f, ratePercent: Number(f.ratePercent), validTo: f.validTo || null }).subscribe({
      next: () => { this.saving = false; this.policyForm = null; this.cargar(); },
      error: (e) => { this.saving = false; this.fallo('No se pudo guardar la política', e); },
    });
  }

  async cerrarPolitica(p: Policy): Promise<void> {
    const r = await Swal.fire({
      title: 'Cerrar la política', input: 'month', inputValue: this.mes, inputLabel: 'Último mes en que aplica',
      showCancelButton: true, confirmButtonText: 'Cerrar', cancelButtonText: 'Cancelar',
    });
    if (!r.isConfirmed || !r.value) return;
    this.http.patch(`${this.url}/policies/${p.id}`, { validTo: r.value }).subscribe({
      next: () => this.cargar(),
      error: (e) => this.fallo('No se pudo cerrar la política', e),
    });
  }

  asignar(): void {
    this.saving = true;
    this.http.post<Referral>(`${this.url}/referrals`, this.asig).subscribe({
      next: (r) => {
        this.saving = false;
        Swal.fire({ icon: 'success', title: 'Socio asignado', text: `${r.contractCode}: ${ESTADOS[r.status] || r.status}${r.statusReason ? ' · ' + r.statusReason : ''}` });
        this.asig = { contractCode: '', code: '', reason: '' };
        this.cargar();
      },
      error: (e) => { this.saving = false; this.fallo('No se pudo asignar el socio', e); },
    });
  }

  reevaluar(r: Referral): void {
    this.http.post<Referral>(`${this.url}/referrals/${r.id}/reevaluate`, {}).subscribe({
      next: () => this.cargar(),
      error: (e) => this.fallo('No se pudo evaluar', e),
    });
  }

  vigente(p: Policy): boolean {
    return p.validFrom <= this.mes && (!p.validTo || this.mes <= p.validTo);
  }

  enlaces(s: Partner) {
    const base = 'https://cyclonet.com.co';
    return [
      { app: 'InOut', url: `${base}/inout/?socio=${s.code}` },
      { app: 'FactoNet', url: `${base}/factonet/?socio=${s.code}` },
    ];
  }

  copiar(texto: string): void {
    navigator.clipboard?.writeText(texto).then(
      () => Swal.fire({ icon: 'success', title: 'Enlace copiado', timer: 1400, showConfirmButton: false }),
      () => undefined,
    );
  }

  num(v: string | number): number {
    return Number(v);
  }

  money(v: number): string {
    return '$' + Math.round(Number(v) || 0).toLocaleString('es-CO');
  }

  async darAcceso(s: PartnerDetail): Promise<void> {
    if (!s.email) { Swal.fire({ icon: 'info', title: 'Falta el correo', text: 'Edita el socio y escribe su correo: con él entra al portal.' }); return; }
    const ok = await Swal.fire({
      icon: 'question', title: 'Dar acceso al portal',
      text: `${s.name} podrá entrar a FactoNet con ${s.email} y ver sus clientes y comisiones. Le enviaremos un correo con las instrucciones.`,
      showCancelButton: true, confirmButtonText: 'Dar acceso', cancelButtonText: 'Cancelar',
    });
    if (!ok.isConfirmed) return;
    this.saving = true;
    this.http.post<{ email: string; created: boolean; emailed: boolean }>(`${this.url}/${s.id}/access`, {}).subscribe({
      next: (r) => {
        this.saving = false;
        Swal.fire({
          icon: r.emailed ? 'success' : 'warning', title: 'Acceso listo',
          text: (r.created ? `Creamos la cuenta ${r.email}. ` : `Usará su cuenta ${r.email}. `)
            + (r.emailed ? 'Le enviamos el correo con las instrucciones.' : 'No se pudo enviar el correo: avísale tú (si la cuenta es nueva, restablece su contraseña desde Usuarios).'),
        });
        this.abrir(s);
      },
      error: (e) => { this.saving = false; this.fallo('No se pudo dar el acceso', e); },
    });
  }

  async quitarAcceso(s: PartnerDetail): Promise<void> {
    const ok = await Swal.fire({
      icon: 'warning', title: 'Quitar acceso al portal', text: `${s.name} ya no verá sus comisiones en FactoNet. Sus comisiones siguen igual.`,
      showCancelButton: true, confirmButtonText: 'Quitar acceso', cancelButtonText: 'Cancelar',
    });
    if (!ok.isConfirmed) return;
    this.saving = true;
    this.http.delete(`${this.url}/${s.id}/access`).subscribe({
      next: () => { this.saving = false; this.abrir(s); },
      error: (e) => { this.saving = false; this.fallo('No se pudo quitar el acceso', e); },
    });
  }

  private fallo(titulo: string, e?: any): void {
    const msg = e?.error?.message;
    Swal.fire({ icon: 'error', title: titulo, text: Array.isArray(msg) ? msg.join(' ') : msg || undefined });
  }
}
