import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { MoveId } from '../detector';
import { ROUTINE, targetsFor } from './routine';
import * as texts from './texts';
import {
  BEGIN_LABEL,
  BREATH_HEADLINE,
  BREATH_LINE,
  CALIBRATING_LINE,
  CAMERA_LOADING_NOTE,
  CAMERA_STARTING,
  CONTINUE_LABEL,
  DAWN_COME_BACK,
  DAWN_HEADLINE,
  GET_READY_LINE,
  GHOST_FLEE_CAPTIONS,
  TITLE_HOOK,
  TITLE_MALAYALAM,
  MUTE_LABEL,
  UNMUTE_LABEL,
  HINT_CAMERA_STOPPED,
  HINT_LAST_POSITION,
  HINT_TEXTS,
  INTRO_TEXTS,
  NOTICE_GENTLER,
  NOTICE_LINES,
  NOTICE_PRIVACY,
  NOTICE_SAFETY,
  NOTICE_STREAK,
  OFFER_CALIBRATION_FAILED,
  OFFER_CAMERA_COULD_NOT_START,
  OFFER_CAMERA_DENIED,
  OFFER_HEADLINE,
  SKIP_LABEL,
  SUPPORT_TOGGLE_LABEL,
  REST_WELL,
  STOP_LABEL,
  breathLeftLabel,
  holdFillText,
  holdSrText,
  repSrText,
  shortMoveName,
  sidePromptLine,
  introCountdownLabel,
  keyboardOfferLine,
  movingOnLabel,
  repCountText,
  streakLine,
  targetLine,
} from './texts';

/** Whole-phrase, case-insensitive denylist of promises that a smaller movement counts (9.13, D21). */
const DENYLIST: ReadonlyArray<RegExp> = [
  /\bstill counts?\b/i,
  /\beven a (little|small)\b/i,
  /\ba small\b/i,
  /\ba little\b/i,
  /\ba bit\b/i,
  /\bonly as\b/i,
  /\bas (high|far|low) as\b/i,
  /\bis enough\b/i,
  /\bany comfortable\b/i,
  /\bcomfortable\b/i,
];

/** Words that blame the player for a missed rep, skipped move or broken hold. */
const SHAME: ReadonlyArray<RegExp> = [
  /\bfail(ed|ure|s)?\b/i,
  /\bmiss(ed|es)?\b/i,
  /\bwrong\b/i,
  /\bbad\b/i,
  /\blazy\b/i,
  /\bweak\b/i,
  /\btry harder\b/i,
  /\bgive up\b/i,
  /\byou (didn't|did not|can't|cannot|should)\b/i,
];

/** Phrases that push for depth or effort. */
const PUSH: ReadonlyArray<RegExp> = [
  /\bdeeper\b/i,
  /\bpush\b/i,
  /\bharder\b/i,
  /\bas much as you can\b/i,
  /\bno pain\b/i,
];

const MOVES = ROUTINE.map((r) => r.moveId);

function introStrings(): string[] {
  const out: string[] = [];
  for (const id of MOVES) {
    const t = INTRO_TEXTS[id];
    out.push(t.displayName, t.instruction, t.gentler);
    out.push(targetLine(id, false), targetLine(id, true));
  }
  return out;
}

function movementHintStrings(): string[] {
  return [
    HINT_TEXTS['keep-feet-grounded'],
    HINT_TEXTS['foot-near-knee'],
  ];
}

/** Every player-facing string, for the no-shame and culture checks. */
function allStrings(): string[] {
  const out: string[] = [];
  for (const value of Object.values(texts)) {
    if (typeof value === 'string') out.push(value);
  }
  out.push(...NOTICE_LINES, ...Object.values(HINT_TEXTS), ...introStrings());
  out.push(...MOVES.map((id) => shortMoveName(INTRO_TEXTS[id].displayName)));
  out.push(introCountdownLabel(8), movingOnLabel(10), repCountText(2, 5));
  out.push(streakLine(1), streakLine(2));
  out.push(...Object.values(GHOST_FLEE_CAPTIONS));
  out.push(sidePromptLine('left'), sidePromptLine('right'), sidePromptLine('right', { left: 2, right: 1 }));
  out.push(holdFillText(4200, 10000), repSrText(2, 5), holdSrText(4200, 10000), breathLeftLabel(42));
  for (const r of ['camera-denied', 'model-load-failed', 'calibration-failed', 'camera-lost'] as const) {
    out.push(keyboardOfferLine(r));
  }
  return out;
}

