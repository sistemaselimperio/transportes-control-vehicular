"use server";

/** Server action of the public signing page (no session on purpose; see `signing-commands`). */
import { headers } from "next/headers";
import { clientIp } from "@/lib/rate-limit";
import { createSigningCommands, type SignResult } from "./signing-commands";
import { signingRepository } from "../infrastructure/signing-repository";
import { signingAttempts } from "./signing-limits";

const commands = createSigningCommands({ ports: signingRepository });

export type SignDocumentResult = SignResult | { ok: false; reason: "rate_limited" | "failed" };

export async function signDocumentAction(token: string, firma: string): Promise<SignDocumentResult> {
  if (!signingAttempts.hit(clientIp(await headers()))) return { ok: false, reason: "rate_limited" };
  try {
    return await commands.sign(token, firma);
  } catch (e) {
    console.error("signing failed", e instanceof Error ? e.message : "unknown error");
    return { ok: false, reason: "failed" };
  }
}
