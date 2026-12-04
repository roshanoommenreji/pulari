import type { GuidanceKind, MoveId, Side } from '../detector';
import { routineItemFor, targetsFor } from './routine';

/**
 * Every player-facing string of the session. Strings marked "verbatim" are
 * copied from requirements.md or design.md and must not be reworded without
 * changing the spec first. Strings marked "composed" are written for this
 * file because the spec names the element but gives no wording.
 */

// ---------------------------------------------------------------- Title

/** Verbatim, requirement 1.10. */
export const TITLE_HEADLINE = 'Pulari';
/**
 * Verbatim, haunted-ui-and-audio requirement 13.2. The Malayalam word for
 * Pulari, exactly the five code points U+0D2A U+0D41 U+0D32 U+0D30 U+0D3F.
 */
export const TITLE_MALAYALAM = '\u0D2A\u0D41\u0D32\u0D30\u0D3F';
/** Verbatim, haunted-ui-and-audio requirement 13.3. The hook line under the title. */
export const TITLE_HOOK = 'Move with the morning. Send the ghosts home.';
/** Verbatim, requirement 1.10. */
export const BEGIN_LABEL = 'Begin';
/** Verbatim, requirement 27.8 and 27.11. Shown on the title after Stop. */
export const REST_WELL = "Rest well. Come back when you're ready.";
/** Verbatim, requirement 27.1. The label of the Stop control. */
export const STOP_LABEL = 'Stop';
/** Verbatim, haunted-ui-and-audio requirement 8.3. The accessible name of the icon-only Mute_Button while sound is on. */
export const MUTE_LABEL = 'Mute sound';
/** Verbatim, haunted-ui-and-audio requirement 8.3. The accessible name of the Mute_Button while sound is muted. */
export const UNMUTE_LABEL = 'Unmute sound';
/** Composed, player-feedback Requirement 2.7. The accessible name of the icon-only Camera view button (it is a toggle, so `aria-pressed` carries on or off). */
export const CAMERA_VIEW_LABEL = 'Camera view';
/** Composed, player-feedback Requirement 2.7. The tooltip of the Camera view button; names the V key. */
export const CAMERA_VIEW_TITLE = 'Camera view (V)';

// --------------------------------------------------------------- Notice

/** Composed. */
export const NOTICE_HEADLINE = 'Before we begin';
/** Verbatim, requirement 2.1 and safety.md. Must not change. */
export const NOTICE_SAFETY = 'Not medical advice. Stop if anything hurts.';
/** Verbatim, requirement 2.2 (the user's brief gives this exact text). */
export const NOTICE_PRIVACY = 'Pose tracking runs on this device. No video leaves your browser.';
/** Verbatim, requirement 2.3. */
export const NOTICE_STREAK = 'Your streak is saved only in this browser.';
/** Verbatim, requirement 2.4. The only gentler line of the notice; it carries the sentence moved off the Intro_Card lines. */
export const NOTICE_GENTLER =
  'Every move has a gentler option, and you can skip any move at any time. The sun still rises.';
/** Notice lines in the order they are shown. */
export const NOTICE_LINES: ReadonlyArray<string> = Object.freeze([
  NOTICE_SAFETY,
  NOTICE_PRIVACY,
  NOTICE_STREAK,
  NOTICE_GENTLER,
]);
/** Verbatim, requirement 2.5. */
export const NOTICE_BUTTON = 'I understand';

// ---------------------------------------------------------- Mode choice

/** Composed. */
export const MODE_CHOICE_HEADLINE = 'How would you like to play?';
/** Verbatim, requirement 3.1. */
export const PLAY_WITH_CAMERA = 'Play with camera';
/** Verbatim, requirement 3.1. */
export const PLAY_WITH_KEYBOARD = 'Play with keyboard';
/** Verbatim, requirement 4.2. */
export const OFFER_CAMERA_DENIED = 'No camera access. You can still play with the keyboard.';
/** Verbatim, requirement 4.3. */
export const OFFER_CAMERA_COULD_NOT_START =
  'The camera could not start. You can still play with the keyboard.';
/** Verbatim, requirement 6.4. */
export const OFFER_CALIBRATION_FAILED =
  'We could not see your starting position. You can still play with the keyboard.';

export type KeyboardOfferReason =
  | 'camera-denied'
  | 'model-load-failed'
  | 'calibration-failed'
  | 'camera-lost';

