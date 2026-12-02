"use client";

import {
  useCallback, useEffect, useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type FormEvent, type RefObject,
} from "react";
import {
  getDeviceSummary,
  signTraceRequest,
  type DeviceIdentitySummary,
  type DeviceProofPayload,
} from "@/lib/deviceIdentity";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import {
  packGuestbookScene, sceneHorizontalOverhead,
  type GuestbookLayout, type SceneRect,
} from "./guestbookLayout";
import styles from "./Guestbook.module.css";

type Note = {
  id: string;
  message: string;
  createdAt?: string;
  updatedAt?: string;
};
type TracesResponse = {
  marks: Note[];
  ownMarkId?: string | null;
  challenge?: string;
};
type TraceMutationResponse = {
  mark?: Note;
  ownMarkId?: string | null;
  challenge?: string;
  error?: string;
  code?: string;
};
type Feedback = { kind: "validation" | "error" | "success"; text: string };
type GuestbookProps = {
  stageRef: RefObject<HTMLElement | null>;
  characterBounds: SceneRect | null;
  characterSettled: boolean;
  revealed?: boolean;
  onInputTick?: () => void;
  onNotePosted?: () => void;
};

const NOTE_LIMIT = 12;
const POLL_INTERVAL = 20_000;
const MAX_MESSAGE_LENGTH = 180;
const COMPACT_LONG_WEIGHT = 72;
const SUCCESS_DISMISS_MS = 4_000;
const FLIGHT_DURATION_MS = 880;
const FLIGHT_LAUNCH_RESET_MS = 520;
const FLIGHT_ARRIVAL_PULSE_MS = 650;
const FLIGHT_SAMPLES = 32;
const LOAD_ERROR = "Couldn’t load notes. Please try again.";
const EMPTY_EDIT_MESSAGE = "Your note can’t be empty — notes can be edited, not deleted.";

type NoteFlight = {
  markId: string;
  startX: number;
  startY: number;
  target: Point2D | null;
};

type Point2D = { x: number; y: number };

function smoothstep(edge0: number, edge1: number, x: number) {
  const v = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return v * v * (3 - 2 * v);
}

function cubicPoint(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  p3x: number,
  p3y: number,
  s: number,
) {
  const inv = 1 - s;
  const inv2 = inv * inv;
  const s2 = s * s;
  return {
    x: inv2 * inv * p0x + 3 * inv2 * s * p1x + 3 * inv * s2 * p2x + s2 * s * p3x,
    y: inv2 * inv * p0y + 3 * inv2 * s * p1y + 3 * inv * s2 * p2y + s2 * s * p3y,
    dxdt: 3 * inv2 * (p1x - p0x) + 6 * inv * s * (p2x - p1x) + 3 * s2 * (p3x - p2x),
    dydt: 3 * inv2 * (p1y - p0y) + 6 * inv * s * (p2y - p1y) + 3 * s2 * (p3y - p2y),
  };
}

