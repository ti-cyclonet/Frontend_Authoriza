import { EcosystemApp } from '../../../shared/services/dashboard/dashboard.service';

export const APP_LABELS: Record<string, string> = { Inout: 'InOut' };
export const appLabel = (name: string) => APP_LABELS[name] || name;

export const money = (v: number) => '$' + Math.round(v || 0).toLocaleString('es-CO');
export function compactMoney(value: number): string {
  const v = Math.round(value || 0);
  if (Math.abs(v) >= 1_000_000) return '$' + (v / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' M';
  return money(v);
}
const plural = (n: number, one: string, many: string) => `${n.toLocaleString('es-CO')} ${n === 1 ? one : many}`;

export interface Fact { text: string; warn?: boolean }

/** Las cifras propias de cada app, en frases cortas. */
export function appFacts(app: EcosystemApp): Fact[] {
  const m = app.metrics;
  if (!m) return [];
  const n = (k: string) => Number(m[k]) || 0;
  const commission: Fact[] = n('commissionAccrued')
    ? [{ text: `${money(n('commissionAccrued'))} de comisión sin facturar (${plural(n('commissionUsers'), 'usuario', 'usuarios')})` }] : [];
  switch (app.application) {
    case 'Inout': return [
      { text: `${compactMoney(n('soldMonth'))} vendidos por los negocios este mes (el anterior, ${compactMoney(n('soldPrevMonth'))})` },
      { text: `${plural(n('onlineOrdersMonth'), 'pedido', 'pedidos')} de tiendas online` + (n('onlineOrdersMonth') ? ` por ${compactMoney(n('onlineOrdersValue'))}` : '') },
    ];
    case 'Shotra': return [
      { text: n('requests30') ? `${n('requestsWithProposals30')} de ${plural(n('requests30'), 'solicitud recibió', 'solicitudes recibieron')} propuestas` : 'Sin solicitudes en 30 días' },
      { text: plural(n('completed30'), 'trabajo terminado', 'trabajos terminados') },
      ...(n('openDisputes') ? [{ text: plural(n('openDisputes'), 'disputa abierta', 'disputas abiertas'), warn: true }] : []),
      ...commission,
    ];
    case 'Magenta': return [
      { text: `${plural(n('orders30'), 'orden nueva', 'órdenes nuevas')} y ${plural(n('completed30'), 'terminada', 'terminadas')}` },
      ...commission,
    ];
    case 'Kiri': return [{ text: n('invited') ? `${n('invitedPaying')} de ${plural(n('invited'), 'invitado ya pagó', 'invitados ya pagaron')} un plan` : 'Sin invitados todavía' }];
    case 'Kotiza': return [{ text: `${plural(n('quotes30'), 'cotización', 'cotizaciones')} y ${plural(n('appointments30'), 'cita', 'citas')}` }];
    default: return [];
  }
}

export interface DeployText { text: string; tone: 'ok' | 'warn' | 'bad' }

export function deployText(result: string): DeployText {
  switch (result) {
    case 'success': return { text: 'Desplegada', tone: 'ok' };
    case 'running': return { text: 'Despliegue en curso', tone: 'warn' };
    case 'cancelled': return { text: 'Despliegue cancelado', tone: 'bad' };
    default: return { text: 'Despliegue fallido', tone: 'bad' };
  }
}
