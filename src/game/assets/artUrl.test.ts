import { afterEach, describe, expect, it, vi } from 'vitest';
import { artUrl } from './artUrl';
import { ART_ASSETS, ASSET_MANIFEST } from './manifest';

describe('artUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prefixes the file with BASE_URL and art/', () => {
    vi.stubEnv('BASE_URL', './');
    expect(artUrl('lamp.webp')).toBe('./art/lamp.webp');
    vi.stubEnv('BASE_URL', '/pulari/');
    expect(artUrl('lamp.webp')).toBe('/pulari/art/lamp.webp');
  });

  it('gives every art entry a relative url with no host', () => {
    vi.stubEnv('BASE_URL', './');
    for (const art of ART_ASSETS) expect(artUrl(art.file)).toMatch(/^\.\/art\/[a-z-]+\.webp$/);
  });
});

describe('ART_ASSETS', () => {
  it('lists the ten files with unique keys and files, each with a placeholder fallback', () => {
    expect(ART_ASSETS).toHaveLength(10);
    expect(new Set(ART_ASSETS.map((a) => a.key)).size).toBe(10);
    expect(new Set(ART_ASSETS.map((a) => a.file)).size).toBe(10);
    for (const art of ART_ASSETS) expect(ASSET_MANIFEST[art.fallback], art.key).toBeDefined();
  });
});
