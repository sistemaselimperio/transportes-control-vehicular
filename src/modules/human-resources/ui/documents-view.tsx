"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { FlashMessage, useFlashMessage } from "@/components/app/flash-message";
import { PageHeader } from "@/components/app/page-header";
import { TabBar } from "@/components/app/tab-bar";
import { Button } from "@/components/ui/button";
import type { DocumentsView as DocumentsData } from "../application/document-queries";
import { DocumentGenerator } from "./document-generator";
import { DocumentHistoryTab } from "./document-history-tab";
import { DocumentSharedTab } from "./document-shared-tab";
import { DocumentTemplatesTab } from "./document-templates-tab";
import { HrSectionNav } from "./hr-section-nav";
import { ShareLinkDialog } from "./share-link-dialog";
import { useDocumentGenerator } from "./use-document-generator";

type TabKey = "plantillas" | "generar" | "historial" | "firmar";

/** Documentos: base documents, PDF generation (text and special documents), history and links shared for signing. */
export function DocumentsView({ view }: { view: DocumentsData }) {
  const { message, flash } = useFlashMessage();
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("plantillas");
  const [creating, setCreating] = useState(false);

  const fail = (text: string) => {
    setError(text);
    window.setTimeout(() => setError(null), 6000);
  };

  const g = useDocumentGenerator({
    employees: view.employees,
    companies: view.companies,
    isleroLogoUrl: view.isleroLogoUrl,
    templates: view.templates,
    flash,
    onError: fail,
    onGenerated: () => setTab("historial"),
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
      <HrSectionNav current="/recursos-humanos/documentos" />
      <PageHeader
        title="Documentos"
        description="Genera contratos, cartas, liquidaciones y otros documentos en PDF a partir de los datos del empleado."
        actions={
          <Button type="button" className="h-11 gap-2 px-4 md:h-10" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> Crear nuevo documento
          </Button>
        }
      />

      {error && (
        <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <TabBar
        label="Documentos"
        items={[
          { key: "plantillas" as const, label: "Documentos base", count: view.templates.length },
          { key: "generar" as const, label: "Generar PDF" },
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
            companies={view.companies}
            creating={creating}
            onCloseCreate={() => setCreating(false)}
            onUse={(t) => {
              g.use(t);
              setTab("generar");
            }}
            onDeleted={g.forget}
            onDone={flash}
          />
        )}
        {tab === "generar" && <DocumentGenerator g={g} companies={view.companies} />}
        {tab === "historial" && <DocumentHistoryTab history={view.history} onDone={flash} onError={fail} />}
        {tab === "firmar" && <DocumentSharedTab shared={view.shared} companies={view.companies} isleroLogoUrl={view.isleroLogoUrl} onCopy={(url) => void copy(url)} onDone={flash} onError={fail} />}
      </div>

      <ShareLinkDialog link={g.shareLink} onClose={g.closeShareLink} onCopy={(url) => void copy(url)} />
      <FlashMessage message={message} />
    </section>
  );
}
