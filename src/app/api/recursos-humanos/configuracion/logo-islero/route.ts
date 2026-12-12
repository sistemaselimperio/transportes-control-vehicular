import { humanResourcesRouteGuard, privateFileResponse } from "@/modules/human-resources/application/route-guard";
import { logoExtension } from "@/modules/human-resources/domain/company";
import { loadIsleroLogo } from "@/modules/human-resources/infrastructure/settings-repository";
import { inlineContentDisposition } from "@/modules/documents/domain/content-disposition";
import { supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";

/** Streams the islero (service station) logo inline. Only users with the human-resources flag can read it. */
export async function GET() {
  const denied = await humanResourcesRouteGuard();
  if (denied) return denied;

  const logo = await loadIsleroLogo();
  const data = logo ? await supabaseFileStorage.get(logo.path) : null;
  if (!logo || !data) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  const ext = logoExtension(logo.path);
  return privateFileResponse(data, { "Content-Disposition": inlineContentDisposition(`logo-islero${ext ? `.${ext}` : ""}`) });
}
