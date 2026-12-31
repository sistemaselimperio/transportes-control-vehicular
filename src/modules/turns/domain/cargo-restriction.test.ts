import { describe, expect, it } from "vitest";
import {
  coversAllRoads,
  findRoads,
  isBulletin,
  mayBeBulletin,
  readBulletin,
  readScheduleRow,
  restrictedDates,
  roadLabel,
  restrictionHours,
  restrictionReview,
  restrictionScope,
  restrictionsByDate,
  type RestrictionDay,
  type StoredBulletin,
} from "./cargo-restriction";

const row = (day: string, date: string, schedule: string) => ({ day, date, schedule });
const day = (date: string, extra: Partial<RestrictionDay> = {}): RestrictionDay => ({ date, applies: true, starts: "10:00", ends: "21:00", text: "Aplica", ...extra });
const bulletin = (id: number, days: RestrictionDay[], extra: Partial<StoredBulletin> = {}): StoredBulletin => ({ id, url: `https://x/${id}`, foundOn: "2026-10-29", days, roads: ["A - B"], exemptRoads: [], problems: [], ...extra });

describe("readScheduleRow", () => {
  it("reads the hours and keeps the rest in the Ministry's words", () => {
    expect(readScheduleRow(row("VIERNES (FESTIVO)", "01 de enero de 2027", "10:00 a 21:00 horas\nAplica en todas las vías a restringir.\nExcepto una."))).toEqual({
      day: { date: "2027-01-01", applies: true, starts: "10:00", ends: "21:00", text: "Aplica en todas las vías a restringir.\nExcepto una." },
      problem: null,
    });
  });

  it.each([
    ["VIERNES", "31 octubre 2025", "2025-10-31"],
    ["Viernes", "14 de noviembre 2025", "2025-11-14"],
    ["SABADO", "21 de marzo 2026", "2026-03-21"],
    ["MIÉRCOLES", "07 diciembre 2022", "2022-12-07"],
    ["DOMINGO ( Festivo )", "25 diciembre 2022", "2022-12-25"],
  ])("reads the date of %s %s", (weekday, written, date) => {
    expect(readScheduleRow(row(weekday, written, "06:00 a 15:00 Aplica")).day).toMatchObject({ date, starts: "06:00", ends: "15:00", text: "Aplica" });
  });

  it.each(["No aplica", "NO APLICA", "No aplica."])("reads «%s» as a day without restriction", (text) => {
    expect(readScheduleRow(row("SABADO", "26 de diciembre 2026", text))).toEqual({ day: day("2026-12-26", { applies: false, starts: null, ends: null, text: "" }), problem: null });
  });

  it("shows a restriction whose hours are missing without inventing them", () => {
    const { day: read, problem } = readScheduleRow(row("Domingo", "04 enero 2026", "Aplica en todas las vías. Bogotá desde las 08:00 hasta las 01:00 horas."));
    expect(read).toMatchObject({ applies: true, starts: null, ends: null });
    expect(problem).toEqual({ date: "2026-01-04", text: "el 4 ene no tiene un horario claro" });
  });

  it.each(["25:00 a 30:00 horas", "10:75 a 21:00 horas"])("does not accept impossible hours: %s", (schedule) => {
    expect(readScheduleRow(row("VIERNES", "01 enero 2027", schedule))).toMatchObject({ day: { starts: null, ends: null }, problem: { date: "2027-01-01" } });
  });

  it("does not show a day whose weekday does not match its date", () => {
    expect(readScheduleRow(row("LUNES", "01 de enero de 2027", "10:00 a 21:00 horas"))).toMatchObject({ day: null, problem: { date: "2027-01-01" } });
  });

  it.each(["31 de febrero de 2027", "01 de enerro de 2027", "mañana"])("does not guess the date «%s»", (date) => {
    expect(readScheduleRow(row("VIERNES", date, "10:00 a 21:00 horas"))).toMatchObject({ day: null, problem: { date: null } });
  });
});

describe("readBulletin", () => {
  it("keeps both rows of a repeated day and asks to check it", () => {
    const read = readBulletin({ rows: [row("Miércoles", "31 diciembre 2025", "08:00 a 23:00 horas"), row("Miércoles", "31 diciembre 2025", "15:00 a 22:00 horas")], roads: ["A"], exemptRoads: [] });
    expect(read.days).toHaveLength(2);
    expect(read.problems).toEqual([{ date: "2025-12-31", text: "el 31 dic aparece más de una vez" }]);
  });

  it("says when there is no schedule, or no list of roads", () => {
    expect(readBulletin({ rows: [], roads: [], exemptRoads: [] }).problems).toHaveLength(1);
    expect(readBulletin({ rows: [row("VIERNES", "01 enero 2027", "10:00 a 21:00")], roads: [], exemptRoads: [] }).problems[0].text).toContain("lista de vías");
  });
});

describe("the words of the address", () => {
  it("tells a bulletin from the news", () => {
    expect(mayBeBulletin("boletin-estrategico-de-seguridad-y-movilidad")).toBe(true);
    expect(mayBeBulletin("mintransporte-informa-restricciones-para-vehiculos-de-carga")).toBe(true);
    expect(mayBeBulletin("direcciones-territoriales")).toBe(false);
    expect(isBulletin("boletin-estrategico-de-seguridad-y-movilidad")).toBe(true);
    expect(isBulletin("mintransporte-informa-restricciones-para-vehiculos-de-carga")).toBe(false);
  });
});

