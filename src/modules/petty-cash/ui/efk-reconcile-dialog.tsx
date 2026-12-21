"use client";

import { Dialog } from "@base-ui/react/dialog";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { TabBar } from "@/components/app/tab-bar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatPrice } from "@/modules/sales/domain/sale-row";
import { formatShortDate } from "@/modules/shared/domain/dates";
import { assignEfkAction } from "../application/petty-cash-actions";
import { expenseFitsEfk } from "../domain/efk-matching";
import { formatNit } from "../domain/nit";
import type { EfkReviewData, ExpenseWithoutEfkRow, PendingEfkRow } from "../domain/petty-cash-rows";
import { VehicleChip } from "./expense-badges";

type Tab = "efks" | "expenses";

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="m-auto flex max-w-sm flex-col items-center gap-2 p-8 text-center">
      <CheckCircle2 className="size-10 text-ok-foreground" aria-hidden />
      <p className="text-base font-semibold">{title}</p>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function EfkCard({ efk, picked, onPick }: { efk: PendingEfkRow; picked: boolean; onPick: () => void }) {
  return (
    <li className={cn("rounded-2xl border bg-card p-4 shadow-soft", picked && "border-brand ring-2 ring-brand/30")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="num text-base font-semibold">EFK {efk.number}</p>
          <p className="num text-xs text-muted-foreground">
            {formatShortDate(efk.date)} · NIT {formatNit(efk.nit)}
          </p>
        </div>
        <p className="num shrink-0 text-lg font-semibold">{formatPrice(efk.value)}</p>
      </div>
      <p className="mt-2 text-sm break-words text-muted-foreground">{efk.detail || "Sin detalle"}</p>
      {efk.plates.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {efk.plates.map((p) => (
            <VehicleChip key={p} label={p} />
          ))}
        </p>
      )}
      <Button type="button" variant={picked ? "default" : "outline"} className="mt-3 h-11 w-full md:h-10 md:w-auto" onClick={onPick}>
        {picked ? "EFK elegido" : "Elegir este EFK"}
      </Button>
    </li>
  );
}

function ExpenseOption({
  expense,
  checked,
  suggested,
  onToggle,
}: {
  expense: ExpenseWithoutEfkRow;
  checked: boolean;
  suggested: boolean;
  onToggle: () => void;
}) {
  return (
    <li>
      <label className={cn("flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border bg-card p-3 shadow-soft", checked && "border-brand ring-2 ring-brand/30")}>
        <input type="checkbox" checked={checked} onChange={onToggle} className="mt-1 size-5 shrink-0" />
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex items-start justify-between gap-3">
            <span className="min-w-0 text-sm leading-snug font-semibold break-words">{expense.detail}</span>
            <span className="num shrink-0 font-semibold">{expense.value === null ? "—" : formatPrice(expense.value)}</span>
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {expense.vehicleLabel && <VehicleChip label={expense.vehicleLabel} />}
            <span className="num">NIT {expense.nit ? formatNit(expense.nit) : "pendiente"}</span>
            <span>Planilla {expense.ledgerNumber}</span>
            <span className="num">{formatShortDate(expense.registeredOn)}</span>
            {suggested && <span className="font-semibold text-ok-foreground">Coincide con el EFK</span>}
          </span>
        </span>
      </label>
    </li>
  );
}

/**
 * Matches the EFKs of SysCafé that no expense carries with the user's expenses that have none: pick an
 * EFK, tick the expenses it paid (the ones that fit are preselected) and assign it.
 */
