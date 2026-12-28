import { Component, OnInit } from '@angular/core';
import { CurrencyPipe, CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { onQuickCreate } from '../../shared/utils/quick-create';
import { MockPackage, mockPackages } from '../../shared/mocks/packages.mock';
import { Package } from '../../shared/model/package.model';
import { PackageService } from '../../shared/services/packages/package.service';
import { ContractService } from '../../shared/services/contracts/contract.service';
import { AddPackageComponent } from './add-package/add-package.component';
import 'bootstrap';
import Swal from 'sweetalert2';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { CyclonAssistantComponent } from '../../shared/components/cyclon-assistant/cyclon-assistant.component';
import { TranslationService } from '../../shared/services/translation.service';

import { CurrencyFormatPipe } from '../../shared/pipes/custom-currency.pipe';

@Component({
  selector: 'app-packages',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, CurrencyFormatPipe, RouterLink, AddPackageComponent, TranslatePipe, CyclonAssistantComponent],
  templateUrl: './packages.component.html',
  styleUrls: ['./packages.component.css'],
})
export class PackagesComponent implements OnInit {
  packages: Package[] = [];
  /** Aplicaciones con planes, para los botones de filtro. */
  appFilters: { key: string; label: string; count: number }[] = [];
  /** Aplicación elegida (en minúsculas) o null para todas. */
  appFilter: string | null = null;
  showAddPackageModal: boolean = false;
  showViewModal: boolean = false;
  showEditModal: boolean = false;
  selectedPackage: Package | null = null;
  selectedPackageContractCount: number = 0;

  viewMode: 'list' | 'cards' = 'list';
  currentPage: number = 1;
  itemsPerPageList: number = 10;
  itemsPerPageCards: number = 6;

  /** Acción rápida "Nuevo paquete" del menú inferior. */
  private readonly quickCreate = onQuickCreate(() => this.openAddPackageModal());

  constructor(
    private packageService: PackageService,
    private translationService: TranslationService,
    private contractService: ContractService
  ) {}

  ngOnInit(): void {
    this.loadPackages();
    this.viewMode =
      (localStorage.getItem('viewMode') as 'list' | 'cards') || 'list';
  }

  setView(mode: 'list' | 'cards') {
    this.viewMode = mode;
    this.currentPage = 1;
    localStorage.setItem('viewMode', mode);
  }

  loadPackages() {
    this.packageService.getAllPackages().subscribe({
      next: (data) => {
        this.packages = data;
        this.buildAppFilters();
      },
      error: (err) => console.error('Error fetching packages:', err),
    });
  }

  private appKey(pkg: Package): string {
    return (pkg.targetApplication || '').trim().toLowerCase();
  }

  private buildAppFilters() {
    const names: Record<string, string> = { inout: 'InOut', kiri: 'Kiri Finance', factonet: 'FactoNet' };
    const groups = new Map<string, { key: string; label: string; count: number }>();
    for (const pkg of this.packages) {
      const key = this.appKey(pkg);
      const group = groups.get(key)
        || { key, label: names[key] || pkg.targetApplication?.trim() || this.translationService.translate('packages.noApp'), count: 0 };
      group.count++;
      groups.set(key, group);
    }
    this.appFilters = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
    // Al editar o eliminar, la app filtrada o la página pueden quedar sin paquetes
    if (this.appFilter !== null && !groups.has(this.appFilter)) this.appFilter = null;
    this.currentPage = Math.max(1, Math.min(this.currentPage, this.totalPages));
  }

  setAppFilter(key: string | null) {
    this.appFilter = key;
    this.currentPage = 1;
  }

  get filteredPackages(): Package[] {
    return this.appFilter === null ? this.packages : this.packages.filter((p) => this.appKey(p) === this.appFilter);
  }

  get paginatedPackages(): Package[] {
    const startIndex =
      (this.currentPage - 1) *
      (this.viewMode === 'list'
        ? this.itemsPerPageList
        : this.itemsPerPageCards);
    const endIndex =
      startIndex +
      (this.viewMode === 'list'
        ? this.itemsPerPageList
        : this.itemsPerPageCards);
    return this.filteredPackages.slice(startIndex, endIndex);
  }

