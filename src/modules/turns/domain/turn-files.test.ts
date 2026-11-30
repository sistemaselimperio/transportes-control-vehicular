import { describe, expect, it } from "vitest";
import { isTurnFilePath, turnFilePath } from "./turn-files";

const ID = "123e4567-e89b-42d3-a456-426614174000";

describe("turnFilePath", () => {
  it("lives under turnos/YYYY/MM with the right extension", () => {
    expect(turnFilePath("2026-11-27", ID, "application/pdf")).toBe(`turnos/2026/11/${ID}.pdf`);
    expect(turnFilePath("2026-11-27", ID, "image/jpeg")).toBe(`turnos/2026/11/${ID}.jpg`);
    expect(turnFilePath("2026-01-02", ID, "image/png")).toBe(`turnos/2026/01/${ID}.png`);
    expect(turnFilePath("2026-01-02", ID, "image/webp")).toBe(`turnos/2026/01/${ID}.webp`);
  });
  it("refuses a type that is not a PDF or an image", () => {
    expect(() => turnFilePath("2026-11-27", ID, "text/html")).toThrow();
  });
});

describe("isTurnFilePath", () => {
  it("accepts the paths it makes", () => {
    expect(isTurnFilePath(turnFilePath("2026-11-27", ID, "application/pdf"))).toBe(true);
  });
  it("refuses anything else, including other modules' files and traversal", () => {
    for (const path of [
      `recibos/2026/11/${ID}.pdf`,
      `turnos/2026/11/${ID}.exe`,
      `turnos/../recibos/2026/11/${ID}.pdf`,
      `turnos/2026/11/not-a-uuid.pdf`,
      `/turnos/2026/11/${ID}.pdf`,
      "",
    ]) {
      expect(isTurnFilePath(path)).toBe(false);
    }
  });
});
