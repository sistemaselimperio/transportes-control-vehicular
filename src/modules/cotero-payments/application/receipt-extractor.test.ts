import { describe, expect, it, vi } from "vitest";
import {
  EXTRACTION_PROMPT,
  extractionSchema,
  extractReceiptDrafts,
  ExtractionFailedError,
  ExtractorNotConfiguredError,
  toDraft,
  type ExtractedReceipt,
  type ReceiptExtractor,
} from "./receipt-extractor";
import { CoteroError } from "../domain/settlement-rules";

describe("EXTRACTION_PROMPT", () => {
  it("tells the model to return bags as bags, with unit bag, and never to convert them to tons", () => {
    expect(EXTRACTION_PROMPT).toMatch(/bultos/i);
    expect(EXTRACTION_PROMPT).toMatch(/"unit"/);
    expect(EXTRACTION_PROMPT).toMatch(/"bags"/);
    expect(EXTRACTION_PROMPT).toMatch(/nunca[\s\S]*convier/i);
    expect(EXTRACTION_PROMPT).toMatch(/153\.5/);
  });

  it("tells the model to answer unit fixed when the total box holds a money amount instead of a quantity", () => {
    expect(EXTRACTION_PROMPT).toMatch(/"fixed"/);
    expect(EXTRACTION_PROMPT).toMatch(/250\.000/);
  });
});

const extracted = (over: Partial<ExtractedReceipt> = {}): ExtractedReceipt => ({
  receiptNumber: "T 0248",
  date: "11/11/2026",
  destination: "Finca La Esperanza",
  remissions: ["44092", "440493-440491"],
  tons: 33.213,
  vehiclePlate: "ABC 123",
  trailerPlate: "R 21396",
  coteroName: "Juan Perez",
  coteroDocument: "1056507092",
  driverName: "Pedro Gomez",
  amount: 325498,
  bags: null,
  unit: null,
  ...over,
});

describe("extractionSchema", () => {
  it("accepts an array of receipts with nullable fields", () => {
    const parsed = extractionSchema.parse({
      receipts: [
        { ...extracted(), trailerPlate: null, coteroDocument: null, amount: null, tons: null, date: null },
      ],
    });
    expect(parsed.receipts).toHaveLength(1);
  });

  it("accepts the unit and the bags the model read", () => {
    const parsed = extractionSchema.parse({ receipts: [{ ...extracted(), tons: null, bags: 350, unit: "bag" }] });
    expect(parsed.receipts[0]).toMatchObject({ bags: 350, unit: "bag" });
  });

  it("accepts a fixed value unit", () => {
    const parsed = extractionSchema.parse({ receipts: [{ ...extracted(), tons: null, bags: null, unit: "fixed" }] });
    expect(parsed.receipts[0].unit).toBe("fixed");
  });

  it("rejects a unit that is neither tons nor bags", () => {
    expect(extractionSchema.safeParse({ receipts: [{ ...extracted(), unit: "kg" }] }).success).toBe(false);
  });

  it("accepts half bags", () => {
    const parsed = extractionSchema.parse({ receipts: [{ ...extracted(), tons: null, bags: 153.5, unit: "bag" }] });
    expect(parsed.receipts[0]).toMatchObject({ bags: 153.5, unit: "bag" });
    expect(toDraft(extracted({ tons: null, bags: 153.5, unit: "bag" }))).toMatchObject({ bags: "153.5" });
  });

  it("rejects an answer of the wrong shape", () => {
    expect(extractionSchema.safeParse({ receipts: [{ receiptNumber: 5 }] }).success).toBe(false);
    expect(extractionSchema.safeParse({}).success).toBe(false);
  });
});

