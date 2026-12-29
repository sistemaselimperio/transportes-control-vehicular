import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/permissions";
import { brandFor } from "./brand";

describe("brandFor", () => {
  it.each<Role>(["dispatcher", "loader"])("gives %s the livestock logistics brand", (role) => {
    expect(brandFor(role)).toEqual({
      variant: "logistics",
      name: "Logística Ganadera",
      slogan: "Del campo a tu destino",
    });
  });

  it("gives hr the group brand for personnel management", () => {
    expect(brandFor("hr")).toEqual({
      variant: "hr",
      name: "Grupo Imperio",
      slogan: "Gestión de Personal",
    });
  });

  it("gives the enturner the group brand for transfers", () => {
    expect(brandFor("enturner")).toEqual({
      variant: "transfers",
      name: "Grupo Imperio",
      slogan: "Traslados",
    });
  });

  it.each<Role>(["admin", "staff", "assistant", "superadmin"])("gives %s the group name with the fleet area and logo", (role) => {
    expect(brandFor(role)).toEqual({
      variant: "imperio",
      name: "Grupo Imperio",
      slogan: "Control de Flota",
    });
  });
});
