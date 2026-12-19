"use client";

import { useEffect, useRef, type RefObject } from "react";
import { mountHXFluid, type HXPose } from "./hx-fluid.mjs";
import styles from "./LogoParticleIntro.module.css";

export interface LogoParticleIntroProps {
  fading: boolean;
  stageRef: RefObject<HTMLElement | null>;
  poseRef: RefObject<HXPose | null>;
  onReady: () => void;
  onComplete: () => void;
  onError: () => void;
  onInteract: () => void;
}

export default function LogoParticleIntro({
  fading, stageRef, poseRef, onReady, onComplete, onError, onInteract,
}: LogoParticleIntroProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasHost = useRef<HTMLDivElement>(null);
  const fadingRef = useRef(fading);
  useEffect(() => { fadingRef.current = fading; }, [fading]);

  useEffect(() => {
    const root = rootRef.current;
    const host = canvasHost.current;
    const stage = stageRef.current;
    if (!root || !host || !stage) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;

    const skipIfReduced = () => { if (reduced.matches) onComplete(); };
    reduced.addEventListener("change", skipIfReduced);
    let dispose: (() => void) | undefined;
    let started = false;
    try {
      dispose = mountHXFluid(host, {
        pointerSurface: root,
        softness: 0.08,
        airflow: 0.50,
        isFading: () => fadingRef.current,
        getPose() {
          if (poseRef.current) return poseRef.current;
          const still = stage.querySelector<HTMLImageElement>("[data-cover-still]");
          if (!still?.naturalWidth) return null;
          const rect = still.getBoundingClientRect();
          return rect.height && rect.width ? { source: still, rect, still: true } : null;
        },
        onReady() {
          root.dataset.mode = "webgl2";
          onReady();
        },
        onTransition(opacity, still) {
          if (!started) {
            stage.dataset.hxTurn = still ? "still" : "model";
            started = true;
          }
          stage.style.setProperty("--hx-pose", String(opacity));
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
      delete stage.dataset.hxTurn;
      stage.style.removeProperty("--hx-pose");
      poseRef.current = null;
    };
  }, [onComplete, onError, onInteract, onReady, poseRef, stageRef]);

  return (
    <div ref={rootRef} className={styles.root} data-fading={fading} data-mode="loading" aria-hidden="true">
      <div ref={canvasHost} className={styles.stage} />
    </div>
  );
}
