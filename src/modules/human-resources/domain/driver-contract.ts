/** Contrato de trabajo a término indefinido de los conductores: el texto de la empresa con los datos del empleado. */
import { blank, longDate } from "./contract-notice";
import { EMPLOYER_SIGNATURE_MARKER, SIGNATURE_MARKER } from "./document-text";
import type { DocumentCompany, DocumentEmployee } from "./document-types";
import type { Gender } from "./employee";
import { employerData } from "./employer-data";
import { gendered } from "./gendered";

export interface DriverContractInput {
  ciudad: string;
  /** ISO: día en que empieza el contrato, que es también el de la firma. */
  fechaInicio: string;
  /** Empresa cuyo logo lleva el contrato; por defecto la del empleado. */
  empresaId: string | null;
  empresaNombre: string;
  empresaNit: string;
  nombre: string;
  /** Para "Señor/Señora"; ausente en los documentos anteriores al dato. */
  genero?: Gender | null;
  cedula: string;
  /** Lugar de expedición de la cédula. */
  cedulaLugar: string;
  direccion: string;
  lugarTrabajo: string;
  municipio: string;
  cargo: string;
  salario: string;
  tipoCuenta: string;
  cuenta: string;
  banco: string;
}

export const DEFAULT_SALARY = "Un salario mínimo legal mensual vigente (1 SMLMV)";

export function isDriverContract(t: { category?: string | null; name?: string | null }): boolean {
  return /contrato.*indefinido.*conductor/i.test(t.name ?? "");
}

/** Everything comes from the employee and their company; it stays editable in the form. */
export function driverContractDefaults(employee: DocumentEmployee, company?: DocumentCompany | null): DriverContractInput {
  const employer = employerData(company);
  return {
    ciudad: employer.ciudad,
    fechaInicio: employee.hireDate ?? "",
    empresaId: employee.companyId,
    empresaNombre: employer.empresaNombre,
    empresaNit: employer.empleadorNit,
    nombre: employee.fullName,
    genero: employee.gender ?? null,
    cedula: employee.cedula,
    cedulaLugar: employee.idIssuePlace ?? "",
    direccion: employee.address ?? "",
    lugarTrabajo: employee.workLocation ?? "",
    municipio: employee.municipality ?? "",
    cargo: employee.position,
    salario: DEFAULT_SALARY,
    tipoCuenta: employee.bankAccountType || "ahorros",
    cuenta: employee.bankAccountNumber ?? "",
    banco: employee.bankName ?? "",
  };
}

const REQUIRED: ReadonlyArray<[Exclude<keyof DriverContractInput, "empresaId" | "genero">, string]> = [
  ["nombre", "Escribe el nombre del trabajador."],
  ["cedula", "Escribe la cédula del trabajador."],
  ["cedulaLugar", "Escribe dónde se expidió la cédula."],
  ["direccion", "Escribe la dirección del trabajador."],
  ["empresaNombre", "Escribe el nombre de la empresa."],
  ["empresaNit", "Escribe el NIT de la empresa."],
  ["ciudad", "Escribe la ciudad donde se firma."],
  ["fechaInicio", "Indica la fecha de inicio del contrato."],
  ["lugarTrabajo", "Escribe el lugar de trabajo."],
  ["municipio", "Escribe el municipio del lugar de trabajo."],
  ["cargo", "Escribe el cargo."],
  ["salario", "Escribe el salario."],
  ["cuenta", "Escribe el número de la cuenta donde se paga el salario."],
  ["banco", "Escribe el banco de la cuenta."],
];

/** A contract is not issued with blanks: the first missing field, or null. */
export function validateDriverContract(i: DriverContractInput): string | null {
  return REQUIRED.find(([key]) => !i[key].trim())?.[1] ?? null;
}

/** The last paragraph: the signatures never go to another page without it. */
export function driverContractClosing(i: DriverContractInput): string {
  return `Para constancia de lo anterior se firma en dos (2) ejemplares del mismo tenor y valor por las partes intervinientes, en original y copia, en la ciudad de ${blank(i.ciudad)}, el ${longDate(i.fechaInicio)}.`;
}

