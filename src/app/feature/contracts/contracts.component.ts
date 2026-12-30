import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { onQuickCreate } from '../../shared/utils/quick-create';
import { FormsModule } from '@angular/forms';
import { Contract, ContractNovelty, ContractNoveltyType } from '../../shared/model/contract.model';
import { NOVELTY_TYPES, noveltiesFirst, noveltyFilterLabel, noveltyRank, noveltyText } from './contract-novelties';
import { ContractService, ContractStatus } from '../../shared/services/contracts/contract.service';
import { CommonModule } from '@angular/common';
import { AddContractComponent } from './add-contract/add-contract.component';
import { CurrencyFormatPipe } from "../../shared/pipes/custom-currency.pipe";
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { CyclonAssistantComponent } from '../../shared/components/cyclon-assistant/cyclon-assistant.component';
import { TranslationService } from '../../shared/services/translation.service';
import { PackageService } from '../../shared/services/packages/package.service';
import { Package } from '../../shared/model/package.model';
import Swal from 'sweetalert2';
import { OnpremInstallerService } from '../../shared/services/contracts/onprem-installer.service';
import { canOfferInstaller, openInstallerDialog } from './onprem-installer-dialog';
import { openTrialLicenseDialog } from './onprem-trial-dialog';
import { PaymentPlanComponent } from './payment-plan/payment-plan.component';
import { PaymentPlanState } from './payment-plan/payment-plan-state';
import { OnpremRequestsPanelComponent } from './onprem-requests-panel/onprem-requests-panel.component';

@Component({
  selector: 'app-contracts',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, AddContractComponent, CurrencyFormatPipe, TranslatePipe, CyclonAssistantComponent, OnpremRequestsPanelComponent, PaymentPlanComponent],
  templateUrl: './contracts.component.html',
  styleUrl: './contracts.component.css',
})
export class ContractsComponent implements OnInit {
  contracts: Contract[] = [];
  filteredContracts: Contract[] = [];
  total: number = 0;
  page: number = 1;
  limit: number = 8;
  totalPages: number = 0;

  ContractStatus = ContractStatus;
  statusOptions = Object.values(ContractStatus);

  // Las opciones de cada filtro salen de los contratos cargados: ninguna deja la lista vacía por sí sola.
  statuses: string[] = [];
  appOptions: { key: string; label: string }[] = [];
  paymentOptions: string[] = [];
  noveltyOptions: { type: ContractNoveltyType; label: string; count: number; high: boolean }[] = [];
  noveltyTotal = 0;

  selectedApp = '';
  selectedPayment = '';
  selectedBilling = '';
  /** '' todos · 'ANY' cualquier novedad · o una novedad puntual. */
  selectedNovelty: '' | 'ANY' | ContractNoveltyType = '';
  selectedStatus: string = '';
  searchTerm: string = '';
  Math: any = window.Math;

  showAddContractModal: boolean = false;
  showViewModal: boolean = false;
  showEditModal: boolean = false;
  selectedContract: Contract | null = null;
  isEditLoading: boolean = false;
  editPayment = new PaymentPlanState();
  editData = { value: 0, startDate: '', endDate: '', status: '', businessSector: '', packageId: '' };
  availablePackages: Package[] = [];

  /** Acción rápida "Nuevo contrato" del menú inferior. */
  private readonly quickCreate = onQuickCreate(() => this.openAddContractModal());

  constructor(
    private contractService: ContractService,
    private translationService: TranslationService,
    private packageService: PackageService,
    private onpremInstallers: OnpremInstallerService,
    private route: ActivatedRoute,
  ) {}

  /** Solicitudes de «InOut en mi servidor»: panel y cuántas esperan el instalador. */
  showOnpremRequests = false;
  onpremPending = 0;

  toggleOnpremRequests(): void {
    this.showOnpremRequests = !this.showOnpremRequests;
  }

  private loadOnpremCounts(): void {
    this.onpremInstallers.requestCounts().subscribe({
      next: (c) => (this.onpremPending = c.pending),
      error: () => (this.onpremPending = 0),
    });
  }

  /** InOut en sitio: el botón "Descargar instalador" solo aparece en contratos de InOut activos. */
  readonly canOfferInstaller = canOfferInstaller;

  /** InOut en sitio: licencia de prueba de 30 días para un cliente nuevo (aún sin contrato). */
  openTrialLicense() {
    openTrialLicenseDialog(this.onpremInstallers).then((done) => done && this.loadOnpremCounts());
  }

