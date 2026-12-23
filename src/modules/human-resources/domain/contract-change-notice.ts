/** Preaviso de modificación de contrato: de término fijo a término indefinido, con la aceptación del trabajador. */
import { blank, longDate, type ContractNoticeInput } from "./contract-notice";
import { SIGNATURE_MARKER } from "./document-text";
import { letterDateLine } from "./employer-data";
import { gendered } from "./gendered";

export function isContractChange(t: { category?: string | null; name?: string | null }): boolean {
  return /preaviso.*modificaci[oó]n/i.test(t.name ?? "");
}

/** Where the acceptance starts: the signature never goes to another page without it. */
export const ACCEPTANCE_HEADING = "Recibido y aceptado:";

/** The whole letter, with the marker where the worker signs. */
export function contractChangeBody(i: ContractNoticeInput): string {
  const nombre = blank(i.nombre.toUpperCase());
  const empresa = blank(i.empresaNombre);
  return [
    letterDateLine(i.ciudad, longDate(i.fecha)),
    "",
    gendered(i.genero, "Señor", "Señora", "Señor(a)"),
    nombre,
    `C.C. ${blank(i.cedula)}`,
    "",
    "Asunto: Notificación de modificación de modalidad contractual",
    "",
    "Cordial saludo:",
    "",
    `Por medio de la presente, nos permitimos informarle que el día ${longDate(i.fechaVencimiento)} vence el contrato de trabajo a término fijo celebrado entre usted y ${empresa} con NIT: ${blank(i.empresaNit)}.`,
    "",
    "En virtud de lo dispuesto en el artículo 46 del Código Sustantivo del Trabajo y considerando la continuidad, necesidad permanente de su cargo y buen desempeño, la empresa ha decidido modificar la modalidad del contrato actual, pasando de término fijo a término indefinido, con el fin de fortalecer la estabilidad laboral y la permanencia de su vínculo con la organización.",
    "",
    "La presente modificación no implica cambios en la naturaleza de sus funciones, salario, ni demás condiciones actuales, salvo la duración del contrato, que en adelante será indefinida.",
    "",
    "Agradecemos nos informe a su recepción, si está de acuerdo con dicha modificación para proceder con la formalización correspondiente.",
    "",
    "Sin otro particular, agradecemos su atención y quedamos atentos a su respuesta.",
    "",
    "Atentamente,",
    "",
    "",
    empresa,
    `NIT: ${blank(i.empresaNit)}`,
    "",
    ACCEPTANCE_HEADING,
    "",
    `Yo, ${nombre} ${gendered(i.genero, "identificado", "identificada", "identificado/a")} con cédula de ciudadanía No. ${blank(i.cedula)} manifiesto que sí estoy de acuerdo con la modificación de mi contrato laboral a término indefinido, según lo indicado en la presente comunicación.`,
    "",
    SIGNATURE_MARKER,
    `C.C. ${blank(i.cedula)}`,
  ].join("\n");
}

/** The letter as the history keeps it: a plain line where the worker signs. */
export function contractChangeText(i: ContractNoticeInput): string {
  return contractChangeBody(i).replace(SIGNATURE_MARKER, "______________________");
}
