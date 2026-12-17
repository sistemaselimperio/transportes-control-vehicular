"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/page-header";
import { TabBar } from "@/components/app/tab-bar";
import type { DocumentsView as DocumentsData } from "../application/document-queries";
import { DocumentGeneratorPanel } from "./document-generator";
import { DocumentHistoryTab } from "./document-history-tab";
import { DocumentSharedTab } from "./document-shared-tab";
import { DocumentTemplatesTab } from "./document-templates-tab";
import { ShareLinkDialog } from "./share-link-dialog";
import { useDocumentGenerator } from "./use-document-generator";

const flash = (message: string) => void toast.success(message);
const fail = (message: string) => void toast.error(message);

type TabKey = "plantillas" | "historial" | "firmar";

/** Documentos: base documents, the history of generated PDFs and the links shared for signing; the generator opens as a panel. */
export function DocumentsView({ view }: { view: DocumentsData }) {
  const [tab, setTab] = useState<TabKey>("plantillas");
  const [generating, setGenerating] = useState(false);

  const g = useDocumentGenerator({
    employees: view.employees,
    companies: view.companies,
    isleroLogoUrl: view.isleroLogoUrl,
    templates: view.templates,
    flash,
    onError: fail,
    // The PDF is done: close the panel so the confirmation is visible; the history already lists it.
    onGenerated: () => setGenerating(false),
    // The link takes the panel's place; closing it brings the panel back as it was.
    onShared: () => setGenerating(false),
    // Work left open by a reload or a redeploy: show it again where it was.
    onRestored: () => {
      setGenerating(true);
      flash("Se recuperó el documento que estabas haciendo.");
    },
  });

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      flash("Link copiado.");
    } catch {
      fail("No se pudo copiar el link.");
    }
  };

  return (
    <section className="space-y-6">
      <PageHeader title="Documentos" />

      <TabBar
        label="Documentos"
        items={[
          { key: "plantillas" as const, label: "Documentos base", count: view.templates.length },
          { key: "historial" as const, label: "Historial", count: view.history.length },
          { key: "firmar" as const, label: "Para firmar", count: view.shared.length },
        ]}
        active={tab}
        onSelect={setTab}
        idPrefix="documents-tab"
        panelId="documents-panel"
      />

      <div role="tabpanel" id="documents-panel" aria-labelledby={`documents-tab-${tab}`}>
        {tab === "plantillas" && (
          <DocumentTemplatesTab
            templates={view.templates}
            history={view.history}
            shared={view.shared}
            companies={view.companies}
            onUse={(t) => {
              g.use(t);
              setGenerating(true);
            }}
            onDeleted={g.forget}
            onDone={flash}
          />
        )}
        {tab === "historial" && <DocumentHistoryTab history={view.history} companies={view.companies} isleroLogoUrl={view.isleroLogoUrl} onDone={flash} onError={fail} />}
        {tab === "firmar" && <DocumentSharedTab shared={view.shared} companies={view.companies} isleroLogoUrl={view.isleroLogoUrl} onCopy={(url) => void copy(url)} onDone={flash} onError={fail} />}
      </div>

      <DocumentGeneratorPanel open={generating} onOpenChange={setGenerating} g={g} companies={view.companies} />
      <ShareLinkDialog
        link={g.shareLink}
        onClose={() => {
          g.closeShareLink();
          setGenerating(true);
        }}
        onCopy={(url) => void copy(url)}
      />
    </section>
  );
}
