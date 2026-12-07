// Copies the onnxruntime-web files the CLIP model needs into public/ort, so the page never loads them from a third-party CDN.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
const from = new URL('../node_modules/onnxruntime-web/dist/', import.meta.url);
const to = new URL('../public/ort/', import.meta.url);
mkdirSync(to, { recursive: true });
for (const name of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  if (!existsSync(new URL(name, from))) { console.error(`missing ${name} in onnxruntime-web`); process.exit(1); }
  copyFileSync(new URL(name, from), new URL(name, to));
}
console.log('onnxruntime-web files copied to public/ort');
