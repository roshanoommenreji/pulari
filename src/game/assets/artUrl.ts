/**
 * The one function that builds an art URL. `import.meta.env.BASE_URL` is
 * Vite's own base (`./` in this project), so the result is always relative
 * with no host and resolves under a GitHub Pages sub-path, exactly as
 * `mediapipe/` does.
 */
export function artUrl(file: string): string {
  return `${import.meta.env.BASE_URL}art/${file}`;
}
