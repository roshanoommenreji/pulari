/**
 * Asset manifest keyed by id. Today every entry is a placeholder shape. The
 * haunted-ui-and-audio spec replaces the renderer for an id without touching
 * the scene's logic. Ids only: no file paths, no network assets.
 */

export type AssetId = 'sun' | 'ghost-yakshi' | 'ghost-odiyan' | 'ghost-chathan' | 'lamp' | 'tharavad';

export type PlaceholderKind = 'disc' | 'ring' | 'wisp' | 'column' | 'flame' | 'house';

export interface AssetEntry {
  readonly id: AssetId;
  readonly placeholder: PlaceholderKind;
  /**
   * Short text label drawn next to the placeholder. The sun and the three
   * ghosts have none (D73); only the lamp and the tharavad keep one.
   */
  readonly label?: string;
}

export const ASSET_MANIFEST: Readonly<Record<AssetId, AssetEntry>> = Object.freeze({
  sun: { id: 'sun', placeholder: 'disc' },
  'ghost-yakshi': { id: 'ghost-yakshi', placeholder: 'wisp' },
  'ghost-odiyan': { id: 'ghost-odiyan', placeholder: 'ring' },
  'ghost-chathan': { id: 'ghost-chathan', placeholder: 'column' },
  lamp: { id: 'lamp', placeholder: 'flame', label: 'Lamp' },
  tharavad: { id: 'tharavad', placeholder: 'house', label: 'Tharavad' },
});

export const ASSET_IDS: ReadonlyArray<AssetId> = Object.freeze(Object.keys(ASSET_MANIFEST) as AssetId[]);

/**
 * The ten files of the Art_Set in `public/art/`, keyed by Phaser texture key.
 * Separate from ASSET_MANIFEST: every ASSET_MANIFEST id keeps its placeholder
 * drawer, which is the fallback when one of these files fails to load.
 */
export type ArtKey =
  | 'art-tharavad-night'
  | 'art-tharavad-predawn'
  | 'art-tharavad-sunrise'
  | 'art-tharavad-night-front'
  | 'art-tharavad-predawn-front'
  | 'art-tharavad-sunrise-front'
  | 'art-ghost-yakshi'
  | 'art-ghost-odiyan'
  | 'art-ghost-chathan'
  | 'art-lamp';

export interface ArtEntry {
  readonly key: ArtKey;
  /** File name inside `public/art/`; pass it to `artUrl`. */
  readonly file: string;
  /** The placeholder id drawn instead when this file fails to load. */
  readonly fallback: AssetId;
}

export const ART_ASSETS: ReadonlyArray<ArtEntry> = Object.freeze([
  { key: 'art-tharavad-night', file: 'tharavad-night.webp', fallback: 'tharavad' },
  { key: 'art-tharavad-predawn', file: 'tharavad-predawn.webp', fallback: 'tharavad' },
  { key: 'art-tharavad-sunrise', file: 'tharavad-sunrise.webp', fallback: 'tharavad' },
  { key: 'art-tharavad-night-front', file: 'tharavad-night-front.webp', fallback: 'tharavad' },
  { key: 'art-tharavad-predawn-front', file: 'tharavad-predawn-front.webp', fallback: 'tharavad' },
  { key: 'art-tharavad-sunrise-front', file: 'tharavad-sunrise-front.webp', fallback: 'tharavad' },
  { key: 'art-ghost-yakshi', file: 'ghost-yakshi.webp', fallback: 'ghost-yakshi' },
  { key: 'art-ghost-odiyan', file: 'ghost-odiyan.webp', fallback: 'ghost-odiyan' },
  { key: 'art-ghost-chathan', file: 'ghost-chathan.webp', fallback: 'ghost-chathan' },
  { key: 'art-lamp', file: 'lamp.webp', fallback: 'lamp' },
] as const satisfies ReadonlyArray<ArtEntry>);

/** The manifest id of each story ghost id. */
export const GHOST_ASSET_ID = Object.freeze({
  yakshi: 'ghost-yakshi',
  odiyan: 'ghost-odiyan',
  chathan: 'ghost-chathan',
} as const);
