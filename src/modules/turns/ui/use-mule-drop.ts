"use client";

import { startTransition as startUndo, useState, useTransition } from "react";
import { toast } from "sonner";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { dropMuleAction, undoMuleAction } from "../application/mule-allotment-actions";
import { needsActiveVehicle, type DropIntent, type Mule, type MuleClash, type MuleGroup } from "../domain/mule-allotment";
import { assertVehicleAssignable } from "../domain/turn-rules";
import { notifyResult } from "./use-turn-action";

export interface DropPrefill {
  date: string;
  group: MuleGroup;
  vehicleId: number;
  clashes: MuleClash[];
}

const DONE: Record<Exclude<DropIntent["kind"], "clash">, string> = {
  assign: "Mula asignada.",
  copy: "Mula copiada.",
  move: "Mula movida.",
  remove: "Mula quitada de ese día.",
};

/** Runs what a drop means: the write and its "Deshacer", or the assign form when the day has another group. */
export function useMuleDrop(mules: readonly Mule[], onClash: (prefill: DropPrefill) => void) {
  const [saving, startSaving] = useTransition();
  const [dropped, setDropped] = useState<DropIntent | null>(null);

  function drop(intent: DropIntent) {
    if (intent.kind === "clash") {
      const { vehicleId, date, group, current } = intent;
      const mule = mules.find((m) => m.id === vehicleId);
      // The same rule the server applies: otherwise the form could not offer this mula.
      try {
        if (mule && needsActiveVehicle([date], todayInBogota())) assertVehicleAssignable(mule.status);
      } catch (e) {
        toast.error((e as Error).message);
        return;
      }
      onClash({ date, group, vehicleId, clashes: [{ date, group: current }] });
      return;
    }

    setDropped(intent);
    const { kind, date } = intent;
    const input =
      intent.kind === "move"
        ? { kind: "move", seen: intent.seen, group: intent.group }
        : intent.kind === "remove"
          ? { kind: "remove", seen: intent.seen }
          : { kind: "assign", vehicleId: intent.vehicleId, date, group: intent.group };

    startSaving(async () => {
      const result = await dropMuleAction(input);
      if (!result.ok) {
        if (result.clashes && (intent.kind === "assign" || intent.kind === "copy")) {
          onClash({ date, group: intent.group, vehicleId: intent.vehicleId, clashes: result.clashes });
        } else toast.error(result.error);
        return;
      }
      const { undo } = result;
      if (!undo) return;
      toast.success(DONE[kind], {
        action: { label: "Deshacer", onClick: () => startUndo(async () => notifyResult(await undoMuleAction(undo))) },
      });
    });
  }

  // The plate on its way, shown until the saved data arrives.
  return { drop, saving, inFlight: saving ? dropped : null };
}
