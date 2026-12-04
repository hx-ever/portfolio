"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { EXPERIENCE } from "@/lib/experience";
import styles from "./Experience.module.css";

const FIRST_YEAR = Math.min(...EXPERIENCE.map((entry) => entry.startYear));
const LAST_YEAR = Math.max(...EXPERIENCE.map((entry) => entry.endYear ?? entry.startYear));
const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, index) => FIRST_YEAR + index);
const INITIAL_YEAR = Math.max(FIRST_YEAR, Math.min(LAST_YEAR, 2025));

const MAGNETIC_RADIUS = 0.24;
const MAGNETIC_STRENGTH = 0.55;
const HYSTERESIS = 0.08;
const SETTLE_OMEGA = 28;
const SETTLE_POS_EPS = 0.0005;
const SETTLE_VEL_EPS = 0.005;
const THUMB_HOVER_RADIUS_PX = 16;
const THUMB_GRAB_RADIUS_PX = 22;
const TOUCH_DRAG_THRESHOLD_PX = 4;

function clampYear(value: number) {
  return Math.max(FIRST_YEAR, Math.min(LAST_YEAR, value));
}

function progressForPosition(value: number) {
  return YEARS.length > 1 ? (100 * (clampYear(value) - FIRST_YEAR)) / (LAST_YEAR - FIRST_YEAR) : 100;
}

const INITIAL_SLIDER_STYLE: CSSProperties = {
  "--year-progress": `${progressForPosition(INITIAL_YEAR)}%`,
} as CSSProperties;

function magneticPosition(value: number) {
  const clamped = clampYear(value);
  const stop = Math.round(clamped);
  const delta = clamped - stop;
  const absDelta = Math.abs(delta);
  if (absDelta >= MAGNETIC_RADIUS || absDelta === 0) return clamped;

  const u = absDelta / MAGNETIC_RADIUS;
  const oneMinusU = 1 - u;
  const pull = MAGNETIC_STRENGTH * MAGNETIC_RADIUS * u * oneMinusU * oneMinusU;
  return clampYear(clamped - Math.sign(delta) * pull);
}

function invertMagneticPosition(visual: number) {
  const clamped = clampYear(visual);
  const stop = Math.round(clamped);
  const delta = clamped - stop;
  const absDelta = Math.abs(delta);
  if (absDelta >= MAGNETIC_RADIUS || absDelta === 0) return clamped;

  const targetU = absDelta / MAGNETIC_RADIUS;
  let u = targetU;
  for (let i = 0; i < 4; i += 1) {
    const oneMinusU = 1 - u;
    const f = u - MAGNETIC_STRENGTH * u * oneMinusU * oneMinusU - targetU;
    const df = 1 - MAGNETIC_STRENGTH * oneMinusU * (1 - 3 * u);
    u = Math.max(0, Math.min(1, u - f / df));
  }
  return clampYear(stop + Math.sign(delta) * u * MAGNETIC_RADIUS);
}

function resolvePreviewYear(value: number, currentYear: number) {
  const clamped = clampYear(value);
  if (clamped >= currentYear + 0.5 + HYSTERESIS) {
    return clampYear(Math.floor(clamped + 0.5 - HYSTERESIS));
  }
  if (clamped <= currentYear - 0.5 - HYSTERESIS) {
    return clampYear(Math.ceil(clamped - 0.5 + HYSTERESIS));
  }
  return currentYear;
}

function entriesForYear(targetYear: number) {
  return EXPERIENCE.filter(
    ({ startYear, endYear }) => targetYear >= startYear && (endYear === undefined || targetYear <= endYear),
  );
}

interface ActivePointer {
  id: number;
  pointerType: string;
  startX: number;
  startY: number;
  activated: boolean;
  grabOffset: number;
  trackRect: DOMRect;
  grabbedThumb: boolean;
  resumeTarget: number | null;
}

interface SettleAnimation {
  target: number;
  lastTime: number;
}

