import { useEffect, useState } from 'react';

export type Viewport = 'mobile' | 'tablet' | 'desktop';

/** Breakpoints are the single contract for the three presentation shells. */
export const MOBILE_MAX = 767; // below 768 -> mobile shell
export const TABLET_MAX = 1023; // 768..1023 -> tablet shell, 1024+ -> desktop

export function viewportFor(width: number): Viewport {
  if (width <= MOBILE_MAX) return 'mobile';
  if (width <= TABLET_MAX) return 'tablet';
  return 'desktop';
}

function readWidth(): number {
  if (typeof window === 'undefined') return 1440;
  return window.innerWidth;
}

/**
 * Tracks the active viewport class. Presentation only — never business logic.
 * Initialised synchronously from window.innerWidth so the first paint is
 * already in the right shell (no desktop flash on a phone).
 */
export function useViewport(): Viewport {
  const [vp, setVp] = useState<Viewport>(() => viewportFor(readWidth()));

  useEffect(() => {
    let frame = 0;
    const onResize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setVp(viewportFor(readWidth())));
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  return vp;
}
