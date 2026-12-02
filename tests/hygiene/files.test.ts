// Requirements 25.4, 25.7, 26.13: no byte order mark, personal email, Windows user path,
// issue-tracker link or account identifier in any tracked text file.
// The patterns are built from fragments so this file does not match itself.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SKIP_PREFIXES = [
  'node_modules/',
  'dist/',
  'public/mediapipe/wasm/',
  'fixtures/video/',
  '.vitest/',
];
const BINARY_EXTENSIONS = ['.task', '.wasm', '.mp4', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.woff', '.woff2'];

const AT = String.fromCharCode(64);
const BACKSLASH = '\\\\';
const SEP = `[${BACKSLASH}/]`;

// A drive letter, then Users, then a real name. A name must start with a letter, digit or
// underscore, so the rule text "C:\Users\..." (three dots) and "<name>" placeholders do not match.
const WINDOWS_USER_PATH = new RegExp(`[A-Za-z]:${SEP}+Users${SEP}+[A-Za-z0-9_]`, 'i');
const EMAIL = new RegExp(`[A-Za-z0-9._%+-]+${AT}[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}`);
const TRACKER_LINK = new RegExp(`https?://[^\\s)\\]>"']*(${['atlas', 'sian'].join('')}|${['ji', 'ra'].join('')})`, 'i');
const ACCOUNT_ID = /\b\d{5,7}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

const CHECKS: ReadonlyArray<readonly [string, RegExp]> = [
  ['Windows user path', WINDOWS_USER_PATH],
  ['email address', EMAIL],
  ['issue-tracker link', TRACKER_LINK],
  ['account identifier', ACCOUNT_ID],
];

function trackedFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out
    .split('\0')
    .filter((p) => p.length > 0)
    .filter((p) => !SKIP_PREFIXES.some((prefix) => p.startsWith(prefix)))
    .filter((p) => !BINARY_EXTENSIONS.some((ext) => p.toLowerCase().endsWith(ext)))
    .filter((p) => existsSync(p));
}

interface Loaded {
  path: string;
  bytes: Buffer;
}

function loadTextFiles(): Loaded[] {
  const loaded: Loaded[] = [];
  for (const path of trackedFiles()) {
    const bytes = readFileSync(path);
    if (bytes.includes(0)) continue; // a NUL byte means binary
    loaded.push({ path, bytes });
  }
  return loaded;
}

const files = loadTextFiles();

function scan(): string[] {
  const problems: string[] = [];
  for (const { path, bytes } of files) {
    const lines = bytes.toString('utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const [label, pattern] of CHECKS) {
        if (pattern.test(line)) problems.push(`${path}:${index + 1}: ${label}`);
      }
    });
  }
  return problems;
}

