import { docBlocks, tableColumnWeights } from "../domain/document-text";

/** The document text with the "| a | b |" tables drawn as tables and a line where the worker signs. */
export function DocumentText({ text, firma }: { text: string; firma?: string | null }) {
  return (
    <div className="font-sans text-sm leading-relaxed">
      {docBlocks(text).map((b, idx) => {
        if (b.type === "text") {
          return (
            <pre key={idx} className="font-sans whitespace-pre-wrap">
              {b.text}
            </pre>
          );
        }
        if (b.type === "signature" || b.type === "employer-signature") {
          return (
            <div key={idx} className="relative mt-20 w-64 max-w-full border-t-2 border-black pb-1">
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL of the signature */}
              {firma && b.type === "signature" && <img src={firma} alt="Firma del trabajador" className="absolute bottom-full left-0 mb-0.5 h-16 object-contain" />}
            </div>
          );
        }
        const weights = tableColumnWeights(b.rows);
        const total = weights.reduce((a, w) => a + w, 0);
        return (
          <table key={idx} className="my-2 w-full table-fixed border-collapse">
            <colgroup>
              {weights.map((w, k) => (
                <col key={k} style={{ width: `${(w / total) * 100}%` }} />
              ))}
            </colgroup>
            <tbody>
              {b.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, k) => (
                    <td key={k} colSpan={k === row.length - 1 ? weights.length - k : 1} className={`border border-foreground/60 px-2 py-1 align-top ${k % 2 === 0 ? "font-semibold" : ""}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}
