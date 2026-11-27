/**
 * Classifies fixtures into the coverage categories of Requirement 22.5.
 * The `notes` keywords ("incomplete", "jitter", "knee") are the recording
 * convention. Structural signals back them up so a missing or misspelt note
 * does not hide a fixture.
 */
import type { Fixture } from '../../src/detector/fixture';

/** A rep fixture of an incomplete or jittery movement. */
export function isIncompleteOrJittery(fixture: Fixture): boolean {
  if (fixture.expected.kind !== 'reps') return false;
  // A rep fixture that expects no reps at all is an incomplete movement.
  if (fixture.expected.count === 0) return true;
  return /incomplete|jitter/i.test(fixture.notes ?? '');
}

/**
 * A hold fixture where no hold may start, for example crossed arms for
 * pranamasana. Convention: `completeCount` and `brokenCount` are both 0.
 * `expected.result` is required by the format but is ignored for these.
 */
export function isNoHold(fixture: Fixture): boolean {
  const e = fixture.expected;
  return e.kind === 'hold' && e.completeCount === 0 && e.brokenCount === 0;
}

/** A pranamasana no-hold fixture of crossed arms (notes mention "crossed"). */
export function isCrossedArms(fixture: Fixture): boolean {
  return fixture.moveId === 'pranamasana' && isNoHold(fixture) && /crossed/i.test(fixture.notes ?? '');
}

/** A vrikshasana fixture of the foot on the knee. */
export function isFootOnKnee(fixture: Fixture): boolean {
  if (fixture.moveId !== 'vrikshasana') return false;
  if (/knee/i.test(fixture.notes ?? '')) return true;
  return fixture.expected.kind === 'guidance' && fixture.expected.events.some((e) => e.kind === 'foot-near-knee');
}
