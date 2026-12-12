import { humanResourcesRouteGuard, privateFileResponse } from "@/modules/human-resources/application/route-guard";
import { idSchema } from "@/modules/human-resources/application/hr-schemas";
import { logoExtension } from "@/modules/human-resources/domain/company";
import { loadCompanyLogoPath } from "@/modules/human-resources/infrastructure/settings-repository";
import { inlineContentDisposition } from "@/modules/documents/domain/content-disposition";
import { supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";

/** Streams the logo of a company inline. Only users with the human-resources flag can read it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await humanResourcesRouteGuard();
  if (denied) return denied;

  const { id } = await params;
  const companyId = idSchema.safeParse(id);
  if (!companyId.success) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  const path = await loadCompanyLogoPath(companyId.data);
  const data = path ? await supabaseFileStorage.get(path) : null;
  if (!path || !data) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  const ext = logoExtension(path);
  return privateFileResponse(data, { "Content-Disposition": inlineContentDisposition(`logo-${companyId.data}${ext ? `.${ext}` : ""}`) });
}