describe('notice texts', () => {
  it('uses the exact safety line from safety.md and it is unchanged', () => {
    expect(NOTICE_SAFETY).toBe('Not medical advice. Stop if anything hurts.');
  });

  it('uses the exact requirement 2 lines in order', () => {
    expect(NOTICE_PRIVACY).toBe(
      'Pose tracking runs on this device. No video leaves your browser.',
    );
    expect(NOTICE_STREAK).toBe('Your streak is saved only in this browser.');
    expect(NOTICE_GENTLER).toBe(
      'Every move has a gentler option, and you can skip any move at any time. The sun still rises.',
    );
    expect(NOTICE_LINES).toEqual([NOTICE_SAFETY, NOTICE_PRIVACY, NOTICE_STREAK, NOTICE_GENTLER]);
  });
});

describe('exact fixed strings', () => {
  it('title, camera, calibration, breath and dawn', () => {
    expect(BEGIN_LABEL).toBe('Begin');
    expect(CAMERA_STARTING).toBe('Starting the camera...');
    expect(CALIBRATING_LINE).toBe('Stand still with your arms at your sides.');
    expect(GET_READY_LINE).toBe('Get ready: stand still, arms at your sides');
    expect(BREATH_HEADLINE).toBe('Breathe');
    expect(BREATH_LINE).toBe('Breathe in slowly as the lamp grows. Breathe out as it softens.');
    expect(DAWN_HEADLINE).toBe('Dawn has come to the tharavad');
    expect(DAWN_COME_BACK).toBe('Come back tomorrow');
    expect(CONTINUE_LABEL).toBe('Continue');
    expect(streakLine(1)).toBe('Streak: 1 day');
    expect(streakLine(2)).toBe('Streak: 2 days');
  });

  it('keyboard offers', () => {
    expect(OFFER_CAMERA_DENIED).toBe('No camera access. You can still play with the keyboard.');
    expect(OFFER_CAMERA_COULD_NOT_START).toBe(
      'The camera could not start. You can still play with the keyboard.',
    );
    expect(OFFER_CALIBRATION_FAILED).toBe(
      'We could not see your starting position. You can still play with the keyboard.',
    );
    expect(keyboardOfferLine('camera-denied')).toBe(OFFER_CAMERA_DENIED);
    expect(keyboardOfferLine('model-load-failed')).toBe(OFFER_CAMERA_COULD_NOT_START);
    expect(keyboardOfferLine('calibration-failed')).toBe(OFFER_CALIBRATION_FAILED);
    expect(keyboardOfferLine('camera-lost')).toBe(
      'The camera stopped. You can keep going with the keyboard.',
    );
    expect(OFFER_CAMERA_COULD_NOT_START).not.toMatch(/\.(task|wasm|js)\b/i);
  });

  it('offer, counts and countdowns', () => {
    expect(OFFER_HEADLINE).toBe('No rush.');
    expect(SKIP_LABEL).toBe('Skip');
    expect(SUPPORT_TOGGLE_LABEL).toBe('Chair or wall');
    expect(Object.keys(texts)).not.toContain('OFFER_SKIP_NOW');
    expect(movingOnLabel(10)).toBe('Moving on in 10 s');
    expect(introCountdownLabel(8)).toBe('Starting in 8 s');
    expect(repCountText(3, 5)).toBe('3/5');
  });

  it('hud and breath texts', () => {
    expect(sidePromptLine('left')).toBe('Left side now');
    expect(sidePromptLine('right')).toBe('Right side now');
    expect(sidePromptLine('right', { left: 2, right: 1 })).toBe('Right side now (left 2, right 1)');
    expect(sidePromptLine('left', { left: 0, right: 0 })).toBe('Left side now (left 0, right 0)');
    expect(Object.keys(texts)).not.toContain('sidedCountText');
    expect(holdFillText(7200, 10000)).toBe('7/10 s');
    expect(holdFillText(-5, 5000)).toBe('0/5 s');
    expect(repSrText(2, 5)).toBe('2 of 5 reps counted');
    expect(holdSrText(4200, 10000)).toBe('Held 4 of 10 seconds');
    expect(breathLeftLabel(42)).toBe('42 s left');
  });

  it('Stop and rest texts', () => {
    expect(STOP_LABEL).toBe('Stop');
    expect(REST_WELL).toBe("Rest well. Come back when you're ready.");
  });
});

