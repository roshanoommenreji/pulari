/**
 * Dev-only Fixture_Recorder page (Requirement 20). Wires the DOM to
 * RecorderState, the audio cues, the preview and the Pose_Adapter. The camera
 * and the model keep running between recordings. Makes no network requests of
 * its own.
 */
import { createPoseAdapter, createVideoPoseSource } from '../../src/pose/poseAdapter';
import { DEFAULT_THRESHOLDS } from '../../src/detector';
import type { GuidanceKind, MoveId, PoseFrame, Side } from '../../src/detector';
import { countdownBeepSeconds, createCues } from './cues';
import type { AudioContextLike, Cues } from './cues';
import { createPreview } from './preview';
import {
  DEFAULT_COUNTDOWN_SECONDS,
  HOLD_MOVE_IDS,
  PER_SIDE_MOVE_IDS,
  RecorderState,
  SIDED_HOLD_MOVE_IDS,
  validateLabels,
} from './recorderState';
import { browserEnv, runVideoFile } from './videoRunner';
import type { VideoRunResult } from './videoRunner';
import { END_CLAMPED_NOTE, neutralMinHoldFrames } from './videoSource';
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
const videoFileInput = el<HTMLInputElement>('videoFile');
const fileStartInput = el<HTMLInputElement>('fileStartS');
const fileEndInput = el<HTMLInputElement>('fileEndS');
const fileHoldInput = el<HTMLInputElement>('fileHoldS');
const fileProgressEl = el<HTMLElement>('fileProgress');
const fileNoteEl = el<HTMLElement>('fileNote');

const UI_TICK_MS = 100;
const MS_PER_SECOND = 1000;
const BYTES_PER_KB = 1024;
const DEFAULT_RECORD_SECONDS = 30;

const state = new RecorderState();
const adapter = createPoseAdapter();
// The adapter's own video element is the only camera view. No second stream.
stage.insertBefore(adapter.video, overlay);
const preview = createPreview(adapter.video, overlay);
// A separate, unmirrored video element shows the file. The runner seeks it and never plays it.
const fileVideo = document.createElement('video');
fileVideo.muted = true;
fileVideo.classList.add('hidden');
stage.insertBefore(fileVideo, overlay);
const filePreview = createPreview(fileVideo, overlay, false);
const FILE_FPS = 30;
const DEFAULT_HOLD_SECONDS = 3;
const FILE_FAILED_HINT = ' In file mode the first frame must show the person.';

let fileRun: AbortController | undefined;
let fileMode = false;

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

function hasFile(): boolean {
  return (videoFileInput.files?.length ?? 0) > 0;
}

/** True while a recording runs or a file run is loading. */
function isBusy(): boolean {
  return isRecording() || fileRun !== undefined;
}

function syncControls(): void {
  const recording = isBusy();
  const fileSelected = hasFile();
  cameraStartBtn.disabled = cameraOn || recording;
  cameraStopBtn.disabled = !cameraOn;
  startBtn.disabled = !(cameraOn || fileSelected) || recording;
  stopBtn.disabled = !recording;
  videoFileInput.disabled = recording;
  for (const input of [fileStartInput, fileEndInput, fileHoldInput]) input.disabled = recording;
  adapter.video.classList.toggle('hidden', fileSelected);
  fileVideo.classList.toggle('hidden', !fileSelected);
  startBtn.textContent = fileSelected ? 'Start recording from file' : 'Start recording';
  // The countdown and the record length belong to the camera source only.
  countdownInput.disabled = recording || fileSelected;
  recordInput.disabled = recording || fileSelected;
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
    if (state.phase !== 'countdown' && !fileMode) durationEl.textContent = formatSeconds(now - startedAtMs);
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
      if (!fileMode) cues?.moveStart();
      break;
    case 'stopped':
      // Manual Stop and auto-stop both land here. No beeps in file mode.
      if (!fileMode) cues?.stopped();
      showSaved();
      syncControls();
      break;
    case 'failed':
    case 'stopped-early':
      countdownEl.textContent = '';
      promptEl.textContent = '';
      framesEl.textContent = '0';
      showError(fileMode && event.type === 'failed' ? event.message + FILE_FAILED_HINT : event.message);
      // Nothing more to read once the recording has ended without a save.
      fileRun?.abort();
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
  // One source at a time: starting the camera drops the chosen file.
  videoFileInput.value = '';
  fileProgressEl.textContent = '';
  fileNoteEl.textContent = '';
  filePreview.clear();
  cameraOn = true;
  syncControls();
  void adapter.start();
});

