"use client";

import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveMuleNoteAction } from "../application/mule-allotment-actions";
import { DAY_NOTE_MAX } from "../domain/mule-allotment";
import { BTN, BTN_WIDE, FIELD } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

/** The day's note, shown to everyone; saving it empty deletes it. */
export function MuleNoteForm({ date, note, onDone }: { date: string; note: string; onDone: () => void }) {
  const { run, pending } = useTurnAction();
  const [text, setText] = useState(note);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    run(() => saveMuleNoteAction(date, text), onDone);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label="Nota del día" htmlFor="mule-note" hint="Déjala vacía para borrarla.">
        <Input id="mule-note" className={FIELD} value={text} maxLength={DAY_NOTE_MAX} placeholder="Ej. Restricción 10am - 11pm" onChange={(e) => setText(e.target.value)} />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className={BTN} onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" className={BTN_WIDE} disabled={pending}>
          {pending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
          Guardar
        </Button>
      </div>
    </form>
  );
}
