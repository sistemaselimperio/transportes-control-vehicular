"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Field } from "@/components/app/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { LOAD_SUPPLIERS } from "@/modules/loads/domain/load-rules";
import { formatCapacityTons } from "@/modules/vehicles/domain/capacity";
import { confirmScheduleAction, createScheduleAction, updateScheduleAction } from "../application/load-schedule-actions";
import type { ScheduleRow, ScheduleVehicleOption } from "../application/load-schedule-queries";
import { DESTINATIONS_MAX } from "../domain/load-schedule";
import { tonsToKg } from "../domain/remission";
import { liveCapacityWarning } from "./load-schedule-view-model";
import { RestrictionNotice } from "./cargo-restriction";
import { MuleWarning, useMuleWarning } from "./mule-warning";
import { BTN, BTN_WIDE, FIELD } from "./turn-styles";
import { useTurnAction } from "./use-turn-action";

/** Red notice of a vehicle that cannot carry the weight. */
export function CapacityWarning({ children }: { children: string }) {
  return (
    <span role="alert" className="flex items-start gap-1 text-xs font-medium text-destructive">
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

function VehicleSelect({ id, vehicles, value, onChange }: { id: string; vehicles: readonly ScheduleVehicleOption[]; value: string; onChange: (value: string) => void }) {
  return (
    <NativeSelect id={id} className={FIELD} value={value} onChange={(e) => onChange(e.target.value)} required>
      <option value="">Elige un vehículo</option>
      {vehicles.map((v) => (
        <option key={v.id} value={v.id}>
          {v.plate} · {v.capacity === null ? "sin capacidad" : formatCapacityTons(v.capacity)}
        </option>
      ))}
    </NativeSelect>
  );
}

function FormButtons({ pending, label, onCancel }: { pending: boolean; label: string; onCancel: () => void }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" className={BTN} onClick={onCancel}>
        Cancelar
      </Button>
      <Button type="submit" className={BTN_WIDE} disabled={pending}>
        {pending && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />}
        {label}
      </Button>
    </div>
  );
}

/** A new trip, or the one of `row`. `today` is the earliest date offered to the proposer. */
export function ScheduleForm({
  row,
  vehicles,
  defaultDate,
  minDate,
  onDone,
}: {
  row?: ScheduleRow;
  vehicles: readonly ScheduleVehicleOption[];
  defaultDate: string;
  minDate?: string;
  onDone: () => void;
}) {
  const { run, pending } = useTurnAction();
  const [date, setDate] = useState(row?.date ?? defaultDate);
  // A vehicle that is no longer active has to be chosen again.
  const [vehicleId, setVehicleId] = useState(vehicles.some((v) => v.id === row?.vehicleId) ? String(row?.vehicleId) : "");
  const [supplier, setSupplier] = useState<string>(row?.supplier ?? "");
  const [destinations, setDestinations] = useState(row?.destinations ?? "");
  const [weightKg, setWeightKg] = useState(row ? String(tonsToKg(row.weightTons)) : "");
  const warning = liveCapacityWarning(weightKg, vehicles.find((v) => String(v.id) === vehicleId));
  const muleWarning = useMuleWarning(date, vehicleId);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const input = { date, vehicleId, supplier, destinations, weightKg };
    run(() => (row ? updateScheduleAction({ id: row.id, version: row.version }, input) : createScheduleAction(input)), onDone);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Fecha" htmlFor="schedule-date" required>
          <Input id="schedule-date" type="date" className={FIELD} value={date} min={minDate} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Vehículo" htmlFor="schedule-vehicle" required>
          <VehicleSelect id="schedule-vehicle" vehicles={vehicles} value={vehicleId} onChange={setVehicleId} />
        </Field>
        <Field label="Proveedor" htmlFor="schedule-supplier" required>
          <NativeSelect id="schedule-supplier" className={FIELD} value={supplier} onChange={(e) => setSupplier(e.target.value)} required>
            <option value="">Elige un proveedor</option>
            {LOAD_SUPPLIERS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Peso total (kg)" htmlFor="schedule-weight" required>
          <Input id="schedule-weight" inputMode="decimal" autoComplete="off" className={FIELD} value={weightKg} onChange={(e) => setWeightKg(e.target.value)} required />
        </Field>
      </div>
      <Field label="Destinos" htmlFor="schedule-destinations" required>
        <Textarea id="schedule-destinations" rows={3} maxLength={DESTINATIONS_MAX} value={destinations} onChange={(e) => setDestinations(e.target.value)} required />
      </Field>
      {warning && <CapacityWarning>{warning}</CapacityWarning>}
      {muleWarning && <MuleWarning>{muleWarning}</MuleWarning>}
      <RestrictionNotice dates={[date]} />
      <FormButtons pending={pending} label="Guardar" onCancel={onDone} />
    </form>
  );
}

/** Confirms a pending trip on another vehicle. */
export function ConfirmOtherForm({ row, vehicles, onDone }: { row: ScheduleRow; vehicles: readonly ScheduleVehicleOption[]; onDone: () => void }) {
  const { run, pending } = useTurnAction();
  const [vehicleId, setVehicleId] = useState("");
  const vehicle = vehicles.find((v) => String(v.id) === vehicleId);
  const warning = vehicle ? liveCapacityWarning(String(tonsToKg(row.weightTons)), vehicle) : null;
  const muleWarning = useMuleWarning(row.date, vehicleId);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (vehicle) run(() => confirmScheduleAction({ id: row.id, version: row.version }, vehicle.id), onDone);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label="Vehículo" htmlFor="schedule-other-vehicle" required>
        <VehicleSelect id="schedule-other-vehicle" vehicles={vehicles} value={vehicleId} onChange={setVehicleId} />
      </Field>
      {warning && <CapacityWarning>{warning}</CapacityWarning>}
      {muleWarning && <MuleWarning>{muleWarning}</MuleWarning>}
      <RestrictionNotice dates={[row.date]} />
      <FormButtons pending={pending} label="Confirmar" onCancel={onDone} />
    </form>
  );
}
