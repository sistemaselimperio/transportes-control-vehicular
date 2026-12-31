"use client";

import { ChevronDown, FileUp, Loader2, Pencil, Trash2, Undo2 } from "lucide-react";
import { useId, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "@/modules/documents/domain/vehicle-file-rules";
import { optimizeFile } from "@/modules/documents/ui/optimize-file";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { renderForReading } from "@/modules/cotero-payments/ui/page-renditions";
import { checkRemissionAction, discardTurnUploadsAction, prepareTurnUploadAction, updateTurnAction } from "../application/turn-actions";
import { NOTES_MAX } from "../application/turn-schemas";
import type { CompanyPointRow } from "../domain/company-point";
import type { TurnView } from "../domain/turn-board";
import { addDays, bookingDateProblem, MAX_ADVANCE_DAYS } from "../domain/turn-calendar";
import { MAX_STOPS } from "../domain/turn-stops";
import { formatBogotaTime } from "../domain/turn-window";
import { RestrictionNotice } from "./cargo-restriction";
import { REMISSION_ACCEPT } from "./remission-upload";
import { readRemission, uploadToStorage } from "./remission-io";
import { SortableStops } from "./sortable-stops";
import {
  draftFromReading,
  draftFromStop,
  duplicateRemission,
  newStopDraft,
  reorderDrafts,
  stopCaption,
  stopDraftProblem,
  toStopPayload,
  type CatalogClient,
  type StopDraft,
} from "./stop-draft";
import { StopFields } from "./stop-fields";
import { BTN, FIELD } from "./turn-styles";
import { remissionTakenMessage } from "./turn-view-model";
import { useTurnAction } from "./use-turn-action";

/**
 * Inline form to change a request: the date (admin only, up to 30 days ahead, never a Sunday), the note and its stops. Stops are reordered by dragging the ⋮⋮ handle, edited,
 * added (always with their remission file), or cancelled; nothing is saved until "Guardar". The catalog is required when the user who made
 * the request must pick a client and finca for every stop, a company point when she must pick one. The remission file of a stop stays as it is.
 */
export function EditTurnForm({
  turn,
  addresses,
  clients,
  points,
  onClose,
}: {
  turn: TurnView;
  addresses: readonly string[];
  clients: readonly CatalogClient[];
  points: readonly CompanyPointRow[];
  onClose: () => void;
}) {
  const { run, pending } = useTurnAction();
  const id = useId();
  const keySeq = useRef(0);
  const [notes, setNotes] = useState(turn.notes ?? "");
  const [date, setDate] = useState<string>(turn.date);
  const today = todayInBogota();
  const dateProblem = turn.canChangeDate && date !== turn.date ? (date === "" ? "Elige una fecha." : bookingDateProblem(date, today)) : null;
  const [drafts, setDrafts] = useState<readonly StopDraft[]>(() =>
    [...turn.stops]
      .filter((s) => s.status === "activa")
      .sort((a, b) => a.position - b.position)
      .map((s) => draftFromStop(`saved-${s.id}`, s, points)),
  );
  /** The stop whose fields are open. */
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const requireLocation = turn.creatorRequiresClientLocation;
  const requirePoint = turn.creatorRequiresCompanyPoint;
  const live = drafts.filter((d) => !d.cancelled);

  function change(key: string, patch: Partial<StopDraft>) {
    setDrafts((list) => list.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  }

  /**
   * A new stop always starts from its remission file, read by the AI like in the new-request flow: a repeated or
   * already used remission stops before anything is uploaded, and the fields are filled from the reading (by hand
   * only when it could not be read).
   */
  async function addWithFile(file: File) {
    if (!(ALLOWED_MIME as readonly string[]).includes(file.type)) {
      toast.error("Solo se permiten archivos PDF, JPG, PNG o WebP.");
      return;
    }
    setUploading(true);
    try {
      let page: Blob | null = null;
      try {
        page = (await renderForReading(file))[0]?.blob ?? null;
      } catch {
        page = null;
      }
      const result = page ? await readRemission(page) : { ok: false as const, error: "No se pudo abrir el archivo para leerlo." };
      const readNumber = result.ok ? result.draft.remissionNumber.trim() : "";
      if (readNumber !== "") {
        const repeated = duplicateRemission([...drafts, { ...newStopDraft("candidate"), remissionNumber: readNumber }]);
        if (repeated) {
          toast.error(`La remisión ${repeated} ya está en otra parada de esta solicitud.`);
          return;
        }
        const check = await checkRemissionAction(readNumber);
        if (check.ok && check.taken) {
          toast.error(remissionTakenMessage(check.number ?? readNumber));
          return;
        }
      }

      const stored = await optimizeFile(file);
      if (stored.size > MAX_FILE_BYTES) {
        toast.error("El archivo supera el límite de 4 MB incluso comprimido.");
        return;
      }
      const target = await prepareTurnUploadAction({ mimeType: stored.type, size: stored.size });
      if (!target.ok) {
        toast.error(target.error);
        return;
      }
      if (!(await uploadToStorage(target.uploadUrl, stored))) {
        toast.error("No se pudo subir el archivo. Intenta de nuevo.");
        return;
      }
      const key = `new-${++keySeq.current}`;
      const draft = result.ok
        ? draftFromReading(key, target.path, result.draft, clients, requireLocation, { requirePoint, points })
        : { ...newStopDraft(key), filePath: target.path };
      if (!result.ok) toast.error(`${result.error} Completa los datos a mano mirando la remisión.`);
      setDrafts((list) => [...list, draft]);
      setOpenKey(draft.key);
    } catch (e) {
      console.error("remission upload failed", e);
      toast.error("No se pudo procesar el archivo. Revisa que no esté dañado e intenta de nuevo.");
    } finally {
      setUploading(false);
    }
  }

  function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void addWithFile(file);
  }

  /** A saved stop is cancelled (and can be taken back until saving); a new one is simply dropped. */
  function removeOrCancel(draft: StopDraft) {
    if (draft.id === null) {
      // The file of a dropped new stop was already stored: free it.
      if (typeof draft.filePath === "string") void discardTurnUploadsAction([draft.filePath]);
      setDrafts((list) => list.filter((d) => d.key !== draft.key));
    }
    else change(draft.key, { cancelled: !draft.cancelled });
    if (openKey === draft.key) setOpenKey(null);
  }

  function submit() {
    if (dateProblem) {
      toast.error(dateProblem);
      return;
    }
    for (const [index, draft] of live.entries()) {
      const problem = stopDraftProblem(draft, requireLocation, requirePoint, clients);
      if (problem) {
        setOpenKey(draft.key);
        toast.error(`Parada ${index + 1}: ${problem}`);
        return;
      }
    }
    const repeated = duplicateRemission(drafts);
    if (repeated) {
      toast.error(`La remisión ${repeated} ya está en otra parada de esta solicitud.`);
      return;
    }
    // The saved stops are sent in their new order; the form never sends a stop that was cancelled earlier.
    run(
      () =>
        updateTurnAction(turn.id, {
          // Only the admin sends a date; the hour is kept and read on the new day.
          ...(turn.canChangeDate && date !== turn.date ? { date } : {}),
          neededTime: turn.neededAt ? formatBogotaTime(turn.neededAt) : "",
          notes,
          stops: drafts.map(toStopPayload),
        }),
      onClose,
    );
  }

  return (
    <form
      aria-label="Editar la solicitud"
      className="space-y-3 rounded-lg bg-muted p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {turn.canChangeDate && (
        <div className="sm:max-w-xs">
          <Field label="Fecha de la solicitud" htmlFor={`${id}-date`} hint="Hasta 30 días, sin domingos">
            <Input
              id={`${id}-date`}
              type="date"
              className={FIELD}
              value={date}
              min={today}
              max={addDays(today, MAX_ADVANCE_DAYS)}
              aria-invalid={dateProblem !== null}
              aria-describedby={dateProblem ? `${id}-date-problem` : undefined}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          {dateProblem && (
            <p id={`${id}-date-problem`} role="alert" className="mt-1.5 text-sm text-destructive">
              {dateProblem}
            </p>
          )}
        </div>
      )}
      <RestrictionNotice dates={[date]} />

      <section aria-label="Paradas de la solicitud" className="space-y-2">
        <h3 className="text-sm font-semibold">
          Paradas <span className="font-normal text-muted-foreground">· arrastra ⋮⋮ para cambiar el orden</span>
        </h3>
        <SortableStops
          items={drafts.filter((d) => !d.cancelled)}
          label={(d) => stopCaption(d, clients, points).title}
          onReorder={(active, over) => setDrafts((list) => reorderDrafts(list, active, over))}
          renderItem={(draft, index) => {
            const { title, detail } = stopCaption(draft, clients, points);
            const open = openKey === draft.key;
            return (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {index + 1}. {title}
                    </p>
                    {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
                  </div>
                  <Button type="button" variant="ghost" className={BTN} aria-expanded={open} aria-label={`${open ? "Cerrar" : "Editar"} la parada ${index + 1}`} onClick={() => setOpenKey(open ? null : draft.key)}>
                    {open ? <ChevronDown aria-hidden /> : <Pencil aria-hidden />}
                  </Button>
                  <Button type="button" variant="ghost" className={cn(BTN, "text-destructive hover:bg-destructive-soft hover:text-destructive")} aria-label={draft.id === null ? `Quitar la parada ${index + 1}` : `Cancelar la parada ${index + 1}`} onClick={() => removeOrCancel(draft)}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                {open && (
                  <StopFields
                    idPrefix={`${id}-${draft.key}`}
                    draft={draft}
                    requireLocation={requireLocation}
                    requirePoint={requirePoint}
                    clients={clients}
                    points={points}
                    addresses={addresses}
                    remissionCheck="idle"
                    remissionTaken={false}
                    onChange={(patch) => change(draft.key, patch)}
                    onChangeRemission={(value) => change(draft.key, { remissionNumber: value })}
                    onBlurRemission={() => undefined}
                  />
                )}
              </div>
            );
          }}
        />

        {drafts.some((d) => d.cancelled) && (
          <ul aria-label="Paradas que se cancelarán" className="space-y-1">
            {drafts
              .filter((d) => d.cancelled)
              .map((d) => (
                <li key={d.key} className="flex items-center gap-2 rounded-lg border border-dashed bg-card px-3 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 truncate text-muted-foreground line-through">{stopCaption(d, clients, points).title}</span>
                  <span className="text-xs text-destructive">Se cancela al guardar</span>
                  <Button type="button" variant="ghost" className={BTN} onClick={() => removeOrCancel(d)}>
                    <Undo2 aria-hidden />
                    Deshacer
                  </Button>
                </li>
              ))}
          </ul>
        )}

        {live.length === 0 && <p className="text-xs text-destructive">Sin paradas activas, la solicitud se cancela al guardar.</p>}

        <input ref={picker} type="file" accept={REMISSION_ACCEPT} className="hidden" tabIndex={-1} aria-hidden onChange={onPickFile} />
        <Button type="button" variant="outline" className={BTN} disabled={pending || uploading || live.length >= MAX_STOPS} onClick={() => picker.current?.click()}>
          {uploading ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : <FileUp aria-hidden />}
          {uploading ? "Leyendo la remisión…" : "Agregar parada con remisión"}
        </Button>
      </section>

      <Field label="Observación" htmlFor={`${id}-notes`} hint="Opcional">
        <Textarea id={`${id}-notes`} className="field-sizing-content resize-none" rows={2} value={notes} maxLength={NOTES_MAX} onChange={(e) => setNotes(e.target.value)} />
      </Field>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" className={BTN} disabled={pending}>
          {pending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          Guardar
        </Button>
        <Button type="button" variant="outline" className={BTN} disabled={pending} onClick={onClose}>
          Cerrar
        </Button>
      </div>
    </form>
  );
}
