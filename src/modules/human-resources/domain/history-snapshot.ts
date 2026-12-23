/**
 * What the history keeps of a generated document so that its PDF can be rebuilt as it came out: for a special
 * document its input (`kind` + `data.input`) and the logo it was drawn with; a plain text document keeps only its
 * text. Rows saved before the snapshot existed have neither and fall back to the text with the logo of their company.
 */
import { SPECIAL_DOCUMENT_SPECS, specLogoPath } from "./document-kinds";
import type { DocumentCompany } from "./document-types";

/** `data` of a history row: the logo reference is "islero", a company id, or null for none. */
export interface SnapshotData {
  input?: unknown;
  logoRef: string | null;
}

export interface LogoContext {
  companies: readonly DocumentCompany[];
  isleroLogoUrl: string | null;
}

/** Service-station attendants get the islero logo; they are told apart by their position or workplace. */
export function isIsleroStaff(employee: { position?: string | null; workLocation?: string | null } | null | undefined): boolean {
  return `${employee?.position ?? ""} ${employee?.workLocation ?? ""}`.toLowerCase().includes("isler");
}

/** The logo a stored reference stands for: "islero", a company id, or null for none. */
export function logoPathOfRef(ref: string | null, companies: readonly DocumentCompany[], isleroLogo: string | null): string | null {
  if (ref === "islero") return isleroLogo;
  return companies.find((c) => c.id === ref)?.logoPath ?? null;
}

/** Which logo the generator draws by default: the islero logo for islero staff, else the company of the employee. */
export function defaultLogoRef({ isIslero, companyId }: { isIslero: boolean; companyId: string | null }): string | null {
  return isIslero ? "islero" : companyId;
}

export interface ParsedSnapshot {
  input: unknown;
  hasInput: boolean;
  logoRef: string | null;
}

/** The stored `data` of a row, or null when there is none or it is not an object. */
export function parseSnapshot(raw: unknown): ParsedSnapshot | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  return { input: o.input, hasInput: "input" in o && o.input !== undefined && o.input !== null, logoRef: typeof o.logoRef === "string" ? o.logoRef : null };
}

/** Only a liquidation that kept its input in the snapshot can be edited; older rows cannot be rebuilt. */
export function isEditableHistory(row: { kind: string | null; data: unknown }): boolean {
  return row.kind === "liquidacion" && parseSnapshot(row.data)?.hasInput === true;
}

export type HistoryDownloadPlan = { mode: "special"; kind: string; input: unknown; logo: string | null } | { mode: "text"; text: string; logo: string | null };

/** How a history row is downloaded again: rebuilt from its snapshot, or as text; both with the logo. */
export function planHistoryDownload(row: { kind: string | null; data: unknown; content: string; companyName: string | null }, ctx: LogoContext): HistoryDownloadPlan {
  const snapshot = parseSnapshot(row.data);
  const byName = ctx.companies.find((c) => c.name === row.companyName)?.logoPath ?? null;
  const fromRef = (ref: string | null): string | null => {
    const logo = logoPathOfRef(ref, ctx.companies, ctx.isleroLogoUrl);
    return ref === "islero" ? (logo ?? byName) : logo;
  };
  const defaultLogo = snapshot?.logoRef ? fromRef(snapshot.logoRef) : byName;

  const special = row.kind !== null && SPECIAL_DOCUMENT_SPECS.some((s) => s.key === row.kind);
  if (special && snapshot?.hasInput) {
    const own = specLogoPath(row.kind!, snapshot.input, { companies: ctx.companies, isleroLogoPath: ctx.isleroLogoUrl });
    return { mode: "special", kind: row.kind!, input: snapshot.input, logo: own === undefined ? defaultLogo : own };
  }
  return { mode: "text", text: row.content, logo: defaultLogo };
}
