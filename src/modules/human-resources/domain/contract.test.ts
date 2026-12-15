import { describe, expect, it } from "vitest";
import { addDays, contractAlertLabel, contractAlertShortLabel, contractAlerts, contractRenewalLabel, contractRenewalStatus, isFixedTerm } from "./contract";

describe("isFixedTerm", () => {
  it("is true only for a fixed-term contract with an end date", () => {
    expect(isFixedTerm({ contractType: "fijo", contractEndDate: "2026-12-31" })).toBe(true);
    expect(isFixedTerm({ contractType: "fijo", contractEndDate: null })).toBe(false);
    expect(isFixedTerm({ contractType: "indefinido", contractEndDate: "2026-12-31" })).toBe(false);
  });

  it("infers the type from the end date when the type is missing", () => {
    expect(isFixedTerm({ contractType: null, contractEndDate: "2026-12-31" })).toBe(true);
    expect(isFixedTerm({ contractType: null, contractEndDate: null })).toBe(false);
  });
});

describe("addDays", () => {
  it("moves across month and year boundaries", () => {
    expect(addDays("2026-03-31", 1)).toBe("2026-04-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
  });
});

describe("contractRenewalStatus", () => {
  const fixed = (hireDate: string, contractEndDate: string) => ({ hireDate, contractType: "fijo", contractEndDate });

  it("is the first 3-month extension after the first 3 months", () => {
    expect(contractRenewalStatus(fixed("2026-01-01", "2026-03-31"))).toEqual({ kind: "prorroga", number: 1, nextEnd: "2026-06-30" });
  });

  it("numbers the second extension after 6 months", () => {
    expect(contractRenewalStatus(fixed("2026-01-01", "2026-06-30"))).toEqual({ kind: "prorroga", number: 2, nextEnd: "2026-09-30" });
  });

  it("becomes indefinite once 9 months are covered", () => {
    expect(contractRenewalStatus(fixed("2026-01-01", "2026-09-30"))).toEqual({ kind: "indefinido" });
  });

  it("has no status for an indefinite contract or a missing hire date", () => {
    expect(contractRenewalStatus({ hireDate: "2026-01-01", contractType: "indefinido", contractEndDate: null })).toBeNull();
    expect(contractRenewalStatus({ hireDate: null, contractType: "fijo", contractEndDate: "2026-03-31" })).toBeNull();
  });
});

describe("contractRenewalLabel", () => {
  it("names the extension or the switch to indefinite", () => {
    expect(contractRenewalLabel({ kind: "indefinido" })).toBe("Pasa a indefinido");
    expect(contractRenewalLabel({ kind: "prorroga", number: 2, nextEnd: "2026-09-30" })).toBe("Prórroga 2 · 3 meses");
  });
});

describe("contractAlerts", () => {
  const today = "2026-12-12";
  const active = { status: "activo", exitDate: null, contractType: "fijo", contractEndDate: null as string | null };

  it("warns of a fixed-term contract ending within 40 days, today included", () => {
    expect(contractAlerts({ ...active, contractEndDate: "2026-12-31" }, today)).toEqual([{ kind: "contract-ending", days: 19 }]);
    expect(contractAlerts({ ...active, contractEndDate: "2026-12-12" }, today)).toEqual([{ kind: "contract-ending", days: 0 }]);
    expect(contractAlerts({ ...active, contractEndDate: "2027-01-21" }, today)).toEqual([{ kind: "contract-ending", days: 40 }]);
  });

  it("stays quiet for contracts far away, already ended, indefinite or of retired employees", () => {
    expect(contractAlerts({ ...active, contractEndDate: "2027-01-22" }, today)).toEqual([]);
    expect(contractAlerts({ ...active, contractEndDate: "2026-12-11" }, today)).toEqual([]);
    expect(contractAlerts({ ...active, contractType: "indefinido", contractEndDate: "2026-12-20" }, today)).toEqual([]);
    expect(contractAlerts({ ...active, status: "retirado", contractEndDate: "2026-12-20" }, today)).toEqual([]);
  });

  it("warns of a scheduled exit within 30 days", () => {
    expect(contractAlerts({ ...active, exitDate: "2026-12-20" }, today)).toEqual([{ kind: "exit-scheduled", days: 8 }]);
    expect(contractAlerts({ ...active, exitDate: "2027-01-11" }, today)).toEqual([{ kind: "exit-scheduled", days: 30 }]);
    expect(contractAlerts({ ...active, exitDate: "2027-01-12" }, today)).toEqual([]);
    expect(contractAlerts({ ...active, exitDate: "2026-12-01" }, today)).toEqual([]);
  });

  it("can raise both alerts at once", () => {
    const alerts = contractAlerts({ ...active, contractEndDate: "2026-12-20", exitDate: "2026-12-20" }, today);
    expect(alerts.map((a) => a.kind)).toEqual(["contract-ending", "exit-scheduled"]);
  });
});

describe("contractAlertLabel", () => {
  it("speaks in days, with today and tomorrow in words", () => {
    expect(contractAlertLabel({ kind: "contract-ending", days: 19 })).toBe("Contrato vence en 19 días");
    expect(contractAlertLabel({ kind: "contract-ending", days: 1 })).toBe("Contrato vence mañana");
    expect(contractAlertLabel({ kind: "contract-ending", days: 0 })).toBe("Contrato vence hoy");
    expect(contractAlertLabel({ kind: "exit-scheduled", days: 8 })).toBe("Sale en 8 días");
    expect(contractAlertLabel({ kind: "exit-scheduled", days: 0 })).toBe("Sale hoy");
  });
});

describe("contractAlertShortLabel", () => {
  it("fits a table cell on one line", () => {
    expect(contractAlertShortLabel({ kind: "contract-ending", days: 19 })).toBe("19 d");
    expect(contractAlertShortLabel({ kind: "contract-ending", days: 1 })).toBe("Mañana");
    expect(contractAlertShortLabel({ kind: "contract-ending", days: 0 })).toBe("Hoy");
    expect(contractAlertShortLabel({ kind: "exit-scheduled", days: 8 })).toBe("Sale 8 d");
    expect(contractAlertShortLabel({ kind: "exit-scheduled", days: 0 })).toBe("Sale hoy");
  });
});
