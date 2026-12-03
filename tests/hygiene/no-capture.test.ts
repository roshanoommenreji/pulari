import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Privacy source scan (player-feedback R2.3, 2.11, 2.12): nothing in the shipped code may read pixels
 * back from the camera or record/capture the stream, and only the pose adapter may open the camera.
 *
 * Scope: every file under src/ plus index.html. Excluded: test files only (`*.test.ts` and the
 * `*.testSupport.ts` doubles), because they name these APIs to assert they are never called.
 * Production code is scanned in full. Comments are blanked before matching (line numbers kept),
 * since a comment saying "never calls getUserMedia" is documentation, not a call.
 */

const ROOT = resolve(__dirname, '..', '..');
const ADAPTER = 'src/pose/poseAdapter.ts';
const FORBIDDEN = ['getImageData', 'toDataURL', 'toBlob', 'captureStream', 'MediaRecorder'];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function rel(file: string): string {
  return relative(ROOT, file).replace(/\\/g, '/');
}

function isTestFile(path: string): boolean {
  return /\.test\.[cm]?[jt]sx?$/.test(path) || /\.testSupport\.[cm]?[jt]sx?$/.test(path);
}

/** Replace comments with spaces, keeping newlines, so line numbers stay correct. */
function blankComments(text: string, html: boolean): string {
  const blank = (s: string): string => s.replace(/[^\n]/g, ' ');
  if (html) return text.replace(/<!--[\s\S]*?-->/g, blank);
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (c === '/' && n === '/') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      out += blank(text.slice(i, stop));
      i = stop;
    } else if (c === '/' && n === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      out += blank(text.slice(i, stop));
      i = stop;
    } else if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) {
        if (text[j] === '\\') j++;
        else if (text[j] === '\n' && c !== '`') break;
        j++;
      }
      out += text.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

interface Source {
  path: string;
  code: string;
}

function productionSources(): Source[] {
  const files = walk(join(ROOT, 'src'))
    .map(rel)
    .filter((p) => /\.[cm]?[jt]sx?$|\.html$/.test(p) && !isTestFile(p));
  files.push('index.html');
  return files.map((path) => ({
    path,
    code: blankComments(readFileSync(join(ROOT, path), 'utf8'), path.endsWith('.html')),
  }));
}

function hits(sources: Source[], names: string[]): string[] {
  const found: string[] = [];
  for (const { path, code } of sources) {
    code.split('\n').forEach((line, idx) => {
      for (const name of names) {
        if (line.includes(name)) found.push(`${path}:${idx + 1} uses ${name}`);
      }
    });
  }
  return found;
}

describe('privacy source scan', () => {
  const sources = productionSources();

  it('scans production code (sanity)', () => {
    expect(sources.some((s) => s.path === ADAPTER)).toBe(true);
    expect(sources.some((s) => s.path === 'index.html')).toBe(true);
    expect(sources.some((s) => isTestFile(s.path))).toBe(false);
  });

  it('never reads pixels back or records the stream', () => {
    expect(hits(sources, FORBIDDEN)).toEqual([]);
  });

  it('opens the camera only in the pose adapter', () => {
    const outside = sources.filter((s) => s.path !== ADAPTER);
    expect(hits(outside, ['getUserMedia'])).toEqual([]);
  });

  it('calls getUserMedia exactly once in the pose adapter', () => {
    const adapter = sources.find((s) => s.path === ADAPTER);
    expect(adapter).toBeDefined();
    const count = (adapter?.code.match(/getUserMedia\s*\(/g) ?? []).length;
    expect(count).toBe(1);
  });

  it('keeps the Notice privacy sentence unchanged', () => {
    const texts = readFileSync(join(ROOT, 'src/session/texts.ts'), 'utf8');
    expect(texts).toContain('No video leaves your browser.');
  });
});
