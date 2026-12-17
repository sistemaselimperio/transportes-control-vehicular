import { z } from "zod";
import { canViewSection, ForbiddenError, parseRole } from "@/lib/permissions";
import { requireSession } from "@/lib/session";
import { inlineContentDisposition } from "@/modules/documents/domain/content-disposition";
import { supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";
import { findPettyCashAttachmentOfService } from "@/modules/logbook/infrastructure/logbook-repository";

/**
 * Streams the invoice of the petty-cash expense a maintenance service was sent from. It is the only
 * door from the logbook to petty-cash files: it serves the attachment of the linked expense and
 * nothing else, to anyone who can see the logbook (the petty-cash route stays for its owner).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  let session;
  try {
    session = await requireSession();
  } catch {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }
  if (!canViewSection(parseRole(session.user.role), "logbook")) {
    return Response.json({ error: new ForbiddenError().message }, { status: 403 });
  }

  const { id } = await params;
  const serviceId = z.coerce.number().int().positive().safeParse(id);
  if (!serviceId.success) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  const meta = await findPettyCashAttachmentOfService(serviceId.data);
  const data = meta ? await supabaseFileStorage.get(meta.path) : null;
  if (!meta || !data) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": meta.mimeType,
      "Content-Length": String(data.length),
      "Content-Disposition": inlineContentDisposition(meta.name),
      // Behind the session and replaceable from the expense: never share or reuse it blindly.
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
