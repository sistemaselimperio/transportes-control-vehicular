"use client";

import { Loader2, Search, X } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TURN_SEARCH_MAX } from "../domain/turn-search";

const LABEL = "Buscar remisión, cliente o lugar";

/** The remission search of the turns admin: it looks through every date. */
export function TurnSearchBox({ value, pending, onChange, onClear }: { value: string; pending: boolean; onChange: (value: string) => void; onClear: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="relative w-full sm:max-w-md" role="search">
      <label htmlFor="turn-search" className="sr-only">
        {LABEL}
      </label>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={input}
        id="turn-search"
        inputMode="search"
        enterKeyHint="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={TURN_SEARCH_MAX}
        autoComplete="off"
        placeholder={LABEL}
        className="h-11 pr-20 pl-9 md:h-10"
      />
      <div className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-1">
        {pending && <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" />}
        {value !== "" && (
          <Button
            type="button"
            variant="ghost"
            className="size-9 md:size-8"
            aria-label="Borrar búsqueda"
            onClick={() => {
              onClear();
              input.current?.focus();
            }}
          >
            <X aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}
