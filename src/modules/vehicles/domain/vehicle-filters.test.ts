import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILTERS,
  filterVehicleRows,
  ownerOptions,
  NO_OWNER,
  THIRD_PARTY_OWNER,
  applyFleetParams,
  parseFilterParams,
  type FilterableRow,
} from "./vehicle-filters";

function r(p: Partial<FilterableRow> & { plate: string }): FilterableRow {
  return {
    className: "Camión",
    ownerName: "TRANSPORTES EL IMPERIO",
    ownerGroup: "IMPERIO",
    driverName: null,
    vehicleStatus: "ACTIVE",
    overall: "ok",
    capacity: null,
    ...p,
  };
}

const rows: FilterableRow[] = [
  r({ plate: "JVK-590", driverName: "HECTOR MONTAÑO", className: "Tractocamión" }),
  r({ plate: "XJA-347", overall: "expired", driverName: "JOSE GONZALEZ" }),
  r({ plate: "WOM-158", ownerGroup: "PAEZ", ownerName: "FABIÁN PÁEZ", overall: "warning" }),
  r({ plate: "S88490", ownerGroup: "THIRD_PARTY", ownerName: "BANCOLOMBIA", className: "Remolque" }),
  r({ plate: "R18936", ownerGroup: null, ownerName: null }),
  r({ plate: "PHU-161", vehicleStatus: "SOLD", overall: "inactive" }),
  r({ plate: "O35-ADL", vehicleStatus: "IDLE" }),
];

const plates = (list: FilterableRow[]) => list.map((x) => x.plate);

describe("filterVehicleRows", () => {
  it("hides sold vehicles by default", () => {
    expect(plates(filterVehicleRows(rows, DEFAULT_FILTERS))).not.toContain("PHU-161");
    expect(filterVehicleRows(rows, DEFAULT_FILTERS)).toHaveLength(6);
  });

  it("filters by status", () => {
    expect(plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, status: "SOLD" }))).toEqual(["PHU-161"]);
    expect(plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, status: "IDLE" }))).toEqual(["O35-ADL"]);
    expect(filterVehicleRows(rows, { ...DEFAULT_FILTERS, status: "ALL" })).toHaveLength(7);
  });

  it("filters by group, including vehicles without owner", () => {
    expect(plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, group: "PAEZ" }))).toEqual(["WOM-158"]);
    expect(plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, group: "THIRD_PARTY" }))).toEqual(["S88490"]);
    expect(plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, group: "NONE" }))).toEqual(["R18936"]);
  });

  it("filters by owner and class", () => {
    expect(
      plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, owner: "BANCOLOMBIA" })),
    ).toEqual(["S88490"]);
    expect(
      plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, classNames: ["Tractocamión"] })),
    ).toEqual(["JVK-590"]);
  });

  it("filters by several classes at once across the fleet", () => {
    expect(
      plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, classNames: ["Tractocamión", "Remolque"] })),
    ).toEqual(["JVK-590", "S88490"]);
    expect(filterVehicleRows(rows, { ...DEFAULT_FILTERS, classNames: [] })).toHaveLength(6);
  });

  it("keeps only vehicles without capacity when asked", () => {
    const withCap = [
      r({ plate: "A1", capacity: 34 }),
      r({ plate: "A2", capacity: null }),
      r({ plate: "A3", capacity: 8.5 }),
    ];
    expect(plates(filterVehicleRows(withCap, { ...DEFAULT_FILTERS, onlyNoCapacity: true }))).toEqual(["A2"]);
    expect(filterVehicleRows(withCap, DEFAULT_FILTERS)).toHaveLength(3);
  });

  it("keeps recently edited vehicles visible under the no-capacity filter", () => {
    const withCap = [r({ plate: "A1", capacity: 34 }), r({ plate: "A2", capacity: null })];
    const f = { ...DEFAULT_FILTERS, onlyNoCapacity: true };
    expect(plates(filterVehicleRows(withCap, f, { keepPlates: new Set(["A1"]) }))).toEqual(["A1", "A2"]);
  });

  it("shows only cargo classes while editing capacities", () => {
    const mixed = [
      r({ plate: "C1", className: "Camión" }),
      r({ plate: "T1", className: "Tractocamión" }),
      r({ plate: "R1", className: "Remolque" }),
      r({ plate: "U1", className: "Turbo" }),
      r({ plate: "M1", className: "Motocicleta" }),
      r({ plate: "K1", className: "Camioneta" }),
      r({ plate: "A1", className: "Automóvil" }),
    ];
    expect(plates(filterVehicleRows(mixed, { ...DEFAULT_FILTERS, editCapacity: true }))).toEqual([
      "C1",
      "T1",
      "R1",
      "U1",
    ]);
    expect(filterVehicleRows(mixed, DEFAULT_FILTERS)).toHaveLength(7);
  });

  it("never brings back sold vehicles through the kept plates", () => {
    const sold = [r({ plate: "S1", vehicleStatus: "SOLD", capacity: 3 })];
    const f = { ...DEFAULT_FILTERS, onlyNoCapacity: true };
    expect(filterVehicleRows(sold, f, { keepPlates: new Set(["S1"]) })).toEqual([]);
  });

  it("groups every third-party owner under one owner option", () => {
    expect(
      plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, owner: THIRD_PARTY_OWNER })),
    ).toEqual(["S88490"]);
  });

  it("finds vehicles without owner through the owner filter", () => {
    expect(plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, owner: NO_OWNER }))).toEqual(["R18936"]);
  });

  it("shows only vehicles with alerts when asked", () => {
    expect(plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, onlyAlerts: true }))).toEqual([
      "XJA-347",
      "WOM-158",
    ]);
  });

  it("searches plate (ignoring hyphen and case) and driver", () => {
    expect(plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, search: "jvk590" }))).toEqual(["JVK-590"]);
    expect(plates(filterVehicleRows(rows, { ...DEFAULT_FILTERS, search: "montano" }))).toEqual(["JVK-590"]);
  });
});

