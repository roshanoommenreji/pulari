import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const RESTRICTED_GLOBAL_NAMES = [
  // Network
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "Request",
  "Response",
  "Headers",
  "navigator",
  // Storage
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "caches",
  "document",
  "window",
];

const restrictedGlobals = RESTRICTED_GLOBAL_NAMES.map((name) => ({
  name,
  message: `src/detector/ is pure. "${name}" (network, storage or DOM) is not allowed here.`,
}));

const sessionRestrictedGlobals = RESTRICTED_GLOBAL_NAMES.map((name) => ({
  name,
  message: `src/session/ is pure. "${name}" (network, storage or DOM) is not allowed here. Inject it instead.`,
}));

// Kept in step with PURE_RENDER_MODULES in tests/lint/boundaries.test.ts.
const PURE_RENDER_MODULES = [
  "src/game/assets/storyMath.ts",
  "src/game/assets/sunLook.ts",
  "src/game/assets/sceneMath.ts",
  "src/game/assets/artUrl.ts",
  "src/game/effectsLevel.ts",
  "src/game/effectsGovernor.ts",
  "src/game/flashBudget.ts",
  "src/game/flashLimiter.ts",
  "src/game/cueFlashes.ts",
  "src/game/ghostMotion.ts",
  "src/game/stars.ts",
  "src/game/fireflies.ts",
  "src/game/lampMath.ts",
  "src/game/dawnMath.ts",
  "src/game/storyOpening.ts",
  "src/game/captionQueue.ts",
  "src/game/ghostReactions.ts",
  "src/game/cues.ts",
  "src/game/hash.ts",
  "src/game/audio/mix.ts",
  "src/game/audio/voices.ts",
  "src/game/audio/synth.ts",
  "src/game/figures.ts",
  "src/game/shadowLayout.ts",
  "src/game/shadowDraw.ts",
  "src/game/mirrorDraw.ts",
  "src/game/mirrorLayout.ts",
  "src/game/speechFor.ts",
  "src/game/formMeter.ts",
  "src/game/leanIn.ts",
  "src/game/moveOutcomes.ts",
  "src/game/ghostFates.ts",
  "src/ui/hudLayout.ts",
  "src/ui/layoutEstimate.ts",
  "src/ui/overlayLogic.ts",
  "src/ui/theme.ts",
];

const pureRenderGlobals = [
  ...RESTRICTED_GLOBAL_NAMES,
  "AudioContext",
  "webkitAudioContext",
  "OfflineAudioContext",
  "requestAnimationFrame",
].map((name) => ({
  name,
  message: `This module is pure. "${name}" (network, storage, DOM or Web Audio) is not allowed here. Inject it instead.`,
}));

