import { describe, expect, it, vi } from "vitest";
import type { VehicleStatus } from "@/modules/alerts/domain/alert-status";
import { RuleError } from "@/modules/vehicles/domain/vehicle-rules";
import {
  createPettyCashCommands,
  LedgerNumberTakenError,
  PettyCashError,
  type AttachmentUpload,
  type LogbookDuplicate,
  type PettyCashPorts,
  type PettyCashStorage,
} from "./petty-cash-commands";
import type { ExpenseInput, LedgerInput } from "./petty-cash-schemas";

const USER = "user-1";

const ledgerInput = (over: Partial<LedgerInput> = {}): LedgerInput => ({
  date: "2026-11-07",
  compenseAmount: 1_000_000,
  openingBalance: null,
  ...over,
});

const expenseInput = (over: Partial<ExpenseInput> = {}): ExpenseInput => ({
  detail: "Papel",
  invoiceNumber: null,
  efk: null,
  nit: "1073382044",
  supplierName: "Papelería X",
  company: "FABIAN PAEZ",
  responsibilityType: "none_active",
  vehicle: "ABC 123",
  extraVehicles: [],
  value: 45_000,
  logbook: null,
  logbookDuplicate: null,
  ...over,
});

const FLEET = [
  { id: 7, plate: "ABC-123" },
  { id: 8, plate: "DEF-456" },
  { id: 9, plate: "GHI-789" },
];

function ports(over: Partial<PettyCashPorts> = {}): PettyCashPorts {
  return {
    listLedgerKeys: vi.fn(async () => [{ id: 1, date: "2026-10-01", number: 1 }]),
    setInitialBalance: vi.fn(async () => undefined),
    insertLedger: vi.fn(async () => ({ id: 9 })),
    updateLedger: vi.fn(async () => true),
    findLedger: vi.fn(async () => ({ id: 1, date: "2026-10-01" })),
    deleteLedger: vi.fn(async () => ["u/a.pdf"] as string[] | null),
    findVehicleByPlate: vi.fn(async (plate: string) => FLEET.find((v) => v.plate === plate) ?? null),
    insertExpense: vi.fn(async () => ({ id: 55 })),
    findExpense: vi.fn(async () => ({
      id: 4,
      ledgerId: 1,
      attachmentPath: "u/old.pdf" as string | null,
      needsReview: false,
      logbookVehicleIds: [] as number[],
    })),
    updateExpense: vi.fn(async () => true),
    deleteExpense: vi.fn(async () => true),
    findVehicleStatus: vi.fn(async () => "ACTIVE" as VehicleStatus | null),
    findUnlinkedService: vi.fn(async () => null as LogbookDuplicate | null),
    upsertSupplier: vi.fn(async () => undefined),
    listOwners: vi.fn(async () => [{ id: 3, name: "FABIAN PAEZ" }]),
    listInvoiceNumbers: vi.fn(async () => [] as Array<string | null>),
    listFleet: vi.fn(async () => [{ id: 7, plate: "ABC-123" }]),
    listSuppliers: vi.fn(async () => []),
    ...over,
  };
}

const storage = (): PettyCashStorage => ({
  put: vi.fn(async () => undefined),
  get: vi.fn(async () => null),
  remove: vi.fn(async () => undefined),
});

const pdf = (over: Partial<AttachmentUpload> = {}): AttachmentUpload => ({
  fileName: "factura.pdf",
  mimeType: "application/pdf",
  data: Buffer.from("%PDF-1.7 x"),
  ...over,
});

