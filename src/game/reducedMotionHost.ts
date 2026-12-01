import type { ReducedMotionHost } from './reducedMotion';

const QUERY = '(prefers-reduced-motion: reduce)';

/** The browser host: the `prefers-reduced-motion` media query. Thin adapter, no logic. */
export function createDomReducedMotionHost(
  matchMedia: (query: string) => MediaQueryList = (query) => window.matchMedia(query),
): ReducedMotionHost {
  const list = matchMedia(QUERY);
  return {
    matches: () => list.matches,
    onChange: (listener) => {
      const handler = (event: MediaQueryListEvent): void => listener(event.matches);
      list.addEventListener('change', handler);
      return () => list.removeEventListener('change', handler);
    },
  };
}
