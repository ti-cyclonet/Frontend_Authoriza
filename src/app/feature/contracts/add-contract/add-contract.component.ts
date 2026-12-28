import {
  ChangeDetectorRef,
  Component,
  EventEmitter,
  OnInit,
  Output,
} from '@angular/core';
import {
  FormBuilder,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  PaginatedResponse,
  UserService,
} from '../../../shared/services/user/user.service';
import { CommonModule } from '@angular/common';
import { User } from '../../../shared/model/user';
import { IconComponent } from '../../../shared/components/icon/icon.component';
import { Package } from '../../../shared/model/package.model';
import { PackageService } from '../../../shared/services/packages/package.service';
import {
  ContractService,
  ContractStatus,
  CreateContractDto,
} from '../../../shared/services/contracts/contract.service';
import Swal from 'sweetalert2';
import { CurrencyFormatPipe } from '../../../shared/pipes/custom-currency.pipe';
import { TranslationService } from '../../../shared/services/translation.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap, tap } from 'rxjs';
import { PaymentPlanComponent } from '../payment-plan/payment-plan.component';
import { PaymentPlanState, termMonths } from '../payment-plan/payment-plan-state';

@Component({
  selector: 'app-add-contract',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    IconComponent,
    CurrencyFormatPipe,
    TranslatePipe,
    PaymentPlanComponent,
  ],
  templateUrl: './add-contract.component.html',
  styleUrl: './add-contract.component.css',
})
export class AddContractComponent implements OnInit {
  @Output() close = new EventEmitter<void>();
  @Output() close2 = new EventEmitter<void>();

  step1: boolean = true;
  step2: boolean = false;
  step3: boolean = false;

  showStp1: boolean = false;
  showStp2: boolean = false;
  showStp3: boolean = false;

  allUsers: User[] = [];
  usersWithoutDependency: User[] = [];

  selectedUser: User | null = null;
  selectedPackage: Package | null = null;

  allPackages: Package[] = [];
  loadingPackages = false;

  currentPage: number = 0;
  totalUsers: number = 0;
  readonly PAGE_SIZE = 5;
  totalPages: number = 0;

  currentPackagePage: number = 1;
  totalPackagePages: number = 0;
  totalPackages: number = 0;
  readonly PACKAGE_PAGE_SIZE = 5;

  search = new FormControl<string>('', { nonNullable: true });
  searchTerm = '';

  searchPackage = new FormControl<string>('', { nonNullable: true });
  packageSearchTerm = '';

  contractForm: FormGroup;
  payment = new PaymentPlanState();

  contractStatus = ContractStatus;
  statusOptions = Object.values(ContractStatus);
  alphabet: string[] = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  codePrefixError: string = '';

  partnerCode = new FormControl<string>('', { nonNullable: true });
  /** error = no se pudo consultar: el servidor lo revisa al enviar. */
  partnerCheck: 'none' | 'checking' | 'valid' | 'invalid' | 'error' = 'none';
  partnerName = '';

  constructor(
    private fb: FormBuilder,
    private cdr: ChangeDetectorRef,
    private userService: UserService,
    private packageService: PackageService,
    private contractService: ContractService,
    private translationService: TranslationService
  ) {
    this.contractForm = this.fb.group({
      value: [null, Validators.required],
      startDate: ['', Validators.required],
      endDate: ['', Validators.required],
      status: ['PENDING', Validators.required],
    });
  }

