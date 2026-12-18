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

const REVEAL_FALLBACK_MS = 1200;
const INTRO_READY_SAFETY_MS = 8000;
const INTRO_POST_READY_SAFETY_MS = 5500;
const INTRO_INTERACT_EXTEND_MS = 3200;
const INTRO_INTERACTION_MAX_MS = 14500;
const PHONE_COVER_QUERY =
  "(max-width: 599px), (pointer: coarse) and (orientation: landscape) and (max-height: 550px)";

function subscribeToPhoneCover(onChange: () => void) {
  const query = window.matchMedia(PHONE_COVER_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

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
  const { finishIntro } = useLandingMask();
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
  const skipIntro = Boolean(sharedNoteId);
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

  // Preload mascot GLB during the particle intro so it is warm when the stage reveals.
  useEffect(() => {
    preload(MASCOT_MODEL_URL, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });
  }, []);

  // Defer ModelCanvas WebGL init until after the intro overlay finishes fading and unmounts.
  useEffect(() => {
    if (!layoutReady || showIntro || isRevealing) return;
    const frame = requestAnimationFrame(() => {
      if (!supportsWebGL()) {
        setCanMountModel(false);
        return;
      }
      setCanMountModel(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [layoutReady, showIntro, isRevealing]);

  // Ensure "revealing" resolves after the 900ms opacity transition even if transitionend is skipped.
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

    if (hasClientSharedNote() || prefersReducedMotion()) {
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
  }, [clearScheduledTimers, enterPhase, scheduleTimer, skipIntro, triggerReveal]);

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
      // Pre-warm device fingerprint entropy while the 3.7s particle intro plays so
      // Guestbook reveal doesn't stall the main thread during the 900ms crossfade.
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
  useEffect(() => {
    if (!layoutReady || phase !== "stage") return;
    // Give the figure and notes a beat before the CTA. A slow or unavailable
    // renderer must still leave visitors a way into the portfolio.
    const delay = usesPhoneCover(stageRef.current) ? 240 : canMountModel !== false && !mascotReady ? 1800 : 520;
    const timer = window.setTimeout(() => {
      enterPhase("cta");
    }, delay);
    return () => window.clearTimeout(timer);
  }, [layoutReady, phase, canMountModel, mascotReady, enterPhase]);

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
          characterUnavailable={canMountModel === false}
          characterSettled={characterSettled}
          revealed={stageVisible}
          sharedNoteId={sharedNoteId}
          avatarsOnly={phoneCover}
          adaptiveWall={nonPhoneWall}
          onNoteSalute={handleNoteSalute}
        />
        <div
          className={styles.characterLayer}
          data-revealed={stageVisible && (mascotReady || canMountModel === false)}
          aria-hidden="true"
        >
          {nonPhoneWall && stageVisible && characterBounds && (
            <div
              className={styles.characterShadow}
              style={{
                left: `${Math.round(characterBounds.x + characterBounds.width * 0.02)}px`,
                top: `${Math.round(
                  characterBounds.y +
                    characterBounds.height -
                    Math.max(14, Math.round(characterBounds.height * 0.036)),
                )}px`,
                width: `${Math.round(characterBounds.width * 0.96)}px`,
                height: `${Math.max(14, Math.round(characterBounds.height * 0.055))}px`,
              }}
            />
          )}
          {canMountModel === false && (
            <Image
              src="/hxever-still.webp"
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
              modelProps={{
                stageRef,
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
