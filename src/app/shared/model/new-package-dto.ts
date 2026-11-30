export interface RoleConfigurationDTO {
  rolId: string;
  totalAccount: number;
  price: number;
  roleName?: string;
}

export interface UsageLimitVariableDTO {
  variableName: string;
  displayName: string;
  maxValue: number;
  targetApplication: string;
  limitType?: string;
}

export interface NewPackageDTO {
  name: string;
  description?: string;
  price?: number;
  isBillable?: boolean;
  showInLanding?: boolean;
  displayName?: string;
  displayOrder?: number;
  isHighlighted?: boolean;
  ctaLabel?: string;
  ctaType?: string;
  targetApplication?: string | null;
  /** IVA del plan: 'GRAVADO', 'EXCLUIDO' o '' (sin definir). Lo define el contador. */
  taxTreatment?: 'GRAVADO' | 'EXCLUIDO' | '';
  /** Fundamento que sale en la factura cuando es EXCLUIDO. */
  taxNote?: string;
  configurations: RoleConfigurationDTO[];
  images?: File[];
  usageLimitVariables?: UsageLimitVariableDTO[];
}
