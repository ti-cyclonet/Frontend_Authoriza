import { Package } from "./package.model";
import { PaymentPlan } from "./payment-plan.model";
import { User } from "./user";

export type ContractNoveltyType =
  | 'SUSPENDED' | 'OVERDUE' | 'EXPIRED' | 'PAYMENT_REVIEW' | 'EXPIRING' | 'ISSUE_PENDING' | 'CYCLONET_SIGNATURE' | 'CLIENT_SIGNATURE';

/** Algo del contrato que pide atención (lo calcula Authoriza). */
export interface ContractNovelty {
  type: ContractNoveltyType;
  severity: 'high' | 'medium';
  days?: number;
  count?: number;
  amount?: number;
}

export interface Contract {
  id: string;
  code: string;
  value: number;
  mode: string;
  payday: number | null;
  /** Cuotas pactadas; sin plan se factura por la modalidad. */
  paymentPlan?: PaymentPlan | null;
  startDate: string;
  endDate: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  pdfUrl?: string;
  codePrefix?: string;
  businessSector?: string;
  /** Solo viene en la lista de contratos. */
  novelties?: ContractNovelty[];
  user: User;
  package: Package;
}