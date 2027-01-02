import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { DashboardService, EcosystemApp, EcosystemIndicators, RevenueChangeType } from '../../../shared/services/dashboard/dashboard.service';
import { DeployText, Fact, appFacts, appLabel, compactMoney, deployText, money } from './ecosystem-text';

/** El servidor guarda la consulta a las apps 5 minutos: pedirla más seguido no trae nada nuevo. */
const REFRESH_MS = 5 * 60_000;

interface AppRow extends EcosystemApp { label: string; facts: Fact[]; deployInfo: DeployText | null }

/**
 * Uso y salud de las aplicaciones, clientes que pagan y no las usan, paso de
 * gratis a pago y movimiento del ingreso mensual (solo adminAuthoriza).
 */
@Component({
  selector: 'app-ecosystem',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './ecosystem.component.html',
  styleUrl: './ecosystem.component.css',
})
export class EcosystemComponent implements OnInit, OnDestroy {
  private dashboard = inject(DashboardService);
  private timer: any;
  private sub?: Subscription;

  data: EcosystemIndicators | null = null;
  apps: AppRow[] = [];
  bars: { label: string; value: number; pct: number; current: boolean }[] = [];
  failed = false;

  readonly money = money;
  readonly compact = compactMoney;
  readonly appLabel = appLabel;
  readonly changeLabels: Record<RevenueChangeType, string> = { NEW: 'Nuevo', EXPANDED: 'Creció', REDUCED: 'Bajó', LOST: 'Perdido' };

  ngOnInit(): void {
    this.load();
    this.timer = setInterval(() => { if (!document.hidden) this.load(); }, REFRESH_MS);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.sub?.unsubscribe();
  }

  load(): void {
    this.sub?.unsubscribe();
    this.sub = this.dashboard.getEcosystem().subscribe({
      next: (d) => {
        this.data = d;
        this.failed = false;
        this.apps = d.apps.map((a) => ({ ...a, label: appLabel(a.application), facts: appFacts(a), deployInfo: a.deploy ? deployText(a.deploy.result) : null }));
        const max = Math.max(1, ...d.revenue.history.map((h) => h.value));
        this.bars = d.revenue.history.map((h) => ({ label: this.monthName(h.month, 'short'), value: h.value, pct: Math.round((h.value / max) * 100), current: h.month === d.revenue.month }));
      },
      error: () => (this.failed = true),
    });
  }

  get appsDown(): number { return this.apps.filter((a) => !a.up).length; }

  monthName(month: string, style: 'long' | 'short' = 'long'): string {
    const [y, m] = month.split('-').map(Number);
    return new Intl.DateTimeFormat('es-CO', { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1))).replace('.', '');
  }

  trackByApp = (_: number, a: AppRow) => a.application;
}
