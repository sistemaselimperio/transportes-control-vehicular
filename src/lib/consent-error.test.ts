import { describe, expect, it } from "vitest";
import { consentErrorMessage } from "./consent-error";

describe("consentErrorMessage", () => {
  it("says the request expired when the signed authorization query is no longer valid", () => {
    expect(consentErrorMessage({ error: "invalid_signature", status: 401 })).toContain("venció");
    expect(consentErrorMessage({ code: "invalid_signature", status: 401 })).toContain("venció");
  });

  it("names the server error code so a failed authorization can be diagnosed", () => {
    const message = consentErrorMessage({ error: "invalid_request", status: 400 });
    expect(message).toContain("No se pudo completar la autorización");
    expect(message).toContain("invalid_request");
  });

  it("falls back to the HTTP status when the server gives no code", () => {
    expect(consentErrorMessage({ status: 500 })).toContain("500");
  });

  it("keeps the plain message when nothing is known", () => {
    expect(consentErrorMessage({})).toBe("No se pudo completar la autorización. Vuelve a conectar la aplicación.");
  });
});
