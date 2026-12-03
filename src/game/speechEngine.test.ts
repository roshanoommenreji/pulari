import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SpeechEngine,
  createBrowserSpeech,
  pickVoice,
  type SpeechRequest,
  type SpeechSynthesisLike,
  type SpeechSynthesisUtteranceLike,
  type SpeechSynthesisVoiceLike,
} from './speechEngine';

const voice = (lang: string, localService = true, name = `${lang}-${localService ? 'local' : 'remote'}`): SpeechSynthesisVoiceLike => ({
  lang,
  localService,
  name,
});

/**
 * A fake speechSynthesis. It records every call and counts a violation whenever
 * `speak` is called while an earlier utterance is still active (not ended and
 * not cancelled). `cancel` can also fire the old utterance's onerror, as
 * browsers do.
 */
function makeFake(initialVoices: readonly SpeechSynthesisVoiceLike[], opts: { cancelFiresError?: boolean } = {}) {
  let voices = initialVoices;
  const listeners: Array<() => void> = [];
  let active: SpeechSynthesisUtteranceLike | undefined;
  const spoken: SpeechSynthesisUtteranceLike[] = [];
  const log: string[] = [];
  let overlaps = 0;
  const synth: SpeechSynthesisLike = {
    speak(u) {
      if (active !== undefined) overlaps += 1;
      active = u;
      spoken.push(u);
      log.push(`speak:${u.text}`);
    },
    cancel() {
      log.push('cancel');
      const old = active;
      active = undefined;
      if (old !== undefined && opts.cancelFiresError) old.onerror?.();
    },
    getVoices: () => voices,
    addEventListener(_type, cb) {
      listeners.push(cb);
    },
  };
  const makeUtterance = (text: string): SpeechSynthesisUtteranceLike => ({ text, voice: null, onend: null, onerror: null });
  return {
    synth,
    makeUtterance,
    spoken,
    log,
    get overlaps() {
      return overlaps;
    },
    get active() {
      return active;
    },
    end() {
      const u = active;
      active = undefined;
      u?.onend?.();
    },
    setVoices(next: readonly SpeechSynthesisVoiceLike[]) {
      voices = next;
      for (const l of listeners) l();
    },
  };
}

function makeDuck() {
  const calls: boolean[] = [];
  return { calls, port: { setDuck: (on: boolean) => void calls.push(on) } };
}

function ready(voices: readonly SpeechSynthesisVoiceLike[] = [voice('en-IN')]) {
  const fake = makeFake(voices);
  const duck = makeDuck();
  const engine = new SpeechEngine(fake.synth, fake.makeUtterance, duck.port);
  engine.onFirstGesture();
  return { fake, duck, engine };
}

const line = (text: string, kind: SpeechRequest['kind'] = 'instruction'): SpeechRequest => ({ text, kind });

afterEach(() => vi.unstubAllGlobals());

