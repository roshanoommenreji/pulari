// __PULARI_DEV_MARKER__
// Dev-only. Must never be statically imported from src/game or src/ui, and must not
// appear in the production build. Pure: no DOM, no network, no storage.
import { parseFixture } from '../detector';
import type { Fixture, MoveId, Side } from '../detector';

/** Speeds the dev replay offers. 2 means half the delay between frames (D44). */
export const REPLAY_SPEEDS: readonly number[] = [0.5, 1, 2, 4];
export const DEFAULT_REPLAY_SPEED = 1;

/** A fixture and the file name it came from. */
export interface NamedFixture {
  readonly name: string;
  readonly fixture: Fixture;
}

/** A fixture assigned to the Move named by its own `moveId`, and the side in its `replay.side` (D45). */
export interface FixtureAssignment {
  readonly name: string;
  readonly moveId: MoveId;
  readonly side: Side | undefined;
  readonly fixture: Fixture;
}

/**
 * Assigns each fixture to its own Move and side. Two fixtures for the same Move
 * and side: the later one replaces the earlier one.
 */
export function assignFixtures(fixtures: readonly NamedFixture[]): FixtureAssignment[] {
  const out: FixtureAssignment[] = [];
  for (const { name, fixture } of fixtures) {
    const entry: FixtureAssignment = {
      name,
      moveId: fixture.moveId,
      side: fixture.replay?.side,
      fixture,
    };
    const at = out.findIndex((a) => a.moveId === entry.moveId && a.side === entry.side);
    if (at >= 0) out[at] = entry;
    else out.push(entry);
  }
  return out;
}

/**
 * The fixture for a Move. With a side: that side's fixture, else a fixture with no side.
 * Without a side: a fixture with no side, else the first sided one. No match gives
 * undefined, never a fixture of another Move.
 */
export function selectFixture(
  assignments: readonly FixtureAssignment[],
  moveId: MoveId,
  side?: Side,
): FixtureAssignment | undefined {
  const forMove = assignments.filter((a) => a.moveId === moveId);
  if (side !== undefined) {
    return forMove.find((a) => a.side === side) ?? forMove.find((a) => a.side === undefined);
  }
  return forMove.find((a) => a.side === undefined) ?? forMove[0];
}

const FIXTURE_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/;

/** True for a plain file name in `fixtures/poses/`: no folders, no `..`. */
export function isFixtureFileName(name: string): boolean {
  return FIXTURE_FILE_NAME.test(name) && !name.includes('..');
}

/** File names from `fixture=a.json&fixture=b.json` or `fixture=a.json,b.json`. Invalid names are dropped. */
export function fixtureNamesFromQuery(search: string): string[] {
  const names: string[] = [];
  for (const value of new URLSearchParams(search).getAll('fixture')) {
    for (const part of value.split(',')) {
      const name = part.trim();
      if (isFixtureFileName(name) && !names.includes(name)) names.push(name);
    }
  }
  return names;
}

/** The `speed` query parameter if it is 0.5, 1, 2 or 4, else 1. */
export function speedFromQuery(search: string): number {
  const raw = new URLSearchParams(search).get('speed');
  if (raw === null) return DEFAULT_REPLAY_SPEED;
  const value = Number(raw);
  return REPLAY_SPEEDS.includes(value) ? value : DEFAULT_REPLAY_SPEED;
}

export interface LoadedFixtures {
  readonly assignments: FixtureAssignment[];
  /** One line per file that could not be read or parsed. */
  readonly problems: string[];
}

/**
 * Reads and parses each named file. A file that cannot be read or parsed is
 * reported in `problems` and skipped. Never throws.
 */
export async function loadFixtures(
  names: readonly string[],
  readText: (name: string) => Promise<string>,
): Promise<LoadedFixtures> {
  const loaded: NamedFixture[] = [];
  const problems: string[] = [];
  for (const name of names) {
    try {
      const result = parseFixture(await readText(name));
      if (result.ok) loaded.push({ name, fixture: result.fixture });
      else problems.push(`${name}: ${result.error.field}: ${result.error.message}`);
    } catch (e) {
      problems.push(`${name}: ${e instanceof Error ? e.message : 'could not be read'}`);
    }
  }
  return { assignments: assignFixtures(loaded), problems };
}
