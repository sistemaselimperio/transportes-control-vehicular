"use client";

import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { notFulfilledTurnAction } from "../application/turn-actions";
import type { TurnView } from "../domain/turn-board";
import { NOT_FULFILLED_REASON_MAX } from "../domain/turn-status";
import { InlineError } from "./inline-error";
import { BTN, FIELD } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

/** Inline short reason to mark a request as not fulfilled. */
export function NotFulfilledForm({ turn, onDone, onClose }: { turn: TurnView; onDone: (message: string) => void; onClose: () => void }) {
  const { run, pending, error } = useTurnAction(onDone);
  const [reason, setReason] = useState("");
  const id = useId();
  return (
    <form
      aria-label="Marcar la solicitud como no cumplida"
      className="space-y-3 rounded-lg bg-muted p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => notFulfilledTurnAction(turn.id, reason), onClose);
      }}
    >
      <Field label="Motivo por el que no se cumplió" htmlFor={`${id}-reason`} required>
        <Input id={`${id}-reason`} className={FIELD} value={reason} maxLength={NOT_FULFILLED_REASON_MAX} required autoComplete="off" onChange={(e) => setReason(e.target.value)} />
      </Field>
      <InlineError error={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" className={BTN} disabled={pending || reason.trim() === ""}>
          {pending ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          Marcar no cumplido
        </Button>
        <Button type="button" variant="outline" className={BTN} disabled={pending} onClick={onClose}>
          Cerrar
        </Button>
      </div>
    </form>
  );
}
