"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { ActionForm, Field } from "@/components/app/action-form";
import { PesosInput } from "@/components/app/pesos-input";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import type { ActionResult } from "@/modules/vehicles/application/vehicle-actions";
import { createBagTariffAction, createTariffAction } from "../application/cotero-actions";
import type { BagTariffRow, TariffRow } from "../domain/settlement-rows";
import { tariffInForce } from "../domain/tariff";
import { formatCop } from "./format";

/** One price history (per ton or per bag) with the form to add a price. */
function TariffSection({
  id,
  title,
  perUnit,
  priceField,
  priceLabel,
  addLabel,
  emptyText,
  rows,
  today,
  action,
  onDone,
}: {
  /** Prefix of the ids of the form fields. */
  id: string;
  title: string;
  /** What the price is per: "t" or "bulto". */
  perUnit: string;
  /** Name of the form field the action reads the price from. */
  priceField: "pricePerTon" | "pricePerBag";
  priceLabel: string;
  addLabel: string;
  emptyText: string;
  rows: ReadonlyArray<{ id: number; validFrom: string; price: number }>;
  today: string;
  action: (fd: FormData) => Promise<ActionResult>;
  onDone: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = tariffInForce(rows, today);
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${id}-title`} className="text-base font-semibold">
          {title}
        </h2>
        <Button className="h-11 px-4 md:h-10" onClick={() => setOpen(true)}>
          <Plus aria-hidden />
          {addLabel}
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((t) => (
            <li key={t.id} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="num">Desde el {formatDisplayDate(t.validFrom)}</span>
              <span className="flex items-center gap-2">
                {current?.validFrom === t.validFrom && (
                  <span className="rounded-md bg-ok px-1.5 py-1 text-[11px] leading-none font-semibold text-ok-foreground">Vigente</span>
                )}
                <span className="num font-semibold">
                  {formatCop(t.price)} / {perUnit}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <SlideOver open={open} onOpenChange={setOpen} title={addLabel} description={`${priceLabel} y desde qué fecha rige.`}>
        <ActionForm
          action={action}
          submitLabel="Agregar"
          onCancel={() => setOpen(false)}
          onDone={(message) => {
            onDone(message);
            setOpen(false);
          }}
        >
          <Field label="Rige desde" htmlFor={`${id}-from`} required>
            <Input id={`${id}-from`} name="validFrom" type="date" required className="h-11 md:h-9" defaultValue={today} />
          </Field>
          <Field label={priceLabel} htmlFor={`${id}-price`} required>
            <PesosInput id={`${id}-price`} name={priceField} required />
          </Field>
        </ActionForm>
      </SlideOver>
    </section>
  );
}

/**
 * The price per ton and the price per bag, each with its history. A new tariff never changes the receipts
 * already stored: each one keeps the tariff of its unit in force on its date.
 */
export function TariffPanel({
  tariffs,
  bagTariffs,
  today,
  onDone,
}: {
  tariffs: readonly TariffRow[];
  bagTariffs: readonly BagTariffRow[];
  today: string;
  onDone: (message: string) => void;
}) {
  return (
    <div className="space-y-8">
      <p className="max-w-xl text-sm text-muted-foreground">
        Cada recibo guarda la tarifa vigente en su fecha, según se pague por tonelada o por bulto. Una tarifa nueva solo afecta a los recibos que se
        registren después.
      </p>
      <TariffSection
        id="tariff-ton"
        title="Precio por tonelada"
        perUnit="t"
        priceField="pricePerTon"
        priceLabel="Valor por tonelada"
        addLabel="Agregar precio por tonelada"
        emptyText="No hay tarifas por tonelada. Agrega una para que los recibos se comparen con ella."
        rows={tariffs.map((t) => ({ id: t.id, validFrom: t.validFrom, price: t.pricePerTon }))}
        today={today}
        action={createTariffAction}
        onDone={onDone}
      />
      <TariffSection
        id="tariff-bag"
        title="Precio por bulto"
        perUnit="bulto"
        priceField="pricePerBag"
        priceLabel="Valor por bulto"
        addLabel="Agregar precio por bulto"
        emptyText="No hay tarifas por bulto. Agrega una para que los recibos de bultos se comparen con ella."
        rows={bagTariffs.map((t) => ({ id: t.id, validFrom: t.validFrom, price: t.pricePerBag }))}
        today={today}
        action={createBagTariffAction}
        onDone={onDone}
      />
    </div>
  );
}
