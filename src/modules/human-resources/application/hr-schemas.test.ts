import { describe, expect, it } from "vitest";
import { employeeSchema, idSchema, terminationSchema } from "./hr-schemas";

const valid = {
  cedula: "1053344163",
  idType: "cc",
  firstName: "Ana Paola",
  lastName: "Velásquez Silva",
  phone: "3144051618",
  companyId: "6f1c0d0e-1111-4222-8333-444455556666",
  position: "Operaria",
  hireDate: "2026-01-26",
  contractType: "fijo",
  contractEndDate: "2026-04-25",
  status: "activo",
};

const parse = (patch: Record<string, string> = {}) => employeeSchema.safeParse({ ...valid, ...patch });
const message = (patch: Record<string, string>) => {
  const result = parse(patch);
  return result.success ? null : result.error.issues[0].message;
};

describe("employeeSchema", () => {
  it("accepts the minimum and fills the rest with null or defaults", () => {
    const result = parse();
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toMatchObject({
      cedula: "1053344163",
      idType: "cc",
      firstName: "Ana Paola",
      lastName: "Velásquez Silva",
      fullName: "Ana Paola Velásquez Silva",
      email: null,
      landline: null,
      bankAccountType: null,
      hasMedicalExam: false,
      medicalExamDate: null,
      workSchedule: null,
      contractType: "fijo",
      contractEndDate: "2026-04-25",
      exitDate: null,
      status: "activo",
      notes: null,
    });
  });

  it("trims text and turns blanks into null", () => {
    const result = parse({ address: "  Calle 10 # 5-20  ", eps: "   ", position: "  Operaria " });
    expect(result.success && [result.data.address, result.data.eps, result.data.position]).toEqual(["Calle 10 # 5-20", null, "Operaria"]);
  });

  it("reads the gender, and leaves it unregistered when nothing is chosen", () => {
    const gender = (patch: Record<string, string>) => {
      const result = parse(patch);
      return result.success ? result.data.gender : "error";
    };
    expect(gender({ gender: "mujer" })).toBe("mujer");
    expect(gender({ gender: "" })).toBeNull();
    expect(gender({})).toBeNull();
    expect(message({ gender: "x" })).toBe("Elige si es hombre o mujer.");
  });

  it("requires a cédula of 5 to 15 digits", () => {
    expect(message({ cedula: "" })).toBe("El número de documento es obligatorio.");
    expect(message({ cedula: "12-34" })).toBe("El número de documento debe tener solo números (5 a 15).");
    expect(message({ cedula: "1234" })).toBe("El número de documento debe tener solo números (5 a 15).");
  });

  it("requires letters-only names and a known document type", () => {
    expect(message({ firstName: "A" })).toBe("Los nombres deben tener mínimo 2 letras.");
    expect(message({ lastName: "Silva 2" })).toBe("Los apellidos deben tener mínimo 2 letras.");
    expect(message({ idType: "pasaporte" })).toBe("Elige el tipo de documento.");
  });

  it("requires a mobile phone and checks the other phones and the email", () => {
    expect(message({ phone: "" })).toBe("El celular es obligatorio.");
    expect(message({ phone: "314-abc" })).toBe("El celular debe tener solo números (puede incluir +57).");
    expect(parse({ phone: "+57 314 405 1618" }).success).toBe(true);
    expect(message({ landline: "12" })).toBe("El teléfono debe tener solo números.");
    expect(message({ contact1Phone: "x" })).toBe("El teléfono del contacto 1 debe tener solo números.");
    expect(message({ email: "ana@" })).toBe("El correo no es válido (ej: usuario@dominio.com).");
  });

  it("checks the bank account", () => {
    expect(message({ bankAccountNumber: "12ab" })).toBe("El número de cuenta debe tener solo números (puede incluir guiones).");
    expect(message({ bankAccountType: "otra" })).toBe("Elige el tipo de cuenta.");
    expect(parse({ bankAccountType: "ahorros", bankAccountNumber: "123-456789-01" }).success).toBe(true);
  });

  it("asks for the exam date only when there is an exam, and drops it when there is none", () => {
    expect(message({ hasMedicalExam: "si" })).toBe("Ingresa la fecha del examen médico.");
    const withExam = parse({ hasMedicalExam: "si", medicalExamDate: "2026-02-01" });
    expect(withExam.success && [withExam.data.hasMedicalExam, withExam.data.medicalExamDate]).toEqual([true, "2026-02-01"]);
    const without = parse({ hasMedicalExam: "no", medicalExamDate: "2026-02-01" });
    expect(without.success && without.data.medicalExamDate).toBeNull();
  });

  it("requires company, position and hire date", () => {
    expect(message({ companyId: "" })).toBe("Elige la empresa.");
    expect(message({ position: " " })).toBe("El cargo es obligatorio.");
    expect(message({ hireDate: "" })).toBe("La fecha de ingreso: ingresa una fecha válida.");
  });

  it("needs an end date after the hire date for a fixed term, and drops it for an indefinite contract", () => {
    expect(message({ contractEndDate: "" })).toBe("El fin de contrato es obligatorio en contratos a término fijo.");
    expect(message({ contractEndDate: "2026-01-26" })).toBe("El fin de contrato debe ser posterior a la fecha de ingreso.");
    const indefinite = parse({ contractType: "indefinido", contractEndDate: "2026-04-25" });
    expect(indefinite.success && indefinite.data.contractEndDate).toBeNull();
    expect(message({ contractType: "otro" })).toBe("Elige el tipo de contrato.");
  });

  it("keeps the contract start date optional and informational", () => {
    const blank = parse();
    expect(blank.success && blank.data.contractStartDate).toBeNull();
    const empty = parse({ contractStartDate: "" });
    expect(empty.success && empty.data.contractStartDate).toBeNull();
    const given = parse({ contractStartDate: "2026-02-01" });
    expect(given.success && given.data.contractStartDate).toBe("2026-02-01");
    expect(message({ contractStartDate: "2026-13-45" })).toBe("El inicio de contrato: ingresa una fecha válida.");
    expect(message({ contractStartDate: "mañana" })).toBe("El inicio de contrato: ingresa una fecha válida.");
  });

  it("checks the work schedule format when given", () => {
    expect(parse({ workSchedule: "6:00am - 4:00pm" }).success).toBe(true);
    expect(message({ workSchedule: "todo el día" })).toBe("El horario debe tener el formato 6:00am - 4:00pm.");
  });

  it("makes an employee with an exit date retired, and refuses a retired one without it", () => {
    const exited = parse({ exitDate: "2026-03-01" });
    expect(exited.success && [exited.data.status, exited.data.exitDate]).toEqual(["retirado", "2026-03-01"]);
    expect(message({ status: "retirado" })).toBe("Ingresa la fecha de salida para marcar como retirado.");
    expect(message({ exitDate: "2026-01-01" })).toBe("La fecha de salida no puede ser anterior a la de ingreso.");
  });

  it("limits the free text", () => {
    expect(message({ notes: "x".repeat(501) })).toBe("Las observaciones pueden tener hasta 500 caracteres.");
    expect(message({ contractNote: "x".repeat(301) })).toBe("La nota de contrato puede tener hasta 300 caracteres.");
  });
});

describe("terminationSchema", () => {
  const base = { type: "renuncia", exitDate: "2026-12-10" };

  it("parses a termination with the settlement checkbox", () => {
    expect(terminationSchema.parse({ ...base, settlementPaid: "on", reason: " carta ", notes: "" })).toEqual({
      type: "renuncia",
      exitDate: "2026-12-10",
      reason: "carta",
      settlementPaid: true,
      notes: null,
    });
    expect(terminationSchema.parse(base).settlementPaid).toBe(false);
  });

  it("requires a known reason and a valid date", () => {
    expect(terminationSchema.safeParse({ ...base, type: "despido" }).success).toBe(false);
    expect(terminationSchema.safeParse({ ...base, exitDate: "" }).success).toBe(false);
  });
});

describe("idSchema", () => {
  it("accepts a uuid only", () => {
    expect(idSchema.safeParse("6f1c0d0e-1111-4222-8333-444455556666").success).toBe(true);
    expect(idSchema.safeParse("123").success).toBe(false);
  });
});
