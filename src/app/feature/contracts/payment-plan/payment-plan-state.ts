import { PaymentInstallment, PaymentPlan, PaymentPlanType } from '../../../shared/model/payment-plan.model';

/** MONTHLY, SEMIANNUAL y ANNUAL se repiten; los demás son planes con cuotas fijas. */
export type PaymentOption = 'MONTHLY' | 'SEMIANNUAL' | 'ANNUAL' | PaymentPlanType;

export const MAX_INSTALLMENTS = 60;
const MAX_AMOUNT = 99_999_999;

const pad = (n: number) => String(n).padStart(2, '0');

/** Suma meses sin saltarse de mes: 31 de enero + 1 = 28 (o 29) de febrero. */
export function addMonths(ymd: string, months: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const first = new Date(y, m - 1 + months, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(Math.min(d, last))}`;
}

/** Meses entre las fechas del contrato (12 si falta alguna). */
export function termMonths(start?: string | null, end?: string | null): number {
  if (!start || !end || end <= start) return 12;
  const [y1, m1, d1] = start.split('-').map(Number);
  const [y2, m2, d2] = end.split('-').map(Number);
  return Math.max(1, Math.round((y2 - y1) * 12 + (m2 - m1) + (d2 + 1 - d1) / 30));
}

/** Reparte en pesos enteros; la última cuota absorbe la diferencia. */
export function split(total: number, parts: number): number[] {
  const each = Math.floor(total / parts);
  return Array.from({ length: parts }, (_, i) => (i === parts - 1 ? Math.round((total - each * (parts - 1)) * 100) / 100 : each));
}

/** Forma de pago de un contrato mientras se crea o se edita. */
export class PaymentPlanState {
  option: PaymentOption = 'MONTHLY';
  payday: number | null = 1;
  advancePct: number | null = 50;
  /** ADVANCE: pagos del saldo. INSTALLMENTS: total de cuotas. */
  count: number | null = 3;
  everyMonths = 1;
  rows: PaymentInstallment[] = [];
  /** Alguien cambió una fecha o un valor a mano. */
  edited = false;

  value = 0;
  startDate = '';
  endDate = '';

  static from(contract: { mode?: string; payday?: number | null; value?: number | string; startDate?: string; endDate?: string; paymentPlan?: PaymentPlan | null }): PaymentPlanState {
    const s = new PaymentPlanState();
    s.value = Number(contract.value) || 0;
    s.startDate = contract.startDate || '';
    s.endDate = contract.endDate || '';
    s.payday = contract.payday || 1;
    const plan = contract.paymentPlan;
    if (!plan?.installments?.length) {
      s.option = (contract.mode as PaymentOption) || 'MONTHLY';
      return s;
    }
    s.option = plan.type;
    s.rows = plan.installments.map((r) => ({ dueDate: r.dueDate, amount: Number(r.amount) }));
    s.count = plan.type === 'ADVANCE' ? Math.max(1, s.rows.length - 1) : s.rows.length;
    if (plan.type === 'ADVANCE' && s.value > 0) s.advancePct = Math.round((s.rows[0].amount / s.value) * 1000) / 10;
    // Un plan guardado se respeta tal cual hasta que se pida recalcularlo
    s.edited = true;
    return s;
  }

  get isPlan(): boolean {
    return !['MONTHLY', 'SEMIANNUAL', 'ANNUAL'].includes(this.option);
  }

  /** Valor, inicio y fin del contrato: si cambian, se recalculan las cuotas que nadie ha tocado. */
  setContract(value: unknown, startDate: string, endDate: string): void {
    this.value = Number(value) || 0;
    this.startDate = startDate || '';
    this.endDate = endDate || '';
    if (!this.edited) this.build();
  }

  choose(option: PaymentOption): void {
    this.option = option;
    this.recalculate();
  }

  recalculate(): void {
    this.edited = false;
    this.build();
  }

  addRow(): void {
    const last = this.rows[this.rows.length - 1];
    const missing = this.difference;
    this.rows.push({
      dueDate: last?.dueDate ? addMonths(last.dueDate, 1) : this.startDate,
      amount: missing > 0 ? missing : 0,
    });
    this.edited = true;
  }

  removeRow(index: number): void {
    this.rows.splice(index, 1);
    this.edited = true;
  }

  private build(): void {
    if (!this.isPlan) { this.rows = []; return; }
    const { value, startDate } = this;
    if (!(value > 0) || !startDate) { this.rows = []; return; }
    const count = Math.min(MAX_INSTALLMENTS, Math.max(1, Math.floor(Number(this.count) || 1)));
    let amounts: number[];
    if (this.option === 'FULL' || this.option === 'CUSTOM') {
      amounts = [value];
    } else if (this.option === 'ADVANCE') {
      const advance = Math.round((value * Math.min(99, Math.max(1, Number(this.advancePct) || 50))) / 100);
      amounts = [advance, ...split(value - advance, Math.min(count, MAX_INSTALLMENTS - 1))];
    } else {
      amounts = split(value, count);
    }
    this.rows = amounts.map((amount, i) => ({ dueDate: addMonths(startDate, i * this.everyMonths), amount }));
  }

  get total(): number {
    return this.rows.reduce((s, r) => s + Math.round((Number(r.amount) || 0) * 100), 0) / 100;
  }

  /** Lo que falta (positivo) o sobra (negativo) para llegar al valor del contrato. */
  get difference(): number {
    return Math.round((this.value - this.total) * 100) / 100;
  }

  /** Primer problema por resolver (clave de traducción y número de cuota), o null. */
  get problem(): { key: string; n?: number } | null {
    if (this.option === 'MONTHLY') {
      const day = Number(this.payday);
      return Number.isInteger(day) && day >= 1 && day <= 31 ? null : { key: 'payday' };
    }
    if (!this.isPlan) return null;
    if (!(this.value > 0)) return { key: 'needValue' };
    if (!this.startDate) return { key: 'needStart' };
    if (!this.rows.length) return { key: 'empty' };
    if (this.rows.length > MAX_INSTALLMENTS) return { key: 'tooMany' };
    for (let i = 0; i < this.rows.length; i++) {
      const { dueDate, amount } = this.rows[i];
      const n = i + 1;
      if (!dueDate) return { key: 'date', n };
      if (!(Number(amount) > 0)) return { key: 'amount', n };
      if (Number(amount) > MAX_AMOUNT) return { key: 'max', n };
      if (i > 0 && dueDate <= this.rows[i - 1].dueDate) return { key: 'order', n };
      if (dueDate < this.startDate) return { key: 'beforeStart', n };
      if (this.endDate && dueDate > this.endDate) return { key: 'afterEnd', n };
    }
    return this.difference === 0 ? null : { key: this.difference > 0 ? 'missing' : 'exceeds' };
  }

  get plan(): PaymentPlan | null {
    if (!this.isPlan) return null;
    return {
      type: this.option as PaymentPlanType,
      installments: this.rows.map((r) => ({ dueDate: r.dueDate, amount: Number(r.amount) })),
    };
  }
}
