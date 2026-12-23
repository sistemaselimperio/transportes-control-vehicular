/** Preaviso de terminación: el contrato a término fijo no se prorroga. El trabajador solo firma que lo recibió. */
import { blank, longDate, type ContractNoticeInput } from "./contract-notice";
import { parseDate } from "./document-dates";
import { SIGNATURE_MARKER } from "./document-text";
import { letterDateLine } from "./employer-data";
import { gendered } from "./gendered";

/** Days before the end of the contract by which the worker must have the notice (art. 46 CST). */
export const NOTICE_DAYS = 30;

/** Where the receipt starts: the signature never goes to another page without it. */
export const RECEIPT_HEADING = "Recibido:";

export function isTerminationNotice(t: { category?: string | null; name?: string | null }): boolean {
  return /preaviso.*terminaci[oó]n/i.test(t.name ?? "");
}

/** Days from the letter to the end of the contract when they are fewer than the law asks for; null when they are enough or a date is missing. */
export function shortNoticeDays(i: Pick<ContractNoticeInput, "fecha" | "fechaVencimiento">): number | null {
  if (!i.fecha || !i.fechaVencimiento) return null;
  const days = Math.round((parseDate(i.fechaVencimiento).getTime() - parseDate(i.fecha).getTime()) / 86_400_000);
  return days < NOTICE_DAYS ? days : null;
}

/** The whole letter, with the marker where the worker signs. `receivedOn` (ISO day) is the day it was signed by link. */
export function terminationBody(i: ContractNoticeInput, receivedOn?: string | null): string {
  return [
    letterDateLine(i.ciudad, longDate(i.fecha)),
    "",
    gendered(i.genero, "Señor", "Señora", "Señor(a)"),
    blank(i.nombre.toUpperCase()),
    `C.C. ${blank(i.cedula)}`,
    "",
    "Asunto: Notificación de preaviso de terminación del contrato de trabajo por vencimiento del término",
    "",
    "Cordial saludo:",
    "",
    "Por medio de la presente, en cumplimiento de las disposiciones legales y contractuales vigentes, le informamos que el contrato de trabajo a término fijo suscrito con usted, cuyo vencimiento está próximo a ocurrir, no será prorrogado, conforme a lo estipulado en el Artículo 61, numeral C del Código Sustantivo del Trabajo, que establece que el contrato de trabajo termina por “expiración del plazo fijo pactado”.",
    "",
    `En consecuencia, la relación laboral finalizará el ${longDate(i.fechaVencimiento)}. A partir de esta fecha, se procederá con la liquidación de salarios, prestaciones sociales y demás conceptos a los que tenga derecho, así como con la entrega de la documentación correspondiente a la finalización del contrato. Este trámite se realizará en un plazo máximo de diez (10) días hábiles, tal como fue acordado inicialmente en el contrato, sin que ello implique mora en el pago.`,
    "",
    "Aprovechamos la oportunidad para agradecerle el tiempo y esfuerzo dedicados a la empresa, y le deseamos éxito en sus futuros proyectos profesionales.",
    "",
    "Atentamente,",
    "",
    "",
    blank(i.empresaNombre),
    `NIT: ${blank(i.empresaNit)}`,
    "",
    RECEIPT_HEADING,
    "",
    SIGNATURE_MARKER,
    `C.C. ${blank(i.cedula)}`,
    `Fecha de recibido: ${longDate(receivedOn ?? "")}`,
  ].join("\n");
}

/** The letter as the history keeps it: a plain line where the worker signs. */
export function terminationText(i: ContractNoticeInput): string {
  return terminationBody(i).replace(SIGNATURE_MARKER, "______________________");
}
