---
inclusion: always
---
# Workflow

Kiro reviews and commits its own work. There is no outside reviewer.

## Before every commit

1. Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. Commit only if all four pass. Put the test counts in the commit message.
2. Spec first. A change in behaviour, a threshold or the fixture format is written into `requirements.md` or `design.md`, with the reason, before the code.
3. Never edit a fixture's expected values to make a test pass. A fixture's labels describe what the person really did. If a fixture fails, the detector or a threshold is wrong, or the take is discarded. Never commit a failing fixture.
4. A threshold changes only with a measured reason (the values seen on a real recording), recorded in `design.md`.
5. `src/detector/` stays pure: no DOM, Phaser, MediaPipe, network or storage.
6. No network calls anywhere except loading our own MediaPipe files.
7. No BOM in any file. Hook JSON with a BOM is rejected.
8. No private details in any file: no personal email, no local paths such as `C:\Users\...`, no Jira or Atlassian links, no account IDs, no person's name in fixture notes.
9. Never commit `fixtures/video/`, `.vitest/`, `.playwright-mcp/`, `dist/`, `node_modules/` or `.env`. Check `git status` before committing and stage only intended files.
10. Never add `.kiro/` or anything under it to `.gitignore`.
11. In-game text follows `culture.md` and `safety.md`: correct move names, no shame for missed reps, a gentler option offered.

## Committing

12. Use the repo's configured git identity. Never change git config. One commit per finished task or checkpoint, with a summary line, a short list of what changed, and the test counts.
13. Push to `origin main`, then check CI with `gh run watch` and report the result. If CI fails, fix it before starting the next task.

## Self-review at each spec stop

14. Before asking for approval of `requirements.md` or `design.md`, run Analyze Requirements and list anything ambiguous, any requirement without a test, and anything that conflicts with the steering files.
15. At each checkpoint, report what changed, the test results, CI status, risks, and any decision needed. Do not decide scope or thresholds alone.