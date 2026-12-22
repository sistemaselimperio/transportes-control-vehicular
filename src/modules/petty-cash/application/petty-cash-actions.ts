"use server";

/**
 * Server actions of the petty-cash ledgers. Each one re-checks that the session user has petty-cash
 * access, parses the form with zod and runs a command scoped to that user.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z, ZodError } from "zod";
import { expireAfterAction } from "@/lib/cache-invalidation";
import { ForbiddenError } from "@/lib/permissions";
import { requirePettyCash } from "@/lib/session";
import { todayInBogota } from "@/modules/shared/domain/dates";
import { createSignedUploadUrl, listFolder, supabaseFileStorage } from "@/modules/documents/infrastructure/supabase-file-storage";
import type { ActionResult } from "@/modules/vehicles/application/vehicle-actions";
import { RuleError } from "@/modules/vehicles/domain/vehicle-rules";
import { importMessage } from "../domain/import-message";
import { ledgerSlug } from "../domain/ledger-slug";
import { openAiInvoiceExtractor } from "../infrastructure/openai-invoice-extractor";
import { pdfLibPages } from "../infrastructure/pdf-lib-pages";
import { pettyCashRepository } from "../infrastructure/petty-cash-repository";
import { createRateLimiter } from "@/lib/rate-limit";
import { efkRepository } from "../infrastructure/efk-repository";
import { createEfkExpenseLink, linkPendingEfksSafely } from "./efk-expense-link";
import { createEfkReconciliation } from "./efk-reconciliation";
import { isAutoLinkEnabled } from "./efk-sync";
import { assignEfkSchema, unlinkEfkSchema } from "./efk-schemas";
import { createInvoiceImport } from "./invoice-import";
import { createPettyCashCommands, PettyCashError, type AttachmentUpload, type LogbookDuplicate } from "./petty-cash-commands";
import { expenseIdSchema, expenseSchema, ledgerIdSchema, ledgerSchema } from "./petty-cash-schemas";

const commands = createPettyCashCommands(pettyCashRepository, supabaseFileStorage);
const invoiceImport = createInvoiceImport(
  pettyCashRepository,
  { ...supabaseFileStorage, createUploadUrl: createSignedUploadUrl, listFolder },
  openAiInvoiceExtractor,
  pdfLibPages,
  // Each import is a paid model call: 20 an hour per user covers a day's invoices and caps a runaway loop.
  createRateLimiter({ windowMs: 60 * 60_000, max: 20 }),
);

const efkReconciliation = createEfkReconciliation(efkRepository);
const efkExpenseLink = createEfkExpenseLink(efkRepository);

/**
 * An expense just saved without an EFK may fit an EFK that arrived before it was complete: link it now so the
 * screen shows it right away. It never fails the save; `run` revalidates the caja pages afterwards.
 */
const linkPendingEfks = (expenseIds: ReadonlyArray<number | null | undefined>) =>
  linkPendingEfksSafely(efkExpenseLink, expenseIds, { autoLink: isAutoLinkEnabled(process.env.SYSCAFE_EFK_AUTOLINK), today: todayInBogota() });

const formValues =(fd: FormData) => Object.fromEntries(fd.entries());

async function run(fn: (userId: string) => Promise<string>): Promise<ActionResult> {
  try {
    const session = await requirePettyCash();
    const message = await fn(session.user.id);
    // The reads are per user and uncached: refresh the screens that show them.
    revalidatePath("/caja", "layout");
    return { ok: true, message };
  } catch (e) {
    if (e instanceof PettyCashError || e instanceof RuleError) return { ok: false, error: e.message };
    if (e instanceof ZodError) {
      return { ok: false, error: e.issues[0]?.message ?? "Revisa los datos ingresados." };
    }
    if (e instanceof ForbiddenError) return { ok: false, error: e.message };
    if (e instanceof Error && e.message === "No autorizado") {
      return { ok: false, error: "Tu sesión expiró. Vuelve a iniciar sesión." };
    }
    console.error("petty cash action failed", e);
    return { ok: false, error: "No se pudo guardar. Intenta de nuevo." };
  }
}

/**
 * The result of saving an expense. `duplicate` comes with `ok: false` and nothing saved: the expense
 * was sent to the logbook, which already holds an entry that may be the same one, and the user must
 * choose whether to link it or create a new one.
 */
export type ExpenseActionResult = ActionResult | { ok: false; error: string; duplicate: LogbookDuplicate };

/** Runs a save that may stop to ask about a possible duplicate in the logbook. */
async function runExpense(fn: (userId: string) => Promise<string | { duplicate: LogbookDuplicate }>): Promise<ExpenseActionResult> {
  let duplicate: LogbookDuplicate | undefined;
  const result = await run(async (userId) => {
    const outcome = await fn(userId);
    if (typeof outcome === "string") return outcome;
    duplicate = outcome.duplicate;
    return "";
  });
  if (result.ok && duplicate) return { ok: false, error: "Ya hay un registro parecido en la bitácora.", duplicate };
  return result;
}

