import { describe, expect, it } from "vitest";
import { routeUrl, stopMapsUrl } from "./stop-routes";
import type { StopPoint } from "./company-point";
import type { StopLocation, StopRow } from "./turn-stops";

const LOCATION: StopLocation = {
  clientId: 3,
  clientName: "Agro El Rosal",
  locationId: 9,
  locationName: "Finca La Y",
  address: "Vereda Cucaita",
  mapsUrl: null,
  latitude: null,
  longitude: null,
};

const POINT: StopPoint = {
  pointId: 4,
  label: "CUB — Cucaita",
  address: "Km 3 vía Cucaita",
  mapsUrl: null,
  latitude: null,
  longitude: null,
};

const stop = (id: number, over: Partial<StopRow> = {}): StopRow => ({
  id,
  position: id,
  status: "activa",
  remissionNumber: null,
  destination: `Calle ${id}`,
  mapsUrl: null,
  weightTons: 2,
  hasFile: false,
  location: null,
  point: null,
  ...over,
});

describe("stopMapsUrl", () => {
  it("prefers the pasted link of the finca", () => {
    const linked = stop(1, { destination: null, mapsUrl: "https://maps.app.goo.gl/stop", location: { ...LOCATION, mapsUrl: "https://maps.app.goo.gl/finca" } });
    expect(stopMapsUrl(linked)).toBe("https://maps.app.goo.gl/finca");
  });
  it("then the link pasted on the stop", () => {
    expect(stopMapsUrl(stop(1, { mapsUrl: "https://maps.app.goo.gl/stop" }))).toBe("https://maps.app.goo.gl/stop");
    expect(stopMapsUrl(stop(1, { destination: null, mapsUrl: "https://maps.app.goo.gl/stop", location: LOCATION }))).toBe("https://maps.app.goo.gl/stop");
  });
  it("then the coordinates of the finca", () => {
    const linked = stop(1, { destination: null, location: { ...LOCATION, latitude: 5.5353, longitude: -73.3678 } });
    expect(stopMapsUrl(linked)).toBe("https://www.google.com/maps/search/?api=1&query=5.5353,-73.3678");
  });
  it("then a Maps search by the encoded address, lines joined", () => {
    expect(stopMapsUrl(stop(1, { destination: "CR 9A 7 56\nChiquinquirá - Boyacá" }))).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("CR 9A 7 56, Chiquinquirá - Boyacá")}`,
    );
    expect(stopMapsUrl(stop(1, { destination: null, location: LOCATION }))).toBe(
      "https://www.google.com/maps/search/?api=1&query=Vereda%20Cucaita",
    );
  });
  it("is null when the stop has nothing to look for", () => {
    expect(stopMapsUrl(stop(1, { destination: null }))).toBeNull();
    expect(stopMapsUrl(stop(1, { destination: "   " }))).toBeNull();
  });
});

describe("stopMapsUrl of a company point", () => {
  const atPoint = (over: Partial<StopPoint> = {}) => stop(1, { destination: null, point: { ...POINT, ...over } });
  it("prefers the pasted link of the point", () => {
    expect(stopMapsUrl(atPoint({ mapsUrl: "https://maps.app.goo.gl/punto", latitude: 5.5, longitude: -73.3 }))).toBe("https://maps.app.goo.gl/punto");
  });
  it("then its coordinates", () => {
    expect(stopMapsUrl(atPoint({ latitude: 5.5353, longitude: -73.3678 }))).toBe("https://www.google.com/maps/search/?api=1&query=5.5353,-73.3678");
  });
  it("then a search by its address, and by its label without one", () => {
    expect(stopMapsUrl(atPoint())).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Km 3 vía Cucaita")}`);
    expect(stopMapsUrl(atPoint({ address: null }))).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("CUB — Cucaita")}`);
  });
});

describe("routeUrl", () => {
  const ORIGIN = "Chiquinquirá, Boyacá";
  const params = (url: string) => new URL(url).searchParams;

  it("starts and ends in Chiquinquirá and drives through the active stops in order", () => {
    const url = routeUrl([stop(2, { position: 2, destination: "Calle 2" }), stop(1, { position: 1, destination: "Calle 1" }), stop(3, { status: "cancelada" })]);
    expect(url).not.toBeNull();
    expect(url).toContain("origin=Chiquinquir%C3%A1%2C%20Boyac%C3%A1");
    expect(url).toContain("destination=Chiquinquir%C3%A1%2C%20Boyac%C3%A1");
    const p = params(url!);
    expect(p.get("origin")).toBe(ORIGIN);
    expect(p.get("destination")).toBe(ORIGIN);
    expect(p.get("waypoints")).toBe("Calle 1|Calle 2");
    expect(p.get("travelmode")).toBe("driving");
    expect(url!.startsWith("https://www.google.com/maps/dir/?api=1&")).toBe(true);
  });
  it("uses lat,lng when the finca has coordinates and the address otherwise", () => {
    const withCoords = stop(1, { destination: null, location: { ...LOCATION, latitude: 5.5353, longitude: -73.3678 } });
    const withAddress = stop(2, { destination: null, location: LOCATION });
    const typed = stop(3, { destination: "CR 9A 7 56\nChiquinquirá - Boyacá" });
    expect(params(routeUrl([withCoords, withAddress, typed])!).get("waypoints")).toBe("5.5353,-73.3678|Vereda Cucaita|CR 9A 7 56, Chiquinquirá - Boyacá");
  });
  it("uses lat,lng for a point with coordinates and its address otherwise", () => {
    const withCoords = stop(1, { destination: null, point: { ...POINT, latitude: 5.5353, longitude: -73.3678 } });
    const withAddress = stop(2, { destination: null, point: POINT });
    expect(params(routeUrl([withCoords, withAddress])!).get("waypoints")).toBe("5.5353,-73.3678|Km 3 vía Cucaita");
  });
  it("skips stops with no place and is null when there is none left", () => {
    expect(params(routeUrl([stop(1, { destination: null }), stop(2)])!).get("waypoints")).toBe("Calle 2");
    expect(routeUrl([stop(1, { destination: null })])).toBeNull();
    expect(routeUrl([])).toBeNull();
  });
  it("keeps at most the 9 waypoints Google Maps accepts", () => {
    const stops = Array.from({ length: 11 }, (_, i) => stop(i + 1));
    expect(params(routeUrl(stops)!).get("waypoints")!.split("|")).toHaveLength(9);
  });
});
