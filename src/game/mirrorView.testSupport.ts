import type { MoveRender, MoveRenderSubState, RenderScreen, RenderState } from '../session/renderState';

/**
 * Shared by the Mirror_View tests: hand-built RenderStates and a minimal fake DOM, because the unit
 * tests run in a node environment. The fake video records every call the controller could make that
 * would touch the stream (play, pause, load, cloneNode, a new srcObject).
 */

function moveRender(subState: MoveRenderSubState): MoveRender {
  return {
    moveId: 'gaja-vadivu',
    displayName: 'Gaja vadivu',
    position: { index: 0, of: 9 },
    subState,
    side: undefined,
    progressFraction: 0.5,
    reps: { done: 2, target: 5, perSide: undefined },
    hold: undefined,
    introCountdownS: subState === 'intro' ? 5 : undefined,
    getReadyCountdownS: undefined,
    movingOnCountdownS: subState === 'offer' ? 4 : undefined,
    showSupportToggle: false,
  };
}

export function renderOf(
  screen: RenderScreen,
  subState: MoveRenderSubState = 'playing',
  mode: RenderState['mode'] = 'camera',
): RenderState {
  return {
    screen,
    mode,
    story: { sunHeight: 0, ghosts: [], phase: 'kalari' },
    gentler: false,
    supportAid: false,
    move: screen === 'move' ? moveRender(subState) : undefined,
    hint: undefined,
    offerKeyboard: undefined,
    breath: undefined,
    streak: undefined,
    stopVisible: true,
    stoppedNotice: false,
  };
}

type Listener = () => void;

export class FakeElement {
  readonly children: FakeElement[] = [];
  readonly attrs = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly style: Record<string, string> = {};
  readonly listeners = new Map<string, Listener[]>();
  readonly classes = new Set<string>();
  readonly ownerDocument: FakeDocument;
  parent: FakeElement | undefined;
  type = '';
  title = '';
  textContent = '';
  width = 300;
  height = 150;
  constructor(
    readonly tag: string,
    doc: FakeDocument,
  ) {
    this.ownerDocument = doc;
  }
  get className(): string {
    return [...this.classes].join(' ');
  }
  set className(value: string) {
    this.classes.clear();
    for (const c of value.split(/\s+/)) if (c !== '') this.classes.add(c);
  }
  readonly classList = {
    add: (...names: string[]): void => names.forEach((n) => this.classes.add(n)),
    remove: (...names: string[]): void => names.forEach((n) => this.classes.delete(n)),
    contains: (name: string): boolean => this.classes.has(name),
  };
  append(...nodes: FakeElement[]): void {
    for (const n of nodes) {
      n.parent?.children.splice(n.parent.children.indexOf(n), 1);
      n.parent = this;
      this.children.push(n);
    }
  }
  remove(): void {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = undefined;
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }
  getAttribute(name: string): string | undefined {
    return this.attrs.get(name);
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  click(): void {
    for (const l of this.listeners.get('click') ?? []) l();
  }
  /** A recording 2D context. It has no way to read pixels back. */
  getContext(): FakeContext {
    this.context ??= new FakeContext();
    return this.context;
  }
  context: FakeContext | undefined;
  /** All descendants, depth first. */
  descendants(): FakeElement[] {
    return this.children.flatMap((c) => [c, ...c.descendants()]);
  }
  hasClass(name: string): boolean {
    return this.classes.has(name);
  }
}

export interface Stroke {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly alpha: number;
  readonly lineWidth: number;
  readonly style: string;
}

export class FakeContext {
  globalAlpha = 1;
  strokeStyle = '';
  fillStyle = '';
  lineWidth = 1;
  lineCap = '';
  readonly strokes: Stroke[] = [];
  readonly arcs: Array<{ readonly x: number; readonly y: number; readonly alpha: number }> = [];
  clears = 0;
  private from: readonly [number, number] = [0, 0];
  private to: readonly [number, number] = [0, 0];
  private arc_: readonly [number, number] = [0, 0];
  clearRect(): void {
    this.clears += 1;
    this.strokes.length = 0;
    this.arcs.length = 0;
  }
  beginPath(): void {}
  moveTo(x: number, y: number): void {
    this.from = [x, y];
  }
  lineTo(x: number, y: number): void {
    this.to = [x, y];
  }
  stroke(): void {
    this.strokes.push({ from: this.from, to: this.to, alpha: this.globalAlpha, lineWidth: this.lineWidth, style: String(this.strokeStyle) });
  }
  arc(x: number, y: number): void {
    this.arc_ = [x, y];
  }
  fill(): void {
    this.arcs.push({ x: this.arc_[0], y: this.arc_[1], alpha: this.globalAlpha });
  }
}

/** A video element double. Every call that could disturb the stream is counted. */
export class FakeVideo extends FakeElement {
  videoWidth = 640;
  videoHeight = 480;
  readonly calls: string[] = [];
  private source: unknown = { fake: 'stream' };
  readonly sourceWrites: unknown[] = [];
  constructor(doc: FakeDocument) {
    super('video', doc);
  }
  get srcObject(): unknown {
    return this.source;
  }
  set srcObject(value: unknown) {
    this.sourceWrites.push(value);
    this.source = value;
  }
  play(): Promise<void> {
    this.calls.push('play');
    return Promise.resolve();
  }
  pause(): void {
    this.calls.push('pause');
  }
  load(): void {
    this.calls.push('load');
  }
  cloneNode(): never {
    this.calls.push('cloneNode');
    throw new Error('the Mirror_View must not clone the video');
  }
  captureStream(): never {
    this.calls.push('captureStream');
    throw new Error('the Mirror_View must not capture the stream');
  }
}

export class FakeDocument {
  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }
}

export function fakeHost(): { doc: FakeDocument; host: FakeElement; video: FakeVideo } {
  const doc = new FakeDocument();
  return { doc, host: new FakeElement('body', doc), video: new FakeVideo(doc) };
}