describe("ownerOptions", () => {
  it("lists only the company's own owners, sorted and without repeats", () => {
    const rows = [
      { ownerName: "TRANSPORTES EL IMPERIO", ownerGroup: "IMPERIO" as const },
      { ownerName: "BANCOLOMBIA", ownerGroup: "THIRD_PARTY" as const },
      { ownerName: "FABIÁN PÁEZ", ownerGroup: "PAEZ" as const },
      { ownerName: "FABIÁN PÁEZ", ownerGroup: "PAEZ" as const },
      { ownerName: null, ownerGroup: null },
    ];
    expect(ownerOptions(rows).map((o) => o.value)).toEqual(["FABIÁN PÁEZ", "TRANSPORTES EL IMPERIO"]);
  });

  it("leaves Sandra Páez out of the options", () => {
    const rows = [
      { ownerName: "SANDRA MARCELA PÁEZ PORRAS", ownerGroup: "PAEZ" as const },
      { ownerName: "FABIÁN PÁEZ", ownerGroup: "PAEZ" as const },
    ];
    expect(ownerOptions(rows).map((o) => o.value)).toEqual(["FABIÁN PÁEZ"]);
  });

  it("leaves Sandra Páez out whatever the case of her stored name", () => {
    const rows = [
      { ownerName: "Sandra Marcela Páez Porras", ownerGroup: "PAEZ" as const },
      { ownerName: "Fabián Páez", ownerGroup: "PAEZ" as const },
    ];
    expect(ownerOptions(rows).map((o) => o.value)).toEqual(["Fabián Páez"]);
  });

  it("labels each owner in title case and keeps the stored name as the value", () => {
    const rows = [{ ownerName: "TRANSPORTES EL IMPERIO", ownerGroup: "IMPERIO" as const }];
    expect(ownerOptions(rows)).toEqual([{ value: "TRANSPORTES EL IMPERIO", label: "Transportes El Imperio" }]);
  });
});

describe("parseFilterParams capacity and classes", () => {
  it("reads one or several classes, accepting the old single `clase` param", () => {
    expect(parseFilterParams({ clase: "Remolque" }).classNames).toEqual(["Remolque"]);
    expect(parseFilterParams({ clase: ["Remolque", "Camión", "Remolque", ""] }).classNames).toEqual([
      "Remolque",
      "Camión",
    ]);
  });

  it("turns the capacity mode on with `capacidades=1`, with the no-capacity filter on by default", () => {
    const f = parseFilterParams({ capacidades: "1" });
    expect(f.editCapacity).toBe(true);
    expect(f.onlyNoCapacity).toBe(true);
    expect(parseFilterParams({ capacidades: "1", sincap: "0" }).onlyNoCapacity).toBe(false);
  });

  it("ignores the no-capacity filter outside the capacity mode", () => {
    const f = parseFilterParams({ sincap: "1" });
    expect(f.editCapacity).toBe(false);
    expect(f.onlyNoCapacity).toBe(false);
  });
});

describe("applyFleetParams", () => {
  it("writes one `clase` param per class and clears them", () => {
    const sp = new URLSearchParams("vista=activos&clase=Old");
    applyFleetParams(sp, { classNames: ["Camión", "Remolque"] });
    expect(sp.getAll("clase")).toEqual(["Camión", "Remolque"]);
    expect(sp.get("vista")).toBe("activos");
    applyFleetParams(sp, { classNames: [] });
    expect(sp.has("clase")).toBe(false);
  });

  it("turns the capacity mode on and off, dropping the filter flag with it", () => {
    const sp = new URLSearchParams();
    applyFleetParams(sp, { editCapacity: true });
    expect(sp.toString()).toBe("capacidades=1");
    applyFleetParams(sp, { onlyNoCapacity: false });
    expect(sp.toString()).toBe("capacidades=1&sincap=0");
    applyFleetParams(sp, { onlyNoCapacity: true });
    expect(sp.toString()).toBe("capacidades=1");
    applyFleetParams(sp, { onlyNoCapacity: false });
    applyFleetParams(sp, { editCapacity: false });
    expect(sp.toString()).toBe("");
  });

  it("round-trips through parseFilterParams", () => {
    const sp = new URLSearchParams();
    applyFleetParams(sp, { editCapacity: true, onlyNoCapacity: false, classNames: ["Camión", "Remolque"] });
    expect(parseFilterParams(sp)).toMatchObject({
      editCapacity: true,
      onlyNoCapacity: false,
      classNames: ["Camión", "Remolque"],
    });
  });
});

describe("parseFilterParams", () => {
  it("returns the defaults without params", () => {
    expect(parseFilterParams({})).toEqual(DEFAULT_FILTERS);
  });

  it("reads group, status and alerts", () => {
    expect(parseFilterParams({ grupo: "PAEZ", estado: "IN_WORKSHOP", alertas: "1" })).toEqual({
      ...DEFAULT_FILTERS,
      group: "PAEZ",
      status: "IN_WORKSHOP",
      onlyAlerts: true,
    });
  });

  it("ignores unknown values and takes the first of repeated params", () => {
    expect(parseFilterParams({ grupo: "x", estado: "y", alertas: "0" })).toEqual(DEFAULT_FILTERS);
    expect(parseFilterParams({ grupo: ["NONE", "PAEZ"] }).group).toBe("NONE");
  });
});
