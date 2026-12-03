"use client";

import { CheckCircle2, FileUp, Loader2, PencilLine, Sparkles, XCircle } from "lucide-react";
import { useEffect, useRef, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { RemissionDraft } from "../application/remission-extractor";
import { NOTES_MAX, PLACE_MAX } from "../application/turn-schemas";
import { AddressInput } from "./address-input";
import { RemissionPreview } from "./remission-preview";
import { REMISSION_ACCEPT } from "./remission-upload";
import { BTN_WIDE, FIELD } from "./turn-styles";
import { editedFields, formatWeightTons, remissionCheckState } from "./turn-view-model";
import type { Draft } from "./use-remission-draft";

/** A labelled control; the label row carries the "Editado" marker (text plus icon, never color alone). */
function ReviewField({
  label,
  htmlFor,
  required,
  edited,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  edited?: boolean;
  /** Small muted text at the end of the label row (e.g. "Opcional"). */
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={htmlFor} className="gap-1 text-sm text-foreground">
          {label}
          {required && (
            <>
              <span aria-hidden className="text-destructive">
                *
              </span>
              <span className="sr-only">(obligatorio)</span>
            </>
          )}
        </Label>
        {hint && !edited && <span className="text-xs text-muted-foreground">{hint}</span>}
        {edited && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <PencilLine className="size-3" aria-hidden />
            Editado
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** Review of the request before it is created: the remission page (when there is one) beside the editable fields. */
export function RemissionReview({
  draft,
  filePath,
  preview,
  taken,
  checkedNumber,
  checking,
  aiDraft,
  reading,
  busy,
  pending,
  addresses,
  onChange,
  onChangeRemissionNumber,
  onCheckNumber,
  onPickFile,
  onSubmit,
  onCancel,
}: {
  draft: Draft;
  filePath: string | null;
  preview: string | null;
  taken: string | null;
  checkedNumber: string | null;
  checking: boolean;
  aiDraft: RemissionDraft | null;
  reading: boolean;
  busy: boolean;
  pending: boolean;
  addresses: readonly string[];
  onChange: (patch: Partial<Draft>) => void;
  onChangeRemissionNumber: (value: string) => void;
  onCheckNumber: (value: string) => void;
  onPickFile: (file: File) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const edited = editedFields(aiDraft, draft);
  const check = remissionCheckState({ value: draft.remissionNumber, checking, taken, checkedNumber });
  const tons = formatWeightTons(draft.weightKg);
  const weightInvalid = draft.weightKg.trim() !== "" && tons === null;
  const hasFile = filePath !== null;

  // Bring the review into view when it opens so the pinned actions are on screen without scrolling.
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    root.current?.scrollIntoView?.({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, []);

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onPickFile(file);
  }

  return (
    <Card ref={root} className={cn("min-w-0 scroll-mt-4 gap-0 py-0 sm:mx-auto", preview ? "sm:w-fit sm:flex-row" : "sm:w-fit")}>
      {preview && <RemissionPreview src={preview} className="border-b sm:w-52 sm:shrink-0 sm:border-r sm:border-b-0 lg:w-60" />}
      <form className="flex min-h-0 min-w-0 flex-1 flex-col" onSubmit={onSubmit} aria-label="Revisar la solicitud">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b px-4 py-2.5">
          <div className="min-w-0">
            <h3 className="font-heading text-base font-semibold tracking-tight">{hasFile ? "Datos de la remisión" : "Datos de la solicitud"}</h3>
            <p className="text-xs text-muted-foreground">{aiDraft ? "Revisa lo que leyó la IA. " : ""}* obligatorio</p>
          </div>
          {aiDraft && (
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-foreground">
              <Sparkles className="size-3" aria-hidden />
              Leído por IA
            </span>
          )}
        </div>

        <div className="grid gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[repeat(3,8rem)]">
          <ReviewField label={hasFile ? "Remisión" : "Remisión (opcional)"} htmlFor="turn-remission" edited={edited.remissionNumber}>
            <Input
              id="turn-remission"
              className={FIELD}
              value={draft.remissionNumber}
              maxLength={40}
              autoComplete="off"
              placeholder="CEM-320"
              aria-invalid={taken ? true : undefined}
              aria-describedby="turn-remission-status"
              onChange={(e) => onChangeRemissionNumber(e.target.value)}
              onBlur={(e) => onCheckNumber(e.target.value)}
            />
            <p id="turn-remission-status" aria-live="polite" className="min-h-4 text-xs">
              {check === "checking" && (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
                  Verificando…
                </span>
              )}
              {check === "available" && (
                <span className="inline-flex items-center gap-1 text-ok-foreground">
                  <CheckCircle2 className="size-3.5" aria-hidden />
                  Disponible
                </span>
              )}
              {check === "taken" && (
                <span className="inline-flex items-center gap-1 text-danger-foreground">
                  <XCircle className="size-3.5" aria-hidden />
                  Ya tiene una solicitud activa
                </span>
              )}
            </p>
          </ReviewField>

          <ReviewField label="Peso" htmlFor="turn-weight" required edited={edited.weightKg}>
            <div className="relative">
              <Input
                id="turn-weight"
                className={cn(FIELD, "pr-10")}
                inputMode="decimal"
                value={draft.weightKg}
                required
                autoComplete="off"
                placeholder="4200"
                aria-invalid={weightInvalid ? true : undefined}
                aria-describedby="turn-weight-tons"
                onChange={(e) => onChange({ weightKg: e.target.value })}
              />
              <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                kg
              </span>
            </div>
            <p id="turn-weight-tons" aria-live="polite" className={cn("min-h-4 text-xs", weightInvalid ? "text-destructive" : "text-muted-foreground")}>
              {tons ? `= ${tons}` : weightInvalid ? "Peso no válido. Escríbelo en kg." : "En kilogramos."}
            </p>
          </ReviewField>

          <ReviewField label="Lugar" htmlFor="turn-place" required edited={edited.address} className="sm:col-span-3">
            {hasFile ? (
              <Textarea
                id="turn-place"
                className="field-sizing-content min-h-11 resize-none md:min-h-9"
                rows={1}
                value={draft.address}
                maxLength={PLACE_MAX}
                required
                placeholder="Dirección o lugar de entrega"
                onChange={(e) => onChange({ address: e.target.value })}
              />
            ) : (
              <AddressInput
                id="turn-place"
                className={cn(FIELD, "w-full")}
                addresses={addresses}
                value={draft.address}
                maxLength={PLACE_MAX}
                required
                placeholder="Dirección o lugar de entrega"
                onChange={(e) => onChange({ address: e.target.value })}
              />
            )}
          </ReviewField>

          <ReviewField label="Observación" htmlFor="turn-notes" hint="Opcional" className="sm:col-span-3">
            <Textarea
              id="turn-notes"
              className="field-sizing-content min-h-11 resize-none md:min-h-9"
              rows={2}
              value={draft.notes}
              maxLength={NOTES_MAX}
              placeholder="Algo que deban saber (opcional)"
              onChange={(e) => onChange({ notes: e.target.value })}
            />
          </ReviewField>
        </div>

        <div className="space-y-2 border-t bg-card px-4 py-2.5">
          <input ref={picker} type="file" accept={REMISSION_ACCEPT} className="hidden" tabIndex={-1} aria-hidden onChange={onPick} />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className={BTN_WIDE} disabled={busy || taken !== null}>
              {pending ? "Enviando…" : "Solicitar"}
            </Button>
            <Button type="button" variant="outline" className={BTN_WIDE} disabled={busy} onClick={onCancel}>
              Cancelar
            </Button>
            {hasFile && (
              <Button type="button" variant="ghost" className={cn(BTN_WIDE, "sm:ml-auto")} disabled={busy} onClick={() => picker.current?.click()}>
                {reading ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <FileUp aria-hidden />}
                {reading ? "Leyendo…" : "Cambiar archivo"}
              </Button>
            )}
          </div>
        </div>
      </form>
    </Card>
  );
}
