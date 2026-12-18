"use client";

import { useEffect, useRef } from "react";
import { mountHXFluid } from "./hx-fluid.mjs";
import styles from "./LogoParticleIntro.module.css";

export interface LogoParticleIntroProps {
  fading: boolean;
  onReady?: () => void;
  onComplete?: () => void;
  onError?: () => void;
  onInteract?: () => void;
}

const COMPLETE_NOMINAL_MS = 3800;
const FALLBACK_COMPLETE_MS = 2400;
const REDUCED_COMPLETE_MS = 120;
const INTERACT_EXTEND_MS = 1800;
const MAX_INTERACTIVE_MS = 12000;
const INTERACT_NOTIFY_THROTTLE_MS = 150;
const MIN_POINTER_MOVE_PX = 2;

const INTERACTIVE_SELECTOR =
  'button,input,textarea,a,select,[role="button"],[contenteditable]';

export default function LogoParticleIntro({
  fading,
  onReady,
  onComplete,
  onError,
  onInteract,
}: LogoParticleIntroProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fadingRef = useRef(fading);
  const onReadyRef = useRef(onReady);
  const onCompleteRef = useRef(onComplete);
  const onErrorRef = useRef(onError);
  const onInteractRef = useRef(onInteract);
  const clearCompleteTimerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    fadingRef.current = fading;
    if (fading) {
      clearCompleteTimerRef.current?.();
    }
  }, [fading]);

  useEffect(() => {
    onReadyRef.current = onReady;
    onCompleteRef.current = onComplete;
    onErrorRef.current = onError;
    onInteractRef.current = onInteract;
  }, [onReady, onComplete, onError, onInteract]);

  useEffect(() => {
    const rootEl = rootRef.current;
    const stageEl = stageRef.current;
    if (!rootEl || !stageEl) return;

    rootEl.dataset.mode = "loading";

    const controller = new AbortController();
    const { signal } = controller;
    const reducedMotionQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );

    let disposed = false;
    let readyEmitted = false;
    let completeEmitted = false;
    let fallbackActive = false;
    let readyAtMs: number | null = null;
    let completeTimer: number | undefined;
    let lastInteractNotifyNow = -Infinity;
    let lastPointerPos: { x: number; y: number } | null = null;
    let disposeFluid: (() => void) | undefined;

    const clearCompleteTimer = () => {
      if (completeTimer !== undefined) {
        window.clearTimeout(completeTimer);
        completeTimer = undefined;
      }
    };
    clearCompleteTimerRef.current = clearCompleteTimer;

    const emitComplete = () => {
      if (disposed || completeEmitted) return;
      completeEmitted = true;
      clearCompleteTimer();
      onCompleteRef.current?.();
    };

    const scheduleComplete = (delayMs: number) => {
      clearCompleteTimer();
      if (disposed || completeEmitted || fadingRef.current) return;
      completeTimer = window.setTimeout(emitComplete, Math.max(0, delayMs));
    };

    const clearPointerHistory = () => {
      lastPointerPos = null;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (
        !e.isPrimary ||
        disposed ||
        completeEmitted ||
        fadingRef.current ||
        fallbackActive ||
        reducedMotionQuery.matches
      ) {
        clearPointerHistory();
        return;
      }

      if (
        e.target instanceof Element &&
        e.target.closest(INTERACTIVE_SELECTOR)
      ) {
        clearPointerHistory();
        return;
      }

      const prevPos = lastPointerPos;
      lastPointerPos = { x: e.clientX, y: e.clientY };

      if (!prevPos || readyAtMs === null) return;
      const moveDist = Math.hypot(
        e.clientX - prevPos.x,
        e.clientY - prevPos.y,
      );
      if (moveDist < MIN_POINTER_MOVE_PX) return;

      const now = performance.now();
      const targetMs = Math.min(
        readyAtMs + MAX_INTERACTIVE_MS,
        Math.max(readyAtMs + COMPLETE_NOMINAL_MS, now + INTERACT_EXTEND_MS),
      );
      scheduleComplete(targetMs - now);

      if (now - lastInteractNotifyNow >= INTERACT_NOTIFY_THROTTLE_MS) {
        lastInteractNotifyNow = now;
        onInteractRef.current?.();
      }
    };

    const onReducedChange = () => {
      if (disposed || completeEmitted) return;
      if (reducedMotionQuery.matches) {
        clearPointerHistory();
        rootEl.dataset.mode = "reduced-motion";
        scheduleComplete(REDUCED_COMPLETE_MS);
      }
    };

    rootEl.addEventListener("pointermove", onPointerMove, {
      passive: true,
      signal,
    });
    for (const type of [
      "pointerleave",
      "pointercancel",
      "pointerup",
    ] as const) {
      rootEl.addEventListener(type, clearPointerHistory, {
        passive: true,
        signal,
      });
    }
    window.addEventListener("blur", clearPointerHistory, {
      passive: true,
      signal,
    });
    reducedMotionQuery.addEventListener("change", onReducedChange, {
      signal,
    });

    try {
      disposeFluid = mountHXFluid(stageEl, {
        pointerSurface: rootEl,
        softness: 0.08,
        airflow: 0.50,
        onFallback(err) {
          if (disposed) return;
          fallbackActive = true;
          clearPointerHistory();
          rootEl.dataset.mode = "fallback";
          console.warn("LogoParticleIntro GPU fluid fallback:", err);
          if (readyEmitted && !completeEmitted && !fadingRef.current) {
            scheduleComplete(FALLBACK_COMPLETE_MS);
          }
        },
        onReady() {
          if (disposed || readyEmitted) return;
          readyEmitted = true;
          readyAtMs = performance.now();

          if (reducedMotionQuery.matches) {
            rootEl.dataset.mode = "reduced-motion";
            scheduleComplete(REDUCED_COMPLETE_MS);
          } else if (fallbackActive) {
            rootEl.dataset.mode = "fallback";
            scheduleComplete(FALLBACK_COMPLETE_MS);
          } else {
            rootEl.dataset.mode = "webgl2";
            scheduleComplete(COMPLETE_NOMINAL_MS);
          }

          onReadyRef.current?.();
        },
      });
    } catch (err) {
      console.error("LogoParticleIntro failed to initialize:", err);
      onErrorRef.current?.();
    }

    return () => {
      disposed = true;
      clearCompleteTimerRef.current = null;
      clearCompleteTimer();
      controller.abort();
      disposeFluid?.();
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={styles.root}
      data-fading={fading}
      data-mode="loading"
      aria-hidden="true"
    >
      <div ref={stageRef} className={styles.stage} />
    </div>
  );
}
