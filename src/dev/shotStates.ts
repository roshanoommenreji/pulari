// Dev only. Hand-built RenderStates for the readability pass (haunted-ui-and-audio,
// task 6.7, Requirement 20). Pure data: no DOM, no Phaser. It reuses the real hint
// texts and the real move names; it changes nothing in src/session or src/detector.
import type { GhostState, MoveRender, RenderState } from '../session/renderState';
import { HINT_TEXTS, INTRO_TEXTS } from '../session/texts';

export const SHOT_STATES = ['title', 'intro', 'playing', 'hinted', 'offer', 'breath', 'dawn'] as const;
export type ShotState = (typeof SHOT_STATES)[number];

export function isShotState(value: string | null): value is ShotState {
  return value !== null && (SHOT_STATES as readonly string[]).includes(value);
}

const ghosts = (yakshi: number, odiyan: number, chathan: number): ReadonlyArray<GhostState> => [
  { id: 'yakshi', presence: yakshi },
  { id: 'odiyan', presence: odiyan },
  { id: 'chathan', presence: chathan },
];

const base: RenderState = {
  screen: 'title',
  mode: 'keyboard',
  story: { sunHeight: 0, ghosts: ghosts(1, 1, 1), phase: 'kalari' },
  gentler: false,
  supportAid: false,
  move: undefined,
  hint: undefined,
  offerKeyboard: undefined,
  breath: undefined,
  streak: undefined,
  stopVisible: false,
  stoppedNotice: false,
};

function gaja(subState: MoveRender['subState'], reps: number): MoveRender {
  return {
    moveId: 'gaja-vadivu',
    displayName: INTRO_TEXTS['gaja-vadivu'].displayName,
    position: { index: 0, of: 9 },
    subState,
    side: undefined,
    progressFraction: reps / 5,
    reps: { done: reps, target: 5 },
    hold: undefined,
    introCountdownS: subState === 'intro' ? 8 : undefined,
    getReadyCountdownS: undefined,
    movingOnCountdownS: subState === 'offer' ? 4 : undefined,
    showSupportToggle: false,
  };
}

const playing: RenderState = {
  ...base,
  screen: 'move',
  story: { sunHeight: 0.1, ghosts: ghosts(0.7, 1, 1), phase: 'kalari' },
  move: gaja('playing', 2),
  stopVisible: true,
};

/** The states, in the order the page applies them. A dawn is preceded by a routine state so its Captions queue. */
export function shotSequence(state: ShotState): ReadonlyArray<RenderState> {
  switch (state) {
    case 'title':
      return [base];
    case 'intro':
      return [{ ...playing, story: { ...playing.story, sunHeight: 0 }, move: gaja('intro', 0) }];
    case 'playing':
      return [playing];
    case 'hinted':
      return [
        {
          ...playing,
          move: gaja('hinted', 2),
          hint: { kind: 'keep-feet-grounded', text: HINT_TEXTS['keep-feet-grounded'] },
        },
      ];
    case 'offer':
      return [
        {
          ...playing,
          move: gaja('offer', 2),
          hint: { kind: 'keep-feet-grounded', text: HINT_TEXTS['keep-feet-grounded'] },
        },
      ];
    case 'breath':
      return [
        {
          ...base,
          screen: 'breath',
          story: { sunHeight: 0.84, ghosts: ghosts(0, 0, 0), phase: 'breath' },
          breath: { remainingS: 40, progressFraction: 0.3 },
          stopVisible: true,
        },
      ];
    case 'dawn':
      return [
        {
          ...base,
          screen: 'breath',
          story: { sunHeight: 0.95, ghosts: ghosts(0.4, 0.4, 0.4), phase: 'breath' },
          breath: { remainingS: 1, progressFraction: 0.98 },
          stopVisible: true,
        },
        {
          ...base,
          screen: 'dawn',
          story: { sunHeight: 1, ghosts: ghosts(0, 0, 0), phase: 'dawn' },
          streak: { days: 3 },
        },
      ];
  }
}