/**
 * The line shown with the keyboard offer. A camera lost before the routine
 * uses the requirement 4.8 line (requirement 4.11).
 */
export function keyboardOfferLine(reason: KeyboardOfferReason): string {
  switch (reason) {
    case 'camera-denied':
      return OFFER_CAMERA_DENIED;
    case 'calibration-failed':
      return OFFER_CALIBRATION_FAILED;
    case 'camera-lost':
      return HINT_CAMERA_STOPPED;
    case 'model-load-failed':
      return OFFER_CAMERA_COULD_NOT_START;
  }
}

// --------------------------------------------- Camera setup and framing

/** Composed. */
export const CAMERA_SETUP_HEADLINE = 'Camera';
/** Verbatim, requirement 4.10. */
export const CAMERA_STARTING = 'Starting the camera...';
/** Verbatim, requirement 4.14 (text given by the user). Shown below CAMERA_STARTING. */
export const CAMERA_LOADING_NOTE = 'Loading the pose tracker. The first time can take a minute.';
/** Composed. Headline of the framing and calibrating screens. */
export const FRAMING_HEADLINE = 'Find your spot';
/** Composed. The product brief says to stand about 2 m from the camera. */
export const FRAMING_LINE = 'Stand about 2 m from the screen so your whole body is in view.';
/** Verbatim, requirement 6.1. */
export const CALIBRATING_LINE = 'Stand still with your arms at your sides.';
/** Verbatim, requirement 10.6. */
export const GET_READY_LINE = 'Get ready: stand still, arms at your sides';

// ---------------------------------------------------------------- Hints

/** Verbatim, requirement 14 and the design hint table. */
export const HINT_TEXTS: Readonly<Record<GuidanceKind, string>> = Object.freeze({
  'body-not-in-view': 'Step back so your whole body is in view.',
  'too-close': 'A little further from the camera helps.',
  'low-visibility': 'More light would help the camera see you.',
  'keep-feet-grounded': 'Please keep both feet on the floor. No jumping.',
  'foot-near-knee': 'Rest your foot on your calf or inner thigh, not your knee.',
});

/** Verbatim, requirement 11.4. */
export const HINT_LAST_POSITION =
  'Using your last position. Stand where you started for best results.';
/** Verbatim, requirement 4.8. */
export const HINT_CAMERA_STOPPED = 'The camera stopped. You can keep going with the keyboard.';

// ------------------------------------------------------------ Intro card

/** Verbatim, requirement 10.4 and the design. */
export const READY_LABEL = "I'm ready";
/** Verbatim, requirement 10.8. */
export const GENTLER_LABEL = 'Gentler';
/** Verbatim, requirement 8.8 (was 'Use a chair or wall'; shorter so four buttons fit one row). */
export const SUPPORT_TOGGLE_LABEL = 'Chair or wall';
/** Composed. The label of the Skip control on a Move, in the Skip_Offer (requirement 10.8) and in Breath. */
export const SKIP_LABEL = 'Skip';

/** Verbatim format, requirement 10.1. N is whole seconds. */
export function introCountdownLabel(seconds: number): string {
  return `Starting in ${seconds} s`;
}

export interface IntroText {
  /** Name shown as the card headline. From the design intro table. */
  readonly displayName: string;
  /** Verbatim from the design intro table. */
  readonly instruction: string;
  /** Verbatim from the design intro table. */
  readonly gentler: string;
}

/**
 * The nine intro cards, verbatim from the design intro card text table. The
 * gentler lines have no skip tail (requirement 9, criteria 11 and 12); the
 * sentence "The sun still rises." is in the notice (requirement 2.4).
 */
