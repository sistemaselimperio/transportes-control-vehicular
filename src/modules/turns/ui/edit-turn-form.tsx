"use client";

import { Loader2 } from "lucide-react";
import { useId } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { updateTurnAction } from "../application/turn-actions";
import { PLACE_MAX } from "../application/turn-schemas";
import { tonsToKg } from "../domain/remission";
import type { TurnView } from "../domain/turn-board";
import { formatBogotaTime } from "../domain/turn-window";
import { AddressInput } from "./address-input";
import { InlineError } from "./inline-error";
import { BTN, FIELD } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

/** Inline form to change remission, address, weight and hour of a request. */
export function EditTurnForm({
  turn,
  addresses,
  onDone,
  onClose,
}: {
  turn: TurnView;
  addresses: readonly string[];
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const { run, pending, error } = useTurnAction(onDone);
  const id = useId();
  return (
    <form
      aria-label="Editar la solicitud"
      className="space-y-3 rounded-lg bg-muted p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => updateTurnAction(turn.id, fd), onClose);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Remisión" htmlFor={`${id}-remission`}>
          <Input id={`${id}-remission`} name="remissionNumber" className={FIELD} defaultValue={turn.remissionNumber ?? ""} maxLength={40} autoComplete="off" />
        </Field>
        <Field label="Hora" htmlFor={`${id}-time`} hint="Opcional">
          <Input id={`${id}-time`} name="neededTime" type="time" className={FIELD} defaultValue={turn.neededAt ? formatBogotaTime(turn.neededAt) : ""} />
        </Field>
        <Field label="Lugar" htmlFor={`${id}-place`} required>
          {turn.destination.includes("\n") ? (
            <Textarea id={`${id}-place`} name="destination" className="field-sizing-content resize-none" rows={2} defaultValue={turn.destination} maxLength={PLACE_MAX} required />
          ) : (
            <AddressInput id={`${id}-place`} name="destination" className={FIELD} addresses={addresses} defaultValue={turn.destination} maxLength={PLACE_MAX} required />
          )}
        </Field>
        <Field label="Peso (kg)" htmlFor={`${id}-weight`} required>
          <Input
            id={`${id}-weight`}
            name="weightKg"
            className={FIELD}
            inputMode="decimal"
            defaultValue={turn.weightTons === null ? "" : String(tonsToKg(turn.weightTons))}
            required
            autoComplete="off"
          />
        </Field>
      </div>
      <InlineError error={error} />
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
