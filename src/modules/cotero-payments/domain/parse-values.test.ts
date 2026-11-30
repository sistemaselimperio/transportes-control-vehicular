import { describe, expect, it } from "vitest";
import { parseBags, parseCop, parseTons } from "./parse-values";

describe("parseTons", () => {
  it("reads tons with a decimal point or comma", () => {
    expect(parseTons("33.213")).toBe(33.213);
    expect(parseTons("33,213")).toBe(33.213);
    expect(parseTons("12.88 t")).toBe(12.88);
    expect(parseTons("30 Ton")).toBe(30);
    expect(parseTons("30 toneladas")).toBe(30);
  });

  it("converts kilograms to tons, reading dots and commas as thousand separators", () => {
    expect(parseTons("12.880 Kg")).toBe(12.88);
    expect(parseTons("12.880 kg")).toBe(12.88);
    expect(parseTons("12,880 kilos")).toBe(12.88);
    expect(parseTons("33213 KG")).toBe(33.213);
    expect(parseTons("500 kg")).toBe(0.5);
  });

  it("treats a bare number above any plausible load as kilograms", () => {
    expect(parseTons("33213")).toBe(33.213);
    expect(parseTons("12880")).toBe(12.88);
  });

  it("rounds to three decimals", () => {
    expect(parseTons("12.88049")).toBe(12.88);
    expect(parseTons("1234.5678 kg")).toBe(1.235);
  });

  it("is null for blank, zero or non numeric text", () => {
    expect(parseTons("")).toBeNull();
    expect(parseTons("   ")).toBeNull();
    expect(parseTons("0")).toBeNull();
    expect(parseTons("abc")).toBeNull();
    expect(parseTons("-5")).toBeNull();
  });
});

describe("parseCop", () => {
  it("reads handwritten pesos with apostrophes, dots and commas as thousand separators", () => {
    expect(parseCop("$325'498")).toBe(325498);
    expect(parseCop("$126.224")).toBe(126224);
    expect(parseCop("$ 1.250.000")).toBe(1250000);
    expect(parseCop("325,498")).toBe(325498);
    expect(parseCop("325498")).toBe(325498);
    expect(parseCop("$1'250.000")).toBe(1250000);
  });

  it("drops one or two decimals after the last separator", () => {
    expect(parseCop("$126.224,50")).toBe(126224);
    expect(parseCop("126,224.00")).toBe(126224);
  });

  it("is null for blank, zero or text without digits", () => {
    expect(parseCop("")).toBeNull();
    expect(parseCop("$")).toBeNull();
    expect(parseCop("$0")).toBeNull();
    expect(parseCop("abc")).toBeNull();
  });

  it("is null above the storable maximum", () => {
    expect(parseCop("99999999999999")).toBeNull();
  });
});

describe("parseBags", () => {
  it("reads a number of bags with or without a unit", () => {
    expect(parseBags("350")).toBe(350);
    expect(parseBags("350 bultos")).toBe(350);
    expect(parseBags("350 Bto")).toBe(350);
    expect(parseBags("350 B")).toBe(350);
    expect(parseBags(" 1 bulto ")).toBe(1);
  });

  it("reads dots and commas as thousand separators", () => {
    expect(parseBags("1.250")).toBe(1250);
    expect(parseBags("1,250 bultos")).toBe(1250);
  });

  it("reads half and tenth bags with a decimal point or comma", () => {
    expect(parseBags("153.5")).toBe(153.5);
    expect(parseBags("153,5")).toBe(153.5);
    expect(parseBags("153.5 bultos")).toBe(153.5);
    expect(parseBags("0.5")).toBe(0.5);
    expect(parseBags("12.5")).toBe(12.5);
  });

  it("reads a written half", () => {
    expect(parseBags("153 ½")).toBe(153.5);
    expect(parseBags("153½")).toBe(153.5);
    expect(parseBags("153½ bultos")).toBe(153.5);
  });

  it("reads thousands together with a decimal", () => {
    expect(parseBags("1.250,5")).toBe(1250.5);
    expect(parseBags("1,250.5")).toBe(1250.5);
    expect(parseBags("250.000")).toBe(250000);
  });

  it("is null for blank, zero, more than one decimal digit or text", () => {
    expect(parseBags("")).toBeNull();
    expect(parseBags("0")).toBeNull();
    expect(parseBags("0.0")).toBeNull();
    expect(parseBags("153.25")).toBeNull();
    expect(parseBags("12,50")).toBeNull();
    expect(parseBags("1250.500")).toBeNull();
    expect(parseBags("1.250.5")).toBeNull();
    expect(parseBags("abc")).toBeNull();
    expect(parseBags("bultos")).toBeNull();
    expect(parseBags("-5")).toBeNull();
  });

  it("is null above what a column holds", () => {
    expect(parseBags("99999999999")).toBeNull();
  });
});
