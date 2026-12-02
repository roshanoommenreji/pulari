# Requirements Document

## Introduction

Pulari is deployed as a static site to GitHub Pages at https://roshanoommenreji.github.io/pulari/ (repository roshanoommenreji/pulari). A second job in the existing CI workflow publishes the built site after the verification job passes on a push to main. Because the site is served from the /pulari/ sub-path, a build test proves that every asset resolves there. After the first deploy, the live site is checked in headless Chrome. This spec adds no analytics, no custom domain and no other change.

Each acceptance criterion ends with its verification method: [build] build test, [unit] unit test, [ci] checked by the GitHub Actions run, [manual] checked by the agent from the command line.

## Glossary

- **Pages_Site**: The static site published to GitHub Pages from the dist/ build output.
- **Workflow**: The file .github/workflows/ci.yml.
- **Verify_Job**: The existing `verify` job in the Workflow (typecheck, lint, test, build).
- **Deploy_Job**: The new `deploy` job in the Workflow.
- **Subpath_Test**: A Vitest test that builds the site, serves dist/ under /pulari/ with a local static server written with Node built-ins only, and requests assets over HTTP.
- **Asset_Set**: index.html's script and stylesheet links, the files under mediapipe/ (the WASM files and the Pose Landmarker .task model), and the 10 art files under art/.
- **Live_URL**: https://roshanoommenreji.github.io/pulari/
- **Live_Check**: The post-deploy check of the Live_URL in headless Chrome run from the command line.
- **Pages_Command**: The `gh api` command that turns on GitHub Pages with build_type=workflow.
- **CSP_Meta**: The Content-Security-Policy meta tag in index.html.
- **Intro_Card**: The on-screen card that introduces a move before it starts. The first move is Gaja vadivu, so its card is the first Intro_Card.
- **README_Test**: The test file tests/hygiene/readme.test.ts, which checks the README.md Play link.

## Requirements

### Requirement 1: Deploy after tests pass

**User Story:** As a maintainer, I want the site deployed automatically after the tests pass, so that the live game always matches a verified commit on main.

#### Acceptance Criteria

1. THE Deploy_Job SHALL be defined in the Workflow as a second job named `deploy` with `needs: verify`. [ci]
2. WHEN a push to the main branch occurs, THE Workflow SHALL run the Deploy_Job after the Verify_Job succeeds. [ci]
3. WHEN a pull request event occurs, THE Workflow SHALL skip the Deploy_Job. [ci]
4. IF the Verify_Job fails, THEN THE Workflow SHALL skip the Deploy_Job. [ci]
5. THE Deploy_Job SHALL publish the dist/ build output using actions/configure-pages, actions/upload-pages-artifact and actions/deploy-pages, each pinned to a major tag (`@v6`, `@v5` and `@v5`), the same style as `actions/checkout@v7` and `actions/setup-node@v7` in the Workflow. The exact-version rule in tech.md covers npm dependencies, not actions. The versions were verified from each action's latest GitHub release (configure-pages v6.0.0, upload-pages-artifact v5.0.0, deploy-pages v5.0.1), and task 2 re-verifies them with `gh api repos/<action>/releases/latest` before writing the Workflow. [ci]
6. THE Deploy_Job SHALL use the `github-pages` environment and a concurrency group, so that two deploys do not run at the same time. [ci]
7. THE Deploy_Job SHALL request `pages: write` and `id-token: write`, and THE Workflow SHALL keep `contents: read` at workflow level with no other permission added to any job. [ci]
8. THE Deploy_Job SHALL add no analytics, no custom domain and no third-party network request. [ci]

### Requirement 2: Assets resolve under /pulari/

**User Story:** As a player, I want the game to load from the /pulari/ address, so that the live page works the same as the local build.

#### Acceptance Criteria