  ngOnInit(): void {
    this.loadUsersWithoutDependency();
    this.loadPackages();

    this.search.valueChanges.subscribe((value) => {
      this.searchTerm = value || '';
      this.currentPage = 1;
      this.updatePagination();
      this.cdr.detectChanges();
    });

    this.searchPackage.valueChanges.subscribe((value) => {
      this.packageSearchTerm = value || '';
      this.currentPackagePage = 1;
      this.updatePackagePagination();
    });

    this.contractForm = this.fb.group({
      value: [0 as number | null, [Validators.required, Validators.min(0)]],
      status: ['PENDING', Validators.required],
      startDate: ['', Validators.required],
      endDate: ['', Validators.required],
      codeLetter1: [''],
      codeLetter2: [''],
      codeLetter3: [''],
      businessSector: ['general'],
    });

    // Las cuotas siguen al valor y a las fechas; el valor sugerido, a la duración
    for (const field of ['startDate', 'endDate']) {
      this.contractForm.get(field)?.valueChanges.subscribe(() => queueMicrotask(() => this.onPaymentChange()));
    }
    this.contractForm.valueChanges.subscribe(() => this.syncPayment());

    this.partnerCode.valueChanges
      .pipe(
        tap((code) => { this.partnerCheck = code.trim() ? 'checking' : 'none'; }),
        debounceTime(400),
        switchMap((code) => code.trim()
          ? this.contractService.checkPartnerCode(code.trim()).pipe(catchError(() => of(null)))
          : of(undefined)),
      )
      .subscribe((r) => {
        this.partnerCheck = r === undefined ? 'none' : r === null ? 'error' : r.valid ? 'valid' : 'invalid';
        this.partnerName = r?.name ?? '';
      });

    // Validar prefijo con debounce
    this.contractForm.valueChanges
      .pipe(
        debounceTime(500),
        distinctUntilChanged((prev, curr) => 
          prev.codeLetter1 === curr.codeLetter1 &&
          prev.codeLetter2 === curr.codeLetter2 &&
          prev.codeLetter3 === curr.codeLetter3
        )
      )
      .subscribe(() => {
        const codePrefix = this.getCodePreview();
        if (codePrefix && codePrefix.length === 3) {
          this.validateCodePrefixAvailability(codePrefix);
        } else {
          this.codePrefixError = '';
        }
      });
  }

  getCodePreview(): string {
    const l1 = this.contractForm.get('codeLetter1')?.value;
    const l2 = this.contractForm.get('codeLetter2')?.value;
    const l3 = this.contractForm.get('codeLetter3')?.value;
    return (l1 && l2 && l3) ? `${l1}${l2}${l3}` : '';
  }

  /** Plan facturable sin precio de lista (InOut en sitio): el valor se pacta en cada contrato. */
  get isCustomPrice(): boolean {
    const pkg = this.selectedPackage;
    return !!pkg && pkg.isBillable !== false && pkg.name === 'INOUT ON-PREMISE';
  }

  get valueMissing(): boolean {
    return !!this.contractForm.get('value')?.invalid;
  }

  get isBillable(): boolean {
    return this.selectedPackage?.isBillable !== false;
  }

  get partnerInvalid(): boolean {
    return this.isBillable && (this.partnerCheck === 'checking' || this.partnerCheck === 'invalid');
  }

  get paymentInvalid(): boolean {
    return this.isBillable && !!this.payment.problem;
  }

  /** Cambió la forma de pago o la duración: se ajusta el valor sugerido, salvo que ya lo hayan escrito. */
  onPaymentChange(): void {
    if (!this.contractForm.get('value')?.dirty) this.suggestValue();
  }

  private syncPayment(): void {
    const { value, startDate, endDate } = this.contractForm.getRawValue();
    this.payment.setContract(value, startDate, endDate);
  }

  /** Valor según el plan: del año si se paga mes a mes, de toda la vigencia si se pactan cuotas. Los que se pactan quedan vacíos para escribirlos. */
  private suggestedValue(pkg: Package): number | null {
    if (pkg.isBillable === false) return 0;
    if (this.isCustomPrice) return null;
    const annualPrice = Number(pkg.annualPrice) || 0;
    const { startDate, endDate } = this.contractForm.getRawValue();
    const months = this.payment.isPlan ? termMonths(startDate, endDate) : 12;
    if (this.payment.option === 'FULL' && annualPrice > 0 && months === 12) return annualPrice;
    const price = Number(pkg.price) || 0;
    if (price > 0) return price * months;
    return (pkg.configurations || []).reduce(
      (sum, config) => sum + (config.totalAccount || 0) * (parseFloat(config.price) || 0) * months, 0);
  }

  private suggestValue(): void {
    const control = this.contractForm.get('value');
    if (!control || !this.selectedPackage) return;
    control.setValidators([Validators.required, Validators.min(this.isCustomPrice ? 1 : 0)]);
    control.reset(this.suggestedValue(this.selectedPackage));
    control.updateValueAndValidity();
  }

  onSelectPackage(pkg: Package) {
    this.selectedPackage = pkg;
    this.suggestValue();
  }

