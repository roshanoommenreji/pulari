import { describe, expect, it } from 'vitest';
import { createFlashLimiter } from './flashLimiter';
import {
  CAPTION_FADE_MS,
  CAPTION_GENTLE_FADE_MS,
  CAPTION_SHOW_MS,
  CAPTION_STAGGER_MS,
  CaptionQueue,
  captionAlpha,
} from './captionQueue';

const yes = (): boolean => true;

describe('CaptionQueue', () => {
  it('queues in the order Yakshi, Odiyan, Chathan whatever order they arrive in', () => {
    const q = new CaptionQueue();
    q.enqueue(['chathan', 'yakshi', 'odiyan'], 1000);
    expect(q.starts().map((s) => s.ghost)).toEqual(['yakshi', 'odiyan', 'chathan']);
  });

  it('starts the first at once and the others at least 700 ms apart, one at a time', () => {
    const q = new CaptionQueue();
    q.enqueue(['yakshi', 'odiyan', 'chathan'], 1000);
    const s = q.starts();
    expect(s[0]?.startMs).toBe(1000);
    for (let i = 1; i < s.length; i++) {
      const gap = (s[i]?.startMs ?? 0) - (s[i - 1]?.startMs ?? 0);
      expect(gap).toBeGreaterThanOrEqual(CAPTION_STAGGER_MS);
      expect(gap).toBeGreaterThanOrEqual(CAPTION_SHOW_MS);
    }
  });

  it('shows exactly one Caption at a time over the whole queue', () => {
    const q = new CaptionQueue();
    q.enqueue(['yakshi', 'odiyan', 'chathan'], 0);
    const seen: string[] = [];
    for (let t = 0; t < 4 * CAPTION_SHOW_MS; t += 100) {
      const a = q.tick(t, yes);
      if (a && seen[seen.length - 1] !== a.ghost) seen.push(a.ghost);
    }
    expect(seen).toEqual(['yakshi', 'odiyan', 'chathan']);
    expect(q.tick(4 * CAPTION_SHOW_MS, yes)).toBeUndefined();
  });

  it('queues after what is already queued', () => {
    const q = new CaptionQueue();
    q.enqueue(['yakshi'], 0);
    q.enqueue(['odiyan'], 100);
    expect(q.starts()[1]?.startMs).toBe(CAPTION_SHOW_MS);
  });

  it('asks the flash limiter once per Caption start and gives a refused one the long fade', () => {
    const q = new CaptionQueue();
    q.enqueue(['yakshi', 'odiyan'], 0);
    const asked: number[] = [];
    const answers = [true, false];
    const request = (t: number): boolean => {
      asked.push(t);
      return answers[asked.length - 1] ?? true;
    };
    expect(q.tick(0, request)?.fadeInMs).toBe(CAPTION_FADE_MS);
    q.tick(500, request);
    expect(asked).toEqual([0]);
    expect(q.tick(CAPTION_SHOW_MS, request)?.fadeInMs).toBe(CAPTION_GENTLE_FADE_MS);
    expect(asked).toEqual([0, CAPTION_SHOW_MS]);
  });

  it('stays inside the flash budget together with the dawn swell: no 1 s window holds more than 3 requests', () => {
    const limiter = createFlashLimiter();
    const q = new CaptionQueue();
    q.enqueue(['yakshi', 'odiyan', 'chathan'], 0);
    const granted: number[] = [];
    expect(limiter.request(0)).toBe(true); // the dawn glow swell
    granted.push(0);
    for (let t = 0; t < 4 * CAPTION_SHOW_MS; t += 16) {
      q.tick(t, (s) => {
        const ok = limiter.request(s);
        if (ok) granted.push(s);
        return ok;
      });
    }
    for (const t of granted) {
      expect(granted.filter((u) => u >= t && u < t + 1000).length).toBeLessThanOrEqual(3);
    }
  });

  it('clear drops everything', () => {
    const q = new CaptionQueue();
    q.enqueue(['yakshi'], 0);
    q.clear();
    expect(q.tick(0, yes)).toBeUndefined();
    expect(q.starts()).toEqual([]);
  });
});

describe('captionAlpha', () => {
  it('fades in and out gently and is 0 outside the 3 s', () => {
    expect(captionAlpha(-1)).toBe(0);
    expect(captionAlpha(0)).toBe(0);
    expect(captionAlpha(CAPTION_FADE_MS)).toBe(1);
    expect(captionAlpha(CAPTION_SHOW_MS / 2)).toBe(1);
    expect(captionAlpha(CAPTION_SHOW_MS)).toBe(0);
    let prev = 0;
    for (let t = 0; t <= CAPTION_FADE_MS; t += 16) {
      const a = captionAlpha(t);
      expect(a - prev).toBeLessThanOrEqual(16 / CAPTION_FADE_MS + 1e-9);
      prev = a;
    }
  });

  it('fades in over the longer time when given one', () => {
    expect(captionAlpha(CAPTION_FADE_MS, CAPTION_GENTLE_FADE_MS)).toBeLessThan(0.5);
  });
});
