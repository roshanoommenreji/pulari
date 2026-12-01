// Requirement 1.1: public/art holds exactly the ten Art_Set files, at the stated image
// sizes, totalling at most 3,000,000 bytes.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ART_ASSETS } from '../../src/game/assets/manifest';

const ART_DIR = 'public/art';

const EXPECTED_SIZES: Readonly<Record<string, readonly [number, number]>> = {
  'tharavad-night.webp': [1920, 1080],
  'tharavad-predawn.webp': [1920, 1080],
  'tharavad-sunrise.webp': [1920, 1080],
  'tharavad-night-front.webp': [1920, 1080],
  'tharavad-predawn-front.webp': [1920, 1080],
  'tharavad-sunrise-front.webp': [1920, 1080],
  'ghost-yakshi.webp': [472, 971],
  'ghost-odiyan.webp': [573, 957],
  'ghost-chathan.webp': [672, 902],
  'lamp.webp': [359, 935],
};

/** Width and height from a WebP header (lossy VP8, lossless VP8L or extended VP8X). */
function webpSize(bytes: Buffer): [number, number] {
  expect(bytes.toString('latin1', 0, 4)).toBe('RIFF');
  expect(bytes.toString('latin1', 8, 12)).toBe('WEBP');
  const kind = bytes.toString('latin1', 12, 16);
  if (kind === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') {
    const bits = bytes.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (kind === 'VP8X') return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
  throw new Error(`unknown WebP chunk ${kind}`);
}

describe('public/art (requirement 1.1)', () => {
  const names = readdirSync(ART_DIR).sort();

  it('has exactly the ten named files, the ones ART_ASSETS lists', () => {
    expect(names).toEqual(Object.keys(EXPECTED_SIZES).sort());
    expect(names).toEqual(ART_ASSETS.map((a) => a.file).sort());
  });

  it('has the stated pixel size for every file', () => {
    for (const name of names) {
      expect(webpSize(readFileSync(join(ART_DIR, name))), name).toEqual(EXPECTED_SIZES[name]);
    }
  });

  it('totals under 3,000,000 bytes', () => {
    const total = names.reduce((sum, name) => sum + statSync(join(ART_DIR, name)).size, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(3_000_000);
  });
});
