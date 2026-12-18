import { describe, expect, it } from "vitest";
import {
  draftIssues,
  duplicateNumbers,
  filterReceipts,
  NO_RECEIPT_FILTERS,
  parseDraft,
  totalsOfReceipts,
  type ReceiptDraft,
  type ReceiptRow,
} from "./receipt-rules";

const TARIFFS = { perTon: [{ validFrom: "2026-01-01", pricePerTon: 9800 }], perBag: [{ validFrom: "2026-01-01", pricePerBag: 450 }] };

const draft = (over: Partial<ReceiptDraft> = {}): ReceiptDraft => ({
  receiptNumber: "T 0248",
  date: "2026-11-11",
  destination: "Finca La Esperanza",
  remissions: "44092 une 440493-440491",
  tons: "33.213",
  bags: "",
  payUnit: "ton",
  vehiclePlate: "abc 123",
  trailerPlate: "R 21396",
  coteroName: "  Juan   Perez ",
  coteroDocument: "1.056.507.092",
  driverName: "Pedro Gomez",
  amount: "$325'498",
  privateVehicle: false,
  ...over,
});

describe("parseDraft", () => {
  it("normalizes every field of a complete draft", () => {
    const result = parseDraft(draft());
    expect(result.issues).toEqual([]);
    expect(result.values).toEqual({
      receiptNumber: "T-0248",
      date: "2026-11-11",
      destination: "Finca La Esperanza",
      remissions: ["44092", "440493-440491"],
      tons: 33.213,
      bags: null,
      payUnit: "ton",
      vehiclePlate: "ABC123",
      trailerPlate: "R21396",
      coteroName: "Juan Perez",
      coteroDocument: "1056507092",
      coteroKey: "doc:1056507092",
      driverName: "Pedro Gomez",
      amount: 325498,
      privateVehicle: false,
    });
  });

  it("requires neither the driver nor the plate of a private vehicle", () => {
    const result = parseDraft(draft({ privateVehicle: true, driverName: "  " }));
    expect(result.issues).toEqual([]);
    expect(result.values).toMatchObject({ privateVehicle: true, driverName: "", vehiclePlate: "ABC123" });
    const noPlate = parseDraft(draft({ privateVehicle: true, vehiclePlate: " " }));
    expect(noPlate.issues).toEqual([]);
    expect(noPlate.values).toMatchObject({ privateVehicle: true, vehiclePlate: "" });
  });

  it("still requires the plate of a fleet vehicle", () => {
    expect(parseDraft(draft({ vehiclePlate: "" })).issues).toEqual([{ field: "vehiclePlate", kind: "missing" }]);
  });

  it("still requires the driver of a fleet vehicle", () => {
    expect(parseDraft(draft({ driverName: "" })).issues).toEqual([{ field: "driverName", kind: "missing" }]);
  });

  it("leaves the optional fields empty", () => {
    const result = parseDraft(draft({ remissions: "", trailerPlate: "", coteroDocument: "" }));
    expect(result.issues).toEqual([]);
    expect(result.values).toMatchObject({
      remissions: [],
      trailerPlate: null,
      coteroDocument: null,
      coteroKey: "name:juanperez",
    });
  });

  it("reports the required fields that are blank", () => {
    const result = parseDraft(
      draft({ receiptNumber: "", date: "", tons: "", vehiclePlate: "", coteroName: "", driverName: "", amount: "" }),
    );
    expect(result.values).toBeNull();
    expect(result.issues).toEqual(
      expect.arrayContaining([
        { field: "receiptNumber", kind: "missing" },
        { field: "date", kind: "missing" },
        { field: "tons", kind: "missing" },
        { field: "vehiclePlate", kind: "missing" },
        { field: "coteroName", kind: "missing" },
        { field: "driverName", kind: "missing" },
        { field: "amount", kind: "missing" },
      ]),
    );
  });

  it("does not require the destination", () => {
    const result = parseDraft(draft({ destination: "" }));
    expect(result.issues).toEqual([]);
    expect(result.values).toMatchObject({ destination: "" });
  });

  it("requires the driver", () => {
    const result = parseDraft(draft({ driverName: "  " }));
    expect(result.values).toBeNull();
    expect(result.issues).toEqual([{ field: "driverName", kind: "missing" }]);
  });

  it("reports text that cannot be read as a value", () => {
    const result = parseDraft(
      draft({ receiptNumber: "sin número", date: "11/11/2026", tons: "abc", amount: "mucho", coteroDocument: "12" }),
    );
    expect(result.values).toBeNull();
    expect(result.issues).toEqual(
      expect.arrayContaining([
        { field: "receiptNumber", kind: "invalid" },
        { field: "date", kind: "invalid" },
        { field: "tons", kind: "invalid" },
        { field: "amount", kind: "invalid" },
        { field: "coteroDocument", kind: "invalid" },
      ]),
    );
  });

  it("rejects dates that do not exist", () => {
    expect(parseDraft(draft({ date: "2026-02-30" })).issues).toContainEqual({ field: "date", kind: "invalid" });
  });

  it("reads kilograms as tons", () => {
    expect(parseDraft(draft({ tons: "12.880 Kg" })).values?.tons).toBe(12.88);
  });

  it("ignores the bags of a ton receipt", () => {
    const result = parseDraft(draft({ bags: "abc" }));
    expect(result.issues).toEqual([]);
    expect(result.values).toMatchObject({ payUnit: "ton", tons: 33.213, bags: null });
  });

  describe("fixed value", () => {
    const fixed = (over: Partial<ReceiptDraft> = {}) => draft({ payUnit: "fixed", tons: "", bags: "", amount: "$ 250.000", ...over });

    it("needs no quantity and stores none", () => {
      const result = parseDraft(fixed());
      expect(result.issues).toEqual([]);
      expect(result.values).toMatchObject({ payUnit: "fixed", tons: null, bags: null, amount: 250000 });
    });

    it("ignores whatever was typed as tons or bags", () => {
      const result = parseDraft(fixed({ tons: "33.213", bags: "350" }));
      expect(result.values).toMatchObject({ payUnit: "fixed", tons: null, bags: null });
      expect(parseDraft(fixed({ tons: "abc", bags: "abc" })).issues).toEqual([]);
    });

    it("still requires the amount", () => {
      expect(parseDraft(fixed({ amount: "" })).issues).toEqual([{ field: "amount", kind: "missing" }]);
    });
  });

  describe("paid per bag", () => {
    const bagDraft = (over: Partial<ReceiptDraft> = {}) => draft({ payUnit: "bag", bags: "350 bultos", tons: "", ...over });

    it("requires the bags and not the tons", () => {
      const result = parseDraft(bagDraft());
      expect(result.issues).toEqual([]);
      expect(result.values).toMatchObject({ payUnit: "bag", bags: 350, tons: null });
      expect(parseDraft(bagDraft({ bags: "" })).issues).toEqual([{ field: "bags", kind: "missing" }]);
    });

    it("reads thousands and refuses decimals", () => {
      expect(parseDraft(bagDraft({ bags: "1.250" })).values?.bags).toBe(1250);
      expect(parseDraft(bagDraft({ bags: "153,5" })).values?.bags).toBe(153.5);
      expect(parseDraft(bagDraft({ bags: "12.25" })).issues).toEqual([{ field: "bags", kind: "invalid" }]);
    });

    it("keeps the tons when they are given, and never derives them", () => {
      expect(parseDraft(bagDraft({ tons: "17.5" })).values).toMatchObject({ bags: 350, tons: 17.5 });
      expect(parseDraft(bagDraft()).values?.tons).toBeNull();
    });

    it("refuses tons that are written but unreadable", () => {
      expect(parseDraft(bagDraft({ tons: "abc" })).issues).toEqual([{ field: "tons", kind: "invalid" }]);
    });
  });
});

