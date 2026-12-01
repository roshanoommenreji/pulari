// Requirement 25.8: the pages carry a Content-Security-Policy with connect-src 'self',
// which blocks the usage logger inside @mediapipe/tasks-vision.
// The built page is checked in tests/build/no-dev-code.test.ts, which builds into a
// temporary folder, so the check does not depend on dist/.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function cspOf(html: string): string | undefined {
  const tag = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/i.exec(html);
  return tag?.[1];
}

function connectSrc(policy: string): string | undefined {
  const directive = policy
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('connect-src'));
  return directive?.slice('connect-src'.length).trim();
}

function expectStrictPolicy(html: string): void {
  const policy = cspOf(html);
  expect(policy).toBeDefined();
  expect(connectSrc(policy ?? '')).toBe("'self'");
  expect(policy).not.toMatch(/https?:|\*/);
}

describe('Content-Security-Policy (requirement 25.8)', () => {
  it('index.html carries connect-src limited to self', () => {
    expectStrictPolicy(readFileSync('index.html', 'utf8'));
  });

  it("index.html policy is exactly \"connect-src 'self'\", with no other directive (haunted-ui 1.4)", () => {
    // Phaser 3.90 loads images by XHR, which connect-src 'self' covers for same-origin art.
    expect(cspOf(readFileSync('index.html', 'utf8'))).toBe("connect-src 'self'");
  });

  it('dev/recorder.html carries connect-src limited to self', () => {
    expectStrictPolicy(readFileSync('dev/recorder.html', 'utf8'));
  });
});

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (path.endsWith('.ts') && !path.endsWith('.test.ts')) out.push(path);
  }
  return out;
}

describe('no external URL in src (requirement 25.5)', () => {
  it('has no http(s) URL outside comments, except the w3.org namespace strings', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles('src')) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, index) => {
        const code = line.trim();
        if (code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')) return;
        const urls = code.match(/https?:\/\/[^\s'"`)]+/g) ?? [];
        for (const url of urls) {
          if (url.startsWith('http://www.w3.org/')) continue;
          offenders.push(`${file}:${index + 1} ${url}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
