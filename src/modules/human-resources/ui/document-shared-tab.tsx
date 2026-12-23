"use client";

import { Copy, FileDown, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ActionMenu, type ActionMenuItem } from "@/modules/petty-cash/ui/action-menu";
import { ConfirmDeleteDialog } from "@/modules/petty-cash/ui/confirm-delete-dialog";
import { formatDisplayDate } from "@/modules/shared/domain/dates";
import { deleteSharedDocumentAction, getSharedSignatureAction, renewSharedDocumentAction } from "../application/document-actions";
import type { SharedDocumentView } from "../application/document-queries";
import { filterShared, sharedPrimaryAction, sharedState, type SharedFilter, type SharedState } from "../domain/document-lists";
import { specLogoPath } from "../domain/document-kinds";
import { logoPathOfRef, parseSnapshot } from "../domain/history-snapshot";
import type { DocumentCompany } from "../domain/document-types";
import type { LiquidacionCalc } from "../domain/liquidation";
import { isEditableShared, liquidationInputFromShared, signingPath } from "../domain/shared-document";
import { DocumentRowList, ListSearch, ROW_CHIP, type DocumentRow } from "./document-row-list";
import { SharedLiquidationEditor } from "./shared-liquidation-editor";
import { signableDocFor } from "./special-docs";

const FILTERS: ReadonlyArray<{ key: SharedFilter; label: string }> = [
  { key: "pendientes", label: "Pendientes" },
  { key: "firmadas", label: "Firmadas" },
  { key: "todas", label: "Todas" },
];

const EMPTY: Record<SharedFilter, string> = {
  pendientes: "No hay documentos pendientes de firma.",
  firmadas: "Aún no hay documentos firmados.",
  todas: "Ningún documento coincide con la búsqueda.",
};

const kindLabel = (kind: string) => signableDocFor(kind)?.spec.label ?? kind;

function StateChip({ state, signedAt }: { state: SharedState; signedAt: string | null }) {
  if (state === "signed") return <span className={cn(ROW_CHIP, "bg-ok text-ok-foreground")}>Firmada{signedAt ? ` · ${formatDisplayDate(signedAt)}` : ""}</span>;
  if (state === "expired") return <span className={cn(ROW_CHIP, "bg-destructive-soft text-destructive")}>Vencido</span>;
  return <span className={ROW_CHIP}>Pendiente</span>;
}