describe("duplicateNumbers", () => {
  it("lists the numbers written more than once, ignoring blanks", () => {
    expect([...duplicateNumbers(["T-1", "T-2", "T-1", null, null])]).toEqual(["T-1"]);
    expect(duplicateNumbers([]).size).toBe(0);
  });
});

describe("draftIssues", () => {
  const none = new Set<string>();

  it("flags a number already in the database", () => {
    const result = draftIssues(draft(), { existingNumbers: new Set(["T-0248"]), batchDuplicates: none, tariffs: TARIFFS });
    expect(result.duplicate).toBe("database");
  });

  it("flags a number repeated in the same batch", () => {
    const result = draftIssues(draft(), { existingNumbers: none, batchDuplicates: new Set(["T-0248"]), tariffs: TARIFFS });
    expect(result.duplicate).toBe("batch");
  });

  it("flags an amount away from tons times tariff", () => {
    const high = draftIssues(draft({ amount: "$500.000" }), { existingNumbers: none, batchDuplicates: none, tariffs: TARIFFS });
    expect(high.mismatch).toBe(true);
    const fine = draftIssues(draft(), { existingNumbers: none, batchDuplicates: none, tariffs: TARIFFS });
    expect(fine.mismatch).toBe(false);
    expect(fine.duplicate).toBeNull();
    expect(fine.blocked).toBe(false);
  });

  it("says what the tariff expects when the amount is off, and nothing otherwise", () => {
    const context = { existingNumbers: none, batchDuplicates: none, tariffs: TARIFFS };
    const fine = draftIssues(draft(), context);
    const high = draftIssues(draft({ amount: "$500.000" }), context);
    expect(high.expectedAmount).not.toBeNull();
    expect(high.expectedAmount).toBeGreaterThan(0);
    expect(high.expectedAmount).not.toBe(500000);
    expect(fine.expectedAmount).toBeNull();
  });

  it("never compares a fixed-value receipt with a tariff", () => {
    const context = { existingNumbers: none, batchDuplicates: none, tariffs: TARIFFS };
    const review = draftIssues(draft({ payUnit: "fixed", tons: "10", amount: "999999" }), context);
    expect(review).toMatchObject({ mismatch: false, expectedAmount: null, blocked: false });
  });

  it("prices a bag receipt with the per-bag tariff", () => {
    const bag = { payUnit: "bag" as const, bags: "350", tons: "" };
    const context = { existingNumbers: none, batchDuplicates: none, tariffs: TARIFFS };
    expect(draftIssues(draft({ ...bag, amount: "157500" }), context)).toMatchObject({ mismatch: false, expectedAmount: null, blocked: false });
    const off = draftIssues(draft({ ...bag, amount: "300000" }), context);
    expect(off.mismatch).toBe(true);
    expect(off.expectedAmount).toBe(157500);
    expect(draftIssues(draft({ ...bag, bags: "" }), context).blocked).toBe(true);
  });

  it("blocks saving on missing fields and on duplicates, never on a mismatch alone", () => {
    expect(draftIssues(draft({ amount: "" }), { existingNumbers: none, batchDuplicates: none, tariffs: TARIFFS }).blocked).toBe(true);
    expect(draftIssues(draft(), { existingNumbers: new Set(["T-0248"]), batchDuplicates: none, tariffs: TARIFFS }).blocked).toBe(true);
    expect(draftIssues(draft({ amount: "$500.000" }), { existingNumbers: none, batchDuplicates: none, tariffs: TARIFFS }).blocked).toBe(false);
  });

  describe("against the fleet", () => {
    const fleet = {
      vehicles: [
        { id: 1, plate: "ABC-123", isTrailer: false },
        { id: 2, plate: "R-21396", isTrailer: true },
      ],
      drivers: [{ id: 1, name: "Pedro Gomez" }],
    };
    const context = { existingNumbers: none, batchDuplicates: none, tariffs: TARIFFS, fleet };

    it("passes names that are in the fleet", () => {
      const result = draftIssues(draft(), context);
      expect(result.issues).toEqual([]);
      expect(result.blocked).toBe(false);
    });

    it("blocks a plate, a trailer or a driver that is not in the fleet", () => {
      const result = draftIssues(draft({ vehiclePlate: "ZZZ-999", trailerPlate: "Q-00000", driverName: "Zoila" }), context);
      expect(result.issues).toEqual([
        { field: "vehiclePlate", kind: "not-in-fleet" },
        { field: "trailerPlate", kind: "not-in-fleet" },
        { field: "driverName", kind: "not-in-fleet" },
      ]);
      expect(result.blocked).toBe(true);
    });

    it("skips the fleet for a private vehicle: no not-in-fleet issue, driver optional", () => {
      const result = draftIssues(draft({ privateVehicle: true, vehiclePlate: "ZZZ-999", trailerPlate: "Q-00000", driverName: "" }), context);
      expect(result.issues).toEqual([]);
      expect(result.blocked).toBe(false);
    });

    it("does not report twice a field that is missing", () => {
      const result = draftIssues(draft({ driverName: "" }), context);
      expect(result.issues).toEqual([{ field: "driverName", kind: "missing" }]);
    });
  });
});

