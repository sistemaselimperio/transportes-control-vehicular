"use client";

import { Dialog } from "@base-ui/react/dialog";
import {
  ArrowDown,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  FileText,
  Loader2,
  Maximize2,
  Plus,
  RotateCw,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { isFarFromToday } from "../domain/date-distance";
import type { CorrectedFields, FleetField } from "../domain/fleet-matching";
import { applyImportCotero, importCoteroIssues, importDateRange, readUnitWarning, type ImportCotero } from "../domain/import-cotero";
import type { ReceiptPayUnit } from "../domain/pay-unit";
import { draftIssues, duplicateNumbers, type ReceiptDraft } from "../domain/receipt-rules";
import { normalizeReceiptNumber } from "../domain/receipt-number";
import type { Tariffs } from "../domain/tariff";
import { BADGE, DuplicateBadge, KnownCoteroBadge, MismatchBadge } from "./badges";
import { formatCop } from "./format";
import { PayUnitToggle } from "./pay-unit-toggle";
import { ReceiptFields } from "./receipt-fields";
import type { FleetControl } from "./use-fleet";

/** A receipt of the batch under review: what was read (or typed), where its original file is and its page image. */
export interface ReviewItem {
  key: number;
  draft: ReceiptDraft;
  filePath: string | null;
  pageNumber: number | null;
  /** Object URL of the page image shown beside the fields; null for a receipt typed by hand. */
  preview: string | null;
  /** Where it comes from, for the caption ("recibos.pdf · hoja 2"). */
  source: string;
  /** The plates and driver the fleet corrected, with what the AI had read; an entry goes when that field is edited. */
  corrected: CorrectedFields;
  /** The unit the sheet's total box showed (null: no unit word, or typed by hand); the import's header decides what is saved. */
  readUnit: ReceiptPayUnit | null;
}

const FLEET_FIELDS: readonly FleetField[] = ["vehiclePlate", "trailerPlate", "driverName"];

const FORM_ID = "review-receipt-form";

/** Puts the cursor on the first field to fix of the receipt on screen, once it has rendered. */
function focusFirstProblem() {
  requestAnimationFrame(() => {
    const form = document.getElementById(FORM_ID);
    const field = form?.querySelector<HTMLElement>("[aria-invalid='true']") ?? form?.querySelector<HTMLElement>("input");
    field?.focus();
  });
}

const IMAGE_BUTTON =
  "flex size-11 items-center justify-center rounded-lg border bg-card text-foreground shadow-soft outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 md:size-9";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The review-and-confirm screen, laid out like a document viewer: the receipts of the batch in a rail,
 * the page of the one selected large and fixed in the middle, and its fields beside it. Missing fields,
 * duplicate numbers (already stored or repeated here) and amounts far from the tariff are marked;
 * nothing is saved until "Guardar", and a receipt with a missing field or a duplicate number blocks it.
 * So does a plate or driver that is not in the active fleet (`fleet`). The whole import is one cotero:
 * a single header (`cotero`) is forced onto every receipt; a missing name or unreadable cédula blocks
 * saving there.
 */
export function ReceiptReview({
  open,
  items,
  existingNumbers,
  tariffs,
  fleet,
  notes,
  cotero,
  coteroKnown,
  onCoteroChange,
  onChange,
  onAddManual,
  onCheckNumber,
  onSave,
  onCancel,
  today,
  onRotate,
}: {
  open: boolean;
  items: readonly ReviewItem[];
  /** Normalized numbers already stored. */
  existingNumbers: ReadonlySet<string>;
  tariffs: Tariffs;
  fleet: FleetControl;
  /** Things that went wrong while reading (a file or a page that could not be read). */
  notes: readonly string[];
  /** The one cotero of the import, editable in the header. */
  cotero: ImportCotero;
  /** Its cédula belongs to a cotero already registered. */
  coteroKnown: boolean;
  onCoteroChange: (cotero: ImportCotero) => void;
  onChange: (items: ReviewItem[]) => void;
  onAddManual: () => void;
  /** Called when a receipt number field is left, to ask the server whether it already exists. */
  onCheckNumber: (draft: ReceiptDraft) => void;
  /** Saves the batch; resolves to an error message, or null when it was saved. */
  onSave: () => Promise<string | null>;
  onCancel: () => void;
  /** Colombia's current day: a receipt date far from it is flagged as a likely misread year. */
  today: string;
  /** Turns the page image of the receipt `key` a quarter clockwise (on screen only). */
  onRotate: (key: number) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rotating, setRotating] = useState<number | null>(null);
  /** The receipt on screen; `last` follows the one just added by hand until another is picked. */
  const [pick, setPick] = useState<{ key: number | null; last: boolean }>({ key: null, last: false });

  const reviews = useMemo(() => {
    const batchDuplicates = duplicateNumbers(items.map((i) => normalizeReceiptNumber(i.draft.receiptNumber)));
    return items.map((i) => {
      const review = draftIssues(applyImportCotero(i.draft, cotero), { existingNumbers, batchDuplicates, tariffs, fleet: fleet.fleet });
      // The cotero is judged once, in the header: its issues never mark a receipt.
      const issues = review.issues.filter((issue) => issue.field !== "coteroName" && issue.field !== "coteroDocument");
      return { ...review, issues, blocked: issues.length > 0 || review.duplicate !== null };
    });
  }, [items, cotero, existingNumbers, tariffs, fleet.fleet]);
  const blocked = reviews.filter((r) => r.blocked).length;
  const ready = items.length - blocked;
  const coteroIssues = useMemo(() => importCoteroIssues(cotero), [cotero]);
  const range = useMemo(() => importDateRange(items.map((i) => i.draft)), [items]);
  const nameIssue = coteroIssues.find((i) => i.field === "coteroName");
  const documentIssue = coteroIssues.find((i) => i.field === "coteroDocument");
  const summary = `${plural(items.length, "recibo", "recibos")}${
    range ? ` · ${range.from === range.to ? formatDisplayDate(range.from) : `${formatDisplayDate(range.from)} al ${formatDisplayDate(range.to)}`}` : ""
  }`;

  const found = pick.last ? items.length - 1 : items.findIndex((i) => i.key === pick.key);
  const index = items.length === 0 ? -1 : Math.max(0, found);
  const item = index >= 0 ? items[index] : null;
  const review = index >= 0 ? reviews[index] : null;

  const select = (key: number) => setPick({ key, last: false });

  function goToNextBlocked() {
    if (blocked === 0) return;
    for (let step = 1; step <= items.length; step++) {
      const at = (index + step) % items.length;
      if (reviews[at].blocked) {
        select(items[at].key);
        focusFirstProblem();
        return;
      }
    }
  }

  function remove(key: number) {
    const at = items.findIndex((i) => i.key === key);
    const neighbour = items[at + 1] ?? items[at - 1];
    if (neighbour) select(neighbour.key);
    onChange(items.filter((i) => i.key !== key));
  }

  function update(draft: ReceiptDraft) {
    if (!item) return;
    onChange(
      items.map((i) => {
        if (i.key !== item.key) return i;
        // A field the person edits is theirs again: no longer "corrected".
        const corrected = { ...i.corrected };
        const switched = draft.privateVehicle !== i.draft.privateVehicle;
        for (const field of FLEET_FIELDS) if (switched || draft[field] !== i.draft[field]) delete corrected[field];
        return { ...i, draft, corrected };
      }),
    );
  }

  async function rotate(key: number) {
    setRotating(key);
    try {
      await onRotate(key);
    } finally {
      setRotating(null);
    }
  }

  async function save() {
    setError(null);
    setSaving(true);
    try {
      setError(await onSave());
    } finally {
      setSaving(false);
    }
  }

  const toFix = review ? review.issues.length + (review.duplicate ? 1 : 0) : 0;
  const farDate = item ? isFarFromToday(item.draft.date, today) : false;
  // A receipt marked as a fixed value has no unit to compare with the header's.
  const unitWarning = item && item.draft.payUnit !== "fixed" ? readUnitWarning(item.readUnit, cotero.payUnit) : null;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && !saving && onCancel()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-foreground/35 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 flex max-h-[96dvh] flex-col overflow-hidden rounded-t-2xl border-t bg-popover text-popover-foreground shadow-soft outline-none md:inset-auto md:top-1/2 md:left-1/2 md:h-[min(46rem,calc(100dvh-3rem))] md:max-h-none md:w-[min(72rem,calc(100vw-3rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border">
          {/* Header: the title and the one cotero of the batch, on one band. */}
          <header className="relative flex flex-wrap items-end gap-x-6 gap-y-3 border-b py-3 pr-14 pl-4 md:pl-5">
            <div className="mr-auto min-w-0">
              <Dialog.Title className="text-base leading-snug font-semibold tracking-tight">Revisar recibos</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-sm text-muted-foreground">
                Compara cada recibo con su hoja. Se guardan a nombre del cotero; nada se guarda hasta que confirmes.
              </Dialog.Description>
            </div>

            <section aria-label="Cotero de los recibos" className="flex w-full flex-wrap items-end gap-3 lg:w-auto">
              <div className="min-w-0 flex-1 space-y-1 sm:w-60 sm:flex-none">
                <Label htmlFor="review-cotero-name" className="gap-1 text-xs text-muted-foreground">
                  Cotero
                  <span aria-hidden className="text-destructive">
                    *
                  </span>
                  {coteroKnown && <KnownCoteroBadge />}
                </Label>
                <Input
                  id="review-cotero-name"
                  autoComplete="off"
                  list="cotero-names"
                  placeholder="Nombre del cotero"
                  className="h-10 md:h-9"
                  aria-invalid={nameIssue ? true : undefined}
                  aria-describedby={nameIssue ? "review-cotero-name-issue" : undefined}
                  value={cotero.name}
                  onChange={(e) => onCoteroChange({ ...cotero, name: e.target.value })}
                />
              </div>
              <div className="w-40 space-y-1 sm:w-44">
                <Label htmlFor="review-cotero-document" className="text-xs text-muted-foreground">
                  Cédula
                </Label>
                <Input
                  id="review-cotero-document"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Junto a la firma"
                  title="Junto a la firma; identifica al cotero aunque el nombre cambie."
                  className="num h-10 md:h-9"
                  aria-invalid={documentIssue ? true : undefined}
                  aria-describedby={documentIssue ? "review-cotero-document-issue" : undefined}
                  value={cotero.document}
                  onChange={(e) => onCoteroChange({ ...cotero, document: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <span id="review-cotero-unit-label" className="block text-xs text-muted-foreground">
                  Cobra por
                </span>
                <PayUnitToggle value={cotero.payUnit} onChange={(payUnit) => onCoteroChange({ ...cotero, payUnit })} label="Cobra por" />
              </div>
              <p className="num pb-2 text-sm whitespace-nowrap text-muted-foreground" aria-live="polite">
                {summary}
              </p>
            </section>

            <Dialog.Close
              aria-label="Cerrar"
              className="absolute top-2 right-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <X className="size-5" aria-hidden />
            </Dialog.Close>
            {(nameIssue || documentIssue) && (
              <p className="flex w-full items-center gap-1.5 text-sm text-destructive">
                <CircleAlert className="size-4 shrink-0" aria-hidden />
                <span id={nameIssue ? "review-cotero-name-issue" : "review-cotero-document-issue"}>
                  {nameIssue ? "Falta el nombre del cotero." : "No se entiende la cédula del cotero."}
                </span>
              </p>
            )}
          </header>

          {/* Body: rail · page · fields. One scroll on a phone; each column its own on a wide screen. */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:grid lg:grid-cols-[12rem_minmax(0,1fr)_minmax(22rem,26rem)] lg:overflow-hidden">
            <nav aria-label="Recibos de la lista" className="flex flex-col border-b bg-muted/40 lg:min-h-0 lg:border-r lg:border-b-0">
              <ul className="flex gap-1.5 overflow-x-auto p-2 lg:flex-1 lg:flex-col lg:gap-1 lg:overflow-x-visible lg:overflow-y-auto">
                {items.map((entry, at) => {
                  const r = reviews[at];
                  const current = at === index;
                  return (
                    <li key={entry.key} className="shrink-0">
                      <button
                        type="button"
                        aria-current={current ? "true" : undefined}
                        onClick={() => select(entry.key)}
                        className={cn(
                          "flex min-h-11 w-max items-center gap-2 rounded-lg px-2.5 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:w-full",
                          current ? "bg-card shadow-soft" : "hover:bg-card/70",
                        )}
                      >
                        {r.blocked ? (
                          <CircleAlert className="size-4 shrink-0 text-destructive" aria-label="Por corregir" />
                        ) : (
                          <CheckCircle2 className="size-4 shrink-0 text-ok-foreground" aria-label="Listo" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="num block truncate text-sm font-semibold">{entry.draft.receiptNumber.trim() || "Sin número"}</span>
                          <span className="num block truncate text-xs text-muted-foreground">
                            {entry.draft.date ? formatDisplayDate(entry.draft.date) : "Sin fecha"}
                            {entry.draft.amount.trim() && ` · ${formatAmount(entry.draft.amount)}`}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
                <li className="shrink-0">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      onAddManual();
                      setPick({ key: null, last: true });
                    }}
                    className="flex min-h-11 w-max items-center gap-2 rounded-lg border border-dashed px-2.5 py-2 text-sm text-muted-foreground outline-none hover:bg-card/70 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 lg:w-full"
                  >
                    <Plus className="size-4 shrink-0" aria-hidden />
                    Agregar a mano
                  </button>
                </li>
              </ul>
              {notes.length > 0 && (
                <ul role="status" className="m-2 mt-0 max-h-40 space-y-1 overflow-y-auto rounded-lg bg-warn p-2.5 text-xs text-warn-foreground">
                  {notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              )}
            </nav>

            {item && review ? (
              <>
                {/* The page, as large as the column allows: what the fields are checked against. */}
                <div className="relative flex min-h-0 flex-col bg-muted/60 lg:border-r">
                  <div className="flex min-h-0 flex-1 items-center justify-center p-3">
                    {item.preview ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a local object URL of the page just read
                      <img
                        src={item.preview}
                        alt={`Hoja de ${item.source}`}
                        className={cn(
                          "max-h-[45dvh] w-auto max-w-full rounded-md bg-card object-contain shadow-soft transition-opacity lg:max-h-full",
                          rotating === item.key && "opacity-50",
                        )}
                      />
                    ) : (
                      <div className="flex h-40 w-full max-w-sm flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-sm text-muted-foreground">
                        <FileText className="size-6" aria-hidden />
                        Recibo escrito a mano, sin hoja
                      </div>
                    )}
                  </div>
                  {item.preview && (
                    <div className="absolute top-3 right-3 flex gap-1.5">
                      <button
                        type="button"
                        className={IMAGE_BUTTON}
                        aria-label="Girar la hoja"
                        title="Girar la hoja"
                        disabled={rotating !== null}
                        onClick={() => void rotate(item.key)}
                      >
                        {rotating === item.key ? (
                          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                        ) : (
                          <RotateCw className="size-4" aria-hidden />
                        )}
                      </button>
                      <a
                        href={item.preview}
                        target="_blank"
                        rel="noreferrer"
                        className={IMAGE_BUTTON}
                        aria-label="Ver la hoja en grande"
                        title="Ver la hoja en grande"
                      >
                        <Maximize2 className="size-4" aria-hidden />
                      </a>
                    </div>
                  )}
                  <p className="truncate px-3 pb-2 text-xs text-muted-foreground" title={item.source}>
                    {item.source}
                  </p>
                </div>

                {/* The fields of the receipt on screen. */}
                <section aria-label={`Recibo ${index + 1} de ${items.length}`} className="flex min-h-0 flex-col">
                  <div className="flex flex-wrap items-center gap-1.5 px-4 pt-4">
                    <h3 className="num mr-1 text-sm font-semibold">
                      Recibo {index + 1}
                      <span className="font-normal text-muted-foreground"> de {items.length}</span>
                    </h3>
                    {review.blocked ? (
                      <span className={cn(BADGE, "bg-danger text-danger-foreground")}>
                        <CircleAlert className="size-3" aria-hidden />
                        {plural(toFix, "dato por corregir", "datos por corregir")}
                      </span>
                    ) : (
                      <span className={cn(BADGE, "bg-ok text-ok-foreground")}>
                        <CheckCircle2 className="size-3" aria-hidden />
                        Listo
                      </span>
                    )}
                    {review.duplicate && <DuplicateBadge where={review.duplicate} />}
                    {review.mismatch && <MismatchBadge />}
                    {farDate && (
                      <span className={cn(BADGE, "bg-warn text-warn-foreground")}>
                        <CalendarClock className="size-3" aria-hidden />
                        Revisa el año
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      className="ml-auto h-11 px-2.5 text-destructive md:h-8"
                      onClick={() => remove(item.key)}
                    >
                      <Trash2 aria-hidden />
                      Quitar
                    </Button>
                  </div>

                  {unitWarning && (
                    <div role="status" className="mx-4 mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-warn px-3 py-2 text-sm text-warn-foreground">
                      <TriangleAlert className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1">{unitWarning.message}</span>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 shrink-0 px-3 md:h-8"
                        onClick={() => onCoteroChange({ ...cotero, payUnit: unitWarning.switchTo })}
                      >
                        {unitWarning.switchLabel}
                      </Button>
                    </div>
                  )}

                  <div
                    id={FORM_ID}
                    key={item.key}
                    className="min-h-0 flex-1 px-4 pt-3 pb-4 lg:overflow-y-auto"
                    onBlur={(e) => e.target instanceof HTMLInputElement && e.target.name === "receiptNumber" && onCheckNumber(item.draft)}
                  >
                    <ReceiptFields
                      draft={{ ...item.draft, payUnit: item.draft.payUnit === "fixed" ? "fixed" : cotero.payUnit }}
                      unitWhenNotFixed={cotero.payUnit}
                      onChange={update}
                      issues={review.issues}
                      idPrefix={`review-${item.key}`}
                      fleet={fleet}
                      corrected={item.corrected}
                      hideCotero
                      compact
                      dateWarning={farDate ? "El año está lejos de hoy; compáralo con la hoja." : undefined}
                      amountWarning={review.expectedAmount !== null ? `Según la tarifa: ${formatCop(review.expectedAmount)}` : undefined}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t px-4 py-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 px-3 md:h-8"
                      disabled={index <= 0}
                      onClick={() => select(items[index - 1].key)}
                    >
                      <ChevronLeft aria-hidden />
                      Anterior
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 px-3 md:h-8"
                      disabled={index >= items.length - 1}
                      onClick={() => select(items[index + 1].key)}
                    >
                      Siguiente
                      <ChevronRight aria-hidden />
                    </Button>
                  </div>
                </section>
              </>
            ) : (
              <p className="p-6 text-sm text-muted-foreground lg:col-span-2">No hay recibos en la lista. Agrega uno a mano.</p>
            )}
          </div>

          <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 border-t bg-popover px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-5">
            {error && (
              <p role="alert" className="w-full rounded-lg bg-destructive-soft p-2 text-sm text-destructive">
                {error}
              </p>
            )}
            {items.length > 0 && (
              <div className="flex min-w-[14rem] flex-1 items-center gap-3">
                <div className="min-w-0 flex-1 sm:max-w-xs">
                  <p className="text-sm" aria-live="polite">
                    <span className="font-semibold tabular-nums">
                      {ready} de {items.length}
                    </span>{" "}
                    {items.length === 1 ? "listo" : "listos"}
                    {blocked > 0 && <span className="text-muted-foreground"> · {blocked === 1 ? "falta 1" : `faltan ${blocked}`}</span>}
                  </p>
                  <div
                    role="progressbar"
                    aria-label="Recibos listos para guardar"
                    aria-valuemin={0}
                    aria-valuemax={items.length}
                    aria-valuenow={ready}
                    className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className={cn("h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none", blocked > 0 ? "bg-brand" : "bg-ok-foreground")}
                      style={{ width: `${(ready / items.length) * 100}%` }}
                    />
                  </div>
                </div>
                {blocked > 0 && (
                  <Button type="button" variant="outline" className="h-11 shrink-0 px-3 md:h-9" onClick={goToNextBlocked}>
                    <ArrowDown aria-hidden />
                    Ir al siguiente por corregir
                  </Button>
                )}
              </div>
            )}
            <div className="ml-auto flex gap-2">
              <Button type="button" variant="outline" className="h-11 px-4 md:h-9" onClick={onCancel} disabled={saving}>
                Cancelar
              </Button>
              <Button
                type="button"
                className="h-11 px-4 md:h-9"
                onClick={save}
                disabled={saving || items.length === 0 || blocked > 0 || coteroIssues.length > 0}
              >
                {saving && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
                {saving ? "Guardando…" : items.length === 1 ? "Guardar recibo" : `Guardar ${items.length} recibos`}
              </Button>
            </div>
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The amount as written, shown as money when it reads as a number. */
function formatAmount(text: string): string {
  const digits = text.replace(/[^\d]/g, "");
  return digits ? formatCop(Number(digits)) : text;
}
