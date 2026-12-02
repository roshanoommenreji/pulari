// pages-deploy requirement 5.1: the README opens with a Play link to the live site.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const LIVE_URL = 'https://roshanoommenreji.github.io/pulari/';

/** The first heading and every line before the second heading. */
function topOfReadme(): string {
  const lines = readFileSync('README.md', 'utf8').split(/\r?\n/);
  const headings = lines.map((l, i) => (/^#{1,6}\s/.test(l) ? i : -1)).filter((i) => i >= 0);
  expect(headings[0]).toBe(0);
  const end = headings.length > 1 ? headings[1] : lines.length;
  return lines.slice(0, end).join('\n');
}

/** Markdown inline links as [text, target] pairs. */
function links(text: string): Array<[string, string]> {
  return [...text.matchAll(/\[([^\]]*)\]\(([^)\s]*)\)/g)].map((m): [string, string] => [m[1] ?? '', m[2] ?? '']);
}

describe('README Play link (requirement 5.1)', () => {
  it('has a link with text Play to the live URL before the second heading', () => {
    expect(links(topOfReadme())).toContainEqual(['Play', LIVE_URL]);
  });

  it('finds no Play link when the target differs', () => {
    expect(links('# T\n\n[Play](https://example.invalid/)')).not.toContainEqual(['Play', LIVE_URL]);
  });
});
