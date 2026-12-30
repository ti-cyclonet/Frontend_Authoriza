import { Contract, ContractNovelty, ContractNoveltyType } from '../../shared/model/contract.model';

type Lang = 'es' | 'en';

/** En este orden salen los botones de filtro: primero lo más grave. */
export const NOVELTY_TYPES: ContractNoveltyType[] = [
  'SUSPENDED', 'OVERDUE', 'EXPIRED', 'PAYMENT_REVIEW', 'EXPIRING', 'ISSUE_PENDING', 'CYCLONET_SIGNATURE', 'CLIENT_SIGNATURE',
];

const FILTER_LABELS: Record<ContractNoveltyType, Record<Lang, string>> = {
  SUSPENDED: { es: 'Suspendidos', en: 'Suspended' },
  OVERDUE: { es: 'En mora', en: 'Overdue' },
  EXPIRED: { es: 'Vencidos', en: 'Past end date' },
  PAYMENT_REVIEW: { es: 'Pago por verificar', en: 'Payment to verify' },
  EXPIRING: { es: 'Vencen en 30 días', en: 'Ending in 30 days' },
  ISSUE_PENDING: { es: 'Por emitir', en: 'To be issued' },
  CYCLONET_SIGNATURE: { es: 'Falta firma de CycloNet', en: 'Awaiting CycloNet signature' },
  CLIENT_SIGNATURE: { es: 'Falta firma del cliente', en: 'Awaiting client signature' },
};

export function noveltyFilterLabel(type: ContractNoveltyType, lang: string): string {
  return FILTER_LABELS[type][lang === 'es' ? 'es' : 'en'];
}

/** Texto de la novedad en la fila: «En mora hace 12 días · $ 85.000». */
export function noveltyText(n: ContractNovelty, lang: string): string {
  const es = lang === 'es';
  const days = n.days ?? 0;
  const count = n.count ?? 0;
  const d = es ? `${days} ${days === 1 ? 'día' : 'días'}` : `${days} ${days === 1 ? 'day' : 'days'}`;
  const amount = n.amount ? ` · $ ${n.amount.toLocaleString('es-CO')}` : '';
  switch (n.type) {
    case 'SUSPENDED': return es ? 'Servicio suspendido' : 'Service suspended';
    case 'OVERDUE': {
      const many = count > 1 ? (es ? `${count} facturas en mora` : `${count} overdue invoices`) : (es ? 'En mora' : 'Overdue');
      return (es ? `${many} hace ${d}` : `${many} for ${d}`) + amount;
    }
    case 'EXPIRED': return es ? `Venció hace ${d} y sigue activo` : `Ended ${d} ago, still active`;
    case 'PAYMENT_REVIEW': return (es ? (count > 1 ? `${count} pagos por verificar` : 'Pago por verificar') : (count > 1 ? `${count} payments to verify` : 'Payment to verify')) + amount;
    case 'EXPIRING': return days === 0 ? (es ? 'Vence hoy' : 'Ends today') : es ? `Vence en ${d}` : `Ends in ${d}`;
    case 'ISSUE_PENDING': return es ? 'Falta emitirlo' : 'Not issued yet';
    default: return noveltyFilterLabel(n.type, lang);
  }
}

/** 0: algo grave · 1: algo por hacer · 2: al día. */
export function noveltyRank(contract: Contract): number {
  const list = contract.novelties || [];
  return list.some((n) => n.severity === 'high') ? 0 : list.length ? 1 : 2;
}

/** Con novedades primero; dentro de cada grupo se conserva el orden que traía la lista. */
export function noveltiesFirst(contracts: Contract[]): Contract[] {
  return [...contracts].sort((a, b) => noveltyRank(a) - noveltyRank(b));
}
