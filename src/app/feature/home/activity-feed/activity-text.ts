import { ActivityEvent, ActivityKind } from '../../../shared/services/dashboard/dashboard.service';
import { appLabel, money } from '../ecosystem/ecosystem-text';

export type ActivityGroup = 'money' | 'contracts' | 'people' | 'access';
export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'muted';

export interface ActivityRow {
  id: string;
  group: ActivityGroup;
  icon: string;
  tone: Tone;
  title: string;
  detail: string;
  /** Lo que alguien debe hacer, si falta algo. */
  todo: string | null;
  /** Hora ('9:40 a. m.'); vacía si solo se sabe el día. */
  time: string;
  link: string;
}
export interface ActivityDay { day: string; label: string; rows: ActivityRow[] }

const TZ = 'America/Bogota';
const LOOK: Record<ActivityKind, { group: ActivityGroup; icon: string; tone: Tone; link: string }> = {
  payment: { group: 'money', icon: 'cash-coin', tone: 'good', link: '/contracts' },
  reported: { group: 'money', icon: 'hourglass-split', tone: 'warn', link: '/contracts' },
  invoice: { group: 'money', icon: 'receipt', tone: 'info', link: '/contracts' },
  contract: { group: 'contracts', icon: 'file-earmark-plus-fill', tone: 'good', link: '/contracts' },
  signed: { group: 'contracts', icon: 'pen-fill', tone: 'info', link: '/contracts' },
  activated: { group: 'contracts', icon: 'file-earmark-check-fill', tone: 'good', link: '/contracts' },
  stopped: { group: 'contracts', icon: 'pause-circle-fill', tone: 'bad', link: '/contracts' },
  plan: { group: 'contracts', icon: 'arrow-left-right', tone: 'info', link: '/contracts' },
  einvoicing: { group: 'contracts', icon: 'receipt-cutoff', tone: 'info', link: '/contracts' },
  onprem: { group: 'contracts', icon: 'hdd-stack-fill', tone: 'info', link: '/contracts' },
  user: { group: 'people', icon: 'person-plus-fill', tone: 'info', link: '/users' },
  deleted: { group: 'people', icon: 'person-dash-fill', tone: 'bad', link: '/users' },
  access: { group: 'access', icon: 'box-arrow-in-right', tone: 'muted', link: '/users' },
};
const TODO: Record<string, string> = {
  'client-sign': 'Falta la firma del cliente', 'admin-sign': 'Falta tu firma', 'confirm-email': 'Falta confirmar el correo', approve: 'Falta aprobarlo',
};
const STOPPED: Record<string, string> = { SUSPENDED: 'suspendido', CANCELLED: 'cancelado', EXPIRED: 'vencido', TERMINATED: 'terminado' };

/** «Ana, Luis y 3 más». */
export function peopleText(names: string[], max = 3): string {
  if (names.length <= 1) return names[0] || '';
  const shown = names.slice(0, names.length > max ? max : names.length - 1);
  return `${shown.join(', ')} y ${names.length > max ? `${names.length - max} más` : names[names.length - 1]}`;
}

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');
const times = (n: number) => (n === 1 ? '1 vez' : `${n} veces`);

