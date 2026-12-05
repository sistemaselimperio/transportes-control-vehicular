"use client";

import { CheckCircle2, Loader2, PencilLine, XCircle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { PLACE_MAX } from "../application/turn-schemas";
import type { CompanyPointRow } from "../domain/company-point";
import { AddressInput } from "./address-input";
import type { CatalogClient, StopDraft } from "./stop-draft";
import { FIELD } from "./turn-styles";
import { formatWeightTons, type RemissionCheckState } from "./turn-view-model";

/** A labelled control; the label row carries the "Editado" marker (text plus icon, never color alone). */
export function ReviewField({
  label,
  htmlFor,
  required,
  edited,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  edited?: boolean;
  /** Small muted text at the end of the label row (e.g. "Opcional"). */
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={htmlFor} className="gap-1 text-sm text-foreground">
          {label}
          {required && (
            <>
              <span aria-hidden className="text-destructive">
                *
              </span>
              <span className="sr-only">(obligatorio)</span>
            </>
          )}
        </Label>
        {hint && !edited && <span className="text-xs text-muted-foreground">{hint}</span>}
        {edited && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <PencilLine className="size-3" aria-hidden />
            Editado
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** The state of the remission number against the live requests, as a short line under the field. */
export function RemissionStatusLine({ id, check }: { id: string; check: RemissionCheckState }) {
  return (
    <p id={id} aria-live="polite" className="min-h-4 text-xs">
      {check === "checking" && (
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
          Verificando…
        </span>
      )}
      {check === "available" && (
        <span className="inline-flex items-center gap-1 text-ok-foreground">
          <CheckCircle2 className="size-3.5" aria-hidden />
          Disponible
        </span>
      )}
      {check === "taken" && (
        <span className="inline-flex items-center gap-1 text-danger-foreground">
          <XCircle className="size-3.5" aria-hidden />
          Ya tiene una solicitud activa
        </span>
      )}
    </p>
  );
}

/** Client and finca of the catalog. They are created only in the Clientes module. */
export function CatalogPicker({
  id,
  draft,
  clients,
  edited,
  onChange,
}: {
  id: string;
  draft: StopDraft;
  clients: readonly CatalogClient[];
  edited?: boolean;
  onChange: (patch: Partial<StopDraft>) => void;
}) {
  const client = clients.find((c) => c.id === draft.clientId);
  return (
    <>
      <ReviewField label="Cliente" htmlFor={`${id}-client`} required edited={edited}>
        <NativeSelect
          id={`${id}-client`}
          value={draft.clientId ?? ""}
          required
          onChange={(e) => onChange({ clientId: e.target.value === "" ? null : Number(e.target.value), clientLocationId: null })}
        >
          <option value="">Elige el cliente</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </ReviewField>
      <ReviewField label="Finca" htmlFor={`${id}-finca`} required>
        <NativeSelect
          id={`${id}-finca`}
          value={draft.clientLocationId ?? ""}
          required
          disabled={!client}
          onChange={(e) => onChange({ clientLocationId: e.target.value === "" ? null : Number(e.target.value) })}
        >
          <option value="">{client ? (client.locations.length === 0 ? "Este cliente no tiene fincas" : "Elige la finca") : "Primero elige el cliente"}</option>
          {client?.locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </NativeSelect>
      </ReviewField>
      <p className="text-xs text-muted-foreground sm:col-span-3">Si no existe, créala en Clientes.</p>
    </>
  );
}

/** The company points ("puntos de la empresa"). They are created in the Puntos page. */
export function PointPicker({
  id,
  value,
  points,
  edited,
  onChange,
}: {
  id: string;
  value: string | null;
  points: readonly CompanyPointRow[];
  edited?: boolean;
  onChange: (pointKey: string | null) => void;
}) {
  const picked = points.find((p) => p.key === value);
  // A stop kept at a point that is not in the list (a punto switched off) stays pickable as it was.
  const kept = value !== null && !picked;
  return (
    <ReviewField label="Punto de la empresa" htmlFor={id} required edited={edited} className="sm:col-span-3">
      <NativeSelect id={id} value={value ?? ""} required onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}>
        <option value="">Elige el punto</option>
        {kept && <option value={value}>Punto actual</option>}
        {points.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
          </option>
        ))}
      </NativeSelect>
      <p className="text-xs text-muted-foreground">
        {picked?.address ? `${picked.address.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join(", ")}. ` : ""}
        Si falta uno, créalo en{" "}
        <Link href="/enturnamientos/puntos" className="font-medium text-brand underline-offset-4 hover:underline">
          Puntos
        </Link>
        .
      </p>
    </ReviewField>
  );
}

/**
 * The fields of one stop: remission, weight and the place. A user that requires a company point picks it; one
 * that requires the catalog picks client and finca; everybody else reviews the address and may paste a Google
 * Maps link.
 */
export function StopFields({
  idPrefix,
  draft,
  requireLocation,
  requirePoint,
  clients,
  points,
  addresses,
  edited,
  remissionCheck,
  remissionTaken,
  onChange,
  onChangeRemission,
  onBlurRemission,
}: {
  idPrefix: string;
  draft: StopDraft;
  requireLocation: boolean;
  /** Every stop must pick a company point (instead of an address or a finca). */
  requirePoint: boolean;
  clients: readonly CatalogClient[];
  points: readonly CompanyPointRow[];
  addresses: readonly string[];
  /** The values the user changed after the AI read them. */
  edited?: { remissionNumber: boolean; address: boolean; weightKg: boolean; client: boolean };
  remissionCheck: RemissionCheckState;
  remissionTaken: boolean;
  onChange: (patch: Partial<StopDraft>) => void;
  onChangeRemission: (value: string) => void;
  onBlurRemission: (value: string) => void;
}) {
  const tons = formatWeightTons(draft.weightKg);
  const weightInvalid = draft.weightKg.trim() !== "" && tons === null;
  const hasFile = typeof draft.filePath === "string";
  const id = (name: string) => `${idPrefix}-${name}`;

  return (
    <div className="grid gap-x-3 gap-y-2 sm:grid-cols-[repeat(3,8rem)]">
      <ReviewField label={hasFile ? "Remisión" : "Remisión (opcional)"} htmlFor={id("remission")} edited={edited?.remissionNumber}>
        <Input
          id={id("remission")}
          className={FIELD}
          value={draft.remissionNumber}
          maxLength={40}
          autoComplete="off"
          placeholder="CEM-320"
          aria-invalid={remissionTaken ? true : undefined}
          aria-describedby={id("remission-status")}
          onChange={(e) => onChangeRemission(e.target.value)}
          onBlur={(e) => onBlurRemission(e.target.value)}
        />
        <RemissionStatusLine id={id("remission-status")} check={remissionCheck} />
      </ReviewField>

      <ReviewField label="Peso" htmlFor={id("weight")} required edited={edited?.weightKg}>
        <div className="relative">
          <Input
            id={id("weight")}
            className={cn(FIELD, "pr-10")}
            inputMode="decimal"
            value={draft.weightKg}
            required
            autoComplete="off"
            placeholder="4200"
            aria-invalid={weightInvalid ? true : undefined}
            aria-describedby={id("weight-tons")}
            onChange={(e) => onChange({ weightKg: e.target.value })}
          />
          <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
            kg
          </span>
        </div>
        <p id={id("weight-tons")} aria-live="polite" className={cn("min-h-4 text-xs", weightInvalid ? "text-destructive" : "text-muted-foreground")}>
          {tons ? `= ${tons}` : weightInvalid ? "Peso no válido. Escríbelo en kg." : "En kilogramos."}
        </p>
      </ReviewField>

      {requirePoint ? (
        <PointPicker id={id("point")} value={draft.pointKey} points={points} onChange={(pointKey) => onChange({ pointKey })} />
      ) : requireLocation ? (
        <div className="grid gap-x-3 gap-y-2 sm:col-span-3 sm:grid-cols-2">
          <CatalogPicker id={idPrefix} draft={draft} clients={clients} edited={edited?.client} onChange={onChange} />
        </div>
      ) : (
        <>
          <ReviewField label="Lugar" htmlFor={id("place")} required edited={edited?.address} className="sm:col-span-3">
            {hasFile ? (
              <Textarea
                id={id("place")}
                className="field-sizing-content min-h-11 resize-none md:min-h-9"
                rows={1}
                value={draft.address}
                maxLength={PLACE_MAX}
                required
                placeholder="Dirección o lugar de entrega"
                onChange={(e) => onChange({ address: e.target.value })}
              />
            ) : (
              <AddressInput
                id={id("place")}
                className={cn(FIELD, "w-full")}
                addresses={addresses}
                value={draft.address}
                maxLength={PLACE_MAX}
                required
                placeholder="Dirección o lugar de entrega"
                onChange={(e) => onChange({ address: e.target.value })}
              />
            )}
          </ReviewField>
          <ReviewField label="Enlace de Google Maps" htmlFor={id("maps")} hint="Opcional" className="sm:col-span-3">
            <Input
              id={id("maps")}
              type="url"
              inputMode="url"
              className={FIELD}
              value={draft.mapsUrl}
              maxLength={2000}
              autoComplete="off"
              placeholder="https://maps.app.goo.gl/…"
              onChange={(e) => onChange({ mapsUrl: e.target.value })}
            />
          </ReviewField>
        </>
      )}
    </div>
  );
}
