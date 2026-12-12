"use client";

/**
 * The screen side of the special documents: their form, preview and PDF, on top of the domain specs
 * (`../domain/document-kinds`). To add one: write its spec there and register its parts here.
 */
import type { ComponentType } from "react";
import { SPECIAL_DOCUMENT_SPECS, findSpecialSpec, type AnyDocumentSpec } from "../domain/document-kinds";
import type { TemplateLike } from "../domain/document-types";
import { calcLiquidacion } from "../domain/liquidation";
import { calcNomina } from "../domain/payroll-slip";
import { downloadDescuentoVacacionesPdf, downloadDiasNoLaboradosPdf, downloadDotacionPdf, downloadLiquidacionPdf, downloadNominaPdf } from "./document-pdf";
import { DescuentoVacacionesForm, DiasNoLaboradosForm, DotacionForm, LiquidacionForm, NominaForm, type FormProps } from "./special-doc-forms";
import { DnlPreview, DnlSharedPreview, DotPreview, DotSharedPreview, DvPreview, DvSharedPreview, LiqPreview, LiqSharedPreview, NomPreview } from "./special-doc-previews";

export interface SharedParts<S> {
  Preview: ComponentType<{ data: S; logo: string | null; firma: string | null }>;
  downloadPdf: (data: S, logoUrl: string | null, firma: string | null) => Promise<boolean>;
}

/* The page handles different document types in one state: every entry only receives the input its own `defaults` produced. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface SpecialDocUi {
  spec: AnyDocumentSpec;
  Form: ComponentType<FormProps<any>>;
  Preview: ComponentType<{ input: any; logo: string | null }>;
  downloadPdf: (input: any, logoUrl: string | null) => Promise<boolean>;
  /** Present when the document can be shared for signing. */
  share?: SharedParts<any>;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function specOf(key: string): AnyDocumentSpec {
  const spec = SPECIAL_DOCUMENT_SPECS.find((s) => s.key === key);
  if (!spec) throw new Error(`Unknown special document: ${key}`);
  return spec;
}

const UI_DOCS: readonly SpecialDocUi[] = [
  {
    spec: specOf("liquidacion"),
    Form: LiquidacionForm,
    Preview: LiqPreview,
    downloadPdf: (i, logoUrl) => downloadLiquidacionPdf({ input: i, calc: calcLiquidacion(i), logoUrl }),
    share: {
      Preview: LiqSharedPreview,
      downloadPdf: (d, logoUrl, firma) => downloadLiquidacionPdf({ input: d.input, calc: d.calc, logoUrl, firma }),
    },
  },
  {
    spec: specOf("nomina"),
    Form: NominaForm,
    Preview: NomPreview,
    downloadPdf: (i, logoUrl) => downloadNominaPdf({ input: i, calc: calcNomina(i), logoUrl }),
  },
  {
    spec: specOf("dotacion"),
    Form: DotacionForm,
    Preview: DotPreview,
    downloadPdf: (i, logoUrl) => downloadDotacionPdf({ input: i, logoUrl }),
    share: { Preview: DotSharedPreview, downloadPdf: (d, logoUrl, firma) => downloadDotacionPdf({ input: d.input, logoUrl, firma }) },
  },
  {
    spec: specOf("descuento_vacaciones"),
    Form: DescuentoVacacionesForm,
    Preview: DvPreview,
    downloadPdf: (i, logoUrl) => downloadDescuentoVacacionesPdf({ input: i, logoUrl }),
    share: { Preview: DvSharedPreview, downloadPdf: (d, logoUrl, firma) => downloadDescuentoVacacionesPdf({ input: d.input, logoUrl, firma }) },
  },
  {
    spec: specOf("dias_no_laborados"),
    Form: DiasNoLaboradosForm,
    Preview: DnlPreview,
    downloadPdf: (i, logoUrl) => downloadDiasNoLaboradosPdf({ input: i, logoUrl }),
    share: { Preview: DnlSharedPreview, downloadPdf: (d, logoUrl, firma) => downloadDiasNoLaboradosPdf({ input: d.input, logoUrl, firma }) },
  },
];

/** The screen parts of the special document a template stands for, if any. */
export function specialDocFor(template: TemplateLike): SpecialDocUi | undefined {
  const spec = findSpecialSpec(template);
  return spec && UI_DOCS.find((d) => d.spec.key === spec.key);
}

/** The screen parts of the signable document of a stored link `kind`. */
export function signableDocFor(kind: string): SpecialDocUi | undefined {
  return UI_DOCS.find((d) => d.spec.key === kind && d.share);
}
