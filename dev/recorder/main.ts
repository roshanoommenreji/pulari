/**
 * Dev-only Fixture_Recorder page (Requirement 20). Wires the DOM to
 * RecorderState, the audio cues, the preview and the Pose_Adapter. The camera
 * and the model keep running between recordings. Makes no network requests of
 * its own.
 */
import { createPoseAdapter } from '../../src/pose/poseAdapter';
import type { GuidanceKind, MoveId, Side } from '../../src/detector';
import { countdownBeepSeconds, createCues } from './cues';
import type { AudioContextLike, Cues } from './cues';
import { createPreview } from './preview';
import {
  DEFAULT_COUNTDOWN_SECONDS,
  HOLD_MOVE_IDS,
  PER_SIDE_MOVE_IDS,
  RecorderState,
  SIDED_HOLD_MOVE_IDS,
} from './recorderState';
import type { RecorderError, RecorderLabels, RecordingLabelsSnapshot } from './recorderState';

/** Plain-words text for each validation error code. */
const ERROR_TEXT: Record<RecorderError['kind'], string> = {
  'missing-move-id': 'Pick a move first.',
  'invalid-move-id': 'That move is not one the recorder knows.',
  'invalid-play-mode': 'Play mode must be standing.',
  'invalid-expected': 'The expected result is missing or not a whole number.',
  'missing-side': 'Pick a side (left or right) for this pose.',
  'invalid-target-ms': 'Hold target must be a whole number of at least 1000 ms, or empty.',
  'invalid-hold-counts': 'Hold counts must be whole numbers of 0 or more, or empty.',
  'invalid-per-side': 'Fill in both the left and the right rep count, or leave both empty.',
  'per-side-mismatch': 'Left plus right reps must equal the expected rep count.',
  'missing-guidance': 'Tick at least one guidance kind.',
  'notes-too-long': 'Notes are too long (500 characters at most).',
  'invalid-state': 'A recording is already running, or none is available.',
  'stopped-early': 'Stopped before the move period had any frames. Nothing was saved.',
  'calibration-failed': 'Stand still with your whole body in view, then try again.',
  'no-frames': 'No frames were recorded.',
};

function errorText(error: RecorderError): string {
  return `${ERROR_TEXT[error.kind]} (${error.kind})`;
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const moveIdSelect = el<HTMLSelectElement>('moveId');
const playModeSelect = el<HTMLSelectElement>('playMode');
const repsRow = el<HTMLElement>('repsRow');
const holdRow = el<HTMLElement>('holdRow');
const repsInput = el<HTMLInputElement>('expectedReps');
const holdSelect = el<HTMLSelectElement>('expectedHold');
const guidanceModeInput = el<HTMLInputElement>('guidanceMode');
const perSideRow = el<HTMLElement>('perSideRow');
const perSideLeft = el<HTMLInputElement>('perSideLeft');
const perSideRight = el<HTMLInputElement>('perSideRight');
const holdCountsRow = el<HTMLElement>('holdCountsRow');
const completeCountInput = el<HTMLInputElement>('completeCount');
const brokenCountInput = el<HTMLInputElement>('brokenCount');
const targetRow = el<HTMLElement>('targetRow');
const targetInput = el<HTMLInputElement>('targetMs');
const sideRow = el<HTMLElement>('sideRow');
const sideSelect = el<HTMLSelectElement>('side');
const supportAidRow = el<HTMLElement>('supportAidRow');
const supportAidInput = el<HTMLInputElement>('supportAid');
const guidanceRow = el<HTMLElement>('guidanceRow');
const guidanceBoxes = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="guidanceKind"]'),
);
const notesInput = el<HTMLTextAreaElement>('notes');
const labelPanel = el<HTMLElement>('labelPanel');
const labelMove = el<HTMLElement>('labelMove');
const labelMode = el<HTMLElement>('labelMode');
const labelExpected = el<HTMLElement>('labelExpected');
const savedPanel = el<HTMLElement>('savedPanel');
const savedMove = el<HTMLElement>('savedMove');
const savedMode = el<HTMLElement>('savedMode');
const savedExpected = el<HTMLElement>('savedExpected');
const savedReplay = el<HTMLElement>('savedReplay');
const savedNotes = el<HTMLElement>('savedNotes');
const countdownInput = el<HTMLInputElement>('countdownSeconds');
const recordInput = el<HTMLInputElement>('recordSeconds');
const cameraStartBtn = el<HTMLButtonElement>('cameraStart');
const cameraStopBtn = el<HTMLButtonElement>('cameraStop');
const startBtn = el<HTMLButtonElement>('start');
const stopBtn = el<HTMLButtonElement>('stop');
const downloadBtn = el<HTMLButtonElement>('download');
const stage = el<HTMLElement>('stage');
const overlay = el<HTMLCanvasElement>('overlay');
const countdownEl = el<HTMLElement>('countdown');
const promptEl = el<HTMLElement>('prompt');
const errorEl = el<HTMLElement>('error');
const framesEl = el<HTMLElement>('frames');
const durationEl = el<HTMLElement>('duration');
const sizeEl = el<HTMLElement>('size');

