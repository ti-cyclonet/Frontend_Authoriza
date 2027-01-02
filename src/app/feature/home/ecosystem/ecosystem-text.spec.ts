import { EcosystemApp } from '../../../shared/services/dashboard/dashboard.service';
import { appFacts, deployText } from './ecosystem-text';

const app = (application: string, metrics: Record<string, number> | null) => ({ application, metrics } as EcosystemApp);

describe('Textos de uso de las aplicaciones', () => {
  it('Shotra resalta las disputas abiertas y muestra la comisión pendiente', () => {
    const f = appFacts(app('Shotra', { requests30: 10, requestsWithProposals30: 7, completed30: 1, openDisputes: 1, commissionAccrued: 15400, commissionUsers: 2 }));
    expect(f.map((x) => x.text)).toEqual([
      '7 de 10 solicitudes recibieron propuestas', '1 trabajo terminado', '1 disputa abierta', '$15.400 de comisión sin facturar (2 usuarios)',
    ]);
    expect(f[2].warn).toBeTrue();
  });
  it('sin datos no inventa cifras', () => {
    expect(appFacts(app('Inout', null))).toEqual([]);
  });
  it('un despliegue cancelado se marca como problema', () => {
    expect(deployText('cancelled').tone).toBe('bad');
    expect(deployText('success').tone).toBe('ok');
  });
});
