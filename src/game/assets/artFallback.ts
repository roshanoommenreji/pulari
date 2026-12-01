import { ART_ASSETS } from './manifest';
import type { ArtKey, AssetId } from './manifest';

/**
 * Pure part of the art fallback (requirement 1.6). Given the texture keys whose
 * load failed, say which art keys are usable and which placeholder ids must be
 * drawn instead. The Phaser scene only collects the failed keys.
 */
export function loadedArtKeys(failed: ReadonlySet<string>): ReadonlySet<ArtKey> {
  return new Set(ART_ASSETS.filter((a) => !failed.has(a.key)).map((a) => a.key));
}

/** Placeholder ids to draw: the fallback of every art entry that failed to load. */
export function placeholderIdsFor(failed: ReadonlySet<string>): ReadonlySet<AssetId> {
  return new Set(ART_ASSETS.filter((a) => failed.has(a.key)).map((a) => a.fallback));
}
