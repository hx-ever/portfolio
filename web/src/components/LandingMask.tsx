"use client";

import ButtonGlass from "@/components/ButtonGlass";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type TransitionEvent,
} from "react";
import Image from "next/image";
import { preload } from "react-dom";
import { getDeviceSummary } from "@/lib/deviceIdentity";
import { createWheelGate } from "@/lib/gallery";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import { MASCOT_MODEL_URL } from "@/m7/config";
import Guestbook from "./Guestbook";
import { useLandingMask, type LandingMaskStatus } from "./LandingMaskContext";
import LogoParticleIntro from "./three/LogoParticleIntro";
import ModelCanvas, { supportsWebGL } from "./three/ModelCanvas";
import type { CharacterPlacement, CharacterSalute } from "./three/HeroCharacter";
import styles from "./LandingMask.module.css";

const loadHeroCharacter = () => import("./three/HeroCharacter");
const cameraPosition: [number, number, number] = [0, 0.15, 4.6];

const LINE_0 = "Hi, I am";
const LINE_1 = "Hsu Hsin-Wei.";
const LINE_2 = "Design Engineer";
const NAME_BREAK = LINE_1.indexOf(" ");

const REVEAL_FALLBACK_MS = 680;
const INTRO_READY_SAFETY_MS = 8000;
const INTRO_POST_READY_SAFETY_MS = 8200;
const INTRO_INTERACT_EXTEND_MS = 5000;
const INTRO_INTERACTION_MAX_MS = 16500;
const PHONE_COVER_QUERY =
  "(max-width: 599px), (pointer: coarse) and (orientation: landscape) and (max-height: 550px)";