describe('camera setup note (R4.14, D70)', () => {
  it('is the user-given text, verbatim', () => {
    expect(CAMERA_LOADING_NOTE).toBe('Loading the pose tracker. The first time can take a minute.');
  });
});

describe('short Move names (R12.9)', () => {
  it('drops the bracketed gloss', () => {
    expect(shortMoveName('Gaja vadivu (elephant squat)')).toBe('Gaja vadivu');
    expect(shortMoveName(INTRO_TEXTS['virabhadrasana-ii'].displayName)).toBe('Virabhadrasana II');
    expect(shortMoveName(INTRO_TEXTS['hasta-uttanasana'].displayName)).toBe('Hasta Uttanasana');
  });

  it('leaves a name with no gloss unchanged', () => {
    expect(shortMoveName('Side dodge')).toBe('Side dodge');
    expect(shortMoveName('Standing forward bend')).toBe('Standing forward bend');
    expect(shortMoveName('')).toBe('');
  });

  it('is shorter than the full name only for the Moves that have a gloss', () => {
    for (const id of MOVES) {
      const full = INTRO_TEXTS[id].displayName;
      expect(full.startsWith(shortMoveName(full))).toBe(true);
      expect(shortMoveName(full)).not.toContain('(');
    }
  });
});

describe('side hints are gone (R7.5, R7.12, R12.8, D69)', () => {
  it('no side-hint constant or function is exported', () => {
    expect(Object.keys(texts)).not.toContain('HINT_OTHER_SIDE');
    expect(Object.keys(texts)).not.toContain('holdSideHint');
  });

  it('no player-facing string tells the player which side to use except the side prompt line and the two spoken-only side-change lines (player-feedback D14)', () => {
    const spokenOnly = new Set<string>([texts.SPEECH_SIDE_RIGHT, texts.SPEECH_SIDE_LEFT]);
    expect(spokenOnly.size).toBe(2);
    for (const s of allStrings()) {
      if (spokenOnly.has(s)) continue;
      expect(s).not.toMatch(/\bNow the (other|left|right) side\b/i);
    }
  });

  it('the spoken-only side-change lines are not used by the overlay (player-feedback D14)', () => {
    const uiDir = fileURLToPath(new URL('../ui/', import.meta.url));
    const files = readdirSync(uiDir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const source = readFileSync(join(uiDir, f), 'utf8');
      expect(source, f).not.toContain('SPEECH_SIDE_RIGHT');
      expect(source, f).not.toContain('SPEECH_SIDE_LEFT');
    }
  });
});

describe('hints', () => {
  it('uses the exact hint strings', () => {
    expect(HINT_TEXTS).toEqual({
      'body-not-in-view': 'Step back so your whole body is in view.',
      'too-close': 'A little further from the camera helps.',
      'low-visibility': 'More light would help the camera see you.',
      'keep-feet-grounded': 'Please keep both feet on the floor. No jumping.',
      'foot-near-knee': 'Rest your foot on your calf or inner thigh, not your knee.',
    });
    expect(HINT_LAST_POSITION).toBe(
      'Using your last position. Stand where you started for best results.',
    );
    expect(HINT_CAMERA_STOPPED).toBe(
      'The camera stopped. You can keep going with the keyboard.',
    );
  });
});

