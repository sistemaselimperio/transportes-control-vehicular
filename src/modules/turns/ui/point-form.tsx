"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createPointAction, deletePointAction, updatePointAction } from "../application/company-point-actions";
import { MAPS_URL_MAX } from "../application/turn-schemas";
import { POINT_ADDRESS_MAX, POINT_CODE_MAX, POINT_NAME_MAX, type CompanyPointRow } from "../domain/company-point";
import { BTN, FIELD } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

const MAPS_HINT = "Pega el enlace desde la app de Maps (compartir). Con él, “Abrir en Maps” y “Ver ruta” llevan al sitio exacto.";

/** What the action takes to find a point: its row, or the uuid of a public punto that may have none yet. */
const targetOf = (point: CompanyPointRow) => (point.id !== null ? { id: point.id } : { puntoId: point.puntoId });

/**
 * Creates an own point (code, name, address, Maps link) or, with `point`, changes the address and link of one
 * (and the name of an own point). A public point cannot be deleted: its data can only be cleared. An own point
 * is deleted only while no request uses it; the server says how many do.
 */
export function PointForm({ point, onDone }: { point?: CompanyPointRow; onDone: () => void }) {
  const { run, pending } = useTurnAction();
  const [confirming, setConfirming] = useState(false);
  const editing = point !== undefined;
  const hasData = point !== undefined && (point.address !== null || point.mapsUrl !== null);

  function clearData() {
    if (!point) return;
    run(() => updatePointAction(targetOf(point), { address: "", mapsUrl: "" }), onDone);
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const values = Object.fromEntries(fd.entries());
        run(() => (point ? updatePointAction(targetOf(point), values) : createPointAction(values)), onDone);
      }}
    >
      {point ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">{point.label}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
          <Field label="Código" htmlFor="point-code" required>
            <Input id="point-code" name="code" className={FIELD} maxLength={POINT_CODE_MAX} autoComplete="off" placeholder="BOD" required />
          </Field>
          <Field label="Nombre" htmlFor="point-name" required>
            <Input id="point-name" name="name" className={FIELD} maxLength={POINT_NAME_MAX} autoComplete="off" placeholder="Bodega norte" required />
          </Field>
        </div>
      )}
      {point?.own && (
        <Field label="Nombre" htmlFor="point-name" required>
          <Input id="point-name" name="name" className={FIELD} maxLength={POINT_NAME_MAX} autoComplete="off" defaultValue={point.name ?? ""} required />
        </Field>
      )}
      <Field label="Dirección" htmlFor="point-address" hint="Opcional">
        <Textarea id="point-address" name="address" className="field-sizing-content min-h-11 resize-none md:min-h-9" rows={2} maxLength={POINT_ADDRESS_MAX} defaultValue={point?.address ?? ""} placeholder="Dirección o referencia" />
      </Field>
      <Field label="Enlace de Google Maps" htmlFor="point-maps" hint="Opcional">
        <Input id="point-maps" name="mapsUrl" type="url" inputMode="url" className={FIELD} maxLength={MAPS_URL_MAX} autoComplete="off" defaultValue={point?.mapsUrl ?? ""} placeholder="https://maps.app.goo.gl/…" aria-describedby="point-maps-hint" />
        <p id="point-maps-hint" className="text-xs text-muted-foreground">
          {MAPS_HINT}
        </p>
      </Field>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="h-11 px-4 md:h-9" disabled={pending}>
          {pending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {editing ? "Guardar" : "Crear punto"}
        </Button>
        <Button type="button" variant="outline" className="h-11 px-4 md:h-9" disabled={pending} onClick={onDone}>
          Cancelar
        </Button>
        {point && !point.own && hasData && (
          <Button type="button" variant="ghost" className={`${BTN} sm:ml-auto`} disabled={pending} onClick={clearData}>
            Quitar dirección y enlace
          </Button>
        )}
        {point?.own && point.id !== null && !confirming && (
          <Button type="button" variant="ghost" className={`${BTN} text-destructive hover:bg-destructive-soft hover:text-destructive sm:ml-auto`} disabled={pending} onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden />
            Borrar
          </Button>
        )}
      </div>

      {point?.own && point.id !== null && confirming && (
        <div role="alertdialog" aria-label={`Confirmar el borrado del punto ${point.label}`} className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-destructive-soft p-3 text-sm">
          <p className="mr-auto text-destructive">¿Borrar el punto definitivamente?</p>
          <Button type="button" variant="destructive" className={BTN} disabled={pending} onClick={() => run(() => deletePointAction(point.id), onDone)}>
            <Trash2 aria-hidden />
            Confirmar
          </Button>
          <Button type="button" variant="outline" className={BTN} disabled={pending} onClick={() => setConfirming(false)}>
            No
          </Button>
        </div>
      )}
    </form>
  );
}