  viewAndDownloadInstaller() {
    const contract = this.selectedContract;
    if (!contract) return;
    openInstallerDialog(contract, this.onpremInstallers);
  }

  ngOnInit(): void {
    this.loadContracts();
    this.loadOnpremCounts();
    // Desde el panel de inicio (alerta «Solicitudes de InOut en sitio»)
    if (this.route.snapshot.queryParamMap.get('solicitudes')) this.showOnpremRequests = true;
  }

  /** "30 mar 2026" (las fechas llegan como AAAA-MM-DD). */
  fmtDate(value: string | null | undefined): string {
    if (!value) return '—';
    const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return String(value);
    return new Date(y, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  loadContracts(): void {
    this.contractService
      .findAll(1, 1000)
      .subscribe((response) => {
        this.contracts = response.data;
        this.total = response.total;
        this.buildFilterOptions();
        this.applyFilters();
      });
  }

  private static readonly STATUS_ORDER = ['DRAFT', 'PENDING', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'TERMINATED', 'RENEWED', 'CANCELLED'];

  private buildFilterOptions(): void {
    const has = new Set(this.contracts.map((c) => c.status));
    this.statuses = ContractsComponent.STATUS_ORDER.filter((s) => has.has(s));

    const apps = new Map<string, string>();
    for (const c of this.contracts) {
      const key = this.appKey(c);
      if (key && !apps.has(key)) apps.set(key, String(c.package.targetApplication).trim());
    }
    this.appOptions = [...apps].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label));

    const modes = new Set(this.contracts.map((c) => this.paymentKey(c)));
    this.paymentOptions = ['MONTHLY', 'SEMIANNUAL', 'ANNUAL', 'PLAN'].filter((m) => modes.has(m));

    this.noveltyTotal = this.contracts.filter((c) => c.novelties?.length).length;
    this.noveltyOptions = NOVELTY_TYPES.map((type) => {
      const found = this.contracts.filter((c) => c.novelties?.some((n) => n.type === type));
      return {
        type,
        label: noveltyFilterLabel(type, this.currentLanguage),
        count: found.length,
        high: !!found[0]?.novelties?.some((n) => n.type === type && n.severity === 'high'),
      };
    }).filter((o) => o.count > 0);

    // Tras guardar un cambio, una opción elegida puede haber desaparecido
    if (!this.statuses.includes(this.selectedStatus)) this.selectedStatus = '';
    if (!apps.has(this.selectedApp)) this.selectedApp = '';
    if (!this.paymentOptions.includes(this.selectedPayment)) this.selectedPayment = '';
    const novelty = this.selectedNovelty;
    if (novelty === 'ANY' ? !this.noveltyTotal : !this.noveltyOptions.some((o) => o.type === novelty)) this.selectedNovelty = '';
  }

  private appKey(c: Contract): string {
    return String(c.package?.targetApplication || '').trim().toLowerCase();
  }

  private paymentKey(c: Contract): string {
    return c.paymentPlan?.installments?.length ? 'PLAN' : c.mode;
  }

  paymentOptionLabel(key: string): string {
    return this.getTranslation(`contracts.mode.${key}`);
  }

  setNovelty(value: '' | 'ANY' | ContractNoveltyType): void {
    this.selectedNovelty = this.selectedNovelty === value ? '' : value;
    this.applyFilters();
  }

  noveltyLabel(n: ContractNovelty): string {
    return noveltyText(n, this.currentLanguage);
  }

  isHigh(contract: Contract): boolean {
    return noveltyRank(contract) === 0;
  }

  /** Título de grupo encima de la fila: donde empiezan los que tienen novedades y donde empiezan los demás. */
  groupTitle(index: number): 'attention' | 'ok' | null {
    const i = (this.page - 1) * this.limit + index;
    const group = (c: Contract) => (c.novelties?.length ? 'attention' : 'ok');
    const current = group(this.filteredContracts[i]);
    if (current === 'ok' && !this.filteredContracts[0]?.novelties?.length) return null;
    return index === 0 || group(this.filteredContracts[i - 1]) !== current ? current : null;
  }

  groupCount(group: 'attention' | 'ok'): number {
    return this.filteredContracts.filter((c) => !!c.novelties?.length === (group === 'attention')).length;
  }

  get hasFilters(): boolean {
    return !!(this.searchTerm || this.selectedStatus || this.selectedApp || this.selectedPayment || this.selectedBilling || this.selectedNovelty);
  }