function stopCamera(): void {
  if (isRecording()) state.stop(performance.now());
  cameraOn = false;
  adapter.stop();
  preview.clear();
  syncControls();
}

cameraStopBtn.addEventListener('click', stopCamera);

videoFileInput.addEventListener('change', () => {
  showError('');
  fileNoteEl.textContent = '';
  fileProgressEl.textContent = '';
  if (!hasFile()) {
    filePreview.clear();
    syncControls();
    return;
  }
  // One source at a time: the camera stops before a file is used.
  if (cameraOn) stopCamera();
  const file = videoFileInput.files?.[0];
  fileProgressEl.textContent = file === undefined ? '' : `Selected: ${file.name}`;
  syncControls();
});

/**
 * Records from the chosen video file. Blank Start and End are undefined (clip start and end);
 * anything else is a number, and the plan rejects NaN. No countdown and no beeps.
 */
function startFileRecording(): void {
  const file = videoFileInput.files?.[0];
  if (file === undefined) return;
  const labels = readLabels();
  const check = validateLabels(labels);
  if (!check.ok) {
    showError(errorText(check.error));
    return;
  }
  showError('');
  fileNoteEl.textContent = '';
  saved = undefined;
  showSavedLabels(undefined);
  downloadBtn.disabled = true;
  sizeEl.textContent = '-';
  durationEl.textContent = '0.0 s';
  framesEl.textContent = '0';
  state.reset();
  fileMode = true;
  const controller = new AbortController();
  fileRun = controller;
  fileProgressEl.textContent = 'Loading the video and the pose model...';
  syncControls();

  const env = { ...browserEnv, createVideo: () => fileVideo };
  const opts = {
    startS: optionalNumber(fileStartInput),
    endS: optionalNumber(fileEndInput),
    holdS: Number(fileHoldInput.value === '' ? DEFAULT_HOLD_SECONDS : fileHoldInput.value),
    fps: FILE_FPS,
    minHoldFrames: neutralMinHoldFrames(DEFAULT_THRESHOLDS, FILE_FPS),
  };
  const sink = {
    onStart(info: { held: number; total: number; clamped: boolean; endS: number }): void {
      if (controller.signal.aborted) return;
      if (info.clamped) fileNoteEl.textContent = END_CLAMPED_NOTE;
      startedAtMs = performance.now();
      const result = state.start(labels, startedAtMs, { source: 'file', heldFrameCount: info.held });
      if (!result.ok) {
        showError(errorText(result.error));
        controller.abort();
      }
    },
    onFrame(frame: PoseFrame, info: { kind: 'held' | 'clip'; index: number; total: number }): void {
      filePreview.drawLandmarks(frame);
      state.onFrame(frame);
      fileProgressEl.textContent = `Frame ${info.index} of ${info.total} (${info.kind === 'held' ? 'held first frame' : 'clip'})`;
      framesEl.textContent = String(state.frameCount);
      durationEl.textContent = formatSeconds(frame.timestampMs);
    },
  };
  void runVideoFile(file, opts, createVideoPoseSource(), sink, controller.signal, env).then((r) => {
    finishFileRun(r, controller);
  });
}

function finishFileRun(result: VideoRunResult, controller: AbortController): void {
  if (fileRun !== controller) return;
  const wasRunning = isRecording();
  if (result.kind === 'finished') {
    // Reached the end time or the end of the clip: same as an automatic stop.
    if (wasRunning) state.finishInput();
  } else if (result.kind === 'invalid') {
    showError(result.error.message);
  } else if (result.kind === 'failed') {
    if (wasRunning) state.stop(performance.now());
    showError(result.message);
  } else if (wasRunning) {
    // Cancelled while a recording was open: early-stop rules.
    state.finishInput();
  }
  fileRun = undefined;
  fileMode = false;
  fileProgressEl.textContent = '';
  filePreview.clear();
  syncControls();
}

startBtn.addEventListener('click', () => {
  if (hasFile()) {
    startFileRecording();
    return;
  }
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
  if (fileRun !== undefined) {
    // File mode: stop reading, then end the recording by the frame clock.
    fileRun.abort();
    if (isRecording()) state.finishInput();
    syncControls();
    return;
  }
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
