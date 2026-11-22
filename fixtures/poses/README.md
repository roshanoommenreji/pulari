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
| `expected` | `{kind:"reps", count}`, `{kind:"hold", result:"complete"\|"broken", completeCount, brokenCount}` or `{kind:"guidance", events:[{kind}]}`. |
| `replay` | Optional. `supportAid`, `side` and `targetMs` passed to `startHold`. |
| `notes` | Optional text. |
| `neutralSegmentEnd` | Index of the first move frame, a whole number from 1 to the frame count. Frames before it are the neutral segment used for calibration. |
| `frames` | Ordered list. `t` is the timestamp in ms, `w` and `h` the image size in pixels, `image` 33 landmarks `[x, y, z, visibility]` (normalised, unmirrored), `world` an optional 33 landmarks in metres. |

## Layout and rounding

- `serializeFixture` writes one frame per line with no spaces inside it, and every other field on its own line. Keys are in a fixed order and lines end in `\n`. The same fixture always gives the same text, and a changed frame shows as one changed line in `git diff`.
- Landmark values (x, y, z, visibility) are rounded to 5 decimals. Timestamps are rounded to 3 decimals. Parsing the output and serializing it again gives the same text.
- `parseFixture` uses plain `JSON.parse`, so hand-written or pretty-printed files also load.

## Errors

`parseFixture` never throws. It returns `{ok:false, error:{field, message}}` for bad JSON (`field` is `$`), a missing or invalid field, a frame without 33 image landmarks, an invalid image size, or a `neutralSegmentEnd` that is missing, not a whole number, or outside 1 to the frame count.
