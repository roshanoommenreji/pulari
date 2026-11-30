/** Hands-free timers and input timing. All values are milliseconds. */

/** Intro card auto-advance. */
export const INTRO_AUTO_MS = 8000;
/** Get-ready pause between intro and recalibration (camera mode). */
export const GET_READY_MS = 2500;
/** Delay before another initial-calibration attempt. */
export const CALIBRATION_RETRY_MS = 3000;
/** Time without progress before the offer is shown. */
export const NO_PROGRESS_MS = 45000;
/** Time the offer is shown before the move is skipped. */
export const AUTO_SKIP_MS = 10000;
/** Length of the Breath phase. */
export const BREATH_MS = 60000;
/** After a screen or Move change, guarded player inputs are ignored for this long. */
export const INPUT_GUARD_MS = 400;

/** Per-move recalibration attempts in total before the previous profile is used (O1). */
export const MAX_RECALIBRATION_ATTEMPTS = 3;

/** Guidance kinds that pause the game's own timers (D26). The other kinds leave every timer running. */
export const GATING_KINDS: ReadonlySet<string> = new Set(['body-not-in-view', 'too-close', 'low-visibility']);

/** Keyboard hold grace: same as the detector's `hold.graceMs`. */
export const KEYBOARD_HOLD_GRACE_MS = 800;
/** Keyboard hold grace with a chair or wall: same as `hold.supportedGraceMs`. */
export const KEYBOARD_SUPPORTED_GRACE_MS = 1500;
