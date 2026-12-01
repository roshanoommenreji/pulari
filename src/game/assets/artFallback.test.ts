import { describe, expect, it } from 'vitest';
import { loadedArtKeys, placeholderIdsFor } from './artFallback';
import { ART_ASSETS, ASSET_MANIFEST } from './manifest';
import { PLACEHOLDER_DRAWERS } from './placeholders';

describe('art fallback (requirement 1.6)', () => {
  it('keeps every image and needs no placeholder when nothing failed', () => {
    expect(loadedArtKeys(new Set()).size).toBe(ART_ASSETS.length);
    expect(placeholderIdsFor(new Set()).size).toBe(0);
  });

  it('a failed ghost image drops that key and falls back to that ghost placeholder only', () => {
    const failed = new Set(['art-ghost-odiyan']);
    expect(loadedArtKeys(failed).has('art-ghost-odiyan')).toBe(false);
    expect(loadedArtKeys(failed).size).toBe(ART_ASSETS.length - 1);
    expect([...placeholderIdsFor(failed)]).toEqual(['ghost-odiyan']);
  });

  it('a failed house layer falls back to the tharavad placeholder', () => {
    expect([...placeholderIdsFor(new Set(['art-tharavad-sunrise-front']))]).toEqual(['tharavad']);
  });

  it('every file failing still leaves a drawable placeholder for each id', () => {
    const all = new Set(ART_ASSETS.map((a) => a.key));
    expect(loadedArtKeys(all).size).toBe(0);
    for (const id of placeholderIdsFor(all)) {
      expect(PLACEHOLDER_DRAWERS[ASSET_MANIFEST[id].placeholder]).toBeTypeOf('function');
    }
  });

  it('ignores keys that are not art keys', () => {
    expect(placeholderIdsFor(new Set(['unrelated'])).size).toBe(0);
  });
});
