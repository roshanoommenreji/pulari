---
inclusion: always
---

# Structure

| Path | Purpose |
|---|---|
| `src/detector/` | Pure TypeScript move detection. No DOM, Phaser or MediaPipe imports, so it can be tested with fixtures. |
| `src/pose/` | MediaPipe adapter. |
| `src/game/` | Phaser scenes. |
| `src/ui/` | HTML overlays. |
| `fixtures/poses/*.json` | Recorded landmark fixtures. Committed. |
| `fixtures/video/` | Raw recordings. Git-ignored. |
| `docs/kiro-log.md` | Running log of how Kiro was used. |

## Rules

- `src/detector/` must not import from `src/pose/`, `src/game/` or `src/ui/`, or from the DOM, Phaser or MediaPipe.
- Add a log entry to `docs/kiro-log.md` for each significant step done with Kiro.
- Make sure `fixtures/video/` is listed in `.gitignore`.
- Never add `.kiro/` or anything under it to `.gitignore`.
