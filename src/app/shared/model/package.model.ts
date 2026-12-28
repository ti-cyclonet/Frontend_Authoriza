import { Rol } from "./rol";
import { UsageLimitVariableDTO } from "./new-package-dto";

export interface Image {
  id: string;
  fileName: string;
  url: string;
}

export interface Configuration {
  id: string;
  price: string;
  totalAccount: number;
  rol: Rol;
  package: {
    id: string;
    name: string;
    description: string;
  };
}

export interface Package {
  id: string;
  code?: string;
  name: string;
  description: string;
  price?: number;
  annualPrice?: number | null;
  isBillable?: boolean;
  targetApplication?: string;
  configurations: Configuration[];
  images: Image[];
  usageLimitVariables?: UsageLimitVariableDTO[];
}
