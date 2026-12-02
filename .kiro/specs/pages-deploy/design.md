# Design Document

## Overview

A `deploy` job is added to `.github/workflows/ci.yml`. It publishes `dist/` to GitHub Pages at https://roshanoommenreji.github.io/pulari/ after `verify` passes on a push to main. A Vitest build test proves every asset resolves under `/pulari/`. A small hygiene test checks the README Play link. After the first deploy, the agent runs a headless Chrome Live_Check. No new dependency, no analytics, no custom domain, and `index.html` (including the CSP) is unchanged.

## Architecture

```
push to main -> verify (typecheck, lint, test, build) -> deploy (configure-pages, npm ci, build, upload, deploy-pages)
pull request -> verify only
```

### Decisions

| Decision | Choice | Reason |
|---|---|---|
| Build artifact | Rebuild in the deploy job with `npm ci` and `npm run build` | Requirement 1.5 puts all three Pages actions in the deploy job. `verify` stays identical for pull requests and never produces a Pages artifact there. The same commit and lockfile give the same output. The cost is one extra build, about a minute. `prebuild` copies the MediaPipe WASM, so the rebuilt `dist/` is complete. |
| Network check (R4.5) | Headless Chrome `--log-net-log=<file>` | No new dependency. See "Live_Check". |
| README Play link (R5) | `[unit]` hygiene test | Cheap, offline, catches a removed link. |
| Action versions | Major tags, like `ci.yml` | `ci.yml` pins `actions/checkout@v7` and `actions/setup-node@v7` by major tag, so the same style is used. tech.md's exact-version rule covers npm dependencies, not actions. |

The deploy job rebuilds from the same commit with `npm ci` and the same build command as `verify`, so the artifact matches the tested source, though it is a separate build and not the same output files.

### Action versions

Verified from each action's latest GitHub release, which is the source of truth. Context7's GitHub Pages docs still show older majors (configure-pages v5, upload-pages-artifact v4, deploy-pages v4), so they were not used. Task 2 re-verifies each version with `gh api repos/<action>/releases/latest` before writing the Workflow.

| Action | Release | Pinned as |
|---|---|---|
| `actions/configure-pages` | v6.0.0 | `@v6` |
| `actions/upload-pages-artifact` | v5.0.0 | `@v5` |
| `actions/deploy-pages` | v5.0.1 | `@v5` |

## Components and Interfaces

### Deploy job (`.github/workflows/ci.yml`)

Appended under `jobs:`. The workflow-level `permissions: contents: read` stays. `verify` is unchanged.

```yaml
  deploy:
    needs: verify
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    concurrency:
      group: pages
      cancel-in-progress: false
    steps:
      - name: Checkout
        uses: actions/checkout@v7

      - name: Set up Node
        uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm

      - name: Configure Pages
        uses: actions/configure-pages@v6

      - name: Install dependencies
        run: npm ci

      # `prebuild` copies the WASM files from the pinned @mediapipe/tasks-vision.
      - name: Build
        run: npm run build

      - name: Upload Pages artifact
        uses: actions/upload-pages-artifact@v5
        with:
          path: dist

      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v5
```

Covers R1.1 to R1.8. `needs: verify` skips the job when `verify` fails. The `if` skips it on pull requests and on non-main pushes. `cancel-in-progress: false` lets a running deploy finish.

### Subpath test (`tests/build/subpath.test.ts`)

Node built-ins only (`node:http`, `node:fs`, `node:child_process`, `node:os`).

1. `beforeAll` (long timeout): run `vite build --outDir <temp dir>` with `emptyOutDir` and `copyPublicDir` true, so `mediapipe/` and `art/` are present. `prebuild` has already copied the WASM into `public/mediapipe/`, so the test runs the `prebuild` script first. The temp dir is removed in `afterAll`. A build is only reused if an existing helper already provides one.
2. Start a `node:http` server on port 0. It strips the `/pulari/` prefix and serves files from the temp dir. Any other path returns 404. `/pulari/` maps to `index.html`. Paths are normalised and must stay inside the temp dir.
3. Collect the Asset_Set:
   - `/pulari/` itself.
   - Every `src` and `href` in `index.html` that points to a local script, stylesheet or other file, resolved against `/pulari/`.
   - Every file under `mediapipe/` in the build (the WASM files and the `.task` model).
   - The art files, listed from `public/art/` (not hard-coded). The test also asserts the count is exactly 10, so a changed art set is noticed.
4. Request each file. The `.task` model is large, so it gets a `HEAD` request (status and `content-length` only). All other files get `GET`. The test is not slow because the model body is never transferred.
5. Collect all failures and assert none, so one failure message names every file with a non-200 status (R2.5).
6. Path hygiene: read the built JS and CSS. Assert that no absolute root path such as `"/mediapipe`, `'/mediapipe`, `"/art` or `'/art` appears, and that asset URLs are built from `import.meta.env.BASE_URL` or a relative path (the built output contains the relative form, `./`).

A second small test in the same folder asserts `vite.config.ts` still contains `base: './'` (R2.1).