const row = (over: Partial<ReceiptRow>): ReceiptRow => ({
  id: 1,
  receiptNumber: "T-1",
  date: "2026-11-01",
  destination: "Finca La Esperanza",
  remissions: [],
  payUnit: "ton",
  tons: 10,
  bags: null,
  vehiclePlate: "ABC123",
  trailerPlate: null,
  coteroKey: "doc:111111",
  coteroName: "Juan Perez",
  coteroDocument: "111111",
  driverName: "Pedro",
  amount: 98000,
  tariffPerTon: 9800,
  tariffPerBag: null,
  expectedAmount: 98000,
  amountMismatch: false,
  filePath: null,
  pageNumber: null,
  status: "pending",
  settlementId: null,
  settlementNumber: null,
  privateVehicle: false,
  ...over,
});

describe("filterReceipts", () => {
  const rows = [
    row({ id: 1, date: "2026-11-01" }),
    row({ id: 2, date: "2026-11-10", coteroKey: "name:maria", coteroName: "Maria", status: "settled" }),
    row({ id: 3, date: "2026-11-20", vehiclePlate: "XYZ987", destination: "Hacienda El Roble", status: "paid" }),
  ];
  const all = NO_RECEIPT_FILTERS;

  it("keeps everything without filters", () => {
    expect(filterReceipts(rows, all)).toHaveLength(3);
  });

  it("filters by date range, inclusive", () => {
    expect(filterReceipts(rows, { ...all, from: "2026-11-10", to: "2026-11-20" }).map((r) => r.id)).toEqual([2, 3]);
    expect(filterReceipts(rows, { ...all, to: "2026-11-01" }).map((r) => r.id)).toEqual([1]);
  });

  it("filters by cotero key and by status", () => {
    expect(filterReceipts(rows, { ...all, coteroKey: "name:maria" }).map((r) => r.id)).toEqual([2]);
    expect(filterReceipts(rows, { ...all, status: "paid" }).map((r) => r.id)).toEqual([3]);
  });

  it("searches by cotero name or cédula ignoring accents and case", () => {
    const people = [
      row({ id: 1, coteroName: "José Pérez", coteroDocument: "1056507092" }),
      row({ id: 2, coteroKey: "name:maria", coteroName: "Maria", coteroDocument: null }),
    ];
    expect(filterReceipts(people, { ...all, search: "jose perez" }).map((r) => r.id)).toEqual([1]);
    expect(filterReceipts(people, { ...all, search: "1056507" }).map((r) => r.id)).toEqual([1]);
    expect(filterReceipts(people, { ...all, search: "MARIA" }).map((r) => r.id)).toEqual([2]);
    expect(filterReceipts(people, { ...all, search: "   " })).toHaveLength(2);
  });

  it("filters by plate ignoring the hyphen and the case", () => {
    expect(filterReceipts(rows, { ...all, plate: "xyz-987" }).map((r) => r.id)).toEqual([3]);
  });

  it("filters by destination ignoring accents and case", () => {
    expect(filterReceipts(rows, { ...all, destination: "hacienda el róble" }).map((r) => r.id)).toEqual([3]);
  });
});

