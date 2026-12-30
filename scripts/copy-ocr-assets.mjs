// The OCR engine is served from our own site rather than a CDN; public/ocr is generated, not committed.
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("public/ocr", { recursive: true });
const files = {
  "worker.min.js": "node_modules/tesseract.js/dist/worker.min.js",
  "eng.traineddata.gz": "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
};
for (const build of ["lstm", "simd-lstm", "relaxedsimd-lstm"]) {
  files[`tesseract-core-${build}.wasm.js`] = `node_modules/tesseract.js-core/tesseract-core-${build}.wasm.js`;
}
for (const [name, source] of Object.entries(files)) cpSync(source, `public/ocr/${name}`);