  clearFilters(): void {
    this.searchTerm = this.selectedStatus = this.selectedApp = this.selectedPayment = this.selectedBilling = this.selectedNovelty = '';
    this.applyFilters();
  }

  applyFilters(): void {
    let result = noveltiesFirst(this.contracts);

    if (this.selectedNovelty) {
      const type = this.selectedNovelty;
      result = result.filter((c) => (type === 'ANY' ? !!c.novelties?.length : c.novelties?.some((n) => n.type === type)));
    }
    if (this.selectedApp) result = result.filter((c) => this.appKey(c) === this.selectedApp);
    if (this.selectedPayment) result = result.filter((c) => this.paymentKey(c) === this.selectedPayment);
    if (this.selectedBilling) result = result.filter((c) => Number(c.value) > 0 === (this.selectedBilling === 'PAID'));

    // Filtrar por estado
    if (this.selectedStatus) {
      result = result.filter(c => c.status === this.selectedStatus);
    }

    // Filtrar por búsqueda (usuario o paquete)
    if (this.searchTerm.trim()) {
      const term = this.searchTerm.toLowerCase();
      result = result.filter(c =>
        c.user?.strUserName?.toLowerCase().includes(term) ||
        c.package?.name?.toLowerCase().includes(term) ||
        c.code?.toLowerCase().includes(term)
      );
    }

    this.filteredContracts = result;
    this.totalPages = Math.ceil(this.filteredContracts.length / this.limit);
    this.page = 1;
  }

  get pagedContracts(): Contract[] {
    const start = (this.page - 1) * this.limit;
    return this.filteredContracts.slice(start, start + this.limit);
  }

  openAddContractModal() {
    this.showAddContractModal = true;
  }