1. THE Pulari build configuration SHALL keep `base: './'` in vite.config.ts. [unit]
2. WHEN the Subpath_Test serves dist/ under /pulari/, THE Pages_Site SHALL return HTTP 200 for /pulari/ and for every script and stylesheet linked from index.html. [build]
3. WHEN the Subpath_Test serves dist/ under /pulari/, THE Pages_Site SHALL return HTTP 200 for each WASM file and the Pose Landmarker .task model under /pulari/mediapipe/. [build]
4. WHEN the Subpath_Test serves dist/ under /pulari/, THE Pages_Site SHALL return HTTP 200 for each of the 10 art files under /pulari/art/. [build]
5. IF any file in the Asset_Set returns a status other than 200, THEN THE Subpath_Test SHALL fail and name the file. [build]
6. THE Subpath_Test SHALL run as part of `npm test`. [unit]
7. THE change set SHALL add no npm dependency, as shown by the existing tests/hygiene/deps.test.ts passing and by an empty `git diff` of package.json and package-lock.json. [unit]

### Requirement 3: Approved Pages enablement

**User Story:** As a maintainer, I want to approve the command that enables Pages, so that no repository setting changes without my consent.

#### Acceptance Criteria

1. BEFORE running the Pages_Command, THE agent SHALL show the full command to the user and wait for approval. [manual]
2. WHEN the user approves, THE agent SHALL run the Pages_Command with build_type=workflow against roshanoommenreji/pulari. [manual]
3. IF the Pages_Command fails, THEN THE agent SHALL report the error output to the user and make no further repository setting change. [manual]

### Requirement 4: Live check after first deploy

**User Story:** As a maintainer, I want the live site checked after the first deploy, so that I know it works for players.

#### Acceptance Criteria

1. WHEN a Deploy_Job run for the pushed commit finishes green for the first time (including a re-run after Pages is enabled), THE agent SHALL run the Live_Check against the Live_URL. [manual]
2. THE Live_Check SHALL confirm that the Live_URL page loads. [manual]
3. THE Live_Check SHALL confirm that each of the 10 art files and each file under mediapipe/ returns HTTP 200 on the Live_URL. [manual]
4. THE Live_Check SHALL confirm that the CSP_Meta is present in the served page. [manual]
5. THE Live_Check SHALL confirm that every network request made while the page loads and while keyboard mode plays goes to the roshanoommenreji.github.io origin, by listing the requested URLs from the headless Chrome run. [manual]
6. THE Live_Check SHALL confirm that a keyboard-mode run reaches the first Intro_Card (the Gaja vadivu card) after passing the "Not medical advice. Stop if anything hurts." notice and the privacy notice by their normal on-screen buttons or keys. [manual]
7. THE Live_Check SHALL use headless Chrome from the command line and add no npm dependency. [manual]
8. IF any Live_Check item fails, THEN THE agent SHALL report the failing item and fix it before starting the next task. AFTER a fix, THE agent SHALL re-run the full Live_Check to confirm that the fix works and that no new issue appeared, before starting the next task. [manual]
9. WHEN the Live_Check ends, THE agent SHALL report the Live_URL and the result of each item to the user. [manual]

### Requirement 5: README Play link

**User Story:** As a visitor to the repository, I want a Play link at the top of the README, so that I can open the game at once.

#### Acceptance Criteria

1. THE README.md SHALL contain a "Play" link to the Live_URL before any other heading or paragraph. [unit]

### Requirement 6: Minimal, private change set

**User Story:** As a maintainer, I want the change kept small and private, so that nothing unrelated or sensitive is committed.

#### Acceptance Criteria

1. THE change set SHALL contain all four of these categories and no other file: the Workflow, the Subpath_Test, the README.md Play link together with the README_Test, and the spec and log files for this feature. [manual]
2. THE change set SHALL leave index.html, including the CSP_Meta, unchanged, as shown by an empty `git diff --stat HEAD -- index.html`. [manual]
3. THE change set SHALL contain no BOM, no personal email, no local path and no account ID, as shown by the existing tests/hygiene/files.test.ts passing. [manual]
4. THE change set SHALL exclude dist/, .vitest/ and node_modules/. [manual]
