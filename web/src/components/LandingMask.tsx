"use client";

import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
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
const TOTAL_CHARS = LINE_0.length + LINE_1.length + LINE_2.length;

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
  const base = lineIndex === 0 ? 82 : lineIndex === 1 ? 90 : 74;
  if (char === ",") return base + 220;
  if (char === ".") return base + 280;
  if (char === "-") return base + 65;
  if (char === " ") return base + 38;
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
  const line0Ref = useRef<HTMLDivElement>(null);
  const line1Ref = useRef<HTMLDivElement>(null);
  const line2Ref = useRef<HTMLDivElement>(null);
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

      // Finished typing "Design Engineer": balanced hold beat, then silky dissolve -> stage -> CTA.
      setNextProgress({ ...progressRef.current, done: true });

      scheduleTimer(() => {
        if (cancelled) return;
        audioRef.current?.playCameraPullback();
        enterPhase("dissolving");

        scheduleTimer(() => {
          if (cancelled) return;
          audioRef.current?.playStageReveal();
          enterPhase("stage");
        }, 620);
      }, 950);
    };

    // Short initial breath so the eye lands calmly on the centered copper caret.
    scheduleTimer(() => stepCharacter(0, 0), 300);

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

  // Calm cinema-gimbal camera tracking for the zoomed-in typewriter.
  const showTypewriter = phase === "typing" || phase === "dissolving";
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!showTypewriter || prefersReducedMotion()) {
      stageEl?.style.setProperty("--mask-glow-x", "50%");
      stageEl?.style.setProperty("--mask-glow-y", "48%");
      return;
    }

    const cam = { x: 0, y: 0, scale: 1, glowX: 50, glowY: 48, initialized: false };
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
          const blockCenterX = blockLocalX + blockLocalW / 2;
          const blockCenterY = blockLocalY + blockLocalH / 2;

          if (!prog.done && caret) {
            const caretRect = caret.getBoundingClientRect();
            const caretLocalX = (caretRect.left + caretRect.width / 2 - rigRect.left) / currentScale;
            const caretLocalY = (caretRect.top + caretRect.height / 2 - rigRect.top) / currentScale;

            const activeLineEl =
              prog.activeLine === 0
                ? line0Ref.current
                : prog.activeLine === 1
                  ? line1Ref.current
                  : line2Ref.current;

            if (activeLineEl) {
              const lineRect = activeLineEl.getBoundingClientRect();
              const lineLocalX = (lineRect.left - rigRect.left) / currentScale;
              const lineLocalW = lineRect.width / currentScale;
              const lineCenterY = (lineRect.top + lineRect.height / 2 - rigRect.top) / currentScale;
              // Softly blended focal point: 70% line center/lead + 30% live caret to prevent horizontal whipping.
              const lineLeadX = lineLocalX + Math.max(lineLocalW, blockLocalW * 0.58) * 0.5;
              const blendedX = lineLeadX * 0.7 + caretLocalX * 0.3;
              const maxExcursion = Math.max(140, blockLocalW * 0.42);
              localFocusX = Math.max(
                blockCenterX - maxExcursion,
                Math.min(blockCenterX + maxExcursion, blendedX),
              );
              localFocusY = lineCenterY;
            } else {
              localFocusX = caretLocalX;
              localFocusY = caretLocalY;
            }

            // Continuous progressive zoom-out across total typing progress (0..1).
            const typedTotal = prog.line0 + prog.line1 + prog.line2;
            const u = Math.min(1, typedTotal / TOTAL_CHARS);
            const easedU = u * 0.65 + u * (2 - u) * 0.35;
            const startScale = isDesktop ? 1.06 : isTablet ? 0.98 : 0.9;
            const endScale = isDesktop ? 0.74 : isTablet ? 0.7 : 0.65;
            const curveScale = startScale + (endScale - startScale) * easedU;
            const softFitW = blockLocalW > 0 ? Math.max(endScale, (vw - 44) / blockLocalW) : startScale;
            targetScale = Math.min(curveScale, softFitW);
          } else {
            // Hold beat & dissolve: smoothly frame the complete 3-line lockup dead-center.
            const baseHold = isDesktop ? 0.68 : isTablet ? 0.66 : 0.62;
            const maxFitW = blockLocalW > 0 ? (vw - 48) / blockLocalW : baseHold;
            const maxFitH = blockLocalH > 0 ? (vh - 120) / blockLocalH : baseHold;
            const holdScale = Math.min(baseHold, maxFitW, maxFitH);
            targetScale = curPhase === "dissolving" ? holdScale * 0.92 : holdScale;
            localFocusX = blockCenterX;
            localFocusY = blockCenterY;
          }

          const focusScreenX = vw * 0.5;
          const focusScreenY = vh * 0.49;
          const targetX = focusScreenX - localFocusX * targetScale;
          const targetY = focusScreenY - localFocusY * targetScale;

          const targetGlowX = prog.done
            ? 50
            : 50 + Math.max(-9, Math.min(9, ((localFocusX - blockCenterX) / Math.max(vw, 1)) * 42));
          const targetGlowY = prog.done
            ? 48
            : 48 + Math.max(-5, Math.min(5, (prog.activeLine - 1) * 3.2));

          if (!cam.initialized) {
            cam.x = targetX;
            cam.y = targetY;
            cam.scale = targetScale;
            cam.glowX = targetGlowX;
            cam.glowY = targetGlowY;
            cam.initialized = true;
            rig.style.opacity = "1";
          } else {
            const posK = 1 - Math.exp(-2.8 * dt);
            const scaleK = 1 - Math.exp(-2.2 * dt);
            const glowK = 1 - Math.exp(-2.0 * dt);
            const maxPanStep = Math.max(240, vw * 0.55) * dt;
            const dx = (targetX - cam.x) * posK;
            const dy = (targetY - cam.y) * posK;
            cam.x += Math.max(-maxPanStep, Math.min(maxPanStep, dx));
            cam.y += Math.max(-maxPanStep, Math.min(maxPanStep, dy));
            cam.scale += (targetScale - cam.scale) * scaleK;
            cam.glowX += (targetGlowX - cam.glowX) * glowK;
            cam.glowY += (targetGlowY - cam.glowY) * glowK;
          }

          rig.style.transform = `translate3d(${cam.x.toFixed(2)}px, ${cam.y.toFixed(2)}px, 0) scale(${cam.scale.toFixed(4)})`;
          stage.style.setProperty("--mask-glow-x", `${cam.glowX.toFixed(2)}%`);
          stage.style.setProperty("--mask-glow-y", `${cam.glowY.toFixed(2)}%`);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      stageEl?.style.setProperty("--mask-glow-x", "50%");
      stageEl?.style.setProperty("--mask-glow-y", "48%");
    };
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

  const stageVisible = phase === "stage" || phase === "cta";
  const ctaVisible = phase === "cta";
  const isDropping = status === "dropping";

  const typedLine0 = LINE_0.slice(0, progress.line0);
  const typedLine1 = LINE_1.slice(0, progress.line1);
  const line1HasDot = typedLine1.endsWith(".");
  const typedLine1Main = line1HasDot ? typedLine1.slice(0, -1) : typedLine1;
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
            data-sound-state={soundStatus}
            aria-pressed={soundStatus === "on"}
            aria-label={soundLabel}
            onClick={handleToggleMute}
          >
            {soundStatus === "locked" && (
              <span className={styles.soundPulse} aria-hidden="true" />
            )}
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
          data-dissolving={phase === "dissolving"}
          aria-hidden="true"
        >
          <div ref={cameraRigRef} className={styles.cameraRig}>
            <div ref={typeBlockRef} className={styles.typeBlock}>
              <div ref={line0Ref} className={styles.line0}>
                <span>
                  {Array.from(typedLine0).map((ch, idx) => (
                    <span key={idx} className={styles.char}>
                      {ch}
                    </span>
                  ))}
                </span>
                {progress.activeLine === 0 && (
                  <span
                    ref={caretRef}
                    className={styles.caret}
                    data-blinking={isWaitingBeforeFirstChar}
                    data-done={progress.done}
                  />
                )}
              </div>
              <div ref={line1Ref} className={styles.line1}>
                <span>
                  {Array.from(typedLine1Main).map((ch, idx) => (
                    <span key={idx} className={styles.char}>
                      {ch}
                    </span>
                  ))}
                </span>
                {line1HasDot && <span className={`${styles.char} ${styles.dot}`}>.</span>}
                {progress.activeLine === 1 && (
                  <span
                    ref={caretRef}
                    className={styles.caret}
                    data-blinking={false}
                    data-done={progress.done}
                  />
                )}
              </div>
              <div ref={line2Ref} className={styles.line2} data-started={progress.activeLine === 2}>
                <span className={styles.taglineBar} />
                <span className={styles.taglineGroup}>
                  <span className={styles.taglineText}>
                    {Array.from(typedLine2).map((ch, idx) => (
                      <span
                        key={idx}
                        className={`${styles.char} ${styles.taglineChar}`}
                        style={{
                          "--char-pct": `${(idx / Math.max(1, LINE_2.length - 1)) * 100}%`,
                        } as CSSProperties}
                      >
                        {ch}
                      </span>
                    ))}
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
