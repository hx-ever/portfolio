"use client";

import { useEffect, useRef } from "react";
import { mountHXFluid } from "./hx-fluid.mjs";
import styles from "./LogoParticleIntro.module.css";

export interface LogoParticleIntroProps {
  fading: boolean;
  onReady: () => void;
  onComplete: () => void;
  onError: () => void;
  onInteract: () => void;
}

export default function LogoParticleIntro({
  fading, onReady, onComplete, onError, onInteract,
}: LogoParticleIntroProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasHost = useRef<HTMLDivElement>(null);
  const fadingRef = useRef(fading);
  useEffect(() => { fadingRef.current = fading; }, [fading]);

  useEffect(() => {
    const root = rootRef.current;
    const host = canvasHost.current;
    if (!root || !host) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;

    const skipIfReduced = () => { if (reduced.matches) onComplete(); };
    reduced.addEventListener("change", skipIfReduced);
    let dispose: (() => void) | undefined;
    try {
      dispose = mountHXFluid(host, {
        pointerSurface: root,
        softness: 0.08,
        airflow: 0.50,
        isFading: () => fadingRef.current,
        onReady() {
          root.dataset.mode = "webgl2";
          onReady();
        },
        onInteract,
        onComplete,
        onFallback() {
          root.dataset.mode = "fallback";
          onError();
        },
      });
    } catch {
      onError();
    }

    return () => {
      reduced.removeEventListener("change", skipIfReduced);
      dispose?.();
    };
  }, [onComplete, onError, onInteract, onReady]);

  return (
    <div ref={rootRef} className={styles.root} data-fading={fading} data-mode="loading" aria-hidden="true">
      <div ref={canvasHost} className={styles.stage} />
    </div>
  );
}
