/** The common model of the authorization letters, which share one layout: logo, date, recipient, subject, paragraph and the worker's signature. Types only. */

export interface CartaSegmento {
  text: string;
  bold?: boolean | undefined;
}

export interface Carta {
  /** "Chiquinquirá, 2 de octubre de 2026" */
  fechaLinea: string;
  destinatario: CartaSegmento[];
  asunto: string;
  saludo: string;
  /** Main paragraph; the bold segments are respected by the view and the PDF. */
  cuerpo: CartaSegmento[];
  agradecimiento: string;
  despedida: string;
  /** Foot under the signature line: "C.C. 123". */
  pieFirma: CartaSegmento[];
}
