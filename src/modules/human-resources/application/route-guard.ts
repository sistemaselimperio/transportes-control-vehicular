import { ForbiddenError } from "@/lib/permissions";
import { requireHumanResources } from "@/lib/session";
import { sniffFileKind } from "@/modules/shared/domain/file-kind";

/** For route handlers: null when the session user has the human-resources flag, else the response to return. */
export async function humanResourcesRouteGuard(): Promise<Response | null> {
  try {
    await requireHumanResources();
    return null;
  } catch (e) {
    if (e instanceof ForbiddenError) return Response.json({ error: "Sin acceso" }, { status: 403 });
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }
}

/**
 * A private file answer: inline, never sniffed by the browser. The type comes from the bytes, not
 * from the path; bytes that are neither a PDF nor an image are only ever downloaded, never rendered.
 */
export function privateFileResponse(data: Buffer, headers: Record<string, string>): Response {
  const mimeType = sniffFileKind(data)?.mimeType;
  return new Response(new Uint8Array(data), {
    headers: {
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
      ...headers,
      "Content-Type": mimeType ?? "application/octet-stream",
      "Content-Length": String(data.length),
      ...(mimeType ? {} : { "Content-Disposition": "attachment" }),
    },
  });
}
