/** Zod schemas of the documents page: the template form and the inputs of the documents shared for signing. */
import { z } from "zod";
import { DOC_CATEGORIES, LEGACY_CATEGORY_LABELS } from "../domain/document-text";
import type { ContractNoticeInput } from "../domain/contract-notice";
import type { DriverContractInput } from "../domain/driver-contract";
import { GENDERS } from "../domain/employee";
import { SPECIAL_DOCUMENT_SPECS, type SignableKind } from "../domain/document-kinds";
import type { DescuentoVacacionesInput } from "../domain/vacation-discount";
import type { DiasNoLaboradosInput } from "../domain/unworked-days";
import { DOTACION_ITEMS, type DotacionInput } from "../domain/equipment-delivery";
import type { LiquidacionInput } from "../domain/liquidation";
import type { NominaInput } from "../domain/payroll-slip";

const trimmed = z
  .string()
  .default("")
  .transform((v) => v.trim());

const KNOWN_CATEGORIES = new Set([...DOC_CATEGORIES.map((c) => c.value), ...Object.keys(LEGACY_CATEGORY_LABELS), "general"]);

/** What `TemplateDialog` of the legacy app asked for: name and body are mandatory, the company is optional. */
export const templateSchema = z
  .object({
    name: trimmed.pipe(z.string().max(160, "El nombre es demasiado largo.")),
    category: z.string().refine((v) => KNOWN_CATEGORIES.has(v), "Elige el tipo de documento."),
    companyId: z
      .string()
      .default("")
      .transform((v) => (v === "" ? null : v))
      .pipe(z.uuid("Elige una empresa válida.").nullable()),
    body: z.string().max(100_000, "El contenido es demasiado largo."),
  })
  .refine((v) => v.name !== "" && v.body.trim() !== "", "El nombre y el contenido son obligatorios.");

export type TemplateValues = z.infer<typeof templateSchema>;

const SPECIAL_KEYS = new Set(SPECIAL_DOCUMENT_SPECS.map((s) => s.key));
const MAX_SNAPSHOT_CHARS = 200_000;

/** The text of a generated document plus the snapshot that rebuilds its PDF, saved to the history. */
export const generatedDocumentSchema = z.object({
  templateId: z.uuid(),
  employeeId: z.uuid(),
  content: z.string().min(1).max(200_000),
  kind: z
    .string()
    .refine((k) => SPECIAL_KEYS.has(k), "Documento especial no válido.")
    .nullish(),
  data: z
    .object({ input: z.unknown().optional(), logoRef: z.string().max(64).nullable() })
    .refine((d) => JSON.stringify(d).length <= MAX_SNAPSHOT_CHARS, "El documento es demasiado grande para el historial.")
    .nullish(),
});

/* ------------------------------------------------ inputs of the signable documents */

const text = z.string().max(400);
const isoOrEmpty = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Fecha no válida.");
const amount = z.number().finite();

const liquidationInputSchema = z.object({
  ciudad: text,
  fecha: isoOrEmpty,
  nombre: text,
  cedula: text,
  cargo: text,
  empresaId: z.uuid().nullable(),
  // Only on liquidations shared before the company was chosen by id.
  dependenciaKey: z.string().max(40).optional(),
  dependencia: text,
  fechaIngreso: isoOrEmpty,
  fechaHasta: isoOrEmpty,
  diasServicio: amount,
  salario: amount,
  auxilio: amount,
  diasCesantias: amount,
  diasIntereses: amount,
  diasPrima: amount,
  diasVacaciones: amount,
  divCesantias: amount,
  divIntereses: amount,
  divPrima: amount,
  divVacaciones: amount,
  tasaIntereses: amount,
  valorCesantias: amount.nullable(),
  observaciones: z.string().max(4000).optional(),
});

const nominaInputSchema = z.object({
  nombre: text,
  cedula: text,
  expedicion: text,
  fechaIngreso: isoOrEmpty,
  mes: z.number().int().min(0).max(11),
  anio: z.number().int(),
  salario: amount,
  auxilio: amount,
  dias: amount,
  tasaSalud: amount,
  tasaPension: amount,
  otrasDeducciones: amount,
});

