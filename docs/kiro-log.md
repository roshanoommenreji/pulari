# Kiro log

Running log of how Kiro was used to build Pulari.

## Entry 1: Steering files

Created the project steering files in `.kiro/steering/`: `product.md`, `tech.md`, `structure.md`, `safety.md`, `privacy.md` (all always included) and `culture.md` (auto-included for Kalaripayattu, yoga, Kathakali and Kerala folklore content). They set product scope, stack, folder boundaries, safety rules, cultural care and privacy rules before any code is written.

## Entry 2: Steering updates

Added Vrikshasana foot placement and chair-or-wall support for balance poses to `safety.md`. Added a rule to `structure.md` to never gitignore `.kiro/`. Changed `tech.md` to self-host the MediaPipe WASM files and Pose Landmarker model under `public/mediapipe/`, so the game makes no third-party network requests.