export default function Experience() {
  const [previewYear, setPreviewYear] = useState(INITIAL_YEAR);
  const [settledYear, setSettledYear] = useState(INITIAL_YEAR);
  const [dragging, setDragging] = useState(false);
  const [thumbHovered, setThumbHovered] = useState(false);

  const reducedMotion = Boolean(useReducedMotion());

  const sliderRef = useRef<HTMLDivElement | null>(null);
  const rangeRef = useRef<HTMLInputElement | null>(null);
  const trackRef = useRef<HTMLSpanElement | null>(null);
  const renderedPositionRef = useRef(INITIAL_YEAR);
  const rawPositionRef = useRef(INITIAL_YEAR);
  const velocityRef = useRef(0);
  const previewYearRef = useRef(INITIAL_YEAR);
  const reducedMotionRef = useRef(reducedMotion);
  const thumbHoveredRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const stepFrameRef = useRef<(now: number) => void>(() => {});
  const pendingDragRawRef = useRef<number | null>(null);
  const animStateRef = useRef<SettleAnimation | null>(null);
  const lastPointerEndTimeRef = useRef(0);
  const activePointerRef = useRef<ActivePointer | null>(null);

  const entries = entriesForYear(previewYear);
  const settledEntries = entriesForYear(settledYear);

  const paintVisualPosition = useCallback((pos: number) => {
    sliderRef.current?.style.setProperty("--year-progress", `${progressForPosition(pos)}%`);
  }, []);

  const updatePreview = useCallback((nextYear: number) => {
    if (nextYear === previewYearRef.current) return;
    previewYearRef.current = nextYear;
    setPreviewYear(nextYear);
  }, []);

  const updateThumbHovered = useCallback((hovered: boolean) => {
    if (hovered === thumbHoveredRef.current) return;
    thumbHoveredRef.current = hovered;
    setThumbHovered(hovered);
  }, []);

  const scheduleFrame = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = requestAnimationFrame((now) => {
      stepFrameRef.current(now);
    });
  }, []);

  const isReducedMotion = useCallback(
    () =>
      reducedMotionRef.current ||
      (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches),
    [],
  );

  useLayoutEffect(() => {
    reducedMotionRef.current = reducedMotion;
    paintVisualPosition(renderedPositionRef.current);
  }, [reducedMotion, paintVisualPosition]);

  useEffect(() => {
    stepFrameRef.current = (now: number) => {
      rafIdRef.current = null;

      if (pendingDragRawRef.current !== null) {
        const raw = pendingDragRawRef.current;
        pendingDragRawRef.current = null;
        rawPositionRef.current = raw;
        const visual = isReducedMotion() ? raw : magneticPosition(raw);
        renderedPositionRef.current = visual;
        paintVisualPosition(visual);
        updatePreview(resolvePreviewYear(visual, previewYearRef.current));
        return;
      }

      const anim = animStateRef.current;
      if (!anim) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - anim.lastTime) / 1000));
      anim.lastTime = now;

      const x0 = renderedPositionRef.current - anim.target;
      const v0 = velocityRef.current;
      const exp = Math.exp(-SETTLE_OMEGA * dt);
      const c = v0 + SETTLE_OMEGA * x0;
      const nextX = anim.target + exp * (x0 + c * dt);
      const nextV = exp * (v0 - SETTLE_OMEGA * c * dt);

      if (Math.abs(nextX - anim.target) <= SETTLE_POS_EPS && Math.abs(nextV) <= SETTLE_VEL_EPS) {
        renderedPositionRef.current = anim.target;
        rawPositionRef.current = anim.target;
        velocityRef.current = 0;
        animStateRef.current = null;
        paintVisualPosition(anim.target);
        setSettledYear(anim.target);
      } else {
        renderedPositionRef.current = nextX;
        velocityRef.current = nextV;
        paintVisualPosition(nextX);
        scheduleFrame();
      }
    };
  }, [isReducedMotion, paintVisualPosition, scheduleFrame, updatePreview]);

  useEffect(() => {
    const input = rangeRef.current;
    if (!input) return;

    const handleTouchMove = (event: TouchEvent) => {
      if (activePointerRef.current?.activated && event.cancelable) {
        event.preventDefault();
      }
    };

    input.addEventListener("touchmove", handleTouchMove, { passive: false });
    return () => {
      input.removeEventListener("touchmove", handleTouchMove);
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  const startSettle = useCallback(
    (targetYear: number, preserveVelocity: boolean) => {
      const target = clampYear(Math.round(targetYear));
      pendingDragRawRef.current = null;
      updatePreview(target);

      if (isReducedMotion() || Math.abs(renderedPositionRef.current - target) <= SETTLE_POS_EPS) {
        if (rafIdRef.current !== null) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        animStateRef.current = null;
        velocityRef.current = 0;
        renderedPositionRef.current = target;
        rawPositionRef.current = target;
        paintVisualPosition(target);
        setSettledYear(target);
        return;
      }

      if (!preserveVelocity) {
        velocityRef.current = 0;
      } else {
        const displacement = target - renderedPositionRef.current;
        if (displacement === 0) {
          velocityRef.current = 0;
        } else if (Math.sign(velocityRef.current) === Math.sign(displacement)) {
          const maxSpeed = SETTLE_OMEGA * Math.abs(displacement);
          if (Math.abs(velocityRef.current) > maxSpeed) {
            velocityRef.current = Math.sign(displacement) * maxSpeed;
          }
        }
      }

      animStateRef.current = { target, lastTime: performance.now() };
      scheduleFrame();
    },
    [isReducedMotion, paintVisualPosition, scheduleFrame, updatePreview],
  );

  function pointerToYear(clientX: number, rect: DOMRect) {
    if (rect.width <= 0) return renderedPositionRef.current;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return FIRST_YEAR + ratio * (LAST_YEAR - FIRST_YEAR);
  }

  function computeGrabOffset(clientX: number, rect: DOMRect, grabbedThumb: boolean) {
    if (!grabbedThumb) return 0;
    const rawStart = isReducedMotion()
      ? renderedPositionRef.current
      : invertMagneticPosition(renderedPositionRef.current);
    return pointerToYear(clientX, rect) - rawStart;
  }

  function currentThumbX(rect: DOMRect) {
    return rect.left + (rect.width * progressForPosition(renderedPositionRef.current)) / 100;
  }

  function handlePointerDown(event: PointerEvent<HTMLInputElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (activePointerRef.current !== null) return;

    const trackRect = trackRef.current?.getBoundingClientRect();
    if (!trackRect) return;

    const grabbedThumb = Math.abs(event.clientX - currentThumbX(trackRect)) <= THUMB_GRAB_RADIUS_PX;
    const resumeTarget = animStateRef.current?.target ?? null;

    if (event.pointerType === "touch") {
      if (grabbedThumb && animStateRef.current !== null) {
        animStateRef.current = null;
        velocityRef.current = 0;
      }
      activePointerRef.current = {
        id: event.pointerId,
        pointerType: "touch",
        startX: event.clientX,
        startY: event.clientY,
        activated: false,
        grabOffset: computeGrabOffset(event.clientX, trackRect, grabbedThumb),
        trackRect,
        grabbedThumb,
        resumeTarget,
      };
      return;
    }

    animStateRef.current = null;
    velocityRef.current = 0;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}

    const grabOffset = computeGrabOffset(event.clientX, trackRect, grabbedThumb);
    activePointerRef.current = {
      id: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      activated: true,
      grabOffset,
      trackRect,
      grabbedThumb,
      resumeTarget: null,
    };
    setDragging(true);

    if (grabbedThumb) {
      rawPositionRef.current = isReducedMotion()
        ? renderedPositionRef.current
        : invertMagneticPosition(renderedPositionRef.current);
    } else {
      pendingDragRawRef.current = pointerToYear(event.clientX, trackRect);
      scheduleFrame();
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLInputElement>) {
    const active = activePointerRef.current;
    if (active && active.id === event.pointerId) {
      if (!active.activated) {
        const dx = event.clientX - active.startX;
        const dy = event.clientY - active.startY;
        if (Math.abs(dx) < TOUCH_DRAG_THRESHOLD_PX || Math.abs(dx) < Math.abs(dy)) return;

        active.activated = true;
        animStateRef.current = null;
        velocityRef.current = 0;
        active.trackRect = trackRef.current?.getBoundingClientRect() ?? active.trackRect;
        active.grabOffset = computeGrabOffset(active.startX, active.trackRect, active.grabbedThumb);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {}
        setDragging(true);
      }

      pendingDragRawRef.current = clampYear(pointerToYear(event.clientX, active.trackRect) - active.grabOffset);
      scheduleFrame();
      return;
    }

    if (event.pointerType !== "mouse") return;
    const trackRect = trackRef.current?.getBoundingClientRect();
    if (!trackRect) return;
    updateThumbHovered(Math.abs(event.clientX - currentThumbX(trackRect)) <= THUMB_HOVER_RADIUS_PX);
  }

  function finishPointer(event: PointerEvent<HTMLInputElement>, cancelled: boolean) {
    const active = activePointerRef.current;
    if (!active || active.id !== event.pointerId) return;

    activePointerRef.current = null;
    lastPointerEndTimeRef.current = performance.now();
    setDragging(false);

    if (!active.activated) {
      const movedDistance = Math.hypot(event.clientX - active.startX, event.clientY - active.startY);
      if (cancelled || movedDistance > 10) {
        if (active.resumeTarget !== null) {
          startSettle(active.resumeTarget, false);
        }
        return;
      }
      const tappedYear = Math.round(pointerToYear(event.clientX, active.trackRect));
      startSettle(tappedYear, false);
      return;
    }

    if (pendingDragRawRef.current !== null) {
      const raw = pendingDragRawRef.current;
      pendingDragRawRef.current = null;
      rawPositionRef.current = raw;
      const visual = isReducedMotion() ? raw : magneticPosition(raw);
      renderedPositionRef.current = visual;
      paintVisualPosition(visual);
    }

    const nearestYear = clampYear(Math.round(renderedPositionRef.current));
    startSettle(nearestYear, false);

    if (event.pointerType === "mouse") {
      const trackRect = trackRef.current?.getBoundingClientRect();
      if (trackRect) {
        updateThumbHovered(Math.abs(event.clientX - currentThumbX(trackRect)) <= THUMB_HOVER_RADIUS_PX);
      }
    }
  }

  function changeYearWithKey(event: KeyboardEvent<HTMLInputElement>) {
    const current = previewYearRef.current;
    const stops: Record<string, number> = {
      ArrowLeft: current - 1,
      ArrowDown: current - 1,
      PageDown: current - 1,
      ArrowRight: current + 1,
      ArrowUp: current + 1,
      PageUp: current + 1,
      Home: FIRST_YEAR,
      End: LAST_YEAR,
    };
    const next = stops[event.key];
    if (next === undefined) return;
    event.preventDefault();
    startSettle(next, true);
  }

  return (
    <section id="experience" className={styles.section}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>
          Experience · {FIRST_YEAR} — {LAST_YEAR}
        </p>
        <h1>
          Where I&rsquo;ve been<span>.</span>
        </h1>
      </header>

      <div className={styles.scrubber}>
        <div className={styles.scrubberHeader}>
          <label htmlFor="experience-year" className="sr-only">Year</label>
          <span className={styles.readout} aria-hidden="true">
            {previewYear}
          </span>
        </div>
        <div
          ref={sliderRef}
          className={styles.slider}
          data-dragging={dragging}
          data-thumb-hovered={thumbHovered}
          style={INITIAL_SLIDER_STYLE}
        >
          <input
            ref={rangeRef}
            type="range"
            id="experience-year"
            className={styles.range}
            min={FIRST_YEAR}
            max={LAST_YEAR}
            step={1}
            value={previewYear}
            aria-valuetext={String(previewYear)}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerLeave={() => updateThumbHovered(false)}
            onPointerUp={(event) => finishPointer(event, false)}
            onPointerCancel={(event) => finishPointer(event, true)}
            onLostPointerCapture={(event) => {
              if (event.pointerType === "touch") return;
              finishPointer(event, false);
            }}
            onKeyDown={changeYearWithKey}
            onChange={(event) => {
              if (activePointerRef.current !== null || performance.now() - lastPointerEndTimeRef.current < 100) {
                return;
              }
              const stop = Math.round(event.currentTarget.valueAsNumber);
              if (Number.isNaN(stop)) return;
              startSettle(stop, true);
            }}
          />
          <span ref={trackRef} className={styles.visualTrack} aria-hidden="true">
            <span className={styles.fill} />
            {YEARS.map((value, index) => (
              <span
                key={value}
                className={styles.notch}
                style={{ left: `${(100 * index) / Math.max(1, YEARS.length - 1)}%` }}
              />
            ))}
            <span className={styles.thumbAnchor}>
              <span className={styles.thumb} />
            </span>
          </span>
        </div>
        <div className={styles.ticks} role="group" aria-label="Jump to a year">
          {YEARS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === previewYear}
              onClick={() => startSettle(value, true)}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      <p className={styles.result}>
        {entries.length} {entries.length === 1 ? "entry" : "entries"} in {previewYear}
      </p>
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {settledEntries.length} {settledEntries.length === 1 ? "entry" : "entries"} in {settledYear}
      </p>
      <div className={styles.entries}>
        <AnimatePresence initial={false} mode="popLayout">
          {entries.map((entry) => (
            <motion.article
              key={entry.id}
              className={styles.entry}
              layout={reducedMotion ? false : "position"}
              layoutDependency={previewYear}
              initial={reducedMotion ? false : { opacity: 0, y: 7 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -5 }}
              transition={{ duration: reducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <p className={styles.dates}>
                {entry.startYear} — {entry.endYear}
                {entry.qualifier && ` · ${entry.qualifier}`}
              </p>
              <h2>{entry.title}</h2>
              <p className={styles.org}>{entry.org}</p>
              <p className={styles.description}>{entry.description}</p>
            </motion.article>
          ))}
        </AnimatePresence>
      </div>
    </section>
  );
}