describe('intro card texts', () => {
  it('has the exact instruction lines', () => {
    const lines: Record<MoveId, string> = {
      'gaja-vadivu':
        'Clasp your hands and reach straight forward at shoulder height. Bend both knees into a squat, then stand tall again. Keep your arms the same on every rep.',
      'ashva-vadivu':
        'Step forward into a short lunge: bend the front knee and keep the back leg long and nearly straight, then step back. Left foot forward first, then right.',
      'kalari-leg-swing':
        'Keep the leg straight and swing it forward to about knee height, then lower it. Left, then right.',
      'side-dodge':
        'Step to one side so your hips and shoulders both move, then come back to the same spot.',
      pranamasana:
        'Bring your palms together at your chest with your elbows bent, and hold. Breathe easily.',
      'hasta-uttanasana': 'Reach both arms straight up overhead with your elbows straight, and hold.',
      'standing-forward-bend':
        'Fold forward until your hands reach your knees or lower; bend your knees as much as you like.',
      'virabhadrasana-ii':
        'Step your feet wide and bend your front knee, keeping the back leg straight. Hold your arms straight out to the sides at shoulder height. Left knee forward first, then right.',
      vrikshasana:
        'Rest the sole of one foot on your standing calf or inner thigh, never on the knee. A wall or chair is fine for balance. Stand on your left leg first, then your right.',
    };
    for (const id of MOVES) {
      expect(INTRO_TEXTS[id].instruction).toBe(lines[id]);
    }
  });

  it('has the exact gentler lines', () => {
    const lines: Record<MoveId, string> = {
      'gaja-vadivu': `Do fewer: 3 instead of 5.`,
      'ashva-vadivu': `Do fewer: 1 on each side instead of 2. Rest a hand on a chair back for balance if you like.`,
      'kalari-leg-swing': `Do fewer: 1 on each side instead of 2. Rest a hand on a wall or chair for balance if you like.`,
      'side-dodge': `Do fewer: 1 each way instead of 2.`,
      pranamasana: `Hold for 5 seconds instead of 10.`,
      'hasta-uttanasana': `Hold for 5 seconds instead of 10.`,
      'standing-forward-bend': `Hold for 5 seconds instead of 10.`,
      'virabhadrasana-ii': `Hold for 5 seconds instead of 10. Use a chair or wall for balance if you like.`,
      vrikshasana: `Rest your heel against your standing ankle with your toes on the floor. Hold for 5 seconds instead of 10, with a chair or wall for balance.`,
    };
    for (const id of MOVES) {
      expect(INTRO_TEXTS[id].gentler).toBe(lines[id]);
    }
  });

  it('quotes numbers that equal targetsFor', () => {
    const gaja = targetsFor('gaja-vadivu', true);
    const gajaNormal = targetsFor('gaja-vadivu', false);
    if (gaja.kind !== 'reps' || gajaNormal.kind !== 'reps') throw new Error('reps expected');
    expect(INTRO_TEXTS['gaja-vadivu'].gentler).toContain(
      `${gaja.totalReps} instead of ${gajaNormal.totalReps}`,
    );

    for (const id of ['ashva-vadivu', 'kalari-leg-swing'] as const) {
      const g = targetsFor(id, true);
      const n = targetsFor(id, false);
      if (g.kind !== 'reps' || n.kind !== 'reps') throw new Error('reps expected');
      expect(INTRO_TEXTS[id].gentler).toContain(
        `${g.perSideReps} on each side instead of ${n.perSideReps}`,
      );
    }

    const dg = targetsFor('side-dodge', true);
    const dn = targetsFor('side-dodge', false);
    if (dg.kind !== 'reps' || dn.kind !== 'reps') throw new Error('reps expected');
    expect(INTRO_TEXTS['side-dodge'].gentler).toContain(
      `${dg.perSideReps} each way instead of ${dn.perSideReps}`,
    );

    for (const r of ROUTINE.filter((x) => x.kind === 'hold')) {
      const g = targetsFor(r.moveId, true);
      const n = targetsFor(r.moveId, false);
      if (g.kind !== 'hold' || n.kind !== 'hold') throw new Error('hold expected');
      expect(INTRO_TEXTS[r.moveId].gentler).toContain(
        `${g.targetMs / 1000} seconds instead of ${n.targetMs / 1000}`,
      );
    }
  });

  it('shows the exact target lines', () => {
    expect(targetLine('gaja-vadivu', false)).toBe('5 reps');
    expect(targetLine('gaja-vadivu', true)).toBe('3 reps');
    for (const id of ['ashva-vadivu', 'kalari-leg-swing', 'side-dodge'] as const) {
      expect(targetLine(id, false)).toBe('2 on each side');
      expect(targetLine(id, true)).toBe('1 on each side');
    }
    for (const id of ['pranamasana', 'hasta-uttanasana', 'standing-forward-bend'] as const) {
      expect(targetLine(id, false)).toBe('Hold 10 seconds');
      expect(targetLine(id, true)).toBe('Hold 5 seconds');
    }
    for (const id of ['virabhadrasana-ii', 'vrikshasana'] as const) {
      expect(targetLine(id, false)).toBe('Hold 10 seconds, left then right');
      expect(targetLine(id, true)).toBe('Hold 5 seconds, left then right');
    }
  });

  it('offers a gentler line for every Move', () => {
    for (const id of MOVES) {
      expect(INTRO_TEXTS[id].gentler.length).toBeGreaterThan(0);
      // The skip tail moved to the notice (R9.11, R9.12, R2.4).
      expect(INTRO_TEXTS[id].gentler).not.toContain('Skip anytime');
      expect(INTRO_TEXTS[id].gentler).not.toContain('sun still rises');
    }
  });
});