export default defineConfig([
  globalIgnores([
    "node_modules/",
    "dist/",
    "coverage/",
    "public/",
    "fixtures/video/",
    ".kiro/",
    ".vitest/**",
  ]),
  {
    files: ["**/*.{js,mjs,cjs,ts,mts,cts}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
  },
  {
    // Node scripts run under Node, so console and process are defined.
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
      },
    },
  },
  {
    // Detector purity: no layer, engine or MediaPipe imports, no magic numbers,
    // no network or storage globals.
    files: ["src/detector/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "phaser", message: "src/detector/ must not import Phaser." },
          ],
          patterns: [
            {
              group: ["phaser/*", "@mediapipe/*"],
              message: "src/detector/ must not import Phaser or MediaPipe.",
            },
            {
              group: [
                "**/pose",
                "**/pose/**",
                "**/game",
                "**/game/**",
                "**/ui",
                "**/ui/**",
                "src/pose",
                "src/pose/**",
                "src/game",
                "src/game/**",
                "src/ui",
                "src/ui/**",
              ],
              message:
                "src/detector/ must not import from src/pose, src/game or src/ui.",
            },
          ],
        },
      ],
      "no-restricted-globals": ["error", ...restrictedGlobals],
      "no-magic-numbers": "off",
      "@typescript-eslint/no-magic-numbers": [
        "error",
        {
          ignore: [0, 1, 2, 180],
          ignoreArrayIndexes: true,
          ignoreEnums: true,
          ignoreNumericLiteralTypes: true,
          ignoreReadonlyClassProperties: true,
          ignoreTypeIndexes: true,
          // Named unit constants (`const MS_PER_SECOND = 1000`) are allowed.
          enforceConst: true,
        },
      ],
    },
  },
  {
    // Session purity: no DOM, Phaser, MediaPipe or other layer imports. Detector
    // imports must be type-only (checked by @typescript-eslint/no-restricted-imports).
    files: ["src/session/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "phaser", message: "src/session/ must not import Phaser." },
          ],
          patterns: [
            {
              group: ["phaser/*", "@mediapipe/*"],
              message: "src/session/ must not import Phaser or MediaPipe.",
            },
            {
              group: [
                "**/pose",
                "**/pose/**",
                "**/game",
                "**/game/**",
                "**/ui",
                "**/ui/**",
                "**/dev",
                "**/dev/**",
                "src/pose",
                "src/pose/**",
                "src/game",
                "src/game/**",
                "src/ui",
                "src/ui/**",
                "src/dev",
                "src/dev/**",
              ],
              message:
                "src/session/ must not import from src/pose, src/game, src/ui or src/dev.",
            },
          ],
        },
      ],
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "**/detector",
                "**/detector/**",
                "src/detector",
                "src/detector/**",
              ],
              allowTypeImports: true,
              message: "src/session/ may import from src/detector with import type only.",
            },
          ],
        },
      ],
      "no-restricted-globals": ["error", ...sessionRestrictedGlobals],
    },
  },
  {
    // The game layer may reach src/dev only through a guarded dynamic import().
    files: ["src/game/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/dev", "**/dev/**"],
              message:
                "src/game/ must not statically import src/dev. Use a dynamic import() behind import.meta.env.DEV.",
            },
          ],
        },
      ],
    },
  },
  {
    // The UI layer is a thin DOM layer over src/session.
    files: ["src/ui/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [{ name: "phaser", message: "src/ui/ must not import Phaser." }],
          patterns: [
            {
              group: [
                "phaser/*",
                "@mediapipe/*",
                "**/game",
                "**/game/**",
                "**/pose",
                "**/pose/**",
                "**/detector",
                "**/detector/**",
                "**/dev",
                "**/dev/**",
              ],
              message:
                "src/ui/ may import only from src/session. No Phaser, MediaPipe, src/game, src/pose, src/detector or src/dev.",
            },
          ],
        },
      ],
    },
  },
  {
    // Pure scene, audio and layout modules of haunted-ui-and-audio (design.md "pure"
    // lists). Not pure on purpose, so not listed: pulariScene, pulariGame, boot, the
    // *Host files, audioEngine, gestureHost, sessionController, streakStore, figureSvg,
    // overlayController, overlayStyles. Repeats the src/game dev rule (a later block
    // replaces an earlier no-restricted-imports setting).
    files: PURE_RENDER_MODULES.filter((p) => p.startsWith("src/game/")),
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "phaser", message: "Pure module: no Phaser." },
          ],
          patterns: [
            {
              group: ["phaser/*", "@mediapipe/*"],
              message: "Pure module: no Phaser or MediaPipe.",
            },
            {
              group: ["**/dev", "**/dev/**", "**/pose", "**/pose/**"],
              message: "Pure module: no src/dev or src/pose.",
            },
          ],
        },
      ],
      "no-restricted-globals": ["error", ...pureRenderGlobals],
    },
  },
  {
    // The same for the pure src/ui modules, which keep the src/ui import rule.
    files: PURE_RENDER_MODULES.filter((p) => p.startsWith("src/ui/")),
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [{ name: "phaser", message: "src/ui/ must not import Phaser." }],
          patterns: [
            {
              group: [
                "phaser/*",
                "@mediapipe/*",
                "**/game",
                "**/game/**",
                "**/pose",
                "**/pose/**",
                "**/detector",
                "**/detector/**",
                "**/dev",
                "**/dev/**",
              ],
              message:
                "src/ui/ may import only from src/session. No Phaser, MediaPipe, src/game, src/pose, src/detector or src/dev.",
            },
          ],
        },
      ],
      "no-restricted-globals": ["error", ...pureRenderGlobals],
    },
  },
  {
    // Thresholds live here, so literal numbers are the point of this file.
    files: ["src/detector/config.ts"],
    rules: {
      "@typescript-eslint/no-magic-numbers": "off",
    },
  },
]);
