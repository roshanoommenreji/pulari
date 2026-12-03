// Build_Test (requirements 22.2, 22.4, 22.5, 25.5, 25.8, 26.5; design decisions D48, D49).
//
// Runs Vite's JS build() itself, so it does not depend on dist/ or on the order of
// `npm test` and `npm run build`. Output goes to temporary folders under .vitest/ and is
// deleted afterwards. `build.copyPublicDir` is false, so public/ (the large MediaPipe
// files) is neither copied nor touched, and the wasm copy step of `prebuild` is not run.
// Both builds run one after the other inside this one file.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, resolveConfig } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ART_ASSETS } from '../../src/game/assets/manifest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TMP_PARENT = join(ROOT, '.vitest');

const MARKER = '__PULARI_DEV_MARKER__';
const DEV_IDENTIFIERS = [
  'captureBridge',
  'installDevTools',
  'FixtureReplayPoseSource',
  'replayCamera',
  'fixtures/poses',
  // The dev state page (task 6.7, requirement 20.4): its script and its state table.
  'shotSequence',
  'isShotState',
  // The Form_Meter console log (player-feedback task 3.4, requirement 4.12).
  'formMeterLog',
  'createFormMeterLog',
  'loadFormMeterLog',
];
const CDN_HOSTS = ['cdn.jsdelivr', 'unpkg', 'storage.googleapis'];

/**
 * The only https or http strings the production output may contain. Each one is a string
 * inside a dependency, not a request the game makes.
 *  - `https://www.w3.org/`, `http://www.w3.org/`: XML, SVG and XHTML namespace names
 *    that Phaser and the browser APIs use as identifiers. Nothing is fetched.
 *  - `https://odml.pa.googleapis.com/v1/log`: the usage logger string inside
 *    @mediapipe/tasks-vision. The page CSP `connect-src 'self'` blocks the request, and
 *    the CSP test below proves the policy is in the built page.
 *  - `https://phaser.io`, `https://phaser.io/`: the link in Phaser's console banner and
 *    its help text. Shown as text only.
 */
const ALLOWED_URL_PREFIXES: readonly string[] = [
  'http://www.w3.org/',
  'https://www.w3.org/',
  'https://odml.pa.googleapis.com/v1/log',
  'https://phaser.io',
];

interface BuiltFile {
  readonly path: string;
  readonly text: string;
}

function readAll(dir: string): BuiltFile[] {
  const out: BuiltFile[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...readAll(path));
    else out.push({ path: relative(dir, path), text: readFileSync(path, 'latin1') });
  }
  return out;
}

function listPaths(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...listPaths(path, base));
    else out.push(relative(base, path).replaceAll('\\', '/'));
  }
  return out;
}

