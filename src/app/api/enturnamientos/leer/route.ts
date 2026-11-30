import { extractRemissionDraft } from "@/modules/turns/application/remission-extractor";
import { turnRouteGuard } from "@/modules/turns/application/route-guard";
import { openAiRemissionExtractor } from "@/modules/turns/infrastructure/openai-remission-extractor";
import { TurnError } from "@/modules/turns/domain/turn-error";

/** A page rendition is a JPEG of at most 1600 px; this is far above what that weighs. */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/**
 * Reads the remission on one page: the body is the page as a sharp JPEG (a rendition made in the browser
 * only for reading, not the stored file). Answers the draft for the review step; nothing is saved.
 */
export async function POST(request: Request) {
  const guard = await turnRouteGuard();
  if ("denied" in guard) return guard.denied;

  const data = Buffer.from(await request.arrayBuffer());
  const isJpeg = data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (!isJpeg || data.length > MAX_IMAGE_BYTES) {
    return Response.json({ error: "La imagen de la remisión no es válida." }, { status: 400 });
  }

  try {
    const draft = await extractRemissionDraft(openAiRemissionExtractor, { mimeType: "image/jpeg", data });
    return Response.json({ draft });
  } catch (e) {
    if (e instanceof TurnError) return Response.json({ error: e.message }, { status: 502 });
    console.error("turns read route failed", e);
    return Response.json({ error: "No se pudo leer la remisión." }, { status: 500 });
  }
}
