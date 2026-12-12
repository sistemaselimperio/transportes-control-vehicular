"use client";

import { useRef } from "react";
import { ActionForm, Field } from "@/components/app/action-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { TemplateView } from "../application/document-queries";
import { createTemplateAction, updateTemplateAction } from "../application/document-actions";
import { DOC_CATEGORIES, DOC_VARIABLES, categoryLabel } from "../domain/document-text";
import type { DocumentCompany } from "../domain/document-types";

/** Create or edit a base document: name, type, company and the text with its {VARIABLES}. */
export function TemplateForm({ template, companies, onDone, onCancel }: { template?: TemplateView; companies: readonly DocumentCompany[]; onDone: (message: string) => void; onCancel: () => void }) {
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const category = template?.category ?? "contrato";
  // A legacy template keeps its category even though the selector no longer offers it.
  const knownCategory = DOC_CATEGORIES.some((c) => c.value === category);

  const insertVar = (key: string) => {
    const el = bodyRef.current;
    if (!el) return;
    el.focus();
    el.setRangeText(`{${key}}`, el.selectionStart, el.selectionEnd, "end");
  };

  return (
    <ActionForm action={(fd) => (template ? updateTemplateAction(template.id, fd) : createTemplateAction(fd))} submitLabel={template ? "Guardar" : "Crear documento"} onDone={onDone} onCancel={onCancel}>
      <p className="text-sm text-muted-foreground">
        Pega el texto del documento y reemplaza los datos que cambian por variables como {"{NOMBRE}"} o {"{CEDULA}"}.
      </p>
      <Field label="Nombre del documento" htmlFor="tpl-name" required>
        <Input id="tpl-name" name="name" defaultValue={template?.name ?? ""} maxLength={160} required placeholder="Contrato Conductor - Transportes" className="h-10 md:h-9" />
      </Field>
      <Field label="Tipo" htmlFor="tpl-category" required>
        <NativeSelect id="tpl-category" name="category" defaultValue={category} className="md:h-9">
          {!knownCategory && <option value={category}>{categoryLabel(category)}</option>}
          {DOC_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Empresa (opcional)" htmlFor="tpl-company" hint="Si lo dejas en «Todas las empresas», el documento sirve para empleados de cualquier empresa.">
        <NativeSelect id="tpl-company" name="companyId" defaultValue={template?.companyId ?? ""} className="md:h-9">
          <option value="">Todas las empresas</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Contenido del documento" htmlFor="tpl-body" required>
        <Textarea
          id="tpl-body"
          name="body"
          ref={bodyRef}
          rows={14}
          required
          defaultValue={template?.body ?? ""}
          className="font-mono text-xs"
          placeholder={"CONTRATO DE TRABAJO A TÉRMINO FIJO\n\nEn {LUGAR}, a los {DIA} días del mes de {MES} del año {AÑO}...\n\nEMPLEADOR: {EMPRESA}\nTRABAJADOR: {NOMBRE_COMPLETO}\nCÉDULA: {CEDULA}\nCARGO: {CARGO}"}
        />
      </Field>
      <div className="rounded-lg border bg-muted/40 p-3">
        <p className="mb-2 text-xs font-medium">Variables disponibles (clic para insertar)</p>
        <div className="flex flex-wrap gap-1.5">
          {DOC_VARIABLES.map((v) => (
            <button key={v.key} type="button" title={v.label} onClick={() => insertVar(v.key)} className="rounded border bg-card px-2 py-0.5 font-mono text-[11px] hover:bg-muted">
              {`{${v.key}}`}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">El logo de la empresa se agrega automáticamente en la parte superior del PDF.</p>
      </div>
    </ActionForm>
  );
}
