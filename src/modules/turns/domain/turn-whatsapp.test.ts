import { describe, expect, it } from "vitest";
import type { StopPoint } from "./company-point";
import type { StopLocation, StopRow } from "./turn-stops";
import { turnWhatsAppText, turnWhatsAppUrl } from "./turn-whatsapp";

const LOCATION: StopLocation = {
  clientId: 3,
  clientName: "Agro El Rosal",
  locationId: 9,
  locationName: "Finca La Y",
  address: "Vereda Firita, Ráquira",
  mapsUrl: "https://maps.app.goo.gl/abc",
  latitude: null,
  longitude: null,
};

const POINT: StopPoint = { pointId: 4, label: "CUB — Cucaita", address: null, mapsUrl: null, latitude: 5.5, longitude: -73.4 };

const stop = (position: number, over: Partial<StopRow> = {}): StopRow => ({
  id: position,
  position,
  status: "activa",
  remissionNumber: `RM3-${position}`,
  destination: null,
  mapsUrl: null,
  weightTons: 10,
  hasFile: false,
  location: null,
  point: null,
  ...over,
});

const turn = (stops: StopRow[], over: { notes?: string | null; plate?: string | null } = {}) => ({
  date: "2026-12-05",
  plate: "TRN-084",
  weightTons: 20,
  notes: null,
  stops,
  ...over,
});

describe("turnWhatsAppText", () => {
  it("lists the date, plate, total weight and each active stop in order with its Maps link", () => {
    const text = turnWhatsAppText(
      turn([
        stop(1, { location: LOCATION, weightTons: 12.5 }),
        stop(2, { point: POINT, remissionNumber: "CUB-550", weightTons: 7.5 }),
        stop(3, { status: "cancelada", destination: "Calle cancelada" }),
      ]),
    );
    expect(text).toContain("*Enturnamiento 05/12/2026*");
    expect(text).toContain("Carro: TRN-084");
    expect(text).toContain("Peso total: 20 t");
    expect(text).toContain("*1.* RM3-1 · Agro El Rosal · Finca La Y\nVereda Firita, Ráquira\n12,5 t\nhttps://maps.app.goo.gl/abc");
    expect(text).toContain("*2.* CUB-550 · CUB — Cucaita\n7,5 t\nhttps://www.google.com/maps/search/?api=1&query=5.5,-73.4");
    expect(text).not.toContain("cancelada");
    expect(text.indexOf("*1.*")).toBeLessThan(text.indexOf("*2.*"));
  });

  it("adds the whole route when there are several stops, and the note", () => {
    const text = turnWhatsAppText(turn([stop(1, { destination: "Tinjacá, Boyacá" }), stop(2, { destination: "Sutamarchán" })], { notes: "Llamar antes" }));
    expect(text).toContain("Ruta: https://www.google.com/maps/dir/?api=1&origin=");
    expect(text).toContain("Observación: Llamar antes");
  });

  it("leaves the route out with a single stop and skips what is missing", () => {
    const text = turnWhatsAppText(turn([stop(1, { destination: "Tinjacá, Boyacá", remissionNumber: null, weightTons: null })]));
    expect(text).not.toContain("Ruta:");
    expect(text).not.toContain("Observación");
    expect(text).toContain("*1.* Tinjacá, Boyacá\nhttps://www.google.com/maps/search/");
  });
});

describe("turnWhatsAppUrl", () => {
  it("opens WhatsApp with the text so the sender picks the contact", () => {
    const url = turnWhatsAppUrl(turn([stop(1, { destination: "Tinjacá" })]));
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url.slice("https://wa.me/?text=".length))).toContain("Carro: TRN-084");
  });
});