const ITEM_KEYS = new Set(DOTACION_ITEMS.map((i) => i.key));

const dotacionInputSchema = z.object({
  fecha: isoOrEmpty,
  nombre: text,
  cedula: text,
  cargo: text,
  proceso: text,
  empresaId: z.uuid().nullable(),
  entregados: z.array(z.string().refine((k) => ITEM_KEYS.has(k), "Elemento de dotación no válido.")).max(ITEM_KEYS.size),
});

const descuentoVacacionesInputSchema = z.object({
  fecha: isoOrEmpty,
  empresaId: z.uuid().nullable(),
  empleador: text,
  empleadorNit: text,
  empresaNombre: text,
  direccion: text,
  ciudad: text.optional(),
  nombre: text,
  cedula: text,
  cedulaLugar: text,
  desde: isoOrEmpty,
  hasta: isoOrEmpty,
  dias: text,
});

const diasNoLaboradosInputSchema = z.object({
  fecha: isoOrEmpty,
  empresaId: z.uuid().nullable(),
  empleador: text,
  empleadorNit: text,
  empresaNombre: text,
  direccion: text.optional(),
  ciudad: text.optional(),
  nombre: text,
  cedula: text,
  cedulaLugar: text,
  desde: isoOrEmpty,
  hasta: isoOrEmpty,
  quincena: z.enum(["primera", "segunda", ""]),
  quincenaMes: z.string().regex(/^(\d{1,2})?$/),
});

const contractNoticeInputSchema = z.object({
  fecha: isoOrEmpty,
  ciudad: text,
  empresaId: z.uuid().nullable(),
  empresaNombre: text,
  empresaNit: text,
  genero: z.enum(GENDERS).nullable().optional(),
  nombre: text,
  cedula: text,
  fechaVencimiento: isoOrEmpty,
});

const driverContractInputSchema = z.object({
  ciudad: text,
  fechaInicio: isoOrEmpty,
  empresaId: z.uuid().nullable(),
  empresaNombre: text,
  empresaNit: text,
  genero: z.enum(GENDERS).nullable().optional(),
  nombre: text,
  cedula: text,
  cedulaLugar: text,
  direccion: text,
  lugarTrabajo: text,
  municipio: text,
  cargo: text,
  salario: text,
  tipoCuenta: text,
  cuenta: text,
  banco: text,
});

export type ShareInput = LiquidacionInput | NominaInput | DotacionInput | DescuentoVacacionesInput | DiasNoLaboradosInput | ContractNoticeInput | DriverContractInput;

const SHARE_SCHEMAS: Record<SignableKind, z.ZodType<ShareInput>> = {
  liquidacion: liquidationInputSchema as z.ZodType<ShareInput>,
  nomina: nominaInputSchema as z.ZodType<ShareInput>,
  dotacion: dotacionInputSchema as z.ZodType<ShareInput>,
  descuento_vacaciones: descuentoVacacionesInputSchema as z.ZodType<ShareInput>,
  dias_no_laborados: diasNoLaboradosInputSchema as z.ZodType<ShareInput>,
  preaviso_modificacion: contractNoticeInputSchema as z.ZodType<ShareInput>,
  preaviso_terminacion: contractNoticeInputSchema as z.ZodType<ShareInput>,
  contrato_conductor: driverContractInputSchema as z.ZodType<ShareInput>,
};

/** The kinds of document that can be shared for signing. */
export const shareKindSchema = z.enum(Object.keys(SHARE_SCHEMAS) as [SignableKind, ...SignableKind[]], "Este documento no se puede compartir.");

/** Parses the input of a document of that kind; throws (ZodError) for a kind that cannot be shared or a wrong shape. */
export function parseShareInput(kind: "liquidacion", input: unknown): LiquidacionInput;
export function parseShareInput(kind: string, input: unknown): ShareInput;
export function parseShareInput(kind: string, input: unknown): ShareInput {
  return SHARE_SCHEMAS[shareKindSchema.parse(kind)].parse(input);
}