async function buildInto(outDir: string, forceDev: boolean): Promise<void> {
  // Vite reads NODE_ENV to decide `import.meta.env.DEV`. Vitest sets it to "test", which
  // would make DEV true in the production build and hide a missing gate.
  const before = process.env['NODE_ENV'];
  process.env['NODE_ENV'] = 'production';
  try {
    await build({
      root: ROOT,
      configFile: join(ROOT, 'vite.config.ts'),
      mode: 'production',
      logLevel: 'silent',
      ...(forceDev ? { define: { 'import.meta.env.DEV': 'true' } } : {}),
      build: {
        outDir,
        emptyOutDir: true,
        copyPublicDir: false,
        reportCompressedSize: false,
      },
    });
  } finally {
    if (before === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = before;
  }
}

function urlsIn(files: readonly BuiltFile[]): string[] {
  const found = new Set<string>();
  for (const file of files) {
    for (const url of file.text.match(/https?:\/\/[^\s'"`)\\<>,]+/g) ?? []) found.add(url);
  }
  return [...found].sort();
}

describe('production build (requirement 22)', () => {
  let tmpRoot = '';
  let prodDir = '';
  let devDir = '';
  let prod: BuiltFile[] = [];
  let dev: BuiltFile[] = [];

  beforeAll(async () => {
    mkdirSync(TMP_PARENT, { recursive: true });
    tmpRoot = mkdtempSync(join(TMP_PARENT, 'build-test-'));
    prodDir = join(tmpRoot, 'prod');
    devDir = join(tmpRoot, 'dev-control');
    await buildInto(prodDir, false);
    prod = readAll(prodDir);
    await buildInto(devDir, true);
    dev = readAll(devDir);
  }, 240000);

  afterAll(() => {
    if (tmpRoot !== '') rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('emits files, with no public/ copy', () => {
    const paths = prod.map((f) => f.path.replaceAll('\\', '/'));
    expect(paths).toContain('index.html');
    expect(paths.some((p) => p.endsWith('.js'))).toBe(true);
    expect(paths.some((p) => p.includes('mediapipe'))).toBe(false);
  });

  // Requirement 1.3. This build has copyPublicDir false, so art/*.webp is not in prodDir.
  // What is checked instead: Vite's publicDir is public/ (its own copy step puts public/art
  // at art/ in dist/ in `npm run build`), public/art holds the ten files, and the built
  // bundle names every file and builds each URL as base-relative "./art/<file>".
  it('serves public/art through Vite publicDir, which holds the ten art files', async () => {
    const config = await resolveConfig({ root: ROOT, configFile: join(ROOT, 'vite.config.ts') }, 'build');
    expect(config.publicDir.replaceAll('\\', '/')).toBe(join(ROOT, 'public').replaceAll('\\', '/'));
    expect(config.base).toBe('./');
    const onDisk = readdirSync(join(ROOT, 'public', 'art')).sort();
    expect(onDisk).toEqual(ART_ASSETS.map((a) => a.file).sort());
    for (const name of onDisk) expect(statSync(join(ROOT, 'public', 'art', name)).size).toBeGreaterThan(0);
  });

  it('names every art file and builds its URL base-relative, with no host', () => {
    const js = prod.filter((f) => f.path.endsWith('.js'));
    const all = js.map((f) => f.text).join('\n');
    for (const art of ART_ASSETS) expect(all, art.file).toMatch(new RegExp(`["'\`]${art.file}["'\`]`));
    // The artUrl template, minified: `./art/${e}`, quoted and directly followed by the file.
    expect(all).toMatch(/[`"']\.\/art\/(\$\{\w+\}|[`"'])/);
    // No art path with a leading slash (site-absolute) or a scheme and host in front.
    expect(all).not.toMatch(/[`"']\/art\//);
    expect(all).not.toMatch(/https?:\/\/[^\s'"`]*\/art\//);
    expect(all).not.toMatch(/\/\/[^\s'"`/]+\/art\//);
    for (const file of prod.filter((f) => !f.path.endsWith('.js'))) {
      expect(file.text, file.path).not.toMatch(/\bart\/[\w-]+\.webp/);
    }
  });

  it('contains no dev marker and no src/dev identifier', () => {
    const offenders: string[] = [];
    for (const file of prod) {
      for (const needle of [MARKER, ...DEV_IDENTIFIERS]) {
        if (file.text.includes(needle)) offenders.push(`${file.path}: ${needle}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps the dev recorder page out of the build', () => {
    const paths = listPaths(prodDir);
    expect(paths.filter((p) => /recorder/i.test(p))).toEqual([]);
    for (const file of prod) expect(file.text).not.toMatch(/dev\/recorder/);
  });

  // Requirement 20.4. index.html is the only build input, so the dev state page is served by
  // `npm run dev` and never built. Checked three ways: the configured input, the output
  // paths, and the output text.
  it('keeps the dev state page (src/dev/shots.html and its script) out of the build', async () => {
    const config = await resolveConfig({ root: ROOT, configFile: join(ROOT, 'vite.config.ts') }, 'build');
    const input = config.build.rollupOptions.input;
    expect(typeof input === 'string' ? [input] : input).toEqual([join(ROOT, 'index.html')]);
    expect(listPaths(prodDir).filter((p) => /shots/i.test(p))).toEqual([]);
    for (const file of prod) {
      expect(file.text, file.path).not.toMatch(/dev\/shots|shots\.html|shotStates/);
    }
  });

  it("carries the connect-src 'self' CSP in the built index.html", () => {
    const html = prod.find((f) => f.path === 'index.html')?.text ?? '';
    const tag = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/i.exec(html);
    const policy = tag?.[1];
    expect(policy).toBeDefined();
    const connect = (policy ?? '')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('connect-src'));
    expect(connect?.slice('connect-src'.length).trim()).toBe("'self'");
    expect(policy).not.toMatch(/https?:|\*|ws:/);
  });

  it('names no CDN host', () => {
    const offenders: string[] = [];
    for (const file of prod) {
      for (const host of CDN_HOSTS) {
        if (file.text.includes(host)) offenders.push(`${file.path}: ${host}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('has no http(s) URL except the allowed library strings', () => {
    const unexpected = urlsIn(prod).filter(
      (url) => !ALLOWED_URL_PREFIXES.some((prefix) => url.startsWith(prefix)),
    );
    expect(unexpected).toEqual([]);
  });

  it('positive control: a build with import.meta.env.DEV forced true contains the marker', () => {
    const withMarker = dev.filter((f) => f.text.includes(MARKER));
    expect(withMarker.length).toBeGreaterThan(0);
  });
});