function buildSmoothPath(points: readonly Point2D[]): string {
  if (points.length < 2) return "";
  let d = `M${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) * 0.5;
    const midY = (points[i].y + points[i + 1].y) * 0.5;
    d += ` Q${points[i].x.toFixed(2)} ${points[i].y.toFixed(2)} ${midX.toFixed(2)} ${midY.toFixed(2)}`;
  }
  const last = points[points.length - 1];
  d += ` L${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
  return d;
}

function isLongNote(message: string) {
  let weight = 0;
  for (const ch of message) {
    weight += ch.charCodeAt(0) > 0x2e7f ? 1.8 : 1;
    if (weight >= COMPACT_LONG_WEIGHT) return true;
  }
  return false;
}

async function getNotes(
  signal: AbortSignal,
  keyFingerprint?: string,
): Promise<TracesResponse> {
  const headers: Record<string, string> = {};
  if (keyFingerprint) {
    headers["X-Device-Key"] = keyFingerprint;
  }
  const response = await fetch(`/api/traces?limit=${NOTE_LIMIT}`, { headers, signal });
  if (!response.ok) throw new Error(LOAD_ERROR);
  return response.json();
}

// Keep the resting figure's space clear even when WebGL never supplies bounds.
function fallbackBounds(
  width: number,
  height: number,
  top: number,
  bottom: number,
  compactLong: boolean,
  hasCopy: boolean,
): SceneRect {
  const stacked = width <= 860 || height <= 530;
  const room = Math.max(0, bottom - top);
  if (compactLong && width <= 520 && height > width) {
    const left = Math.round(width * 0.62);
    const span = Math.max(40, width - 8 - left);
    return { x: left, y: top, width: span, height: room };
  }
  const center = width * (stacked || !hasCopy ? 0.5 : 0.73);
  const span = Math.min(width * (stacked ? 0.46 : hasCopy ? 0.41 : 0.28), room * 0.55);
  return { x: center - span / 2, y: top, width: span, height: room };
}

export default function Guestbook({
  stageRef,
  characterBounds,
  characterSettled,
  revealed = true,
  onInputTick,
  onNotePosted,
}: GuestbookProps) {
  const overlay = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const sendBtnRef = useRef<HTMLButtonElement>(null);
  const flightSvgRef = useRef<SVGSVGElement>(null);
  const flightGlowPathRef = useRef<SVGPathElement>(null);
  const flightPrimaryPathRef = useRef<SVGPathElement>(null);
  const flightSecondaryPathRef = useRef<SVGPathElement>(null);
  const flightGradPrimaryRef = useRef<SVGLinearGradientElement>(null);
  const flightGradSecondaryRef = useRef<SVGLinearGradientElement>(null);
  const flightArrowGroupRef = useRef<SVGGElement>(null);
  const noteFlightRef = useRef<NoteFlight | null>(null);
  const flightRafRef = useRef<number>(0);
  const arrivalTimerRef = useRef<number>(0);
  const previousLayout = useRef<GuestbookLayout | undefined>(undefined);
  const liveRead = useRef<AbortController | null>(null);
  const posting = useRef<AbortController | null>(null);
  const deviceSummaryRef = useRef<Promise<DeviceIdentitySummary | null> | null>(null);
  const challengeRef = useRef<string | null>(null);
  const flightUid = useId().replace(/:/g, "");
  const [marks, setMarks] = useState<Note[]>([]);
  const [liveError, setLiveError] = useState(false);
  const [ownMarkId, setOwnMarkId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [arrivingMarkId, setArrivingMarkId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const resetFlightVisuals = useCallback(() => {
    const svg = flightSvgRef.current;
    if (svg) svg.style.opacity = "0";
    flightGlowPathRef.current?.setAttribute("d", "");
    flightPrimaryPathRef.current?.setAttribute("d", "");
    flightSecondaryPathRef.current?.setAttribute("d", "");
    const arrow = flightArrowGroupRef.current;
    arrow?.setAttribute("opacity", "0");
    arrow?.removeAttribute("transform");
  }, []);

  const startFlight = useCallback(
    (flight: NoteFlight, target: Point2D) => {
      if (prefersReducedMotion()) {
        noteFlightRef.current = null;
        return;
      }
      const svg = flightSvgRef.current;
      const glowPath = flightGlowPathRef.current;
      const primaryPath = flightPrimaryPathRef.current;
      const secondaryPath = flightSecondaryPathRef.current;
      const gradPrimary = flightGradPrimaryRef.current;
      const gradSecondary = flightGradSecondaryRef.current;
      const arrowGroup = flightArrowGroupRef.current;
      if (!svg || !glowPath || !primaryPath || !secondaryPath || !gradPrimary || !gradSecondary || !arrowGroup) {
        return;
      }

      cancelAnimationFrame(flightRafRef.current);
      window.clearTimeout(arrivalTimerRef.current);
      resetFlightVisuals();

      setArrivingMarkId(null);
      setLaunching(true);
      svg.style.opacity = "1";

      const { startX, startY, markId } = flight;
      let previousTime: number | undefined;
      let elapsed = 0;
      let iconHidden = true;
      let arrivalTriggered = false;

      const tick = (now: number) => {
        // The first rendered frame stays at the button even if the save causes a slow frame.
        elapsed += Math.min(50, Math.max(0, now - (previousTime ?? now)));
        previousTime = now;
        if (iconHidden && elapsed >= FLIGHT_LAUNCH_RESET_MS) {
          iconHidden = false;
          setLaunching(false);
        }
        const t = Math.min(1, elapsed / FLIGHT_DURATION_MS);
        const head = 1 - (1 - t) ** 2;
        const dx = target.x - startX;
        const side = dx < 0 ? -1 : 1;
        const lateralArc = side * Math.min(54, Math.max(28, Math.abs(dx) * 0.16));
        const lift = startY - target.y;
        const p1y = startY - lift * 0.22;
        const p2x = (startX + target.x) / 2 + lateralArc;
        const p2y = target.y + lift * 0.22;
        const trailSpan = 0.44 * (1 - Math.pow(t, 2.2) * 0.72);
        const tail = Math.max(0, head - trailSpan);

        const trailAlpha = smoothstep(0.02, 0.14, t) * (1 - smoothstep(0.60, 1.0, t));
        const arrowAlpha = smoothstep(0.0, 0.08, t) * (1 - smoothstep(0.64, 1.0, t));

        const primaryPts: Point2D[] = [];
        const secondaryPts: Point2D[] = [];
        const span = head - tail;

        if (span > 0.002) {
          for (let i = 0; i <= FLIGHT_SAMPLES; i++) {
            const u = i / FLIGHT_SAMPLES;
            const s = tail + span * u;
            const pt = cubicPoint(startX, startY, startX, p1y, p2x, p2y, target.x, target.y, s);
            const len = Math.hypot(pt.dxdt, pt.dydt) || 1;
            const nx = -pt.dydt / len;
            const ny = pt.dxdt / len;
            const env = Math.sin(Math.PI * u);
            const damp = 1 - 0.35 * t;
            const ampPrimary = 10 * damp * env * Math.sin(u * Math.PI * 3.5 + t * 5.0);
            const ampSecondary = 6.8 * damp * env * Math.sin(u * Math.PI * 4.2 + t * 6.4 + 1.35);
            primaryPts.push({ x: pt.x + nx * ampPrimary, y: pt.y + ny * ampPrimary });
            secondaryPts.push({ x: pt.x + nx * ampSecondary, y: pt.y + ny * ampSecondary });
          }

          const firstPt = primaryPts[0];
          const lastPt = primaryPts[primaryPts.length - 1];
          const x1 = firstPt.x.toFixed(2);
          const y1 = firstPt.y.toFixed(2);
          const x2 = lastPt.x.toFixed(2);
          const y2 = lastPt.y.toFixed(2);
          gradPrimary.setAttribute("x1", x1);
          gradPrimary.setAttribute("y1", y1);
          gradPrimary.setAttribute("x2", x2);
          gradPrimary.setAttribute("y2", y2);
          gradSecondary.setAttribute("x1", x1);
          gradSecondary.setAttribute("y1", y1);
          gradSecondary.setAttribute("x2", x2);
          gradSecondary.setAttribute("y2", y2);

          const primaryD = buildSmoothPath(primaryPts);
          const secondaryD = buildSmoothPath(secondaryPts);
          glowPath.setAttribute("d", primaryD);
          glowPath.setAttribute("opacity", (trailAlpha * 0.26).toFixed(3));
          primaryPath.setAttribute("d", primaryD);
          primaryPath.setAttribute("opacity", (trailAlpha * 0.96).toFixed(3));
          secondaryPath.setAttribute("d", secondaryD);
          secondaryPath.setAttribute("opacity", (trailAlpha * 0.64).toFixed(3));
        } else {
          glowPath.setAttribute("d", "");
          primaryPath.setAttribute("d", "");
          secondaryPath.setAttribute("d", "");
        }

        const tip = cubicPoint(startX, startY, startX, p1y, p2x, p2y, target.x, target.y, head);
        const angleDeg = (Math.atan2(tip.dydt, tip.dxdt) * 180) / Math.PI + 90;
        const arrowScale = 1.12 - 0.3 * t;
        arrowGroup.setAttribute(
          "transform",
          `translate(${tip.x.toFixed(2)} ${tip.y.toFixed(2)}) rotate(${angleDeg.toFixed(2)}) scale(${arrowScale.toFixed(3)})`,
        );
        arrowGroup.setAttribute("opacity", arrowAlpha.toFixed(3));

        if (!arrivalTriggered && t >= 0.85) {
          arrivalTriggered = true;
          setArrivingMarkId(markId);
          arrivalTimerRef.current = window.setTimeout(() => {
            setArrivingMarkId((current) => (current === markId ? null : current));
          }, FLIGHT_ARRIVAL_PULSE_MS);
        }

        if (t < 1) {
          flightRafRef.current = requestAnimationFrame(tick);
        } else {
          flightRafRef.current = 0;
          if (noteFlightRef.current === flight) noteFlightRef.current = null;
          resetFlightVisuals();
        }
      };

      flightRafRef.current = requestAnimationFrame(tick);
    },
    [resetFlightVisuals],
  );

  useEffect(() => {
    return () => {
      cancelAnimationFrame(flightRafRef.current);
      window.clearTimeout(arrivalTimerRef.current);
    };
  }, []);

  const syncOwnMarkId = useCallback((nextId: string | null) => {
    setOwnMarkId(nextId);
    setSavedId(nextId);
  }, []);

  const resolveDeviceSummary = useCallback((): Promise<DeviceIdentitySummary | null> => {
    if (!deviceSummaryRef.current) {
      deviceSummaryRef.current = getDeviceSummary().catch(() => {
        deviceSummaryRef.current = null;
        return null;
      });
    }
    return deviceSummaryRef.current;
  }, []);

  const refresh = useCallback(async () => {
    if (liveRead.current || posting.current) return;
    const controller = new AbortController();
    liveRead.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), POLL_INTERVAL);
    try {
      const summary = await resolveDeviceSummary();
      if (controller.signal.aborted) return;
      const {
        marks: latest,
        ownMarkId: latestOwnMarkId,
        challenge: latestChallenge,
      } = await getNotes(controller.signal, summary?.keyFingerprint);
      if (!controller.signal.aborted) {
        if (Array.isArray(latest)) {
          setMarks((current) => (
            current.length === latest.length
            && current.every(
              (note, i) => note.id === latest[i].id && note.message === latest[i].message,
            )
              ? current
              : latest
          ));
        }
        if (typeof latestChallenge === "string" && latestChallenge) {
          challengeRef.current = latestChallenge;
        }
        if (typeof latestOwnMarkId === "string" && latestOwnMarkId) {
          syncOwnMarkId(latestOwnMarkId);
        } else if (latestOwnMarkId === null && summary?.keyFingerprint && Array.isArray(latest)) {
          setOwnMarkId((prev) => (prev && latest.some((note) => note.id === prev) ? prev : null));
          setSavedId((prev) => (prev && latest.some((note) => note.id === prev) ? prev : null));
        }
        setLiveError(false);
      }
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") setLiveError(true);
    } finally {
      window.clearTimeout(timeout);
      if (liveRead.current === controller) liveRead.current = null;
    }
  }, [resolveDeviceSummary, syncOwnMarkId]);

  useEffect(() => {
    if (!revealed) return;
    const stage = stageRef.current;
    if (!stage) return;
    let painted = false;
    let intersects = stage.getBoundingClientRect().bottom > 0 && stage.getBoundingClientRect().top < window.innerHeight;
    let interval: number | undefined;
    function sync() {
      const active = painted && intersects && document.visibilityState === "visible";
      if (active && interval === undefined) {
        void refresh();
        interval = window.setInterval(refresh, POLL_INTERVAL);
      } else if (!active) {
        window.clearInterval(interval);
        interval = undefined;
        liveRead.current?.abort();
        liveRead.current = null;
      }
    }
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        painted = true;
        sync();
      });
    });
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      intersects = entry.isIntersecting;
      sync();
    });
    observer?.observe(stage);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.clearInterval(interval);
      liveRead.current?.abort();
      liveRead.current = null;
      posting.current?.abort();
    };
  }, [stageRef, refresh, revealed]);

  const notesReady = revealed && characterSettled;
  // Keep the wider phone layout when a short note follows a long one.
  const needsWideNotes = marks.slice(0, 3).some(({ message }) => isLongNote(message));
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.dataset.guestbookCompactLong = String(needsWideNotes);
    return () => {
      delete stage.dataset.guestbookCompactLong;
    };
  }, [stageRef, needsWideNotes]);

  useEffect(() => {
    if (feedback?.kind !== "success") return;
    const timer = window.setTimeout(() => setFeedback(null), SUCCESS_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    const stage = stageRef.current;
    const layer = overlay.current;
    const field = input.current;
    if (!stage || !layer || !field) return;
    const viewport = window.visualViewport;
    function sync() {
      if (!stage || !layer) return;
      const focused = document.activeElement === field;
      // Keep the dock under a tapping finger while focus moves to Send and
      // the keyboard is still animating out.
      const editing = focused || layer.dataset.typing === "true";
      const inset = editing && viewport && viewport.scale === 1
        ? Math.max(0, stage.getBoundingClientRect().bottom - (viewport.offsetTop + viewport.height)) : 0;
      layer.style.setProperty("--keyboard-inset", `${inset}px`);
      layer.dataset.typing = String(inset > 40);
    }
    field.addEventListener("focus", sync);
    field.addEventListener("blur", sync);
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    window.addEventListener("scroll", sync, { passive: true });
    return () => {
      field.removeEventListener("focus", sync);
      field.removeEventListener("blur", sync);
      viewport?.removeEventListener("resize", sync);
      viewport?.removeEventListener("scroll", sync);
      window.removeEventListener("scroll", sync);
    };
  }, [stageRef]);

  useLayoutEffect(() => {
    if (!marks.length) {
      previousLayout.current = undefined;
      return;
    }
    const stage = stageRef.current;
    const field = list.current;
    if (!stage || !field || !notesReady) return;
    const lanes = Array.from(field.children) as HTMLLIElement[];
    const obstacleSet = new Set(
      stage.querySelectorAll<HTMLElement>(
        "[data-guestbook-obstacle], [data-landing-cta], [data-landing-controls]",
      ),
    );
    const nav = document.querySelector<HTMLElement>('nav[aria-label="Primary"]');
    const copy = stage.querySelector<HTMLElement>("[data-hero-copy]");
    const dock = stage.querySelector<HTMLElement>("[data-hero-dock]");
    const controls = stage.querySelector<HTMLElement>("[data-landing-controls]");
    const cta = stage.querySelector<HTMLElement>("[data-landing-cta]");
    if (nav && !controls) obstacleSet.add(nav);
    const status = overlay.current?.querySelector<HTMLElement>('[role="status"]');
    if (status) obstacleSet.add(status);
    const elements = Array.from(obstacleSet);
    function measure() {
      if (!stage || !field) return;
      const { width, height, left, top } = stage.getBoundingClientRect();
      const stacked = width <= 860 || height <= 530;
      const compactLong = needsWideNotes && width <= 520 && height > width;
      const ceilingTarget = stacked ? (copy ?? controls) : (copy ? nav : controls);
      const ceilingRect = ceilingTarget?.getBoundingClientRect();
      const ceiling =
        ceilingRect && ceilingRect.width > 0 && ceilingRect.height > 0
          ? ceilingRect.bottom
          : top + (copy ? 0 : 56);
      const dockRect = dock?.getBoundingClientRect();
      const dockTop =
        dockRect && dockRect.width > 0 && dockRect.height > 0
          ? dockRect.top
          : top + height;
      const dockFloor =
        dockRect && dockRect.width > 0 && dockRect.height > 0
          ? dockRect.top - top
          : undefined;
      const ctaRect = cta?.getBoundingClientRect();
      const ctaTop = ctaRect && ctaRect.width > 0 && ctaRect.height > 0 ? ctaRect.top : top + height;
      const anchorFloor = Math.min(dockTop, ctaTop);
      const anchor = characterBounds ?? fallbackBounds(width, height, ceiling - top, anchorFloor - top, compactLong, Boolean(copy));
      // In portrait, constrain bubble width to the available side clearance
      // beside the resting figure without collapsing bubbles outside portrait.
      const sideRoom = Math.max(anchor.x, width - anchor.x - anchor.width);
      const bubbleRoom = Math.max(44, Math.floor(sideRoom - sceneHorizontalOverhead(width) - 1));
      field.style.setProperty("--bubble-room", `${bubbleRoom}px`);
      const obstacles = elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.left - left, y: rect.top - top, width: rect.width, height: rect.height };
      }).filter((rect) => rect.width > 0 && rect.height > 0);
      const notes = lanes.map((lane, index) => {
        const rect = lane.getBoundingClientRect();
        return { id: marks[index].id, width: Math.ceil(rect.width), height: Math.ceil(rect.height) };
      });
      const layout = packGuestbookScene({
        width,
        height,
        notes,
        obstacles,
        anchor,
        maxNotes: marks.length,
        floor: dockFloor,
        previous: previousLayout.current,
      });
      lanes.forEach((lane, index) => {
        const bubble = layout.bubbles.get(notes[index].id);
        lane.dataset.placed = String(Boolean(bubble));
        if (!bubble) return;
        lane.style.setProperty("--bubble-x", `${bubble.x}px`);
        lane.style.setProperty("--bubble-y", `${bubble.y}px`);
      });
      previousLayout.current = layout;

      const flight = noteFlightRef.current;
      if (flight) {
        const bubblePos = layout.bubbles.get(flight.markId);
        const noteIndex = notes.findIndex((entry) => entry.id === flight.markId);
        if (bubblePos && noteIndex !== -1) {
          const target = {
            x: bubblePos.x + notes[noteIndex].width * 0.5,
            y: bubblePos.y + notes[noteIndex].height * 0.5,
          };
          if (flight.target) {
            Object.assign(flight.target, target);
          } else {
            flight.target = target;
            startFlight(flight, target);
          }
        }
      }
    }
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    [stage, ...elements, ...lanes].forEach((element) => observer?.observe(element));
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    window.visualViewport?.addEventListener("resize", measure);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
      window.visualViewport?.removeEventListener("resize", measure);
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [stageRef, marks, characterBounds, notesReady, needsWideNotes, startFlight]);

  const activeOwnId = ownMarkId ?? savedId;
  const ownMark = marks.find((m) => m.id === activeOwnId) ?? null;

  function selectOwnNote(fallbackMessage: string) {
    if (submitting) return;
    const text = ownMark?.message ?? fallbackMessage;
    setDraft(text);
    if (feedback) setFeedback(null);
    const field = input.current;
    if (field) {
      field.focus();
      try {
        field.setSelectionRange(text.length, text.length);
      } catch {
        // Selection range is optional on non-standard inputs.
      }
    }
  }

  async function postNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (posting.current) return;
    const isEditing = Boolean(activeOwnId);
    const message = draft.trim();
    if (!message) {
      setFeedback({
        kind: "validation",
        text: isEditing ? EMPTY_EDIT_MESSAGE : "Write a note before posting.",
      });
      input.current?.focus();
      return;
    }
    if ([...message].length > MAX_MESSAGE_LENGTH) {
      setFeedback({
        kind: "validation",
        text: `Keep your note to ${MAX_MESSAGE_LENGTH} characters.`,
      });
      input.current?.focus();
      return;
    }
    liveRead.current?.abort();
    const controller = new AbortController();
    posting.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), POLL_INTERVAL);
    setSubmitting(true);
    setFeedback(null);
    try {
      let challenge = challengeRef.current;
      if (!challenge) {
        const summary = await resolveDeviceSummary();
        const latestData = await getNotes(controller.signal, summary?.keyFingerprint);
        if (Array.isArray(latestData.marks)) {
          setMarks(latestData.marks);
        }
        if (typeof latestData.ownMarkId === "string" && latestData.ownMarkId) {
          syncOwnMarkId(latestData.ownMarkId);
        }
        if (typeof latestData.challenge === "string" && latestData.challenge) {
          challengeRef.current = latestData.challenge;
          challenge = latestData.challenge;
        }
      }
      if (!challenge) {
        throw new Error("Missing challenge");
      }

      let device: DeviceProofPayload;
      try {
        device = isEditing && activeOwnId
          ? await signTraceRequest({
              action: "edit",
              challenge,
              message,
              targetId: activeOwnId,
            })
          : await signTraceRequest({
              action: "create",
              challenge,
              message,
            });
      } catch {
        setFeedback({
          kind: "error",
          text: isEditing
            ? "Couldn’t verify this device to update your note."
            : "Couldn’t verify this device to post your note.",
        });
        return;
      }

      const response = await fetch("/api/traces", {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(
          isEditing && activeOwnId
            ? { id: activeOwnId, message, shape: "round", challenge, device }
            : { message, shape: "round", challenge, device },
        ),
      });

      const payload = (await response.json().catch(() => null)) as TraceMutationResponse | null;
      if (typeof payload?.challenge === "string" && payload.challenge) {
        challengeRef.current = payload.challenge;
      }
      const errorCode = typeof payload?.code === "string" ? payload.code : "";
      const errorText = typeof payload?.error === "string" ? payload.error : "";

      if (response.status === 409 || errorCode === "DEVICE_ALREADY_COMMENTED") {
        if (typeof payload?.ownMarkId === "string" && payload.ownMarkId) {
          syncOwnMarkId(payload.ownMarkId);
        }
        if (posting.current === controller) posting.current = null;
        void refresh();
        setFeedback({
          kind: "error",
          text: "This device already left a note — you can edit it below.",
        });
        return;
      }

      if (
        (response.status === 400 || response.status === 401 || response.status === 403)
        && (/challenge/i.test(errorCode) || /challenge/i.test(errorText))
      ) {
        if (!payload?.challenge) challengeRef.current = null;
        if (posting.current === controller) posting.current = null;
        void refresh();
        setFeedback({
          kind: "error",
          text: "Security check refreshed. Please send again.",
        });
        return;
      }

      if (response.status === 403) {
        if (!payload?.challenge) {
          if (posting.current === controller) posting.current = null;
          void refresh();
        }
        setFeedback({ kind: "error", text: "You can only edit your own note." });
        return;
      }

      if (response.status === 400 && /empty|deleted/i.test(errorText)) {
        if (!payload?.challenge) {
          if (posting.current === controller) posting.current = null;
          void refresh();
        }
        setFeedback({ kind: "validation", text: EMPTY_EDIT_MESSAGE });
        return;
      }

      if (response.status === 404 && isEditing) {
        syncOwnMarkId(null);
        if (posting.current === controller) posting.current = null;
        void refresh();
        setFeedback({
          kind: "error",
          text: errorText || "No existing note found for this device. Please post again.",
        });
        return;
      }

      if (response.status === 429) {
        if (!payload?.challenge) {
          if (posting.current === controller) posting.current = null;
          void refresh();
        }
        setFeedback({ kind: "error", text: "Too many notes. Try again shortly." });
        return;
      }

      if (!response.ok || !payload?.mark) {
        if (!payload?.challenge) {
          if (posting.current === controller) posting.current = null;
          void refresh();
        }
        setFeedback({
          kind: "error",
          text: errorText || (isEditing
            ? "Couldn’t update your note. Please try again."
            : "Couldn’t post your note. Please try again."),
        });
        return;
      }

      const { mark } = payload;
      if (!prefersReducedMotion()) {
        const stageEl = stageRef.current;
        const btnEl = sendBtnRef.current;
        if (stageEl && btnEl) {
          const stageRect = stageEl.getBoundingClientRect();
          const btnRect = btnEl.getBoundingClientRect();
          noteFlightRef.current = {
            markId: mark.id,
            startX: btnRect.left + btnRect.width * 0.5 - stageRect.left,
            startY: btnRect.top + btnRect.height * 0.5 - stageRect.top,
            target: null,
          };
        }
      }
      setMarks((current) => {
        if (isEditing && current.some((note) => note.id === mark.id)) {
          return current.map((note) => (note.id === mark.id ? mark : note));
        }
        return [mark, ...current.filter((note) => note.id !== mark.id)].slice(0, NOTE_LIMIT);
      });
      const resolvedOwnId =
        typeof payload.ownMarkId === "string" && payload.ownMarkId
          ? payload.ownMarkId
          : mark.id;
      syncOwnMarkId(resolvedOwnId);
      setLiveError(false);
      setDraft("");
      setFeedback({
        kind: "success",
        text: isEditing ? "Note updated." : "Note posted.",
      });
      onNotePosted?.();
      if (window.matchMedia("(pointer: coarse)").matches || overlay.current?.dataset.typing === "true") {
        input.current?.blur();
      }
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") {
        setFeedback({
          kind: "error",
          text: isEditing
            ? "Couldn’t update your note. Please try again."
            : "Couldn’t post your note. Please try again.",
        });
      }
    } finally {
      window.clearTimeout(timeout);
      if (posting.current === controller) posting.current = null;
      setSubmitting(false);
    }
  }

  const hasText = draft.trim().length > 0;
  const sendAriaLabel = activeOwnId
    ? (submitting ? "Updating your note" : "Update your note")
    : (submitting ? "Posting guestbook note" : "Post guestbook note");

  return (
    <div
      ref={overlay}
      className={styles.overlay}
      role="region"
      aria-label="Guestbook"
      inert={!revealed || undefined}
      data-revealed={revealed}
      data-ready={notesReady}
      data-compact-long={needsWideNotes}
    >
      {marks.length > 0 && (
        <ul ref={list} className={styles.list} aria-label="Recent notes">
          {marks.map((note, index) => {
            const isOwn = activeOwnId !== null && activeOwnId === note.id;
            return (
              <li
                key={note.id}
                className={styles.lane}
                style={{ "--bubble-index": Math.min(index, 8) } as CSSProperties}
                data-own={isOwn}
                data-arriving={arrivingMarkId === note.id || undefined}
                data-long-token={/[!-~]{48}/.test(note.message)}
              >
                {isOwn ? (
                  <button
                    type="button"
                    className={styles.bubble}
                    data-own="true"
                    tabIndex={revealed ? undefined : -1}
                    aria-label={`Edit your note: ${note.message}`}
                    onClick={() => selectOwnNote(note.message)}
                  >
                    {note.message}
                  </button>
                ) : (
                  <p className={styles.bubble}>{note.message}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div id="leave-a-trace" className={styles.dock} data-guestbook-obstacle data-hero-dock data-landing-dock>
        <div
          className={styles.feedback}
          id="guestbook-feedback"
          role="status"
          aria-live="polite"
          data-error={feedback?.kind === "error" || feedback?.kind === "validation"}
          data-success={feedback?.kind === "success"}
        >
          {feedback?.text ?? (liveError ? (
            <button
              type="button"
              className={styles.retry}
              tabIndex={revealed ? undefined : -1}
              onClick={refresh}
            >
              Couldn’t load notes. Retry
            </button>
          ) : null)}
        </div>
        <form
          className={styles.form}
          data-state={feedback?.kind ?? "idle"}
          data-submitting={submitting}
          onSubmit={postNote}
          noValidate
        >
          <input
            ref={input}
            className={styles.input}
            aria-label="Guestbook note"
            type="text"
            enterKeyHint="send"
            autoComplete="off"
            tabIndex={revealed ? undefined : -1}
            aria-describedby={feedback ? "guestbook-feedback" : undefined}
            aria-invalid={feedback?.kind === "validation"}
            placeholder={activeOwnId ? "Edit your note…" : "Leave a note…"}
            value={draft}
            readOnly={submitting}
            onChange={(event) => {
              setDraft(event.target.value);
              if (feedback) setFeedback(null);
              onInputTick?.();
            }}
          />
          <button
            ref={sendBtnRef}
            className={styles.send}
            type="submit"
            disabled={submitting}
            tabIndex={revealed ? undefined : -1}
            aria-busy={submitting}
            data-ready={hasText && !submitting}
            data-launching={launching || undefined}
            aria-label={sendAriaLabel}
          >
            <svg
              className={styles.sendIcon}
              width="18"
              height="18"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
              focusable="false"
            >
              <path
                d="M10 15.5V4.5M10 4.5L5.25 9.25M10 4.5L14.75 9.25"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </form>
      </div>
      <svg
        ref={flightSvgRef}
        className={styles.flightLayer}
        aria-hidden="true"
        focusable="false"
        style={{ opacity: 0 }}
      >
        <defs>
          <linearGradient
            ref={flightGradPrimaryRef}
            id={`flight-primary-${flightUid}`}
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#c98a4e" stopOpacity="0" />
            <stop offset="38%" stopColor="#d89e64" stopOpacity="0.46" />
            <stop offset="82%" stopColor="#ebc488" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#fff3de" stopOpacity="1" />
          </linearGradient>
          <linearGradient
            ref={flightGradSecondaryRef}
            id={`flight-secondary-${flightUid}`}
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#e5be84" stopOpacity="0" />
            <stop offset="52%" stopColor="#f3d8ad" stopOpacity="0.52" />
            <stop offset="100%" stopColor="#fff8ec" stopOpacity="0.86" />
          </linearGradient>
        </defs>
        <path
          ref={flightGlowPathRef}
          fill="none"
          stroke={`url(#flight-primary-${flightUid})`}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0"
        />
        <path
          ref={flightPrimaryPathRef}
          fill="none"
          stroke={`url(#flight-primary-${flightUid})`}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0"
        />
        <path
          ref={flightSecondaryPathRef}
          fill="none"
          stroke={`url(#flight-secondary-${flightUid})`}
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0"
        />
        <g ref={flightArrowGroupRef} opacity="0">
          <g transform="translate(-10 -10)">
            <path
              d="M10 15.5V4.5M10 4.5L5.25 9.25M10 4.5L14.75 9.25"
              stroke="#ebc488"
              strokeOpacity="0.35"
              strokeWidth="4.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <path
              d="M10 15.5V4.5M10 4.5L5.25 9.25M10 4.5L14.75 9.25"
              stroke="#fff4e2"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </g>
        </g>
      </svg>
    </div>
  );
}
