"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import type { TurnActionResult } from "../application/turn-action-result";

/** Shows what a turn action answered as toasts: the success, each warning on its own, or the error. */
export function notifyResult(result: TurnActionResult): void {
  if (!result.ok) {
    toast.error(result.error);
    return;
  }
  toast.success(result.message);
  for (const warning of result.warnings ?? []) toast.warning(warning);
}

/** Runs a server action in a transition and reports its outcome as toasts; `after` runs only on success. */
export function useTurnAction() {
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<TurnActionResult>, after?: () => void) {
    startTransition(async () => {
      const result = await action();
      notifyResult(result);
      if (result.ok) after?.();
    });
  }

  return { run, pending };
}
