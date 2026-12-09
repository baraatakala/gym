import { useCallback, useState } from 'react';

/** Width of an element in CSS pixels, kept current with a ResizeObserver. 0 until measured. */
export function useWidth<T extends HTMLElement>(): [(node: T | null) => (() => void) | undefined, number] {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: T | null) => {
    if (!node) return undefined;
    if (typeof ResizeObserver === 'undefined') {
      setWidth(node.clientWidth);
      return undefined;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
