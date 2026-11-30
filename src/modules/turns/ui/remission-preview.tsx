"use client";

import { ChevronDown, ChevronUp, ExternalLink, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { useId, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Zoom steps as multiples of the fit-to-width size. */
const ZOOM_STEPS = [1, 1.5, 2, 3] as const;

const TOOL = "size-11 md:size-8";

/**
 * The first page of the remission, to check the data against it. It opens fitted to the WIDTH of its box
 * (readable text) inside a scroll area that pans when zoomed; on phones it starts collapsed to a short strip.
 */
export function RemissionPreview({ src }: { src: string }) {
  const [step, setStep] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const areaId = useId();
  const zoom = ZOOM_STEPS[step];

  return (
    <section aria-label="Remisión" className="min-w-0 overflow-hidden rounded-2xl bg-card ring-1 ring-border">
      <div className="flex flex-wrap items-center gap-1.5 border-b p-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-1.5 px-3 lg:hidden md:h-9"
          aria-expanded={expanded}
          aria-controls={areaId}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
          {expanded ? "Ocultar remisión" : "Ver remisión"}
        </Button>
        <div role="toolbar" aria-label="Zoom de la remisión" className="ml-auto flex items-center gap-1">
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
      </div>
      <div
        id={areaId}
        role="region"
        aria-label="Hoja de la remisión, se desplaza con las flechas"
        tabIndex={0}
        className={cn(
          "overflow-auto overscroll-contain bg-muted outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50",
          expanded ? "h-[70dvh]" : "h-[220px]",
          "lg:h-[calc(100dvh-9rem)]",
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL of the page, not a remote image */}
        <img
          src={src}
          alt="Primera hoja de la remisión"
          style={{ width: `${zoom * 100}%` }}
          className="block h-auto max-w-none transition-[width] duration-150 motion-reduce:transition-none"
        />
      </div>
    </section>
  );
}
