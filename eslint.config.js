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

export default defineConfig([
  globalIgnores([
    "node_modules/",
    "dist/",
    "coverage/",
    "public/",
    "fixtures/video/",
    ".kiro/",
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
    // Thresholds live here, so literal numbers are the point of this file.
    files: ["src/detector/config.ts"],
    rules: {
      "@typescript-eslint/no-magic-numbers": "off",
    },
  },
]);
