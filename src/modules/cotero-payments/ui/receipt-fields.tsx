"use client";

import { Field } from "@/components/app/action-form";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CorrectedFields } from "../domain/fleet-matching";
import type { CoteroPayUnit } from "../domain/pay-unit";
import type { DraftField, DraftIssue, ReceiptDraft } from "../domain/receipt-rules";
import { FleetInput, type FleetInputKind } from "./fleet-input";
import type { FleetControl } from "./use-fleet";

const CONTROL = "h-10 md:h-9";

export const COTERO_DOCUMENT_HINT = "Junto a la firma; identifica al cotero aunque el nombre cambie.";

/**
 * The fields of a receipt (eleven, twelve when it is paid per bag, nine when it is a fixed value; nine with `hideCotero`), controlled; a field with an issue is marked and says what is wrong. The
 * plates and the driver are tied to the fleet (`fleet`): they suggest while typing and say when one is not
 * in it; `corrected` holds what the AI read for the ones the fleet corrected. A private vehicle turns the fleet
 * off: those three become plain inputs and the driver optional.
 */
export function ReceiptFields({
  draft,
  onChange,
  issues = [],
  idPrefix,
  fleet,
  corrected = {},
  hideCotero = false,
  unitWhenNotFixed,
  dateWarning,
  amountWarning,
  compact = false,
}: {
  /** Shown under the amount when it is far from the tariff (what the tariff expects). */
  amountWarning?: string;
  /** Dense review layout: the standing hints become placeholders and only problems take a line. */
  compact?: boolean;
  /** Shown under the date when it is readable but suspicious (a year far from today). */
  dateWarning?: string;
  draft: ReceiptDraft;
  onChange: (next: ReceiptDraft) => void;
  issues?: readonly DraftIssue[];
  idPrefix: string;
  fleet: FleetControl;
  corrected?: CorrectedFields;
  /** The cotero is set once for the whole import (its header), not per receipt. */
  hideCotero?: boolean;
  /** The unit the receipt is paid by when "Valor fijo" is unchecked (the import header's, or the stored one). */
  unitWhenNotFixed: CoteroPayUnit;
}) {
  const issueOf = (field: DraftField) => issues.find((i) => i.field === field);

  const isPrivate = draft.privateVehicle;

  const fixed = draft.payUnit === "fixed";
  const perBag = draft.payUnit === "bag";

  function text(
    field: Exclude<DraftField, "privateVehicle" | "payUnit">,
    label: string,
    options: {
      required?: boolean;
      type?: string;
      inputMode?: "numeric" | "decimal" | "text";
      hint?: string;
      /** A problem worth a line even in the compact layout (a suspicious date). */
      warning?: string;
      /** What a value looks like; the compact layout shows it instead of the hint. */
      example?: string;
      className?: string;
      list?: string;
    } = {},
  ) {
    const issue = issueOf(field);
    const id = `${idPrefix}-${field}`;
    const problem = issue ? (issue.kind === "missing" ? "Falta este dato." : "No se entiende este dato.") : options.warning;
    return (
      <div className={options.className}>
        <Field label={label} htmlFor={id} required={options.required} hint={problem ?? (compact ? undefined : options.hint)}>
          <Input
            id={id}
            name={field}
            type={options.type ?? "text"}
            inputMode={options.inputMode}
            autoComplete="off"
            placeholder={compact ? options.example : undefined}
            list={options.list}
            className={cn(CONTROL, !issue && options.warning && "border-warn-foreground/30 bg-warn font-medium text-warn-foreground")}
            aria-invalid={issue ? true : undefined}
            value={draft[field]}
            onChange={(e) => onChange({ ...draft, [field]: e.target.value })}
          />
        </Field>
      </div>
    );
  }

  function fleetField(field: "vehiclePlate" | "trailerPlate" | "driverName", label: string, kind: FleetInputKind, required = false, className?: string) {
    // A private vehicle is outside the fleet: plain inputs, nothing suggested or flagged as unknown.
    if (isPrivate) return text(field, label, { required, className });
    return (
      <FleetInput
        id={`${idPrefix}-${field}`}
        name={field}
        label={label}
        kind={kind}
        value={draft[field]}
        onChange={(value) => onChange({ ...draft, [field]: value })}
        fleet={fleet}
        required={required}
        issue={issueOf(field)}
        corrected={corrected[field]}
        className={className}
        onMarkPrivate={kind === "vehicle" ? () => onChange({ ...draft, privateVehicle: true }) : undefined}
      />
    );
  }

  return (
    <div className={compact ? "grid gap-x-3 gap-y-2.5 sm:grid-cols-2" : "grid gap-3 sm:grid-cols-2"}>
      {text("receiptNumber", "N.º de recibo", { required: true, hint: "Ej. T 0248", example: "Ej. T 0248" })}
      {text("date", "Fecha", { required: true, type: "date", warning: dateWarning })}
      {text("destination", "Destino de descargue", { className: "sm:col-span-2" })}
      {text("remissions", "Número de remisión", {
        className: "sm:col-span-2",
        hint: "Solo informativo; puede haber varios.",
        example: "Solo informativo; puede haber varios",
      })}
      {/* What the receipt is paid by was fixed when it was saved (or by the import's header): it travels as a hidden field. */}
      <input type="hidden" name="payUnit" value={draft.payUnit} />
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium sm:col-span-2 md:min-h-9">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-brand"
          checked={fixed}
          onChange={(e) => onChange({ ...draft, payUnit: e.target.checked ? "fixed" : unitWhenNotFixed })}
        />
        Valor fijo (sin toneladas ni bultos)
      </label>
      {!fixed && perBag && text("bags", "Bultos", { required: true, inputMode: "decimal", hint: "Admite medio bulto, ej. 350, 153,5 o 1.250.", example: "Ej. 350 o 153,5" })}
      {!fixed &&
        text("tons", "Toneladas", {
          required: !perBag,
          inputMode: "decimal",
          hint: perBag ? "Opcional; solo informativo." : "Si está en kg, escribe «12.880 kg».",
          example: perBag ? "Opcional" : "Ej. 33.213 o 12.880 kg",
        })}
      {text("amount", "Liquidación ($)", {
        required: true,
        inputMode: "numeric",
        hint: "El valor escrito en el recibo.",
        warning: amountWarning,
        className: perBag || fixed ? "sm:col-span-2" : undefined,
      })}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium sm:col-span-2 md:min-h-9">
        <input
          type="checkbox"
          name="privateVehicle"
          value="true"
          className="size-5 shrink-0 accent-brand"
          checked={isPrivate}
          onChange={(e) => onChange({ ...draft, privateVehicle: e.target.checked })}
        />
        Vehículo particular (no es de la flota)
      </label>
      {fleetField("vehiclePlate", "Placa del vehículo", "vehicle", !isPrivate)}
      {fleetField("trailerPlate", "Placa del trailer", "trailer")}
      {fleetField("driverName", "Conductor", "driver", !isPrivate, "sm:col-span-2")}
      {!hideCotero && text("coteroName", "Nombre del cotero", { required: true, className: "sm:col-span-2", list: "cotero-names" })}
      {!hideCotero && text("coteroDocument", "Cédula del cotero", { className: "sm:col-span-2", inputMode: "numeric", hint: COTERO_DOCUMENT_HINT })}
    </div>
  );
}
