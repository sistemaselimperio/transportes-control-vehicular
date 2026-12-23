import { describe, expect, it } from "vitest";
import { signInErrorMessage } from "./sign-in-error";

describe("signInErrorMessage", () => {
  it("says the connection request expired when the signed authorization query is no longer valid", () => {
    const message = signInErrorMessage({ error: "invalid_signature", status: 400 });
    expect(message).toContain("venció");
    expect(message).toContain("aplicación");
  });

  it("keeps the credentials message for any other error", () => {
    expect(signInErrorMessage({ code: "INVALID_USERNAME_OR_PASSWORD", status: 401 })).toBe("Usuario o contraseña incorrectos.");
    expect(signInErrorMessage({ status: 500 })).toBe("Usuario o contraseña incorrectos.");
  });
});