describe("createLedger", () => {
  it("stores the typed opening balance for the first ledger of the user", async () => {
    const p = ports({ listLedgerKeys: vi.fn(async () => []) });
    await createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput({ openingBalance: 200_000 }));
    expect(p.setInitialBalance).toHaveBeenCalledWith(USER, 200_000);
    expect(p.insertLedger).toHaveBeenCalledWith(USER, { date: "2026-11-07", compenseAmount: 1_000_000, number: 1 });
  });

  it("starts from zero when the first opening balance is left blank", async () => {
    const p = ports({ listLedgerKeys: vi.fn(async () => []) });
    await createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput());
    expect(p.setInitialBalance).toHaveBeenCalledWith(USER, 0);
  });

  it("never touches the initial balance once there are ledgers and the new one is not the first", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput({ openingBalance: 5 }));
    expect(p.setInitialBalance).not.toHaveBeenCalled();
    expect(p.insertLedger).toHaveBeenCalled();
  });

  it("stores the typed opening balance when the new ledger is dated before every existing one", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput({ date: "2026-09-30", openingBalance: 750_000 }));
    expect(p.setInitialBalance).toHaveBeenCalledWith(USER, 750_000);
    expect(p.insertLedger).toHaveBeenCalledWith(USER, { date: "2026-09-30", compenseAmount: 1_000_000, number: 2 });
  });

  it("starts from zero when a new first ledger is saved without an opening balance", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput({ date: "2026-09-30" }));
    expect(p.setInitialBalance).toHaveBeenCalledWith(USER, 0);
  });

  it("ignores the opening balance of a ledger dated the same day as the earliest", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput({ date: "2026-10-01", openingBalance: 9 }));
    expect(p.setInitialBalance).not.toHaveBeenCalled();
  });
});

describe("createLedger numbering", () => {
  it("gives the first ledger of a user the number 1 and returns it with its id", async () => {
    const p = ports({ listLedgerKeys: vi.fn(async () => []) });
    const created = await createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput());
    expect(created).toEqual({ id: 9, number: 1 });
  });

  it("takes the number after the highest one even when it is backdated or earlier ones were deleted", async () => {
    const p = ports({
      listLedgerKeys: vi.fn(async () => [
        { id: 4, date: "2026-10-01", number: 7 },
        { id: 2, date: "2026-11-01", number: 3 },
      ]),
    });
    const created = await createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput({ date: "2026-01-01" }));
    expect(p.insertLedger).toHaveBeenCalledWith(USER, { date: "2026-01-01", compenseAmount: 1_000_000, number: 8 });
    expect(created.number).toBe(8);
  });

  it("re-reads the numbers and retries when a concurrent create took the number", async () => {
    const listLedgerKeys = vi
      .fn()
      .mockResolvedValueOnce([{ id: 1, date: "2026-10-01", number: 1 }])
      .mockResolvedValueOnce([
        { id: 1, date: "2026-10-01", number: 1 },
        { id: 2, date: "2026-10-02", number: 2 },
      ]);
    const insertLedger = vi.fn().mockRejectedValueOnce(new LedgerNumberTakenError()).mockResolvedValueOnce({ id: 10 });
    const p = ports({ listLedgerKeys, insertLedger });
    const created = await createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput());
    expect(insertLedger).toHaveBeenNthCalledWith(2, USER, { date: "2026-11-07", compenseAmount: 1_000_000, number: 3 });
    expect(created).toEqual({ id: 10, number: 3 });
  });

  it("gives up after a few collisions", async () => {
    const insertLedger = vi.fn().mockRejectedValue(new LedgerNumberTakenError());
    const p = ports({ insertLedger });
    await expect(createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput())).rejects.toThrow(LedgerNumberTakenError);
    expect(insertLedger).toHaveBeenCalledTimes(5);
  });

  it("does not swallow other insert errors", async () => {
    const p = ports({ insertLedger: vi.fn().mockRejectedValue(new Error("db down")) });
    await expect(createPettyCashCommands(p, storage()).createLedger(USER, ledgerInput())).rejects.toThrow("db down");
    expect(p.insertLedger).toHaveBeenCalledTimes(1);
  });
});

