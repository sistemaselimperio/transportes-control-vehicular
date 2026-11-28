import { ForbiddenError } from "@/lib/permissions";
import { requireCoteroPayments } from "@/lib/session";
import { sniffFileKind } from "@/modules/shared/domain/file-kind";

/** For route handlers: null when the session user has the cotero-payments flag, else the response to return. */
export async function coteroRouteGuard(): Promise<Response | null> {
  try {
    await requireCoteroPayments();
    return null;
  } catch (e) {
    if (e instanceof ForbiddenError) return Response.json({ error: "Sin acceso" }, { status: 403 });
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }
}

/**
 * The file answer shared by the receipt and proof routes: inline, private, never sniffed. The files
 * reach storage straight from the browser, so the type comes from the bytes, not from the path; bytes
 * that are neither a PDF nor an image are only ever downloaded, never rendered.
 */
export function fileResponse(data: Buffer, headers: Record<string, string>): Response {
  const mimeType = sniffFileKind(data)?.mimeType;
  return new Response(new Uint8Array(data), {
    headers: {
      // Behind the session: never share or reuse it blindly.
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
      ...headers,
      "Content-Type": mimeType ?? "application/octet-stream",
      "Content-Length": String(data.length),
      ...(mimeType ? {} : { "Content-Disposition": "attachment" }),
    },
  });
}
