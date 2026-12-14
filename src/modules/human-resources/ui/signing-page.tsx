"use client";

import { CheckCircle2, FileDown, Loader2, PenTool } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { signDocumentAction } from "../application/signing-actions";
import type { SigningView } from "../domain/signing";
import { SignatureDialog } from "./signature-dialog";
import { signableDocFor } from "./special-docs";

/** The page of the link: the document, the signature pad and, once signed, the PDF with the signature. */
export function SigningPage({ token, view }: { token: string; view: SigningView }) {
  const doc = signableDocFor(view.kind);
  const share = doc?.share;
  const [firma, setFirma] = useState<string | null>(view.firma);
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [justSigned, setJustSigned] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!doc || !share) return <Unavailable />;

  const signed = firma !== null;
  const preview = signed ? firma : draft;
  const label = doc.spec.label;

  const confirm = async () => {
    if (!draft) return;
    setSending(true);
    setError(null);
    try {
      const result = await signDocumentAction(token, draft);
      if (result.ok) {
        setFirma(draft);
        setDraft(null);
        setJustSigned(true);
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
      await share.downloadPdf(view.data, view.logoUrl, firma);
    } catch {
      setError("No se pudo generar el PDF.");
    }
  };

  return (
    <main className="min-h-screen bg-background px-3 py-6 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <header className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold tracking-tight first-letter:uppercase">
            {label} de {view.employeeName}
          </h1>
          <p className="text-sm text-muted-foreground">{signed ? "Este documento ya fue firmado." : "Revisa el documento y firma al final para confirmarlo."}</p>
        </header>

        <div className="overflow-x-auto rounded-xl border bg-card p-2 sm:p-4">
          <share.Preview data={view.data} logo={view.logoUrl} firma={preview} />
        </div>

        <div className="flex flex-col items-stretch gap-3 sm:items-center">
          {error && (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-center text-sm text-destructive">
              {error}
            </p>
          )}
          {justSigned && (
            <p role="status" className="flex items-center justify-center gap-2 rounded-lg border bg-muted/40 p-3 text-sm font-medium">
              <CheckCircle2 className="size-5" aria-hidden /> Firma enviada. ¡Gracias!
            </p>
          )}

          {!signed && !draft && (
            <Button className="h-12 gap-2 px-6 text-base" onClick={() => setOpen(true)}>
              <PenTool aria-hidden /> Firmar
            </Button>
          )}

          {!signed && draft && (
            <>
              <Button className="h-12 gap-2 px-6 text-base" disabled={sending} onClick={() => void confirm()}>
                {sending ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
                Confirmar y enviar firma
              </Button>
              <Button variant="ghost" className="h-11" disabled={sending} onClick={() => setOpen(true)}>
                Firmar de nuevo
              </Button>
            </>
          )}

          {signed && (
            <Button variant="outline" className="h-12 gap-2 px-6 text-base" onClick={() => void download()}>
              <FileDown aria-hidden /> Descargar PDF
            </Button>
          )}
        </div>
      </div>

      <SignatureDialog open={open} onOpenChange={setOpen} onSave={setDraft} title={`Firma de ${view.employeeName}`} />
    </main>
  );
}

/** Same words for a missing link, a bad token and a failed read: the page never says which. */
export function Unavailable({ limited = false }: { limited?: boolean }) {
  return <Notice title={limited ? "Demasiadas solicitudes" : "Enlace no disponible"} text={limited ? "Espera unos minutos e inténtalo de nuevo." : "Este enlace no existe o ya no está activo. Pide uno nuevo a quien te lo envió."} />;
}

/** A link past its hour: said apart from "not available" because the worker can act on it. */
export function Expired() {
  return <Notice title="Enlace vencido" text="Este enlace de firma venció (dura 1 hora). Solicita un nuevo enlace a Recursos Humanos." />;
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      </div>
    </main>
  );
}
