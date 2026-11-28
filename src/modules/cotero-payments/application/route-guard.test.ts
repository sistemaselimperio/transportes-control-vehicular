import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ requireCoteroPayments: vi.fn() }));

const { fileResponse } = await import("./route-guard");

const inline = { "Content-Disposition": 'inline; filename="recibo-1.pdf"' };

describe("fileResponse", () => {
  it("serves a file with the type its bytes show, whatever its name says", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
    const res = fileResponse(png, inline);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Content-Disposition")).toBe(inline["Content-Disposition"]);
  });

  it("never renders bytes that are not a PDF or an image: they download as binary", () => {
    const res = fileResponse(Buffer.from("<html><script>alert(1)</script>"), inline);
    expect(res.headers.get("Content-Type")).toBe("application/octet-stream");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment/);
  });
});
