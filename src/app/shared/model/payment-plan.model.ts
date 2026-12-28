export type PaymentPlanType = 'FULL' | 'ADVANCE' | 'INSTALLMENTS' | 'CUSTOM';

export interface PaymentInstallment {
  number?: number;
  /** 'YYYY-MM-DD' */
  dueDate: string;
  /** COP, antes de impuestos */
  amount: number;
}

/** Cuotas pactadas que suman el valor total del contrato (mismas reglas que Backend_Authoriza/src/contract/payment-plan.ts). */
export interface PaymentPlan {
  type: PaymentPlanType;
  installments: PaymentInstallment[];
}
