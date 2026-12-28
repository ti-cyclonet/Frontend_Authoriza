import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { of } from 'rxjs';
import { AddContractComponent } from './add-contract.component';
import { UserService } from '../../../shared/services/user/user.service';
import { PackageService } from '../../../shared/services/packages/package.service';
import { ContractService } from '../../../shared/services/contracts/contract.service';
import { TranslationService } from '../../../shared/services/translation.service';

describe('AddContractComponent · valor del contrato', () => {
  const rolConfig = [{ price: '0', totalAccount: 5 }];
  const base = { description: '', targetApplication: 'Inout', configurations: rolConfig, images: [] };
  const pro: any = { ...base, id: 'pro', name: 'CN-01 PRO', price: '119900.00', annualPrice: '1366800.00', isBillable: true };
  const onprem: any = { ...base, id: 'onp', name: 'INOUT ON-PREMISE', price: '0.00', annualPrice: null, isBillable: true };
  const pruebas: any = { ...base, id: 'dev', name: 'INOUT [Pruebas]', price: '0.00', isBillable: false };
  let fixture: ComponentFixture<AddContractComponent>;
  let c: AddContractComponent;
  let contracts: jasmine.SpyObj<ContractService>;

  const input = () => fixture.nativeElement.querySelector('#contract-value') as HTMLInputElement;
  const help = () => (fixture.nativeElement.querySelector('#contract-value-help') as HTMLElement).innerText.replace(/\s+/g, ' ').trim();
  const send = () => fixture.nativeElement.querySelector('#sendBtn') as HTMLButtonElement;
  const write = (value: string) => { input().value = value; input().dispatchEvent(new Event('input')); fixture.detectChanges(); };
  const pick = (option: string) => {
    (fixture.nativeElement.querySelector(`.pp-option input[value="${option}"]`) as HTMLInputElement).click();
    fixture.detectChanges();
    fixture.detectChanges();
  };
  const choose = (pkg: any) => {
    c.selectedUser = { id: 'u-1', strUserName: 'a@x.co' } as any;
    c.onSelectPackage(pkg);
    c.contractForm.patchValue({ startDate: '2027-01-01', endDate: '2027-12-31' });
    c.step1 = false; c.step3 = true;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    contracts = jasmine.createSpyObj('ContractService', ['createContract', 'validateCodePrefix', 'checkPartnerCode']);
    contracts.createContract.and.returnValue(of({} as any));
    await TestBed.configureTestingModule({
      imports: [AddContractComponent],
      providers: [
        { provide: UserService, useValue: { getUsers: () => of([]) } },
        { provide: PackageService, useValue: { getAllPackages: () => of([pro, onprem, pruebas]) } },
        { provide: ContractService, useValue: contracts },
      ],
    }).compileComponents();
    const t: any = TestBed.inject(TranslationService);
    t.setLanguage?.('es');
    fixture = TestBed.createComponent(AddContractComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('InOut en sitio: el valor se escribe y es obligatorio', () => {
    choose(onprem);
    expect(input().value).toBe('');
    expect(send().disabled).toBeTrue();
    expect(help()).toContain('escribe el valor pactado');
    write('0');
    expect(send().disabled).toBeTrue();
    write('2400000');
    expect(fixture.nativeElement.querySelector('app-payment-plan').innerText).toContain('$ 200.000 COP');
    expect(send().disabled).toBeFalse();
    c.submitContract();
    const sent = contracts.createContract.calls.mostRecent().args[0];
    expect(sent).toEqual(jasmine.objectContaining({ packageId: 'onp', value: 2400000, mode: 'MONTHLY', payday: 1 }));
    expect('paymentPlan' in sent).toBeFalse();
  });

  it('anticipo del 50 % y saldo: envía las cuotas pactadas', () => {
    choose(onprem);
    write('2400000');
    pick('ADVANCE');
    expect(fixture.nativeElement.querySelectorAll('.pp-row').length).toBe(4);
    c.submitContract();
    expect(contracts.createContract.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
      mode: 'ANNUAL',
      paymentPlan: { type: 'ADVANCE', installments: [
        { dueDate: '2027-01-01', amount: 1200000 }, { dueDate: '2027-02-01', amount: 400000 },
        { dueDate: '2027-03-01', amount: 400000 }, { dueDate: '2027-04-01', amount: 400000 }] },
    }));
  });

  it('no deja enviar si las cuotas no suman el valor', () => {
    choose(onprem);
    write('2400000');
    pick('CUSTOM');
    expect(send().disabled).toBeFalse();
    const amount = fixture.nativeElement.querySelector('.pp-money input') as HTMLInputElement;
    amount.value = '1000000'; amount.dispatchEvent(new Event('input')); fixture.detectChanges();
    expect(send().disabled).toBeTrue();
    expect(fixture.nativeElement.querySelector('.pp-problem').innerText).toContain('$ 1.400.000 COP');
  });

  it('un plan con precio lo sugiere, y se puede cambiar', () => {
    choose(pro);
    expect(Number(input().value)).toBe(119900 * 12);
    pick('FULL');
    expect(Number(input().value)).toBe(1366800);
    write('1000000');
    pick('INSTALLMENTS');
    expect(Number(input().value)).toBe(1000000);
  });

  it('un plan que no se factura queda en cero', () => {
    choose(pruebas);
    expect(input().value).toBe('0');
    expect(help()).toBe('Este plan no se factura.');
    expect(send().disabled).toBeFalse();
  });

  it('"Paquete no encontrado" solo sale cuando no hay resultados', () => {
    c.step1 = false; c.step2 = true;
    c.searchPackage.setValue('INOUT');
    fixture.detectChanges();
    expect(fixture.nativeElement.innerText).toContain('INOUT ON-PREMISE');
    expect(fixture.nativeElement.innerText).not.toContain('Paquete no encontrado');
    c.searchPackage.setValue('zzz');
    fixture.detectChanges();
    expect(fixture.nativeElement.innerText).toContain('Paquete no encontrado');
  });

  it('código de socio: opcional, se revisa y se envía', fakeAsync(() => {
    contracts.checkPartnerCode.and.callFake((code: string) => of(code === 'SC-0001' ? { valid: true, name: 'Distribuidora Caribe' } : { valid: false }));
    choose(onprem);
    write('2400000');
    const type = (code: string) => {
      const el = fixture.nativeElement.querySelector('#partner-code') as HTMLInputElement;
      el.value = code; el.dispatchEvent(new Event('input'));
      fixture.detectChanges(); tick(500); fixture.detectChanges();
    };
    const note = () => fixture.nativeElement.querySelector('#partner-code-help').innerText;
    type('SC-9999');
    expect(note()).toContain('no existe');
    expect(send().disabled).toBeTrue();
    type('');
    expect(send().disabled).toBeFalse();
    c.submitContract();
    expect('partnerCode' in contracts.createContract.calls.mostRecent().args[0]).toBeFalse();
    type('SC-0001');
    expect(note()).toBe('Distribuidora Caribe');
    c.submitContract();
    expect(contracts.createContract.calls.mostRecent().args[0].partnerCode).toBe('SC-0001');
    tick(5000);
  }));

  it('el nombre no muestra «null» si faltan el segundo nombre o apellido', () => {
    choose(onprem);
    c.selectedUser = { id: 'u-2', strUserName: 'b@x.co', basicData: { naturalPersonData: { firstName: 'Marcos', secondName: null, firstSurname: 'Montaño', secondSurname: null } } } as any;
    fixture.detectChanges();
    expect(fixture.nativeElement.innerText).toContain('Marcos Montaño');
    expect(fixture.nativeElement.innerText).not.toContain('null');
  });
});
