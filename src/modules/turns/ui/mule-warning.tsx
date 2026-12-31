"use client";

import { AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import { muleScheduleWarningAction } from "../application/mule-allotment-actions";

/** Yellow, non-blocking notice: the mula belongs to another group that day. */
export function MuleWarning({ children }: { children: string }) {
  return (
    <span role="status" className="flex w-fit items-start gap-1 rounded-md bg-warn px-1.5 py-1 text-xs font-medium text-warn-foreground">
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

/** The warning of the date and vehicle a form has chosen, whatever date that is. */
export function useMuleWarning(date: string, vehicleId: string): string | null {
  const [found, setFound] = useState<{ key: string; text: string | null } | null>(null);
  const key = date && vehicleId ? `${date}|${vehicleId}` : "";

  useEffect(() => {
    if (!key) return;
    let current = true;
    const [day, vehicle] = key.split("|");
    muleScheduleWarningAction(day, Number(vehicle)).then(
      (text) => current && setFound({ key, text }),
      // Informative only: a failed lookup shows nothing.
      () => {},
    );
    return () => {
      current = false;
    };
  }, [key]);

  // An answer about an earlier choice is never shown.
  return found?.key === key ? found.text : null;
}
