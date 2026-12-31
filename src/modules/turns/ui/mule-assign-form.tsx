"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { formatShortDate, todayInBogota } from "@/modules/shared/domain/dates";
import { STATUS_LABELS } from "@/modules/vehicles/domain/vehicle-row";
import { assignMuleAction } from "../application/mule-allotment-actions";
import { addDays, clashLabel, groupName, isCalendarDay, MAX_ASSIGN_DAYS, MULE_GROUPS, needsActiveVehicle, type ClashDecision, type Mule, type MuleClash, type MuleGroup } from "../domain/mule-allotment";
import { BTN, BTN_WIDE, FIELD } from "./turn-styles";
import { notifyResult } from "./use-turn-action";

/** "Asignar mula": mula, group and days. Days already in another group are asked about one by one. */
export function MuleAssignForm({
  mules,
  prefill,
  onDone,
}: {
  mules: readonly Mule[];
  /** `clashes`: the ones already known, when a dropped plate opens the form. */
  prefill: { date: string; group?: MuleGroup; vehicleId?: number; clashes?: MuleClash[] };
  onDone: () => void;
}) {
  const [vehicleId, setVehicleId] = useState(prefill.vehicleId ? String(prefill.vehicleId) : "");
  const [group, setGroup] = useState<string>(prefill.group ?? "");
  const [from, setFrom] = useState(prefill.date);
  const [to, setTo] = useState(prefill.date);
  const [clashes, setClashes] = useState<MuleClash[]>(prefill.clashes ?? []);
  const [choices, setChoices] = useState<Record<string, ClashDecision>>({});
  const [pending, startTransition] = useTransition();

  // From today on only active mulas can be assigned; past days can be corrected with any.
  const activeOnly = needsActiveVehicle([to || from], todayInBogota());
  const options = activeOnly ? mules.filter((m) => m.status === "ACTIVE") : mules;
  const selected = options.some((m) => String(m.id) === vehicleId) ? vehicleId : "";

  /** Another mula, group or days make the earlier answers meaningless. */
  function change(set: (value: string) => void, value: string) {
    set(value);
    setClashes([]);
    setChoices({});
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const decisions = clashes.flatMap((c) => (choices[c.date]?.from === c.group ? [choices[c.date]] : []));
    startTransition(async () => {
      const result = await assignMuleAction({ vehicleId: selected, group, from, to, decisions });
      if (!result.ok && "clashes" in result) {
        setClashes(result.clashes);
        return;
      }
      notifyResult(result);
      if (result.ok) onDone();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Mula" htmlFor="mule-vehicle" required>
          <NativeSelect id="mule-vehicle" className={FIELD} value={selected} onChange={(e) => change(setVehicleId, e.target.value)} required>
            <option value="">Elige una mula</option>
            {options.map((m) => (
              <option key={m.id} value={m.id}>
                {m.plate}
                {m.status === "ACTIVE" ? "" : ` · ${STATUS_LABELS[m.status as keyof typeof STATUS_LABELS] ?? "No activa"}`}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Grupo" htmlFor="mule-group" required>
          <NativeSelect id="mule-group" className={FIELD} value={group} onChange={(e) => change(setGroup, e.target.value)} required>
            <option value="">Elige un grupo</option>
            {MULE_GROUPS.map((g) => (
              <option key={g} value={g}>
                {groupName(g)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Desde" htmlFor="mule-from" required>
          <Input
            id="mule-from"
            type="date"
            className={FIELD}
            value={from}
            onChange={(e) => {
              change(setFrom, e.target.value);
              if (e.target.value > to) setTo(e.target.value);
            }}
            required
          />
        </Field>
        <Field label="Hasta" htmlFor="mule-to" required>
          <Input id="mule-to" type="date" className={FIELD} value={to} min={from || undefined} max={isCalendarDay(from) ? addDays(from, MAX_ASSIGN_DAYS - 1) : undefined} onChange={(e) => change(setTo, e.target.value)} required />
        </Field>
      </div>

      {to > from && <p className="text-sm text-muted-foreground">Los domingos y festivos no se asignan.</p>}

      {clashes.length > 0 && (
        <div role="alert" className="space-y-2 rounded-lg bg-warn p-3 text-sm text-warn-foreground">
          <p className="font-medium">Estos días la mula ya tiene otro grupo. Elige qué hacer con cada uno.</p>
          {clashes.map((clash) => (
            <fieldset key={clash.date} className="flex flex-wrap items-center gap-x-4">
              <legend className="font-medium">
                {formatShortDate(clash.date)}: {groupName(clash.group)}
              </legend>
              {(["move", "keep"] as const).map((action) => (
                <label key={action} className="flex min-h-11 items-center gap-2 md:min-h-9">
                  <input
                    type="radio"
                    name={`clash-${clash.date}`}
                    checked={choices[clash.date]?.from === clash.group && choices[clash.date]?.action === action}
                    onChange={() => setChoices((all) => ({ ...all, [clash.date]: { date: clash.date, from: clash.group, action } }))}
                    required
                  />
                  {action === "move" ? "Mover" : clashLabel(clash.group)}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className={BTN} onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" className={BTN_WIDE} disabled={pending}>
          {pending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
          Asignar
        </Button>
      </div>
    </form>
  );
}