/** The whole contract, with the markers where the employer and the worker sign. */
export function driverContractBody(i: DriverContractInput): string {
  const empresa = blank(i.empresaNombre);
  const nit = blank(i.empresaNit);
  const nombre = blank(i.nombre.toUpperCase());
  const cedula = blank(i.cedula);
  const inicio = longDate(i.fechaInicio);
  const cuenta = `${i.tipoCuenta.trim() ? `de ${i.tipoCuenta.trim().toLowerCase()} ` : ""}N.º ${blank(i.cuenta)}`;
  return [
    "CONTRATO DE TRABAJO A TÉRMINO INDEFINIDO",
    "",
    `En ${blank(i.ciudad)}, el ${inicio}, se celebra el presente CONTRATO DE TRABAJO – TÉRMINO INDEFINIDO entre la empresa ${empresa} con NIT. ${nit} de una parte como EMPLEADOR y de otra parte ${gendered(i.genero, "el señor", "la señora", "el/la señor/a")} ${nombre}, con cédula de ciudadanía No. ${cedula} de ${blank(i.cedulaLugar)}, como el TRABAJADOR, se ha convenido celebrar el presente contrato individual de trabajo regulado por el articulado de la Constitución Política De Colombia, Código Sustantivo del trabajo y C.P.T, y de la S.S, decretos, reglamentos y resoluciones vigentes y regidas además por las siguientes cláusulas.`,
    "",
    `| Empleador | ${empresa} - NIT. ${nit} |`,
    `| Trabajador | ${nombre} |`,
    `| Cédula | C.C. ${cedula} expedida en ${blank(i.cedulaLugar)} |`,
    `| Dirección del trabajador | ${blank(i.direccion)} |`,
    `| Dirección de la prestación del servicio | ${blank(i.lugarTrabajo)} - Municipio ${blank(i.municipio)} |`,
    `| Valor del salario mensual | ${blank(i.salario)} |`,
    `| Oficio a desempeñar | ${blank(i.cargo)} |`,
    `| Fecha de iniciación del contrato | ${inicio} |`,
    "| Fecha de terminación del contrato | INDEFINIDO |",
    "| Periodos de pago | Quincenal |",
    "",
    "CLÁUSULAS:",
    "",
    `PRIMERA: OBJETO. La empresa ${empresa} contrata los servicios personales del trabajador ${nombre}, de acuerdo a su preparación e idoneidad teórica y práctica, para que, de manera autónoma, técnica, en la labor contratada, desempeñe las funciones de CONDUCTOR.`,
    "",
    "SEGUNDA: OBLIGACIONES DEL EMPLEADOR. El empleador contrata los servicios personales del TRABAJADOR y éste se obliga: a) suministrar los elementos necesarios para el normal desempeño de las funciones del cargo contratado. b) afiliar al trabajador a Seguridad Social (salud, pensión y riesgos laborales), autorizando el trabajador al descuento de su salario del valor de la cotización que corresponda en la proporción establecida por dicha entidad. c) pagar al TRABAJADOR por la prestación de sus servicios el salario indicado pagadero en las oportunidades también señaladas en el presente documento, dentro de este pago se encuentra incluida la remuneración de los trabajos suplementarios autorizados y prestaciones sociales de ley, así como sus descansos de que tratan los capítulos I y II del título VII del Código Sustantivo del Trabajo. c) las demás consagradas en el artículo 57 del Código sustantivo del trabajo.",
    "",
    "TERCERO: OBLIGACIONES DEL TRABAJADOR. Además de las obligaciones determinadas en la ley y en los reglamentos, este se obliga a; a) poner al servicio del EMPLEADOR toda su capacidad normal de trabajo, en forma exclusiva en el desempeño de las funciones propias del oficio mencionado y en las labores anexas y complementarias del mismo, de conformidad con las órdenes e instrucciones que le imparta EL EMPLEADOR o sus representantes. b) A no prestar directa ni indirectamente servicios laborales a otros EMPLEADORES ni a trabajar por cuenta propia en el mismo oficio, durante la ejecución de este contrato. c) Cumplir lo mandado y propuesto por EL EMPLEADOR. d) Observar el debido respeto hacia los empleadores, clientes y proveedores. e) Ejecutar por sí mismo las funciones asignadas y cumplir estrictamente las instrucciones que le sean dadas por la empresa, o por quienes la representen, respecto del desarrollo de sus actividades. f) Dedicar la totalidad de su jornada de trabajo a cumplir a cabalidad con sus funciones de acuerdo a la jornada ordinaria laboral en los turnos y dentro de las horas señaladas por el empleador. g) Programar diariamente su trabajo y asistir puntualmente a la jornada laboral que efectúe la empresa a las cuales hubiere sido citado. h) Cumplir permanentemente con espíritu de lealtad, colaboración y disciplina con la empresa. i) Abstenerse de disponer de información, elementos de propiedad del EMPLEADOR o material de trabajo sin permiso de éste j) las demás consagradas en el artículo 58 del Código sustantivo del trabajo. n) El incumplimiento de una o cualquiera de las obligaciones contenidas en esta cláusula, por una sola vez será considerada como VIOLACIÓN GRAVE para todos los efectos legales en especial para el previsto en el literal a. numeral 6 del artículo séptimo del Decreto 2351 de 1965.",
    "",
    `CUARTA. REMUNERACIÓN. El empleador pagará al trabajador un SALARIO MENSUAL ajustado al SMLMV pagadero a la cuenta ${cuenta} del banco ${blank(i.banco)}.`,
    "",
    "QUINTA: PAGOS NO SALARIALES. Las partes de común acuerdo y de conformidad con lo establecido en los artículos 15 y 16 de la ley 1990, en concordancia con lo señalado en el artículo 17 de la ley 344 de 1996, acuerdan que los beneficios extralegales que se llegaren a acordar durante el desarrollo del contrato, no tendrán naturaleza salarial y/o prestacional, conforme lo señalado en el artículo 128 del Código Sustantivo de trabajo y por lo tanto no se tendrán en cuenta como factor salarial para la liquidación de acreencias laborales, ni el pago de aportes parafiscales.",
    "",
    "PAR. La empresa se reserva el derecho de terminar unilateralmente estos beneficios sin otorgar por ello ninguna clase de contraprestación, o de adquirir alguna responsabilidad.",
    "",
    "SEXTA: LUGAR DE PRESTACION DEL SERVICIO: El trabajador desarrollará sus funciones como conductor, las cuales están inherentemente vinculadas a los desplazamientos a nivel nacional, especialmente en lo que respecta al cargue y descargue de mercancía. Cada conductor se comprometerá a desempeñar sus funciones con el mejor ánimo y voluntad, garantizando el cuidado meticuloso de los elementos entregados y acatando las instrucciones impartidas por el empleador en relación con sus responsabilidades inherentes.",
    "",
    "SEPTIMA: TERMINO DE CONTRATO: el presente contrato es a término indefinido, podrá darse por terminado por cualquiera de las partes, cumpliendo con las exigencias legales al respecto. El trabajador podrá darlo por terminado mediante aviso escrito con una antelación no inferior a treinta (30) días, para que el empleador lo reemplace.",
    "",
    "Parágrafo. Los primeros treinta (30) días se tendrá como periodo de prueba, esto con el fin de confirmar la idoneidad del trabajador para el cargo asignado y el compromiso con la empresa, de lo contrario el contrato se dará por terminado de manera unilateral.",
    "",
    "OCTAVA: JORNADA LABORAL. Las partes convienen y aceptan que la jornada laboral será establecida diariamente por parte del empleador y será aceptada de forma consciente y voluntaria por el trabajador de acuerdo a lo expreso en el artículo 164 del C.S.T, por el artículo 23 de la Ley 50 de 1990.",
    "",
    `NOVENA: VIGENCIA. El presente contrato inicia a partir del ${inicio} y será a término indefinido. Su vigencia será mientras subsistan las causas que le dieron origen y la materia del trabajo.`,
    "",
    "DECIMA: TERMINACION DEL CONTRATO. Son justas causas para dar por terminado unilateralmente este contrato por cualquiera de las partes, las enumeradas en el artículo 61 y 62 del Código Sustantivo del Trabajo y de la S.S; y, además, por parte del EMPLEADOR, las faltas que para el efecto se califiquen como graves.",
    "",
    "DECIMA PRIMERA SALUD Y SEGURIDAD EN EL TRABAJO. EL EMPLEADO en aras de cumplir sus obligaciones con respecto al Sistema de Riesgos Laborales se obliga a:",
    "",
    "Velar por el cuidado integral de su salud.",
    "",
    "Observar las medidas preventivas higiénicas prescritas por la dependencia de Salud Laboral del empleador o por las entidades encargadas de Seguridad Social Integral.",
    "",
    "DECIMA SEGUNDA. LIQUIDACIÓN Y ENTREGA DE ACREENCIAS LABORALES.",
    "",
    "En consideración a que toda liquidación para el pago de salarios y prestaciones sociales exige varios días para obtener los datos e informes necesarios y así mismo, implica revisar, realizar, aprobar lo realizado con fundamento en la tramitación del PAZ Y SALVO, LAS PARTES de común acuerdo aclaran que existe un tiempo prudencial y razonable para estos efectos (30 DIAS), tal como lo estableció la Honorable Corte Suprema de Justicia. Dentro de este plazo prudencial, la empresa podrá liquidar y cancelar todas las acreencias laborales sin que por ello incurra en mora de ninguna naturaleza ni quede obligado a pagar la indemnización moratoria contemplada en el artículo 65 del C.S.T o la Ley 789 de 2002.",
    "",
    "DECIMA TERCERA. – PROHIBICION- se prohíbe estrictamente el consumo de bebidas alcohólicas y/o psicoactivas por parte de todos los empleados de la empresa durante las horas laborales; pero no se limita solamente al tiempo que se encuentre en la oficina, lugar de trabajo (puntos de venta), sino también en viajes de representación de la empresa, o en cualquier otra actividad que se encuentre relacionada con la misma, A) Obligación de cumplimiento: Todos los empleados están obligados a cumplir con esta prohibición. El incumplimiento de esta cláusula puede resultar en sanciones disciplinarias, que incluyan advertencias, suspensiones, o en casos graves la terminación del presente contrato- B) Reporte de incumplimiento: cualquier empleado que tenga conocimiento del incumplimiento de esta cláusula deberá repórtala de inmediato a las directivas de la empresa.",
    "",
    "Parágrafo: Relaciones Interpersonales, Se establece que las relaciones amorosas entre compañeros de trabajo están estrictamente prohibidas. Esta medida tiene como objetivo mantener un ambiente laboral profesional y evitar conflictos de interés o situaciones que puedan afectar la dinámica de trabajo y la productividad. Cualquier empleado que tenga conocimiento del incumplimiento de esta cláusula deberá reportarlo de inmediato a las directivas de la empresa. La empresa garantiza que la información se manejará con confidencialidad y se tomarán las medidas adecuadas para investigar y resolver la situación. Todos los empleados están obligados a cumplir con esta prohibición. El incumplimiento de esta cláusula puede resultar en sanciones disciplinarias que van desde advertencias hasta la terminación del contrato de trabajo, según la gravedad del caso y a discreción del empleador",
    "",
    "DÉCIMA CUARTA. – El trabajador que recibe cualquier tipo de vehículo automotor de propiedad de la empresa es responsable de los daños materiales que pueda ocasionar al mismo durante el tiempo que se encuentre bajo su cuidado, ya sea por accidentes de tránsito o por daños a terceros. Esta responsabilidad se aplica en situaciones en las que el trabajador se encuentre bajo estado de embriaguez o consumiendo bebidas alcohólicas y/o sustancias psicoactivas durante las horas laborales. La gravedad de esta responsabilidad puede variar según las funciones del trabajador y el contexto en el que se encuentre. Se reitera que está estrictamente prohibido transportar en los vehículos de la empresa a personas ajenas a la misma o que no cuenten con la debida autorización por parte del empleador.",
    "",
    "Parágrafo. Es importante destacar que trabajar bajo los efectos del alcohol o sustancias psicoactivas va en contra de la ejecución adecuada de las responsabilidades laborales y está expresamente prohibido por el numeral 2º del artículo 60 del Código Sustantivo del Trabajo (CST).",
    "",
    "DÉCIMA QUINTA. CONFIDENCIALIDAD: el trabajador se compromete a mantener en estricta confidencialidad y privacidad toda la información y documentos a los que tenga acceso. Se asegurará de protegerlos adecuadamente para evitar cualquier divulgación no autorizada. El trabajador utilizará dicha información confidencial exclusivamente con el propósito de cumplir con las obligaciones establecidas en el contrato de trabajo, sin propósitos adicionales.",
    "",
    "DÉCIMA SEXTA: Se establece de manera indiscutible que cualquier violación o incumplimiento de las cláusulas contenidas en el presente contrato constituirá causa suficiente y justa para la terminación inmediata del mismo sin necesidad de previo aviso.",
    "",
    "DECIMA SEPTIMA: EFICACIA. El presente contrato reemplaza en su integridad y deja sin efecto alguno cualquiera otro contrato verbal o escrito celebrado por las partes con anterioridad.",
    "",
    "Cualquier modificación a las cláusulas anteriores debe hacerse por escrito y anexarse a este documento.",
    "",
    "DECIMA OCTAVA. Este contrato ha sido redactado estrictamente de acuerdo con la ley y la jurisprudencia y será interpretado de buena fe y en concordancia con el Código Sustantivo del Trabajo cuyo objeto, definido en su artículo 1º, es lograr la justicia en las relaciones entre empleadores y trabajadores dentro de un espíritu de coordinación económica y equilibrio social.",
    "",
    driverContractClosing(i),
    "",
    `EL EMPLEADOR: ${empresa}`,
    EMPLOYER_SIGNATURE_MARKER,
    `NIT. ${nit}`,
    "",
    `EL TRABAJADOR: ${nombre}`,
    SIGNATURE_MARKER,
    `C.C. ${cedula}`,
  ].join("\n");
}

/** The contract as the history keeps it: plain lines where each part signs. */
export function driverContractText(i: DriverContractInput): string {
  return driverContractBody(i).replace(EMPLOYER_SIGNATURE_MARKER, "______________________").replace(SIGNATURE_MARKER, "______________________");
}