export const INTRO_TEXTS: Readonly<Record<MoveId, IntroText>> = Object.freeze({
  'gaja-vadivu': {
    displayName: 'Gaja vadivu (elephant squat)',
    instruction:
      'Clasp your hands and reach straight forward at shoulder height. Bend both knees into a squat, then stand tall again. Keep your arms the same on every rep.',
    gentler: 'Do fewer: 3 instead of 5.',
  },
  'ashva-vadivu': {
    displayName: 'Ashva vadivu (horse lunge)',
    instruction:
      'Step forward into a short lunge: bend the front knee and keep the back leg long and nearly straight, then step back. Left foot forward first, then right.',
    gentler: 'Do fewer: 1 on each side instead of 2. Rest a hand on a chair back for balance if you like.',
  },
  'kalari-leg-swing': {
    displayName: 'Gentle Kalari leg swing',
    instruction:
      'Keep the leg straight and swing it forward to about knee height, then lower it. Left, then right.',
    gentler: 'Do fewer: 1 on each side instead of 2. Rest a hand on a wall or chair for balance if you like.',
  },
  'side-dodge': {
    displayName: 'Side dodge',
    instruction:
      'Step to one side so your hips and shoulders both move, then come back to the same spot.',
    gentler: 'Do fewer: 1 each way instead of 2.',
  },
  pranamasana: {
    displayName: 'Pranamasana (prayer pose)',
    instruction: 'Bring your palms together at your chest with your elbows bent, and hold. Breathe easily.',
    gentler: 'Hold for 5 seconds instead of 10.',
  },
  'hasta-uttanasana': {
    displayName: 'Hasta Uttanasana (raised arms pose)',
    instruction: 'Reach both arms straight up overhead with your elbows straight, and hold.',
    gentler: 'Hold for 5 seconds instead of 10.',
  },
  'standing-forward-bend': {
    displayName: 'Standing forward bend',
    instruction:
      'Fold forward until your hands reach your knees or lower; bend your knees as much as you like.',
    gentler: 'Hold for 5 seconds instead of 10.',
  },
  'virabhadrasana-ii': {
    displayName: 'Virabhadrasana II (warrior II)',
    instruction:
      'Step your feet wide and bend your front knee, keeping the back leg straight. Hold your arms straight out to the sides at shoulder height. Left knee forward first, then right.',
    gentler: 'Hold for 5 seconds instead of 10. Use a chair or wall for balance if you like.',
  },
  vrikshasana: {
    displayName: 'Vrikshasana (tree pose)',
    instruction:
      'Rest the sole of one foot on your standing calf or inner thigh, never on the knee. A wall or chair is fine for balance. Stand on your left leg first, then your right.',
    gentler: 'Rest your heel against your standing ankle with your toes on the floor. Hold for 5 seconds instead of 10, with a chair or wall for balance.',
  },
});

/**
 * The Move name without its bracketed gloss, for the compact steps
 * (requirement 12.9): "Gaja vadivu (elephant squat)" gives "Gaja vadivu".
 * A name with no " (" is returned unchanged.
 */
export function shortMoveName(displayName: string): string {
  const cut = displayName.indexOf(' (');
  return cut === -1 ? displayName : displayName.slice(0, cut);
}

/**
 * The target line of an intro card (requirement 9.17). The numbers come from
 * the routine table, so the card and the game cannot disagree.
 */
export function targetLine(move: MoveId, gentler: boolean): string {
  const item = routineItemFor(move);
  const t = targetsFor(move, gentler);
  if (t.kind === 'reps') {
    return t.perSideReps === undefined ? `${t.totalReps} reps` : `${t.perSideReps} on each side`;
  }
  const seconds = t.targetMs / 1000;
  return item.sides.length === 0
    ? `Hold ${seconds} seconds`
    : `Hold ${seconds} seconds, left then right`;
}

// ----------------------------------------------------------- Skip offer

/** Verbatim, requirement 10.8. */
export const OFFER_HEADLINE = 'No rush.';
/** Verbatim format, requirement 10.8. N is whole seconds. */
export function movingOnLabel(seconds: number): string {
  return `Moving on in ${seconds} s`;
}

// ------------------------------------------------------------------ HUD

/** Verbatim format, requirement 12.1: "3/5". The screen-reader text is `repSrText`. */
export function repCountText(done: number, target: number): string {
  return `${done}/${target}`;
}

/**
 * The one side line (requirement 12.8, D69, D74). With `perSide` (a sided rep
 * Move, raw counts) it is "Right side now (left 2, right 1)"; without it (a
 * sided hold) it is "Right side now".
 */
