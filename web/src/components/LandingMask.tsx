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

type LandingPhase = "typing" | "dissolving" | "stage" | "cta";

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

const INITIAL_AUDIO_STATE: LandingAudioState = {
  muted: false,
  unlocked: false,
  supported: true,
};

function charDelayMs(char: string, lineIndex: 0 | 1 | 2): number {
  const base = lineIndex === 0 ? 56 : lineIndex === 1 ? 62 : 46;
  if (char === ",") return base + 170;
  if (char === ".") return base + 220;
  if (char === "-") return base + 42;
  if (char === " ") return base + 24;
  return base;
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
  startDrop,
  finishDrop,
}: {
  status: Exclude<LandingMaskStatus, "dismissed">;
  startDrop: () => void;
  finishDrop: () => void;
}) {
  const stageRef = useRef<HTMLElement>(null);
  const characterLayerRef = useRef<HTMLDivElement>(null);
  const cameraRigRef = useRef<HTMLDivElement>(null);
  const typeBlockRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);

  const audioRef = useRef<LandingAudioController | null>(null);
  const timersRef = useRef<number[]>([]);
  const dropFinishedRef = useRef(false);

  const [phase, setPhase] = useState<LandingPhase>("typing");
  const [progress, setProgress] = useState<TypeProgress>(INITIAL_PROGRESS);
  const [canMountModel, setCanMountModel] = useState(false);
  const [placement, setPlacement] = useState<CharacterPlacement | null>(null);
  const [audioState, setAudioState] = useState<LandingAudioState>(INITIAL_AUDIO_STATE);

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

  // Preload & mount hxever after initial paint so the typewriter starts at 0ms.
  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (!supportsWebGL()) return;
        preload(MASCOT_MODEL_URL, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });
        setCanMountModel(true);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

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
        const pauseBetweenLines = lineIndex === 0 ? 230 : 290;
        scheduleTimer(() => {
          if (cancelled) return;
          setNextProgress({
            ...progressRef.current,
            activeLine: nextLine,
          });
          // Brief glide so the camera drops smoothly onto the new line before typing.
          scheduleTimer(() => stepCharacter(nextLine, 0), nextLine === 2 ? 150 : 90);
        }, pauseBetweenLines);
        return;
      }

      // Finished typing "Design Engineer": hold beat, then dissolve -> stage -> CTA.
      setNextProgress({ ...progressRef.current, done: true });

      scheduleTimer(() => {
        if (cancelled) return;
        audioRef.current?.playCameraPullback();
        enterPhase("dissolving");

        scheduleTimer(() => {
          if (cancelled) return;
          audioRef.current?.playStageReveal();
          enterPhase("stage");

        }, 480);
      }, 750);
    };

    // Short initial breath so the eye lands on the centered copper caret.
    scheduleTimer(() => stepCharacter(0, 0), 260);

    return () => {
      cancelled = true;
      clearScheduledTimers();
    };
  }, [clearScheduledTimers, scheduleTimer]);

  const mascotReady = placement !== null;
  useEffect(() => {
    if (phase !== "stage") return;
    // Give the figure and notes a beat before the CTA. A slow or unavailable
    // renderer must still leave visitors a way into the portfolio.
    const delay = canMountModel && !mascotReady ? 1800 : 520;
    const timer = window.setTimeout(() => {
      audioRef.current?.playCtaAppear();
      phaseRef.current = "cta";
      setPhase("cta");
    }, delay);
    return () => window.clearTimeout(timer);
  }, [phase, canMountModel, mascotReady]);

  // Smooth damped camera tracking for the zoomed-in typewriter.
  const showTypewriter = phase === "typing" || phase === "dissolving";
  useEffect(() => {
    if (!showTypewriter || prefersReducedMotion()) return;

    const cam = { x: 0, y: 0, scale: 1, initialized: false };
    let lastNow = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;

      const stage = stageRef.current;
      const rig = cameraRigRef.current;
      const block = typeBlockRef.current;
      const caret = caretRef.current;

      if (stage && rig && block) {
        const stageRect = stage.getBoundingClientRect();
        const rigRect = rig.getBoundingClientRect();
        const blockRect = block.getBoundingClientRect();
        const vw = stageRect.width;
        const vh = stageRect.height;

        if (vw > 0 && vh > 0) {
          const currentScale = cam.initialized ? cam.scale : 1;
          const prog = progressRef.current;
          const curPhase = phaseRef.current;

          const isDesktop = vw >= 960;
          const isTablet = vw >= 600 && vw < 960;

          let targetScale: number;
          let localFocusX: number;
          let localFocusY: number;

          const blockLocalX = (blockRect.left - rigRect.left) / currentScale;
          const blockLocalY = (blockRect.top - rigRect.top) / currentScale;
          const blockLocalW = blockRect.width / currentScale;
          const blockLocalH = blockRect.height / currentScale;

          if (!prog.done && caret) {
            const caretRect = caret.getBoundingClientRect();
            localFocusX = (caretRect.left + caretRect.width / 2 - rigRect.left) / currentScale;
            localFocusY = (caretRect.top + caretRect.height / 2 - rigRect.top) / currentScale;

            if (prog.activeLine === 0) {
              targetScale = isDesktop ? 1.08 : isTablet ? 1.0 : 0.94;
            } else if (prog.activeLine === 1) {
              const t1 = prog.line1 / LINE_1.length;
              const [s0, s1] = isDesktop ? [0.98, 0.86] : isTablet ? [0.9, 0.8] : [0.84, 0.74];
              targetScale = s0 + (s1 - s0) * t1;
            } else {
              const t2 = prog.line2 / LINE_2.length;
              const [s0, s1] = isDesktop ? [0.82, 0.74] : isTablet ? [0.76, 0.7] : [0.72, 0.66];
              targetScale = s0 + (s1 - s0) * t2;
            }
          } else {
            // Hold beat & dissolve: frame the complete 3-line lockup dead-center.
            const baseHold = isDesktop ? 0.68 : isTablet ? 0.66 : 0.64;
            const maxFitW = blockLocalW > 0 ? (vw - 48) / blockLocalW : baseHold;
            const maxFitH = blockLocalH > 0 ? (vh - 120) / blockLocalH : baseHold;
            const holdScale = Math.min(baseHold, maxFitW, maxFitH);
            targetScale = curPhase === "dissolving" ? holdScale * 0.9 : holdScale;
            localFocusX = blockLocalX + blockLocalW / 2;
            localFocusY = blockLocalY + blockLocalH / 2;
          }

          const focusScreenX = vw * 0.5;
          const focusScreenY = vh * 0.49;
          const targetX = focusScreenX - localFocusX * targetScale;
          const targetY = focusScreenY - localFocusY * targetScale;

          if (!cam.initialized) {
            cam.x = targetX;
            cam.y = targetY;
            cam.scale = targetScale;
            cam.initialized = true;
            rig.style.opacity = "1";
          } else {
            const posK = 1 - Math.exp(-7.8 * dt);
            const scaleK = 1 - Math.exp(-5.2 * dt);
            cam.x += (targetX - cam.x) * posK;
            cam.y += (targetY - cam.y) * posK;
            cam.scale += (targetScale - cam.scale) * scaleK;
          }

          rig.style.transform = `translate3d(${cam.x.toFixed(2)}px, ${cam.y.toFixed(2)}px, 0) scale(${cam.scale.toFixed(4)})`;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [showTypewriter]);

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
    void audioRef.current?.unlock();
    audioRef.current?.playStageReveal();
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
    void audio.unlock();
    audio.toggleMute();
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

  const stageVisible = phase === "stage" || phase === "cta";
  const ctaVisible = phase === "cta";
  const isDropping = status === "dropping";

  const typedLine0 = LINE_0.slice(0, progress.line0);
  const typedLine1 = LINE_1.slice(0, progress.line1);
  const line1HasDot = typedLine1.endsWith(".");
  const typedLine1Main = line1HasDot ? typedLine1.slice(0, -1) : typedLine1;
  const typedLine2 = LINE_2.slice(0, progress.line2);
  const isWaitingBeforeFirstChar = progress.line0 === 0 && progress.activeLine === 0;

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
      <h1 className="sr-only">Hi, I am Hsu Hsin-Wei. Design Engineer.</h1>
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.vignette} aria-hidden="true" />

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
            data-sound-on={!audioState.muted}
            aria-pressed={!audioState.muted}
            aria-label="Landing sound"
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
              {audioState.muted ? (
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
            <span className={styles.controlLabel}>
              {audioState.muted ? "Muted" : "Sound"}
            </span>
          </button>
        )}
      </div>

      {/* Step 1: Zoomed-in camera-tracking typewriter */}
      {showTypewriter && (
        <div
          className={styles.typeViewport}
          data-dissolving={phase === "dissolving"}
          aria-hidden="true"
        >
          <div ref={cameraRigRef} className={styles.cameraRig}>
            <div ref={typeBlockRef} className={styles.typeBlock}>
              <div className={styles.line0}>
                <span>{typedLine0}</span>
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
                <span>{typedLine1Main}</span>
                {line1HasDot && <span className={styles.dot}>.</span>}
                {progress.activeLine === 1 && (
                  <span
                    ref={caretRef}
                    className={styles.caret}
                    data-blinking={false}
                    data-done={progress.done}
                  />
                )}
              </div>
              <div className={styles.line2} data-started={progress.activeLine === 2}>
                <span className={styles.taglineBar} />
                <span className={styles.taglineGroup}>
                  <span className={styles.taglineText}>{typedLine2}</span>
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
      )}

      {/* Step 2: Interactive hxever + Comment Wall stage */}
      <div className={styles.stageShell}>
        <Guestbook
          stageRef={stageRef}
          characterBounds={characterBounds}
          characterSettled={characterSettled}
          revealed={stageVisible}
          onInputTick={handleGuestbookInputTick}
          onNotePosted={handleGuestbookNotePosted}
        />
        <div
          ref={characterLayerRef}
          className={styles.characterLayer}
          data-revealed={stageVisible}
          aria-hidden="true"
        >
          {canMountModel && (
            <MascotBoundary onUnavailable={clearPlacement}>
              <ModelCanvas
                loadModel={loadHeroCharacter}
                modelProps={{
                  stageRef,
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
  const { status, startDrop, finishDrop } = useLandingMask();
  if (status === "dismissed") return null;
  return (
    <LandingMaskStage
      status={status}
      startDrop={startDrop}
      finishDrop={finishDrop}
    />
  );
}
