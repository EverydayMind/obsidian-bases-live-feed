import type { Virtualizer } from "@tanstack/react-virtual";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

type List = Virtualizer<HTMLElement, HTMLDivElement>;

const SETTLE_MS = 1000;
const USER_INPUT = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

/**
 * Holds one row at a fixed distance from the top of the viewport while the
 * heights around it are still arriving, until they settle or the user scrolls.
 */
export function useScrollAnchor(
  list: List,
  indexOf: (key: string) => number | undefined,
  scrollElement: HTMLElement,
) {
  const anchor = useRef<{
    key: string;
    offset: number;
    /** Where the list was scrolled to last, to notice that others scroll. */
    top?: number;
  } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const hold = useCallback(
    (key: string, offset: number) => {
      anchor.current = { key, offset };
      scrollElement.win.clearTimeout(timer.current);
      timer.current = scrollElement.win.setTimeout(() => {
        anchor.current = null;
      }, SETTLE_MS);
    },
    [scrollElement],
  );

  useEffect(() => {
    const { win } = scrollElement;
    const release = () => {
      win.clearTimeout(timer.current);
      anchor.current = null;
    };
    for (const type of USER_INPUT)
      scrollElement.addEventListener(type, release, {
        capture: true,
        passive: true,
      });
    return () => {
      release();
      for (const type of USER_INPUT)
        scrollElement.removeEventListener(type, release, true);
    };
  }, [scrollElement]);

  // Every size change renders the list again, so this follows all of them.
  useLayoutEffect(() => {
    if (!anchor.current) return;
    const { key, offset } = anchor.current;
    const index = indexOf(key);
    const item = index === undefined ? null : list.measurementsCache[index];
    if (!item) {
      anchor.current = null;
      return;
    }
    const top = item.start + Math.min(offset, Math.max(0, item.size - 1));
    const { scrollTop, scrollHeight, clientHeight } = scrollElement;
    if (Math.abs(scrollTop - top) >= 1) {
      // The list can be too short for now. Then keep trying as it grows.
      const atEnd = scrollTop + clientHeight >= scrollHeight - 1;
      if (anchor.current.top === top && !atEnd) {
        anchor.current = null;
        return;
      }
      scrollElement.scrollTop = top;
      hold(key, offset);
    }
    anchor.current.top = top;
  });

  return { hold, isHolding: useCallback(() => anchor.current !== null, []) };
}
