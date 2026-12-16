"use client";

import { X } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A searchable single choice: type to narrow the options, arrows and Enter to pick. Controlled by `value`, so the
 * screen can clear it (e.g. when the other picker made it invalid). `search` returns the options for a term.
 */
export function DocumentPicker<T extends { id: string }>({
  id,
  label,
  placeholder,
  emptyText,
  value,
  onChange,
  search,
  labelOf,
  hintOf,
  className,
}: {
  id: string;
  label: string;
  placeholder: string;
  emptyText: string;
  value: T | undefined;
  onChange: (item: T | null) => void;
  search: (term: string) => T[];
  labelOf: (item: T) => string;
  hintOf?: (item: T) => string | null;
  className?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const options = open ? search(query) : [];

  function choose(item: T) {
    onChange(item);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (options.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    } else if (e.key === "Enter" && open && options[active]) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div
      className={cn("relative", className)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
          setQuery("");
        }
      }}
    >
      <Input
        id={id}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${listId}-${options[active].id}` : undefined}
        className="h-11 pr-9 md:h-10"
        value={open ? query : value ? labelOf(value) : ""}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => {
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {value && !open && (
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label={`Quitar ${label.toLowerCase()}`}
          className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/70"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
      <ul id={listId} role="listbox" aria-label={label} hidden={!open} className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border bg-popover p-1 shadow-soft">
        {options.length === 0 ? (
          <li className="px-3 py-2 text-sm text-muted-foreground">{emptyText}</li>
        ) : (
          options.map((item, index) => (
            <li
              key={item.id}
              id={`${listId}-${item.id}`}
              role="option"
              aria-selected={item.id === value?.id}
              // mousedown, not click: the input would lose focus and close the list first.
              onMouseDown={(e) => {
                e.preventDefault();
                choose(item);
              }}
              onMouseEnter={() => setActive(index)}
              className={cn("cursor-pointer rounded-md px-3 py-2 text-sm", index === active && "bg-muted", item.id === value?.id && "font-medium")}
            >
              {labelOf(item)}
              {hintOf?.(item) && <span className="num ml-2 text-xs text-muted-foreground">{hintOf(item)}</span>}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
