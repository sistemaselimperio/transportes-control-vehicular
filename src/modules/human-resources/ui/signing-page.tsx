"use client";

import { CheckCircle2, Clock, FileDown, Loader2, Lock, PenTool, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatTimeInBogota, todayInBogota } from "@/modules/shared/domain/dates";
import { signDocumentAction } from "../application/signing-actions";
import type { SigningView } from "../domain/signing";
import { SignatureDialog } from "./signature-dialog";
import { signableDocFor } from "./special-docs";

const BOGOTA_DAY = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "numeric" });

/** "16/12/2026 a las 15:45", in Bogotá time. */
function signedLabel(iso: string): string {
  const at = new Date(iso);
  return `${BOGOTA_DAY.format(at)} a las ${formatTimeInBogota(at)}`;
}

/**
 * The page of the link, made for a phone: a bar with the company logo and the state, the document at its real size
 * (it scrolls sideways when wide), and a bar fixed at the bottom with the one next step: sign, confirm, or download.
 */
export function SigningPage({ token, view }: { token: string; view: SigningView }) {
  const doc = signableDocFor(view.kind);
  const share = doc?.share;
  const [firma, setFirma] = useState<string | null>(view.firma);
  const [signedAt, setSignedAt] = useState<string | null>(view.signedAt);
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!doc || !share) return <Unavailable />;

  const signed = firma !== null;
  const preview = signed ? firma : draft;
  const signedOn = signedAt ? todayInBogota(new Date(signedAt)) : null;

  const confirm = async () => {
    if (!draft) return;
    setSending(true);
    setError(null);
    try {
      const result = await signDocumentAction(token, draft);
      if (result.ok) {
        setFirma(draft);
        setSignedAt(new Date().toISOString());
        setDraft(null);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (result.reason === "already_signed") {
        // Someone signed first: show the stored signature instead of ours.
        window.location.reload();
      } else if (result.reason === "rate_limited") {
        setError("Demasiados intentos. Espera unos minutos e inténtalo de nuevo.");
      } else if (result.reason === "expired") {
        setError("El enlace venció. Solicita uno nuevo a Recursos Humanos.");
      } else if (result.reason === "not_found") {
        setError("El enlace ya no está disponible.");
      } else {
        setError("No se pudo enviar la firma. Inténtalo de nuevo.");
      }
    } catch {
      setError("No se pudo enviar la firma. Inténtalo de nuevo.");
    } finally {
      setSending(false);
    }
  };

  const download = async () => {
    setError(null);
    try {
      await share.downloadPdf(view.data, view.logoUrl, firma, signedOn);
    } catch {
      setError("No se pudo generar el PDF.");
    }
  };

  return (
    <div className="min-h-dvh bg-muted/50">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4">
          {view.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- inline data URL of the company logo
            <img src={view.logoUrl} alt="Logo de la empresa" className="h-9 max-w-[45%] object-contain object-left" />
          ) : (
            <span className="text-sm font-semibold">Recursos Humanos</span>
          )}
          <span
            className={cn(
              "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold",
              signed ? "bg-ok text-ok-foreground" : "bg-warn/60 text-warn-foreground",
            )}
          >
            {signed ? <CheckCircle2 className="size-3.5" aria-hidden /> : <Clock className="size-3.5" aria-hidden />}
            {signed ? "Firmado" : "Pendiente de firma"}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-3 pt-5 pb-32 sm:px-4">
        <div className="px-1">
          <h1 className="text-2xl font-semibold tracking-tight first-letter:uppercase">{doc.spec.label}</h1>
          <p className="mt-0.5 text-sm font-medium text-muted-foreground uppercase">{view.employeeName}</p>
        </div>

        {signed && signedAt ? (
          <section role="status" className="flex flex-col items-center gap-3 rounded-2xl border border-ok-foreground/20 bg-ok px-5 py-6 text-center text-ok-foreground">
            <CheckCircle2 className="size-12" strokeWidth={1.75} aria-hidden />
            <div>
              <p className="text-lg font-semibold">Firma enviada</p>
              <p className="num text-sm opacity-90">{signedLabel(signedAt)}</p>
            </div>
            <Button variant="outline" className="h-11 gap-2 border-ok-foreground/30 bg-card px-5 text-foreground" onClick={() => void download()}>
              <FileDown aria-hidden /> Descargar PDF
            </Button>
          </section>
        ) : (
          <p className="px-1 text-sm text-muted-foreground">Revisa el documento completo y firma con el botón de abajo para confirmarlo.</p>
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive-soft p-3 text-center text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="overflow-x-auto rounded-2xl border bg-card p-2 sm:p-4">
          <share.Preview data={view.data} logo={view.logoUrl} firma={preview} signedOn={signedOn} />
        </div>
      </main>

      {/* The next step, always within reach of the thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl gap-2 px-3 py-3 sm:px-4">
          {signed ? (
            <Button variant="outline" className="h-12 flex-1 gap-2 text-base" onClick={() => void download()}>
              <FileDown aria-hidden /> Descargar PDF
            </Button>
          ) : draft ? (
            <>
              <Button variant="outline" className="h-12 gap-2 px-4 text-base" disabled={sending} onClick={() => setOpen(true)}>
                <RotateCcw aria-hidden /> <span className="max-sm:sr-only">Firmar de nuevo</span>
              </Button>
              <Button className="h-12 flex-1 gap-2 text-base" disabled={sending} onClick={() => void confirm()}>
                {sending ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
                Confirmar y enviar firma
              </Button>
            </>
          ) : (
            <Button className="h-12 flex-1 gap-2 text-base" onClick={() => setOpen(true)}>
              <PenTool aria-hidden /> Firmar
            </Button>
          )}
        </div>
      </div>

      <SignatureDialog open={open} onOpenChange={setOpen} onSave={setDraft} title={`Firma de ${view.employeeName}`} />
    </div>
  );
}

/** Same words for a missing link, a bad token and a failed read: the page never says which. */
export function Unavailable({ limited = false }: { limited?: boolean }) {
  return limited ? (
    <Notice icon={Clock} title="Demasiadas solicitudes" text="Espera unos minutos e inténtalo de nuevo." />
  ) : (
    <Notice icon={Lock} title="Enlace no disponible" text="Este enlace no existe o ya no está activo." hint="Pide un nuevo enlace a Recursos Humanos." />
  );
}

/** A link past its hour: said apart from "not available" because the worker can act on it. */
export function Expired() {
  return <Notice icon={Clock} title="Enlace vencido" text="Este enlace de firma duraba 1 hora y ya venció." hint="Pide un nuevo enlace a Recursos Humanos." />;
}

function Notice({ icon: Icon, title, text, hint }: { icon: typeof Clock; title: string; text: string; hint?: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/50 px-4">
      <div className="w-full max-w-sm rounded-2xl border bg-card px-6 py-8 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-7" strokeWidth={1.75} aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-semibold">{title}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{text}</p>
        {hint && <p className="mt-4 rounded-xl bg-muted px-3 py-2.5 text-sm font-medium">{hint}</p>}
      </div>
    </main>
  );
}