describe("updateLedger", () => {
  it("changes the initial balance only when editing the chronologically first ledger", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).updateLedger(USER, 1, ledgerInput({ openingBalance: 300 }));
    expect(p.setInitialBalance).toHaveBeenCalledWith(USER, 300);
  });

  it("ignores a typed opening balance on a later ledger", async () => {
    const p = ports({
      findLedger: vi.fn(async () => ({ id: 2, date: "2026-11-01" })),
      listLedgerKeys: vi.fn(async () => [
        { id: 1, date: "2026-10-01", number: 1 },
        { id: 2, date: "2026-11-01", number: 2 },
      ]),
    });
    await createPettyCashCommands(p, storage()).updateLedger(USER, 2, ledgerInput({ openingBalance: 300 }));
    expect(p.setInitialBalance).not.toHaveBeenCalled();
    expect(p.updateLedger).toHaveBeenCalled();
  });

  it("stores the opening balance when moving the date makes the ledger the first", async () => {
    const keys = [
      { id: 1, date: "2026-10-01", number: 1 },
      { id: 2, date: "2026-11-01", number: 2 },
    ];
    const p = ports({
      findLedger: vi.fn(async () => ({ id: 2, date: "2026-11-01" })),
      listLedgerKeys: vi.fn(async () => keys),
    });
    await createPettyCashCommands(p, storage()).updateLedger(USER, 2, ledgerInput({ date: "2026-09-15", openingBalance: 400 }));
    expect(p.setInitialBalance).toHaveBeenCalledWith(USER, 400);
  });

  it("leaves the initial balance when none is typed", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).updateLedger(USER, 1, ledgerInput());
    expect(p.setInitialBalance).not.toHaveBeenCalled();
  });

  it("refuses a ledger of another user", async () => {
    const p = ports({ findLedger: vi.fn(async () => null) });
    await expect(createPettyCashCommands(p, storage()).updateLedger(USER, 1, ledgerInput())).rejects.toThrow(PettyCashError);
    expect(p.updateLedger).not.toHaveBeenCalled();
  });
});

