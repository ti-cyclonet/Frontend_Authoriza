import { PaymentPlanState, addMonths, termMonths } from './payment-plan-state';

describe('PaymentPlanState · forma de pago', () => {
  const make = (value = 2400000) => { const s = new PaymentPlanState(); s.setContract(value, '2027-01-31', '2028-01-30'); return s; };
  const rows = (s: PaymentPlanState) => s.rows.map((r) => [r.dueDate, r.amount]);

  it('suma meses sin saltarse de mes y cuenta la vigencia', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2027-11-30', 3)).toBe('2028-02-29');
    expect(termMonths('2027-01-01', '2027-12-31')).toBe(12);
    expect(termMonths('2027-01-15', '2029-01-14')).toBe(24);
  });

  it('100 % al inicio: un solo pago el día que empieza', () => {
    const s = make(); s.choose('FULL');
    expect(rows(s)).toEqual([['2027-01-31', 2400000]]);
    expect(s.problem).toBeNull();
  });

  it('anticipo del 50 % y el saldo en 3 pagos', () => {
    const s = make(1000000); s.choose('ADVANCE');
    expect(rows(s)).toEqual([['2027-01-31', 500000], ['2027-02-28', 166666], ['2027-03-31', 166666], ['2027-04-30', 166668]]);
    expect(s.total).toBe(1000000);
    expect(s.plan!.type).toBe('ADVANCE');
  });

  it('cuotas iguales cada 3 meses; si pasan del fin del contrato, avisa', () => {
    const s = make(); s.count = 4; s.everyMonths = 3; s.choose('INSTALLMENTS');
    expect(rows(s).map((r) => r[0])).toEqual(['2027-01-31', '2027-04-30', '2027-07-31', '2027-10-31']);
    s.count = 6; s.recalculate();
    expect(s.problem).toEqual({ key: 'afterEnd', n: 5 });
  });

  it('a la medida: lo escrito se respeta y debe sumar el valor del contrato', () => {
    const s = make(); s.choose('CUSTOM');
    s.rows[0].amount = 1000000; s.edited = true;
    expect(s.problem).toEqual({ key: 'missing' });
    s.addRow();
    expect(rows(s)[1]).toEqual(['2027-02-28', 1400000]);
    expect(s.problem).toBeNull();
    s.setContract(3000000, '2027-01-31', '2028-01-30');
    expect(s.rows.length).toBe(2);
    expect(s.difference).toBe(600000);
  });

  it('mes a mes no tiene plan y exige un día válido', () => {
    const s = make();
    expect(s.plan).toBeNull();
    s.payday = 40;
    expect(s.problem).toEqual({ key: 'payday' });
  });

  it('abre un contrato guardado tal como está', () => {
    const plan: any = { type: 'ADVANCE', installments: [{ number: 1, dueDate: '2027-01-31', amount: 600000 }, { number: 2, dueDate: '2027-03-10', amount: 1400000 }] };
    const s = PaymentPlanState.from({ mode: 'ANNUAL', value: '2000000.00', startDate: '2027-01-31', endDate: '2028-01-30', paymentPlan: plan });
    s.setContract('2000000.00', '2027-01-31', '2028-01-30');
    expect([s.option, s.advancePct, s.count, s.rows.length, s.problem]).toEqual(['ADVANCE', 30, 1, 2, null] as any);
    expect(PaymentPlanState.from({ mode: 'ANNUAL', value: 1 }).option).toBe('ANNUAL');
  });
});
