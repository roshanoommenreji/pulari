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

  it('has no byte order mark in any tracked text file', () => {
    const withBom = files
      .filter(({ bytes }) => bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
      .map((f) => f.path);
    expect(withBom).toEqual([]);
  });

  it('has no personal email, Windows user path, issue-tracker link or account identifier', () => {
    expect(scan()).toEqual([]);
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
