import { Package } from "./package.model";
import { PaymentPlan } from "./payment-plan.model";
import { User } from "./user";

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
  user: User;
  package: Package;
}