function sentence(e: ActivityEvent): { title: string; detail: string } {
  const app = e.application ? appLabel(e.application) : '';
  // «InOut PRO» ya dice la app: no se repite
  const plan = e.plan && app && !e.plan.toLowerCase().includes(app.toLowerCase()) ? `${app} ${e.plan}` : e.plan || app;
  const about = join(plan, e.code);
  switch (e.kind) {
    case 'payment': return { title: `${e.who} pagó ${money(e.value || 0)}`, detail: about };
    case 'reported': return { title: `${e.who} reportó un pago de ${money(e.value || 0)}`, detail: about };
    case 'invoice': return e.count
      ? { title: `${e.count} facturas emitidas por ${money(e.value || 0)}`, detail: peopleText(e.people || []) }
      : { title: `Factura de ${money(e.value || 0)} para ${e.who}`, detail: about };
    case 'contract': return { title: e.newClient ? `Cliente nuevo: ${e.who}` : `Contrato nuevo de ${e.who}`, detail: about };
    case 'signed': return { title: `${e.who} firmó su contrato`, detail: about };
    case 'activated': return { title: `Contrato activado: ${e.who}`, detail: about };
    case 'stopped': return { title: `Contrato ${STOPPED[e.status || ''] || 'detenido'}: ${e.who}`, detail: about };
    case 'plan': return { title: `${e.who} cambió de plan`, detail: join(app, `${e.fromPlan} → ${e.plan}`) };
    case 'einvoicing': return { title: `${e.who} pidió facturación electrónica`, detail: '' };
    case 'onprem': return { title: `${e.who} pidió InOut en su servidor`, detail: '' };
    case 'deleted': return { title: `Usuario eliminado: ${e.who}`, detail: '' };
    case 'user':
      if (e.count) return { title: `${e.count} clientes nuevos en la tienda de ${e.business || 'un negocio'}`, detail: peopleText(e.people || []) };
      if (e.storeClient) return { title: `Cliente nuevo de tienda: ${e.who}`, detail: e.business ? `Tienda de ${e.business}` : '' };
      return { title: `Usuario nuevo: ${e.who}`, detail: e.business ? `Equipo de ${e.business}` : '' };
    case 'access': return { title: `${e.who} entró ${times(e.count || 1)}`, detail: (e.apps || []).map(appLabel).join(', ') };
  }
}

const timeOf = (e: ActivityEvent) => (e.dateOnly ? '' : new Date(e.at).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: TZ }));

export function toRow(e: ActivityEvent): ActivityRow {
  return { id: e.id, ...LOOK[e.kind], ...sentence(e), todo: e.pending ? TODO[e.pending] : null, time: timeOf(e) };
}

/** En la vista general, los accesos de un día caben en una línea. */
function accessSummary(day: string, events: ActivityEvent[]): ActivityRow {
  const total = events.reduce((s, e) => s + (e.count || 1), 0);
  return {
    ...toRow(events[0]),
    id: `accesses:${day}`,
    title: events.length === 1 ? toRow(events[0]).title : `${events.length} personas entraron ${times(total)}`,
    detail: events.length === 1 ? toRow(events[0]).detail : peopleText(events.map((e) => e.who)),
    time: events.length === 1 ? toRow(events[0]).time : '',
  };
}

const dayKey = (d: Date) => new Date(d.getTime() - 5 * 3600_000).toISOString().slice(0, 10);

export function dayLabel(day: string, now: Date): string {
  if (day === dayKey(now)) return 'Hoy';
  if (day === dayKey(new Date(now.getTime() - 86_400_000))) return 'Ayer';
  const text = new Date(`${day}T17:00:00Z`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Días con sus filas, de lo más nuevo a lo más viejo. Cada día cierra con sus accesos. */
export function buildDays(events: ActivityEvent[], group: ActivityGroup | 'all', limit: number, now: Date): { days: ActivityDay[]; total: number } {
  const byDay = new Map<string, ActivityEvent[]>();
  for (const e of events) {
    if (!LOOK[e.kind] || (group !== 'all' && LOOK[e.kind].group !== group)) continue;
    byDay.set(e.day, [...(byDay.get(e.day) || []), e]);
  }
  const days: ActivityDay[] = [];
  let total = 0;
  for (const day of [...byDay.keys()].sort().reverse()) {
    const list = byDay.get(day)!;
    const access = list.filter((e) => e.kind === 'access');
    const rows = group === 'access' ? access.map(toRow)
      : [...list.filter((e) => e.kind !== 'access').map(toRow), ...(access.length ? [accessSummary(day, access)] : [])];
    const room = Math.max(0, limit - total);
    total += rows.length;
    if (room) days.push({ day, label: dayLabel(day, now), rows: rows.slice(0, room) });
  }
  return { days, total };
}
