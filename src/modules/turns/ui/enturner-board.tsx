"use client";

import { Eye, Pencil, X } from "lucide-react";
import { useState } from "react";
import { Switch } from "@base-ui/react/switch";
import { cancelTurnAction } from "../application/turn-actions";
import type { CompanyPointRow } from "../domain/company-point";
import type { TurnView } from "../domain/turn-board";
import { ActionMenu, type ActionMenuItem } from "@/modules/petty-cash/ui/action-menu";
import { EditTurnForm } from "./edit-turn-form";
import { remissionText } from "./turn-cells";
import { StopsDetail } from "./turn-detail-panel";
import type { CatalogClient } from "./stop-draft";
import { TurnEmpty } from "./turn-empty";
import { TurnSheet } from "./turn-sheet";
import { TurnTable } from "./turn-table";
import { filterOwn } from "./turn-view-model";
import { useTurnAction } from "./use-turn-action";

type Dialog = { kind: "file" | "edit"; id: number } | null;

/** The enturner's day: every request, hers highlighted, a switch to see only hers and a menu on her own rows. */
export function EnturnerTurnBoard({ turns, addresses, clients, points, showDate }: { turns: readonly TurnView[]; addresses: readonly string[]; clients: readonly CatalogClient[]; points: readonly CompanyPointRow[]; showDate: boolean }) {
  const [onlyMine, setOnlyMine] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const { run } = useTurnAction();
  const visible = filterOwn(turns, onlyMine);
  const current = dialog ? turns.find((t) => t.id === dialog.id) : undefined;

  function menuItems(turn: TurnView): ActionMenuItem[] {
    const items: ActionMenuItem[] = [];
    items.push({ label: "Ver remisiones", icon: Eye, onSelect: () => setDialog({ kind: "file", id: turn.id }) });
    if (turn.canEdit) items.push({ label: "Editar", icon: Pencil, onSelect: () => setDialog({ kind: "edit", id: turn.id }) });
    if (turn.canCancel) items.push({ label: "Cancelar", icon: X, destructive: true, onSelect: () => run(() => cancelTurnAction(turn.id)) });
    return items;
  }

  return (
    <section aria-label="Solicitudes" className="space-y-3">
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium md:min-h-9">
        <Switch.Root checked={onlyMine} onCheckedChange={setOnlyMine} className="relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full bg-input p-0.5 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:bg-primary motion-reduce:transition-none">
          <Switch.Thumb className="block size-5 rounded-full bg-background shadow-sm transition-transform data-checked:translate-x-4 motion-reduce:transition-none" />
        </Switch.Root>
        Solo las mías
      </label>

      {visible.length === 0 ? (
        <TurnEmpty title={onlyMine ? "No has hecho solicitudes" : "Aún no hay solicitudes"} hint={onlyMine ? "Apaga el filtro para ver todas." : showDate ? "No hay solicitudes en estas fechas." : "Cuando se cree una solicitud para este día aparecerá aquí."} />
      ) : (
        <TurnTable
          turns={visible}
          variant="enturner"
          showDate={showDate}
          action={(turn) => {
            const items = menuItems(turn);
            return items.length > 0 ? <ActionMenu label={`Acciones de la solicitud ${remissionText(turn)} · ${turn.destination}`} items={items} /> : null;
          }}
        />
      )}

      <TurnSheet open={current !== undefined} onOpenChange={(open) => !open && setDialog(null)} variant="dialog" title={dialog?.kind === "edit" ? "Editar la solicitud" : "Remisiones"} description={current ? `${remissionText(current)} · ${current.destination}` : undefined}>
        {current && dialog?.kind === "file" && <StopsDetail turn={current} />}
        {current && dialog?.kind === "edit" && current.canEdit && <EditTurnForm turn={current} addresses={addresses} clients={clients} points={points} onClose={() => setDialog(null)} />}
      </TurnSheet>
    </section>
  );
}
