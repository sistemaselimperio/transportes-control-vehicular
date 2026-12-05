/** Zod schemas for what the company point actions receive from the browser. */
import { z } from "zod";
import { isGoogleMapsLink, parseMapsCoordinates } from "@/modules/clients/domain/maps-link";
import { collapseWhitespace } from "@/modules/shared/domain/search-key";
import { isUuid, normalizePointCode, POINT_ADDRESS_MAX, POINT_NAME_MAX } from "../domain/company-point";
import { MAPS_URL_MAX } from "./turn-schemas";

const MAPS_LINK_ERROR = "El enlace no es de Google Maps. Cópialo desde la app de Maps.";

/** Trimmed text where blank or missing means none (null), capped at `max`. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .nullish()
    .transform((v) => (v ?? "").trim())
    .refine((v) => v.length <= max, message)
    .transform((v) => (v === "" ? null : v));

/** The address and Google Maps link of a point; the coordinates are read from the link when it carries them. */
export const pointInfoSchema = z
  .object({
    address: optionalText(POINT_ADDRESS_MAX, "La dirección es demasiado larga."),
    mapsUrl: optionalText(MAPS_URL_MAX, "El enlace es demasiado largo.").refine((v) => v === null || isGoogleMapsLink(v), MAPS_LINK_ERROR),
  })
  .transform((v) => {
    const coordinates = v.mapsUrl ? parseMapsCoordinates(v.mapsUrl) : null;
    return { ...v, latitude: coordinates?.latitude ?? null, longitude: coordinates?.longitude ?? null };
  });

/** A required name: spaces collapsed, casing kept. */
const nameField = z
  .string()
  .default("")
  .transform(collapseWhitespace)
  .refine((v) => v !== "", "Escribe el nombre del punto.")
  .refine((v) => v.length <= POINT_NAME_MAX, `El nombre no puede pasar de ${POINT_NAME_MAX} caracteres.`);

const codeField = z
  .string()
  .default("")
  .transform((v, ctx) => {
    const code = normalizePointCode(v);
    if (code === null) ctx.addIssue({ code: "custom", message: "El código no es válido: usa letras, números o guiones (hasta 20)." });
    return code ?? "";
  });

/** An own point to create: code, name, address and Maps link. */
export const newPointSchema = z
  .object({ code: codeField, name: nameField, address: optionalText(POINT_ADDRESS_MAX, "La dirección es demasiado larga."), mapsUrl: optionalText(MAPS_URL_MAX, "El enlace es demasiado largo.") })
  .transform((v, ctx) => {
    const info = pointInfoSchema.safeParse({ address: v.address, mapsUrl: v.mapsUrl });
    if (!info.success) {
      for (const issue of info.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
      return z.NEVER;
    }
    return { code: v.code, name: v.name, ...info.data };
  });

/** Changing a point: the address and link, and the name of an own point (only sent for those). */
export const updatePointSchema = z
  .object({
    address: z.string().nullish(),
    mapsUrl: z.string().nullish(),
    name: z.string().optional(),
  })
  .transform((v, ctx) => {
    const info = pointInfoSchema.safeParse({ address: v.address, mapsUrl: v.mapsUrl });
    if (!info.success) {
      for (const issue of info.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
      return z.NEVER;
    }
    let name: string | undefined;
    if (v.name !== undefined) {
      const parsed = nameField.safeParse(v.name);
      if (!parsed.success) {
        ctx.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? "Escribe el nombre del punto." });
        return z.NEVER;
      }
      name = parsed.data;
    }
    return { ...info.data, name };
  });

/** Which point to change: a stored row, or a public punto (its row may not exist yet). */
export const pointTargetSchema = z.union([
  z.object({ id: z.number().int().positive() }).strict(),
  z.object({ puntoId: z.string().refine(isUuid, "El punto no es válido.") }).strict(),
]);