describe("toDraft", () => {
  it("turns what the AI read into the text a reviewer edits", () => {
    expect(toDraft(extracted())).toEqual({
      receiptNumber: "T 0248",
      date: "2026-11-11",
      destination: "Finca La Esperanza",
      remissions: "44092 440493-440491",
      tons: "33.213",
      bags: "",
      payUnit: "ton",
      vehiclePlate: "ABC 123",
      trailerPlate: "R 21396",
      coteroName: "Juan Perez",
      coteroDocument: "1056507092",
      driverName: "Pedro Gomez",
      amount: "325498",
      privateVehicle: false,
    });
  });

  it("leaves unread fields empty and never invents them", () => {
    const draft = toDraft(
      extracted({ receiptNumber: null, date: null, tons: null, amount: null, coteroName: null, vehiclePlate: null, remissions: [] }),
    );
    expect(draft).toMatchObject({ receiptNumber: "", date: "", tons: "", amount: "", coteroName: "", vehiclePlate: "", remissions: "" });
  });

  it("reads a sheet in bags: the count goes to the bags, never converted to tons", () => {
    const draft = toDraft(extracted({ tons: null, bags: 350, unit: "bag" }));
    expect(draft).toMatchObject({ payUnit: "bag", bags: "350", tons: "" });
  });

  it("keeps the unit as ton when the box says tons or no unit at all", () => {
    expect(toDraft(extracted({ unit: "ton" })).payUnit).toBe("ton");
    expect(toDraft(extracted({ unit: null })).payUnit).toBe("ton");
  });

  it("reads a flat payment: unit fixed, no quantity even if the model returned one", () => {
    const draft = toDraft(extracted({ unit: "fixed", tons: 250, bags: 3, amount: 250000, vehiclePlate: "Particular" }));
    expect(draft).toMatchObject({ payUnit: "fixed", tons: "", bags: "", amount: "250000" });
  });

  it("drops a date that is not a real day", () => {
    expect(toDraft(extracted({ date: "99/99/2026" })).date).toBe("");
  });
});

describe("extractReceiptDrafts", () => {
  const image = { data: Buffer.from("x"), mimeType: "image/jpeg" as const };

  it("returns one draft per receipt found", async () => {
    const extractor: ReceiptExtractor = { extract: vi.fn(async () => ({ receipts: [extracted(), extracted({ receiptNumber: "T 428" })] })) };
    const { drafts } = await extractReceiptDrafts(extractor, image);
    expect(drafts.map((d) => d.receiptNumber)).toEqual(["T 0248", "T 428"]);
  });

  it("returns, apart, the unit each sheet showed (null when its box had no unit word)", async () => {
    const extractor: ReceiptExtractor = {
      extract: vi.fn(async () => ({
        receipts: [extracted({ unit: "bag", tons: null, bags: 350 }), extracted({ unit: "ton" }), extracted({ unit: null })],
      })),
    };
    const { readUnits } = await extractReceiptDrafts(extractor, image);
    expect(readUnits).toEqual(["bag", "ton", null]);
  });

  it("reports a fixed value sheet with its unit", async () => {
    const extractor: ReceiptExtractor = { extract: vi.fn(async () => ({ receipts: [extracted({ unit: "fixed", tons: null })] })) };
    const { drafts, readUnits } = await extractReceiptDrafts(extractor, image);
    expect(readUnits).toEqual(["fixed"]);
    expect(drafts[0].payUnit).toBe("fixed");
  });

  it("says the AI is not set up", async () => {
    const extractor: ReceiptExtractor = {
      extract: vi.fn(async () => {
        throw new ExtractorNotConfiguredError("no key");
      }),
    };
    await expect(extractReceiptDrafts(extractor, image)).rejects.toThrow(CoteroError);
    await expect(extractReceiptDrafts(extractor, image)).rejects.toThrow(/no está configurada/);
  });

  it("hides a failure of the model behind a friendly error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const extractor: ReceiptExtractor = {
      extract: vi.fn(async () => {
        throw new ExtractionFailedError("boom");
      }),
    };
    await expect(extractReceiptDrafts(extractor, image)).rejects.toThrow(/No se pudo leer/);
    spy.mockRestore();
  });
});
