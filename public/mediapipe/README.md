# MediaPipe assets

Everything the game needs for pose tracking is served from this folder. The game makes no CDN or other third-party requests at runtime.

## Model: `pose_landmarker_full.task`

- Committed to the repository.
- Source (official MediaPipe model storage, float16, latest):
  https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task
- Model documentation: https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker
- Licence: Apache License 2.0 (MediaPipe and its published models).
- Size: 9,398,198 bytes.
- SHA-256: `4EAA5EB7A98365221087693FCC286334CF0858E2EB6E15B506AA4A7ECDCEC4AD`

The download was a one-time developer step. It is not part of the build or of the running game.

To refresh the model, download it again from the URL above, replace the file, and update the size and SHA-256 here.

## WASM files: `wasm/`

- Not committed. `public/mediapipe/wasm/` is listed in `.gitignore`.
- Copied from the pinned `@mediapipe/tasks-vision` package by `scripts/copy-mediapipe-wasm.mjs`, which the `predev` and `prebuild` scripts run.
- Licence: Apache License 2.0 (same as the package).
