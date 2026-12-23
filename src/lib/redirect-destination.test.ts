import { describe, expect, it } from "vitest";
import { redirectDestination } from "./redirect-destination";

describe("redirectDestination", () => {
  it("shows the host of a web redirect", () => {
    expect(redirectDestination("https://claude.ai/api/mcp/auth_callback")).toBe("claude.ai");
    expect(redirectDestination("http://localhost:6274/cb")).toBe("localhost:6274");
  });

  it("shows the full URI of a custom scheme without host", () => {
    expect(redirectDestination("com.app:/cb")).toBe("com.app:/cb");
  });

  it("shows nothing when there is no usable URI", () => {
    expect(redirectDestination(undefined)).toBeNull();
    expect(redirectDestination(["https://a.com", "https://b.com"])).toBeNull();
    expect(redirectDestination("not a uri")).toBeNull();
  });
});