### README test (`tests/hygiene/readme.test.ts`)

Reads `README.md`, takes the first non-empty lines (the first heading and the lines before the second heading), and asserts one of them contains a Markdown link whose text includes "Play" and whose target is `https://roshanoommenreji.github.io/pulari/` (R5.1).

### Pages enablement (R3)

The task stops and shows this command, then waits for approval:

```
gh api --method POST repos/roshanoommenreji/pulari/pages -f build_type=workflow
```

If the call fails because Pages already exists, the agent shows the same command with `--method PUT` and waits for approval again:

```
gh api --method PUT repos/roshanoommenreji/pulari/pages -f build_type=workflow
```

Any other error is reported with its output, and no further setting is changed (R3.3).

### Live_Check (R4)

Run once, after a deploy job run for the pushed commit finishes green (`gh run watch`). If the first deploy fails because Pages was not enabled, enable it (Pages enablement above) and re-run the failed job with `gh run rerun <run-id> --failed`. The re-run that finishes green counts as the first deploy. Everything uses headless Chrome from the command line and Node built-ins.

1. **Page, CSP, assets (R4.2 to R4.4):** `chrome --headless --dump-dom <Live_URL>` shows the page loaded and the CSP meta tag is in the DOM. Node's built-in `fetch` requests the 10 art files and each file under `mediapipe/` (HEAD for the `.task` model), and each must return 200.
2. **Network origins (R4.5):** run headless Chrome with `--log-net-log=<file>` during the page load and during a keyboard-mode run to the first move. Parse the net log JSON and list every requested URL. Every URL must start with `https://roshanoommenreji.github.io`. Data and blob URLs are listed separately and are not network requests.
3. **Keyboard mode to first move (R4.6):** "first move" means the run reaches the first Intro_Card (the Gaja vadivu card) after passing the "Not medical advice. Stop if anything hurts." notice and the privacy notice by their normal on-screen buttons or keys. The page needs key presses, which `--dump-dom` cannot send. Order of attempts:
   1. A URL or start-screen path that starts keyboard mode without input, if the game already has one. No game change is made for this check.
   2. **Fallback:** a Chrome DevTools Protocol session. Start Chrome with `--headless --remote-debugging-port=<port> --log-net-log=<file>`, read the WebSocket URL from `http://127.0.0.1:<port>/json`, and drive it from a throwaway Node script under `.vitest/` using Node's built-in `WebSocket` and `fetch`. The script navigates, sends key events with `Input.dispatchKeyEvent`, and reads the DOM state with `Runtime.evaluate`. The script is never committed and no npm package is added.
   3. **If both fail:** the agent reports that keyboard play could not be driven from the command line and asks the user to check keyboard mode by hand on the Live_URL. The other items are still reported. The net-log origin check for the page load is still done.
4. **Report (R4.8, R4.9):** the agent reports the Live_URL and the result of each item. A failing item is fixed before the next task, and after the fix the full Live_Check is run again to confirm the fix and that no new issue appeared (R4.8).

## Data models

None. The only structured data is the net log JSON (Chrome's format, read-only) and the Asset_Set list built in the test.

## Error handling

| Case | Behaviour |
|---|---|
| An asset returns non-200 under `/pulari/` | The Subpath_Test fails and names every such file. |
| Build fails inside the Subpath_Test | `beforeAll` throws, and the build output appears in the failure message. |
| `verify` fails | `deploy` is skipped through `needs`. |
| Two pushes in quick succession | The `pages` group queues the second deploy and does not cancel the first. |
| `gh api` returns an error | Reported as is. No retry with other settings. |
| Chrome cannot be found | The agent reports it and asks the user for the Chrome path. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Every built asset resolves under /pulari/

For any file in the Asset_Set (the page, its linked scripts and stylesheets, every file under `mediapipe/`, every file under `art/`), a request to `/pulari/<path>` on the served build returns HTTP 200.

**Validates: Requirements 2.2, 2.3, 2.4, 2.5**

This is the only natural property. The remaining criteria are workflow wiring ([ci]), one-off commands ([manual]) or single-example checks, so they get example tests or a CI run and no property tests.

## Testing Strategy

- **Build test (example-based over the Asset_Set):** Property 1. Not a randomised test, because the input set is the fixed list of built files.
- **Unit tests:** `base: './'` in `vite.config.ts` (R2.1), the README Play link (R5.1). No new dependency (R2.7) is shown by the existing `tests/hygiene/deps.test.ts` plus an empty `git diff` of `package.json` and `package-lock.json` in task 4. R6.2 and R6.3 are shown by an empty `git diff --stat HEAD -- index.html` and the existing `tests/hygiene/files.test.ts` (BOM, private details).
- **CI:** R1.1 to R1.8 are checked by the workflow run itself. The first push to main shows `verify` then `deploy`. A pull request run shows `deploy` skipped.
- **Manual:** R3, R4 and R6, run by the agent as described above. Before each commit: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, then `git status` to confirm that `dist/` and `.vitest/` are not staged.
