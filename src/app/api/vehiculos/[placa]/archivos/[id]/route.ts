import { z } from "zod";
import { canViewSection, ForbiddenError, parseRole } from "@/lib/permissions";
import { requireSession } from "@/lib/session";
import { createVehicleFileCommands } from "@/modules/documents/application/vehicle-file-commands";
import { inlineContentDisposition } from "@/modules/documents/domain/content-disposition";
import { supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";
import { vehicleFileRepository } from "@/modules/documents/infrastructure/vehicle-file-repository";
import { normalizePlate } from "@/modules/vehicles/domain/plate";

const commands = createVehicleFileCommands(vehicleFileRepository, supabaseFileStorage);

/** Streams a vehicle's file inline. The proxy only checks the cookie, so the session is re-checked here. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ placa: string; id: string }> },
) {
  let session;
  try {
    session = await requireSession();
  } catch {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }
  // Same gate as the vehicle page that links here: a role without the fleet section gets nothing.
  if (!canViewSection(parseRole(session.user.role), "fleet")) {
    return Response.json({ error: new ForbiddenError().message }, { status: 403 });
  }

  const { placa, id } = await params;
  let plate: string;
  try {
    plate = normalizePlate(decodeURIComponent(placa));
  } catch {
    return Response.json({ error: "Archivo no encontrado" }, { status: 404 });
  }
  if (!z.uuid().safeParse(id).success) {
    return Response.json({ error: "Archivo no encontrado" }, { status: 404 });
  }

  const file = await commands.getVehicleFile(plate, id);
  if (!file) return Response.json({ error: "Archivo no encontrado" }, { status: 404 });

  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.data.length),
      "Content-Disposition": inlineContentDisposition(file.fileName),
      // The bytes behind an id never change, but a deleted file must stop opening, and a year-long
      // cache kept it readable on that browser; a few minutes still spares repeated downloads.
      // `private`: the route is behind the session.
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
