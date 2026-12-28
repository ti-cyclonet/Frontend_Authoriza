import { isServerChange } from './onprem-installer-dialog';

describe('Instalador en sitio: cambio de servidor', () => {
  it('no hay cambio la primera vez ni si el código es el mismo escrito de otra forma', () => {
    expect(isServerChange(null, '7K2M-QX9D-4HVA-R8TN')).toBeFalse();
    expect(isServerChange('7K2M-QX9D-4HVA-R8T0', '7k2m qx9d 4hva r8to')).toBeFalse();
    expect(isServerChange('7K2M-QX9D-4HVA-R8TN', '')).toBeFalse();
  });

  it('detecta otro servidor', () => {
    expect(isServerChange('7K2M-QX9D-4HVA-R8TN', 'AAAA-BBBB-CCCC-DDDD')).toBeTrue();
  });
});
