import { describe, expect, it, vi } from "vitest";
import { TurnError } from "../domain/turn-error";
import {
  EXTRACTION_PROMPT,
  extractionSchema,
  extractRemissionDraft,
  ExtractionFailedError,
  ExtractorNotConfiguredError,
  toRemissionDraft,
  type RemissionExtractor,
} from "./remission-extractor";

describe("EXTRACTION_PROMPT", () => {
  it("names the series of the samples and the normalized number", () => {
    expect(EXTRACTION_PROMPT).toMatch(/CEM - 320/);
    expect(EXTRACTION_PROMPT).toMatch(/RM3 - 38704/);
    expect(EXTRACTION_PROMPT).toMatch(/CEM-320/);
  });
  it("asks for the printed total and never to add the lines", () => {
    expect(EXTRACTION_PROMPT).toMatch(/total impreso/i);
    expect(EXTRACTION_PROMPT).toMatch(/no sumes/i);
    expect(EXTRACTION_PROMPT).toMatch(/4,200\.00/);
    expect(EXTRACTION_PROMPT).toMatch(/coma[\s\S]*miles/i);
  });
  it("takes the address from the buyer's Direccion field, city line included, not from the observations", () => {
    expect(EXTRACTION_PROMPT).toMatch(/"Direccion"/);
    expect(EXTRACTION_PROMPT).toMatch(/CALLE 2N 6-25 REINA/);
    expect(EXTRACTION_PROMPT).toMatch(/Chiquinquirá - Boyacá/);
    expect(EXTRACTION_PROMPT).toMatch(/no uses las OBSERVACIONES/i);
  });
  it("also reads the number of the transfers between warehouses", () => {
    expect(EXTRACTION_PROMPT).toMatch(/ORDEN DE TRASLADO ENTRE BODEGAS No:/);
    expect(EXTRACTION_PROMPT).toMatch(/TRASLADO BODEGA ESTACION \(SALIDAS\) No:/);
    expect(EXTRACTION_PROMPT).toMatch(/TO1 - 1200/);
    expect(EXTRACTION_PROMPT).toMatch(/no es una remisión ni un traslado/);
  });
  it("never takes the quantity total of a transfer as its weight", () => {
    expect(EXTRACTION_PROMPT).toMatch(/CANT[\s\S]*bultos[\s\S]*nunca kilogramos/);
  });
});

describe("client name in the same reading", () => {
  it("asks for the printed name of the buyer in the same call, from the box where the address is", () => {
    expect(EXTRACTION_PROMPT).toMatch(/"clientName"/);
    expect(EXTRACTION_PROMPT).toMatch(/adquiriente/i);
    expect(EXTRACTION_PROMPT).toMatch(/cuatro datos/);
  });
  it("keeps the client name on one line", () => {
    expect(toRemissionDraft({ remissionNumber: null, clientName: "AGRO\n  EL   ROSAL", address: null, weightKg: null }).clientName).toBe("AGRO EL ROSAL");
  });
});

describe("toRemissionDraft", () => {
  it("normalizes the number and writes the weight in kilograms as text", () => {
    expect(toRemissionDraft({ remissionNumber: "RM3 - 38704", clientName: "AGRO EL ROSAL S.A.S.", address: "ENTREGA EN CHIQUINQUIRA", weightKg: 5000 })).toEqual({
      remissionNumber: "RM3-38704",
      clientName: "AGRO EL ROSAL S.A.S.",
      address: "ENTREGA EN CHIQUINQUIRA",
      weightKg: "5000",
    });
  });
  it("leaves blank what the model could not read", () => {
    expect(toRemissionDraft({ remissionNumber: null, clientName: null, address: null, weightKg: null })).toEqual({ remissionNumber: "", clientName: "", address: "", weightKg: "" });
  });
  it("drops an unusable number or weight, and trims the address", () => {
    expect(toRemissionDraft({ remissionNumber: "---", clientName: null, address: "  Tunja  ", weightKg: -3 })).toEqual({
      remissionNumber: "",
      clientName: "",
      address: "Tunja",
      weightKg: "",
    });
    expect(toRemissionDraft({ remissionNumber: "CEM-1", clientName: null, address: "x", weightKg: 500_000 }).weightKg).toBe("");
  });
  it("keeps the line breaks of the address, tidying each line and dropping blank ones", () => {
    const address = "  ENTREGA EN CHIQUINQUIRA   CONTACTO \r\n\n  DE ENTREGA 3133983801 \n";
    expect(toRemissionDraft({ remissionNumber: null, clientName: null, address, weightKg: null }).address).toBe("ENTREGA EN CHIQUINQUIRA CONTACTO\nDE ENTREGA 3133983801");
  });
  it("asks the model for the whole address text, line breaks included", () => {
    expect(EXTRACTION_PROMPT).toMatch(/saltos de línea/);
  });
  it("keeps decimals", () => {
    expect(toRemissionDraft({ remissionNumber: null, clientName: null, address: null, weightKg: 4200.5 }).weightKg).toBe("4200.5");
  });
});

describe("extractionSchema", () => {
  it("accepts the four fields, each nullable", () => {
    const empty = { remissionNumber: null, clientName: null, address: null, weightKg: null };
    expect(extractionSchema.parse(empty)).toEqual(empty);
    expect(extractionSchema.safeParse({ remissionNumber: "CEM - 320", clientName: "x", address: "x", weightKg: "4200" }).success).toBe(false);
    expect(extractionSchema.safeParse({ remissionNumber: null, address: null, weightKg: null }).success).toBe(false);
  });
});

describe("extractRemissionDraft", () => {
  const image = { mimeType: "image/jpeg" as const, data: Buffer.from([0xff, 0xd8, 0xff]) };

  it("turns the model answer into a draft", async () => {
    const extractor: RemissionExtractor = { extract: async () => ({ remissionNumber: "CEM - 320", clientName: "  Agro El Rosal  ", address: "Calle 8", weightKg: 4200 }) };
    expect(await extractRemissionDraft(extractor, image)).toEqual({ remissionNumber: "CEM-320", clientName: "Agro El Rosal", address: "Calle 8", weightKg: "4200" });
  });
  it("tells the user when the AI is not configured", async () => {
    const extractor: RemissionExtractor = {
      extract: async () => {
        throw new ExtractorNotConfiguredError("no key");
      },
    };
    await expect(extractRemissionDraft(extractor, image)).rejects.toThrow(/no está configurada/);
  });
  it("turns any other failure into a friendly message and logs it", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const extractor: RemissionExtractor = {
      extract: async () => {
        throw new ExtractionFailedError("boom");
      },
    };
    const error = await extractRemissionDraft(extractor, image).catch((e) => e);
    expect(error).toBeInstanceOf(TurnError);
    expect(error.message).toMatch(/a mano/);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
