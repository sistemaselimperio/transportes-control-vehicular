/** Zod schemas for what the cotero-payment actions receive from the browser. */
import { z } from "zod";
import { dateField } from "@/modules/vehicles/application/vehicle-action-schemas";
import { parseCop } from "../domain/parse-values";
import { isProofPath, isReceiptFilePath } from "../domain/receipt-files";
import { PAY_UNITS, RECEIPT_PAY_UNITS } from "../domain/pay-unit";
import { PAYMENT_METHODS } from "../domain/settlement-rules";

const text = (max: number, label: string) =>
  z.string().max(max, `${label} es demasiado largo.`).default("");

/** A checkbox: FormData sends "true"/"false" (or leaves it out), the batch sends a boolean. */
const flag = z
  .union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")])
  .default(false);

/** The text fields of a receipt, as typed or read by the AI. Validation of their content is `parseDraft`'s. */
export const receiptDraftSchema = z.object({
  receiptNumber: text(30, "El número de recibo"),
  date: text(10, "La fecha"),
  destination: text(200, "El destino"),
  remissions: text(300, "Las remisiones"),
  tons: text(30, "Las toneladas"),
  bags: text(30, "Los bultos"),
  payUnit: z.enum(RECEIPT_PAY_UNITS).default("ton"),
  vehiclePlate: text(20, "La placa"),
  trailerPlate: text(20, "La placa del trailer"),
  coteroName: text(120, "El nombre del cotero"),
  coteroDocument: text(30, "La cédula"),
  driverName: text(120, "El nombre del conductor"),
  amount: text(30, "La liquidación"),
  privateVehicle: flag,
});

const FILE_INVALID = "El archivo del recibo no es válido. Súbelo de nuevo.";

/** A draft of the batch to save, with where its original file lives. */
export const receiptBatchItemSchema = receiptDraftSchema.extend({
  filePath: z
    .string()
    .nullable()
    .default(null)
    .refine((v) => v === null || isReceiptFilePath(v), FILE_INVALID),
  pageNumber: z.number().int().min(1).max(500).nullable().default(null),
});

export const MAX_BATCH = 100;

export const receiptBatchSchema = z
  .array(receiptBatchItemSchema, "Los recibos no son válidos.")
  .min(1, "Agrega al menos un recibo.")
  .max(MAX_BATCH, `Se pueden guardar hasta ${MAX_BATCH} recibos a la vez.`);

export type ReceiptBatchItem = z.infer<typeof receiptBatchItemSchema>;

export const idSchema = z.number().int().positive();

const PRICE_INVALID = "Ingresa el valor por tonelada en pesos.";

export const tariffSchema = z.object({
  validFrom: dateField("La fecha desde la que rige"),
  pricePerTon: z
    .string(PRICE_INVALID)
    .default("")
    .transform((v) => parseCop(v))
    .refine((v): v is number => v !== null, PRICE_INVALID)
    .transform((v) => v as number),
});

export type TariffInput = z.infer<typeof tariffSchema>;

const BAG_PRICE_INVALID = "Ingresa el valor por bulto en pesos.";

export const bagTariffSchema = z.object({
  validFrom: dateField("La fecha desde la que rige"),
  pricePerBag: z
    .string(BAG_PRICE_INVALID)
    .default("")
    .transform((v) => parseCop(v))
    .refine((v): v is number => v !== null, BAG_PRICE_INVALID)
    .transform((v) => v as number),
});

export type BagTariffInput = z.infer<typeof bagTariffSchema>;

/** What a cotero is paid by; the name and cédula are only used when the cotero has no profile yet. */
export const coteroPayUnitSchema = z.object({
  coteroKey: z.string().min(1, "Elige el cotero.").max(200),
  name: z.string().min(1, "Falta el nombre del cotero.").max(120),
  document: z.string().max(30).default(""),
  payUnit: z.enum(PAY_UNITS, "Elige cómo cobra el cotero."),
});

export type CoteroPayUnitInput = z.infer<typeof coteroPayUnitSchema>;

const paymentMethod = z.enum(PAYMENT_METHODS, "Elige cómo se paga.");

/** Blank text means "not provided". */
const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .default("")
    .transform((v) => v.trim())
    .transform((v) => (v === "" ? null : v));

const proofPath = z
  .string()
  .nullable()
  .default(null)
  .refine((v) => v === null || isProofPath(v), "El comprobante no es válido. Súbelo de nuevo.");

/** A settlement is created already paid: it carries the payment (date, method, optional proof). */
export const settlementSchema = z.object({
  coteroKey: z.string().min(1, "Elige el cotero.").max(200),
  receiptIds: z
    .array(idSchema, "Los recibos no son válidos.")
    .min(1, "Elige al menos un recibo.")
    .max(500)
    .transform((ids) => [...new Set(ids)]),
  document: z.string().max(30).default(""),
  paymentMethod,
  paymentAccount: optionalText(100),
  paidAt: dateField("La fecha de pago"),
  proofPath,
});

export type SettlementInput = z.infer<typeof settlementSchema>;

export const paySchema = z.object({
  paidAt: dateField("La fecha de pago"),
  paymentMethod,
  proofPath,
});

export type PayInput = z.infer<typeof paySchema>;

export const uploadRequestSchema = z
  .array(
    z.object({
      kind: z.enum(["receipt", "proof"]),
      mimeType: z.string().max(100),
      size: z.number().int().min(0),
    }),
  )
  .min(1)
  .max(30);

export type UploadRequest = z.infer<typeof uploadRequestSchema>[number];

export const pathListSchema = z.array(z.string().max(200)).max(60);
export const numberListSchema = z.array(z.string().max(60)).max(MAX_BATCH);