const UI_TICK_MS = 100;
const MS_PER_SECOND = 1000;
const BYTES_PER_KB = 1024;
const DEFAULT_RECORD_SECONDS = 30;

const state = new RecorderState();
const adapter = createPoseAdapter();
// The adapter's own video element is the only camera view. No second stream.
stage.insertBefore(adapter.video, overlay);
const preview = createPreview(adapter.video, overlay);

let cameraOn = false;
let startedAtMs = 0;
let saved: { text: string; filename: string } | undefined;
let audio: AudioContext | undefined;
let cues: Cues | undefined;
let beepMarks: number[] = [];
let lastBeeped: number | undefined;

function showError(message: string): void {
  errorEl.textContent = message;
}

function formatSize(bytes: number): string {
  return `${bytes} bytes (${(bytes / BYTES_PER_KB).toFixed(1)} KB)`;
}

function formatSeconds(ms: number): string {
  return `${(ms / MS_PER_SECOND).toFixed(1)} s`;
}

/** Creates the AudioContext on first use and resumes it. Called from a click. */
function ensureAudio(): void {
  try {
    audio ??= new AudioContext();
    cues ??= createCues(audio as unknown as AudioContextLike);
    void audio.resume();
  } catch {
    // No audio available: the recorder still works without cues.
  }
}

function readNumber(input: HTMLInputElement, fallback: number, min: number): number {
  const n = Number(input.value);
  return input.value !== '' && Number.isFinite(n) && n >= min ? n : fallback;
}

/** Empty field gives undefined. Anything else gives a number (NaN is rejected by validation). */
function optionalNumber(input: HTMLInputElement): number | undefined {
  return input.value.trim() === '' ? undefined : Number(input.value);
}

/** Reads the label form. Called once, when Start recording is pressed (20.26). */
function readLabels(): RecorderLabels {
  const moveId = moveIdSelect.value as MoveId | '';
  const labels: RecorderLabels = { moveId, playMode: 'standing' };
  const notes = notesInput.value;
  if (notes !== '') labels.notes = notes;
  if (guidanceModeInput.checked) {
    labels.expectedGuidance = guidanceBoxes
      .filter((box) => box.checked)
      .map((box) => box.value as GuidanceKind);
    return labels;
  }
  if (moveId !== '' && HOLD_MOVE_IDS.includes(moveId)) {
    labels.expectedHoldResult = holdSelect.value === 'broken' ? 'broken' : 'complete';
    const completeCount = optionalNumber(completeCountInput);
    const brokenCount = optionalNumber(brokenCountInput);
    if (completeCount !== undefined) labels.completeCount = completeCount;
    if (brokenCount !== undefined) labels.brokenCount = brokenCount;
    const targetMs = optionalNumber(targetInput);
    if (targetMs !== undefined) labels.targetMs = targetMs;
    if (SIDED_HOLD_MOVE_IDS.includes(moveId)) {
      labels.side = sideSelect.value as Side | '';
      labels.supportAid = supportAidInput.checked;
    }
  } else {
    labels.expectedReps = optionalNumber(repsInput);
    if (moveId !== '' && PER_SIDE_MOVE_IDS.includes(moveId)) {
      const left = optionalNumber(perSideLeft);
      const right = optionalNumber(perSideRight);
      if (left !== undefined || right !== undefined) labels.perSide = { left, right };
    }
  }
  return labels;
}

