import { describe, expect, it } from "vitest";
import { EMPTY_TECHNICAL_DATA } from "./technical-data";
import { buildVehicleRow, ownerShortName, type VehicleRowInput } from "./vehicle-row";

const TODAY = "2026-10-17";

function input(overrides: Partial<VehicleRowInput> = {}): VehicleRowInput {
  return {
    vehicle: {
      id: 1,
      plate: "JVK-590",
      status: "ACTIVE",
      odometerWorking: true,
      currentKm: 359174,
      brandLine: "KENWORTH T800",
      municipality: "COTA-CUND",
      serviceType: "PUBLICO",
      notes: null,
      oilMode: "both",
    },
    classInfo: {
      name: "Tractocamión",
      oilIntervalKm: 20000,
      oilIntervalMonths: 2,
      documentsDefaultNotApplicable: false,
    },
    owner: { name: "TRANSPORTES EL IMPERIO", group: "IMPERIO" },
    driver: { name: "HECTOR MONTAÑO", phone: "3137546359" },
    policy: { kind: "TR", expiresOn: "2027-07-07", notApplicable: false },
    soat: { kind: null, expiresOn: "2027-05-12", notApplicable: false },
    tecno: { kind: null, expiresOn: "2027-05-08", notApplicable: false },
    tax: { kind: "EXEMPT", year: null },
    lastOil: {
      date: "2026-10-01",
      km: 359174,
      nextKm: 379174,
      nextDate: null,
      intervalKm: 20000,
      intervalMonths: null,
    },
    technical: EMPTY_TECHNICAL_DATA,
    fileCategories: [],
    today: TODAY,
    ...overrides,
  };
}

describe("buildVehicleRow capacity", () => {
  it("exposes the technical capacity on the row", () => {
    expect(buildVehicleRow(input()).capacity).toBeNull();
    const technical = { ...EMPTY_TECHNICAL_DATA, capacity: 34 };
    expect(buildVehicleRow(input({ technical })).capacity).toBe(34);
  });
});

