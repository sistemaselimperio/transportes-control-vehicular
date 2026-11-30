// Copies the pdf.js WASM decoders (CCITTFax, JBIG2, JPX) into public/pdfjs/wasm so the browser can load them.
import { cp, mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const from = fileURLToPath(new URL("../node_modules/pdfjs-dist/wasm/", import.meta.url));
const to = fileURLToPath(new URL("../public/pdfjs/wasm/", import.meta.url));

await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
await cp(from, to, { recursive: true });
console.log(`pdf.js wasm copied to ${to.replace(root, "")}`);
