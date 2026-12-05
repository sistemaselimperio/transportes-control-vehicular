"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NOTES_MAX } from "../application/turn-schemas";
import type { CompanyPointRow } from "../domain/company-point";
import { RemissionReview } from "./remission-review";
import { RemissionUpload } from "./remission-upload";
import { SortableStops } from "./sortable-stops";
import { stopCaption, type CatalogClient } from "./stop-draft";
import { BTN, BTN_WIDE } from "./turn-styles";
import { useEnturnRequest } from "./use-enturn-request";

/**
 * Creates a request: one vehicle with one or more ordered stops. Each stop comes in by uploading its remission
 * (PDF or photo, read by the AI into a review the user edits) or by typing it by hand; "Agregar parada" keeps it
 * and goes on with the next. Nothing is created until the user confirms the whole request. A user that requires
 * the catalog picks client and finca for every stop; one that requires company points picks a point. The vehicle is assigned later by Leidy and the server
 * checks the window and the remissions again.
 */
export function EnturnForm({
  turnDayId,
  addresses,
  requireLocation,
  requirePoint,
  clients,
  points,
  onCreated,
}: {
  turnDayId: number;
  addresses: readonly string[];
  /** Every stop must link to a client and finca of the catalog. */
  requireLocation: boolean;
  /** Every stop must pick a company point. */
  requirePoint: boolean;
  clients: readonly CatalogClient[];
  points: readonly CompanyPointRow[];
  /** Runs once the request was created, to close the dialog around the form. */
  onCreated?: () => void;
}) {
  const state = useEnturnRequest({ turnDayId, clients, requireLocation, requirePoint, points, onCreated });
  const hasStops = state.stops.length > 0;

  return (
    <div className="space-y-3">
      {hasStops && (
        <section aria-label="Paradas de la solicitud" className="space-y-2">
          <h3 className="text-sm font-semibold">
            Paradas <span className="font-normal text-muted-foreground">· arrastra ⋮⋮ para cambiar el orden</span>
          </h3>
          <SortableStops
            items={state.stops}
            label={(stop) => stopCaption(stop, clients, points).title}
            onReorder={state.moveStop}
            renderItem={(stop, index) => {
              const { title, detail } = stopCaption(stop, clients, points);
              return (
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {index + 1}. {title}
                    </p>
                    {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
                  </div>
                  <Button type="button" variant="ghost" className={BTN} disabled={state.busy || state.current !== null} onClick={() => state.editStop(stop.key)} aria-label={`Editar la parada ${index + 1}`}>
                    <Pencil aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" className={`${BTN} text-destructive hover:bg-destructive-soft hover:text-destructive`} disabled={state.busy} onClick={() => state.removeStop(stop.key)} aria-label={`Quitar la parada ${index + 1}`}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              );
            }}
          />
        </section>
      )}

      {state.current ? (
        <RemissionReview
          draft={state.current}
          preview={state.preview}
          taken={state.taken}
          checkedNumber={state.checkedNumber}
          checking={state.checking}
          reading={state.reading}
          busy={state.busy}
          pending={state.pending}
          position={state.stops.length + 1}
          requireLocation={requireLocation}
          requirePoint={requirePoint}
          clients={clients}
          points={points}
          addresses={addresses}
          onChange={state.updateCurrent}
          onChangeRemissionNumber={state.changeRemissionNumber}
          onCheckNumber={(value) => void state.checkNumber(value)}
          onPickFile={(file) => void state.readFile(file)}
          onAddStop={state.addStop}
          onSubmit={(e) => {
            e.preventDefault();
            state.submit();
          }}
          onCancel={state.dropCurrent}
        />
      ) : (
        <RemissionUpload
          busy={state.busy}
          reading={state.reading}
          next={hasStops}
          onPickFile={(file) => void state.readFile(file)}
          onManual={state.startManual}
        />
      )}

      {(hasStops || state.current) && (
        <Field label="Observación" htmlFor="turn-notes" hint="Opcional · vale para toda la solicitud">
          <Textarea
            id="turn-notes"
            className="field-sizing-content min-h-11 resize-none md:min-h-9"
            rows={2}
            value={state.notes}
            maxLength={NOTES_MAX}
            placeholder="Algo que deban saber (opcional)"
            onChange={(e) => state.setNotes(e.target.value)}
          />
        </Field>
      )}

      {hasStops && !state.current && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <Button type="button" className={BTN_WIDE} disabled={state.busy} onClick={state.submit}>
            {state.pending ? "Enviando…" : `Solicitar${state.stops.length > 1 ? ` (${state.stops.length} paradas)` : ""}`}
          </Button>
          <Button type="button" variant="ghost" className={BTN_WIDE} disabled={state.busy} onClick={state.reset}>
            Empezar de nuevo
          </Button>
        </div>
      )}
    </div>
  );
}
