import type { GhostId, MoveRender, RenderState, StoryState } from '../session/renderState';

/** Builders for RenderStates in cue tests. Not imported by the app. */
const IDS: GhostId[] = ['yakshi', 'odiyan', 'chathan'];

export function ghosts(presence: [number, number, number] = [1, 1, 1]): StoryState['ghosts'] {
  return IDS.map((id, i) => ({ id, presence: presence[i] ?? 1 }));
}

export function moveRender(over: Partial<MoveRender> = {}): MoveRender {
  return {
    moveId: 'gaja-vadivu',
    displayName: 'Gaja vadivu (elephant squat)',
    position: { index: 0, of: 9 },
    subState: 'playing',
    side: undefined,
    progressFraction: 0,
    reps: { done: 0, target: 5 },
    hold: undefined,
    introCountdownS: undefined,
    getReadyCountdownS: undefined,
    movingOnCountdownS: undefined,
    showSupportToggle: false,
    ...over,
  } as MoveRender;
}

export function state(over: Partial<RenderState> = {}): RenderState {
  return {
    screen: 'move',
    mode: 'camera',
    story: { sunHeight: 0, ghosts: ghosts(), phase: 'kalari' },
    gentler: false,
    supportAid: false,
    move: moveRender(),
    hint: undefined,
    offerKeyboard: undefined,
    breath: undefined,
    streak: undefined,
    stopVisible: true,
    stoppedNotice: false,
    ...over,
  };
}