  loadUsersWithoutDependency(): void {
    this.userService.getUsers().subscribe({
      next: (users: User[]) => {
        this.usersWithoutDependency = users;
        this.updatePagination();

        this.totalPages = Math.ceil(this.totalUsers / this.PAGE_SIZE);
        this.currentPage = 1;

        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error al cargar usuarios:', err);
      },
    });
  }

  get paginatedUsers(): User[] {
    const start = (this.currentPage - 1) * this.PAGE_SIZE;
    return this.filteredUsers.slice(start, start + this.PAGE_SIZE);
  }

  get filteredUsers(): User[] {
    const q = (this.searchTerm || '').trim().toLowerCase();
    if (!q) return this.usersWithoutDependency;

    return this.usersWithoutDependency.filter((u) => {
      const fields: string[] = [];

      fields.push(u.strUserName ?? '');

      if (u.basicData?.naturalPersonData) {
        const np = u.basicData.naturalPersonData;
        fields.push(np.firstName ?? '');
        fields.push(np.secondName ?? '');
        fields.push(np.firstSurname ?? '');
        fields.push(np.secondSurname ?? '');
      }

      if (u.basicData?.legalEntityData) {
        const le = u.basicData.legalEntityData;
        fields.push(le.businessName ?? '');
      }

      return fields.some((f) => f.toLowerCase().includes(q));
    });
  }

  /** El segundo nombre y el segundo apellido son opcionales. */
  get selectedUserName(): string {
    const np = this.selectedUser?.basicData?.naturalPersonData;
    if (!np) return this.selectedUser?.basicData?.legalEntityData?.businessName ?? '';
    return [np.firstName, np.secondName, np.firstSurname, np.secondSurname].filter(Boolean).join(' ');
  }

  cancelSelection(): void {
    this.selectedUser = null;
    this.search.setValue('');
    this.currentPage = 1;
    this.loadUsersWithoutDependency();
  }

  updatePagination(): void {
    this.totalUsers = this.filteredUsers.length;
    this.totalPages = Math.max(1, Math.ceil(this.totalUsers / this.PAGE_SIZE));
    this.currentPage = Math.min(this.currentPage, this.totalPages);
  }

