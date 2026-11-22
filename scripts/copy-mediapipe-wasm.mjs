// Copies the MediaPipe WASM files from the pinned package into public/mediapipe/wasm/
// so the game serves them itself (no CDN). Output is git-ignored.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const target = resolve(root, 'public', 'mediapipe', 'wasm');

if (!existsSync(source)) {
  console.error(`copy-mediapipe-wasm: source not found: ${source}\nRun "npm install" first.`);
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });

const files = readdirSync(target);
if (files.length === 0) {
  console.error('copy-mediapipe-wasm: no files were copied.');
  process.exit(1);
}
console.log(`copy-mediapipe-wasm: copied ${files.length} files to public/mediapipe/wasm/`);
