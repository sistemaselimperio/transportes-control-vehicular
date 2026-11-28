"use server";

/**
 * Server action of the public pre-operational form. It is open to anyone (no session on purpose),
 * so it trusts nothing: the domain validation runs again here and the critical-failure flag is
 * computed from the answers, never taken from the client.
 */
import { headers } from "next/headers";
import { expireAfterAction } from "@/lib/cache-invalidation";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { insertInspection } from "../infrastructure/inspection-repository";
import { failedCriticalItems, validateInspection, type InspectionErrors } from "../domain/preoperational-inspection";

export type SubmitInspectionResult =
  | { ok: true; failedCritical: { id: string; label: string }[] }
  | { ok: false; errors: InspectionErrors };

// A driver sends a few inspections a day; 30 per 10 minutes per address leaves room for a yard on
// one Wi-Fi and stops a script from flooding the table.
const submissions = createRateLimiter({ windowMs: 10 * 60_000, max: 30 });

export async function submitInspectionAction(input: unknown): Promise<SubmitInspectionResult> {
  if (!submissions.hit(clientIp(await headers()))) {
    return { ok: false, errors: { form: "Se enviaron demasiadas inspecciones. Espera unos minutos e intenta de nuevo." } };
  }
  const validation = validateInspection(input);
  if (!validation.ok) return validation;
  const { value } = validation;

  // Honeypot: a bot fills the hidden field. Answer exactly like a success, but save nothing.
  const honeypot = (input as { website?: unknown }).website;
  const isBot = typeof honeypot === "string" && honeypot.trim() !== "";

  if (!isBot) {
    try {
      const saved = await insertInspection(value);
      if (!saved.ok) return { ok: false, errors: { driverId: "Escribe la cédula." } };
      expireAfterAction({ kind: "inspection" });
    } catch (e) {
      console.error("inspection insert failed", e);
      return { ok: false, errors: { form: "No se pudo guardar la inspección. Intenta de nuevo." } };
    }
  }

  const failedCritical = failedCriticalItems(value.answers).map(({ id, label }) => ({ id, label }));
  return { ok: true, failedCritical };
}