  get pages(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  onPageChange(newPage: number): void {
    if (newPage >= 1 && newPage <= this.totalPages) {
      this.page = newPage;
    }
  }

  onSearch(): void {
    this.applyFilters();
  }

  closeModal() {
    this.showAddContractModal = false;
    this.loadContracts();
  }

  activateContract(contract: Contract): void {
    // Validar que tenga usuarios dependientes
    if (!contract.user || !contract.user.dependentCount || contract.user.dependentCount === 0) {
      Swal.fire({
        title: 'No se puede activar',
        text: 'Debe crear al menos una cuenta de usuario dependiente antes de activar el contrato.',
        icon: 'warning',
        confirmButtonText: 'Entendido'
      });
      return;
    }

    // Validar que tenga PDF generado
    if (!contract.pdfUrl || contract.pdfUrl.trim() === '' || contract.pdfUrl === null) {
      Swal.fire({
        title: 'No se puede activar',
        text: 'Debe generar el PDF del contrato antes de activarlo.',
        icon: 'warning',
        confirmButtonText: 'Entendido'
      });
      return;
    }

    // Mostrar spinner mientras valida
    Swal.fire({
      title: 'Activando contrato...',
      text: 'Validando requisitos y activando el contrato',
      allowOutsideClick: false,
      didOpen: () => {
        Swal.showLoading();
      }
    });

    this.contractService.activateContract(contract.id).subscribe({
      next: () => {
        Swal.fire({
          title: '¡Activado!',
          text: 'El contrato ha sido activado exitosamente.',
          icon: 'success',
          confirmButtonText: 'OK'
        });
        this.loadContracts();
      },
      error: (error) => {
        const errorMsg = error?.error?.message || 'Error al activar el contrato';
        Swal.fire({
          title: 'Error',
          text: errorMsg,
          icon: 'error',
          confirmButtonText: 'OK'
        });
      }
    });
  }

  // Contexto para CYCLON
  get cyclonContext() {
    return {
      currentPage: this.page,
      totalPages: this.totalPages,
      totalContracts: this.total,
      selectedStatus: this.selectedStatus,
      showingModal: this.showAddContractModal
    };
  }

  get currentLanguage(): string {
    return localStorage.getItem('language') || 'en';
  }

  getStatusTranslation(status: string): string {
    const currentLang = localStorage.getItem('language') || 'en';
    
    const statusTranslations: { [status: string]: { [lang: string]: string } } = {
      'ACTIVE': { en: 'Active', es: 'Activo' },
      'PENDING': { en: 'Pending', es: 'Pendiente' },
      'DRAFT': { en: 'Draft', es: 'Borrador' },
      'EXPIRED': { en: 'Expired', es: 'Expirado' },
      'SUSPENDED': { en: 'Suspended', es: 'Suspendido' },
      'CANCELLED': { en: 'Cancelled', es: 'Cancelado' },
      'TERMINATED': { en: 'Terminated', es: 'Terminado' },
      'RENEWED': { en: 'Renewed', es: 'Renovado' },
      'DELETED': { en: 'Deleted', es: 'Eliminado' }
    };
    
    return statusTranslations[status]?.[currentLang] || status;
  }

  getTranslation(key: string): string {
    const currentLang = localStorage.getItem('language') || 'en';
    
    const translations: { [key: string]: { [lang: string]: string } } = {
      'contracts.title': { en: 'Contract Management', es: 'Gestión de Contratos' },
      'contracts.description': { en: 'Manage contracts and agreements', es: 'Gestionar contratos y acuerdos' },
      'contracts.allStatuses': { en: 'All Statuses', es: 'Todos los Estados' },
      'contracts.allApps': { en: 'All Applications', es: 'Todas las Aplicaciones' },
      'contracts.allPayments': { en: 'All Payment Terms', es: 'Todas las Formas de Pago' },
      'contracts.allValues': { en: 'With and without cost', es: 'Con y sin costo' },
      'contracts.paid': { en: 'With cost', es: 'Con costo' },
      'contracts.free': { en: 'No cost', es: 'Sin costo' },
      'contracts.mode.MONTHLY': { en: 'Monthly', es: 'Mensual' },
      'contracts.mode.SEMIANNUAL': { en: 'Semiannual', es: 'Semestral' },
      'contracts.mode.ANNUAL': { en: 'Annual', es: 'Anual' },
      'contracts.mode.PLAN': { en: 'Installments', es: 'Por cuotas' },
      'contracts.clearFilters': { en: 'Clear filters', es: 'Limpiar filtros' },
      'contracts.all': { en: 'All', es: 'Todos' },
      'contracts.withNovelties': { en: 'Needs attention', es: 'Con novedades' },
      'contracts.noveltyFilter': { en: 'Filter by what needs attention', es: 'Filtrar por novedad' },
      'contracts.group.attention': { en: 'Needs attention', es: 'Con novedades' },
      'contracts.group.ok': { en: 'Nothing pending', es: 'Sin novedades' },
      'contracts.empty': { en: 'No contracts match these filters.', es: 'Ningún contrato coincide con estos filtros.' },
      'contracts.code': { en: 'Code', es: 'Código' },
      'contracts.user': { en: 'User', es: 'Usuario' },
      'contracts.package': { en: 'Package', es: 'Paquete' },
      'contracts.value': { en: 'Value', es: 'Valor' },
      'contracts.payday': { en: 'Payment', es: 'Forma de pago' },
      'contracts.startDate': { en: 'Start Date', es: 'Fecha de Inicio' },
      'contracts.endDate': { en: 'End Date', es: 'Fecha de Fin' },
      'contracts.status': { en: 'Status', es: 'Estado' },
      'common.actions': { en: 'Actions', es: 'Acciones' },
      'contracts.showing': { en: 'Showing', es: 'Mostrando' },
      'contracts.of': { en: 'of', es: 'de' },
      'contracts.contracts': { en: 'contracts', es: 'contratos' }
    };
    
    return translations[key]?.[currentLang] || key;
  }

  viewContract(contract: Contract) {
    this.selectedContract = contract;
    this.showViewModal = true;
  }

  closeViewModal() {
    this.showViewModal = false;
    this.selectedContract = null;
  }

  viewAndActivate() {
    const contract = this.selectedContract;
    if (!contract) return;
    this.closeViewModal();
    this.activateContract(contract);
  }

  viewAndEdit() {
    const contract = this.selectedContract;
    if (!contract) return;
    this.closeViewModal();
    this.selectedContract = contract;
    
    this.editData = {
      value: contract.value || 0,
      startDate: contract.startDate || '',
      endDate: contract.endDate || '',
      status: contract.status || 'DRAFT',
      businessSector: contract.businessSector || '',
      packageId: contract.package?.id || ''
    };

    this.editPayment = PaymentPlanState.from(contract);

    // Cargar paquetes disponibles para el selector
    this.packageService.getAllPackages().subscribe({
      next: (packages) => {
        this.availablePackages = packages;
      },
      error: (err) => {
        console.error('Error al cargar paquetes:', err);
        this.availablePackages = [];
      }
    });

    this.showEditModal = true;
  }

  closeEditModal() {
    this.showEditModal = false;
    this.selectedContract = null;
  }

  /**
   * El "Sector Empresarial" (y el prefijo de código) aplican a las tiendas
   * (InOut). Se oculta solo en los planes de otras aplicaciones (Kiri, Shotra,
   * FactoNet); un paquete "sin especificar" o escrito con otras mayúsculas
   * ("InOut") también lo muestra.
   */
  get isInoutContract(): boolean {
    const app = this.selectedContract?.package?.targetApplication;
    // Si se está cambiando el paquete en el selector, respetar la selección actual.
    const selected = this.availablePackages?.find(p => p.id === this.editData.packageId);
    const target = String(selected?.targetApplication || app || '').trim().toLowerCase();
    return !['kiri', 'shotra', 'factonet'].includes(target);
  }

  /** Las cuotas siguen al valor y a las fechas mientras nadie las haya tocado. */
  syncEditPayment(): void {
    this.editPayment.setContract(this.editData.value, this.editData.startDate, this.editData.endDate);
  }

  get editBillable(): boolean {
    const selected = this.availablePackages?.find(p => p.id === this.editData.packageId) || this.selectedContract?.package;
    return selected?.isBillable !== false;
  }

  /** Cómo se paga el contrato, para la tabla y la ficha. */
  paymentLabel(contract: Contract): string {
    const plan = contract.paymentPlan;
    const n = plan?.installments?.length || 0;
    if (!plan || !n) return contract.mode === 'MONTHLY' ? `Día ${contract.payday || 1} de cada mes` : contract.mode === 'SEMIANNUAL' ? 'Semestral' : 'Anual';
    if (n === 1) return 'Pago único';
    if (plan.type === 'ADVANCE') return `Anticipo y ${n - 1} ${n === 2 ? 'pago' : 'pagos'}`;
    return `${n} cuotas`;
  }

  installmentLabel(contract: Contract, index: number): string {
    const plan = contract.paymentPlan!;
    if (plan.installments.length === 1) return 'Pago único';
    if (plan.type !== 'ADVANCE') return `Cuota ${index + 1}`;
    return index === 0 ? 'Anticipo' : `Saldo ${index}`;
  }

  private editPaymentPayload(): Record<string, unknown> {
    const hadPlan = !!this.selectedContract?.paymentPlan;
    const plan = this.editBillable ? this.editPayment.plan : null;
    if (plan) return { paymentPlan: plan };
    const clear = hadPlan ? { paymentPlan: null } : {};
    // Semestral y anual no llevan día de pago: el servidor lo rechaza
    if (this.editPayment.option !== 'MONTHLY' && !hadPlan) return clear;
    return { ...clear, mode: 'MONTHLY', payday: Number(this.editPayment.payday) || 1 };
  }

  saveEdit() {
    if (!this.selectedContract) return;
    this.isEditLoading = true;

    const payload: any = {
      value: this.editData.value,
      ...this.editPaymentPayload(),
      startDate: this.editData.startDate,
      endDate: this.editData.endDate,
      status: this.editData.status,
      businessSector: this.editData.businessSector
    };

    // Solo incluir packageId si cambió respecto al paquete actual
    if (this.editData.packageId && this.editData.packageId !== this.selectedContract.package?.id) {
      payload.packageId = this.editData.packageId;
    }

    this.contractService.updateContract(this.selectedContract.id, payload).subscribe({
      next: () => {
        this.isEditLoading = false;
        this.closeEditModal();
        this.loadContracts();
        Swal.fire({
          icon: 'success',
          title: 'Contrato actualizado',
          text: 'Los cambios se guardaron correctamente.',
          timer: 2000,
          showConfirmButton: false
        });
      },
      error: (error) => {
        this.isEditLoading = false;
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: error?.error?.message || 'No se pudo actualizar el contrato.',
          confirmButtonText: 'OK'
        });
      }
    });
  }

  viewAndDelete() {
    const contract = this.selectedContract;
    if (!contract) return;

    Swal.fire({
      title: '¿Eliminar contrato?',
      html: `¿Está seguro de eliminar el contrato <strong>${contract.code || contract.id}</strong>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc3545'
    }).then((result) => {
      if (result.isConfirmed) {
        this.closeViewModal();
        Swal.fire({
          icon: 'info',
          title: 'Funcionalidad en desarrollo',
          text: 'La eliminación de contratos estará disponible próximamente.',
          confirmButtonText: 'Entendido',
          confirmButtonColor: '#6600CC'
        });
      }
    });
  }
}
