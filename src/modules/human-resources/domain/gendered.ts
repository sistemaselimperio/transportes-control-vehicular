/** The words of the documents that change with the worker being a man or a woman. */
import type { Gender } from "./employee";

/** The form for a man or a woman; the neutral one ("o/a") when it is not registered or the document is older than the field. */
export function gendered(gender: Gender | null | undefined, man: string, woman: string, neutral: string): string {
  if (gender === "hombre") return man;
  if (gender === "mujer") return woman;
  return neutral;
}
