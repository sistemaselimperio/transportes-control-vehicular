import { afterEach, describe, expect, it, vi } from "vitest";
import { findPublication, parseBulletinPage } from "./ministry-site";

/** The shapes seen in the real bulletins of 2022 to 2026. */
const PAGE = `<table><tbody>
<tr><td colspan="3"><p><strong>PUENTE FESTIVO &ldquo;A&Ntilde;O NUEVO&rdquo;</strong></p></td></tr>
<tr><td><p>D&Iacute;A</p></td><td><p>FECHA</p></td><td><p>HORARIO</p></td></tr>
<tr><td><p>VIERNES</p><p>(FESTIVO)</p></td><td><p>01 de enero de 2027</p></td>
<td><p>&nbsp;</p><p><strong>1</strong><strong>0</strong>:00 a 2<span>1</span>:00 horas</p><p>Aplica en todas las v&iacute;as&nbsp;a restringir.</p><div>Excepto<br>una.</div></td></tr>
<tr><td>SABADO</td><td>02 de enero de 2027</td><td>No aplica</td></tr>
</tbody></table>
<table><tbody>
<tr><td><h4><strong><em>V&Iacute;AS A RESTRINGIR :</em></strong></h4></td></tr>
<tr><td><ol><li>ARMENIA - QUIMBAYA.</li></ol><ol><li value="2">BARRANQUILLA - CARTAGENA <em>(V&Iacute;A AL MAR)</em>.</li></ol></td></tr>
<tr><td><p>V&Iacute;AS CON EXCEPCI&Oacute;N DE RESTRICCI&Oacute;N:</p></td></tr>
<tr><td><ol><li>BUCARAMANGA - LA LIZAMA.</li></ol></td></tr>
</tbody></table>`;

describe("parseBulletinPage", () => {
  it("reads the rows by paragraph, whatever inline tags split the numbers", () => {
    expect(parseBulletinPage(PAGE).rows).toEqual([
      { day: "VIERNES (FESTIVO)", date: "01 de enero de 2027", schedule: "10:00 a 21:00 horas\nAplica en todas las vías a restringir.\nExcepto\nuna." },
      { day: "SABADO", date: "02 de enero de 2027", schedule: "No aplica" },
    ]);
  });

  it("joins a list of roads cut in several", () => {
    const { roads, exemptRoads } = parseBulletinPage(PAGE);
    expect(roads).toEqual(["ARMENIA - QUIMBAYA", "BARRANQUILLA - CARTAGENA (VÍA AL MAR)"]);
    expect(exemptRoads).toEqual(["BUCARAMANGA - LA LIZAMA"]);
  });

  it("finds the lists outside a table too", () => {
    const page = `<section><div><div><h3>V&iacute;as a restringir</h3></div><ol><li>Uno.</li></ol></div></section><section><div><h3>V&iacute;as con Excepci&oacute;n de Restricci&oacute;n</h3></div><ol><li>Dos.</li></ol></section>`;
    expect(parseBulletinPage(page)).toEqual({ rows: [], roads: ["Uno"], exemptRoads: ["Dos"] });
  });

  it("returns nothing from another kind of page", () => {
    expect(parseBulletinPage("<html><body><p>Error</p></body></html>")).toEqual({ rows: [], roads: [], exemptRoads: [] });
  });
});

describe("findPublication", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (location: string | null, status = 302) => vi.stubGlobal("fetch", async () => new Response(null, { status, headers: location ? { location } : {} }));

  it("follows the number to its address", async () => {
    answer("https://mintransporte.gov.co/publicaciones/12452/boletin-estrategico/");
    expect(await findPublication(12452)).toEqual({ id: 12452, url: "https://mintransporte.gov.co/publicaciones/12452/boletin-estrategico/", slug: "boletin-estrategico" });
  });

  it("knows when the number does not exist", async () => {
    answer("https://mintransporte.gov.co/error.php?code=2064&showErrorPage=1");
    expect(await findPublication(1)).toBeNull();
  });

  it.each(["https://otro.com/publicaciones/7/boletin/", "https://mintransporte.gov.co/publicaciones/8/boletin/", null])("fails on an answer it does not know: %s", async (location) => {
    answer(location);
    await expect(findPublication(7)).rejects.toThrow("unexpected answer");
  });
});
