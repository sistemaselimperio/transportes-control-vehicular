import type { RemissionDraft } from "../application/remission-extractor";

/** Uploads straight to storage: a scanned PDF is bigger than a server-action body may be. */
export async function uploadToStorage(uploadUrl: string, file: File): Promise<boolean> {
  const body = new FormData();
  body.append("cacheControl", "3600");
  body.append("", file);
  const res = await fetch(uploadUrl, { method: "PUT", body, headers: { "x-upsert": "false" } });
  return res.ok;
}

/** Sends the first page of the remission to the reader; nothing is saved by this call. */
export async function readRemission(blob: Blob): Promise<{ ok: true; draft: RemissionDraft } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/enturnamientos/leer", { method: "POST", body: blob, headers: { "Content-Type": "image/jpeg" } });
    const data = (await res.json().catch(() => null)) as { draft?: RemissionDraft; error?: string } | null;
    if (!res.ok || !data?.draft) return { ok: false, error: data?.error ?? "No se pudo leer la remisión." };
    return { ok: true, draft: data.draft };
  } catch {
    return { ok: false, error: "No se pudo leer la remisión." };
  }
}