export function sidePromptLine(side: Side, perSide?: { readonly left: number; readonly right: number }): string {
  const name = side === 'left' ? 'Left' : 'Right';
  return perSide === undefined
    ? `${name} side now`
    : `${name} side now (left ${perSide.left}, right ${perSide.right})`;
}
/** Verbatim format, requirement 12.3: "7/10 s", whole seconds held against the target. */
export function holdFillText(heldMs: number, targetMs: number): string {
  return `${Math.floor(Math.max(0, heldMs) / 1000)}/${Math.round(targetMs / 1000)} s`;
}
/** Composed (R12.5). Screen-reader text of a rep count. */
export function repSrText(done: number, target: number): string {
  return `${done} of ${target} reps counted`;
}
/** Composed (R12.5). Screen-reader text of a hold fill. */
export function holdSrText(heldMs: number, targetMs: number): string {
  return `Held ${Math.floor(Math.max(0, heldMs) / 1000)} of ${Math.round(targetMs / 1000)} seconds`;
}

// --------------------------------------------------------------- Breath

/** Composed (R17.2). Whole seconds left in Breath. */
export function breathLeftLabel(seconds: number): string {
  return `${seconds} s left`;
}
/** Verbatim, requirement 17.7. */
export const BREATH_HEADLINE = 'Breathe';
/** Verbatim, requirement 17.7. */
export const BREATH_LINE = 'Breathe in slowly as the lamp grows. Breathe out as it softens.';

// ----------------------------------------------------------------- Dawn

/**
 * Verbatim, haunted-ui-and-audio requirement 6.4. One line per ghost, spoken
 * by the ghost about itself, shown when it is banished (in the routine or at
 * dawn, requirement 15.4: the same Captions are reused). At most 36 characters.
 */
export const GHOST_FLEE_CAPTIONS: Readonly<Record<'yakshi' | 'odiyan' | 'chathan', string>> = Object.freeze({
  yakshi: "Sunrise? My hair isn't ready!",
  odiyan: "Fine! I'll come back as a goat.",
  chathan: 'You win. I hid your slippers.',
});

/** Verbatim, requirement 18.1. */
export const DAWN_HEADLINE = 'Dawn has come to the tharavad';
/** Verbatim, requirement 18.1. */
export const DAWN_COME_BACK = 'Come back tomorrow';
/** Verbatim, requirement 18.1. */
export const CONTINUE_LABEL = 'Continue';
/** Verbatim, haunted-story requirement 6.5. Every ghost was banished. */
export const DAWN_ALL_BANISHED = 'First light. All three are gone. The tharavad is yours again.';
/** Verbatim, haunted-story requirement 6.5. No ghost was banished. */
export const DAWN_NONE_BANISHED = 'First light. They slipped into the trees, until tomorrow night.';
/** Verbatim, haunted-story requirement 6.5. Some ghosts were banished, some escaped. Names are already joined. */
export function dawnResultMixed(banishedNames: string, escapedNames: string): string {
  return `First light. ${banishedNames} fled. ${escapedNames} slipped into the trees, until tomorrow night.`;
}
/** Verbatim, haunted-story requirement 6.1 and the Glossary. Shown for every escaped ghost, not spoken. */
export const ESCAPE_CAPTION = 'Tomorrow night, then.';
/** Verbatim, haunted-story requirement 6.4. The Ghost_Portrait labels, carried by text and not by colour. */
export const DAWN_PORTRAIT_LABEL: Readonly<Record<'banished' | 'escaped', string>> = Object.freeze({
  banished: 'Banished',
  escaped: 'Slipped away',
});
/** Verbatim format, requirement 18.1: "Streak: 1 day", "Streak: 2 days". */
export function streakLine(days: number): string {
  return days === 1 ? `Streak: ${days} day` : `Streak: ${days} days`;
}

// --------------------------------------------------------- Spoken lines

/**
 * Composed, player-feedback Requirement 3. Every spoken line is at most 15
 * words. Hints are spoken with the same text that is shown (`HINT_TEXTS`).
 */
