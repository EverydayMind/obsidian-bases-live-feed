import { setIcon } from "obsidian";
import { useLayoutEffect, useRef } from "react";

export function Icon({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (ref.current) setIcon(ref.current, name);
  }, [name]);
  return <span className="bases-live-feed-icon" aria-hidden ref={ref} />;
}
