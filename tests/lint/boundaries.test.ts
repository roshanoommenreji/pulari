import { existsSync } from "node:fs";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Requirement 23.8: the ESLint boundaries are checked by linting sample text.

const eslint = new ESLint({ cwd: process.cwd() });

const BOUNDARY_RULES = new Set([
  "no-restricted-imports",
  "@typescript-eslint/no-restricted-imports",
  "no-restricted-globals",
]);

async function boundaryErrors(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? [])
    .filter((m) => m.ruleId !== null && BOUNDARY_RULES.has(m.ruleId))
    .map((m) => `${m.ruleId}: ${m.message}`);
}

describe("ESLint boundaries", () => {
  describe("src/session", () => {
    const file = "src/session/sample.ts";

    it.each([
      ["a DOM global", "export const x = document.title;\n"],
      ["localStorage", "export const x = localStorage.getItem('a');\n"],
      ["fetch", "export const x = fetch('/a');\n"],
      ["Phaser", "import Phaser from 'phaser';\nexport const x = Phaser;\n"],
      ["MediaPipe", "import { FilesetResolver } from '@mediapipe/tasks-vision';\nexport const x = FilesetResolver;\n"],
      ["src/game", "import { a } from '../game/scene';\nexport const x = a;\n"],
      ["src/ui", "import { a } from '../ui/overlay';\nexport const x = a;\n"],
      ["src/pose", "import { a } from '../pose/source';\nexport const x = a;\n"],
      ["src/dev", "import { a } from '../dev/replay';\nexport const x = a;\n"],
      ["a detector value import", "import { Detector } from '../detector';\nexport const x = Detector;\n"],
      ["a detector sub-path value import", "import { MOVES } from '../detector/moves/gajaVadivu';\nexport const x = MOVES;\n"],
    ])("rejects %s", async (_name, code) => {
      expect(await boundaryErrors(file, code)).not.toEqual([]);
    });

    it("allows a detector import type", async () => {
      const code = "import type { MoveId } from '../detector';\nexport type X = MoveId;\n";
      expect(await boundaryErrors(file, code)).toEqual([]);
    });

    it("allows an inline type-only detector import", async () => {
      const code = "import { type MoveId } from '../detector';\nexport type X = MoveId;\n";
      expect(await boundaryErrors(file, code)).toEqual([]);
    });
  });

  describe("src/ui", () => {
    const file = "src/ui/sample.ts";

    it.each([
      ["Phaser", "import Phaser from 'phaser';\nexport const x = Phaser;\n"],
      ["src/game", "import { a } from '../game/scene';\nexport const x = a;\n"],
      ["src/detector", "import type { MoveId } from '../detector';\nexport type X = MoveId;\n"],
    ])("rejects %s", async (_name, code) => {
      expect(await boundaryErrors(file, code)).not.toEqual([]);
    });

    it("allows src/session and DOM globals", async () => {
      const code = "import type { RenderState } from '../session/renderState';\nexport const x = document.title;\nexport type R = RenderState;\n";
      expect(await boundaryErrors(file, code)).toEqual([]);
    });
  });

  // haunted-ui-and-audio Requirement 21.3 to 21.5: the pure scene, audio and layout
  // modules. Kept in step with PURE_RENDER_MODULES in eslint.config.js.
  describe("pure render modules", () => {
    const PURE_GAME = [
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
    ];
    const PURE_UI = [
      "src/ui/hudLayout.ts",
      "src/ui/layoutEstimate.ts",
      "src/ui/overlayLogic.ts",
      "src/ui/theme.ts",
    ];

    it.each([...PURE_GAME, ...PURE_UI])("%s exists", (path) => {
      expect(existsSync(path)).toBe(true);
    });

    it.each([...PURE_GAME, ...PURE_UI])("%s has no boundary violation", async (path) => {
      const [result] = await eslint.lintFiles([path]);
      const errors = (result?.messages ?? []).filter((m) => m.ruleId !== null && BOUNDARY_RULES.has(m.ruleId));
      expect(errors.map((m) => `${m.ruleId}: ${m.message}`)).toEqual([]);
    });

    const FORBIDDEN: ReadonlyArray<readonly [string, string]> = [
      ["Phaser", "import Phaser from 'phaser';\nexport const x = Phaser;\n"],
      ["MediaPipe", "import { FilesetResolver } from '@mediapipe/tasks-vision';\nexport const x = FilesetResolver;\n"],
      ["a DOM global", "export const x = document.title;\n"],
      ["localStorage", "export const x = localStorage.getItem('a');\n"],
      ["fetch", "export const x = fetch('/a');\n"],
      ["AudioContext", "export const x = new AudioContext();\n"],
      ["src/dev", "import { a } from '../dev/replay';\nexport const x = a;\n"],
    ];

    describe.each([
      ["a pure src/game module", "src/game/stars.ts"],
      ["a pure src/ui module", "src/ui/hudLayout.ts"],
    ])("%s", (_label, file) => {
      it.each(FORBIDDEN)("rejects %s", async (_name, code) => {
        expect(await boundaryErrors(file, code)).not.toEqual([]);
      });
    });

    it("rejects src/game from a pure src/ui module", async () => {
      const code = "import { a } from '../game/stars';\nexport const x = a;\n";
      expect(await boundaryErrors("src/ui/hudLayout.ts", code)).not.toEqual([]);
    });

    it("does not mark the impure files as pure", async () => {
      expect(await boundaryErrors("src/game/audio/audioEngine.ts", "export const x = new AudioContext();\n")).toEqual([]);
      expect(await boundaryErrors("src/ui/figureSvg.ts", "export const x = document.title;\n")).toEqual([]);
    });
  });

  describe("src/game", () => {
    const file = "src/game/sample.ts";

    it("rejects a static import of src/dev", async () => {
      const code = "import { a } from '../dev/replay';\nexport const x = a;\n";
      expect(await boundaryErrors(file, code)).not.toEqual([]);
    });

    it("allows a dynamic import of src/dev and Phaser", async () => {
      const code = "import Phaser from 'phaser';\nexport const load = () => import('../dev/replay');\nexport const x = Phaser;\n";
      expect(await boundaryErrors(file, code)).toEqual([]);
    });
  });
});