/** "Para firmar": the links shared with workers and their state; the visible button follows the state (copy, renew, download). */
export function DocumentSharedTab({
  shared,
  companies,
  isleroLogoUrl,
  onCopy,
  onDone,
  onError,
}: {
  shared: readonly SharedDocumentView[];
  companies: readonly DocumentCompany[];
  isleroLogoUrl: string | null;
  onCopy: (url: string) => void;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<SharedFilter>("pendientes");
  const [editing, setEditing] = useState<SharedDocumentView | null>(null);
  const [deleting, setDeleting] = useState<SharedDocumentView | null>(null);
  const [renewing, startRenew] = useTransition();

  const linkOf = (s: SharedDocumentView) => `${window.location.origin}${signingPath(s.token)}`;

  const download = async (s: SharedDocumentView) => {
    try {
      const ui = signableDocFor(s.kind);
      if (!ui?.share) throw new Error(`Tipo de documento desconocido: ${s.kind}`);
      // Links shared before some fields existed get their defaults, as the editor does.
      const data = s.kind === "liquidacion" ? { input: liquidationInputFromShared(s.data), calc: s.data.calc as LiquidacionCalc } : s.data;
      const own = specLogoPath(s.kind, (data as { input: unknown }).input, { companies, isleroLogoPath: isleroLogoUrl });
      const logo = own === undefined ? logoPathOfRef(parseSnapshot(s.data)?.logoRef ?? null, companies, isleroLogoUrl) : own;
      let firma: string | null = null;
      if (s.signedAt) {
        const result = await getSharedSignatureAction(s.id);
        if (!result.ok) throw new Error(result.error);
        firma = result.value.firma;
      }
      await ui.share.downloadPdf(data, logo, firma, s.signedAt);
    } catch {
      onError("No se pudo generar el PDF.");
    }
  };

  /** Another hour with the same token; the renewed link goes straight to the clipboard. */
  const renew = (s: SharedDocumentView) =>
    startRenew(async () => {
      const result = await renewSharedDocumentAction(s.id);
      if (!result.ok) return onError(result.error);
      try {
        await navigator.clipboard.writeText(linkOf(s));
        onDone("Link renovado por 1 hora y copiado.");
      } catch {
        onDone(result.message);
      }
    });

  const rows: DocumentRow[] = filterShared(shared, filter, term, kindLabel).map((s) => {
    const state = sharedState(s);
    const action = sharedPrimaryAction(state);
    const items: ActionMenuItem[] = [
      ...(action !== "download" ? [{ label: "Descargar PDF", icon: FileDown, onSelect: () => void download(s) }] : []),
      ...(isEditableShared({ kind: s.kind, signedAt: s.signedAt }) ? [{ label: "Editar", icon: Pencil, onSelect: () => setEditing(s) }] : []),
      { label: "Eliminar", icon: Trash2, onSelect: () => setDeleting(s), destructive: true },
    ];
    const button = { size: "sm", variant: "outline", className: "h-10 gap-1.5 px-3 md:h-8" } as const;
    return {
      id: s.id,
      title: s.employeeName,
      upper: true,
      cells: [kindLabel(s.kind), <StateChip key="state" state={state} signedAt={s.signedAt} />, formatDisplayDate(s.createdAt)],
      card: { subtitle: kindLabel(s.kind), status: <StateChip state={state} signedAt={s.signedAt} />, chips: [<span key="d" className={`${ROW_CHIP} num`}>{formatDisplayDate(s.createdAt)}</span>] },
      primary:
        action === "copy" ? (
          <Button type="button" {...button} onClick={() => onCopy(linkOf(s))}>
            <Copy aria-hidden /> Copiar link
          </Button>
        ) : action === "renew" ? (
          <Button type="button" {...button} disabled={renewing} onClick={() => renew(s)}>
            <RefreshCw aria-hidden /> Renovar
          </Button>
        ) : (
          <Button type="button" {...button} onClick={() => void download(s)}>
            <FileDown aria-hidden /> Descargar
          </Button>
        ),
      menu: <ActionMenu label={`Acciones de ${s.employeeName}`} items={items} />,
    };
  });

  if (shared.length === 0) {
    return <div className="panel p-8 text-center text-sm text-muted-foreground">Aún no has compartido documentos para firmar.</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <ListSearch value={term} onChange={setTerm} label="Buscar documento para firmar" placeholder="Buscar por empleado o tipo" className="min-w-0 flex-1 sm:max-w-md" />
        <div role="group" aria-label="Estado" className="flex gap-1.5">
          {FILTERS.map((f) => (
            <Button key={f.key} type="button" variant={filter === f.key ? "secondary" : "outline"} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)} className="h-11 px-4 md:h-10">
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      <DocumentRowList
        caption="Documentos para firmar"
        titleLabel="Empleado"
        columns={[{ label: "Tipo", clip: "max-w-64" }, { label: "Estado" }, { label: "Compartida", num: true, hide: "max-[1199px]:hidden" }]}
        rows={rows}
        empty={EMPTY[filter]}
      />

      <SharedLiquidationEditor shared={editing} companies={companies} isleroLogoUrl={isleroLogoUrl} onClose={() => setEditing(null)} onDone={onDone} />
      <ConfirmDeleteDialog
        open={deleting !== null}
        title="Eliminar documento compartido"
        description={deleting?.employeeName}
        warning="El link dejará de funcionar y se perderá la firma guardada."
        action={() => deleteSharedDocumentAction(deleting!.id)}
        onClose={() => setDeleting(null)}
        onDone={onDone}
      />
    </div>
  );
}