  nextPage(): void {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
    }
  }

  prevPage(): void {
    if (this.currentPage > 1) {
      this.currentPage--;
    }
  }

  // Logica para paquetes
  // ----------------------------------------
  loadPackages(): void {
    this.loadingPackages = true;
    this.packageService.getAllPackages().subscribe({
      next: (pkgs: Package[]) => {
        this.allPackages = pkgs;
        this.loadingPackages = false;
        this.updatePackagePagination();
      },
      error: (err) => {
        this.loadingPackages = false;
        console.error('Error al cargar paquetes:', err);
      },
    });
  }

  get filteredPackages(): Package[] {
    const q = (this.packageSearchTerm || '').trim().toLowerCase();
    if (!q) return this.allPackages;
    return this.allPackages.filter(
      (p) =>
        (p.name ?? '').toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q)
    );
  }

  get paginatedPackages(): Package[] {
    const start = (this.currentPackagePage - 1) * this.PACKAGE_PAGE_SIZE;
    return this.filteredPackages.slice(start, start + this.PACKAGE_PAGE_SIZE);
  }

  updatePackagePagination(): void {
    this.totalPackages = this.filteredPackages.length;
    this.totalPackagePages = Math.max(
      1,
      Math.ceil(this.totalPackages / this.PACKAGE_PAGE_SIZE)
    );
    this.currentPackagePage = Math.min(
      this.currentPackagePage,
      this.totalPackagePages
    );
    this.cdr.detectChanges();
  }

  nextPackagePage(): void {
    if (this.currentPackagePage < this.totalPackagePages) {
      this.currentPackagePage++;
    }
  }

  prevPackagePage(): void {
    if (this.currentPackagePage > 1) {
      this.currentPackagePage--;
    }
  }

  cancelSelectionP(): void {
    this.selectedPackage = null;
    this.searchPackage.setValue('');
    this.currentPackagePage = 1;
    this.loadPackages();
  }

  // ---------------------------------------

  goToStep(direction: number) {
    if (direction === -1) {
      if (this.step3) {
        this.step3 = false;
        this.step2 = true;
        this.step1 = false;
        this.showStepIcons(true, false, false);
      } else if (this.step2) {
        this.step2 = false;
        this.step1 = true;
        this.step3 = false;
        this.showStepIcons(false, false, false);
      }
    } else {
      if (this.step1) {
        this.step1 = false;
        this.step2 = true;
        this.step3 = false;
        this.showStepIcons(true, false, false);
      } else if (this.step2) {
        this.step2 = false;
        this.step3 = true;
        this.step1 = false;
        this.showStepIcons(true, true, false);
      }
    }
  }

  submitContract(): void {
    if (!this.selectedUser) {
      Swal.fire({
        icon: 'warning',
        title: this.translationService.translate('common.warning'),
        text: this.translationService.translate('contracts.selectUser'),
        timer: 2000,
        showConfirmButton: false,
      });
      return;
    }

    if (!this.selectedPackage) {
      Swal.fire({
        icon: 'warning',
        title: this.translationService.translate('common.warning'),
        text: this.translationService.translate('contracts.selectPackage'),
        timer: 2000,
        showConfirmButton: false,
      });
      return;
    }

    if (this.contractForm.invalid || this.paymentInvalid || this.partnerInvalid) {
      this.contractForm.markAllAsTouched();
      Swal.fire({
        icon: 'error',
        title: this.translationService.translate('contracts.formIncomplete'),
        text: this.translationService.translate('contracts.fillRequiredFields'),
        timer: 2000,
        showConfirmButton: false,
      });
      return;
    }

    const formValues = this.contractForm.getRawValue();

    const payload: CreateContractDto = {
      userId: this.selectedUser.id,
      packageId: this.selectedPackage.id,
      value: formValues.value,
      ...this.paymentPayload(),
      startDate: formValues.startDate,
      endDate: formValues.endDate,
      status: formValues.status || ContractStatus.DRAFT,
      codePrefix: this.getCodePreview() || undefined,
      businessSector: formValues.businessSector,
      ...(this.isBillable && this.partnerCode.value.trim() ? { partnerCode: this.partnerCode.value.trim() } : {}),
    };

    this.contractService.createContract(payload).subscribe({
      next: (response) => {
        this.showStepIcons(true, true, true);

        // El contrato quedó creado, pero el socio no recibe comisión por él
        if (response?.partner && !response.partner.applied) {
          Swal.fire({
            icon: 'warning',
            title: this.translationService.translate('contracts.contractCreated'),
            text: `${this.translationService.translate('contracts.partnerNotApplied')} ${response.partner.reason ?? ''}`.trim(),
            willClose: () => this.close.emit(),
          });
          return;
        }

        Swal.fire({
          icon: 'success',
          title: this.translationService.translate('contracts.contractCreated'),
          timer: 2000,
          showConfirmButton: false,
          willClose: () => {
            this.close.emit();
          },
        });
      },
      error: (error) => {
        console.error('Error al crear contrato:', error);
        Swal.fire({
          icon: 'error',
          title: this.translationService.translate('common.error'),
          text: error?.error?.message || this.translationService.translate('contracts.errorCreating'),
        });
      },
    });
  }

  private paymentPayload(): Pick<CreateContractDto, 'mode' | 'payday' | 'paymentPlan'> {
    const plan = this.isBillable ? this.payment.plan : null;
    if (plan) return { mode: 'ANNUAL', paymentPlan: plan };
    return { mode: 'MONTHLY', payday: this.isBillable ? Number(this.payment.payday) : 1 };
  }

  showStepIcons(stp1: boolean, stp2: boolean, stp3: boolean): void {
    this.showStp1 = stp1;
    this.showStp2 = stp2;
    this.showStp3 = stp3;
  }

  onCancel(): void {
    this.close.emit();
  }

  private validateCodePrefixAvailability(codePrefix: string): void {
    this.contractService.validateCodePrefix(codePrefix).subscribe({
      next: (response) => {
        if (!response.isAvailable) {
          this.codePrefixError = response.message || 'Este prefijo no está disponible';
        } else {
          this.codePrefixError = '';
        }
      },
      error: () => {
        this.codePrefixError = 'Error al validar el prefijo';
      }
    });
  }
}
