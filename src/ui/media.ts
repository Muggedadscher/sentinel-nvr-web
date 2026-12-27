/** Does a media query match? Follows its changes; without `matchMedia` (tests, server) it never matches. */
import { useSyncExternalStore } from 'react';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      if (typeof matchMedia !== 'function')
        return () => {
          /* nothing to stop */
        };
      const mql = matchMedia(query);
      mql.addEventListener('change', changed);
      return () => mql.removeEventListener('change', changed);
    },
    () => typeof matchMedia === 'function' && matchMedia(query).matches,
    () => false,
  );
}
