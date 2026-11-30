import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    {
      // The pages carry `connect-src 'self'`. `'self'` does not cover WebSocket
      // schemes in every browser, so the dev server adds `ws:` for hot reload.
      // The production build keeps the strict policy (requirement 25.8).
      name: 'pulari-dev-csp-ws',
      transformIndexHtml: {
        order: 'pre',
        handler(html, ctx) {
          if (ctx.server === undefined) return html;
          return html.replace("connect-src 'self'", "connect-src 'self' ws:");
        },
      },
    },
  ],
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
    // Inline projects inherit the root options. `include` and `setupFiles` are
    // arrays, which are concatenated, so they are set per project only.
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'dev/**/*.test.ts'],
          exclude: ['tests/properties/**', '**/node_modules/**'],
          setupFiles: ['./tests/setup.ts'],
          // Generator tests can pass 5 s when the machine is loaded.
          testTimeout: 30000,
        },
      },
      {
        // Property tests run 100+ cases each and take several seconds, more on CI.
        test: {
          name: 'properties',
          include: ['tests/properties/**/*.test.ts'],
          setupFiles: ['./tests/setup.ts'],
          testTimeout: 60000,
        },
      },
    ],
  },
});
