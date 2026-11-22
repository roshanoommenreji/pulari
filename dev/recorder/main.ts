/**
 * Dev-only Fixture_Recorder page (Requirement 20). Wires the DOM to
 * RecorderState and the Pose_Adapter. Makes no network requests of its own.
 */
import { createPoseAdapter } from '../../src/pose/poseAdapter';
import type { MoveId, PlayMode } from '../../src/detector';
import { HOLD_MOVE_IDS, RecorderState } from './recorderState';
import type { RecorderLabels } from './recorderState';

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
const startBtn = el<HTMLButtonElement>('start');
const stopBtn = el<HTMLButtonElement>('stop');
const downloadBtn = el<HTMLButtonElement>('download');
const promptEl = el<HTMLElement>('prompt');
const errorEl = el<HTMLElement>('error');
const framesEl = el<HTMLElement>('frames');
const durationEl = el<HTMLElement>('duration');
const sizeEl = el<HTMLElement>('size');

const UI_TICK_MS = 100;
const MS_PER_SECOND = 1000;
const BYTES_PER_KB = 1024;

const state = new RecorderState();
const adapter = createPoseAdapter();

let startedAtMs = 0;
let saved: { text: string; filename: string } | undefined;
let timer: ReturnType<typeof setInterval> | undefined;

function showError(message: string): void {
  errorEl.textContent = message;
}

function formatSize(bytes: number): string {
  return `${bytes} bytes (${(bytes / BYTES_PER_KB).toFixed(1)} KB)`;
}

function formatSeconds(ms: number): string {
  return `${(ms / MS_PER_SECOND).toFixed(1)} s`;
}

function readLabels(): RecorderLabels {
  const moveId = moveIdSelect.value as MoveId | '';
  const playMode = playModeSelect.value as PlayMode;
  const labels: RecorderLabels = { moveId, playMode };
  if (moveId !== '' && HOLD_MOVE_IDS.includes(moveId)) {
    labels.expectedHoldResult = holdSelect.value === 'broken' ? 'broken' : 'complete';
  } else {
    labels.expectedReps = repsInput.value === '' ? undefined : Number(repsInput.value);
  }
  return labels;
}

function syncLabelRows(): void {
  const id = moveIdSelect.value as MoveId | '';
  const isHold = id !== '' && HOLD_MOVE_IDS.includes(id);
  repsRow.classList.toggle('hidden', isHold);
  holdRow.classList.toggle('hidden', !isHold);
}

function setRecordingUi(recording: boolean): void {
  startBtn.disabled = recording;
  stopBtn.disabled = !recording;
  moveIdSelect.disabled = recording;
  playModeSelect.disabled = recording;
  repsInput.disabled = recording;
  holdSelect.disabled = recording;
}

function refresh(): void {
  const now = performance.now();
  state.tick(now);
  promptEl.textContent = state.prompt ?? '';
  framesEl.textContent = String(state.frameCount);
  if (state.phase === 'neutral' || state.phase === 'move') {
    durationEl.textContent = formatSeconds(now - startedAtMs);
  }
}

function stopTimer(): void {
  if (timer !== undefined) clearInterval(timer);
  timer = undefined;
}

adapter.onFrame((frame) => {
  state.addFrame(frame);
});

adapter.onError((e) => {
  adapter.stop();
  stopTimer();
  state.reset();
  setRecordingUi(false);
  promptEl.textContent = '';
  if (e.kind === 'camera-denied') {
    showError('Camera permission denied. Allow camera access for this page and try again.');
  } else {
    showError(`The pose model failed to load. File: ${e.file}`);
  }
});

moveIdSelect.addEventListener('change', syncLabelRows);

startBtn.addEventListener('click', () => {
  showError('');
  saved = undefined;
  downloadBtn.disabled = true;
  sizeEl.textContent = '-';
  durationEl.textContent = '0.0 s';
  framesEl.textContent = '0';

  state.reset();
  startedAtMs = performance.now();
  const result = state.start(readLabels(), startedAtMs);
  if (!result.ok) {
    showError(result.error.message);
    return;
  }
  setRecordingUi(true);
  refresh();
  timer = setInterval(refresh, UI_TICK_MS);
  void adapter.start();
});

stopBtn.addEventListener('click', () => {
  const moveId = moveIdSelect.value;
  const playMode = playModeSelect.value;
  const now = performance.now();
  adapter.stop();
  stopTimer();
  const result = state.stop(now);
  setRecordingUi(false);
  promptEl.textContent = '';
  framesEl.textContent = String(state.frameCount);
  if (!result.ok) {
    showError(result.error.message);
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
  saved = { text: result.text, filename: `${moveId}-${playMode}-${outcome}.json` };
  downloadBtn.disabled = false;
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

syncLabelRows();
