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