describe("deleteLedger", () => {
  it("removes the stored attachments of its expenses", async () => {
    const s = storage();
    await createPettyCashCommands(ports(), s).deleteLedger(USER, 1);
    expect(s.remove).toHaveBeenCalledWith(["u/a.pdf"]);
  });

  it("refuses a ledger of another user", async () => {
    const p = ports({ deleteLedger: vi.fn(async () => null) });
    await expect(createPettyCashCommands(p, storage()).deleteLedger(USER, 1)).rejects.toThrow(PettyCashError);
  });

  it("does not fail when the files cannot be removed", async () => {
    const s = storage();
    vi.mocked(s.remove).mockRejectedValue(new Error("down"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(createPettyCashCommands(ports(), s).deleteLedger(USER, 1)).resolves.toBeUndefined();
    spy.mockRestore();
  });
});

describe("addExpense", () => {
  it("links a fleet vehicle by its plate", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput(), null);
    expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ vehicleId: 7, vehicleLabel: "ABC-123", attachment: null }));
  });

  it("keeps free text, in capitals, when it is not a fleet vehicle", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ vehicle: "planta f. miramar" }), null);
    expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ vehicleId: null, vehicleLabel: "PLANTA F. MIRAMAR" }));
  });

  it("refuses a ledger of another user", async () => {
    const p = ports({ findLedger: vi.fn(async () => null) });
    await expect(createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput(), null)).rejects.toThrow(PettyCashError);
    expect(p.insertExpense).not.toHaveBeenCalled();
  });

  it("saves the issuing supplier in the catalog", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput(), null);
    expect(p.upsertSupplier).toHaveBeenCalledWith({ nit: "1073382044", supplierName: "Papelería X", responsibilityType: "none_active" });
  });

  it("does not touch the catalog without a supplier name or responsibility", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ supplierName: null, responsibilityType: null }), null);
    expect(p.upsertSupplier).not.toHaveBeenCalled();
  });

  it("links the owner the invoice is billed to and keeps its canonical name", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ company: "fabián páez" }), null);
    expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ ownerId: 3, company: "FABIAN PAEZ" }));
  });

  it("refuses a billed company that is not one of the existing companies", async () => {
    const p = ports();
    await expect(
      createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ company: "Otra SAS" }), null),
    ).rejects.toThrow("Elige una empresa de la lista.");
    expect(p.insertExpense).not.toHaveBeenCalled();
  });

  it("allows leaving the billed company empty (the expense stays pending)", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ company: null }), null);
    expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ ownerId: null, company: null }));
  });

  it("saves a manual expense as reviewed and not duplicated", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ invoiceNumber: "FE-1" }), null);
    expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ needsReview: false, possibleDuplicate: false }));
  });

  it("flags a possible duplicate: same NIT and invoice number as another expense of the user", async () => {
    const p = ports({ listInvoiceNumbers: vi.fn(async () => ["fe 1"]) });
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ invoiceNumber: "FE-1" }), null);
    expect(p.listInvoiceNumbers).toHaveBeenCalledWith(USER, "1073382044", undefined);
    expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ possibleDuplicate: true }));
  });

  it("uploads the attachment before inserting the row", async () => {
    const p = ports();
    const s = storage();
    await createPettyCashCommands(p, s).addExpense(USER, 1, expenseInput(), pdf());
    expect(s.put).toHaveBeenCalledTimes(1);
    const inserted = vi.mocked(p.insertExpense).mock.calls[0][1];
    expect(inserted.attachment).toEqual({ path: expect.stringContaining(`${USER}/`), name: "factura.pdf", mimeType: "application/pdf" });
  });

  it("removes the uploaded object when the insert fails", async () => {
    const p = ports({ insertExpense: vi.fn(async () => Promise.reject(new Error("db"))) });
    const s = storage();
    await expect(createPettyCashCommands(p, s).addExpense(USER, 1, expenseInput(), pdf())).rejects.toThrow("db");
    expect(s.remove).toHaveBeenCalledTimes(1);
  });

  it("refuses an unsupported or oversized attachment before storing", async () => {
    const s = storage();
    const cmds = createPettyCashCommands(ports(), s);
    await expect(cmds.addExpense(USER, 1, expenseInput(), pdf({ mimeType: "text/plain" }))).rejects.toThrow(PettyCashError);
    await expect(cmds.addExpense(USER, 1, expenseInput(), pdf({ data: Buffer.alloc(5 * 1024 * 1024) }))).rejects.toThrow(PettyCashError);
    expect(s.put).not.toHaveBeenCalled();
  });

  it("judges an attachment by its bytes, not by the type the browser declared", async () => {
    const s = storage();
    const cmds = createPettyCashCommands(ports(), s);
    // An HTML page sent as a PDF is refused.
    await expect(cmds.addExpense(USER, 1, expenseInput(), pdf({ data: Buffer.from("<html><script>") }))).rejects.toThrow(PettyCashError);
    expect(s.put).not.toHaveBeenCalled();
    // A real PNG declared as JPEG is stored as what it is.
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
    await cmds.addExpense(USER, 1, expenseInput(), pdf({ fileName: "foto.jpg", mimeType: "image/jpeg", data: png }));
    expect(s.put).toHaveBeenCalledWith(expect.any(String), png, "image/png");
  });
});

describe("updateExpense", () => {
  it("marks the expense as reviewed", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(), { upload: null, remove: false });
    expect(vi.mocked(p.updateExpense).mock.calls[0][1]).toMatchObject({ needsReview: false });
  });

  it("looks for duplicates among the other expenses only", async () => {
    const p = ports({ listInvoiceNumbers: vi.fn(async () => ["FE-1"]) });
    await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput({ invoiceNumber: "FE-1" }), { upload: null, remove: false });
    expect(p.listInvoiceNumbers).toHaveBeenCalledWith(USER, "1073382044", 4);
    expect(vi.mocked(p.updateExpense).mock.calls[0][1]).toMatchObject({ possibleDuplicate: true });
  });

  it("keeps the current attachment by default", async () => {
    const p = ports();
    const s = storage();
    await createPettyCashCommands(p, s).updateExpense(USER, 4, expenseInput(), { upload: null, remove: false });
    expect(vi.mocked(p.updateExpense).mock.calls[0][1].attachment).toBeUndefined();
    expect(s.remove).not.toHaveBeenCalled();
  });

  it("replaces the attachment and removes the old object", async () => {
    const p = ports();
    const s = storage();
    await createPettyCashCommands(p, s).updateExpense(USER, 4, expenseInput(), { upload: pdf(), remove: false });
    expect(vi.mocked(p.updateExpense).mock.calls[0][1].attachment).toMatchObject({ name: "factura.pdf" });
    expect(s.remove).toHaveBeenCalledWith(["u/old.pdf"]);
  });

  it("drops the attachment when asked", async () => {
    const p = ports();
    const s = storage();
    await createPettyCashCommands(p, s).updateExpense(USER, 4, expenseInput(), { upload: null, remove: true });
    expect(vi.mocked(p.updateExpense).mock.calls[0][1].attachment).toBeNull();
    expect(s.remove).toHaveBeenCalledWith(["u/old.pdf"]);
  });

  it("refuses an expense of another user", async () => {
    const p = ports({ findExpense: vi.fn(async () => null) });
    await expect(
      createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(), { upload: null, remove: false }),
    ).rejects.toThrow(PettyCashError);
  });
});

