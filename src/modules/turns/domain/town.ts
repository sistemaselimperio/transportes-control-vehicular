/**
 * The town (municipality) a free-text place names, for places that don't follow the remission's
 * "Ciudad - Departamento" last line: company point labels ("CUB — Cucaita"), finca addresses ("GUASCA")
 * or typed addresses ("Vereda Firita, Ráquira, Boyacá"). Only the departments the fleet works in count.
 */
import { DEPARTMENTS } from "@/modules/shared/domain/municipalities";

/** DANE codes of Boyacá, Cundinamarca and Santander. */
const SERVED_DEPARTMENTS = ["15", "25", "68"];

/** Lowercase, no accents, every non letter/digit run as one space, padded so whole words match as " word ". */
const words = (text: string) =>
  ` ${text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/** Towns whose official DANE name is not how people write them: the short name, also matched. */
const SHORT_NAMES: Record<string, string> = {
  [words("Villa de San Diego de Ubaté")]: "Ubaté",
  [words("Güicán de la Sierra")]: "Güicán",
};

const TOWNS = DEPARTMENTS.filter((d) => SERVED_DEPARTMENTS.includes(d.code)).flatMap((d) =>
  d.cities.flatMap((m) => {
    const short = SHORT_NAMES[words(m.name)];
    const name = short ?? m.name;
    return short ? [{ key: words(m.name), name }, { key: words(short), name }] : [{ key: words(m.name), name }];
  }),
);

/** Department names that are also towns (Boyacá, Boyacá): a match on them counts only when no other town is named. */
const DEPARTMENT_KEYS = new Set(DEPARTMENTS.filter((d) => SERVED_DEPARTMENTS.includes(d.code)).map((d) => words(d.name)));

/**
 * The town named in `text`: the last one when several are (addresses end with the town), the longest at
 * the same position; null when none is.
 */
export function townIn(text: string): string | null {
  const haystack = words(text);
  if (haystack.trim() === "") return null;
  const matches: Array<{ at: number; key: string; name: string }> = [];
  for (const town of TOWNS) {
    let at = haystack.indexOf(town.key);
    while (at !== -1) {
      matches.push({ at, key: town.key, name: town.name });
      at = haystack.indexOf(town.key, at + 1);
    }
  }
  const towns = matches.some((m) => !DEPARTMENT_KEYS.has(m.key)) ? matches.filter((m) => !DEPARTMENT_KEYS.has(m.key)) : matches;
  if (towns.length === 0) return null;
  towns.sort((a, b) => b.at - a.at || b.key.length - a.key.length);
  return towns[0].name;
}
