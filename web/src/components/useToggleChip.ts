"use client";

import { useLayoutEffect, useRef } from "react";
import { sideHighlight } from "./pcbMotion";

/** Sliding accent chip under the pressed button of a segmented toggle. */
export function useToggleChip(dep: unknown) {
  const group = useRef<HTMLDivElement | null>(null);
  const chip = useRef<HTMLSpanElement | null>(null);
  const highlight = useRef<ReturnType<typeof sideHighlight> | null>(null);
  useLayoutEffect(() => {
    if (!group.current || !chip.current) return;
    const h = sideHighlight(group.current, chip.current);
    highlight.current = h;
    return () => {
      h.dispose();
      highlight.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    highlight.current?.update();
  }, [dep]);
  return { group, chip };
}
