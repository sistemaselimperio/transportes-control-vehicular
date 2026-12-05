import { z } from "zod";
import { ForbiddenError } from "@/lib/permissions";
import { createTurnCommands } from "@/modules/turns/application/turn-commands";
import { turnFileResponse, turnRouteGuard } from "@/modules/turns/application/route-guard";
import { turnRepository } from "@/modules/turns/infrastructure/turn-repository";
import { inlineContentDisposition } from "@/modules/documents/domain/content-disposition";
import { supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";

const commands = createTurnCommands(turnRepository);

/** Streams the remission file of a stop inline. Only the admins of the turns and the user who uploaded it can read it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await turnRouteGuard();
  if ("denied" in guard) return guard.denied;

  const { id } = await params;
  const stopId = z.coerce.number().int().positive().safeParse(id);
  if (!stopId.success) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  let path: string | null;
  try {
    path = await commands.fileOf(guard.actor, stopId.data);
  } catch (e) {
    if (e instanceof ForbiddenError) return Response.json({ error: "Sin acceso" }, { status: 403 });
    throw e;
  }
  const data = path ? await supabaseFileStorage.get(path) : null;
  if (!path || !data) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  return turnFileResponse(data, {
    "Content-Disposition": inlineContentDisposition(`remision-parada-${stopId.data}${path.slice(path.lastIndexOf("."))}`),
  });
}