describe("buildVehicleRow", () => {
  it("builds display text and statuses for a healthy vehicle", () => {
    const row = buildVehicleRow(input());
    expect(row.plate).toBe("JVK-590");
    expect(row.className).toBe("Tractocamión");
    expect(row.ownerName).toBe("TRANSPORTES EL IMPERIO");
    expect(row.policy).toMatchObject({
      text: "TR 07/07/2027",
      status: "ok",
      date: "2027-07-07",
    });
    expect(row.soat).toMatchObject({ text: "12/05/2027", status: "ok" });
    expect(row.tax).toMatchObject({ text: "No paga", status: "not_applicable" });
    expect(row.driverName).toBe("HECTOR MONTAÑO");
    expect(row.lastOilDate).toBe("2026-10-01");
    expect(row.nextChange.text).toBe("379.174 km · 01/12/2026");
    expect(row.overall).toBe("ok");
  });

  it("marks expired and soon-to-expire documents", () => {
    const row = buildVehicleRow(
      input({
        soat: { kind: null, expiresOn: "2026-10-01", notApplicable: false },
        tecno: { kind: null, expiresOn: "2026-11-05", notApplicable: false },
      }),
    );
    expect(row.soat.status).toBe("expired");
    expect(row.tecno.status).toBe("warning");
    expect(row.overall).toBe("expired");
  });

  it("shows missing data as 'Sin dato' with a warning", () => {
    const row = buildVehicleRow(input({ policy: null, tax: null }));
    expect(row.policy).toMatchObject({ text: "Sin dato", status: "warning" });
    expect(row.tax).toMatchObject({ text: "Sin dato", status: "warning" });
  });

  it("treats a missing policy as not applicable for trailers", () => {
    const row = buildVehicleRow(
      input({
        policy: null,
        classInfo: {
          name: "Remolque",
          oilIntervalKm: null,
          oilIntervalMonths: null,
          documentsDefaultNotApplicable: true,
        },
        soat: { kind: null, expiresOn: null, notApplicable: true },
        tecno: { kind: null, expiresOn: null, notApplicable: true },
        lastOil: null,
        tax: { kind: "EXEMPT", year: null },
      }),
    );
    expect(row.policy).toMatchObject({ text: "No aplica", status: "not_applicable" });
    expect(row.nextChange.status).toBe("not_applicable");
    expect(row.overall).toBe("not_applicable");
  });

  it("never shows or alerts an oil change for a trailer, even with a class interval or a legacy record", () => {
    for (const status of ["ACTIVE", "IDLE", "IN_WORKSHOP"] as const) {
      const base = input();
      const row = buildVehicleRow(
        input({
          vehicle: { ...base.vehicle, status },
          classInfo: { ...base.classInfo, name: "Remolque" },
          lastOil: { date: "2024-01-01", km: null, nextKm: null, nextDate: "2024-03-01", intervalKm: null, intervalMonths: 2 },
        }),
      );
      expect(row.nextChange).toEqual({ text: "", status: "not_applicable" });
      expect(row.lastOilDate).toBeNull();
    }
  });

  it("flags unpaid tax from a previous year", () => {
    const row = buildVehicleRow(input({ tax: { kind: "PAID_YEAR", year: 2025 } }));
    expect(row.tax).toMatchObject({ text: "2025", status: "expired" });
  });

  it("uses the stored oil interval to compute the oil status", () => {
    const row = buildVehicleRow(
      input({
        vehicle: { ...input().vehicle, currentKm: 378900 },
        lastOil: {
          date: "2026-10-01",
          km: 359174,
          nextKm: 379174,
          nextDate: null,
          intervalKm: 20000,
          intervalMonths: null,
        },
      }),
    );
    expect(row.nextChange.status).toBe("warning"); // 274 km left
  });

  it("flags a missing oil record as warning for active vehicles", () => {
    const row = buildVehicleRow(input({ lastOil: null }));
    expect(row.nextChange).toMatchObject({ text: "Sin registro", status: "warning" });
  });

  it("keeps the real statuses of idle and workshop vehicles but marks them silenced", () => {
    for (const status of ["IDLE", "IN_WORKSHOP"] as const) {
      const row = buildVehicleRow(
        input({
          vehicle: { ...input().vehicle, status },
          soat: { kind: null, expiresOn: "2026-10-01", notApplicable: false },
          lastOil: null,
        }),
      );
      expect(row.silenced).toBe(true);
      expect(row.soat).toMatchObject({ text: "01/10/2026", status: "expired" });
      expect(row.nextChange).toMatchObject({ text: "Sin registro", status: "warning" });
      expect(row.overall).toBe("inactive");
      expect(row.statusLabel).toBe(status === "IDLE" ? "Quieta" : "En taller");
    }
  });

  it("does not silence active vehicles", () => {
    const row = buildVehicleRow(input());
    expect(row.silenced).toBe(false);
  });

  it("greys out everything for sold vehicles", () => {
    const row = buildVehicleRow(
      input({
        vehicle: { ...input().vehicle, status: "SOLD" },
        soat: { kind: null, expiresOn: "2020-01-01", notApplicable: false },
      }),
    );
    expect(row.soat.status).toBe("inactive");
    expect(row.overall).toBe("inactive");
    expect(row.silenced).toBe(false);
    expect(row.statusLabel).toBe("Vendido");
  });

  it("shows only the date when the odometer is broken", () => {
    const row = buildVehicleRow(
      input({
        vehicle: { ...input().vehicle, odometerWorking: false, currentKm: null, oilMode: "date" },
        classInfo: { ...input().classInfo, oilIntervalMonths: 2 },
        lastOil: {
          date: "2026-10-01",
          km: null,
          nextKm: null,
          nextDate: "2026-12-01",
          intervalKm: null,
          intervalMonths: 2,
        },
      }),
    );
    expect(row.nextChange.text).toBe("01/12/2026");
    expect(row.nextChange.status).toBe("ok");
    expect(row.odometerWorking).toBe(false);
  });
});

describe("ownerShortName", () => {
  it("shortens a Páez family member to first name and first surname", () => {
    expect(ownerShortName("Sandra Marcela Páez Porras", "PAEZ")).toBe("Sandra Páez");
  });

  it("keeps only the first word of the company name", () => {
    expect(ownerShortName("Transportes El Imperio", "IMPERIO")).toBe("Transportes");
  });

  it("leaves any other owner whole", () => {
    expect(ownerShortName("Fabián Páez", "PAEZ")).toBe("Fabián Páez");
    expect(ownerShortName("Sandra Marcela Páez Porras", "THIRD_PARTY")).toBe("Sandra Marcela Páez Porras");
    expect(ownerShortName("Bancolombia S.A.", "THIRD_PARTY")).toBe("Bancolombia S.A.");
  });
});

describe("buildVehicleRow: uploaded files", () => {
  it("counts the file categories with at least one file", () => {
    expect(buildVehicleRow(input()).files).toEqual({ known: 0, total: 4, state: "missing" });
    expect(buildVehicleRow(input({ fileCategories: ["SOAT", "OWNERSHIP_CARD"] })).files).toEqual({
      known: 2,
      total: 4,
      state: "partial",
    });
  });

  it("does not ask for files of documents that do not apply", () => {
    // The fixture's tax is "No paga", so its file is not expected; here SOAT does not apply either.
    const row = buildVehicleRow(
      input({
        soat: { kind: null, expiresOn: null, notApplicable: true },
        fileCategories: ["POLICY", "TECNO", "OWNERSHIP_CARD"],
      }),
    );
    expect(row.files).toEqual({ known: 3, total: 3, state: "complete" });
  });

  it("ignores logbook, other and not-applying documents' files", () => {
    const row = buildVehicleRow(input({ fileCategories: ["LOGBOOK", "TAX", "OTHER"] }));
    expect(row.files).toEqual({ known: 0, total: 4, state: "missing" });
  });
});
