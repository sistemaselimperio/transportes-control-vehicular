"use client";

import { useState, type FormEvent } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveMuleCommentAction } from "../application/mule-allotment-actions";
import type { MuleSeen } from "../application/mule-allotment-schemas";
import { MULE_COMMENT_MAX } from "../domain/mule-allotment";
import { BTN, FIELD } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

/** The comment of one mula on one day, shown under its plate; saving it empty deletes it. */
export function MuleCommentForm({ seen, comment, onDone }: { seen: MuleSeen; comment: string; onDone: () => void }) {
  const { run, pending } = useTurnAction();
  const [text, setText] = useState(comment);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    run(() => saveMuleCommentAction(seen, text), onDone);
  }

  return (
    <form onSubmit={onSubmit}>
      <Field label="Comentario de este día" htmlFor="mule-comment" hint={comment ? "Déjalo vacío para borrarlo." : undefined}>
        <div className="flex gap-2">
          <Input id="mule-comment" className={FIELD} value={text} maxLength={MULE_COMMENT_MAX} placeholder="Ej. Sale 5am para Montería" onChange={(e) => setText(e.target.value)} />
          <Button type="submit" variant="outline" className={BTN} disabled={pending || text.trim() === comment}>
            Guardar
          </Button>
        </div>
      </Field>
    </form>
  );
}
