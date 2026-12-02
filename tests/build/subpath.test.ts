// Subpath_Test (pages-deploy requirements 2.1 to 2.6, design "Subpath test", Property 1).
//
// Builds the site with public/ copied (so mediapipe/ and art/ are present), serves the
// output under /pulari/ with node:http on 127.0.0.1, and requests every file the page
// needs. All failures are collected so one message names every file that did not return 200.
//
// The MediaPipe WASM files are git-ignored and `npm test` runs before `npm run build` in
// CI, so this test runs the same copy script as `prebuild` when the files are missing, and
// fails with a clear message if they are still missing afterwards.
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TMP_PARENT = join(ROOT, '.vitest');
const PREFIX = '/pulari/';
const WASM_DIR = join(ROOT, 'public', 'mediapipe', 'wasm');

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.task': 'application/octet-stream',
};

function listFiles(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listFiles(path, base));
    else out.push(relative(base, path).split(sep).join('/'));
  }
  return out;
}

function ensureWasm(): void {
  const present = (): boolean => existsSync(WASM_DIR) && listFiles(WASM_DIR).some((f) => f.endsWith('.wasm'));
  if (!present()) {
    execFileSync(process.execPath, [join(ROOT, 'scripts', 'copy-mediapipe-wasm.mjs')], { cwd: ROOT, stdio: 'pipe' });
  }
  if (!present()) {
    throw new Error(
      'public/mediapipe/wasm/ has no .wasm files. Run "npm install" and then "npm run copy-mediapipe-wasm" ' +
        '(the same step as prebuild), then run the tests again.',
    );
  }
}

function startServer(dir: string): Promise<Server> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (!url.pathname.startsWith(PREFIX)) {
      res.writeHead(404).end();
      return;
    }
    let rel: string;
    try {
      rel = decodeURIComponent(url.pathname.slice(PREFIX.length));
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(dir, rel));
    if (!file.startsWith(dir + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'content-length': statSync(file).size,
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

describe('site served under /pulari/ (pages-deploy requirement 2)', () => {
  let tmpRoot = '';
  let outDir = '';
  let server: Server | undefined;
  let origin = '';

  beforeAll(async () => {
    ensureWasm();
    mkdirSync(TMP_PARENT, { recursive: true });
    tmpRoot = mkdtempSync(join(TMP_PARENT, 'subpath-test-'));
    outDir = join(tmpRoot, 'dist');
    // Vite reads NODE_ENV; Vitest sets "test". Same handling as no-dev-code.test.ts.
    const before = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'production';
    try {
      await build({
        root: ROOT,
        configFile: join(ROOT, 'vite.config.ts'),
        mode: 'production',
        logLevel: 'silent',
        build: { outDir, emptyOutDir: true, copyPublicDir: true, reportCompressedSize: false },
      });
    } finally {
      if (before === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = before;
    }
    server = await startServer(outDir);
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, 240000);

  afterAll(async () => {
    if (server !== undefined) await new Promise<void>((resolve) => server?.close(() => resolve()));
    if (tmpRoot !== '') rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('returns 200 for the page, its linked files, mediapipe/ and the 10 art files', async () => {
    const artFiles = readdirSync(join(ROOT, 'public', 'art')).sort();
    expect(artFiles).toHaveLength(10);

    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    const linked: string[] = [];
    for (const m of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
      const ref = m[1] ?? '';
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) continue;
      linked.push(new URL(ref, `${origin}${PREFIX}`).pathname.slice(PREFIX.length));
    }
    expect(linked.some((p) => p.endsWith('.js'))).toBe(true);

    const mediapipe = listFiles(join(outDir, 'mediapipe')).map((f) => `mediapipe/${f}`);
    expect(mediapipe.some((f) => f.endsWith('.wasm'))).toBe(true);
    expect(mediapipe.some((f) => f.endsWith('.task'))).toBe(true);

    const targets = new Set<string>(['', ...linked, ...mediapipe, ...artFiles.map((f) => `art/${f}`)]);
    const failures: string[] = [];
    for (const path of targets) {
      const method = path.endsWith('.task') ? 'HEAD' : 'GET';
      const res = await fetch(`${origin}${PREFIX}${path}`, { method });
      // Drain the body so the socket is released.
      if (method === 'GET') await res.arrayBuffer();
      if (res.status !== 200) failures.push(`${PREFIX}${path} -> ${res.status}`);
    }
    expect(failures, `Files not served with 200:\n${failures.join('\n')}`).toEqual([]);
  });

  it('has no absolute /mediapipe or /art root path in the built JS and CSS', () => {
    const offenders: string[] = [];
    const files = listFiles(outDir).filter((f) => /\.(?:js|css)$/.test(f) && !f.startsWith('mediapipe/'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const text = readFileSync(join(outDir, f), 'utf8');
      if (/["'`(]\/(?:mediapipe|art)\b/.test(text)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  it("keeps base: './' in vite.config.ts", () => {
    expect(readFileSync(join(ROOT, 'vite.config.ts'), 'utf8')).toContain("base: './'");
  });
});