describe("deleteExpense", () => {
  it("deletes the row and its stored file", async () => {
    const s = storage();
    await createPettyCashCommands(ports(), s).deleteExpense(USER, 4);
    expect(s.remove).toHaveBeenCalledWith(["u/old.pdf"]);
  });

  it("refuses an expense of another user", async () => {
    const p = ports({ findExpense: vi.fn(async () => null) });
    await expect(createPettyCashCommands(p, storage()).deleteExpense(USER, 4)).rejects.toThrow(PettyCashError);
    expect(p.deleteExpense).not.toHaveBeenCalled();
  });
});

describe("sending an expense to the logbook", () => {
  const LEDGER_DATE = "2026-12-20";
  const onLedger = (over: Partial<PettyCashPorts> = {}) =>
    ports({ findLedger: vi.fn(async () => ({ id: 1, date: LEDGER_DATE })), ...over });
  const checked = (over: Partial<NonNullable<ExpenseInput["logbook"]>> = {}) => ({
    logbook: { kind: "CORRECTIVE" as const, km: 1_200, ...over },
  });
  const entry = {
    vehicleId: 7,
    date: LEDGER_DATE,
    kind: "CORRECTIVE",
    description: "Papel",
    provider: "Papelería X",
    price: 45_000,
    km: 1_200,
    notes: null,
  };
  const noRepair = { id: 4, ledgerId: 1, attachmentPath: null, needsReview: false, logbookVehicleIds: [] as number[] };
  const existing: LogbookDuplicate = {
    id: 31,
    date: LEDGER_DATE,
    kind: "PREVENTIVE",
    description: "Revisión",
    provider: null,
    price: 45_000,
    km: null,
  };

  describe("addExpense", () => {
    it("creates the entry with the expense's data, in the same write", async () => {
      const p = onLedger();
      const result = await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput(checked()), null);
      expect(result).toEqual({ duplicate: null, expenseId: 55 });
      expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ logbook: { entries: [entry], adoptServiceId: null } }));
    });

    it("sends no entry when the checkbox is off", async () => {
      const p = onLedger();
      await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput(), null);
      expect(vi.mocked(p.insertExpense).mock.calls[0][1].logbook ?? null).toBeNull();
      expect(p.findUnlinkedService).not.toHaveBeenCalled();
    });

    it("accepts an old ledger: there is no date cutoff", async () => {
      const p = ports(); // its default ledger is dated 2026-10-01
      await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput(checked()), pdf());
      expect(p.insertExpense).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ logbook: { entries: [{ ...entry, date: "2026-10-01" }], adoptServiceId: null } }),
      );
    });

    it("refuses an expense that is not for a fleet vehicle", async () => {
      const p = onLedger();
      await expect(
        createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ vehicle: "planta miramar", ...checked() }), null),
      ).rejects.toThrow(/vehículo de la flota/);
      expect(p.insertExpense).not.toHaveBeenCalled();
    });

    it("refuses a sold vehicle", async () => {
      const p = onLedger({ findVehicleStatus: vi.fn(async () => "SOLD" as const) });
      await expect(createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput(checked()), null)).rejects.toThrow(RuleError);
      expect(p.insertExpense).not.toHaveBeenCalled();
    });

    it("asks before duplicating an unlinked entry of the same vehicle, date and price, saving nothing", async () => {
      const p = onLedger({ findUnlinkedService: vi.fn(async () => existing) });
      const s = storage();
      const result = await createPettyCashCommands(p, s).addExpense(USER, 1, expenseInput(checked()), pdf());
      expect(result).toEqual({ duplicate: existing });
      expect(p.findUnlinkedService).toHaveBeenCalledWith({ vehicleId: 7, date: LEDGER_DATE, price: 45_000 });
      expect(p.insertExpense).not.toHaveBeenCalled();
      expect(s.put).not.toHaveBeenCalled();
    });

    it("links the existing entry when the user chose so", async () => {
      const p = onLedger({ findUnlinkedService: vi.fn(async () => existing) });
      const input = expenseInput({ ...checked(), logbookDuplicate: { action: "link", serviceId: 31 } });
      const result = await createPettyCashCommands(p, storage()).addExpense(USER, 1, input, null);
      expect(result).toEqual({ duplicate: null, expenseId: 55 });
      expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ logbook: { entries: [entry], adoptServiceId: 31 } }));
    });

    it("creates a new entry anyway when the user chose so", async () => {
      const p = onLedger({ findUnlinkedService: vi.fn(async () => existing) });
      const input = expenseInput({ ...checked(), logbookDuplicate: { action: "create" } });
      await createPettyCashCommands(p, storage()).addExpense(USER, 1, input, null);
      expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ logbook: { entries: [entry], adoptServiceId: null } }));
    });
  });

  describe("updateExpense", () => {
    const change = { upload: null, remove: false };

    it("reads the date from the expense's ledger", async () => {
      const p = onLedger({ findExpense: vi.fn(async () => ({ ...noRepair, ledgerId: 5 })) });
      await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(checked()), change);
      expect(p.findLedger).toHaveBeenCalledWith(USER, 5);
    });

    it("creates the entry when the box is checked on an expense that had none", async () => {
      const p = onLedger({ findExpense: vi.fn(async () => noRepair) });
      const result = await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(checked()), change);
      expect(result).toEqual({ duplicate: null, expenseId: 4 });
      expect(vi.mocked(p.updateExpense).mock.calls[0][1].logbook).toEqual({ entries: [entry], adoptServiceId: null });
    });

    it("updates the linked entry without asking about duplicates", async () => {
      const p = onLedger({
        findExpense: vi.fn(async () => ({ ...noRepair, logbookVehicleIds: [7] })),
        findUnlinkedService: vi.fn(async () => existing),
      });
      const result = await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(checked({ km: null })), change);
      expect(result).toEqual({ duplicate: null, expenseId: 4 });
      expect(p.findUnlinkedService).not.toHaveBeenCalled();
      expect(vi.mocked(p.updateExpense).mock.calls[0][1].logbook).toEqual({ entries: [{ ...entry, km: null }], adoptServiceId: null });
    });

    it("deletes the linked entry when the box is unchecked", async () => {
      const p = onLedger({ findExpense: vi.fn(async () => ({ ...noRepair, logbookVehicleIds: [7] })) });
      await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(), change);
      expect(vi.mocked(p.updateExpense).mock.calls[0][1].logbook).toBeNull();
    });

    it("lets a linked expense be unchecked even when it can no longer be sent (sold vehicle, no value)", async () => {
      const p = onLedger({
        findExpense: vi.fn(async () => ({ ...noRepair, logbookVehicleIds: [7] })),
        findVehicleStatus: vi.fn(async () => "SOLD" as const),
      });
      await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(), change);
      expect(vi.mocked(p.updateExpense).mock.calls[0][1].logbook).toBeNull();
    });

    it("sends an expense that needed review to the logbook in the same save", async () => {
      const p = onLedger({ findExpense: vi.fn(async () => ({ ...noRepair, needsReview: true })) });
      await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(checked()), change);
      const written = vi.mocked(p.updateExpense).mock.calls[0][1];
      expect(written).toMatchObject({ needsReview: false });
      expect(written.logbook).toEqual({ entries: [entry], adoptServiceId: null });
    });

    it("asks about a duplicate before touching anything, uploading nothing", async () => {
      const p = onLedger({ findExpense: vi.fn(async () => noRepair), findUnlinkedService: vi.fn(async () => existing) });
      const s = storage();
      const result = await createPettyCashCommands(p, s).updateExpense(USER, 4, expenseInput(checked()), { upload: pdf(), remove: false });
      expect(result).toEqual({ duplicate: existing });
      expect(p.updateExpense).not.toHaveBeenCalled();
      expect(s.put).not.toHaveBeenCalled();
    });

    it("refuses an expense whose ledger is not the user's", async () => {
      const p = onLedger({ findLedger: vi.fn(async () => null) });
      await expect(createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(checked()), change)).rejects.toThrow(PettyCashError);
    });
  });
});

