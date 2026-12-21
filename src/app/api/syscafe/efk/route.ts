import { revalidatePath } from "next/cache";
import { bearerMatches } from "@/lib/bearer-auth";
import { createEfkSync, isAutoLinkEnabled } from "@/modules/petty-cash/application/efk-sync";
import { efkSyncBodySchema } from "@/modules/petty-cash/application/efk-schemas";
import { efkRepository } from "@/modules/petty-cash/infrastructure/efk-repository";
import { todayInBogota } from "@/modules/shared/domain/dates";

const sync = createEfkSync(efkRepository);

/** The 500 headers of the schema are far below this; it only stops a runaway body from being buffered. */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/**
 * Machine-to-machine: the local SysCafé agent posts the EFK headers. No session: the request carries
 * `Authorization: Bearer <SYSCAFE_SYNC_API_KEY>`. Stores them and links the ones that match expenses.
 */
export async function POST(request: Request) {
  const key = process.env.SYSCAFE_SYNC_API_KEY;
  if (!key) return Response.json({ error: "La sincronización con SysCafé no está configurada." }, { status: 503 });
  if (!bearerMatches(request.headers.get("authorization"), key)) {
    return Response.json({ error: "No autorizado." }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return Response.json({ error: "El cuerpo es demasiado grande." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "El cuerpo no es JSON válido." }, { status: 400 });
  }
  const parsed = efkSyncBodySchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json({ error: `Datos no válidos: ${issue?.path.join(".") ?? ""} ${issue?.message ?? ""}`.trim() }, { status: 400 });
  }

  try {
    const result = await sync.syncEfks(parsed.data.efks, {
      autoLink: isAutoLinkEnabled(process.env.SYSCAFE_EFK_AUTOLINK),
      today: todayInBogota(),
    });
    // The caja pages read the expenses live and per user (nothing cached by tag): refresh their render.
    if (result.upserted > 0 || result.linked > 0 || result.unlinked > 0) revalidatePath("/caja", "layout");
    return Response.json(result);
  } catch (e) {
    console.error("syscafe efk sync failed", e);
    return Response.json({ error: "No se pudo sincronizar los EFK." }, { status: 500 });
  }
}
