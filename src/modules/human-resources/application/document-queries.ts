/**
 * Reads of the documents page. Never cached: every read re-checks the `hasHumanResources` flag of the
 * session user. The logos reach the browser as guarded URLs, never as storage paths.
 */
import { requireHumanResources } from "@/lib/session";
import { formatTimeInBogota, todayInBogota } from "@/modules/shared/domain/dates";
import type { DocumentCompany, DocumentEmployee } from "../domain/document-types";
import { isSigningLinkExpired, signingLinkExpiresAt } from "../domain/signing";
import { loadIsleroLogo } from "../infrastructure/settings-repository";
import {
  isImageLogo,
  loadCompanyLogoSources,
  loadDocumentEmployees,
  loadGeneratedDocuments,
  loadSharedDocuments,
  loadTemplates,
} from "../infrastructure/document-repository";

export interface TemplateView {
  id: string;
  name: string;
  category: string;
  body: string;
  companyId: string | null;
  /** ISO day. */
  createdAt: string;
}

export interface GeneratedDocumentView {
  id: string;
  /** Null once the template was deleted. */
  templateId: string | null;
  templateName: string;
  employeeName: string;
  companyName: string | null;
  content: string;
  employeeCedula: string | null;
  /** Key of the special document it was generated from; null for plain text or rows saved before snapshots. */
  kind: string | null;
  /** Snapshot that rebuilds the PDF (see `domain/history-snapshot`); null on old rows. */
  data: Record<string, unknown> | null;
  /** ISO day. */
  createdAt: string;
  /** ISO day of the last edit; null when the row was never edited. */
  updatedAt: string | null;
  /** Name of the user who edited it, when known. */
  updatedByName: string | null;
}

export interface SharedDocumentView {
  id: string;
  token: string;
  kind: string;
  employeeName: string;
  data: Record<string, unknown>;
  signedAt: string | null;
  createdAt: string;
  /** Computed on the server so the browser never compares clocks: the link is past its hour. */
  expired: boolean;
  /** Clock time ("HH:mm", Bogotá) at which the link stops working. */
  expiresAtTime: string;
}

export interface DocumentsView {
  employees: DocumentEmployee[];
  /** `logoPath` is the guarded URL of the logo (null when it has none or is a PDF). */
  companies: DocumentCompany[];
  isleroLogoUrl: string | null;
  templates: TemplateView[];
  history: GeneratedDocumentView[];
  shared: SharedDocumentView[];
  today: string;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export async function getDocumentsView(): Promise<DocumentsView> {
  await requireHumanResources();
  const [employees, companies, isleroLogo, templates, history, shared] = await Promise.all([
    loadDocumentEmployees(),
    loadCompanyLogoSources(),
    loadIsleroLogo(),
    loadTemplates(),
    loadGeneratedDocuments(),
    loadSharedDocuments(),
  ]);
  const now = new Date();
  return {
    employees,
    companies: companies.map((c) => ({ ...c, logoPath: isImageLogo(c.logoPath) ? `/api/recursos-humanos/empresas/${c.id}/logo` : null })),
    isleroLogoUrl: isleroLogo && isImageLogo(isleroLogo.path) ? "/api/recursos-humanos/configuracion/logo-islero" : null,
    templates: templates.map((t) => ({ ...t, createdAt: day(t.createdAt) })),
    history: history.map((h) => ({ ...h, createdAt: day(h.createdAt), updatedAt: h.updatedAt ? day(h.updatedAt) : null })),
    shared: shared.map((s) => ({ id: s.id, token: s.token, kind: s.kind, employeeName: s.employeeName, data: s.data, signedAt: s.signedAt ? todayInBogota(s.signedAt) : null, createdAt: day(s.createdAt), expired: isSigningLinkExpired(s.createdAt, now, s.linkRenewedAt), expiresAtTime: formatTimeInBogota(signingLinkExpiresAt(s.createdAt, s.linkRenewedAt)) })),
    today: todayInBogota(),
  };
}
