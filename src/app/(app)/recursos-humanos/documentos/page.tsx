import type { Metadata } from "next";
import { requireHumanResourcesAccess } from "@/lib/session";
import { getDocumentsView } from "@/modules/human-resources/application/document-queries";
import { DocumentsView } from "@/modules/human-resources/ui/documents-view";

export const metadata: Metadata = { title: "Documentos" };

export default async function Page() {
  await requireHumanResourcesAccess();
  return <DocumentsView view={await getDocumentsView()} />;
}