export const SPEECH_FRAMING = 'Step back until your whole body is in view.';
export const SPEECH_CALIBRATING = 'Stand still, arms at your sides.';
export const SPEECH_GET_READY = 'Get ready.';
/** "Next: Gaja vadivu." The name is the short Move name, without its gloss. */
export function speechNextMove(displayName: string): string {
  return `Next: ${shortMoveName(displayName)}.`;
}
/** One short how-to line per Move, from the intro instruction lines. */
export const SPEECH_HOW_TO: Readonly<Record<MoveId, string>> = Object.freeze({
  'gaja-vadivu': 'Clasp your hands forward, bend both knees, then stand tall.',
  'ashva-vadivu': 'Step forward into a short lunge, then step back. Left foot first.',
  'kalari-leg-swing': 'Swing one straight leg forward to knee height, then lower it.',
  'side-dodge': 'Step to one side, then come back to the same spot.',
  pranamasana: 'Palms together at your chest. Hold, and breathe easily.',
  'hasta-uttanasana': 'Reach both arms straight up overhead, and hold.',
  'standing-forward-bend': 'Fold forward slowly and bend your knees as much as you like.',
  'virabhadrasana-ii': 'Step wide, bend the front knee, arms out wide. A wall or chair is fine.',
  vrikshasana: 'Foot on calf or inner thigh, never the knee. A wall or chair is fine.',
});
/** Count words; index 0 is the first rep. Enough for the largest rep target. */
export const SPEECH_COUNT_WORDS: ReadonlyArray<string> = Object.freeze([
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
]);
export const SPEECH_HOLD_START = 'Hold.';
export const SPEECH_HOLD_END = 'Done.';
export const SPEECH_SIDE_RIGHT = 'Now the right side.';
export const SPEECH_SIDE_LEFT = 'Now the left side.';
export const SPEECH_SKIP_OFFER = 'No rush. Moving on soon.';
export const SPEECH_BREATHE_IN = 'Breathe in.';
export const SPEECH_BREATHE_OUT = 'Breathe out.';
/** Verbatim, haunted-story Glossary (Lean_Line). Spoken once per move at most when the ghost starts to lean in. */
export const LEAN_LINE_SHE = "She's coming closer. Keep moving.";
export const LEAN_LINE_HE = "He's coming closer. Keep moving.";
/** The Lean_Line of each ghost: Yakshi is "She", Odiyan and Chathan share the "He" line. */
export const LEAN_LINE: Readonly<Record<'yakshi' | 'odiyan' | 'chathan', string>> = Object.freeze({
  yakshi: LEAN_LINE_SHE,
  odiyan: LEAN_LINE_HE,
  chathan: LEAN_LINE_HE,
});

/** Verbatim, haunted-story requirement 3.1. Spoken once when the routine enters the yoga phase. At most 15 words. */
export const PHASE_YOGA_LINE = 'They are weakening. Now raise the sun.';
/** Verbatim, haunted-story requirement 3.2. Spoken once when the routine enters the breath phase. At most 15 words. */
export const PHASE_BREATH_LINE = 'Breathe with the lamp. First light is coming.';

// ----------------------------------------------------------- Form meter

/** Composed, player-feedback Requirement 4.3. Shown in gold when a hold pose is right. A plain statement, no praise or grade. */
export const METER_IN_POSITION = 'In position';
/** Composed, player-feedback Requirement 4.3. Shown in the plain colour otherwise. An invitation to move, not a fault. */
export const METER_ADJUST = 'Adjust';
/** Verbatim, player-feedback Requirement 4.5. The Lunge_Hint, shown and spoken when the other knee is also bent. */
export const LUNGE_HINT = 'Keep your back leg long.';

// ----------------------------------------------------------- Story opening

/**
 * Verbatim, haunted-story requirement 2.1. The seven Story_Lines, in order.
 * The Skip and Stop controls of the opening reuse SKIP_LABEL and STOP_LABEL.
 */
export const STORY_LINE_1 = 'Every night, when the last lamp in the tharavad goes out, they come back.';
export const STORY_LINE_2 = 'Yakshi, who waits in the pala tree, combing her long hair.';
export const STORY_LINE_3 = 'Odiyan, who can become any animal in the dark.';
export const STORY_LINE_4 = 'And Chathan, who hides your things and laughs about it.';
export const STORY_LINE_5 = 'They fear only one thing: the morning sun.';
export const STORY_LINE_6 = 'This morning, the sun needs your help.';
export const STORY_LINE_7 =
  'Stand up. Use the old Kalari stances. Raise the sun before they reach you.';

/** The Story_Lines in order; index 0 is line 1. */
export const STORY_LINES: ReadonlyArray<string> = Object.freeze([
  STORY_LINE_1,
  STORY_LINE_2,
  STORY_LINE_3,
  STORY_LINE_4,
  STORY_LINE_5,
  STORY_LINE_6,
  STORY_LINE_7,
]);
