"use client";

import { FileUp, Loader2, Plus, Sparkles } from "lucide-react";
import { useEffect, useRef, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { CompanyPointRow } from "../domain/company-point";
import { REMISSION_ACCEPT } from "./remission-upload";
import { RemissionPreview } from "./remission-preview";
import type { CatalogClient, StopDraft } from "./stop-draft";
import { StopFields } from "./stop-fields";
import { BTN_WIDE } from "./turn-styles";
import { remissionCheckState } from "./turn-view-model";

/** Review of one stop before it joins the request: the remission page (when there is one) beside the editable fields. */
export function RemissionReview({
  draft,
  preview,
  taken,
  checkedNumber,
  checking,
  reading,
  busy,
  pending,
  position,
  requireLocation,
  requirePoint,
  clients,
  points,
  addresses,
  onChange,
  onChangeRemissionNumber,
  onCheckNumber,
  onPickFile,
  onAddStop,
  onSubmit,
  onCancel,
}: {
  draft: StopDraft;
  preview: string | null;
  taken: string | null;
  checkedNumber: string | null;
  checking: boolean;
  reading: boolean;
  busy: boolean;
  pending: boolean;
  /** Which stop of the request this one will be (1-based). */
  position: number;
  requireLocation: boolean;
  requirePoint: boolean;
  clients: readonly CatalogClient[];
  points: readonly CompanyPointRow[];
  addresses: readonly string[];
  onChange: (patch: Partial<StopDraft>) => void;
  onChangeRemissionNumber: (value: string) => void;
  onCheckNumber: (value: string) => void;
  onPickFile: (file: File) => void;
  /** "+ Agregar parada". */
  onAddStop: () => void;
  /** Adds this stop and sends the whole request. */
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const ai = draft.ai;
  const edited = {
    remissionNumber: ai !== null && ai.remissionNumber.trim() !== "" && ai.remissionNumber.trim() !== draft.remissionNumber.trim(),
    address: ai !== null && ai.address.trim() !== "" && ai.address.trim() !== draft.address.trim(),
    weightKg: ai !== null && ai.weightKg.trim() !== "" && ai.weightKg.trim() !== draft.weightKg.trim(),
    client: false,
  };
  const check = remissionCheckState({ value: draft.remissionNumber, checking, taken, checkedNumber });
  const hasFile = typeof draft.filePath === "string";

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
      <form className="flex min-h-0 min-w-0 flex-1 flex-col" onSubmit={onSubmit} aria-label={`Revisar la parada ${position}`}>
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b px-4 py-2.5">
          <div className="min-w-0">
            <h3 className="font-heading text-base font-semibold tracking-tight">
              Parada {position}
              <span className="font-normal text-muted-foreground"> · {hasFile ? "datos de la remisión" : "datos a mano"}</span>
            </h3>
            <p className="text-xs text-muted-foreground">{ai ? "Revisa lo que leyó la IA. " : ""}* obligatorio</p>
          </div>
          {ai && (
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-medium text-foreground">
              <Sparkles className="size-3" aria-hidden />
              Leído por IA
            </span>
          )}
        </div>

        <div className="px-4 py-3">
          <StopFields
            idPrefix="turn-stop"
            draft={draft}
            requireLocation={requireLocation}
            requirePoint={requirePoint}
            clients={clients}
            points={points}
            addresses={addresses}
            edited={edited}
            remissionCheck={check}
            remissionTaken={taken !== null}
            onChange={onChange}
            onChangeRemission={onChangeRemissionNumber}
            onBlurRemission={onCheckNumber}
          />
        </div>

        <div className="space-y-2 border-t bg-card px-4 py-2.5">
          <input ref={picker} type="file" accept={REMISSION_ACCEPT} className="hidden" tabIndex={-1} aria-hidden onChange={onPick} />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className={BTN_WIDE} disabled={busy || taken !== null}>
              {pending ? "Enviando…" : "Solicitar"}
            </Button>
            <Button type="button" variant="outline" className={BTN_WIDE} disabled={busy || taken !== null} onClick={onAddStop}>
              <Plus aria-hidden />
              Agregar parada
            </Button>
            <Button type="button" variant="ghost" className={BTN_WIDE} disabled={busy} onClick={onCancel}>
              Descartar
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
