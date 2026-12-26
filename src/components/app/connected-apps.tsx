"use client";

import { CheckCircle2, Loader2, Plug } from "lucide-react";
import { useState, useTransition } from "react";
import { SlideOver } from "@/components/app/slide-over";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  disconnectAppsAction,
  listConnectedAppsAction,
  type ConnectedApp,
  type ConnectedAppsResult,
} from "@/modules/mcp/application/connected-apps-actions";

/** What the confirmation asks about: one app, or all of them. */
type Target = { clientId?: string; label: string };

const appName = (app: ConnectedApp) => app.name || "Aplicación sin nombre";

/** Account entry that lists the apps the user allowed and disconnects them, one or all, after a confirmation. */
export function ConnectedApps({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ConnectedAppsResult>, onSuccess?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action().catch(() => ({ ok: false as const, error: "No se pudo completar. Intenta de nuevo." }));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setApps(result.apps);
      onSuccess?.();
    });
  }

  function show() {
    setOpen(true);
    setApps(null);
    setTarget(null);
    setDone(false);
    run(listConnectedAppsAction);
  }

  function ask(next: Target) {
    setDone(false);
    setError(null);
    setTarget(next);
  }

  function disconnect({ clientId }: Target) {
    run(
      () => disconnectAppsAction(clientId),
      () => {
        setTarget(null);
        setDone(true);
      },
    );
  }

  return (
    <>
      <button type="button" onClick={show} className={cn("flex cursor-pointer items-center gap-2", className)}>
        <Plug className="size-4" aria-hidden />
        Aplicaciones conectadas
      </button>

      <SlideOver
        open={open}
        onOpenChange={(next) => !pending && setOpen(next)}
        title="Aplicaciones conectadas"
        description="Aplicaciones que pueden consultar datos con tu usuario y, si lo permitiste, cambiar enturnamientos."
      >
        <div className="space-y-4">
          {done ? (
            <p role="status" className="flex gap-2 rounded-xl bg-ok px-4 py-3 text-sm text-ok-foreground">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
              Desconexión realizada. Un acceso ya entregado puede seguir funcionando hasta 1 hora.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          {apps === null ? (
            pending ? <p className="text-sm text-muted-foreground">Cargando…</p> : null
          ) : apps.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tienes aplicaciones conectadas.</p>
          ) : target ? (
            <div className="space-y-3 rounded-xl border p-4">
              <p className="text-sm">
                ¿Desconectar {target.label}? Para volver a usarla tendrás que conectarla y autorizarla de nuevo.
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" className="h-11 px-4 md:h-9" disabled={pending} onClick={() => setTarget(null)}>
                  Cancelar
                </Button>
                <Button type="button" variant="destructive" className="h-11 px-4 md:h-9" disabled={pending} onClick={() => disconnect(target)}>
                  {pending && <Loader2 className="animate-spin" aria-hidden />}
                  {pending ? "Desconectando…" : "Desconectar"}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <ul className="divide-y">
                {apps.map((app) => (
                  <li key={app.clientId} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 truncate text-sm font-medium">{appName(app)}</span>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 px-4 md:h-9"
                      onClick={() => ask({ clientId: app.clientId, label: appName(app) })}
                    >
                      Desconectar
                    </Button>
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="destructive"
                className="h-11 w-full md:h-9"
                onClick={() => ask({ label: "todas las aplicaciones" })}
              >
                Desconectar todas
              </Button>
            </>
          )}
        </div>
      </SlideOver>
    </>
  );
}
