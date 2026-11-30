/**
 * Where pdf.js finds its WASM decoders (CCITTFax, JBIG2, JPX), copied to `public/pdfjs/wasm/` by
 * `scripts/copy-pdfjs-wasm.mjs` on predev/prebuild. Without it, scanned PDFs using those codecs render blank.
 */
export const PDFJS_WASM_URL = "/pdfjs/wasm/";