/** Puts labels into the form. Used for the reset after a save (20.28). */
function applyLabels(labels: RecorderLabels): void {
  moveIdSelect.value = labels.moveId ?? '';
  playModeSelect.value = labels.playMode;
  guidanceModeInput.checked = labels.expectedGuidance !== undefined;
  repsInput.value = '0';
  holdSelect.value = 'complete';
  for (const input of [
    perSideLeft,
    perSideRight,
    completeCountInput,
    brokenCountInput,
    targetInput,
  ]) {
    input.value = '';
  }
  sideSelect.value = labels.side ?? '';
  supportAidInput.checked = labels.supportAid ?? false;
  for (const box of guidanceBoxes) box.checked = false;
  notesInput.value = labels.notes ?? '';
  syncLabelRows();
}

function syncLabelRows(): void {
  const id = moveIdSelect.value as MoveId | '';
  const guidance = guidanceModeInput.checked;
  const isHold = id !== '' && HOLD_MOVE_IDS.includes(id);
  repsRow.classList.toggle('hidden', guidance || isHold);
  perSideRow.classList.toggle(
    'hidden',
    guidance || id === '' || !PER_SIDE_MOVE_IDS.includes(id),
  );
  holdRow.classList.toggle('hidden', guidance || !isHold);
  holdCountsRow.classList.toggle('hidden', guidance || !isHold);
  targetRow.classList.toggle('hidden', guidance || !isHold);
  const sided = !guidance && id !== '' && SIDED_HOLD_MOVE_IDS.includes(id);
  sideRow.classList.toggle('hidden', !sided);
  supportAidRow.classList.toggle('hidden', !sided);
  guidanceRow.classList.toggle('hidden', !guidance);
}

function describeReplay(snapshot: RecordingLabelsSnapshot): string {
  const r = snapshot.replay;
  if (r === undefined) return '-';
  const parts: string[] = [];
  if (r.side !== undefined) parts.push(`side ${r.side}`);
  if (r.supportAid !== undefined) parts.push(r.supportAid ? 'support aid' : 'no support aid');
  if (r.targetMs !== undefined) parts.push(`target ${r.targetMs} ms`);
  return parts.length === 0 ? '-' : parts.join(', ');
}

/** Shows the snapshot taken at Start in the large panel, during the recording. */
function syncLabelPanel(): void {
  const snapshot = isRecording() ? state.savedLabels : undefined;
  labelPanel.classList.toggle('hidden', snapshot === undefined);
  if (snapshot === undefined) return;
  labelMove.textContent = snapshot.moveId;
  labelMode.textContent = snapshot.playMode;
  labelExpected.textContent = snapshot.expectedText;
}

/** Shows the snapshot next to the download. It stays until the next start. */
function showSavedLabels(snapshot: RecordingLabelsSnapshot | undefined): void {
  savedPanel.classList.toggle('hidden', snapshot === undefined);
  if (snapshot === undefined) return;
  savedMove.textContent = snapshot.moveId;
  savedMode.textContent = snapshot.playMode;
  savedExpected.textContent = snapshot.expectedText;
  savedReplay.textContent = describeReplay(snapshot);
  savedNotes.textContent = snapshot.notes ?? '-';
}

function isRecording(): boolean {
  return state.phase === 'countdown' || state.phase === 'neutral' || state.phase === 'move';
}

function syncControls(): void {
  const recording = isRecording();
  cameraStartBtn.disabled = cameraOn;
  cameraStopBtn.disabled = !cameraOn;
  startBtn.disabled = !cameraOn || recording;
  stopBtn.disabled = !recording;
  for (const input of [
    moveIdSelect,
    playModeSelect,
    repsInput,
    holdSelect,
    guidanceModeInput,
    perSideLeft,
    perSideRight,
    completeCountInput,
    brokenCountInput,
    targetInput,
    sideSelect,
    supportAidInput,
    notesInput,
    ...guidanceBoxes,
    countdownInput,
    recordInput,
  ]) {
    input.disabled = recording;
  }
}

