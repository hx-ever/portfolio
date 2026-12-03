"use client";

import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type TransitionEvent,
} from "react";
import { preload } from "react-dom";
import Image from "next/image";
import {
  getLandingAudio,
  type LandingAudioController,
  type LandingAudioState,
} from "@/lib/landingAudio";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import { MASCOT_MODEL_URL } from "@/m7/config";
import Guestbook from "./Guestbook";
import { useLandingMask, type LandingMaskStatus } from "./LandingMaskContext";
import ModelCanvas, { supportsWebGL } from "./three/ModelCanvas";
import type { CharacterPlacement } from "./three/HeroCharacter";
import styles from "./LandingMask.module.css";

const loadHeroCharacter = () => import("./three/HeroCharacter");
const cameraPosition: [number, number, number] = [0, 0.15, 4.6];

const LINE_0 = "Hi, I am";
const LINE_1 = "Hsu Hsin-Wei.";
const LINE_2 = "Design Engineer";
const NAME_BREAK = LINE_1.indexOf(" ");
const TOTAL_CHARS = LINE_0.length + LINE_1.length + LINE_2.length;
const TITLE_SLIDE_MS = 720;

type LandingPhase = "typing" | "revealing" | "stage" | "cta";

type TypeProgress = {
  line0: number;
  line1: number;
  line2: number;
  activeLine: 0 | 1 | 2;
  done: boolean;
};

const INITIAL_PROGRESS: TypeProgress = {
  line0: 0,
  line1: 0,
  line2: 0,
  activeLine: 0,
  done: false,
};

const DONE_PROGRESS: TypeProgress = {
  line0: LINE_0.length,
  line1: LINE_1.length,
  line2: LINE_2.length,
  activeLine: 2,
  done: true,
};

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

const INITIAL_AUDIO_STATE: LandingAudioState = {
  muted: false,
  unlocked: false,
  supported: true,
};

function charDelayMs(char: string, lineIndex: 0 | 1 | 2): number {
  const base = lineIndex === 0 ? 80 : lineIndex === 1 ? 88 : 66;
  if (char === ",") return base + 220;
  if (char === ".") return base + 280;
  if (char === "-") return base + 65;
  if (char === " ") return base + 34;
  return base;
}

function stepCriticalSpring(
  current: number,
  velocity: number,
  target: number,
  omega: number,
  dt: number,
): [number, number] {
  const delta = current - target;
  const temp = velocity + omega * delta;
  const decay = Math.exp(-omega * dt);
  const nextValue = target + (delta + temp * dt) * decay;
  const nextVelocity = (velocity - temp * omega * dt) * decay;
  return [nextValue, nextVelocity];
}

function renderTitleCharacters(text: string) {
  return Array.from(text, (character, index) => (
    <span
      key={index}
      className={styles.char}
    >
      {character}
    </span>
  ));
}

function slideTitle(from: HTMLElement, to: HTMLElement) {
  // Read all the boxes before starting animations. The final layout stays
  // available to the mascot and note placer while only the lettering moves.
  const parts = [...to.querySelectorAll<HTMLElement>("[data-title-part]")].map((part) => {
    const key = part.dataset.titlePart;
    const start = from.querySelector(`[data-title-part="${key}"]`)?.getBoundingClientRect();
    return { key, part, start, end: part.getBoundingClientRect() };
  });
  const given = parts.find(({ key }) => key === "given");
  for (const { key, part, start, end } of parts) {
    if (!start?.width || !start.height || !end.width || !end.height || typeof part.animate !== "function") continue;
    const startKeyframe = {
      transform: `translate(${start.left - end.left}px, ${start.top - end.top}px) scale(${start.width / end.width}, ${start.height / end.height})`,
    };
    const keyframes: Keyframe[] = [startKeyframe, { transform: "none" }];
    if (key === "family" && given?.start && end.top >= given.end.bottom - 1) {
      // Clear the preceding word before sliding under it into the second line.
      const offset = 0.36;
      const afterGiven = given.start.right + (given.end.right - given.start.right) * offset;
      const belowGiven = given.start.bottom + (given.end.bottom - given.start.bottom) * offset;
      const scaleX = 1 + (start.width / end.width - 1) * (1 - offset);
      const scaleY = 1 + (start.height / end.height - 1) * (1 - offset);
      keyframes.splice(1, 0, {
        offset,
        transform: `translate(${afterGiven + 4 - end.left}px, ${belowGiven + 3 - end.top}px) scale(${scaleX}, ${scaleY})`,
      });
    }
    part.animate(keyframes, {
      duration: TITLE_SLIDE_MS,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "backwards",
    });
  }
}

