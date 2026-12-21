import { isCommercialRole, type Role } from "@/lib/permissions";

export type BrandVariant = "imperio" | "logistics" | "hr";

export interface Brand {
  variant: BrandVariant;
  name: string;
  slogan: string;
}

// Fleet and hr sit under the group name with their area as the slogan; Logística Ganadera is a brand of its own.
const FLEET_BRAND: Brand = { variant: "imperio", name: "Grupo Imperio", slogan: "Control de Flota" };
const HR_BRAND: Brand = { variant: "hr", name: "Grupo Imperio", slogan: "Gestión de Personal" };
const LOGISTICS_BRAND: Brand = { variant: "logistics", name: "Logística Ganadera", slogan: "Del campo a tu destino" };

/** The lockup the sidebar shows: the commercial area and human resources have their own, every other role the fleet one. */
export function brandFor(role: Role): Brand {
  if (role === "hr") return HR_BRAND;
  return isCommercialRole(role) ? LOGISTICS_BRAND : FLEET_BRAND;
}
