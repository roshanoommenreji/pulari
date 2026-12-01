import { describe, expect, it } from 'vitest';
import { ASSET_IDS, ASSET_MANIFEST, GHOST_ASSET_ID } from './manifest';
import { PLACEHOLDER_DRAWERS } from './placeholders';
import type { ShapeSurface } from './placeholders';

function recordingSurface(): { surface: ShapeSurface; calls: string[] } {
  const calls: string[] = [];
  const rec = (name: string) => (): void => {
    calls.push(name);
  };
  const surface: ShapeSurface = {
    fillStyle: rec('fillStyle'),
    lineStyle: rec('lineStyle'),
    fillCircle: rec('fillCircle'),
    fillRect: rec('fillRect'),
    fillEllipse: rec('fillEllipse'),
    fillTriangle: rec('fillTriangle'),
    strokeCircle: rec('strokeCircle'),
  };
  return { surface, calls };
}

describe('asset manifest', () => {
  it('covers the sun, the three ghosts, the lamp and the tharavad', () => {
    expect([...ASSET_IDS].sort()).toEqual(
      ['ghost-chathan', 'ghost-odiyan', 'ghost-yakshi', 'lamp', 'sun', 'tharavad'].sort(),
    );
  });

  it('keys every entry by its own id', () => {
    for (const id of ASSET_IDS) expect(ASSET_MANIFEST[id].id).toBe(id);
  });

  it('has a placeholder drawer for every manifest id, and each draws something', () => {
    for (const id of ASSET_IDS) {
      const drawer = PLACEHOLDER_DRAWERS[ASSET_MANIFEST[id].placeholder];
      expect(drawer, id).toBeTypeOf('function');
      const { surface, calls } = recordingSurface();
      drawer(surface);
      expect(calls.length, id).toBeGreaterThan(0);
    }
  });

  it('maps each story ghost to a manifest id', () => {
    for (const ghost of ['yakshi', 'odiyan', 'chathan'] as const) {
      expect(ASSET_MANIFEST[GHOST_ASSET_ID[ghost]]).toBeDefined();
    }
  });

  it('gives the sun and the three ghosts no text label, and keeps Lamp and Tharavad (D73)', () => {
    for (const id of ['sun', 'ghost-yakshi', 'ghost-odiyan', 'ghost-chathan'] as const) {
      expect(ASSET_MANIFEST[id].label, id).toBeUndefined();
    }
    expect(ASSET_MANIFEST.lamp.label).toBe('Lamp');
    expect(ASSET_MANIFEST.tharavad.label).toBe('Tharavad');
  });

  it('gives the three ghosts three different abstract shapes', () => {
    const kinds = new Set(Object.values(GHOST_ASSET_ID).map((id) => ASSET_MANIFEST[id].placeholder));
    expect(kinds.size).toBe(3);
  });
});
