"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Renders `children` only once the spot is close to the screen and the
 * browser is idle; shows `placeholder` (same size) until then. Used for the
 * small maps: MapLibre is the heaviest code in the app, so pages load and
 * respond first and the map follows (SPEC 13 performance targets).
 */
export function LazyMount({
  children,
  placeholder,
  className,
  rootMargin = "200px",
}: {
  children: React.ReactNode;
  placeholder: React.ReactNode;
  className?: string;
  rootMargin?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let idle: number | undefined;
    const start = () => {
      idle = window.requestIdleCallback
        ? window.requestIdleCallback(() => setShow(true), { timeout: 2000 })
        : window.setTimeout(() => setShow(true), 200);
    };
    if (!("IntersectionObserver" in window)) {
      start();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          start();
        }
      },
      { rootMargin },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (idle === undefined) return;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      window.clearTimeout(idle);
    };
  }, [rootMargin]);

  return (
    <div ref={ref} className={className}>
      {show ? children : placeholder}
    </div>
  );
}
