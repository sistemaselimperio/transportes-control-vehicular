"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { saveGeneratedDocumentAction, shareDocumentAction } from "../application/document-actions";
import type { TemplateView } from "../application/document-queries";
import { pickableEmployees, pickableTemplates } from "../domain/document-lists";
import { draftTemplate, fillTemplate, renderDocument } from "../domain/document-text";
import { DRAFT_STORAGE_KEY, parseDraft, serializeDraft } from "../domain/generator-draft";
import type { DocumentCompany, DocumentEmployee } from "../domain/document-types";
import { defaultLogoRef } from "../domain/history-snapshot";
import { AUTENTIC_URL, signingPath } from "../domain/shared-document";
import { downloadDocumentPdf, type PdfOutput } from "./document-pdf";
import { specialDocFor } from "./special-docs";

interface Options {
  employees: readonly DocumentEmployee[];
  companies: readonly DocumentCompany[];
  isleroLogoUrl: string | null;
  templates: readonly TemplateView[];
  /** Success message of the screen. */
  flash: (message: string) => void;
  onError: (message: string) => void;
  /** After a PDF was generated (downloaded or sent to print) and saved to the history. */
  onGenerated: () => void;
  /** After a signing link was created, so the screen can make room for the link. */
  onShared: () => void;
  /** A draft left by a reload, a closed tab or a redeploy was put back in the generator. */
  onRestored: () => void;
}

