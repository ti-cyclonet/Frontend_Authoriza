import { ActivityEvent } from '../../../shared/services/dashboard/dashboard.service';
import { buildDays, peopleText, toRow } from './activity-text';

const ev = (e: Partial<ActivityEvent>): ActivityEvent => ({ id: 'x', kind: 'payment', at: '2026-12-31T15:00:00Z', day: '2026-12-31', who: 'Ferretería', ...e });
const now = new Date('2027-01-01T15:00:00Z');

describe('Actividad reciente', () => {
  it('cuenta qué pasó, con quién y por cuánto', () => {
    expect(toRow(ev({ value: 85000, plan: 'PRO', application: 'Inout', code: 'DF9' }))).toEqual(jasmine.objectContaining({ title: 'Ferretería pagó $85.000', detail: 'InOut PRO · DF9' }));
    expect(toRow(ev({ kind: 'contract', newClient: true, pending: 'client-sign' }))).toEqual(jasmine.objectContaining({ title: 'Cliente nuevo: Ferretería', todo: 'Falta la firma del cliente' }));
    expect(toRow(ev({ dateOnly: true })).time).toBe('');
  });

  it('nombra a las personas sin alargarse', () => {
    expect(peopleText(['A', 'B'])).toBe('A y B');
    expect(peopleText(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C y 2 más');
  });

  it('agrupa por días y resume los accesos en una línea', () => {
    const events = [
      ev({ id: 'a1', kind: 'access', who: 'Ana', count: 3 }), ev({ id: 'a2', kind: 'access', who: 'Luis', count: 1 }), ev({ id: 'p', value: 10 }),
      ev({ id: 'q', day: '2027-01-01', at: '2027-01-01T14:00:00Z', value: 5 }),
    ];
    const all = buildDays(events, 'all', 10, now);
    expect(all.days.map((d) => [d.label, d.rows.length])).toEqual([['Hoy', 1], ['Ayer', 2]]);
    expect(all.days[1].rows[1].title).toBe('2 personas entraron 4 veces');
    expect(buildDays(events, 'access', 10, now).total).toBe(2);
    expect(buildDays(events, 'all', 1, now)).toEqual(jasmine.objectContaining({ total: 3, days: [jasmine.objectContaining({ label: 'Hoy' })] }));
  });
});
