/**
 * Dev-only console log of the Form_Meter (player-feedback Requirement 4.11, 4.12).
 *
 * Reached only through `loadFormMeterLog` in sessionController.ts, a dynamic import behind
 * `import.meta.env.DEV`, so a production build drops it (tests/build/no-dev-code.test.ts
 * looks for `formMeterLog` in the built JavaScript). Never imported from src/detector.
 *
 * Once per second it prints one line. For a lunge the line carries both knee angles, taken
 * with `measureFrame` from the same frame and calibrated config the meter used, so a capture
 * run can tell why a right-leg-forward lunge does not count.
 *
 * Line format (fields in this order, one space apart; `-` where a value does not apply):
 *   [formMeterLog] t=<s>s move=<id> side=<left|right|-> meter=<0..1 | in-position | adjust | none>
 *     enter=<deg|-> thr=<calibrated deg|-> rawThr=<default deg|-> kneeL=<deg|-> kneeR=<deg|->
 *     reason=<counted | not deep enough | other knee bent | jumping | no reading | -> (lunge only)
 */
import {
  applyCalibration,
  getConfigValue,
  getRepMove,
  isJumping,
  measureFrame,
  validateFrame,
} from '../detector';
import type {
  CalibrationProfile,
  MoveId,
  PoseFrame,
  RepMoveId,
  Side,
  ThresholdConfig,
} from '../detector';
import type { MsClock } from './clock';
import type { FormMeterView } from './formMeter';

/** What the controller hands over on each publish that has a meter. */
export interface FormMeterLogInput {
  readonly moveId: MoveId;
  readonly side: Side | undefined;
  readonly frame: PoseFrame;
  readonly thresholds: ThresholdConfig;
  readonly profile: CalibrationProfile | undefined;
  readonly view: FormMeterView;
}

export type FormMeterLogger = (input: FormMeterLogInput) => void;

export const FORM_METER_LOG_INTERVAL_MS = 1000;

const REP_MOVES: ReadonlySet<string> = new Set<RepMoveId>([
  'gaja-vadivu',
  'ashva-vadivu',
  'kalari-leg-swing',
  'side-dodge',
]);

function deg(v: number | undefined): string {
  return v === undefined || !Number.isFinite(v) ? '-' : v.toFixed(1);
}

/** Builds the log line for one frame. Exported for tests. */
export function formatFormMeterLine(input: FormMeterLogInput, nowMs: number): string {
  const { moveId, side, frame, thresholds, profile, view } = input;
  const head = `[formMeterLog] t=${(nowMs / 1000).toFixed(1)}s move=${moveId} side=${side ?? '-'}`;
  if (view.kind === 'none') return `${head} meter=none`;
  if (view.kind === 'hold') return `${head} meter=${view.inPosition ? 'in-position' : 'adjust'}`;

  let enter: number | undefined;
  let thr: number | undefined;
  let rawThr: number | undefined;
  let kneeL: number | undefined;
  let kneeR: number | undefined;
  let reason = '-';
  const checked = validateFrame(frame);
  const repDef = REP_MOVES.has(moveId) ? getRepMove(moveId as RepMoveId, 'standing') : undefined;
  if (checked.ok && repDef !== undefined) {
    const config = profile === undefined ? thresholds : applyCalibration(profile, thresholds);
    const m = measureFrame(checked.frame, config, profile);
    kneeL = m.kneeLeft;
    kneeR = m.kneeRight;
    const samples = repDef.sample(m, config);
    // The channel the meter read: the asked side, else the one furthest along.
    let index = side === undefined ? -1 : repDef.channels.findIndex((c) => c.side === side);
    if (index < 0 || samples[index] === undefined) {
      index = samples.findIndex((s) => s?.enterValue !== undefined);
    }
    const sample = index < 0 ? undefined : samples[index];
    const channel = index < 0 ? undefined : repDef.channels[index];
    if (sample !== undefined && channel !== undefined) {
      enter = sample.enterValue;
      thr = getConfigValue(config, channel.enter.threshold);
      rawThr = getConfigValue(thresholds, channel.enter.threshold);
      if (moveId === 'ashva-vadivu') {
        const own = sample.enterValue;
        const pastOwn = own !== undefined && own < (thr ?? 0);
        if (!pastOwn) reason = 'not deep enough';
        else if (sample.enterAllowed) reason = 'counted';
        else reason = isJumping(m, config) === true ? 'jumping' : 'other knee bent';
      }
    } else if (moveId === 'ashva-vadivu') {
      reason = 'no reading';
    }
  }
  return (
    `${head} meter=${view.value.toFixed(2)} enter=${deg(enter)} thr=${deg(thr)} rawThr=${deg(rawThr)}` +
    ` kneeL=${deg(kneeL)} kneeR=${deg(kneeR)} reason=${reason}`
  );
}

/**
 * A logger that prints at most one line per `FORM_METER_LOG_INTERVAL_MS` of the injected
 * clock. `sink` defaults to `console.log`.
 */
export function createFormMeterLog(
  clock: MsClock,
  sink: (line: string) => void = (line) => console.log(line),
): FormMeterLogger {
  let lastMs: number | undefined;
  return (input) => {
    const nowMs = clock.nowMs();
    if (lastMs !== undefined && nowMs - lastMs < FORM_METER_LOG_INTERVAL_MS) return;
    lastMs = nowMs;
    sink(formatFormMeterLine(input, nowMs));
  };
}
