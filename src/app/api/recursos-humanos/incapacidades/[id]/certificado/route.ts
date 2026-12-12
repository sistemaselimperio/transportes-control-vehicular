import { humanResourcesRouteGuard, privateFileResponse } from "@/modules/human-resources/application/route-guard";
import { idSchema } from "@/modules/human-resources/application/hr-schemas";
import { findCertificatePath } from "@/modules/human-resources/infrastructure/novelty-repository";
import { inlineContentDisposition } from "@/modules/documents/domain/content-disposition";
import { supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";

/** Streams the certificate of an incapacity inline. Only users with the human-resources flag can read it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await humanResourcesRouteGuard();
  if (denied) return denied;

  const { id } = await params;
  const incapacityId = idSchema.safeParse(id);
  if (!incapacityId.success) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  const path = await findCertificatePath(incapacityId.data);
  const data = path ? await supabaseFileStorage.get(path) : null;
  if (!path || !data) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  const dot = path.lastIndexOf(".");
  return privateFileResponse(data, { "Content-Disposition": inlineContentDisposition(`certificado-${incapacityId.data}${dot > path.lastIndexOf("/") ? path.slice(dot) : ""}`) });
}
