import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CurrencyFormatPipe } from '../../../shared/pipes/custom-currency.pipe';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { PaymentOption, PaymentPlanState } from './payment-plan-state';

/** Forma de pago del contrato: mes a mes, 100 % al inicio, anticipo y saldo, cuotas iguales o a la medida. */
@Component({
  selector: 'app-payment-plan',
  standalone: true,
  imports: [CommonModule, FormsModule, CurrencyFormatPipe, TranslatePipe],
  templateUrl: './payment-plan.component.html',
  styleUrl: './payment-plan.component.css',
})
export class PaymentPlanComponent {
  @Input({ required: true }) state!: PaymentPlanState;
  @Output() optionChange = new EventEmitter<PaymentOption>();

  readonly options: PaymentOption[] = ['MONTHLY', 'FULL', 'ADVANCE', 'INSTALLMENTS', 'CUSTOM'];
  readonly frequencies = [1, 2, 3, 4, 6, 12];
  readonly advances = [30, 50, 70];

  choose(option: PaymentOption): void {
    this.state.choose(option);
    this.optionChange.emit(option);
  }

  /** Semestral y Anual solo aparecen si el contrato ya estaba así. */
  get legacyOption(): PaymentOption | null {
    return this.options.includes(this.state.option) ? null : this.state.option;
  }

  setAdvance(pct: number): void {
    this.state.advancePct = pct;
    this.state.recalculate();
  }

  get hasRows(): boolean {
    return this.state.isPlan && this.state.rows.length > 0;
  }

  trackRow(index: number): number {
    return index;
  }
}