function subscribeToPhoneCover(onChange: () => void) {
  const query = window.matchMedia(PHONE_COVER_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function subscribeToMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const getServerMotion = () => false;

type LayoutMode = "pending" | "phone" | "desktop";

const getLayoutMode = (): LayoutMode =>
  window.matchMedia(PHONE_COVER_QUERY).matches ? "phone" : "desktop";
const getServerLayoutMode = (): LayoutMode => "pending";

type LandingPhase = "intro" | "revealing" | "stage" | "cta";

const SHARED_NOTE_PATH_RE = /^\/n\/([^/]+)\/?$/;

function hasClientSharedNote(): boolean {
  if (typeof window === "undefined") return false;
  const pathMatch = SHARED_NOTE_PATH_RE.exec(window.location.pathname);
  if (pathMatch) {
    try {
      if (decodeURIComponent(pathMatch[1]).trim().length > 0) return true;
    } catch {
      if (pathMatch[1].trim().length > 0) return true;
    }
  }
  const raw = new URLSearchParams(window.location.search).get("note");
  return Boolean(raw && raw.trim().length > 0);
}

function usesPhoneCover(stage: HTMLElement | null) {
  return stage !== null && getComputedStyle(stage).getPropertyValue("--cover-phone").trim() === "1";
}

function LandingMaskStage({
  status,
  sharedNoteId,
  startDrop,
  finishDrop,
}: {
  status: Exclude<LandingMaskStatus, "dismissed">;
  sharedNoteId: string | null;
  startDrop: () => void;
  finishDrop: () => void;
}) {
  const { finishIntro, introComplete } = useLandingMask();
  const stageRef = useRef<HTMLElement>(null);
  const introOverlayRef = useRef<HTMLDivElement>(null);
  const workButtonRef = useRef<HTMLButtonElement>(null);
  const focusWorkOnReveal = useRef(false);
  const timersRef = useRef<number[]>([]);
  const readySafetyTimerRef = useRef<number | null>(null);
  const maxSafetyTimerRef = useRef<number | null>(null);
  const maxSafetyDeadlineRef = useRef<number>(0);
  const introStartedAtRef = useRef<number>(0);
  const dropFinishedRef = useRef(false);

  const layoutMode = useSyncExternalStore(subscribeToPhoneCover, getLayoutMode, getServerLayoutMode);
  const phoneCover = layoutMode === "phone";
  const nonPhoneWall = layoutMode === "desktop";
  const layoutReady = layoutMode !== "pending";
  const reducedMotion = useSyncExternalStore(subscribeToMotion, prefersReducedMotion, getServerMotion);
  const skipIntro = Boolean(sharedNoteId) || introComplete;
  const [phase, setPhase] = useState<LandingPhase>(() => (skipIntro ? "cta" : "intro"));
  const [canMountModel, setCanMountModel] = useState<boolean | null>(null);
  const [placement, setPlacement] = useState<CharacterPlacement | null>(null);
  const saluteRef = useRef<CharacterSalute | null>(null);
  const handleNoteSalute = useCallback((salute: CharacterSalute) => {
    saluteRef.current = salute;
  }, []);

  const phaseRef = useRef<LandingPhase>(phase);
  const showIntro = phase === "intro";
  const isRevealing = phase === "revealing";
  const showIntroOverlay = showIntro || isRevealing;
  const stageVisible = layoutReady && phase !== "intro";
  const ctaVisible = layoutReady && phase === "cta";
  const isDropping = status === "dropping";

  const clearSafetyTimers = useCallback(() => {
    if (readySafetyTimerRef.current !== null) {
      window.clearTimeout(readySafetyTimerRef.current);
      readySafetyTimerRef.current = null;
    }
    if (maxSafetyTimerRef.current !== null) {
      window.clearTimeout(maxSafetyTimerRef.current);
      maxSafetyTimerRef.current = null;
    }
    maxSafetyDeadlineRef.current = 0;
  }, []);

  const clearScheduledTimers = useCallback(() => {
    clearSafetyTimers();
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, [clearSafetyTimers]);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((entry) => entry !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const enterPhase = useCallback((next: LandingPhase) => {
    phaseRef.current = next;
    setPhase(next);
    if (next === "cta") finishIntro();
  }, [finishIntro]);

  const triggerReveal = useCallback(() => {
    if (phaseRef.current !== "intro") return;
    clearSafetyTimers();
    enterPhase("revealing");
  }, [clearSafetyTimers, enterPhase]);

  const completeReveal = useCallback(() => {
    if (phaseRef.current !== "revealing") return;
    enterPhase("stage");
  }, [enterPhase]);

  const updatePlacement = useCallback((next: CharacterPlacement) => setPlacement(next), []);
  const clearPlacement = useCallback(() => setPlacement(null), []);
  const markMascotUnavailable = useCallback(() => {
    setCanMountModel(false);
    clearPlacement();
  }, [clearPlacement]);

  // Prepare the actual opening pose behind the particles before their handoff.
  useEffect(() => {
    if (!layoutReady) return;
    const frame = requestAnimationFrame(() => {
      if (!supportsWebGL()) {
        setCanMountModel(false);
        return;
      }
      // Avoid downloading the 3D asset on devices using the static fallback.
      preload(MASCOT_MODEL_URL, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });
      setCanMountModel(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [layoutReady]);

  // Ensure "revealing" resolves after the 520ms opacity transition even if transitionend is skipped.
  useEffect(() => {
    if (phase !== "revealing") return;
    let fallbackTimer: number | null = null;
    const frame = requestAnimationFrame(() => {
      fallbackTimer = window.setTimeout(completeReveal, REVEAL_FALLBACK_MS);
    });
    return () => {
      cancelAnimationFrame(frame);
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
    };
  }, [phase, completeReveal]);

  const handleIntroOverlayTransitionEnd = useCallback(
    (event: TransitionEvent<HTMLDivElement>) => {
      if (phaseRef.current !== "revealing") return;
      if (event.target !== introOverlayRef.current) return;
      if (event.propertyName === "opacity") {
        completeReveal();
      }
    },
    [completeReveal],
  );

  // Skip immediately for shared notes / reduced motion, and enforce intro safety timeouts.
  useEffect(() => {
    if (skipIntro) return;

    if (hasClientSharedNote() || reducedMotion) {
      scheduleTimer(() => {
        enterPhase("cta");
      }, 0);
      return () => {
        clearScheduledTimers();
      };
    }

    introStartedAtRef.current = performance.now();
    readySafetyTimerRef.current = window.setTimeout(() => {
      readySafetyTimerRef.current = null;
      triggerReveal();
    }, INTRO_READY_SAFETY_MS);

    return () => {
      clearScheduledTimers();
    };
  }, [clearScheduledTimers, enterPhase, reducedMotion, scheduleTimer, skipIntro, triggerReveal]);

  const handleIntroReady = useCallback(() => {
    if (readySafetyTimerRef.current !== null) {
      window.clearTimeout(readySafetyTimerRef.current);
      readySafetyTimerRef.current = null;
    }
    if (phaseRef.current === "intro") {
      if (maxSafetyTimerRef.current === null) {
        const deadline = performance.now() + INTRO_POST_READY_SAFETY_MS;
        maxSafetyDeadlineRef.current = deadline;
        maxSafetyTimerRef.current = window.setTimeout(() => {
          maxSafetyTimerRef.current = null;
          triggerReveal();
        }, INTRO_POST_READY_SAFETY_MS);
      }
      // Prepare guestbook identity during assembly to keep the transition responsive.
      scheduleTimer(() => {
        void getDeviceSummary().catch(() => {});
      }, 150);
    }
  }, [scheduleTimer, triggerReveal]);

  const handleIntroInteract = useCallback(() => {
    if (phaseRef.current !== "intro") return;
    const now = performance.now();
    const startAt = introStartedAtRef.current > 0 ? introStartedAtRef.current : now;
    const capDeadline = startAt + INTRO_INTERACTION_MAX_MS;
    const nextDeadline = Math.min(
      capDeadline,
      Math.max(maxSafetyDeadlineRef.current, now + INTRO_INTERACT_EXTEND_MS),
    );
    maxSafetyDeadlineRef.current = nextDeadline;
    const nextSafetyMs = Math.max(0, nextDeadline - now);
    if (maxSafetyTimerRef.current !== null) {
      window.clearTimeout(maxSafetyTimerRef.current);
      maxSafetyTimerRef.current = null;
    }
    if (nextSafetyMs <= 0) {
      triggerReveal();
      return;
    }
    maxSafetyTimerRef.current = window.setTimeout(() => {
      maxSafetyTimerRef.current = null;
      triggerReveal();
    }, nextSafetyMs);
  }, [triggerReveal]);

  const handleIntroComplete = useCallback(() => {
    triggerReveal();
  }, [triggerReveal]);

  const handleIntroError = useCallback(() => {
    triggerReveal();
  }, [triggerReveal]);

  const mascotReady = placement !== null;
  // Use the sized still while waiting on the 3D model. Slow networks should
  // never leave an empty wall or hold up access to the work.
  const showStill = !mascotReady && (canMountModel === false || phase === "stage" || phase === "cta");
  useEffect(() => {
    if (!layoutReady || phase !== "stage") return;
    const delay = usesPhoneCover(stageRef.current) ? 240 : 520;
    const timer = window.setTimeout(() => {
      enterPhase("cta");
    }, delay);
    return () => window.clearTimeout(timer);
  }, [layoutReady, phase, enterPhase]);

  // Ensure mask drop always resolves cleanly even if transitionend is skipped.
  const completeDrop = useCallback(() => {
    if (dropFinishedRef.current) return;
    dropFinishedRef.current = true;
    finishDrop();
  }, [finishDrop]);

  useEffect(() => {
    if (status !== "dropping") return;
    const fallbackMs = prefersReducedMotion() ? 220 : 880;
    const timer = window.setTimeout(completeDrop, fallbackMs);
    return () => window.clearTimeout(timer);
  }, [status, completeDrop]);

  const handleMaskTransitionEnd = useCallback(
    (event: TransitionEvent<HTMLElement>) => {
      if (status !== "dropping") return;
      if (event.target !== stageRef.current) return;
      if (event.propertyName === (prefersReducedMotion() ? "opacity" : "transform")) {
        completeDrop();
      }
    },
    [status, completeDrop],
  );

  const handleSkipIntro = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      if (phaseRef.current !== "intro") return;
      focusWorkOnReveal.current = document.activeElement === event.currentTarget;
      triggerReveal();
    },
    [triggerReveal],
  );

  useEffect(() => {
    if (phase === "cta" && focusWorkOnReveal.current) {
      focusWorkOnReveal.current = false;
      if (!document.activeElement || document.activeElement === document.body) {
        workButtonRef.current?.focus({ preventScroll: true });
      }
    }
  }, [phase]);

  const handleViewWork = useCallback(() => {
    if (status !== "active" || phaseRef.current !== "cta") return;
    window.scrollTo({ top: 0, behavior: "instant" });
    startDrop();
  }, [status, startDrop]);

  // The cover is a fixed viewport. Give the downward cue the same controls
  // as the gallery, but leave reading, typing, zoom and particle play alone.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || status !== "active") return;
    const wheel = createWheelGate();
    let origin: { x: number; y: number } | null = null;

    const canAdvance = (event: Event) => {
      if (event.defaultPrevented || phaseRef.current !== "cta") return false;
      if ((window.visualViewport?.scale ?? 1) > 1) return false;
      const target = event.target;
      if (target instanceof Element && target.closest(
        "input, textarea, select, a, [contenteditable], [data-landing-dock], [data-scroll-note-id], [data-guestbook-bubble], [data-shared-detail-card]",
      )) return false;
      if (stage.querySelector('[data-typing="true"], [aria-busy="true"], form input:not([readonly]):not(:placeholder-shown)')) return false;
      return !document.querySelector('dialog[open], [aria-modal="true"]') && !window.getSelection()?.toString();
    };
    const onWheel = (event: WheelEvent) => {
      if (wheel.read(event, performance.now()) === 1 && canAdvance(event)) handleViewWork();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (event.key === "Escape" && phaseRef.current === "intro") {
        focusWorkOnReveal.current = true;
        triggerReveal();
      } else if ((event.key === "PageDown" || event.key === "ArrowDown") && canAdvance(event)) {
        event.preventDefault();
        handleViewWork();
      }
    };
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      origin = event.touches.length === 1 && canAdvance(event)
        ? { x: touch.clientX, y: touch.clientY } : null;
    };
    const reset = () => { origin = null; };
    const onTouchEnd = (event: TouchEvent) => {
      const start = origin;
      reset();
      const touch = event.changedTouches[0];
      if (!start || !touch || event.touches.length || !canAdvance(event)) return;
      const distance = start.y - touch.clientY;
      if (distance > 60 && distance > 1.4 * Math.abs(touch.clientX - start.x)) handleViewWork();
    };
    const controller = new AbortController();
    const options = { signal: controller.signal, passive: true };
    stage.addEventListener("wheel", onWheel, options);
    stage.addEventListener("touchstart", onTouchStart, options);
    stage.addEventListener("touchend", onTouchEnd, options);
    stage.addEventListener("touchcancel", reset, options);
    document.addEventListener("keydown", onKey, { signal: controller.signal });
    return () => controller.abort();
  }, [status, handleViewWork, triggerReveal]);

  const characterBounds = placement?.bounds ?? null;
  const characterSettled = placement?.settled ?? true;

  return (
    <section
      ref={stageRef}
      className={styles.mask}
      role="region"
      aria-label="Introduction"
      inert={isDropping || undefined}
      data-landing-mask={status}
      data-phase={phase}
      data-stage={stageVisible}
      data-dropping={isDropping}
      data-wall-mode={nonPhoneWall ? "adaptive" : phoneCover ? "phone" : undefined}
      onTransitionEnd={handleMaskTransitionEnd}
    >
      <h1 className="sr-only">{`${LINE_0} ${LINE_1} ${LINE_2}.`}</h1>
      <div className={styles.stageArt} data-cover-art>
        {phoneCover && <p className={styles.phoneGreeting}>Hello</p>}
      </div>
      <div className={styles.stageTitle} data-hero-copy data-guestbook-obstacle aria-hidden="true">
        <p className={styles.stageIntro}><span>{LINE_0}</span></p>
        <p className={styles.stageName}>
          <span>{LINE_1.slice(0, NAME_BREAK)}</span>{" "}
          <span>{LINE_1.slice(NAME_BREAK + 1)}</span>
        </p>
        <p className={styles.stageRole}>{LINE_2}</p>
      </div>

      {showIntro && !isDropping && (
        <div className={styles.controls} data-landing-controls data-guestbook-obstacle>
          <button data-glass-host="" type="button" className={styles.controlBtn} aria-label="Skip intro" onClick={handleSkipIntro}>
            <ButtonGlass />
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m4 7 5 5-5 5m6-10 5 5-5 5m9-10v10" />
            </svg>
          </button>
        </div>
      )}

      {/* Step 1: 2D GPU Fluid logo intro overlay */}
      {showIntroOverlay && (
        <div
          ref={introOverlayRef}
          className={styles.introOverlay}
          data-fading={isRevealing}
          onTransitionEnd={handleIntroOverlayTransitionEnd}
          aria-hidden="true"
        >
          <LogoParticleIntro
            fading={isRevealing}
            onReady={handleIntroReady}
            onComplete={handleIntroComplete}
            onError={handleIntroError}
            onInteract={handleIntroInteract}
          />
        </div>
      )}

      {/* Step 2: Interactive hxever + Comment Wall stage */}
      <div className={styles.stageShell}>
        <Guestbook
          stageRef={stageRef}
          characterBounds={characterBounds}
          characterUnavailable={showStill}
          characterSettled={characterSettled}
          revealed={layoutReady && (phase === "stage" || phase === "cta")}
          sharedNoteId={sharedNoteId}
          avatarsOnly={phoneCover}
          adaptiveWall={nonPhoneWall}
          onNoteSalute={handleNoteSalute}
        />
        <div
          className={styles.characterLayer}
          data-revealed={stageVisible && (mascotReady || showStill)}
          data-ready={mascotReady}
          aria-hidden="true"
        >
          {nonPhoneWall && canMountModel && (
            <>
              <span className={styles.characterShadow} data-shoe-contact="" />
              <span className={styles.characterShadow} data-shoe-contact="" />
            </>
          )}
          {(showIntroOverlay || !mascotReady) && (
            <Image
              src="/hxever-still.webp"
              loading="eager"
              width={256}
              height={650}
              unoptimized
              alt=""
              className={styles.characterStill}
              data-cover-still
            />
          )}
          {canMountModel && (
            <ModelCanvas
              loadModel={loadHeroCharacter}
              paused={isDropping || (mascotReady && (showIntro || reducedMotion))}
              modelProps={{
                stageRef,
                entranceActive: stageVisible,
                wideNonPhone: nonPhoneWall,
                ctaVisible: ctaVisible && !isDropping,
                nonPhoneFocus: nonPhoneWall,
                saluteRef,
                onPlacementChange: updatePlacement,
                onUnavailable: clearPlacement,
              }}
              onUnavailable={markMascotUnavailable}
              cameraPosition={cameraPosition}
              fov={30}
            />
          )}
        </div>
      </div>

      {/* The work entrance appears last in its reserved slot. */}
      <div className={styles.ctaAnchor} data-landing-cta data-guestbook-obstacle>
        <button
          data-glass-host=""
          type="button"
          className={styles.viewWork}
          ref={workButtonRef}
          aria-label="View work"
          data-visible={ctaVisible && !isDropping}
          disabled={!ctaVisible || isDropping}
          tabIndex={ctaVisible && !isDropping ? 0 : -1}
          onClick={handleViewWork}
        >
          <ButtonGlass tinted />
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 7 6 5 6-5" opacity=".55" />
            <path d="m6 12 6 5 6-5" />
          </svg>
          <span className={styles.viewWorkLabel}>View work</span>
        </button>
      </div>
    </section>
  );
}

export default function LandingMask(): React.JSX.Element | null {
  const { status, sharedNoteId, startDrop, finishDrop } = useLandingMask();
  if (status === "dismissed") return null;
  return (
    <LandingMaskStage
      key={sharedNoteId ? "shared" : "intro"}
      status={status}
      sharedNoteId={sharedNoteId}
      startDrop={startDrop}
      finishDrop={finishDrop}
    />
  );
}
