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
  /** Short text label drawn next to the placeholder. */
  readonly label: string;
}

export const ASSET_MANIFEST: Readonly<Record<AssetId, AssetEntry>> = Object.freeze({
  sun: { id: 'sun', placeholder: 'disc', label: 'Sun' },
  'ghost-yakshi': { id: 'ghost-yakshi', placeholder: 'wisp', label: 'Yakshi' },
  'ghost-odiyan': { id: 'ghost-odiyan', placeholder: 'ring', label: 'Odiyan' },
  'ghost-chathan': { id: 'ghost-chathan', placeholder: 'column', label: 'Chathan' },
  lamp: { id: 'lamp', placeholder: 'flame', label: 'Lamp' },
  tharavad: { id: 'tharavad', placeholder: 'house', label: 'Tharavad' },
});

export const ASSET_IDS: ReadonlyArray<AssetId> = Object.freeze(Object.keys(ASSET_MANIFEST) as AssetId[]);

/** The manifest id of each story ghost id. */
export const GHOST_ASSET_ID = Object.freeze({
  yakshi: 'ghost-yakshi',
  odiyan: 'ghost-odiyan',
  chathan: 'ghost-chathan',
} as const);
