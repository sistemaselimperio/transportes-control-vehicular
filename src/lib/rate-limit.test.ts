import { describe, expect, it } from "vitest";
import { clientIp, createRateLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  it("allows up to max hits per key inside the window, then refuses", () => {
    let now = 0;
    const limiter = createRateLimiter({ windowMs: 1_000, max: 2, now: () => now });
    expect(limiter.hit("a")).toBe(true);
    expect(limiter.hit("a")).toBe(true);
    expect(limiter.hit("a")).toBe(false);
    // Another key has its own budget.
    expect(limiter.hit("b")).toBe(true);
    now = 1_000;
    expect(limiter.hit("a")).toBe(true);
  });

  it("never keeps more than maxKeys keys", () => {
    let now = 0;
    const limiter = createRateLimiter({ windowMs: 1_000, max: 1, maxKeys: 2, now: () => now });
    limiter.hit("a");
    limiter.hit("b");
    limiter.hit("c");
    expect(limiter.size()).toBeLessThanOrEqual(2);
    now = 5_000;
    limiter.hit("d");
    expect(limiter.size()).toBe(1);
  });
});

describe("clientIp", () => {
  it("takes the entry the closest proxy appended to x-forwarded-for", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4" }))).toBe("1.2.3.4");
  });

  it("falls back to x-real-ip, then to a shared key", () => {
    expect(clientIp(new Headers({ "x-real-ip": "5.5.5.5" }))).toBe("5.5.5.5");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
