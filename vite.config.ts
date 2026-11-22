import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the static build works under a GitHub Pages sub-path.
  base: './',
  build: {
    rollupOptions: {
      // index.html is the only build input.
      input: fileURLToPath(new URL('./index.html', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    passWithNoTests: true,
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'dev/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
  },
});