export function EfkReconcileDialog({
  data,
  onClose,
  onDone,
}: {
  data: EfkReviewData;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("efks");
  const [pickedNumber, setPickedNumber] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // An EFK that was just assigned leaves the list: nothing stays picked.
  const picked = data.efks.find((e) => e.number === pickedNumber) ?? null;
  const fits = useMemo(
    () => new Set(picked ? data.expenses.filter((x) => expenseFitsEfk(picked, x)).map((x) => x.id) : []),
    [picked, data.expenses],
  );
  const expenses = useMemo(
    () => (picked ? [...data.expenses].sort((a, b) => Number(fits.has(b.id)) - Number(fits.has(a.id))) : data.expenses),
    [picked, fits, data.expenses],
  );
  const visibleSelected = data.expenses.filter((x) => selected.has(x.id));
  const total = visibleSelected.reduce((sum, x) => sum + (x.value ?? 0), 0);
  const difference = picked ? total - picked.value : 0;

  const pick = (efk: PendingEfkRow) => {
    setError(null);
    setPickedNumber(efk.number);
    setSelected(new Set(data.expenses.filter((x) => expenseFitsEfk(efk, x)).map((x) => x.id)));
    setTab("expenses");
  };
  const toggle = (id: number) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const assign = () => {
    if (!picked || visibleSelected.length === 0) return;
    setError(null);
    startTransition(async () => {
      const result = await assignEfkAction(
        picked.number,
        visibleSelected.map((x) => x.id),
      );
      if (result.ok) {
        setPickedNumber(null);
        setSelected(new Set());
        setTab("efks");
        onDone(result.message);
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-foreground/35 opacity-100 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-popover text-popover-foreground shadow-soft outline-none transition-transform duration-200 ease-out data-ending-style:translate-y-full data-starting-style:translate-y-full motion-reduce:transition-none md:inset-y-0 md:right-0 md:left-auto md:w-[min(44rem,94vw)] md:rounded-l-2xl md:border-l md:data-ending-style:translate-x-full md:data-ending-style:translate-y-0 md:data-starting-style:translate-x-full md:data-starting-style:translate-y-0">
          <header className="shrink-0 border-b px-5 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Dialog.Title className="text-base leading-snug font-semibold tracking-tight">Conciliar EFK</Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">
                  Une cada EFK de SysCafé con los gastos que pagó.
                </Dialog.Description>
              </div>
              <Dialog.Close
                aria-label="Cerrar"
                className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <X className="size-5" aria-hidden />
              </Dialog.Close>
            </div>
            <div className="mt-2">
              <TabBar
                label="Conciliación de EFK"
                items={[
                  { key: "efks", label: "EFK sin gasto", count: data.efks.length },
                  { key: "expenses", label: "Gastos sin EFK", count: data.expenses.length },
                ]}
                active={tab}
                onSelect={setTab}
                idPrefix="efk-tab"
                panelId="efk-panel"
              />
            </div>
          </header>

          <div id="efk-panel" role="tabpanel" aria-labelledby={`efk-tab-${tab}`} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            {tab === "efks" ? (
              data.efks.length === 0 ? (
                <EmptyState title="No hay EFK pendientes" text="Los EFK de SysCafé de los últimos 45 días ya tienen gasto, o aún no se han creado." />
              ) : (
                <ul className="grid gap-3 p-4">
                  {data.efks.map((efk) => (
                    <EfkCard key={efk.number} efk={efk} picked={efk.number === picked?.number} onPick={() => pick(efk)} />
                  ))}
                </ul>
              )
            ) : data.expenses.length === 0 ? (
              <EmptyState title="No tienes gastos sin EFK" text="Todos tus gastos recientes ya tienen su EFK." />
            ) : (
              <ul className="grid gap-3 p-4">
                {expenses.map((x) => (
                  <ExpenseOption key={x.id} expense={x} checked={selected.has(x.id)} suggested={fits.has(x.id)} onToggle={() => toggle(x.id)} />
                ))}
              </ul>
            )}
          </div>

          <footer className="shrink-0 space-y-2 border-t bg-popover px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {error && (
              <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {error}
              </p>
            )}
            {picked ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="num font-semibold">
                    EFK {picked.number} · {formatPrice(picked.value)}
                  </p>
                  <p className={cn("num", difference === 0 && visibleSelected.length > 0 ? "text-ok-foreground" : "text-muted-foreground")}>
                    {visibleSelected.length === 0
                      ? "Elige los gastos que pagó este EFK."
                      : difference === 0
                        ? `Suman ${formatPrice(total)}: coincide.`
                        : `Suman ${formatPrice(total)}: ${difference > 0 ? "sobran" : "faltan"} ${formatPrice(Math.abs(difference))}.`}
                  </p>
                </div>
                <Button className="h-11 px-5 md:h-10" disabled={pending || visibleSelected.length === 0} onClick={assign}>
                  {pending ? "Asignando…" : visibleSelected.length === 1 ? "Asignar a 1 gasto" : `Asignar a ${visibleSelected.length} gastos`}
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Elige un EFK en la pestaña «EFK sin gasto» para asignarlo.</p>
            )}
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
