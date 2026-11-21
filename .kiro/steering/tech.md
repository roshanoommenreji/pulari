---
inclusion: always
---

# Tech

- Vite + TypeScript (strict mode) + Phaser 3
- `@mediapipe/tasks-vision` Pose Landmarker (33 landmarks), running in the browser
- Vitest for tests, ESLint for linting
- Static site on GitHub Pages. It is served over HTTPS, which the webcam requires.

## Constraints

- No backend.
- No analytics.
- No network calls except loading the pose model.
- Pin exact dependency versions (no `^` or `~`) once packages are installed.