describe("an expense shared by several vehicles", () => {
  const shared = { vehicle: "abc 123", extraVehicles: ["def 456", "GHI-789"] };
  const change = { upload: null, remove: false };
  const LEDGER_DATE = "2026-12-20";
  const onLedger = (over: Partial<PettyCashPorts> = {}) =>
    ports({ findLedger: vi.fn(async () => ({ id: 1, date: LEDGER_DATE })), ...over });
  const checked = { logbook: { kind: "CORRECTIVE" as const, km: null } };
  const entryOf = (vehicleId: number, notes: string | null) => ({
    vehicleId,
    date: LEDGER_DATE,
    kind: "CORRECTIVE",
    description: "Papel",
    provider: "Papelería X",
    price: 45_000,
    km: null,
    notes,
  });
  const existing: LogbookDuplicate = { id: 31, date: LEDGER_DATE, kind: "PREVENTIVE", description: "Revisión", provider: null, price: 45_000, km: null };

  it("keeps the first plate as the primary one and resolves the others against the fleet", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput(shared), null);
    expect(p.insertExpense).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        vehicleId: 7,
        vehicleLabel: "ABC-123",
        value: 45_000,
        extraVehicles: [
          { vehicleId: 8, plate: "DEF-456" },
          { vehicleId: 9, plate: "GHI-789" },
        ],
      }),
    );
  });

  it("has no extra vehicles by default", async () => {
    const p = ports();
    await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput(), null);
    expect(p.insertExpense).toHaveBeenCalledWith(1, expect.objectContaining({ extraVehicles: [] }));
  });

  it("refuses an extra plate that is not in the fleet, saving nothing", async () => {
    const p = ports();
    await expect(
      createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ extraVehicles: ["zzz 999"] }), null),
    ).rejects.toThrow("ZZZ 999 no es un vehículo de la flota.");
    expect(p.insertExpense).not.toHaveBeenCalled();
  });

  it("refuses a plate repeated, even when it is the primary one", async () => {
    const cmds = createPettyCashCommands(ports(), storage());
    await expect(cmds.addExpense(USER, 1, expenseInput({ extraVehicles: ["DEF-456", "def 456"] }), null)).rejects.toThrow(/repetida/);
    await expect(cmds.addExpense(USER, 1, expenseInput({ extraVehicles: ["abc-123"] }), null)).rejects.toThrow(/repetida/);
  });

  it("does not combine another destination with plates", async () => {
    const p = ports();
    await expect(
      createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ vehicle: "planta miramar", extraVehicles: ["DEF-456"] }), null),
    ).rejects.toThrow(/solo se combinan con placas de la flota/);
    expect(p.insertExpense).not.toHaveBeenCalled();
  });

  describe("in the logbook", () => {
    it("creates one entry per plate, each with the full value and the other plates in its note", async () => {
      const p = onLedger();
      await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ ...shared, ...checked }), null);
      expect(p.insertExpense).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          logbook: {
            entries: [
              entryOf(7, "Compartido con DEF-456, GHI-789"),
              entryOf(8, "Compartido con ABC-123, GHI-789"),
              entryOf(9, "Compartido con ABC-123, DEF-456"),
            ],
            adoptServiceId: null,
          },
        }),
      );
    });

    it("refuses when any of the vehicles was sold", async () => {
      const p = onLedger({ findVehicleStatus: vi.fn(async (id: number) => (id === 9 ? ("SOLD" as const) : ("ACTIVE" as const))) });
      await expect(
        createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ ...shared, ...checked }), null),
      ).rejects.toThrow(RuleError);
      expect(p.insertExpense).not.toHaveBeenCalled();
    });

    it("asks about a possible duplicate of any of the plates, saving nothing", async () => {
      const findUnlinkedService = vi.fn(async ({ vehicleId }: { vehicleId: number }) => (vehicleId === 8 ? existing : null));
      const p = onLedger({ findUnlinkedService });
      const result = await createPettyCashCommands(p, storage()).addExpense(USER, 1, expenseInput({ ...shared, ...checked }), null);
      expect(result).toEqual({ duplicate: { ...existing, plate: "DEF-456" } });
      expect(findUnlinkedService).toHaveBeenCalledWith({ vehicleId: 7, date: LEDGER_DATE, price: 45_000 });
      expect(findUnlinkedService).toHaveBeenCalledWith({ vehicleId: 8, date: LEDGER_DATE, price: 45_000 });
      expect(p.insertExpense).not.toHaveBeenCalled();
    });

    it("passes the chosen entry to adopt along with every entry to write", async () => {
      const p = onLedger({ findUnlinkedService: vi.fn(async ({ vehicleId }: { vehicleId: number }) => (vehicleId === 8 ? existing : null)) });
      const input = expenseInput({ ...shared, ...checked, logbookDuplicate: { action: "link", serviceId: 31 } });
      await createPettyCashCommands(p, storage()).addExpense(USER, 1, input, null);
      const written = vi.mocked(p.insertExpense).mock.calls[0][1].logbook;
      expect(written?.adoptServiceId).toBe(31);
      expect(written?.entries.map((e) => e.vehicleId)).toEqual([7, 8, 9]);
    });

    it("adds the entry of a new plate to a linked expense, asking about duplicates only for the new plate", async () => {
      const findUnlinkedService = vi.fn(async () => null as LogbookDuplicate | null);
      const p = onLedger({
        findExpense: vi.fn(async () => ({ id: 4, ledgerId: 1, attachmentPath: null, needsReview: false, logbookVehicleIds: [7] })),
        findUnlinkedService,
      });
      await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput({ vehicle: "abc 123", extraVehicles: ["def 456"], ...checked }), change);
      expect(findUnlinkedService).toHaveBeenCalledTimes(1);
      expect(findUnlinkedService).toHaveBeenCalledWith({ vehicleId: 8, date: LEDGER_DATE, price: 45_000 });
      expect(vi.mocked(p.updateExpense).mock.calls[0][1].logbook?.entries.map((e) => e.vehicleId)).toEqual([7, 8]);
    });

    it("writes only the remaining plates when one is removed, so the others keep their entries", async () => {
      const p = onLedger({
        findExpense: vi.fn(async () => ({ id: 4, ledgerId: 1, attachmentPath: null, needsReview: false, logbookVehicleIds: [7, 8, 9] })),
      });
      await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput({ vehicle: "abc 123", extraVehicles: ["ghi 789"], ...checked }), change);
      expect(vi.mocked(p.updateExpense).mock.calls[0][1].logbook).toEqual({
        entries: [entryOf(7, "Compartido con GHI-789"), entryOf(9, "Compartido con ABC-123")],
        adoptServiceId: null,
      });
    });

    it("deletes every entry when the box is unchecked", async () => {
      const p = onLedger({
        findExpense: vi.fn(async () => ({ id: 4, ledgerId: 1, attachmentPath: null, needsReview: false, logbookVehicleIds: [7, 8] })),
      });
      await createPettyCashCommands(p, storage()).updateExpense(USER, 4, expenseInput(shared), change);
      expect(vi.mocked(p.updateExpense).mock.calls[0][1].logbook).toBeNull();
    });
  });
});