describe("totalsOfReceipts", () => {
  it("adds the count, the tons and the amount", () => {
    const totals = totalsOfReceipts([row({ tons: 10.5, amount: 100 }), row({ tons: 0.25, amount: 50 })]);
    expect(totals).toEqual({ count: 2, tons: 10.75, bags: 0, fixed: 0, amount: 150 });
  });

  it("adds tons and bags apart, whatever the unit of each receipt", () => {
    const totals = totalsOfReceipts([
      row({ tons: 10, amount: 100 }),
      row({ payUnit: "bag", tons: null, bags: 350, amount: 50 }),
      row({ payUnit: "bag", tons: 2.5, bags: 900, amount: 70 }),
    ]);
    expect(totals).toEqual({ count: 3, tons: 12.5, bags: 1250, fixed: 0, amount: 220 });
  });

  it("counts a fixed-value receipt and its money, but no tons or bags", () => {
    const totals = totalsOfReceipts([row({ tons: 10, amount: 100 }), row({ payUnit: "fixed", tons: null, bags: null, amount: 250000 })]);
    expect(totals).toEqual({ count: 2, tons: 10, bags: 0, fixed: 1, amount: 250100 });
  });

  it("adds half bags without a floating tail", () => {
    const totals = totalsOfReceipts([
      row({ payUnit: "bag", tons: null, bags: 153.5, amount: 50 }),
      row({ payUnit: "bag", tons: null, bags: 0.1, amount: 50 }),
      row({ payUnit: "bag", tons: null, bags: 0.2, amount: 50 }),
    ]);
    expect(totals.bags).toBe(153.8);
  });

  it("is zero without receipts", () => {
    expect(totalsOfReceipts([])).toEqual({ count: 0, tons: 0, bags: 0, fixed: 0, amount: 0 });
  });
});