function refresh(): void {
  const now = performance.now();
  state.tick(now);
  const remaining = state.countdownRemainingSeconds;
  countdownEl.textContent = state.phase === 'countdown' ? String(remaining) : '';
  promptEl.textContent = state.prompt ?? '';
  syncLabelPanel();
  if (
    state.phase === 'countdown' &&
    cues !== undefined &&
    beepMarks.includes(remaining) &&
    remaining !== lastBeeped
  ) {
    lastBeeped = remaining;
    cues.countdownTick();
  }
  if (isRecording()) {
    framesEl.textContent = String(state.frameCount);
    if (state.phase !== 'countdown') durationEl.textContent = formatSeconds(now - startedAtMs);
  }
  syncControls();
}

function showSaved(): void {
  const now = performance.now();
  const result = state.stop(now);
  countdownEl.textContent = '';
  promptEl.textContent = '';
  if (!result.ok) {
    showError(errorText(result.error));
    return;
  }
  framesEl.textContent = String(result.frameCount);
  durationEl.textContent = formatSeconds(result.durationMs);
  sizeEl.textContent = formatSize(result.byteSize);
  const expected = result.fixture.expected;
  const outcome =
    expected.kind === 'hold'
      ? expected.result
      : expected.kind === 'reps'
        ? `${expected.count}reps`
        : 'guidance';
  saved = {
    text: result.text,
    filename: `${result.fixture.moveId}-${result.fixture.playMode}-${outcome}.json`,
  };
  downloadBtn.disabled = false;
  // Show what was saved, then clear the form so old labels cannot carry over.
  labelPanel.classList.add('hidden');
  showSavedLabels(state.savedLabels);
  applyLabels(state.resetLabels());
}

state.onEvent((event) => {
  switch (event.type) {
    case 'move-started':
      cues?.moveStart();
      break;
    case 'stopped':
      // Manual Stop and auto-stop both land here.
      cues?.stopped();
      showSaved();
      syncControls();
      break;
    case 'failed':
    case 'stopped-early':
      countdownEl.textContent = '';
      promptEl.textContent = '';
      framesEl.textContent = '0';
      showError(event.message);
      syncControls();
      break;
    default:
      break;
  }
});

adapter.onFrame((frame) => {
  preview.drawLandmarks(frame);
  state.onFrame(frame);
});

adapter.onError((e) => {
  cameraOn = false;
  adapter.stop();
  preview.clear();
  state.reset();
  countdownEl.textContent = '';
  promptEl.textContent = '';
  if (e.kind === 'camera-denied') {
    showError('Camera permission denied. Allow camera access for this page and try again.');
  } else {
    showError(`The pose model failed to load. File: ${e.file}`);
  }
  syncControls();
});

moveIdSelect.addEventListener('change', syncLabelRows);
guidanceModeInput.addEventListener('change', syncLabelRows);

cameraStartBtn.addEventListener('click', () => {
  ensureAudio();
  showError('');
  cameraOn = true;
  syncControls();
  void adapter.start();
});

cameraStopBtn.addEventListener('click', () => {
  if (isRecording()) state.stop(performance.now());
  cameraOn = false;
  adapter.stop();
  preview.clear();
  syncControls();
});

startBtn.addEventListener('click', () => {
  ensureAudio();
  showError('');
  saved = undefined;
  showSavedLabels(undefined);
  downloadBtn.disabled = true;
  sizeEl.textContent = '-';
  durationEl.textContent = '0.0 s';
  framesEl.textContent = '0';

  const countdown = readNumber(countdownInput, DEFAULT_COUNTDOWN_SECONDS, 0);
  const recordSeconds = readNumber(recordInput, DEFAULT_RECORD_SECONDS, 1);
  state.reset();
  state.setCountdownSeconds(countdown);
  state.setMoveDurationMs(recordSeconds * MS_PER_SECOND);
  beepMarks = countdownBeepSeconds(countdown);
  lastBeeped = undefined;
  startedAtMs = performance.now();
  const result = state.start(readLabels(), startedAtMs);
  if (!result.ok) {
    showError(errorText(result.error));
    return;
  }
  refresh();
});

stopBtn.addEventListener('click', () => {
  // The 'stopped' and 'stopped-early' events update the page.
  state.stop(performance.now());
  syncControls();
});

downloadBtn.addEventListener('click', () => {
  if (!saved) return;
  const blob = new Blob([saved.text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = saved.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

// The tick runs without frames, so the countdown and the timeouts advance on their own.
setInterval(refresh, UI_TICK_MS);
syncLabelRows();
syncControls();
