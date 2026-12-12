"use client";

import { FileDown, PenTool, Printer, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { DocumentCompany } from "../domain/document-types";
import { DocumentText } from "./document-text-view";
import type { DocumentGenerator as Generator } from "./use-document-generator";

/** "Generar PDF": choose the employee, fill the extra text or the form of a special document, preview and download. */
export function DocumentGenerator({ g, companies }: { g: Generator; companies: readonly DocumentCompany[] }) {
  const { active, template, company, logo, input, text } = g;

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <div className="panel space-y-4 p-5">
        <div className="space-y-1.5">
          <Label>Documento</Label>
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{template?.name ?? "Elige «Usar» en un documento base"}</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="emp-search">
            Empleado <span className="text-destructive">*</span>
          </Label>
          <Input id="emp-search" placeholder="Buscar por nombre o cédula…" value={g.search} onChange={(e) => g.setSearch(e.target.value)} className="h-10 md:h-9" />
          <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-1">
            {g.visibleEmployees.length === 0 && <p className="px-2 py-3 text-xs text-muted-foreground">Sin resultados.</p>}
            {g.visibleEmployees.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => g.setEmployeeId(e.id)}
                aria-pressed={g.employeeId === e.id}
                className={`w-full rounded px-2 py-2 text-left text-xs hover:bg-muted md:py-1.5 ${g.employeeId === e.id ? "bg-muted font-medium" : ""}`}
              >
                {e.fullName} — {e.cedula}
              </button>
            ))}
          </div>
        </div>

        {active ? (
          <active.Form value={input} onChange={g.setInput} companies={companies} />
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="extra-text">Información adicional (temporal)</Label>
            <Textarea id="extra-text" rows={4} placeholder="Escribe texto extra que se agregará solo a este documento…" value={g.extra} onChange={(e) => g.setExtra(e.target.value)} />
            <Label htmlFor="extra-pos" className="pt-1">
              ¿Dónde se agrega?
            </Label>
            <NativeSelect id="extra-pos" value={g.extraPos} onChange={(e) => g.setExtraPos(e.target.value)}>
              <option value="start">Al inicio del documento</option>
              {g.lines.map((l, i) => (
                <option key={i} value={String(i)}>
                  Después del renglón {i + 1}: {l.slice(0, 45)}…
                </option>
              ))}
              <option value="end">Al final del documento</option>
            </NativeSelect>
            <p className="text-[11px] text-muted-foreground">Este texto se agrega en la posición elegida del documento que vas a generar y no se guarda en el documento base; al salir desaparece.</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-11 gap-2 px-4 md:h-9" onClick={() => void g.generatePdf()}>
            <FileDown aria-hidden /> Descargar PDF
          </Button>
          {active?.share && (
            <Button type="button" variant="outline" className="h-11 gap-2 px-4 md:h-9" disabled={g.sharing} onClick={() => void g.share()}>
              <Share2 aria-hidden /> Compartir
            </Button>
          )}
          <Button type="button" variant="outline" className="h-11 gap-2 px-4 md:h-9" onClick={() => void g.toAutentic()}>
            <PenTool aria-hidden /> Enviar a Autentic
          </Button>
          <Button type="button" variant="outline" className="h-11 gap-2 px-4 md:h-9" onClick={() => void g.generatePdf()}>
            <Printer aria-hidden /> Imprimir
          </Button>
        </div>
      </div>

      <div className="min-w-0 space-y-6">
        <div className="panel p-6">
          <p className="text-xs tracking-wide text-muted-foreground uppercase">Previsualización</p>
          {logo && !g.ui && (
            // eslint-disable-next-line @next/next/no-img-element -- a guarded, per-company route; next/image would add nothing
            <img src={logo} alt={`Logo de ${company?.name ?? "la empresa"}`} className="mt-3 h-20 object-contain" />
          )}
          {text && !logo && company && <p className="mt-3 text-[11px] text-warn-foreground">Esta empresa no tiene logo configurado; el documento se generará sin logo.</p>}
          {active ? (
            <div className="mt-3">
              <active.Preview input={input} logo={logo} />
            </div>
          ) : (
            <div className="mt-3 min-h-96">{text ? <DocumentText text={text} /> : <p className="text-sm">Selecciona un documento base y un empleado para ver el resultado.</p>}</div>
          )}
        </div>
      </div>
    </div>
  );
}