class MascotBoundary extends Component<
  { children: ReactNode; onUnavailable: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onUnavailable();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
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
  const stageRef = useRef<HTMLElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const characterLayerRef = useRef<HTMLDivElement>(null);
  const stageTitleRef = useRef<HTMLDivElement>(null);
  const cameraRigRef = useRef<HTMLDivElement>(null);
  const typeBlockRef = useRef<HTMLDivElement>(null);
  const typeLiveRef = useRef<HTMLDivElement>(null);
  const line0Ref = useRef<HTMLDivElement>(null);
  const line1Ref = useRef<HTMLDivElement>(null);
  const line2Ref = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);

  const audioRef = useRef<LandingAudioController | null>(null);
  const timersRef = useRef<number[]>([]);
  const dropFinishedRef = useRef(false);

  const skipIntro = Boolean(sharedNoteId);
  const [phase, setPhase] = useState<LandingPhase>(() => (skipIntro ? "cta" : "typing"));
  const [progress, setProgress] = useState<TypeProgress>(() => (skipIntro ? DONE_PROGRESS : INITIAL_PROGRESS));
  const [canMountModel, setCanMountModel] = useState<boolean | null>(null);
  const [placement, setPlacement] = useState<CharacterPlacement | null>(null);
  const [audioState, setAudioState] = useState<LandingAudioState>(INITIAL_AUDIO_STATE);
  const showTypewriter = phase === "typing";
  const prepareStage = progress.done || !showTypewriter;

  const phaseRef = useRef<LandingPhase>(phase);
  const progressRef = useRef<TypeProgress>(progress);

  const clearScheduledTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((entry) => entry !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const updatePlacement = useCallback((next: CharacterPlacement) => setPlacement(next), []);
  const clearPlacement = useCallback(() => setPlacement(null), []);

  // Initialize Web Audio controller & unlock cleanly on first user interaction.
  useEffect(() => {
    const audio = getLandingAudio();
    audioRef.current = audio;
    audio.init();
    const unsubscribe = audio.subscribe(setAudioState);
    const syncFrame = requestAnimationFrame(() => setAudioState(audio.getState()));

    return () => {
      cancelAnimationFrame(syncFrame);
      unsubscribe();
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Fetch the asset during the title hold and initialize WebGL at the reveal.
  useEffect(() => {
    if (prepareStage) {
      preload(MASCOT_MODEL_URL, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });
    }
  }, [prepareStage]);

  useEffect(() => {
    if (showTypewriter) return;
    const frame = requestAnimationFrame(() => {
      if (!supportsWebGL()) {
        setCanMountModel(false);
        return;
      }
      setCanMountModel(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [showTypewriter]);

  // Handle WebGL context loss gracefully.
  useEffect(() => {
    const layer = characterLayerRef.current;
    if (!layer) return;
    const handleContextLoss = () => {
      setCanMountModel(false);
      clearPlacement();
    };
    layer.addEventListener("webglcontextlost", handleContextLoss, true);
    return () => layer.removeEventListener("webglcontextlost", handleContextLoss, true);
  }, [clearPlacement]);

  // Step 1 -> Step 2 -> Step 3 choreography sequencer.
  useEffect(() => {
    if (skipIntro || hasClientSharedNote()) {
      return;
    }

    let cancelled = false;

    const enterPhase = (next: LandingPhase) => {
      phaseRef.current = next;
      setPhase(next);
    };

    const setNextProgress = (next: TypeProgress) => {
      progressRef.current = next;
      setProgress(next);
    };

    // Respect prefers-reduced-motion: skip typewriter motion and reveal the stage immediately.
    if (prefersReducedMotion()) {
      scheduleTimer(() => {
        if (cancelled) return;
        setNextProgress({
          line0: LINE_0.length,
          line1: LINE_1.length,
          line2: LINE_2.length,
          activeLine: 2,
          done: true,
        });
        enterPhase("cta");
      }, 0);
      return () => {
        cancelled = true;
        clearScheduledTimers();
      };
    }

    const lines = [LINE_0, LINE_1, LINE_2] as const;

    const stepCharacter = (lineIndex: 0 | 1 | 2, charIndex: number) => {
      if (cancelled) return;
      const lineText = lines[lineIndex];

      if (charIndex < lineText.length) {
        const ch = lineText[charIndex];
        const nextCount = charIndex + 1;
        const current = progressRef.current;
        setNextProgress({
          line0: lineIndex === 0 ? nextCount : current.line0,
          line1: lineIndex === 1 ? nextCount : current.line1,
          line2: lineIndex === 2 ? nextCount : current.line2,
          activeLine: lineIndex,
          done: false,
        });
        audioRef.current?.playTypeTick(ch, lineIndex);
        scheduleTimer(() => stepCharacter(lineIndex, nextCount), charDelayMs(ch, lineIndex));
        return;
      }

      if (lineIndex < 2) {
        const nextLine = (lineIndex + 1) as 1 | 2;
        const pauseBetweenLines = lineIndex === 0 ? 360 : 440;
        scheduleTimer(() => {
          if (cancelled) return;
          setNextProgress({
            ...progressRef.current,
            activeLine: nextLine,
          });
          // Graceful cinema-gimbal glide onto the next line before typing resumes.
          scheduleTimer(() => stepCharacter(nextLine, 0), 200);
        }, pauseBetweenLines);
        return;
      }

      // Give the marker sweep a beat, then carry the same lettering into the cover.
      setNextProgress({ ...progressRef.current, done: true });

      scheduleTimer(() => {
        if (cancelled) return;
        if (typeLiveRef.current && stageTitleRef.current && !prefersReducedMotion()) {
          slideTitle(typeLiveRef.current, stageTitleRef.current);
        }
        audioRef.current?.playCameraPullback();
        audioRef.current?.playStageReveal();
        enterPhase("revealing");

        scheduleTimer(() => {
          if (cancelled) return;
          enterPhase("stage");
        }, TITLE_SLIDE_MS);
      }, 950);
    };

    // Short initial breath so the eye lands on the centered caret.
    void document.fonts.ready.then(() => {
      if (!cancelled) scheduleTimer(() => stepCharacter(0, 0), 300);
    });

    return () => {
      cancelled = true;
      clearScheduledTimers();
    };
  }, [clearScheduledTimers, scheduleTimer, skipIntro]);

  const mascotReady = placement !== null;
  useEffect(() => {
    if (phase !== "stage") return;
    // Give the figure and notes a beat before the CTA. A slow or unavailable
    // renderer must still leave visitors a way into the portfolio.
    const delay = canMountModel !== false && !mascotReady ? 1800 : 520;
    const timer = window.setTimeout(() => {
      audioRef.current?.playCtaAppear();
      phaseRef.current = "cta";
      setPhase("cta");
    }, delay);
    return () => window.clearTimeout(timer);
  }, [phase, canMountModel, mascotReady]);

  // Critically-damped C1-continuous cinema spring camera for the zoomed-in typewriter.
  useEffect(() => {
    const glow = glowRef.current;
    if (!showTypewriter || prefersReducedMotion() || skipIntro || hasClientSharedNote()) return;

    const cam = {
      x: 0,
      vx: 0,
      y: 0,
      vy: 0,
      scale: 1,
      vScale: 0,
      glowX: 50,
      vGlowX: 0,
      glowY: 48,
      vGlowY: 0,
      initialized: false,
    };
    const OMEGA_POS = 5.2;
    const OMEGA_SCALE = 3.8;
    const OMEGA_GLOW = 3.2;
    let lastNow = performance.now();
    let rafId = 0;
    let cancelled = false;

    const tick = (now: number) => {
      const dt = Math.min(Math.max((now - lastNow) / 1000, 0), 0.033);
      lastNow = now;

      const stage = stageRef.current;
      const rig = cameraRigRef.current;
      const block = typeBlockRef.current;
      const live = typeLiveRef.current;
      const caret = caretRef.current;

      if (stage && rig && block && live) {
        const vw = stage.clientWidth;
        const vh = stage.clientHeight;

        if (vw > 0 && vh > 0) {
          const prog = progressRef.current;

          const isDesktop = vw >= 960;
          const isTablet = vw >= 600 && vw < 960;

          let targetScale: number;
          let localFocusX: number;
          let localFocusY: number;

          const blockWidth = block.offsetWidth;
          const blockHeight = block.offsetHeight;
          const blockCenterX = blockWidth / 2;
          const blockCenterY = blockHeight / 2;
          const firstLine = line0Ref.current;
          const leftEdge = firstLine?.offsetLeft ?? 0;
          const focusRight = prog.activeLine === 0 && firstLine
            ? leftEdge + firstLine.offsetWidth
            : blockWidth - leftEdge;

          if (!prog.done && caret) {
            const caretLocalX = caret.offsetLeft + caret.offsetWidth / 2;
            const caretLocalY = caret.offsetTop + caret.offsetHeight / 2;

            const activeLineEl =
              prog.activeLine === 0
                ? line0Ref.current
                : prog.activeLine === 1
                  ? line1Ref.current
                  : line2Ref.current;

            if (activeLineEl) {
              const lineCenterX = activeLineEl.offsetLeft + activeLineEl.offsetWidth / 2;
              const follow = Math.min(0.65, prog.line0 / 5);
              localFocusX = lineCenterX * follow + caretLocalX * (1 - follow);
              localFocusY = activeLineEl.offsetTop + activeLineEl.offsetHeight / 2;
            } else {
              localFocusX = caretLocalX;
              localFocusY = caretLocalY;
            }

            // Smooth cosine-eased progressive zoom-out across total typing progress (0..1).
            const typedTotal = prog.line0 + prog.line1 + prog.line2;
            const u = Math.min(1, typedTotal / TOTAL_CHARS);
            const easedU = 0.5 - 0.5 * Math.cos(Math.PI * u);
            const startScale = isDesktop ? 1.06 : isTablet ? 0.98 : 0.9;
            const endScale = isDesktop ? 0.74 : isTablet ? 0.7 : 0.65;
            const curveScale = startScale + (endScale - startScale) * easedU;
            targetScale = Math.min(curveScale, (vw - 24) / blockWidth, (vh - 24) / blockHeight);
          } else {
            // Frame the complete lockup while the marker sweeps across the role.
            const baseHold = isDesktop ? 0.68 : isTablet ? 0.66 : 0.62;
            const holdScale = Math.min(baseHold, (vw - 48) / blockWidth, (vh - 48) / blockHeight);
            targetScale = holdScale;
            localFocusX = blockCenterX;
            localFocusY = blockCenterY;
          }

          const focusScreenX = vw * 0.5;
          const focusScreenY = vh * 0.49;
          // Look ahead to the end of the line so the live characters have room to grow.
          const minFocusX = focusRight - (vw - focusScreenX - 12) / targetScale;
          const maxFocusX = leftEdge + (focusScreenX - 12) / targetScale;
          const minFocusY = blockHeight - (vh - focusScreenY - 12) / targetScale;
          const maxFocusY = (focusScreenY - 12) / targetScale;
          localFocusX = Math.min(maxFocusX, Math.max(minFocusX, localFocusX));
          localFocusY = Math.min(maxFocusY, Math.max(minFocusY, localFocusY));

          const targetGlowX = prog.done
            ? 50
            : 50 + Math.max(-9, Math.min(9, ((localFocusX - blockCenterX) / Math.max(vw, 1)) * 42));
          const targetGlowY = prog.done
            ? 48
            : 48 + Math.max(-5, Math.min(5, (prog.activeLine - 1) * 3.2));

          if (!cam.initialized) {
            cam.x = localFocusX;
            cam.vx = 0;
            cam.y = localFocusY;
            cam.vy = 0;
            cam.scale = targetScale;
            cam.vScale = 0;
            cam.glowX = targetGlowX;
            cam.vGlowX = 0;
            cam.glowY = targetGlowY;
            cam.vGlowY = 0;
            cam.initialized = true;
            rig.style.opacity = "1";
          } else if (dt > 0) {
            [cam.x, cam.vx] = stepCriticalSpring(cam.x, cam.vx, localFocusX, OMEGA_POS, dt);
            [cam.y, cam.vy] = stepCriticalSpring(cam.y, cam.vy, localFocusY, OMEGA_POS, dt);
            [cam.scale, cam.vScale] = stepCriticalSpring(cam.scale, cam.vScale, targetScale, OMEGA_SCALE, dt);
            [cam.glowX, cam.vGlowX] = stepCriticalSpring(cam.glowX, cam.vGlowX, targetGlowX, OMEGA_GLOW, dt);
            [cam.glowY, cam.vGlowY] = stepCriticalSpring(cam.glowY, cam.vGlowY, targetGlowY, OMEGA_GLOW, dt);
          }

          const rightEdge = Math.max(...Array.from(
            live.children as HTMLCollectionOf<HTMLElement>,
            (line) => line.offsetLeft + line.offsetWidth,
          ));
          const translateX = Math.min(
            vw - cam.scale * rightEdge - 12,
            Math.max(12 - cam.scale * leftEdge, focusScreenX - cam.x * cam.scale),
          );
          const translateY = Math.min(vh - cam.scale * blockHeight - 12, Math.max(12, focusScreenY - cam.y * cam.scale));
          rig.style.transform = `translate3d(${translateX.toFixed(3)}px, ${translateY.toFixed(3)}px, 0) scale(${cam.scale.toFixed(4)})`;
          glow?.style.setProperty("--mask-glow-x", `${cam.glowX.toFixed(2)}%`);
          glow?.style.setProperty("--mask-glow-y", `${cam.glowY.toFixed(2)}%`);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    void document.fonts.ready.then(() => {
      if (!cancelled) rafId = requestAnimationFrame(tick);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      glow?.style.removeProperty("--mask-glow-x");
      glow?.style.removeProperty("--mask-glow-y");
    };
  }, [showTypewriter, skipIntro]);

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

  const handleSkipIntro = useCallback(() => {
    if (phaseRef.current !== "typing") return;
    clearScheduledTimers();
    const audio = audioRef.current ?? getLandingAudio();
    audioRef.current = audio;
    void audio.unlock();
    audio.playStageReveal();
    const finished: TypeProgress = {
      line0: LINE_0.length,
      line1: LINE_1.length,
      line2: LINE_2.length,
      activeLine: 2,
      done: true,
    };
    progressRef.current = finished;
    setProgress(finished);
    phaseRef.current = "cta";
    setPhase("cta");
  }, [clearScheduledTimers]);

  const handleToggleMute = useCallback(() => {
    const audio = audioRef.current ?? getLandingAudio();
    audioRef.current = audio;
    const current = audio.getState();
    if (!current.muted && !current.unlocked) {
      void audio.unlock().then((ok) => {
        if (ok) audio.playSoundEnabled();
      });
      return;
    }
    const nextMuted = audio.toggleMute();
    if (!nextMuted) {
      void audio.unlock().then((ok) => {
        if (ok) audio.playSoundEnabled();
      });
    }
  }, []);

  const handleViewWork = useCallback(() => {
    if (status !== "active" || phaseRef.current !== "cta") return;
    void audioRef.current?.unlock();
    audioRef.current?.playMaskDrop();
    window.scrollTo({ top: 0, behavior: "instant" });
    startDrop();
  }, [status, startDrop]);

  const handleGuestbookInputTick = useCallback(() => {
    void audioRef.current?.unlock();
    audioRef.current?.playInputTick();
  }, []);

  const handleGuestbookNotePosted = useCallback(() => {
    audioRef.current?.playPostSuccess();
  }, []);

  const stageVisible = phase !== "typing";
  const ctaVisible = phase === "cta";
  const isDropping = status === "dropping";

  const typedLine0 = LINE_0.slice(0, progress.line0);
  const typedLine1 = LINE_1.slice(0, progress.line1);
  const line1HasDot = typedLine1.endsWith(".");
  const typedFamilyName = typedLine1.slice(NAME_BREAK + 1, line1HasDot ? -1 : undefined);
  const typedLine2 = LINE_2.slice(0, progress.line2);
  const isWaitingBeforeFirstChar = progress.line0 === 0 && progress.activeLine === 0;

  const soundStatus = audioState.muted
    ? "muted"
    : audioState.unlocked
      ? "on"
      : "locked";
  const soundLabel =
    soundStatus === "muted"
      ? "Sound off"
      : soundStatus === "locked"
        ? "Tap for sound"
        : "Sound on";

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
      onTransitionEnd={handleMaskTransitionEnd}
    >
      <h1 className="sr-only">{`${LINE_0} ${LINE_1} ${LINE_2}.`}</h1>
      <div ref={glowRef} className={styles.glow} aria-hidden="true" />
      <Image
        className={styles.brand}
        src="/hankhsu_logo_icon.svg"
        alt=""
        width={29}
        height={32}
        data-guestbook-obstacle
      />
      <div className={styles.stageArt} aria-hidden="true" />
      <div ref={stageTitleRef} className={styles.stageTitle} data-hero-copy data-guestbook-obstacle aria-hidden="true">
        <p className={styles.stageIntro}><span data-title-part="greeting">{LINE_0}</span></p>
        <p className={styles.stageName}>
          <span data-title-part="given">{LINE_1.slice(0, NAME_BREAK)}</span>{" "}
          <span data-title-part="family">{LINE_1.slice(NAME_BREAK + 1)}</span>
        </p>
        <p className={styles.stageRole} data-title-part="role">{LINE_2}</p>
      </div>

      {/* Discreet top-right controls: Skip intro (typing only) + Sound toggle */}
      <div className={styles.controls} data-landing-controls data-guestbook-obstacle>
        {phase === "typing" && !isDropping && (
          <button
            type="button"
            className={styles.controlBtn}
            onClick={handleSkipIntro}
          >
            Skip intro
          </button>
        )}
        {audioState.supported && (
          <button
            type="button"
            className={styles.controlBtn}
            data-sound-state={soundStatus}
            aria-pressed={soundStatus === "on"}
            aria-label={soundLabel}
            onClick={handleToggleMute}
          >
            <svg
              className={styles.controlIcon}
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              focusable="false"
            >
              <path
                d="M2.5 6.2H5.2L8.6 3.3V12.7L5.2 9.8H2.5V6.2Z"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinejoin="round"
              />
              {soundStatus === "muted" ? (
                <path
                  d="M11 6L14 10M14 6L11 10"
                  stroke="currentColor"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
              ) : (
                <>
                  <path
                    d="M11 5.6C11.9 6.5 11.9 9.5 11 10.4"
                    stroke="currentColor"
                    strokeWidth="1.35"
                    strokeLinecap="round"
                  />
                  <path
                    d="M12.9 3.9C14.7 5.7 14.7 10.3 12.9 12.1"
                    stroke="currentColor"
                    strokeWidth="1.35"
                    strokeLinecap="round"
                  />
                </>
              )}
            </svg>
            <span className={styles.controlLabel}>{soundLabel}</span>
          </button>
        )}
      </div>

      {/* Step 1: Zoomed-in camera-tracking typewriter */}
      {showTypewriter && (
        <div
          className={styles.typeViewport}
          aria-hidden="true"
        >
          <div ref={cameraRigRef} className={styles.cameraRig}>
            <div ref={typeBlockRef} className={styles.typeBlock}>
              {/* The full copy reserves each line's final size from the first frame. */}
              <div className={styles.typeGhost} aria-hidden="true">
                <div ref={line0Ref} className={styles.line0}>
                  <span>{renderTitleCharacters(LINE_0)}</span>
                  <span className={styles.caret} />
                </div>
                <div ref={line1Ref} className={styles.line1}>
                  <span>{renderTitleCharacters(LINE_1.slice(0, -1))}</span>
                  <span className={`${styles.char} ${styles.dot}`}>.</span>
                  <span className={styles.caret} />
                </div>
                <div ref={line2Ref} className={styles.line2}>
                  <span className={styles.taglineGroup}>
                    <span className={styles.roleMarker}>{renderTitleCharacters(LINE_2)}</span>
                    <span className={styles.caret} />
                  </span>
                </div>
              </div>
              {/* Layer 2: live typed characters overlaid on identical grid cell */}
              <div ref={typeLiveRef} className={styles.typeLive}>
                <div className={styles.line0}>
                  <span data-title-part="greeting">{renderTitleCharacters(typedLine0)}</span>
                  {progress.activeLine === 0 && (
                    <span
                      ref={caretRef}
                      className={styles.caret}
                      data-blinking={isWaitingBeforeFirstChar}
                      data-done={progress.done}
                    />
                  )}
                </div>
                <div className={styles.line1}>
                  <span>
                    <span data-title-part="given">{renderTitleCharacters(typedLine1.slice(0, NAME_BREAK))}</span>
                    {typedLine1.length > NAME_BREAK && <span className={styles.char}> </span>}
                    <span data-title-part="family">
                      {renderTitleCharacters(typedFamilyName)}
                      {line1HasDot && <span className={`${styles.char} ${styles.dot}`}>.</span>}
                    </span>
                  </span>
                  {progress.activeLine === 1 && (
                    <span
                      ref={caretRef}
                      className={styles.caret}
                      data-blinking={false}
                      data-done={progress.done}
                    />
                  )}
                </div>
                <div className={styles.line2}>
                  <span className={styles.taglineGroup}>
                    <span className={styles.roleMarker} data-title-part="role" data-highlighted={progress.done}>
                      {renderTitleCharacters(typedLine2)}
                    </span>
                    {progress.activeLine === 2 && (
                      <span
                        ref={caretRef}
                        className={styles.caret}
                        data-blinking={false}
                        data-done={progress.done}
                      />
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Interactive hxever + Comment Wall stage */}
      <div className={styles.stageShell}>
        <Guestbook
          stageRef={stageRef}
          characterBounds={characterBounds}
          characterSettled={characterSettled}
          revealed={stageVisible}
          sharedNoteId={sharedNoteId}
          onInputTick={handleGuestbookInputTick}
          onNotePosted={handleGuestbookNotePosted}
        />
        <div
          ref={characterLayerRef}
          className={styles.characterLayer}
          data-revealed={stageVisible && mascotReady}
          aria-hidden="true"
        >
          {canMountModel && (
            <MascotBoundary onUnavailable={clearPlacement}>
              <ModelCanvas
                loadModel={loadHeroCharacter}
                modelProps={{
                  stageRef,
                  ctaVisible: ctaVisible && !isDropping,
                  onPlacementChange: updatePlacement,
                  onUnavailable: clearPlacement,
                }}
                cameraPosition={cameraPosition}
                fov={30}
              />
            </MascotBoundary>
          )}
        </div>
      </div>

      {/* Step 3: "View work →" CTA appears last in a reserved non-colliding slot */}
      <div className={styles.ctaAnchor} data-landing-cta data-guestbook-obstacle>
        <button
          type="button"
          className={styles.viewWork}
          data-visible={ctaVisible && !isDropping}
          disabled={!ctaVisible || isDropping}
          tabIndex={ctaVisible && !isDropping ? 0 : -1}
          onClick={handleViewWork}
        >
          View work <span aria-hidden="true" className={styles.arrow}>→</span>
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