describe("restrictionsByDate", () => {
  it("lets the newest bulletin decide, even to lift a restriction", () => {
    const old = bulletin(1, [day("2027-01-01"), day("2027-01-02")]);
    const fresh = bulletin(2, [day("2027-01-01", { applies: false }), day("2027-01-03")]);
    const { byDate, bulletins } = restrictionsByDate([old, fresh], "2026-12-31");
    expect(Object.keys(byDate).sort()).toEqual(["2027-01-02", "2027-01-03"]);
    expect(byDate["2027-01-02"][0].bulletinId).toBe(1);
    expect(Object.keys(bulletins)).toEqual(["1", "2"]);
  });

  it("keeps both rows of a repeated day and drops the days before", () => {
    const { byDate } = restrictionsByDate([bulletin(1, [day("2026-12-24"), day("2026-12-31"), day("2026-12-31", { starts: "15:00" })])], "2026-12-28");
    expect(Object.keys(byDate)).toEqual(["2026-12-31"]);
    expect(byDate["2026-12-31"]).toHaveLength(2);
  });
});

describe("restrictedDates", () => {
  const dates = ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-08", "2027-01-09"];
  const { byDate } = restrictionsByDate([bulletin(1, dates.map((date) => day(date)))], "2026-12-01");

  it("shows the next five from the first day of the range", () => {
    expect(restrictedDates(byDate, { from: "2026-12-31", to: "2026-12-31" })).toEqual(dates.slice(1, 6));
    expect(restrictedDates(byDate, { from: "2027-01-05", to: "2027-01-05" })).toEqual(dates.slice(5));
  });

  it("never leaves out a day of the range", () => {
    expect(restrictedDates(byDate, { from: "2026-12-30", to: "2027-01-09" })).toEqual(dates);
  });
});

describe("restrictionReview", () => {
  const today = "2026-12-31";
  it("shows only the problems still ahead", () => {
    const b = bulletin(1, [day("2027-01-11")], { problems: [{ date: "2026-12-24", text: "viejo" }, { date: "2027-01-03", text: "nuevo" }] });
    expect(restrictionReview({ bulletins: [b], lastReadOn: today, today })).toEqual([{ url: b.url, text: "Revisa el boletín de restricciones: nuevo." }]);
  });

  it("keeps an unreadable bulletin for thirty days", () => {
    const unreadable = (foundOn: string) => restrictionReview({ bulletins: [bulletin(1, [], { foundOn, problems: [{ date: null, text: "sin tabla" }] })], lastReadOn: today, today });
    expect(unreadable("2026-12-20")).toHaveLength(1);
    expect(unreadable("2026-11-20")).toHaveLength(0);
  });

  it("says when the readings stopped or never worked", () => {
    expect(restrictionReview({ bulletins: [], lastReadOn: "2026-12-29", today })).toEqual([]);
    expect(restrictionReview({ bulletins: [], lastReadOn: "2026-12-28", today })[0].text).toContain("28 dic");
    expect(restrictionReview({ bulletins: [], lastReadOn: null, today })).toHaveLength(1);
  });
});

describe("the roads", () => {
  it("writes them readable", () => {
    expect(roadLabel("BOGOTÁ (DESDE LA CALLE 245) - CHÍA-UBATÉ")).toBe("Bogotá (desde la calle 245) – Chía – Ubaté");
    expect(roadLabel("BOGOTÁ (DESDE EL PEAJE PATIOS) – LA CALERA")).toBe("Bogotá (desde el peaje Patios) – La Calera");
    expect(roadLabel("Barranquilla- Ye De Ciénaga")).toBe("Barranquilla – Ye de Ciénaga");
  });

  it("finds them without accents, in any word order, and sorts them", () => {
    const roads = ["POPAYÁN - PASTO", "BOGOTÁ - CHOACHÍ", "BOGOTÁ - MELGAR - IBAGUÉ"];
    expect(findRoads(roads, "")).toEqual(["Bogotá – Choachí", "Bogotá – Melgar – Ibagué", "Popayán – Pasto"]);
    expect(findRoads(roads, " ibague BOGOTA ")).toEqual(["Bogotá – Melgar – Ibagué"]);
    expect(findRoads(roads, "leticia")).toEqual([]);
  });
});

describe("the labels", () => {
  it("writes the hours the Colombian way", () => {
    expect(restrictionHours({ starts: "08:00", ends: "23:00" })).toBe("8\u00a0a.\u00a0m. a 11\u00a0p.\u00a0m.");
    expect(restrictionHours({ starts: "12:30", ends: "24:00" })).toBe("12:30\u00a0p.\u00a0m. a 12\u00a0a.\u00a0m.");
    expect(restrictionHours({ starts: null, ends: null })).toBe("Horario en el boletín");
  });

  it("warns that some roads have other hours", () => {
    expect(restrictionScope("Aplica en todas las vías a restringir.\nEn la vía Bogotá - Ibagué desde las 08:00 hasta las 01:00 horas.")).toBe("Todas las vías de la lista, con otro horario en algunas");
    expect(restrictionScope("Aplica en la vía Ibagué – Bogotá.")).toBe("Solo algunas vías");
  });

  it("tells every road from some of them", () => {
    expect(coversAllRoads("Aplica en todas las vías a restringir enunciadas en este documento")).toBe(true);
    expect(coversAllRoads("Aplica en las 41 vías a restringir más adelante")).toBe(true);
    expect(coversAllRoads("Aplica únicamente en la vía: Rumichaca – Popayán")).toBe(false);
  });
});
