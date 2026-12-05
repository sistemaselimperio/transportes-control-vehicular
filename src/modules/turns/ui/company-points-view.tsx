"use client";

import { ArrowLeft, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { normalizeAddress } from "../domain/remission";
import { mapsStatus, type CompanyPointRow } from "../domain/company-point";
import { PointForm } from "./point-form";
import { BTN, FIELD } from "./turn-styles";
import { TurnSheet } from "./turn-sheet";
import { TurnToaster } from "./turn-toaster";

const TH = "px-3 py-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground";
const TD = "px-3 py-2.5 align-middle";

const MAPS_LABELS = { coordinates: "Con coordenadas", link: "Con enlace", none: "Sin enlace" } as const;

/** Text plus a dot, never color alone. */
function MapsStatus({ point }: { point: CompanyPointRow }) {
  const status = mapsStatus(point);
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm", status === "none" && "text-muted-foreground")}>
      <span aria-hidden className={cn("size-2 rounded-full", status === "none" ? "bg-muted-foreground/40" : "bg-ok-foreground")} />
      {MAPS_LABELS[status]}
    </span>
  );
}

const matches = (point: CompanyPointRow, query: string) =>
  normalizeAddress([point.label, point.code, point.address].filter(Boolean).join(" ")).includes(query);

/**
 * The company points ("puntos de la empresa"): the destinations of the transfers. The ones of the other app
 * are listed as they are and only get an address and a Maps link here; the own ones can also be created
 * and, while no request uses them, deleted.
 */
export function CompanyPointsView({ points }: { points: readonly CompanyPointRow[] }) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<CompanyPointRow | null>(null);
  const [creating, setCreating] = useState(false);
  const search = normalizeAddress(query);
  const shown = useMemo(() => (search === "" ? points : points.filter((p) => matches(p, search))), [points, search]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Puntos"
        description="Destinos de los traslados. Agrega la dirección y el enlace de Google Maps de cada punto para que “Abrir en Maps” y “Ver ruta” lleguen al sitio exacto."
        actions={
          <>
            <Link href="/enturnamientos" className="inline-flex h-11 items-center gap-1.5 rounded-lg border bg-card px-4 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9">
              <ArrowLeft className="size-4" aria-hidden />
              Enturnamientos
            </Link>
            <Button className="h-11 px-4 md:h-9" onClick={() => setCreating(true)}>
              <Plus aria-hidden />
              Nuevo punto
            </Button>
          </>
        }
      />

      <div className="max-w-md">
        <label htmlFor="points-search" className="sr-only">
          Buscar un punto
        </label>
        <Input id="points-search" type="search" className={FIELD} value={query} placeholder="Buscar por código, nombre o dirección" autoComplete="off" onChange={(e) => setQuery(e.target.value)} />
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-8 text-center">
          <p className="font-medium">{points.length === 0 ? "Todavía no hay puntos" : "Ningún punto con esa búsqueda"}</p>
          <p className="text-sm text-muted-foreground">{points.length === 0 ? "Crea el primero con “Nuevo punto”." : "Revisa el texto o crea el punto que falta."}</p>
        </div>
      ) : (
        <>
          <ul aria-label="Puntos" className="divide-y rounded-xl border bg-card md:hidden">
            {shown.map((point) => (
              <li key={point.key} className="flex items-center gap-2 pr-2">
                <button type="button" onClick={() => setEditing(point)} aria-label={`Editar ${point.label}`} className="block min-h-14 min-w-0 flex-1 space-y-0.5 px-3 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
                  <span className="block text-sm font-semibold">{point.label}</span>
                  <span className="block text-sm break-words whitespace-pre-line text-muted-foreground">{point.address ?? "Sin dirección"}</span>
                  <MapsStatus point={point} />
                </button>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">Puntos de la empresa</caption>
              <thead className="border-b bg-muted/50">
                <tr>
                  <th scope="col" className={TH}>Código</th>
                  <th scope="col" className={TH}>Nombre</th>
                  <th scope="col" className={TH}>Dirección</th>
                  <th scope="col" className={TH}>Maps</th>
                  <th scope="col" className={TH}>
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((point) => (
                  <tr key={point.key}>
                    <td className={cn(TD, "font-semibold whitespace-nowrap")}>{point.code ?? "—"}</td>
                    <td className={TD}>
                      {point.name ?? point.label}
                      {point.own && <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 align-middle text-[0.7rem] leading-none font-semibold text-muted-foreground">Propio</span>}
                    </td>
                    <td className={cn(TD, "max-w-72 break-words whitespace-pre-line", point.address === null && "text-muted-foreground")}>{point.address ?? "Sin dirección"}</td>
                    <td className={cn(TD, "whitespace-nowrap")}>
                      <MapsStatus point={point} />
                    </td>
                    <td className={cn(TD, "text-right whitespace-nowrap")}>
                      <Button type="button" variant="ghost" className={BTN} onClick={() => setEditing(point)} aria-label={`Editar ${point.label}`}>
                        <Pencil aria-hidden />
                        Editar
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <TurnSheet open={creating} onOpenChange={setCreating} variant="dialog" size="sm" title="Nuevo punto" description="Un punto propio de esta aplicación.">
        <PointForm onDone={() => setCreating(false)} />
      </TurnSheet>
      <TurnSheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} variant="dialog" size="sm" title="Editar punto" description="Dirección y enlace de Google Maps.">
        {editing && <PointForm key={editing.key} point={editing} onDone={() => setEditing(null)} />}
      </TurnSheet>

      <TurnToaster />
    </div>
  );
}
