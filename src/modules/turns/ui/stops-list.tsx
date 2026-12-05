"use client";

import { ExternalLink, FileText, MapPin, Route, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { cancelStopAction } from "../application/turn-actions";
import { routeUrl, stopMapsUrl } from "../domain/stop-routes";
import type { TurnView } from "../domain/turn-board";
import { activeStops, stopTitle } from "../domain/turn-stops";
import { BTN } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

const LINK =
  "inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/70 md:min-h-0";

/**
 * The stops of a request in order: position, company point (with its address), client · finca or address, weight, remission, state, "Abrir en Maps"
 * and the remission file of each. "Ver ruta" opens the whole route in Maps. Whoever may edit the request can
 * cancel a stop on its own (the last one cancels the request).
 */
export function StopsList({ turn, onFile }: { turn: TurnView; /** Opens the remission of a stop. */ onFile?: (stopId: number) => void }) {
  const { run, pending } = useTurnAction();
  const [confirming, setConfirming] = useState<number | null>(null);
  const stops = [...turn.stops].sort((a, b) => a.position - b.position);
  const route = routeUrl(turn.stops);
  const active = activeStops(turn.stops).length;

  if (stops.length === 0) return null;
  return (
    <section aria-label="Paradas" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{active === 1 ? "1 parada" : `${active} paradas`}</h3>
        {route && active > 1 && (
          <a href={route} target="_blank" rel="noopener noreferrer" className={LINK}>
            <Route className="size-4" aria-hidden />
            Ver ruta
          </a>
        )}
      </div>
      <ol className="space-y-2">
        {stops.map((stop, index) => {
          const cancelled = stop.status === "cancelada";
          const maps = stopMapsUrl(stop);
          const title = stopTitle(stop) || "Sin lugar";
          return (
            <li key={stop.id} className={cn("rounded-lg border bg-card px-3 py-2", cancelled && "border-dashed bg-muted/40")}>
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <p className={cn("min-w-0 flex-1 text-sm font-medium break-words whitespace-pre-line", cancelled && "text-muted-foreground line-through")}>
                  {index + 1}. {title}
                </p>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", cancelled ? "bg-destructive-soft text-destructive" : "bg-muted text-muted-foreground")}>{cancelled ? "Cancelada" : "Activa"}</span>
              </div>
              {stop.point?.address && <p className="mt-0.5 text-xs break-words whitespace-pre-line text-muted-foreground">{stop.point.address}</p>}
              <p className="mt-0.5 text-xs text-muted-foreground">
                <span className="num">{stop.weightTons === null ? "Sin peso" : formatCapacityTons(stop.weightTons)}</span>
                {" · "}
                {stop.remissionNumber ?? "Sin remisión"}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                {maps && (
                  <a href={maps} target="_blank" rel="noopener noreferrer" className={LINK} aria-label={`Abrir en Maps la parada ${index + 1}: ${title}`}>
                    <MapPin className="size-4" aria-hidden />
                    Abrir en Maps
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                )}
                {turn.canViewFile && stop.hasFile && onFile && (
                  <button type="button" className={LINK} onClick={() => onFile(stop.id)} aria-label={`Ver la remisión de la parada ${index + 1}`}>
                    <FileText className="size-4" aria-hidden />
                    Ver remisión
                  </button>
                )}
                {turn.canEdit && !cancelled && (
                  confirming === stop.id ? (
                    <span className="inline-flex flex-wrap items-center gap-2 sm:ml-auto">
                      <span className="text-xs">{active === 1 ? "Es la última: se cancela la solicitud." : "¿Cancelar esta parada?"}</span>
                      <Button type="button" variant="destructive" className={BTN} disabled={pending} onClick={() => run(() => cancelStopAction(turn.id, stop.id), () => setConfirming(null))}>
                        Sí, cancelar
                      </Button>
                      <Button type="button" variant="outline" className={BTN} disabled={pending} onClick={() => setConfirming(null)}>
                        No
                      </Button>
                    </span>
                  ) : (
                    <Button type="button" variant="ghost" className={cn(BTN, "text-destructive hover:bg-destructive-soft hover:text-destructive sm:ml-auto")} disabled={pending} onClick={() => setConfirming(stop.id)} aria-label={`Cancelar la parada ${index + 1}`}>
                      <X aria-hidden />
                      Cancelar parada
                    </Button>
                  )
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
