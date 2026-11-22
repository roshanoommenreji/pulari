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
- Self-host the MediaPipe WASM files and the Pose Landmarker `.task` model under `public/mediapipe/`. No CDN.
- No third-party network requests. The game makes no network calls beyond loading its own static files, including the self-hosted model.
- Pin exact dependency versions (no `^` or `~`) once packages are installed.
- Text files are UTF-8 without a BOM. Create and edit files with Kiro's file tools, never with PowerShell Set-Content, Out-File or Add-Content: Windows PowerShell 5.1 adds a BOM, and a BOM made Kiro reject .kiro/hooks/log-spec-task.json as invalid JSON.

Before writing code against Vite, Vitest, fast-check, ESLint or @mediapipe/tasks-vision, check the API for the pinned version with the Context7 MCP server.