/* The browser may refuse storage (private mode, full quota): the draft is a convenience, never an error. */
function readDraft(): string | null {
  try {
    return window.localStorage.getItem(DRAFT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeDraft(value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    else window.localStorage.setItem(DRAFT_STORAGE_KEY, value);
  } catch {
    /* ignored on purpose */
  }
}

export interface ShareLink {
  url: string;
  name: string;
  label: string;
}

/** The state and the actions of the generator panel: pick a base document and an employee (in any order), fill, preview, download, print, share. */
export function useDocumentGenerator({ employees, companies, isleroLogoUrl, templates, flash, onError, onGenerated, onShared, onRestored }: Options) {
  const [templateId, setTemplateId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  /* Temporary extra text: used only in the current PDF, never saved in the template. */
  const [extra, setExtra] = useState("");
  /* Where it goes: "start", "end", or n = after line n. */
  const [extraPos, setExtraPos] = useState("end");
  /* The edits of a special document's form, tied to the template and employee they were made for. */
  const [edits, setEdits] = useState<{ scope: string; input: unknown } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareLink, setShareLink] = useState<ShareLink | null>(null);

  const template = templates.find((t) => t.id === templateId);
  const employee = employees.find((e) => e.id === employeeId);
  const company = companies.find((c) => c.id === employee?.companyId);

  /* A special document (own form and PDF), or the text of the template when there is none. */
  const ui = template ? specialDocFor(template) : undefined;
  const scope = `${template?.id ?? ""}:${employee?.id ?? ""}`;
  const defaults = useMemo(
    () => (ui && employee ? ui.spec.defaults({ employee, company, companies }) : null),
    [ui, employee, company, companies],
  );
  const input = ui && defaults ? (edits?.scope === scope ? edits.input : defaults) : null;
  const setInput = (next: unknown) => setEdits({ scope, input: next });
  const active = ui && input ? ui : undefined;

  /* The draft: restored once after mount (storage does not exist on the server), then saved on every change. */
  const [hydrated, setHydrated] = useState(false);
  const restoredOnce = useRef(false);
  useEffect(() => {
    if (restoredOnce.current) return;
    restoredOnce.current = true;
    const draft = parseDraft(readDraft(), new Date(), {
      templateIds: new Set(templates.map((t) => t.id)),
      employeeIds: new Set(employees.map((e) => e.id)),
    });
    if (draft) {
      /* A one-time sync from browser storage, which does not exist during the server render. */
      /* eslint-disable react-hooks/set-state-in-effect */
      setTemplateId(draft.templateId);
      setEmployeeId(draft.employeeId);
      setExtra(draft.extra);
      setExtraPos(draft.extraPos);
      if (draft.input !== undefined) setEdits({ scope: `${draft.templateId}:${draft.employeeId}`, input: draft.input });
      onRestored();
    }
    setHydrated(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    // Runs once: later changes to the lists must not bring an old draft back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draftInput = edits?.scope === scope ? edits.input : undefined;
  useEffect(() => {
    if (!hydrated) return;
    writeDraft(serializeDraft({ templateId, employeeId, extra, extraPos, input: draftInput, savedAt: new Date().toISOString() }));
  }, [hydrated, templateId, employeeId, extra, extraPos, draftInput]);

  const isIslero = `${employee?.position ?? ""} ${employee?.workLocation ?? ""}`.toLowerCase().includes("isler");
  const defaultLogo = isIslero ? (isleroLogoUrl ?? company?.logoPath ?? null) : (company?.logoPath ?? null);
  const logo = active?.spec.logoPath ? active.spec.logoPath(input, { companies, isleroLogoPath: isleroLogoUrl }) : defaultLogo;

  /* The pickers narrow each other: a template of one company only serves its employees, and an employee only sees the templates of everyone or of their company. */
  const searchEmployees = (term: string) => pickableEmployees(employees, template, term);
  const searchTemplates = (term: string) => pickableTemplates(templates, employee, term);

  const baseText = useMemo(() => {
    if (!employee || !template) return "";
    if (template.body.trim()) return fillTemplate(template.body, employee, company);
    return renderDocument(template.category, { employee, company, extra: "" });
  }, [employee, template, company]);

  /* Before an employee is chosen, a text template shows as a draft with blanks, so "Usar" shows the document at once. */
  const draft = useMemo(() => (template && !employee && !ui ? draftTemplate(template.body) : ""), [template, employee, ui]);

  const lines = useMemo(
    () =>
      baseText
        .split(/\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0),
    [baseText],
  );

  const text = useMemo(() => {
    if (!baseText) return "";
    const add = extra.trim();
    if (!add) return baseText;
    if (extraPos === "start") return `${add}\n\n${baseText}`;
    if (extraPos === "end") return `${baseText}\n\n${add}`;
    const idx = Number(extraPos);
    if (!Number.isFinite(idx)) return `${baseText}\n\n${add}`;
    const parts = [...lines];
    parts.splice(idx + 1, 0, add);
    return parts.join("\n\n");
  }, [baseText, extra, extraPos, lines]);

  const resetExtra = () => {
    setExtra("");
    setExtraPos("end");
  };

  /** "Usar" on a base document: starts over with that template. */
  const use = (t: TemplateView) => {
    setTemplateId(t.id);
    setEmployeeId("");
    resetExtra();
  };

  const pickTemplate = (t: TemplateView | null) => {
    setTemplateId(t?.id ?? "");
    resetExtra();
    if (t?.companyId && employee && employee.companyId !== t.companyId) {
      setEmployeeId("");
      flash("Se quitó el empleado: no es de la empresa de ese documento.");
    }
  };

  const pickEmployee = (e: DocumentEmployee | null) => {
    setEmployeeId(e?.id ?? "");
    if (e && template?.companyId && e.companyId !== template.companyId) {
      setTemplateId("");
      resetExtra();
      flash("Se quitó el documento: no es de la empresa de ese empleado.");
    }
  };

  /** The template was deleted: forget it if it was the chosen one. */
  const forget = (id: string) => {
    if (templateId === id) setTemplateId("");
  };

  const guard = () => {
    if (!template || !employee) {
      onError("Selecciona el documento y el empleado.");
      return false;
    }
    return true;
  };

  /** Validates the special document; reports the error and returns false when it is not valid. */
  const validateSpecial = () => {
    if (!ui) return true;
    if (!active) return false;
    const error = active.spec.validate(input);
    if (error) onError(error);
    return !error;
  };

  const downloadPdf = (output: PdfOutput) =>
    active ? active.downloadPdf(input, logo, output) : downloadDocumentPdf({ title: `${template!.name} — ${employee!.fullName}`, text, logoUrl: logo, output });

  /* The history is informational: a failure to save it never blocks the PDF. */
  const saveHistory = async () => {
    if (!template || !employee) return;
    try {
      /* What rebuilds the PDF later: the input of a special document and the logo it was drawn with. */
      await saveGeneratedDocumentAction({
        templateId: template.id,
        employeeId: employee.id,
        content: active ? active.spec.toText(input) : text,
        kind: active ? active.spec.key : null,
        data: { ...(active ? { input } : {}), logoRef: defaultLogoRef({ isIslero, companyId: employee.companyId }) },
      });
    } catch {
      /* ignored on purpose */
    }
  };

  const generatePdf = async (output: PdfOutput = "download"): Promise<boolean> => {
    if (!guard()) return false;
    if (!validateSpecial()) return false;
    try {
      await downloadPdf(output);
    } catch {
      onError("No se pudo generar el PDF.");
      return false;
    }
    await saveHistory();
    writeDraft(null);
    flash(output === "print" ? `Enviado a imprimir: ${template!.name} — ${employee!.fullName}.` : `PDF generado: ${template!.name} — ${employee!.fullName}.`);
    onGenerated();
    return true;
  };

  /* As in the legacy app: it opens the signature service even when the PDF could not be generated. */
  const toAutentic = async () => {
    if (!guard()) return;
    await generatePdf();
    window.open(AUTENTIC_URL, "_blank", "noopener");
  };

  const share = async () => {
    if (!guard() || !active?.share || !employee || !validateSpecial()) return;
    setSharing(true);
    try {
      const result = await shareDocumentAction({ employeeId: employee.id, kind: active.spec.key, input });
      if (!result.ok) {
        onError(result.error);
        return;
      }
      writeDraft(null);
      setShareLink({ url: `${window.location.origin}${signingPath(result.value.token)}`, name: employee.fullName, label: active.spec.label });
      onShared();
    } catch {
      onError("No se pudo crear el link.");
    } finally {
      setSharing(false);
    }
  };

  return {
    templateId,
    employeeId,
    pickTemplate,
    pickEmployee,
    searchEmployees,
    searchTemplates,
    extra,
    setExtra,
    extraPos,
    setExtraPos,
    resetExtra,
    template,
    employee,
    company,
    ui,
    active,
    input,
    setInput,
    logo,
    lines,
    text,
    draft,
    sharing,
    shareLink,
    closeShareLink: () => setShareLink(null),
    use,
    forget,
    generatePdf,
    toAutentic,
    share,
  };
}

export type DocumentGenerator = ReturnType<typeof useDocumentGenerator>;
