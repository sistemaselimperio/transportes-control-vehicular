import { describe, expect, it } from "vitest";
import { companyLogoPath, isleroLogoPath, legacyLogoTarget, logoExtension, nitKey, normalizeNit, parseStoredLogo, sniffLogo } from "./company";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const PDF = Buffer.from("%PDF-1.7 x");
const WEBP = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");

describe("sniffLogo", () => {
  it("accepts PNG, JPG and PDF by their bytes and gives the extension to store", () => {
    expect(sniffLogo(PNG)).toEqual({ ext: "png", mimeType: "image/png" });
    expect(sniffLogo(JPG)).toEqual({ ext: "jpg", mimeType: "image/jpeg" });
    expect(sniffLogo(PDF)).toEqual({ ext: "pdf", mimeType: "application/pdf" });
  });

  it("refuses WebP and anything that is not a PNG, JPG or PDF", () => {
    expect(sniffLogo(WEBP)).toBeNull();
    expect(sniffLogo(Buffer.from("<svg></svg>"))).toBeNull();
    expect(sniffLogo(Buffer.alloc(0))).toBeNull();
  });
});

describe("storage paths", () => {
  const now = new Date(1_790_000_000_000);

  it("keeps a company's logos under rrhh/logos/<company id>", () => {
    expect(companyLogoPath("c1", "png", now)).toBe("rrhh/logos/c1/1790000000000.png");
  });

  it("keeps the islero logo under rrhh/logos/isleros", () => {
    expect(isleroLogoPath("jpg", now)).toBe("rrhh/logos/isleros/1790000000000.jpg");
  });

  it("reads the extension of a stored path", () => {
    expect(logoExtension("rrhh/logos/c1/1.PDF")).toBe("pdf");
    expect(logoExtension("rrhh/logos/c1/noext")).toBeNull();
  });
});

describe("legacyLogoTarget", () => {
  it("moves a legacy path under rrhh/logos", () => {
    expect(legacyLogoTarget("c1/1791212541319.png")).toBe("rrhh/logos/c1/1791212541319.png");
    expect(legacyLogoTarget("isleros/1787616190507.jpg")).toBe("rrhh/logos/isleros/1787616190507.jpg");
  });

  it("leaves a path that already moved", () => {
    expect(legacyLogoTarget("rrhh/logos/c1/1.png")).toBeNull();
  });

  it("refuses paths that could climb out of the prefix", () => {
    expect(() => legacyLogoTarget("../x.png")).toThrow();
    expect(() => legacyLogoTarget("/abs.png")).toThrow();
  });
});

describe("NIT helpers", () => {
  it("normalizes spaces", () => {
    expect(normalizeNit("  901.661.832 -5 ")).toBe("901.661.832 -5");
    expect(normalizeNit("")).toBe("");
  });

  it("compares NITs by their digits, so punctuation does not hide a duplicate", () => {
    expect(nitKey("901.661.832-5")).toBe("9016618325");
    expect(nitKey("901661832-5")).toBe(nitKey("901.661.832 - 5"));
    expect(nitKey("")).toBe("");
  });
});

describe("parseStoredLogo", () => {
  it("reads {path, name}", () => {
    expect(parseStoredLogo({ path: "rrhh/logos/isleros/1.jpg", name: "a.jpg" })).toEqual({ path: "rrhh/logos/isleros/1.jpg", name: "a.jpg" });
  });

  it("treats the empty object of a removed logo, and anything malformed, as no logo", () => {
    expect(parseStoredLogo({})).toBeNull();
    expect(parseStoredLogo(null)).toBeNull();
    expect(parseStoredLogo({ path: 3 })).toBeNull();
    expect(parseStoredLogo({ path: "" })).toBeNull();
  });

  it("falls back to the file name of the path when the name is missing", () => {
    expect(parseStoredLogo({ path: "rrhh/logos/isleros/1.jpg" })).toEqual({ path: "rrhh/logos/isleros/1.jpg", name: "1.jpg" });
  });
});
