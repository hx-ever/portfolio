"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { bounce, duration, trays } from "./bounce";

type BounceIconProps = {
  share: boolean;
  visualRef?: { readonly current: HTMLElement | null };
  /**
   * Set false to land directly on `share`'s state with no 530ms replay —
   * used when an existing note hydrates on page load instead of a fresh
   * send/share transition.
   */
  animate?: boolean;
};

// Attach visualRef to the existing visual layer inside the fixed hit target.
// Keep this component mounted across pending, success and copied states.
export function BounceIcon({ share, visualRef, animate = true }: BounceIconProps) {
  const svg = useRef<SVGSVGElement>(null);
  const progress = useRef(share ? 1 : 0);
  const [initial] = useState(() => bounce(share ? 1 : 0));

  useLayoutEffect(() => {
    const root = svg.current!;
    const [arrow, left, right] = Array.from(root.querySelectorAll("path"));
    const layer = visualRef?.current ?? root;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const from = progress.current;
    const to = share ? 1 : 0;
    const ms = animate ? duration * Math.abs(to - from) : 0;
    const start = performance.now();
    let frame = 0;
    function tick(now: number) {
      const u = media.matches || !ms ? 1 : Math.min(1, Math.max(0, (now - start) / ms));
      progress.current = from + (to - from) * u;
      const b = bounce(progress.current);
      layer.style.scale = String(b.scale);
      arrow.setAttribute("d", b.d);
      arrow.setAttribute("stroke-width", String(b.stroke));
      for (const path of [left, right]) {
        path.setAttribute("transform", b.trayTransform);
        path.setAttribute("stroke-dasharray", b.dash);
        path.setAttribute("opacity", String(b.opacity));
      }
      if (u < 1) frame = requestAnimationFrame(tick);
    }
    const reduce = () => {
      if (media.matches) {
        cancelAnimationFrame(frame);
        tick(performance.now());
      }
    };
    media.addEventListener("change", reduce);
    tick(start);
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener("change", reduce);
      layer.style.removeProperty("scale");
    };
  }, [share, visualRef, animate]);

  return (
    <svg
      ref={svg}
      width="22"
      height="22"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ overflow: "visible", transformOrigin: "center" }}
    >
      <path d={initial.d} strokeWidth={initial.stroke} />
      {trays.map((d) => (
        <path
          key={d}
          d={d}
          strokeWidth={1.75}
          pathLength={1}
          transform={initial.trayTransform}
          strokeDasharray={initial.dash}
          opacity={initial.opacity}
        />
      ))}
    </svg>
  );
}
