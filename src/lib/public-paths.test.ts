import { describe, expect, it } from "vitest";
import { isPublicPath, publicPageHeaders } from "./public-paths";

describe("isPublicPath", () => {
  it.each(["/login", "/preoperacional", "/firmar/3f2504e0-4f89-41d3-9a0c-0305e82c3301", "/api/syscafe/efk"])("lets %s through", (path) => {
    expect(isPublicPath(path)).toBe(true);
  });

  it.each(["/api/syscafe", "/api/syscafe/efk/", "/api/syscafe/efk/1", "/api/syscafe/otro"])("keeps %s behind the session", (path) => {
    expect(isPublicPath(path)).toBe(false);
  });

  it.each(["/", "/flota", "/recursos-humanos", "/recursos-humanos/documentos", "/firmar", "/firmar/", "/firmarx/abc", "/preoperacional/otro", "/api/recursos-humanos/empresas/1/logo", "/login/otro"])(
    "keeps %s behind the session",
    (path) => {
      expect(isPublicPath(path)).toBe(false);
    },
  );

  it("does not let a nested path under the token through", () => {
    expect(isPublicPath("/firmar/abc/def")).toBe(false);
  });
});

describe("publicPageHeaders", () => {
  it("makes the signing pages uncacheable and unindexable", () => {
    expect(publicPageHeaders("/firmar/abc")).toEqual({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" });
  });

  it("adds nothing to the other paths", () => {
    expect(publicPageHeaders("/login")).toEqual({});
    expect(publicPageHeaders("/preoperacional")).toEqual({});
  });
});
