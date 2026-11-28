"use client";

import { Check } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { updateCapacityAction } from "../application/vehicle-actions";
import { capacityInputText, resolveCapacityEdit } from "../domain/capacity";

/** Wiring of the "Editar capacidades" mode; absent when the table is read-only. */
export interface CapacityEditing {
  onSaved: (plate: string, tons: number | null) => void;
}

type Feedback =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string };

/**
 * Inline capacity input (tons). Saves on blur or Enter, only when the value changed; blank clears it.
 * It never refreshes the page itself, so focus stays where the person is typing.
 */
export function CapacityInput({
  plate,
  current,
  onSaved,
  className,
}: {
  plate: string;
  current: number | null;
  onSaved: (plate: string, tons: number | null) => void;
  className?: string;
}) {
  const errorId = useId();
  const [text, setText] = useState(capacityInputText(current));
  const [feedback, setFeedback] = useState<Feedback>({ kind: "idle" });
  const savedRef = useRef(current);
  const busyRef = useRef(false);

  async function commit() {
    if (busyRef.current) return;
    const edit = resolveCapacityEdit(text, savedRef.current);
    if (edit.kind === "unchanged") {
      setFeedback((prev) => (prev.kind === "error" ? { kind: "idle" } : prev));
      return;
    }
    if (edit.kind === "invalid") {
      setFeedback({ kind: "error", message: edit.error });
      return;
    }
    busyRef.current = true;
    setFeedback({ kind: "saving" });
    const fd = new FormData();
    fd.set("capacity", edit.value === null ? "" : String(edit.value));
    try {
      const result = await updateCapacityAction(plate, fd);
      if (result.ok) {
        savedRef.current = edit.value;
        setText(capacityInputText(edit.value));
        setFeedback({ kind: "saved" });
        onSaved(plate, edit.value);
      } else {
        setFeedback({ kind: "error", message: result.error });
      }
    } catch {
      setFeedback({ kind: "error", message: "No se pudo guardar. Intenta de nuevo." });
    } finally {
      busyRef.current = false;
    }
  }

  return (
    // The row (table) and the card (mobile) are links: typing here must not navigate.
    <span className="inline-flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
      <span className="inline-flex items-center gap-1.5">
        <Input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={`Capacidad de ${plate} en toneladas`}
          aria-invalid={feedback.kind === "error"}
          aria-describedby={feedback.kind === "error" ? errorId : undefined}
          placeholder="t"
          value={text}
          readOnly={feedback.kind === "saving"}
          onChange={(e) => {
            setText(e.target.value);
            setFeedback((prev) => (prev.kind === "idle" ? prev : { kind: "idle" }));
          }}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              setText(capacityInputText(savedRef.current));
              setFeedback({ kind: "idle" });
            }
          }}
          className={cn("num h-9 w-24 text-right", className)}
        />
        <span className="inline-flex size-4 items-center justify-center" aria-live="polite">
          {feedback.kind === "saved" && (
            <>
              <Check className="size-4 text-emerald-600" aria-hidden />
              <span className="sr-only">Guardado</span>
            </>
          )}
          {feedback.kind === "saving" && <span className="sr-only">Guardando</span>}
        </span>
      </span>
      {feedback.kind === "error" && (
        <span id={errorId} role="alert" className="max-w-56 text-xs whitespace-normal text-destructive">
          {feedback.message}
        </span>
      )}
    </span>
  );
}
