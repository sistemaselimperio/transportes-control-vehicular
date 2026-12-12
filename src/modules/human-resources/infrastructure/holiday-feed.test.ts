import { describe, expect, it } from "vitest";
import { HumanResourcesError } from "../domain/employee";
import { createHolidayFeed, HOLIDAY_FEED_URL } from "./holiday-feed";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("holiday feed", () => {
  it("asks Nager.Date for the Colombian holidays of the year", async () => {
    const urls: string[] = [];
    const feed = createHolidayFeed(async (url) => {
      urls.push(String(url));
      return json([{ date: "2027-01-01" }]);
    });
    expect(await feed(2027)).toEqual([{ date: "2027-01-01" }]);
    expect(urls).toEqual([`${HOLIDAY_FEED_URL}/2027/CO`]);
    expect(HOLIDAY_FEED_URL).toBe("https://date.nager.at/api/v3/publicholidays");
  });

  it("gives the fetch a timeout signal", async () => {
    let signal: AbortSignal | null | undefined;
    const feed = createHolidayFeed(async (_url, init) => {
      signal = init?.signal;
      return json([]);
    });
    await feed(2027);
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it("reports an error status", async () => {
    const feed = createHolidayFeed(async () => json({}, 503));
    await expect(feed(2027)).rejects.toThrow(new HumanResourcesError("El servicio de festivos respondió 503."));
  });

  it("reports a network failure or timeout without leaking its details", async () => {
    const feed = createHolidayFeed(async () => {
      throw new TypeError("fetch failed: getaddrinfo ENOTFOUND date.nager.at");
    });
    await expect(feed(2027)).rejects.toThrow(new HumanResourcesError("No se pudo conectar con el servicio de festivos. Intenta de nuevo más tarde."));
  });

  it("reports an answer that is not JSON", async () => {
    const feed = createHolidayFeed(async () => new Response("<html>", { status: 200 }));
    await expect(feed(2027)).rejects.toThrow(HumanResourcesError);
  });
});
