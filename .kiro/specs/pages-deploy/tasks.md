# Implementation Plan: pages-deploy

## Overview

Tests and README first, so the repo stays green. Then the deploy job is written but not pushed. Pages is enabled after the user approves the `gh api` command, so the first deploy run succeeds. Then one commit and push, then the live check.

## Tasks

- [x] 1. Add the subpath build test and the README Play link
  - [x] 1.1 Write `tests/build/subpath.test.ts`
    - Build into a temp dir (run `prebuild` first), serve it under `/pulari/` with `node:http`, remove the temp dir in `afterAll`.
    - Request `/pulari/`, the scripts and stylesheets linked from `index.html`, every file under `mediapipe/` (HEAD for the `.task` model) and the art files. Read the art list from `public/art/` and also assert it is exactly 10, so a change is noticed.
    - Collect all failures and fail with every non-200 file named.
    - Assert the built JS and CSS contain no absolute `/mediapipe` or `/art` paths.
    - Assert `vite.config.ts` still contains `base: './'`.
    - Node built-ins only, no new dependency.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_

  - [x] 1.2 Add the Play link to `README.md` and write `tests/hygiene/readme.test.ts`
    - Put `[Play](https://roshanoommenreji.github.io/pulari/)` before any other heading or paragraph.
    - The test checks the first non-empty lines of `README.md` for a "Play" link to the Live_URL.
    - _Requirements: 5.1_

- [x] 2. Add the deploy job to `.github/workflows/ci.yml` (do not push)
  - Before writing, re-verify each Pages action version with `gh api repos/<action>/releases/latest` (expected: configure-pages v6.0.0, upload-pages-artifact v5.0.0, deploy-pages v5.0.1). Pin to major tags (`@v6`, `@v5`, `@v5`). If a major differs, update the spec first.
  - Append the `deploy` job from the design: `needs: verify`, `if` push to main only, `github-pages` environment, `pages` concurrency group with `cancel-in-progress: false`, job permissions `contents: read`, `pages: write`, `id-token: write`.
  - Steps: checkout, setup-node (24, npm cache), `actions/configure-pages@v6`, `npm ci`, `npm run build`, `actions/upload-pages-artifact@v5` (path `dist`), `actions/deploy-pages@v5`.
  - Leave `verify` and the workflow-level `contents: read` unchanged. Add no other permission, analytics or network call.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 6.1_

- [x] 3. Enable Pages with approval (stop for the user)
  - Show the user this exact command and STOP until the user approves it: `gh api --method POST repos/roshanoommenreji/pulari/pages -f build_type=workflow`
  - After approval, run it. If it fails because Pages already exists, show the same command with `--method PUT` and stop for approval again.
  - On any other error, report the output and change no other setting.
  - Confirm with `gh api repos/roshanoommenreji/pulari/pages` that `build_type` is `workflow`.
  - Do this before the push in task 4, so the first deploy run succeeds.
  - _Requirements: 3.1, 3.2, 3.3_

- [-] 4. Checkpoint: four checks, commit, push, watch CI
  - Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. Commit only if all four pass.
  - Run `git status`. Stage only the files of Requirement 6.1 that exist at this time: `ci.yml`, `tests/build/subpath.test.ts`, `tests/hygiene/readme.test.ts`, `README.md` and the spec files. The kiro-log entry is committed in 5.2. Do not stage `dist/`, `.vitest/` or `node_modules/`.
  - Confirm no new dependency: `git diff` of `package.json` and `package-lock.json` is empty, and `tests/hygiene/deps.test.ts` passes.
  - Confirm `index.html` is unchanged: `git diff --stat HEAD -- index.html` is empty.
  - Confirm no BOM, personal email, local path or account ID: `tests/hygiene/files.test.ts` passes.
  - Make one commit with a summary line, a short list of changes and the test counts.
  - Push to `origin main`, then run `gh run watch` and confirm that both `verify` and `deploy` are green.
  - If `deploy` fails because Pages was not enabled, enable it (task 3), then re-run the failed job. Do not start task 5 until both jobs are green.
  - Report what changed, test results, CI status, risks and any decision needed.
  - _Requirements: 1.2, 1.4, 2.7, 6.1, 6.2, 6.3, 6.4_

- [ ] 5. Live check and log entry
  - [~] 5.1 Run the Live_Check with headless Chrome against `https://roshanoommenreji.github.io/pulari/`
    - Confirm the page loads and the CSP meta tag is in the served DOM.
    - Confirm the 10 art files and every file under `mediapipe/` return 200 (HEAD for the `.task` model).
    - Run Chrome with `--log-net-log` for the page load and a keyboard-mode run. List the requested URLs and confirm every one is on `roshanoommenreji.github.io`.
    - Start once a deploy job run for the pushed commit is green (a re-run after enabling Pages counts).
    - Confirm keyboard mode reaches the first Intro_Card (the Gaja vadivu card) after passing the "Not medical advice. Stop if anything hurts." notice and the privacy notice by their normal on-screen buttons or keys. Use the CDP fallback from the design with a throwaway script under `.vitest/`. If it cannot be driven, report that and ask the user to check it by hand.
    - Add no npm dependency. Report the Live_URL and the result of each item.
    - Commit nothing, unless a fix is needed. In that case: write the change into the spec first, run the four checks, commit with test counts, push, and watch CI. Then re-run the full Live_Check to confirm the fix and that no new issue appeared, before moving on.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 6.2_

  - [~] 5.2 Add the `docs/kiro-log.md` entry for this feature
    - Record the deploy job, the subpath test, the approved Pages command and the Live_Check result.
    - Commit it with the four checks, test counts, push and CI watch, following the workflow rules.
    - _Requirements: 6.1, 6.3_

## Notes

- No optional tasks. Every task is needed.
- The Pages_Command is never run without the user's approval.
- Property 1 (every built asset resolves under `/pulari/`) is covered by task 1.1.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] },
    { "id": 4, "tasks": ["5.1"] },
    { "id": 5, "tasks": ["5.2"] }
  ]
}
```