/** The logbook page and the vehicle files cache the entries an expense can create, change or delete. */
const refreshLogbook = () => expireAfterAction({ kind: "logbook" });

/** The optional attachment of the expense form: an empty file input arrives as a zero-byte file. */
async function readUpload(fd: FormData): Promise<AttachmentUpload | null> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return null;
  return { fileName: file.name, mimeType: file.type, data: Buffer.from(await file.arrayBuffer()) };
}

export async function createLedgerAction(fd: FormData): Promise<ActionResult> {
  let createdNumber: number | undefined;
  const result = await run(async (userId) => {
    createdNumber = (await commands.createLedger(userId, ledgerSchema.parse(formValues(fd)))).number;
    return "Planilla creada.";
  });
  // Open the new ledger so the expenses can be added right away; redirect must run outside try/catch.
  if (result.ok && createdNumber !== undefined) redirect(`/caja/${ledgerSlug(createdNumber)}`);
  return result;
}

export async function updateLedgerAction(id: number, fd: FormData): Promise<ActionResult> {
  return run(async (userId) => {
    await commands.updateLedger(userId, ledgerIdSchema.parse(id), ledgerSchema.parse(formValues(fd)));
    return "Planilla actualizada.";
  });
}

export async function deleteLedgerAction(id: number): Promise<ActionResult> {
  return run(async (userId) => {
    await commands.deleteLedger(userId, ledgerIdSchema.parse(id));
    refreshLogbook();
    return "Planilla eliminada.";
  });
}

export async function createExpenseAction(ledgerId: number, fd: FormData): Promise<ExpenseActionResult> {
  return runExpense(async (userId) => {
    const input = expenseSchema.parse(formValues(fd));
    const saved = await commands.addExpense(userId, ledgerIdSchema.parse(ledgerId), input, await readUpload(fd));
    if (saved.duplicate) return { duplicate: saved.duplicate };
    await linkPendingEfks([saved.expenseId]);
    refreshLogbook();
    return "Gasto registrado.";
  });
}

export async function updateExpenseAction(id: number, fd: FormData): Promise<ExpenseActionResult> {
  return runExpense(async (userId) => {
    const input = expenseSchema.parse(formValues(fd));
    const saved = await commands.updateExpense(userId, expenseIdSchema.parse(id), input, {
      upload: await readUpload(fd),
      remove: fd.get("removeAttachment") === "on",
    });
    if (saved.duplicate) return { duplicate: saved.duplicate };
    await linkPendingEfks([saved.expenseId]);
    refreshLogbook();
    return "Gasto actualizado.";
  });
}

export async function deleteExpenseAction(id: number): Promise<ActionResult> {
  return run(async (userId) => {
    await commands.deleteExpense(userId, expenseIdSchema.parse(id));
    refreshLogbook();
    return "Gasto eliminado.";
  });
}

/** Assigns an EFK of SysCafé, chosen by the user, to expenses of their ledgers that have none. */
export async function assignEfkAction(number: string, expenseIds: number[]): Promise<ActionResult> {
  return run(async (userId) => {
    const input = assignEfkSchema.parse({ number, expenseIds });
    await efkReconciliation.assignEfk(userId, input);
    const count = new Set(input.expenseIds).size;
    return count === 1 ? `EFK ${input.number} asignado a 1 gasto.` : `EFK ${input.number} asignado a ${count} gastos.`;
  });
}

/** Releases an expense the SysCafé sync linked to an EFK; the sync does not link that EFK again by itself. */
export async function unlinkEfkAction(expenseId: number): Promise<ActionResult> {
  return run(async (userId) => {
    await efkReconciliation.unlinkEfk(userId, unlinkEfkSchema.parse(expenseId));
    return "EFK desvinculado del gasto.";
  });
}

export type PrepareImportResult = { ok: true; path: string; uploadUrl: string } | { ok: false; error: string };

/** Step 1 of an import from a photo or PDF: a signed URL the browser uploads the file to. */
export async function prepareImportUploadAction(): Promise<PrepareImportResult> {
  try {
    const session = await requirePettyCash();
    return { ok: true, ...(await invoiceImport.prepareUpload(session.user.id)) };
  } catch (e) {
    if (e instanceof ForbiddenError) return { ok: false, error: e.message };
    console.error("petty cash import upload failed", e);
    return { ok: false, error: "No se pudo preparar la carga del archivo. Intenta de nuevo." };
  }
}

/** Step 2: reads the uploaded file with the AI and adds its invoices to the ledger, ready to review. */
export async function importExpensesAction(ledgerId: number, path: string, fileName: string): Promise<ActionResult> {
  return run(async (userId) => {
    const summary = await invoiceImport.importExpenses(userId, ledgerIdSchema.parse(ledgerId), {
      path: z.string().min(1).max(300).parse(path),
      fileName: z.string().max(200).parse(fileName),
    });
    await linkPendingEfks(summary.expenseIds);
    return importMessage(summary);
  });
}
