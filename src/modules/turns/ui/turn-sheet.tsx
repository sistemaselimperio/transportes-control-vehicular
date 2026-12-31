"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Modal surface of the enturnamientos on base-ui Dialog (focus trap, Esc, backdrop click, scroll lock).
 * Full screen on phones; from `md` it is a column pinned to the right (`drawer`) or a centered window
 * (`dialog`). Children mount only while open, so forms always start fresh.
 */
export function TurnSheet({
  open,
  onOpenChange,
  title,
  description,
  variant,
  size = "default",
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  variant: "drawer" | "dialog";
  /** `sm`: a narrow dialog for a couple of fields. */
  size?: "default" | "sm" | "lg";
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        {/* forceRender: a window opened from another one needs its own, to close by pressing outside. */}
        <Dialog.Backdrop forceRender className="fixed inset-0 z-50 bg-foreground/35 opacity-100 transition-opacity duration-200 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup
          className={cn(
            "fixed z-50 flex flex-col bg-popover text-popover-foreground shadow-soft outline-none transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none",
            "inset-0 data-ending-style:opacity-0 data-starting-style:opacity-0",
            variant === "drawer"
              ? "md:inset-y-0 md:right-0 md:left-auto md:w-[min(40rem,100vw)] md:rounded-l-2xl md:border-l md:data-ending-style:translate-x-full md:data-ending-style:opacity-100 md:data-starting-style:translate-x-full md:data-starting-style:opacity-100"
              : `md:inset-auto md:top-1/2 md:left-1/2 md:max-h-[92dvh] ${size === "sm" ? "md:w-[min(26rem,95vw)]" : size === "lg" ? "md:w-[min(54rem,95vw)]" : "md:w-[min(48rem,95vw)]"} md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border`,
          )}
        >
          <header className="flex items-start justify-between gap-3 border-b px-4 py-3 md:px-5">
            <div className="min-w-0">
              <Dialog.Title className="text-base leading-snug font-semibold tracking-tight">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-0.5 text-sm text-muted-foreground">{description}</Dialog.Description>}
            </div>
            <Dialog.Close
              aria-label="Cerrar"
              className="-mt-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <X className="size-5" aria-hidden />
            </Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 md:px-5">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
