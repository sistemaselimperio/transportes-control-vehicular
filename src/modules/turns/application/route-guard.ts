import { ForbiddenError } from "@/lib/permissions";
import { requireTurns } from "@/lib/session";
import { sniffFileKind } from "@/modules/shared/domain/file-kind";
import type { TurnActor } from "../domain/turn-rules";
import { turnActorOf } from "./turn-actor";

/** For route handlers: the actor of a session user with a turns flag, else the response to return. */
export async function turnRouteGuard(): Promise<{ actor: TurnActor } | { denied: Response }> {
  try {
    return { actor: turnActorOf(await requireTurns()) };
  } catch (e) {
    if (e instanceof ForbiddenError) return { denied: Response.json({ error: "Sin acceso" }, { status: 403 }) };
    return { denied: Response.json({ error: "No autorizado" }, { status: 401 }) };
  }
}

/**
 * The file answer of a remission: inline, private, never sniffed. The files reach storage straight from
 * the browser, so the type comes from the bytes, not from the path; bytes that are neither a PDF nor an
 * image are only ever downloaded, never rendered.
 */
export function turnFileResponse(data: Buffer, headers: Record<string, string>): Response {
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