  get totalPages(): number {
    const itemsPerPage =
      this.viewMode === 'list' ? this.itemsPerPageList : this.itemsPerPageCards;
    return Math.ceil(this.filteredPackages.length / itemsPerPage);
  }

  changePage(page: number) {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
    }
  }

  goToPage(page: number) {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
    }
  }

  openAddPackageModal() {
    this.showAddPackageModal = true;
  }

  viewPackage(pkg: Package) {
    this.selectedPackage = pkg;
    this.selectedPackageContractCount = 0;
    this.showViewModal = true;
    
    // Cargar conteo de contratos
    this.contractService.findAll(1, 1000).subscribe({
      next: (result) => {
        this.selectedPackageContractCount = result.data.filter(
          (c: any) => c.package?.id === pkg.id || c.packageId === pkg.id
        ).length;
      },
      error: () => {
        this.selectedPackageContractCount = 0;
      }
    });
  }

  closeViewModal() {
    this.showViewModal = false;
    this.selectedPackage = null;
  }

  viewAndDelete() {
    const pkg = this.selectedPackage;
    this.closeViewModal();
    if (pkg) this.deletePackage(pkg);
  }

  viewAndEdit() {
    const pkg = this.selectedPackage;
    this.closeViewModal();
    if (pkg) {
      this.selectedPackage = pkg;
      this.showEditModal = true;
    }
  }

  closeEditModal() {
    this.showEditModal = false;
    this.selectedPackage = null;
  }

  showEditSuccess() {
    Swal.fire({
      icon: 'success',
      title: 'Paquete actualizado',
      text: 'Los cambios se guardaron correctamente.',
      timer: 2000,
      showConfirmButton: false
    });
  }

  getTotalPrice(pkg: Package): number {
    return (
      pkg.configurations?.reduce((sum, conf) => {
        const price = parseFloat(conf.price);
        return sum + price * conf.totalAccount;
      }, 0) || 0
    );
  }

  getNumberOfRoles(pkg: Package): number {
    return pkg.configurations?.length ?? 0;
  }

  get pages(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  closeModal() {
    this.showAddPackageModal = false;
    this.loadPackages();
  }

  closeModal2() {
    this.showAddPackageModal = false;
    this.loadPackages();
    Swal.fire({
      icon: 'success',
      title: this.translationService.translate('packages.success.created'),
      text: this.translationService.translate('packages.success.createdMessage'),
      showConfirmButton: false,
      timer: 2000,
      timerProgressBar: true,
    });
  }

  deletePackage(pkg: Package) {
    Swal.fire({
      title: 'Eliminar Paquete',
      html: `¿Estás seguro de que quieres eliminar el paquete <strong>"${pkg.name}"</strong>?<br><br><small class="text-muted">Esta acción no se puede deshacer. El paquete será eliminado permanentemente si no tiene contratos activos.</small>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc3545',
      cancelButtonColor: '#6c757d',
      confirmButtonText: '¡Sí, eliminarlo!',
      cancelButtonText: 'Cancelar'
    }).then((result) => {
      if (result.isConfirmed) {
        this.packageService.deletePackage(pkg.id).subscribe({
          next: (response) => {
            Swal.fire({
              icon: 'success',
              title: '¡Eliminado!',
              text: response.message,
              showConfirmButton: false,
              timer: 2000,
              timerProgressBar: true,
            });
            this.loadPackages();
          },
          error: (error) => {
            Swal.fire({
              icon: 'error',
              title: 'No se puede eliminar el paquete',
              text: error.error?.message || 'Ocurrió un error al eliminar el paquete',
              confirmButtonText: 'OK'
            });
          }
        });
      }
    });
  }

  // Contexto para CYCLON
  get cyclonContext() {
    return {
      currentPage: this.currentPage,
      totalPages: this.totalPages,
      totalPackages: this.packages.length,
      viewMode: this.viewMode,
      showingModal: this.showAddPackageModal
    };
  }

  get currentLanguage(): string {
    return localStorage.getItem('language') || 'en';
  }
}