describe('repository hygiene', () => {
  it('scans a non-trivial set of tracked text files', () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.some((f) => f.path === 'package.json')).toBe(true);
    expect(files.some((f) => f.path.startsWith('fixtures/video/'))).toBe(false);
    expect(files.some((f) => f.path.endsWith('.task'))).toBe(false);
  });

  it('skips the art images as binary and scans the new text files (haunted-ui-and-audio 21.3 to 21.5)', () => {
    expect(files.some((f) => f.path.startsWith('public/art/'))).toBe(false);
    expect(files.some((f) => f.path.endsWith('.webp'))).toBe(false);
    for (const path of ['.kiro/hooks/review-texts.json', 'src/game/cues.ts', 'src/game/figures.ts', 'src/ui/hudLayout.ts', 'README.md']) {
      expect(files.some((f) => f.path === path), path).toBe(true);
    }
    // Every tracked .ts, .md and .json file outside the skipped folders is in the scanned set.
    const scanned = new Set(files.map((f) => f.path));
    const missing = trackedFiles().filter((p) => /\.(ts|md|json)$/.test(p) && !scanned.has(p));
    expect(missing).toEqual([]);
  });

  it('has no byte order mark in any tracked text file', () => {
    const withBom = files
      .filter(({ bytes }) => bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
      .map((f) => f.path);
    expect(withBom).toEqual([]);
  });

  it('has no personal email, Windows user path, issue-tracker link or account identifier', () => {
    expect(scan()).toEqual([]);
  });

  describe('favicon (requirement 25.9)', () => {
    const ICON_LINK = /<link\s+rel="icon"[^>]*\shref="([^"]*)"[^>]*>/i;
    const MAX_ICON_BYTES = 10000;

    /** The page's own URL path and the folder Vite serves `public/` from (the site root). */
    const PAGES: ReadonlyArray<readonly [string, string]> = [
      ['index.html', '/index.html'],
      ['dev/recorder.html', '/dev/recorder.html'],
    ];

    function hrefOf(page: string): string {
      return ICON_LINK.exec(readFileSync(page, 'utf8'))?.[1] ?? '';
    }

    /** Resolves a relative href against the page URL, with the site root as the base. */
    function resolveFromSiteRoot(pageUrl: string, href: string): string {
      return new URL(href, `http://site.invalid${pageUrl}`).pathname;
    }

    it.each(PAGES)('%s links an icon by a relative path', (page) => {
      const href = hrefOf(page);
      expect(href).not.toBe('');
      expect(href).not.toMatch(/^[a-z][a-z0-9+.-]*:/i); // no scheme
      expect(href).not.toMatch(/^\/\//); // no host
      expect(href).not.toMatch(/^\//); // no leading slash
    });

    it.each(PAGES)('%s link resolves to a file under public/', (page, pageUrl) => {
      const resolved = resolveFromSiteRoot(pageUrl, hrefOf(page));
      expect(resolved).toBe('/favicon.svg');
      expect(existsSync(`public${resolved}`)).toBe(true);
    });

    it('the icon is small, plain shapes and has no external reference', () => {
      const bytes = readFileSync('public/favicon.svg');
      expect(bytes.length).toBeGreaterThan(0);
      expect(bytes.length).toBeLessThanOrEqual(MAX_ICON_BYTES);
      const text = bytes.toString('utf8');
      expect(text).toMatch(/^<svg\b/);
      expect(text).not.toMatch(/<(script|image|use|foreignObject|style)\b|href=|url\(|@import|https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
    });

    it('the icon is tracked or staged so that the link does not 404 on the site', () => {
      const listed = execFileSync('git', ['ls-files', '--cached', 'public/favicon.svg'], { encoding: 'utf8' });
      expect(listed.trim()).toBe('public/favicon.svg');
    });
  });

  describe('README (requirement 25.10)', () => {
    it('says in one sentence that the Content-Security-Policy blocks the MediaPipe logger', () => {
      const text = readFileSync('README.md', 'utf8');
      const sentences = text.split(/(?<=\.)\s+/);
      const matching = sentences.filter(
        (s) => /Content-Security-Policy/.test(s) && s.includes('odml.pa.googleapis.com') && /logger/i.test(s),
      );
      expect(matching.length).toBe(1);
      expect(matching[0]).toMatch(/blocked/i);
    });
  });

  describe('matchers', () => {
    const drive = 'C' + ':' + '\\';
    it('catches a real Windows user path', () => {
      expect(WINDOWS_USER_PATH.test(`${drive}Users\\someone\\Desktop`)).toBe(true);
      expect(WINDOWS_USER_PATH.test(`${drive}${drive.slice(2)}Users${drive.slice(2)}someone`)).toBe(true);
      expect(WINDOWS_USER_PATH.test(['d:', 'users', 'someone', 'x'].join('/'))).toBe(true);
    });

    it('does not match the rule text or a placeholder', () => {
      expect(WINDOWS_USER_PATH.test(`such as \`${drive}Users\\...\``)).toBe(false);
      expect(WINDOWS_USER_PATH.test(`${drive}Users\\<name>\\`)).toBe(false);
    });

    it('catches an email address and not a scoped package name', () => {
      expect(EMAIL.test(`someone${AT}example.com`)).toBe(true);
      expect(EMAIL.test(`${AT}mediapipe/tasks-vision`)).toBe(false);
    });

    it('catches a tracker link and not the bare word', () => {
      const host = ['example', 'atlas' + 'sian', 'net'].join('.');
      expect(TRACKER_LINK.test(`see https://${host}/browse/X-1`)).toBe(true);
      expect(TRACKER_LINK.test('no ' + 'Ji' + 'ra links allowed')).toBe(false);
    });
  });
});
