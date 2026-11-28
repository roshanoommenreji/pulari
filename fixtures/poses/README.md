# Pose fixtures

Each `*.json` file here is a recorded sequence of body landmarks. The detector tests replay them to check rep counts, holds and guidance. The code is in `src/detector/fixture.ts`.

## Privacy rule

A fixture holds landmark numbers only. It has no video, no image data, and no field for a name or identity. Do not add one. Raw recordings go in `fixtures/video/`, which is git-ignored and never committed.

## Format (version 1)

```json
{
  "formatVersion": 1,
  "moveId": "gaja-vadivu",
  "playMode": "standing",
  "expected": {"kind":"reps","count":5},
  "replay": {"supportAid":false,"side":"left","targetMs":10000},
  "notes": "optional text",
  "neutralSegmentEnd": 61,
  "frames": [
    {"t":0,"w":640,"h":480,"image":[[0.51234,0.20111,-0.1,0.99], ...33 entries],"world":[...33 entries, optional]}
  ]
}
```

| Field | Meaning |
|---|---|
| `formatVersion` | Always `1`. |
| `moveId` | One of the nine Move_Ids. |
| `playMode` | `standing` or `seated`. |
| `expected` | `{kind:"reps", count, perSide?}`, `{kind:"hold", result:"complete"\|"broken", completeCount, brokenCount}` or `{kind:"guidance", events:[{kind}]}`. |
| `expected.perSide` | Optional, on `reps` only (ashva-vadivu, kalari-leg-swing, side-dodge). `{"left":n,"right":n}`, whole numbers from 0 whose sum equals `count`. For side-dodge the side is the direction. |
| `replay` | Optional, for hold moves. Passed to `startHold`. Each key is written only when set: `side` (`"left"` or `"right"`, sided holds), `supportAid` (boolean, balance poses) and `targetMs` (whole number of at least 1000). |
| `notes` | Optional free text, at most 500 characters. Omitted when empty. Not an identity field: never put a name in it. |
| `neutralSegmentEnd` | Index of the first move frame, a whole number from 1 to the frame count. Frames before it are the neutral segment used for calibration. |
| `frames` | Ordered list. `t` is the timestamp in ms, `w` and `h` the image size in pixels, `image` 33 landmarks `[x, y, z, visibility]` (normalised, unmirrored), `world` an optional 33 landmarks in metres. |

## Fixtures from stock video

A fixture may also come from a stock video clip whose licence allows editing (for example the Pexels licence). Record it through the recorder's "Use video file" source. Set `notes` to give the source as "Pexels video <id>", where `<id>` is the numeric id in the clip's URL. Never use a person's name. The raw clip stays in `fixtures/video/` (git-ignored) and is not committed. The fixture holds landmark numbers only.

For fixtures recorded in file mode, `neutralSegmentEnd` equals the number of held frames.

## Convention: a hold that must not start

A hold fixture with `completeCount` 0 and `brokenCount` 0 means no hold may start (for example a pranamasana take with crossed arms; put "crossed" in `notes`). The acceptance test then asserts zero `hold-progress`, `hold-complete` and `hold-broken` events. `result` is required by the format, so write `"broken"`; it is ignored for these fixtures.

## Layout and rounding

- `serializeFixture` writes one frame per line with no spaces inside it, and every other field on its own line. Keys are in a fixed order and lines end in `\n`. The same fixture always gives the same text, and a changed frame shows as one changed line in `git diff`.
- Landmark values (x, y, z, visibility) are rounded to 5 decimals. Timestamps are rounded to 3 decimals. Parsing the output and serializing it again gives the same text.
- `parseFixture` uses plain `JSON.parse`, so hand-written or pretty-printed files also load.

## Errors

`parseFixture` never throws. It returns `{ok:false, error:{field, message}}` for bad JSON (`field` is `$`), a missing or invalid field, a frame without 33 image landmarks, an invalid image size, a bad `replay.side`, `replay.supportAid` or `replay.targetMs`, an invalid `expected.perSide` (negative or fractional count, or a sum that differs from `count`), `notes` that are not text or are over 500 characters, or a `neutralSegmentEnd` that is missing, not a whole number, or outside 1 to the frame count.