describe('no promise that a smaller movement counts', () => {
  const subjects: Array<[string, string]> = [
    ...introStrings().map((s): [string, string] => ['intro card', s]),
    ...movementHintStrings().map((s): [string, string] => ['movement hint', s]),
    ['REST_WELL', REST_WELL],
    ['STOP_LABEL', STOP_LABEL],
    ['TITLE_HOOK', TITLE_HOOK],
    ['MUTE_LABEL', MUTE_LABEL],
    ['UNMUTE_LABEL', UNMUTE_LABEL],
    ...Object.entries(GHOST_FLEE_CAPTIONS).map(([k, v]): [string, string] => [`caption ${k}`, v]),
  ];

  it('rejects every denylist phrase on a sample', () => {
    expect(DENYLIST.some((re) => re.test('A small bend still counts.'))).toBe(true);
    expect(DENYLIST.some((re) => re.test('Go only as far as is comfortable.'))).toBe(true);
    expect(DENYLIST.some((re) => re.test('Even a little is enough'))).toBe(true);
  });

  it.each(subjects)('%s passes the denylist: %s', (_label, text) => {
    for (const re of DENYLIST) {
      expect(text, String(re)).not.toMatch(re);
    }
  });
});

describe('no shame, no push for depth', () => {
  it.each(allStrings().map((s) => [s]))('passes: %s', (text) => {
    for (const re of SHAME) expect(text, String(re)).not.toMatch(re);
    for (const re of PUSH) expect(text, String(re)).not.toMatch(re);
  });

  it('REST_WELL and STOP_LABEL pass both checks', () => {
    for (const text of [REST_WELL, STOP_LABEL]) {
      for (const re of [...DENYLIST, ...SHAME, ...PUSH]) {
        expect(text, String(re)).not.toMatch(re);
      }
    }
  });
});

