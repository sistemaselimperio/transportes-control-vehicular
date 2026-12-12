/** Companies and their logos: the file rules, the storage paths and the NIT helpers. Pure. */
import { sniffFileKind } from "@/modules/shared/domain/file-kind";

/** The key of the single logo used on the documents of isleros (service-station attendants). */
export const ISLERO_LOGO_KEY = "islero_logo";

/** Where the logos live in the files bucket (the legacy `logos` bucket's files move under it). */
export const LOGO_PREFIX = "rrhh/logos";

/** The logo limit sits below the 4.5 MB body limit of the server actions. */
export const MAX_LOGO_BYTES = 4 * 1024 * 1024;

export type LogoExtension = "png" | "jpg" | "pdf";

export interface LogoKind {
  ext: LogoExtension;
  mimeType: "image/png" | "image/jpeg" | "application/pdf";
}

/** A logo as stored in a company row or in the `islero_logo` setting. */
export interface StoredLogo {
  path: string;
  name: string;
}

/** What a logo really is, from its bytes. Like the legacy app only PNG, JPG and PDF pass (no WebP). */
export function sniffLogo(data: Buffer): LogoKind | null {
  const kind = sniffFileKind(data);
  if (kind?.mimeType === "image/png") return { ext: "png", mimeType: "image/png" };
  if (kind?.mimeType === "image/jpeg") return { ext: "jpg", mimeType: "image/jpeg" };
  if (kind?.mimeType === "application/pdf") return { ext: "pdf", mimeType: "application/pdf" };
  return null;
}

/** `rrhh/logos/<company id>/<timestamp>.<ext>`: a new name per upload, so a replaced logo is never served from a cache. */
export function companyLogoPath(companyId: string, ext: LogoExtension, now: Date): string {
  return `${LOGO_PREFIX}/${companyId}/${now.getTime()}.${ext}`;
}

export function isleroLogoPath(ext: LogoExtension, now: Date): string {
  return `${LOGO_PREFIX}/isleros/${now.getTime()}.${ext}`;
}

/** The lower-case extension of a stored path, or null when it has none. */
export function logoExtension(path: string): string | null {
  const dot = path.lastIndexOf(".");
  return dot > path.lastIndexOf("/") && dot < path.length - 1 ? path.slice(dot + 1).toLowerCase() : null;
}

/**
 * Where a logo of the legacy `logos` bucket goes in this app's bucket; null when the path is already
 * under the prefix. Refuses paths that could climb out of it.
 */
export function legacyLogoTarget(oldPath: string): string | null {
  if (oldPath.startsWith(`${LOGO_PREFIX}/`)) return null;
  if (oldPath.startsWith("/") || oldPath.split("/").some((part) => part === ".." || part === "")) throw new Error(`Unsafe logo path: ${oldPath}`);
  return `${LOGO_PREFIX}/${oldPath}`;
}

/** An NIT as stored: trimmed, inner spaces collapsed. */
export function normalizeNit(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** What identifies an NIT: its digits, so "901.661.832-5" and "901661832-5" are the same one. */
export function nitKey(nit: string): string {
  return nit.replace(/\D/g, "");
}

/** The logo of a setting value. The legacy app saved `{}` for a removed logo, which means no logo. */
export function parseStoredLogo(value: unknown): StoredLogo | null {
  if (typeof value !== "object" || value === null) return null;
  const { path, name } = value as { path?: unknown; name?: unknown };
  if (typeof path !== "string" || path === "") return null;
  return { path, name: typeof name === "string" && name !== "" ? name : (path.split("/").pop() ?? path) };
}
