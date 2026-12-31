import {
  FocusEvent,
  ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { CLAMP_MARGIN, nextClamped } from "../model/overflow";

interface ExpandableBodyProps {
  /** Pixels, or 0 for no limit. */
  maxHeight: number;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** Limits how much of a long note is shown. The whole note is still rendered. */
export function ExpandableBody({
  maxHeight,
  expanded,
  onToggle,
  children,
}: ExpandableBodyProps) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [clamped, setClamped] = useState(false);

  useLayoutEffect(() => {
    const element = inner.current;
    if (!element || !maxHeight) {
      setClamped(false);
      return;
    }
    const update = () => {
      const height = element.offsetHeight;
      // A hidden tab reports no height.
      if (height) setClamped((was) => nextClamped(was, height, maxHeight));
    };
    update();
    // The note may be in a popout window, which has its own frames.
    const { ResizeObserver } = element.win as Window & typeof globalThis;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [maxHeight]);

  const limited = maxHeight > 0 && !expanded;
  const revealFocus = (event: FocusEvent<HTMLElement>) => {
    if (!limited || !clamped || !outer.current) return;
    const { bottom } = outer.current.getBoundingClientRect();
    if (event.target.getBoundingClientRect().bottom > bottom) onToggle();
  };

  return (
    <>
      <div
        ref={outer}
        className={`bases-live-feed-body${limited ? " is-limited" : ""}${limited && clamped ? " is-clamped" : ""}`}
        // Until the note is measured, allow no more than the clamping margin.
        style={
          limited
            ? { maxHeight: clamped ? maxHeight : maxHeight + CLAMP_MARGIN }
            : undefined
        }
        onFocusCapture={revealFocus}
      >
        <div ref={inner} className="bases-live-feed-body-content">
          {children}
        </div>
      </div>
      {maxHeight > 0 && clamped && (
        <button
          type="button"
          className="bases-live-feed-more"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}