/** Greedy word wrap at a character width, as an estimate of the 500 px plaque at 48 px text. */
function wrapLines(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line === '' ? word : `${line} ${word}`;
    if (next.length > width && line !== '') {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

describe('title and ghost captions (haunted-ui-and-audio R6.4, R13.2, R13.3)', () => {
  it('the Malayalam word is exactly the five code points', () => {
    expect(Array.from(TITLE_MALAYALAM).map((c) => c.codePointAt(0))).toEqual([
      0x0d2a, 0x0d41, 0x0d32, 0x0d30, 0x0d3f,
    ]);
    expect(TITLE_MALAYALAM.length).toBe(5);
  });

  it('the hook line is verbatim', () => {
    expect(TITLE_HOOK).toBe('Move with the morning. Send the ghosts home.');
  });

  it('the three captions are verbatim, one per ghost', () => {
    expect(GHOST_FLEE_CAPTIONS).toEqual({
      yakshi: "Sunrise? My hair isn't ready!",
      odiyan: "Fine! I'll come back as a goat.",
      chathan: 'You win. I hid your slippers.',
    });
    expect(Object.keys(GHOST_FLEE_CAPTIONS)).toEqual(['yakshi', 'odiyan', 'chathan']);
  });

  it('each caption is at most 36 characters and wraps to at most two lines', () => {
    for (const text of Object.values(GHOST_FLEE_CAPTIONS)) {
      expect(text.length).toBeLessThanOrEqual(36);
      expect(wrapLines(text, 20).length).toBeLessThanOrEqual(2);
    }
  });

  it('captions and hook pass the denylist, shame and push checks', () => {
    for (const text of [TITLE_HOOK, ...Object.values(GHOST_FLEE_CAPTIONS)]) {
      for (const re of [...DENYLIST, ...SHAME, ...PUSH]) expect(text, String(re)).not.toMatch(re);
    }
  });

  it('captions are about the ghosts, not the yoga, Kalaripayattu or any move', () => {
    const topics = [
      /yoga|kalari|kalaripayattu|asana|vadivu|squat|lunge|stretch|pose|breath|exercise|workout|rep\b|reps\b/i,
    ];
    for (const text of Object.values(GHOST_FLEE_CAPTIONS)) {
      for (const re of topics) expect(text, String(re)).not.toMatch(re);
    }
  });
});

describe('culture and safety wording', () => {
  it('names the nine Moves correctly', () => {
    const names = MOVES.map((id) => INTRO_TEXTS[id].displayName);
    expect(names[0]).toMatch(/^Gaja vadivu\b/);
    expect(names[1]).toMatch(/^Ashva vadivu\b/);
    expect(names[2]).toMatch(/Kalari leg swing$/);
    expect(names[3]).toBe('Side dodge');
    expect(names[4]).toMatch(/^Pranamasana\b/);
    expect(names[5]).toMatch(/^Hasta Uttanasana\b/);
    expect(names[6]).toBe('Standing forward bend');
    expect(names[7]).toMatch(/^Virabhadrasana II\b/);
    expect(names[8]).toMatch(/^Vrikshasana\b/);
  });

  it('uses no misspelt or variant names anywhere', () => {
    const bad = [
      /gaja vadhi/i,
      /\bGaja Vadivu\b/,
      /\bAshva Vadivu\b/,
      /ashwa/i,
      /vrik?sh?asana/i,
      /virabhadrasana (2|ii)\b/i,
      /pranam[ae]sana/i,
    ];
    // The correct spellings are the only ones allowed to match the broad patterns.
    const stripped = allStrings().map((s) =>
      s.replace(/Vrikshasana|Virabhadrasana II|Pranamasana/g, ''),
    );
    for (const s of stripped) {
      for (const re of bad) expect(s, String(re)).not.toMatch(re);
    }
  });

  it('Vrikshasana says calf or inner thigh and never on the knee', () => {
    const line = INTRO_TEXTS.vrikshasana.instruction;
    expect(line).toContain('calf or inner thigh');
    expect(line).toContain('never on the knee');
    expect(HINT_TEXTS['foot-near-knee']).toContain('calf or inner thigh');
    expect(HINT_TEXTS['foot-near-knee']).toContain('not your knee');
  });

  it('balance poses offer a chair or wall', () => {
    expect(INTRO_TEXTS.vrikshasana.instruction).toMatch(/wall or chair/);
    expect(INTRO_TEXTS.vrikshasana.gentler).toMatch(/chair or wall/);
    expect(INTRO_TEXTS['virabhadrasana-ii'].gentler).toMatch(/chair or wall/);
  });

  it('does not suggest jumping', () => {
    for (const s of allStrings()) {
      expect(s).not.toMatch(/\bjump(ing)?\b(?<!No jumping)/i);
    }
  });
});
