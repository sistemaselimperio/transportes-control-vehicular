"use client";

import { ExternalLink, Expand, Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";
import { useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Zoom steps as multiples of the fit-to-width size. */
const ZOOM_STEPS = [1, 1.5, 2, 3] as const;

const TOOL = "size-11 md:size-8";

/**
 * A compact thumbnail of the remission's first page; clicking it opens the page in a modal,
 * fitted to the width with zoom steps and a scroll area that pans when zoomed.
 */
export function RemissionPreview({ src, className }: { src: string; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const zoom = ZOOM_STEPS[step];

  function open() {
    setStep(0);
    dialog.current?.showModal();
  }

  return (
    <section aria-label="Remisión" className={cn("relative min-w-0 bg-muted", className)}>
      <button
        type="button"
        onClick={open}
        title="Ver la remisión en grande"
        aria-label="Ver la remisión en grande"
        className="group relative block h-36 w-full overflow-hidden sm:absolute sm:inset-0 sm:h-full bg-muted outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL of the page, not a remote image */}
        <img src={src} alt="" className="block h-full w-full object-cover object-top" />
        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1.5 rounded-lg bg-background/90 px-2.5 py-1.5 text-xs font-medium shadow-sm ring-1 ring-border transition-colors group-hover:bg-background">
          <Expand className="size-3.5" aria-hidden />
          Ver en grande
        </span>
      </button>

      <dialog
        ref={dialog}
        aria-label="Remisión"
        className="m-auto h-[90dvh] w-[min(64rem,95vw)] max-w-none overflow-hidden rounded-2xl bg-card p-0 text-foreground ring-1 ring-border backdrop:bg-black/60"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="flex h-full flex-col">
          <div className="flex flex-wrap items-center gap-1.5 border-b p-2">
            <div role="toolbar" aria-label="Zoom de la remisión" className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className={TOOL}
                title="Alejar"
                aria-label="Alejar"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                <ZoomOut aria-hidden />
              </Button>
              <span className="min-w-12 text-center text-xs tabular-nums text-muted-foreground" aria-live="polite">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className={TOOL}
                title="Acercar"
                aria-label="Acercar"
                disabled={step === ZOOM_STEPS.length - 1}
                onClick={() => setStep((s) => Math.min(ZOOM_STEPS.length - 1, s + 1))}
              >
                <ZoomIn aria-hidden />
              </Button>
              <Button type="button" variant="outline" className="h-11 gap-1.5 px-3 md:h-8" title="Ajustar al ancho" aria-label="Ajustar al ancho" disabled={step === 0} onClick={() => setStep(0)}>
                <Maximize2 aria-hidden />
                <span className="hidden sm:inline">Ajustar</span>
              </Button>
              <a
                href={src}
                target="_blank"
                rel="noopener"
                title="Abrir la remisión completa en una pestaña nueva"
                aria-label="Abrir completa en una pestaña nueva"
                className={cn(buttonVariants({ variant: "outline" }), "h-11 gap-1.5 px-3 md:h-8")}
              >
                <ExternalLink aria-hidden />
                <span className="hidden sm:inline">Abrir completa</span>
              </a>
            </div>
            <Button type="button" variant="ghost" size="icon" className={cn(TOOL, "ml-auto")} title="Cerrar" aria-label="Cerrar" onClick={() => dialog.current?.close()}>
              <X aria-hidden />
            </Button>
          </div>
          <div
            role="region"
            aria-label="Hoja de la remisión, se desplaza con las flechas"
            tabIndex={0}
            className="min-h-0 flex-1 overflow-auto overscroll-contain bg-muted outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL of the page, not a remote image */}
            <img
              src={src}
              alt="Primera hoja de la remisión"
              style={{ width: `${zoom * 100}%` }}
              className="block h-auto max-w-none transition-[width] duration-150 motion-reduce:transition-none"
            />
          </div>
        </div>
      </dialog>
    </section>
  );
}