describe('pickVoice', () => {
  it('prefers a local en-IN voice, then any local English voice', () => {
    expect(pickVoice([voice('en-US'), voice('en-IN'), voice('en-GB')])?.lang).toBe('en-IN');
    expect(pickVoice([voice('hi-IN'), voice('en-GB'), voice('en-US')])?.lang).toBe('en-GB');
    expect(pickVoice([voice('en'), voice('fr-FR')])?.lang).toBe('en');
    expect(pickVoice([voice('en_IN')])?.lang).toBe('en_IN');
  });

  it('ignores remote voices and non-English voices', () => {
    expect(pickVoice([voice('en-IN', false), voice('en-US', false)])).toBeUndefined();
    expect(pickVoice([voice('hi-IN'), voice('ml-IN'), voice('fr-FR')])).toBeUndefined();
    expect(pickVoice([voice('en-IN', false), voice('en-US')])?.lang).toBe('en-US');
    expect(pickVoice([])).toBeUndefined();
  });

  it('Feature: player-feedback, Property 8: voice choice is local-only, en-IN first', () => {
    // **Validates: Requirements 3.1, 3.2, 3.3**
    const langArb = fc.constantFrom('en-IN', 'en-US', 'en-GB', 'en', 'EN-in', 'hi-IN', 'ml-IN', 'fr-FR', 'english');
    const voicesArb = fc.array(
      fc.record({ lang: langArb, localService: fc.boolean(), name: fc.string({ maxLength: 4 }) }),
      { maxLength: 8 },
    );
    fc.assert(
      fc.property(voicesArb, (voices) => {
        const picked = pickVoice(voices);
        const localEnglish = voices.filter((v) => v.localService && /^en($|-)/i.test(v.lang));
        if (localEnglish.length === 0) {
          expect(picked).toBeUndefined();
          return;
        }
        expect(picked).toBeDefined();
        expect(picked!.localService).toBe(true);
        expect(voices).toContain(picked);
        const hasIndia = localEnglish.some((v) => v.lang.toLowerCase() === 'en-in');
        if (hasIndia) expect(picked!.lang.toLowerCase()).toBe('en-in');
        else expect(/^en($|-)/i.test(picked!.lang)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});

describe('SpeechEngine', () => {
  it('speaks with the chosen voice and leaves rate and pitch at the browser defaults', () => {
    const { fake, engine } = ready([voice('en-US'), voice('en-IN')]);
    engine.say(line('Get ready.'));
    expect(fake.spoken).toHaveLength(1);
    expect(fake.spoken[0]!.text).toBe('Get ready.');
    expect(fake.spoken[0]!.voice?.lang).toBe('en-IN');
    expect(fake.spoken[0]!.rate).toBeUndefined();
    expect(fake.spoken[0]!.pitch).toBeUndefined();
  });

  it('passes an optional rate and pitch for one utterance only', () => {
    const { fake, engine } = ready();
    engine.say({ text: 'Slowly.', kind: 'instruction', rate: 0.8, pitch: 0.9 });
    engine.say(line('Plain.'));
    expect(fake.spoken[0]!.rate).toBe(0.8);
    expect(fake.spoken[0]!.pitch).toBe(0.9);
    expect(fake.spoken[1]!.rate).toBeUndefined();
    expect(fake.spoken[1]!.pitch).toBeUndefined();
  });

  it('cancels the current utterance and then speaks the newer instruction', () => {
    const { fake, engine } = ready();
    engine.say(line('Hold.'));
    engine.say(line('Done.'));
    expect(fake.log).toEqual(['speak:Hold.', 'cancel', 'speak:Done.']);
  });

  it('drops a count while an instruction or hint is speaking, and speaks it once the line has ended', () => {
    const { fake, engine } = ready();
    engine.say(line('Next: Gaja vadivu squat.'));
    engine.say(line('One', 'count'));
    expect(fake.log).toEqual(['speak:Next: Gaja vadivu squat.']);
    fake.end();
    engine.say(line('One', 'count'));
    expect(fake.log).toEqual(['speak:Next: Gaja vadivu squat.', 'speak:One']);
    engine.say(line('Two', 'count'));
    expect(fake.log.slice(-2)).toEqual(['cancel', 'speak:Two']);
  });

  it('Feature: player-feedback, Property 7: never two utterances at once', () => {
    // **Validates: Requirements 3.5**
    const opArb = fc.oneof(
      fc.record({ op: fc.constant('say' as const), kind: fc.constantFrom('instruction', 'count', 'hint') as fc.Arbitrary<SpeechRequest['kind']>, n: fc.nat(9) }),
      fc.record({ op: fc.constant('end' as const) }),
      fc.record({ op: fc.constant('mute' as const) }),
      fc.record({ op: fc.constant('unmute' as const) }),
      fc.record({ op: fc.constant('voices' as const) }),
    );
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), fc.boolean(), (ops, cancelFiresError) => {
        const fake = makeFake([voice('en-IN')], { cancelFiresError });
        const duck = makeDuck();
        const engine = new SpeechEngine(fake.synth, fake.makeUtterance, duck.port);
        engine.onFirstGesture();
        for (const o of ops) {
          if (o.op === 'say') engine.say({ text: `line ${o.n}`, kind: o.kind });
          else if (o.op === 'end') fake.end();
          else if (o.op === 'mute') engine.setMuted(true);
          else if (o.op === 'unmute') engine.setMuted(false);
          else fake.setVoices([voice('en-GB'), voice('en-IN')]);
          expect(fake.overlaps).toBe(0);
          expect(engine.isSpeaking).toBe(fake.active !== undefined);
          // The duck port follows speaking: its last call is `true` exactly while an utterance is active.
          const last = duck.calls[duck.calls.length - 1];
          expect(last === true).toBe(fake.active !== undefined);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('ignores the end and error of a cancelled utterance, so the newer one stays ducked', () => {
    const fake = makeFake([voice('en-IN')], { cancelFiresError: true });
    const duck = makeDuck();
    const engine = new SpeechEngine(fake.synth, fake.makeUtterance, duck.port);
    engine.onFirstGesture();
    engine.say(line('Hold.'));
    engine.say(line('Done.'));
    expect(engine.isSpeaking).toBe(true);
    expect(duck.calls[duck.calls.length - 1]).toBe(true);
    fake.end();
    expect(engine.isSpeaking).toBe(false);
    expect(duck.calls[duck.calls.length - 1]).toBe(false);
  });
});

describe('silence', () => {
  it('stays silent and keeps the game working when there is no speechSynthesis', () => {
    const duck = makeDuck();
    const engine = new SpeechEngine(undefined, () => ({ text: '', voice: null, onend: null, onerror: null }), duck.port);
    expect(engine.isSilent).toBe(true);
    expect(() => {
      engine.onFirstGesture();
      engine.say(line('Get ready.'));
      engine.setMuted(true);
      engine.setMuted(false);
      engine.say(line('Hold.'));
    }).not.toThrow();
    expect(duck.calls).not.toContain(true);
  });

  it('says nothing, throws nothing and never ducks when no local English voice exists', () => {
    const { fake, duck, engine } = ready([voice('en-IN', false), voice('hi-IN'), voice('fr-FR')]);
    expect(() => engine.say(line('Get ready.'))).not.toThrow();
    expect(fake.spoken).toEqual([]);
    expect(fake.log).toEqual([]);
    expect(duck.calls).toEqual([]);
  });

  it('goes silent for good when speechSynthesis throws, without throwing into the game', () => {
    const fake = makeFake([voice('en-IN')]);
    const duck = makeDuck();
    const throwing: SpeechSynthesisLike = {
      ...fake.synth,
      speak() {
        throw new Error('boom');
      },
    };
    const engine = new SpeechEngine(throwing, fake.makeUtterance, duck.port);
    engine.onFirstGesture();
    expect(() => engine.say(line('Hold.'))).not.toThrow();
    expect(engine.isSilent).toBe(true);
    expect(duck.calls[duck.calls.length - 1]).toBe(false);
    expect(() => engine.say(line('Done.'))).not.toThrow();
  });

  it('createBrowserSpeech returns undefined when speechSynthesis is missing', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    expect(createBrowserSpeech()).toBeUndefined();
  });
});

describe('voices that load late', () => {
  it('is quiet until a local English voice arrives on voiceschanged, then speaks with it', () => {
    const fake = makeFake([]);
    const engine = new SpeechEngine(fake.synth, fake.makeUtterance);
    engine.onFirstGesture();
    engine.say(line('Get ready.'));
    expect(fake.spoken).toEqual([]);
    fake.setVoices([voice('en-US', false), voice('en-GB')]);
    engine.say(line('Get ready.'));
    expect(fake.spoken).toHaveLength(1);
    expect(fake.spoken[0]!.voice?.lang).toBe('en-GB');
    fake.setVoices([voice('en-GB'), voice('en-IN')]);
    expect(engine.currentVoice?.lang).toBe('en-IN');
  });
});

describe('first gesture', () => {
  it('speaks nothing before the first gesture, and does not replay it afterwards', () => {
    const fake = makeFake([voice('en-IN')]);
    const duck = makeDuck();
    const engine = new SpeechEngine(fake.synth, fake.makeUtterance, duck.port);
    engine.say(line('Get ready.'));
    expect(fake.log).toEqual([]);
    expect(duck.calls).toEqual([]);
    engine.onFirstGesture();
    expect(fake.log).toEqual([]);
    engine.say(line('Hold.'));
    expect(fake.log).toEqual(['speak:Hold.']);
  });
});

describe('Mute', () => {
  it('cancels the utterance that is speaking and stays silent until unmuted', () => {
    const { fake, duck, engine } = ready();
    engine.say(line('Hold.'));
    engine.setMuted(true);
    expect(fake.log).toEqual(['speak:Hold.', 'cancel']);
    expect(engine.isSpeaking).toBe(false);
    expect(duck.calls[duck.calls.length - 1]).toBe(false);
    engine.say(line('Done.'));
    engine.say(line('One', 'count'));
    expect(fake.spoken).toHaveLength(1);
    engine.setMuted(false);
    expect(fake.spoken).toHaveLength(1);
    engine.say(line('Done.'));
    expect(fake.log[fake.log.length - 1]).toBe('speak:Done.');
  });

  it('does not call cancel when nothing is speaking', () => {
    const { fake, engine } = ready();
    engine.setMuted(true);
    expect(fake.log).toEqual([]);
  });
});

describe('ducking', () => {
  it('ducks on speak start and releases on end', () => {
    const { fake, duck, engine } = ready();
    engine.say(line('Hold.'));
    expect(duck.calls).toEqual([true]);
    fake.end();
    expect(duck.calls).toEqual([true, false]);
  });

  it('releases on error', () => {
    const { fake, duck, engine } = ready();
    engine.say(line('Hold.'));
    fake.active!.onerror?.();
    expect(duck.calls).toEqual([true, false]);
  });

  it('releases on cancel by Mute, and stays ducked across a replacement', () => {
    const { duck, engine } = ready();
    engine.say(line('Hold.'));
    engine.say(line('Done.'));
    expect(duck.calls.every((c) => c)).toBe(true);
    engine.setMuted(true);
    expect(duck.calls[duck.calls.length - 1]).toBe(false);
  });
});

describe('no network', () => {
  it('makes no network request, and the source contains no network API', () => {
    // **Validates: Requirements 3.22**
    const fetchSpy = vi.fn();
    const xhrSpy = vi.fn();
    const beaconSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('XMLHttpRequest', xhrSpy);
    vi.stubGlobal('WebSocket', xhrSpy);
    vi.stubGlobal('navigator', { sendBeacon: beaconSpy });
    const { engine, fake } = ready([voice('en-US', false), voice('en-IN')]);
    engine.say(line('Hold.'));
    fake.end();
    engine.setMuted(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();

    const source = readFileSync(fileURLToPath(new URL('./speechEngine.ts', import.meta.url)), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource|import\()/);
    expect(code).not.toMatch(/from\s+['"]\.\/audio\//);
  });
});

describe('sayAfterCurrent (haunted-story S2)', () => {
  it('speaks at once when nothing is speaking', () => {
    const { fake, engine } = ready();
    engine.sayAfterCurrent(line('They are weakening.'));
    expect(fake.log).toEqual(['speak:They are weakening.']);
  });

  it('waits for the current line to end instead of cancelling it', () => {
    const { fake, engine } = ready();
    engine.say(line('Phase line.'));
    engine.sayAfterCurrent(line('Next: Pranamasana.'));
    expect(fake.log).toEqual(['speak:Phase line.']);
    fake.end();
    expect(fake.log).toEqual(['speak:Phase line.', 'speak:Next: Pranamasana.']);
    expect(fake.overlaps).toBe(0);
  });

  it('keeps one waiting line: a newer one replaces an older one', () => {
    const { fake, engine } = ready();
    engine.say(line('Phase line.'));
    engine.sayAfterCurrent(line('Older.'));
    engine.sayAfterCurrent(line('Newer.'));
    fake.end();
    fake.end();
    expect(fake.log).toEqual(['speak:Phase line.', 'speak:Newer.']);
  });

  it('drops a count while another kind is speaking, and a plain say clears the waiting line', () => {
    const { fake, engine } = ready();
    engine.say(line('Phase line.'));
    engine.sayAfterCurrent(line('One', 'count'));
    fake.end();
    expect(fake.log).toEqual(['speak:Phase line.']);
    engine.say(line('A.'));
    engine.sayAfterCurrent(line('B.'));
    engine.say(line('C.'));
    fake.end();
    expect(fake.log.filter((l) => l.startsWith('speak:'))).toEqual(['speak:Phase line.', 'speak:A.', 'speak:C.']);
  });

  it('cancel and mute clear the waiting line, and the duck is released', () => {
    const { fake, duck, engine } = ready();
    engine.say(line('Phase line.'));
    engine.sayAfterCurrent(line('Later.'));
    engine.cancel();
    expect(duck.calls.at(-1)).toBe(false);
    expect(fake.spoken.map((u) => u.text)).toEqual(['Phase line.']);
    engine.say(line('Again.'));
    engine.sayAfterCurrent(line('Later.'));
    engine.setMuted(true);
    engine.setMuted(false);
    fake.end();
    expect(fake.spoken.map((u) => u.text)).toEqual(['Phase line.', 'Again.']);
  });

  it('keeps the duck on between the phase line and the waiting line', () => {
    const { fake, duck, engine } = ready();
    engine.say(line('Phase line.'));
    engine.sayAfterCurrent(line('Later.'));
    fake.end();
    expect(duck.calls.at(-1)).toBe(true);
    fake.end();
    expect(duck.calls.at(-1)).toBe(false);
  });

  it('speaks nothing before the first gesture or while muted', () => {
    const fake = makeFake([voice('en-IN')]);
    const engine = new SpeechEngine(fake.synth, fake.makeUtterance);
    engine.sayAfterCurrent(line('Early.'));
    engine.onFirstGesture();
    engine.setMuted(true);
    engine.sayAfterCurrent(line('Muted.'));
    expect(fake.spoken).toEqual([]);
  });
});
