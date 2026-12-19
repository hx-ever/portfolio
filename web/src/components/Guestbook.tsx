"use client";

import ButtonGlass, { ComposerGlass } from "@/components/ButtonGlass";
import { BounceIcon } from "./BounceIcon";
import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type FormEvent, type ReactNode, type RefObject,
} from "react";
import {
  getDeviceSummary,
  signTraceRequest,
  type DeviceIdentitySummary,
  type DeviceProofPayload,
} from "@/lib/deviceIdentity";
import {
  compose,
  outline,
  normalizeAdaptiveFeed,
  reach,
  safe,
  seed32,
  type AdaptiveMeasuredNote,
  type AdaptivePlacedBubble,
  type AdaptiveRect,
  type AdaptiveScene,
  type AdaptiveVariant,
} from "@/lib/guestbookAdaptiveLayout";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import {
  packGuestbookScene, sceneHorizontalOverhead,
  type GuestbookLayout, type SceneRect,
} from "./guestbookLayout";
import SignatureAvatar from "./SignatureAvatar";
import type { TraceSignatureSummary } from "@/lib/trace-storage";
import styles from "./Guestbook.module.css";

function NoteGlyph({ children, size = 22 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function SealStroke() {
  return <path d="M6 15h12a2 2 0 0 1 2 2v2H4v-2a2 2 0 0 1 2-2Zm3 0v-2l1-3a3 3 0 1 1 4 0l1 3v2M7 22h10" />;
}

function ConfirmationStroke() {
  return (
    <g className={styles.confirmationStroke}>
      <circle cx="12" cy="12" r="9" pathLength="1" />
      <path d="m8 12 2.6 2.6L16 9.4" pathLength="1" />
    </g>
  );
}

type Note = {
  id: string;
  slug?: string;
  message: string;
  signature?: string;
  createdAt?: string;
  updatedAt?: string;
};
type TracesResponse = {
  marks: Note[];
  ownMarkId?: string | null;
  ownMark?: Note | null;
  challenge?: string;
  sharedMark?: Note | null;
  sharedNoteMissing?: boolean;
  signatureSummary?: TraceSignatureSummary;
};
type TraceMutationResponse = {
  mark?: Note;
  ownMarkId?: string | null;
  challenge?: string;
  error?: string;
  code?: string;
};
type Feedback = {
  kind: "validation" | "error" | "success" | "info";
  text: string;
  target?: "message" | "signature";
};
export type CharacterSalute = {
  start: number;
  side: number;
  pitch: number;
};
export type GuestbookProps = {
  stageRef: RefObject<HTMLElement | null>;
  characterBounds: SceneRect | null;
  characterUnavailable?: boolean;
  characterSettled: boolean;
  revealed?: boolean;
  sharedNoteId?: string | null;
  avatarsOnly?: boolean;
  adaptiveWall?: boolean;
  onNoteSalute?: (salute: CharacterSalute) => void;
};

const NOTE_LIMIT = 12;
const SHELF_AVATAR_LIMIT = 5;
const POLL_INTERVAL = 20_000;
const MAX_MESSAGE_LENGTH = 180;
const MAX_SIGNATURE_LENGTH = 40;
const COMPACT_LONG_WEIGHT = 72;
const SUCCESS_DISMISS_MS = 4_000;
const SIGNATURE_CONFIRM_MS = 1_450;
const COPY_FEEDBACK_MS = 2_000;
const SHARED_HIGHLIGHT_MS = 2_500;
const LOAD_ERROR = "Couldn’t load notes. Please try again.";
const ALREADY_POSTED_MESSAGE = "This device already left a note — comments cannot be changed once sent.";
const SHARED_MISSING_MESSAGE = "That shared note isn’t available.";

function isLongNote(message: string) {
  let weight = 0;
  for (const ch of message) {
    weight += ch.charCodeAt(0) > 0x2e7f ? 1.8 : 1;
    if (weight >= COMPACT_LONG_WEIGHT) return true;
  }
  return false;
}

function matchesSharedRef(note: Note, sharedRef: string | null): boolean {
  if (!sharedRef) return false;
  if (note.id === sharedRef) return true;
  if (note.slug && note.slug.toLowerCase() === sharedRef.toLowerCase()) return true;
  return false;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to a hidden textarea when the Clipboard API is unavailable.
    }
  }
  if (typeof document === "undefined") return false;
  const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
    activeElement?.focus({ preventScroll: true });
  }
  return copied;
}

async function getNotes(
  signal: AbortSignal,
  keyFingerprint?: string,
  sharedNoteId?: string | null,
  includeSignatures = false,
): Promise<TracesResponse> {
  const headers: Record<string, string> = {};
  if (keyFingerprint) {
    headers["X-Device-Key"] = keyFingerprint;
  }
  const params = new URLSearchParams({ limit: String(NOTE_LIMIT) });
  if (includeSignatures) params.set("view", "signatures");
  if (sharedNoteId) {
    params.set("note", sharedNoteId);
  }
  const response = await fetch(`/api/traces?${params.toString()}`, { headers, signal });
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
  stacked: boolean,
  hasCopy: boolean,
): SceneRect {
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

const EMPTY_NOTES: Note[] = [];
const SCROLL_CAPS = [112, 76, 56, 38] as const;

type AdaptiveLayoutState = {
  feedRef: readonly Note[];
  plan: AdaptivePlacedBubble[];
  notes: Note[];
  cap: number;
  scene: AdaptiveScene;
  sceneStamp: string;
  freshIds: ReadonlySet<string>;
  submittedId: string | null;
  outwardOrder: ReadonlyMap<string, number>;
  verified: boolean;
};

function clampNum(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function noteFloatStyle(id: string): {
  x: string;
  y: string;
  dur: string;
  delay: string;
} {
  const s = seed32(id);
  const u1 = (s & 0x3ff) / 0x3ff;
  const u2 = ((s >>> 10) & 0x3ff) / 0x3ff;
  const u3 = ((s >>> 20) & 0x3ff) / 0x3ff;
  const u4 = (seed32(`${id}:phase`) & 0xfff) / 0xfff;
  const signX = s & 0x40000000 ? 1 : -1;
  const signY = s & 0x80000000 ? 1 : -1;
  return {
    x: `${(signX * (0.6 + u1 * 0.5)).toFixed(2)}px`,
    y: `${(signY * (1.5 + u2 * 0.8)).toFixed(2)}px`,
    dur: `${(8.4 + u3 * 3.2).toFixed(2)}s`,
    delay: `${(-u4 * 11).toFixed(2)}s`,
  };
}

function notesEqual(a: Note | null, b: Note | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id
    && (a.slug ?? "") === (b.slug ?? "")
    && a.message === b.message
    && (a.signature ?? "") === (b.signature ?? "")
    && (a.createdAt ?? "") === (b.createdAt ?? "")
    && (a.updatedAt ?? "") === (b.updatedAt ?? "")
  );
}

function signaturesEqual(
  a: TraceSignatureSummary | null,
  b: TraceSignatureSummary | undefined,
): boolean {
  if (!b) return true;
  if (!a) return false;
  return (
    a.total === b.total
    && a.recent.length === b.recent.length
    && a.recent.every((item, i) => item.id === b.recent[i].id && item.signature === b.recent[i].signature)
  );
}

function buildAdaptiveScene(
  stage: HTMLElement,
  overlayEl: HTMLElement | null,
  characterBounds: SceneRect | null,
  characterUnavailable: boolean | undefined,
): AdaptiveScene | null {
  const stageRect = stage.getBoundingClientRect();
  const w = stage.clientWidth || Math.round(stageRect.width);
  const h = stage.clientHeight || Math.round(stageRect.height);
  if (w <= 0 || h <= 0 || !Number.isFinite(w + h)) return null;

  const wide = w > 860;
  const rel = (el: Element | null): AdaptiveRect | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    const x = Math.floor(r.left - stageRect.left);
    const y = Math.floor(r.top - stageRect.top);
    return {
      x,
      y,
      w: Math.ceil(r.right - stageRect.left) - x,
      h: Math.ceil(r.bottom - stageRect.top) - y,
    };
  };

  const still = characterUnavailable ? stage.querySelector("[data-cover-still]") : null;
  const a: AdaptiveRect | null = characterBounds
    ? {
        x: characterBounds.x,
        y: characterBounds.y,
        w: characterBounds.width,
        h: characterBounds.height,
      }
    : rel(still);
  if (!a || a.w <= 0 || a.h <= 0) return null;

  const obstacles: AdaptiveRect[] = [];
  const handled = new Set<Element>();

  const copyEl = stage.querySelector("[data-hero-copy]");
  if (copyEl) {
    handled.add(copyEl);
    const copyRect = rel(copyEl);
    if (copyRect) {
      if (wide) {
        copyRect.w += 14;
        copyRect.y -= 12;
        copyRect.h += 24;
      }
      obstacles.push(copyRect);
    }
  }

  const controlsEl = stage.querySelector("[data-landing-controls]");
  if (controlsEl) {
    handled.add(controlsEl);
    const r = rel(controlsEl);
    if (r) obstacles.push(r);
  }

  const dockEl = stage.querySelector("[data-hero-dock], [data-landing-dock]");
  if (dockEl) {
    handled.add(dockEl);
    const r = rel(dockEl);
    if (r) obstacles.push(r);
  }

  const ctaEl = stage.querySelector("[data-landing-cta]");
  if (ctaEl) {
    handled.add(ctaEl);
    const r = rel(ctaEl);
    if (r) obstacles.push(r);
  }

  const navEl = document.querySelector('nav[aria-label="Primary"]');
  if (navEl && !controlsEl) {
    const navStyle = getComputedStyle(navEl);
    const isNavVisible =
      !(navEl as HTMLElement).inert
      && navStyle.visibility !== "hidden"
      && navStyle.display !== "none"
      && Number.parseFloat(navStyle.opacity) > 0;
    if (isNavVisible) {
      handled.add(navEl);
      const r = rel(navEl);
      if (r) obstacles.push(r);
    }
  }

  const feedbackEl = overlayEl?.querySelector("#guestbook-feedback") ?? null;
  if (feedbackEl && feedbackEl.textContent?.trim()) {
    handled.add(feedbackEl);
    const r = rel(feedbackEl);
    if (r) obstacles.push(r);
  }

  const detailEl = overlayEl?.querySelector("[data-shared-detail-card]") ?? null;
  if (detailEl) {
    handled.add(detailEl);
    const r = rel(detailEl);
    if (r) obstacles.push(r);
  }

  for (const extraEl of stage.querySelectorAll("[data-guestbook-obstacle]")) {
    if (handled.has(extraEl)) continue;
    const r = rel(extraEl);
    if (r) obstacles.push(r);
  }

  const body = a;
  const contour = outline(body);
  const gap = clampNum(Math.round(a.h * 0.032), 11, 18);
  const edge = wide ? 22 : 12;
  const focus = { x: body.x + body.w / 2, y: a.y + a.h * 0.345 };
  return {
    w, h, gap, edge, body, contour, focus,
    obstacles: [...obstacles, ...contour],
    limit: 11,
    density: 0.166,
  };
}

function measureAdaptiveNotes(
  rulerEl: HTMLElement,
  scene: AdaptiveScene,
  feed: readonly Note[],
  cap = 0,
): AdaptiveMeasuredNote[] {
  const wide = scene.w > 860;
  const edge = scene.edge ?? (wide ? 22 : 10);
  const gap = scene.gap ?? (wide ? 18 : 10);
  const sideRoom = Math.floor((scene.body?.x ?? 0) - edge - gap - 3);
  const widths = wide
    ? [166, 216, 262, 318, 360]
    : [clampNum(sideRoom, 94, 135), 158, 210, Math.min(scene.w - 28, 300)];
  const limit = cap > 0 ? 1 : (scene.limit ?? 11);
  const slice = feed.slice(0, limit);
  const frag = document.createDocumentFragment();
  const rows: Array<{
    note: Note;
    els: Array<{ key: number; bubble: HTMLDivElement; msg: HTMLSpanElement }>;
  }> = [];

  for (const note of slice) {
    const els: Array<{ key: number; bubble: HTMLDivElement; msg: HTMLSpanElement }> = [];
    for (const key of widths) {
      const lane = document.createElement("div");
      lane.className = styles.lane;
      lane.style.maxWidth = `${key}px`;
      if (cap > 0) {
        lane.dataset.scroll = "true";
        lane.style.setProperty("--cap", `${cap}px`);
      }

      const bubble = document.createElement("div");
      bubble.className = styles.bubble;
      if (note.signature) {
        const av = document.createElement("span");
        av.className = styles.noteAvatarStub;
        av.setAttribute("aria-hidden", "true");
        bubble.appendChild(av);
      }

      const msg = document.createElement("span");
      msg.className = styles.message;
      msg.dir = "auto";
      msg.textContent = note.message;
      bubble.appendChild(msg);
      lane.appendChild(bubble);
      frag.appendChild(lane);
      els.push({ key, bubble, msg });
    }
    rows.push({ note, els });
  }

  rulerEl.replaceChildren(frag);

  const measured: AdaptiveMeasuredNote[] = rows.map(({ note, els }) => {
    const variants: Array<AdaptiveVariant & { lines: number }> = [];
    for (const { key, bubble, msg } of els) {
      const size = bubble.getBoundingClientRect();
      const w = Math.ceil(size.width);
      const h = Math.ceil(size.height);
      if (
        msg.scrollWidth > msg.clientWidth + 1
        || bubble.scrollWidth > bubble.clientWidth + 1
        || variants.some((v) => v.w === w && v.h === h)
      ) {
        continue;
      }
      const lineHeight = Number.parseFloat(getComputedStyle(msg).lineHeight) || 20;
      const lines = Math.round(msg.offsetHeight / lineHeight);
      const penalty =
        0.065 * Math.max(0, lines - 2)
        + 0.23 * Math.max(0, h / w - 0.55)
        + 0.11 * Math.max(0, w / 250 - 1);
      if (h <= scene.h * 0.36 && h <= w * 1.25) {
        variants.push({ w, h, key, penalty, lines });
      }
    }
    if (variants.length > 0) {
      const minLines = Math.min(...variants.map((v) => v.lines));
      for (const v of variants) {
        v.penalty = (v.penalty ?? 0) + (v.lines - minLines) * 0.19;
      }
    }
    return {
      id: note.id,
      variants,
      weight: /\p{Extended_Pictographic}/u.test(note.message) ? 1.08 : 1,
    };
  });

  rulerEl.replaceChildren();
  return measured;
}

export default function Guestbook({
  stageRef,
  characterBounds,
  characterUnavailable,
  characterSettled,
  revealed = true,
  sharedNoteId = null,
  avatarsOnly = false,
  adaptiveWall = false,
  onNoteSalute,
}: GuestbookProps) {
  const useAdaptive = Boolean(adaptiveWall) && !avatarsOnly;
  const normalizedSharedNoteId = sharedNoteId?.trim() || null;
  const overlay = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const phoneNote = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const signatureInputRef = useRef<HTMLInputElement>(null);
  const signButtonRef = useRef<HTMLButtonElement>(null);
  const actionIconRef = useRef<HTMLSpanElement>(null);
  const focusFrameRef = useRef<number>(0);
  const copyTimerRef = useRef<number>(0);
  const sharedHighlightTimerRef = useRef<number>(0);
  const previousLayout = useRef<GuestbookLayout | undefined>(undefined);
  const liveRead = useRef<AbortController | null>(null);
  const posting = useRef<AbortController | null>(null);
  const signingRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef<number>(0);
  const highlightedSharedKeyRef = useRef<string | null>(null);
  const missingSharedKeyRef = useRef<string | null>(null);
  const deviceSummaryRef = useRef<Promise<DeviceIdentitySummary | null> | null>(null);
  const challengeRef = useRef<string | null>(null);
  const adaptiveSeedRef = useRef<number | null>(null);
  const adaptiveLayoutRef = useRef<AdaptiveLayoutState | null>(null);
  const verifiedPlanRef = useRef<AdaptivePlacedBubble[] | null>(null);
  const lastPlacedRef = useRef<AdaptivePlacedBubble[]>([]);
  const lastSceneStampRef = useRef<string>("");
  const knownArrivalIdsRef = useRef<Set<string>>(new Set());
  const submittedIdRef = useRef<string | null>(null);
  const pendingSaluteIdRef = useRef<string | null>(null);
  const [marks, setMarks] = useState<Note[]>([]);
  const [fetchedOwnMark, setFetchedOwnMark] = useState<Note | null>(null);
  const [fetchedSharedMark, setFetchedSharedMark] = useState<Note | null>(null);
  const [dismissedSharedKey, setDismissedSharedKey] = useState<string | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [adaptiveResizeTick, setAdaptiveResizeTick] = useState(0);
  const [adaptiveLayout, setAdaptiveLayout] = useState<AdaptiveLayoutState | null>(null);
  const [scrollRevealed, setScrollRevealed] = useState<{
    id: string;
    plan: AdaptivePlacedBubble[];
  } | null>(null);
  const [signatureSummary, setSignatureSummary] = useState<TraceSignatureSummary | null>(null);
  const [identityChecked, setIdentityChecked] = useState(false);
  const [liveError, setLiveError] = useState(false);
  const [ownMarkId, setOwnMarkId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [signatureInput, setSignatureInput] = useState("");
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [signingSignature, setSigningSignature] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [animateBounce, setAnimateBounce] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [copiedNoteId, setCopiedNoteId] = useState<string | null>(null);
  const [justSignedId, setJustSignedId] = useState<string | null>(null);
  const [highlightedSharedId, setHighlightedSharedId] = useState<string | null>(null);

  useEffect(() => {
    adaptiveLayoutRef.current = adaptiveLayout;
  }, [adaptiveLayout]);

  useEffect(() => {
    return () => {
      window.clearTimeout(copyTimerRef.current);
      window.clearTimeout(sharedHighlightTimerRef.current);
      cancelAnimationFrame(focusFrameRef.current);
    };
  }, []);

  const syncOwnMarkId = useCallback((nextId: string | null) => {
    setOwnMarkId(nextId);
    setSavedId(nextId);
  }, []);

  const applyTracesSnapshot = useCallback((
    data: TracesResponse,
    hasKeyFingerprint: boolean,
  ) => {
    const {
      marks: latest,
      ownMarkId: latestOwnMarkId,
      ownMark: latestOwnMark,
      challenge: latestChallenge,
      sharedMark: latestSharedMark,
      sharedNoteMissing: latestSharedNoteMissing,
      signatureSummary: latestSignatures,
    } = data;

    if (latestSignatures) {
      setSignatureSummary((current) =>
        signaturesEqual(current, latestSignatures) ? current : latestSignatures,
      );
    }

    if (Array.isArray(latest)) {
      setMarks((current) => (
        current.length === latest.length
        && current.every((note, i) => notesEqual(note, latest[i]))
          ? current
          : latest
      ));
    }

    if (typeof latestChallenge === "string" && latestChallenge) {
      challengeRef.current = latestChallenge;
    }

    if (typeof latestOwnMarkId === "string" && latestOwnMarkId) {
      syncOwnMarkId(latestOwnMarkId);
      if (latestOwnMark !== undefined) {
        const nextOwn = latestOwnMark ?? null;
        setFetchedOwnMark((current) => (notesEqual(current, nextOwn) ? current : nextOwn));
      }
    } else if (latestOwnMarkId === null && hasKeyFingerprint && Array.isArray(latest)) {
      setOwnMarkId((prev) => (prev && latest.some((note) => note.id === prev) ? prev : null));
      setSavedId((prev) => (prev && latest.some((note) => note.id === prev) ? prev : null));
      setFetchedOwnMark((prev) => {
        if (latestOwnMark === null) return null;
        return prev && latest.some((note) => note.id === prev.id) ? prev : null;
      });
    } else if (latestOwnMark !== undefined) {
      const nextOwn = latestOwnMark ?? null;
      setFetchedOwnMark((current) => (notesEqual(current, nextOwn) ? current : nextOwn));
    }

    if (normalizedSharedNoteId) {
      if (latestSharedMark) {
        missingSharedKeyRef.current = null;
        setFetchedSharedMark((current) =>
          notesEqual(current, latestSharedMark) ? current : latestSharedMark,
        );
      } else if (latestSharedNoteMissing) {
        setFetchedSharedMark((current) => (current === null ? current : null));
        if (missingSharedKeyRef.current !== normalizedSharedNoteId) {
          missingSharedKeyRef.current = normalizedSharedNoteId;
          setFeedback((current) =>
            current?.kind === "error" || current?.kind === "validation"
              ? current
              : { kind: "info", text: SHARED_MISSING_MESSAGE },
          );
        }
      }
    } else {
      missingSharedKeyRef.current = null;
      setFetchedSharedMark((current) => (current === null ? current : null));
    }
  }, [normalizedSharedNoteId, syncOwnMarkId]);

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
    if (liveRead.current || posting.current || signingRef.current) return;
    const reqSeq = ++fetchSeqRef.current;
    const controller = new AbortController();
    liveRead.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), POLL_INTERVAL);
    try {
      const summary = await resolveDeviceSummary();
      if (controller.signal.aborted || reqSeq !== fetchSeqRef.current) return;
      const data = await getNotes(
        controller.signal,
        summary?.keyFingerprint,
        normalizedSharedNoteId,
        avatarsOnly,
      );
      if (controller.signal.aborted || reqSeq !== fetchSeqRef.current) return;
      applyTracesSnapshot(data, Boolean(summary?.keyFingerprint));
      setLiveError(false);
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") setLiveError(true);
    } finally {
      window.clearTimeout(timeout);
      if (liveRead.current === controller) {
        liveRead.current = null;
        if (!controller.signal.aborted || controller.signal.reason === "timeout") setIdentityChecked(true);
      }
    }
  }, [resolveDeviceSummary, applyTracesSnapshot, normalizedSharedNoteId, avatarsOnly]);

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
    };
  }, [stageRef, refresh, revealed]);

  useEffect(() => () => {
    posting.current?.abort();
    signingRef.current?.abort();
  }, []);

  const notesReady = revealed && characterSettled;
  const activeOwnId = ownMarkId ?? savedId;
  const ownMark = marks.find((m) => m.id === activeOwnId)
    ?? (activeOwnId && fetchedOwnMark?.id === activeOwnId ? fetchedOwnMark : null);
  const signedWall = useAdaptive && Boolean(ownMark?.signature);
  const showPhoneNote = avatarsOnly && ownMark !== null;
  const sharedMarkInWall = normalizedSharedNoteId
    ? marks.find((note) => matchesSharedRef(note, normalizedSharedNoteId)) ?? null
    : null;
  const priorityNoteId = useAdaptive ? null : (sharedMarkInWall?.id ?? normalizedSharedNoteId ?? activeOwnId);
  const adaptiveFeed = useMemo(
    () => (useAdaptive ? normalizeAdaptiveFeed(marks) : EMPTY_NOTES),
    [useAdaptive, marks],
  );
  const adaptiveReady = useAdaptive && notesReady && fontsReady && (characterBounds !== null || characterUnavailable === true);
  const visibleAdaptiveNotes = useAdaptive && adaptiveLayout ? adaptiveLayout.notes : EMPTY_NOTES;
  const visibleSharedInAdaptive = useAdaptive && normalizedSharedNoteId
    ? visibleAdaptiveNotes.find((note) => matchesSharedRef(note, normalizedSharedNoteId)) ?? null
    : null;
  const sharedTarget = useMemo(() => {
    if (!normalizedSharedNoteId) return null;
    const source = useAdaptive ? adaptiveFeed : marks;
    const inFeed = source.find((note) => matchesSharedRef(note, normalizedSharedNoteId));
    if (inFeed) return inFeed;
    if (fetchedSharedMark && matchesSharedRef(fetchedSharedMark, normalizedSharedNoteId)) {
      return fetchedSharedMark;
    }
    return null;
  }, [normalizedSharedNoteId, useAdaptive, adaptiveFeed, marks, fetchedSharedMark]);
  const showSharedDetailCard = Boolean(
    useAdaptive
    && adaptiveReady
    && normalizedSharedNoteId
    && adaptiveLayout
    && adaptiveLayout.feedRef === adaptiveFeed
    && sharedTarget
    && !visibleSharedInAdaptive
    && dismissedSharedKey !== normalizedSharedNoteId,
  );
  const shelfSignatures = new Map<string, string>();
  if (avatarsOnly) {
    for (const note of [ownMark, sharedMarkInWall, ...(signatureSummary?.recent ?? [])]) {
      if (note?.signature?.trim()) shelfSignatures.set(note.id, note.signature);
      if (shelfSignatures.size === SHELF_AVATAR_LIMIT) break;
    }
  }
  const hiddenSignatures = Math.max(0, (signatureSummary?.total ?? 0) - shelfSignatures.size);
  const showShelf = showPhoneNote || shelfSignatures.size > 0;

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const note = phoneNote.current;
    if (!showPhoneNote || !stage || !note) return;

    const measure = () => {
      const height = note.offsetHeight;
      if (height > 0) stage.style.setProperty("--cover-phone-note-height", `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(note);
    return () => {
      observer.disconnect();
      stage.style.removeProperty("--cover-phone-note-height");
    };
  }, [showPhoneNote, stageRef]);
  // Keep the wider phone layout when a short note follows a long one, or when
  // signed bubbles or the author's bubble need room on narrow portrait screens.
  const needsWideNotes = !useAdaptive && !avatarsOnly && (
    marks.slice(0, 3).some((note) =>
      isLongNote(note.signature ? `${note.message} ${note.signature}` : note.message),
    )
    || Boolean(
      sharedMarkInWall
      && isLongNote(
        sharedMarkInWall.signature
          ? `${sharedMarkInWall.message} ${sharedMarkInWall.signature}`
          : sharedMarkInWall.message,
      ),
    )
    || marks.some((note) => Boolean(note.signature))
    || Boolean(ownMark)
  );
  useLayoutEffect(() => {
    if (useAdaptive) return;
    const stage = stageRef.current;
    if (!stage) return;
    stage.dataset.guestbookCompactLong = String(needsWideNotes);
    return () => {
      delete stage.dataset.guestbookCompactLong;
    };
  }, [stageRef, needsWideNotes, useAdaptive]);

  useEffect(() => {
    if (!useAdaptive) return;
    let cancelled = false;
    const bump = () => setAdaptiveResizeTick((t) => t + 1);
    if (typeof document === "undefined" || !document.fonts?.ready) {
      const frame = requestAnimationFrame(() => {
        if (!cancelled) setFontsReady(true);
      });
      return () => {
        cancelled = true;
        cancelAnimationFrame(frame);
      };
    }
    document.fonts.ready.then(() => {
      if (!cancelled) setFontsReady(true);
    }).catch(() => {
      if (!cancelled) setFontsReady(true);
    });
    document.fonts.addEventListener("loadingdone", bump);
    return () => {
      cancelled = true;
      document.fonts.removeEventListener("loadingdone", bump);
    };
  }, [useAdaptive]);

  useEffect(() => {
    if (!useAdaptive) return;
    const stage = stageRef.current;
    if (!stage) return;
    let frame = 0;
    const scheduleTick = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setAdaptiveResizeTick((t) => t + 1);
      });
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(scheduleTick);
    observer?.observe(stage);
    const still = characterUnavailable ? stage.querySelector("[data-cover-still]") : null;
    if (still) {
      observer?.observe(still);
      still.addEventListener("load", scheduleTick);
    }
    for (const el of stage.querySelectorAll("[data-hero-copy], [data-landing-controls], [data-hero-dock], [data-landing-dock], [data-landing-cta]")) {
      observer?.observe(el);
    }
    window.addEventListener("resize", scheduleTick);
    window.visualViewport?.addEventListener("resize", scheduleTick);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      if (still) still.removeEventListener("load", scheduleTick);
      window.removeEventListener("resize", scheduleTick);
      window.visualViewport?.removeEventListener("resize", scheduleTick);
    };
  }, [useAdaptive, stageRef, characterUnavailable, revealed, showSharedDetailCard]);

  useEffect(() => {
    if (!showSharedDetailCard || !normalizedSharedNoteId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      setDismissedSharedKey(normalizedSharedNoteId);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showSharedDetailCard, normalizedSharedNoteId]);

  useEffect(() => {
    if (!normalizedSharedNoteId || !notesReady) return;
    const matchedNote = useAdaptive
      ? (visibleSharedInAdaptive ?? (showSharedDetailCard ? sharedTarget : null))
      : marks.find((note) => matchesSharedRef(note, normalizedSharedNoteId));
    if (!matchedNote) return;
    if (highlightedSharedKeyRef.current === normalizedSharedNoteId) return;
    highlightedSharedKeyRef.current = normalizedSharedNoteId;
    const matchedId = matchedNote.id;
    const frame = requestAnimationFrame(() => {
      setHighlightedSharedId(matchedId);
      window.clearTimeout(sharedHighlightTimerRef.current);
      sharedHighlightTimerRef.current = window.setTimeout(() => {
        sharedHighlightTimerRef.current = 0;
        setHighlightedSharedId(null);
      }, SHARED_HIGHLIGHT_MS);
    });
    return () => cancelAnimationFrame(frame);
  }, [normalizedSharedNoteId, notesReady, marks, useAdaptive, visibleSharedInAdaptive, showSharedDetailCard, sharedTarget]);

  useEffect(() => {
    if (feedback?.kind !== "success") return;
    const timer = window.setTimeout(() => setFeedback(null), SUCCESS_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!justSignedId) return;
    if (signedWall) {
      const active = document.activeElement;
      if (active === signButtonRef.current || active === signatureInputRef.current || active === document.body) {
        const target = list.current?.querySelector<HTMLElement>('[data-own="true"] [data-guestbook-bubble]')
          ?? stageRef.current?.querySelector<HTMLElement>('[data-landing-cta] button');
        target?.focus({ preventScroll: true });
      }
    }
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      const restoreFocus = active === signButtonRef.current || active === signatureInputRef.current;
      setSignatureOpen(false);
      setJustSignedId(null);
      if (restoreFocus) {
        cancelAnimationFrame(focusFrameRef.current);
        focusFrameRef.current = requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
      }
    }, signedWall ? (prefersReducedMotion() ? 0 : 270) : SIGNATURE_CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [justSignedId, signedWall, stageRef]);

  useEffect(() => {
    const stage = stageRef.current;
    const layer = overlay.current;
    if (!stage || !layer) return;
    const viewport = window.visualViewport;
    function sync() {
      if (!stage || !layer) return;
      const active = document.activeElement;
      const focused = active === input.current || active === signatureInputRef.current;
      // Keep the dock under a tapping finger while focus moves to Send and
      // the keyboard is still animating out.
      const editing = focused || layer.dataset.typing === "true";
      const inset = editing && viewport && viewport.scale === 1
        ? Math.max(0, stage.getBoundingClientRect().bottom - (viewport.offsetTop + viewport.height)) : 0;
      layer.style.setProperty("--keyboard-inset", `${inset}px`);
      layer.dataset.typing = String(inset > 40);
    }
    layer.addEventListener("focusin", sync);
    layer.addEventListener("focusout", sync);
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    window.addEventListener("scroll", sync, { passive: true });
    return () => {
      layer.removeEventListener("focusin", sync);
      layer.removeEventListener("focusout", sync);
      viewport?.removeEventListener("resize", sync);
      viewport?.removeEventListener("scroll", sync);
      window.removeEventListener("scroll", sync);
    };
  }, [stageRef]);

  // Adaptive non-phone measurement + compose pass.
  useLayoutEffect(() => {
    if (!useAdaptive || !adaptiveReady) {
      if (!useAdaptive || !revealed) {
        lastPlacedRef.current = [];
        lastSceneStampRef.current = "";
        verifiedPlanRef.current = null;
        knownArrivalIdsRef.current.clear();
        submittedIdRef.current = null;
        pendingSaluteIdRef.current = null;
        if (adaptiveLayoutRef.current !== null) {
          adaptiveLayoutRef.current = null;
          setAdaptiveLayout(null);
        }
      }
      return;
    }

    const stage = stageRef.current;
    const rulerEl = rulerRef.current;
    if (!stage || !rulerEl) return;

    const scene = buildAdaptiveScene(stage, overlay.current, characterBounds, characterUnavailable);
    if (!scene) return;
    const sceneStamp = JSON.stringify(scene);

    const prevState = adaptiveLayoutRef.current;
    if (
      prevState
      && prevState.sceneStamp === sceneStamp
      && prevState.feedRef === adaptiveFeed
    ) {
      return;
    }

    if (adaptiveSeedRef.current === null) {
      adaptiveSeedRef.current = Math.floor(Math.random() * 0x7fffffff) + 1;
    }
    const seed = adaptiveSeedRef.current;
    // The solver revalidates retained positions against the current silhouette and controls.
    const reusePrevious = lastPlacedRef.current;

    let cap = 0;
    let plan: AdaptivePlacedBubble[] = [];
    if (adaptiveFeed.length > 0) {
      plan = compose(scene, measureAdaptiveNotes(rulerEl, scene, adaptiveFeed, 0), {
        seed,
        previous: reusePrevious,
      });
      if (!plan.length) {
        for (const candidateCap of SCROLL_CAPS) {
          const trial = compose(
            scene,
            measureAdaptiveNotes(rulerEl, scene, adaptiveFeed.slice(0, 1), candidateCap),
            { seed },
          );
          if (trial.length) {
            cap = candidateCap;
            plan = trial;
            break;
          }
        }
      }
    }

    const notesById = new Map(adaptiveFeed.map((n) => [n.id, n]));
    const placedNotes: Note[] = [];
    for (const b of plan) {
      const note = notesById.get(b.id);
      if (note) placedNotes.push(note);
    }

    const freshIds = new Set<string>();
    for (const b of plan) {
      if (!knownArrivalIdsRef.current.has(b.id)) {
        freshIds.add(b.id);
      }
    }

    const outwardSorted = plan.slice().sort((a, b) => reach(a, scene) - reach(b, scene));
    const outwardOrder = new Map<string, number>();
    outwardSorted.forEach((b, idx) => outwardOrder.set(b.id, idx));

    const nextState: AdaptiveLayoutState = {
      feedRef: adaptiveFeed,
      plan,
      notes: placedNotes,
      cap,
      scene,
      sceneStamp,
      freshIds,
      submittedId: submittedIdRef.current,
      outwardOrder,
      verified: plan.length === 0,
    };

    if (plan.length === 0) {
      lastPlacedRef.current = [];
      lastSceneStampRef.current = sceneStamp;
      pendingSaluteIdRef.current = null;
      submittedIdRef.current = null;
    }

    adaptiveLayoutRef.current = nextState;
    setAdaptiveLayout(nextState);
  }, [
    useAdaptive,
    adaptiveReady,
    revealed,
    stageRef,
    characterBounds,
    characterUnavailable,
    adaptiveFeed,
    feedback,
    showSharedDetailCard,
    adaptiveResizeTick,
  ]);

  // Pre-paint DOM verification of rendered adaptive bubbles + salute trigger + scroll focus restore.
  useLayoutEffect(() => {
    if (!useAdaptive || !adaptiveLayout) return;
    const field = list.current;
    if (!field || adaptiveLayout.plan.length === 0) return;
    if (verifiedPlanRef.current === adaptiveLayout.plan) return;

    const { plan, scene, sceneStamp } = adaptiveLayout;
    const focusedScrollId = document.activeElement
      ?.closest("[data-scroll-note-id]")
      ?.getAttribute("data-scroll-note-id") ?? null;

    const blocks: AdaptivePlacedBubble[] = [];
    let dropFrom = plan.length;
    for (let i = 0; i < plan.length; i++) {
      const li = field.children[i] as HTMLElement | undefined;
      const bubbleEl = li?.querySelector<HTMLElement>("[data-guestbook-bubble]");
      const msgEl = li?.querySelector<HTMLElement>("[data-guestbook-msg]");
      if (!li || !bubbleEl || !msgEl) {
        dropFrom = i;
        break;
      }
      const b = plan[i];
      const actual: AdaptivePlacedBubble = {
        ...b,
        w: Math.max(b.w, bubbleEl.offsetWidth),
        h: Math.max(b.h, bubbleEl.offsetHeight),
      };
      const overflowX =
        msgEl.scrollWidth > msgEl.clientWidth + 1
        || bubbleEl.scrollWidth > bubbleEl.clientWidth + 1;
      if (!safe(actual, scene, blocks) || overflowX) {
        dropFrom = i;
        break;
      }
      blocks.push(actual);
    }

    if (dropFrom < plan.length) {
      const trimmedPlan = plan.slice(0, dropFrom);
      const trimmedNotes = adaptiveLayout.notes.slice(0, dropFrom);
      const trimmedState: AdaptiveLayoutState = {
        ...adaptiveLayout,
        plan: trimmedPlan,
        notes: trimmedNotes,
        verified: true,
      };
      verifiedPlanRef.current = trimmedPlan;
      lastPlacedRef.current = blocks;
      lastSceneStampRef.current = sceneStamp;
      for (const b of blocks) knownArrivalIdsRef.current.add(b.id);
      if (submittedIdRef.current && blocks.some((b) => b.id === submittedIdRef.current)) {
        submittedIdRef.current = null;
      }
      if (pendingSaluteIdRef.current && (!blocks.length || blocks[0].id !== pendingSaluteIdRef.current)) {
        pendingSaluteIdRef.current = null;
      }
      adaptiveLayoutRef.current = trimmedState;
      setAdaptiveLayout(trimmedState);
      return;
    }

    verifiedPlanRef.current = plan;
    lastPlacedRef.current = blocks;
    lastSceneStampRef.current = sceneStamp;
    for (const b of blocks) knownArrivalIdsRef.current.add(b.id);
    if (submittedIdRef.current && blocks.some((b) => b.id === submittedIdRef.current)) {
      submittedIdRef.current = null;
    }

    if (pendingSaluteIdRef.current && blocks.length > 0 && blocks[0].id === pendingSaluteIdRef.current) {
      const b = blocks[0];
      const focus = scene.focus ?? { x: scene.w * 0.5, y: scene.h * 0.45 };
      pendingSaluteIdRef.current = null;
      onNoteSalute?.({
        start: performance.now(),
        side: Math.sign(b.x + b.w / 2 - focus.x),
        pitch: Math.sign(b.y + b.h / 2 - focus.y),
      });
    } else if (pendingSaluteIdRef.current) {
      pendingSaluteIdRef.current = null;
    }

    if (focusedScrollId) {
      const scrollEl = field.querySelector<HTMLElement>(
        `[data-scroll-note-id="${CSS.escape(focusedScrollId)}"] [data-guestbook-msg]`,
      );
      if (scrollEl && document.activeElement !== scrollEl) {
        scrollEl.focus({ preventScroll: true });
      }
    }
  }, [useAdaptive, adaptiveLayout, onNoteSalute]);

  useEffect(() => {
    if (!useAdaptive || !adaptiveLayout || adaptiveLayout.cap <= 0 || adaptiveLayout.plan.length !== 1) {
      return;
    }
    const currentPlan = adaptiveLayout.plan;
    const b = currentPlan[0];
    const isFresh = adaptiveLayout.freshIds.has(b.id);
    const isSubmitted = adaptiveLayout.submittedId === b.id;
    if (!isFresh || isSubmitted || prefersReducedMotion()) {
      return;
    }
    const lagMs = 380 + (adaptiveLayout.outwardOrder.get(b.id) ?? 0) * 135;
    const timer = window.setTimeout(() => {
      setScrollRevealed({ id: b.id, plan: currentPlan });
    }, lagMs + 20);
    return () => window.clearTimeout(timer);
  }, [useAdaptive, adaptiveLayout]);

  useLayoutEffect(() => {
    if (useAdaptive || avatarsOnly || !marks.length) {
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
    const still = characterUnavailable ? stage.querySelector<HTMLElement>("[data-cover-still]") : null;
    if (nav && !controls) obstacleSet.add(nav);
    const status = overlay.current?.querySelector<HTMLElement>('[role="status"]');
    if (status) obstacleSet.add(status);
    const elements = Array.from(obstacleSet);
    function measure() {
      if (!stage || !field) return;
      const { width, height, left, top } = stage.getBoundingClientRect();
      const style = getComputedStyle(stage);
      const framing = style.getPropertyValue("--hero-stacked").trim();
      const stacked = framing ? framing === "1" : width <= 860 || height <= 530;
      const compactLong = needsWideNotes && width <= 520 && height > width;
      const ceilingTarget = stacked ? (copy ?? controls) : (controls ?? nav);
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
      const stillRect = still?.getBoundingClientRect();
      const stillBounds = stillRect?.width && stillRect.height
        ? { x: stillRect.left - left, y: stillRect.top - top, width: stillRect.width, height: stillRect.height }
        : null;
      const anchor = characterBounds ?? stillBounds
        ?? fallbackBounds(width, height, ceiling - top, anchorFloor - top, compactLong, stacked, Boolean(copy));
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
        return {
          id: marks[index].id,
          slug: marks[index].slug,
          width: Math.ceil(rect.width),
          height: Math.ceil(rect.height),
        };
      });
      const layout = packGuestbookScene({
        width,
        height,
        notes,
        obstacles,
        anchor,
        maxNotes: marks.length,
        floor: dockFloor,
        priorityId: priorityNoteId ?? undefined,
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
    }
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    [stage, ...elements, ...lanes].forEach((element) => observer?.observe(element));
    if (still) observer?.observe(still);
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
  }, [useAdaptive, stageRef, marks, avatarsOnly, characterBounds, characterUnavailable, notesReady, needsWideNotes, priorityNoteId]);

  function focusComposer(getTarget: () => HTMLElement | null) {
    cancelAnimationFrame(focusFrameRef.current);
    focusFrameRef.current = requestAnimationFrame(() => {
      getTarget()?.focus({ preventScroll: true });
    });
  }

  function openSignature() {
    setSignatureOpen(true);
    setFeedback(null);
    focusComposer(() => signatureInputRef.current);
  }

  function skipSignature() {
    setSignatureOpen(false);
    setFeedback(null);
    focusComposer(() => input.current);
  }

  async function handleSignNote() {
    if (posting.current || signingRef.current) return;
    const targetNote = ownMark;
    if (!targetNote || targetNote.signature) return;

    const trimmed = signatureInput.trim();
    if (!trimmed) {
      setFeedback({
        kind: "validation",
        target: "signature",
        text: "Enter a signature before locking.",
      });
      signatureInputRef.current?.focus();
      return;
    }
    if ([...trimmed].length > MAX_SIGNATURE_LENGTH) {
      setFeedback({
        kind: "validation",
        target: "signature",
        text: `Keep your signature to ${MAX_SIGNATURE_LENGTH} characters.`,
      });
      signatureInputRef.current?.focus();
      return;
    }

    liveRead.current?.abort();
    const reqSeq = ++fetchSeqRef.current;
    const controller = new AbortController();
    signingRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), POLL_INTERVAL);
    setSigningSignature(true);
    setFeedback(null);
    let signed = false;
    try {
      let challenge = challengeRef.current;
      if (!challenge) {
        const summary = await resolveDeviceSummary();
        const latestData = await getNotes(controller.signal, summary?.keyFingerprint, normalizedSharedNoteId, avatarsOnly);
        if (!controller.signal.aborted && reqSeq === fetchSeqRef.current) {
          applyTracesSnapshot(latestData, Boolean(summary?.keyFingerprint));
          if (typeof latestData.challenge === "string" && latestData.challenge) {
            challenge = latestData.challenge;
          }
        }
      }
      if (!challenge) {
        throw new Error("Missing challenge");
      }

      let device: DeviceProofPayload;
      try {
        device = await signTraceRequest({
          action: "sign",
          challenge,
          message: "",
          signature: trimmed,
          targetId: targetNote.id,
        });
      } catch {
        setFeedback({
          kind: "error",
          text: "Couldn’t verify this device to lock your signature.",
        });
        return;
      }

      const response = await fetch("/api/traces", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          id: targetNote.id,
          signature: trimmed,
          challenge,
          device,
        }),
      });

      const payload = (await response.json().catch(() => null)) as TraceMutationResponse | null;
      if (typeof payload?.challenge === "string" && payload.challenge) {
        challengeRef.current = payload.challenge;
      }
      const errorCode = typeof payload?.code === "string" ? payload.code : "";
      const errorText = typeof payload?.error === "string" ? payload.error : "";

      if (
        (response.status === 400 || response.status === 401 || response.status === 403)
        && (/challenge/i.test(errorCode) || /challenge/i.test(errorText))
      ) {
        if (!payload?.challenge) challengeRef.current = null;
        if (signingRef.current === controller) signingRef.current = null;
        void refresh();
        setFeedback({
          kind: "error",
          text: "Security check refreshed. Please sign again.",
        });
        return;
      }

      if (response.status === 403 && /immutable/i.test(errorText)) {
        if (signingRef.current === controller) signingRef.current = null;
        void refresh();
        setFeedback({
          kind: "error",
          text: "Published signatures are immutable.",
        });
        return;
      }

      if (response.status === 403) {
        if (!payload?.challenge) {
          if (signingRef.current === controller) signingRef.current = null;
          void refresh();
        }
        setFeedback({ kind: "error", text: "You can only sign your own note." });
        return;
      }

      if (response.status === 404) {
        syncOwnMarkId(null);
        if (signingRef.current === controller) signingRef.current = null;
        void refresh();
        setFeedback({
          kind: "error",
          text: errorText || "No existing note found for this device.",
        });
        return;
      }

      if (response.status === 429) {
        if (!payload?.challenge) {
          if (signingRef.current === controller) signingRef.current = null;
          void refresh();
        }
        setFeedback({ kind: "error", text: "Too many updates. Try again shortly." });
        return;
      }

      if (!response.ok || !payload?.mark) {
        if (!payload?.challenge) {
          if (signingRef.current === controller) signingRef.current = null;
          void refresh();
        }
        setFeedback({
          kind: "error",
          text: errorText || "Couldn’t lock your signature. Please try again.",
        });
        return;
      }

      const { mark } = payload;
      signed = true;
      setFetchedOwnMark(mark);
      setSignatureSummary((current) => current && { ...current, total: current.total + 1 });
      setMarks((current) =>
        current.some((note) => note.id === mark.id)
          ? current.map((note) => (note.id === mark.id ? mark : note))
          : current,
      );
      if (typeof payload.ownMarkId === "string" && payload.ownMarkId) {
        syncOwnMarkId(payload.ownMarkId);
      }
      setJustSignedId(mark.id);
      setSignatureInput("");
      setLiveError(false);
      setFeedback({
        kind: "success",
        text: "Signature locked.",
      });
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") {
        setFeedback({
          kind: "error",
          text: "Couldn’t lock your signature. Please try again.",
        });
      }
    } finally {
      window.clearTimeout(timeout);
      if (signingRef.current === controller) signingRef.current = null;
      setSigningSignature(false);
      if (signed && avatarsOnly) void refresh();
    }
  }

  async function handleShareNote(note: Note) {
    if (typeof window === "undefined") return;
    const sharePath = note.slug
      ? `/n/${encodeURIComponent(note.slug)}`
      : `/?note=${encodeURIComponent(note.id)}`;
    const shareUrl = `${window.location.origin}${sharePath}`;
    const copied = await copyTextToClipboard(shareUrl);
    if (!copied) {
      setFeedback({ kind: "error", text: "Couldn’t copy share link." });
      return;
    }
    window.clearTimeout(copyTimerRef.current);
    setCopiedNoteId(note.id);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = 0;
      setCopiedNoteId((prev) => (prev === note.id ? null : prev));
    }, COPY_FEEDBACK_MS);
  }

  // Comments are immutable once sent — a device that already has a mark can
  // never post again, so this only ever creates a brand-new note.
  async function postNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeOwnId || posting.current || signingRef.current) return;
    const message = draft.trim();
    if (!message) {
      setFeedback({
        kind: "validation",
        target: "message",
        text: "Write a note before posting.",
      });
      input.current?.focus();
      return;
    }
    if ([...message].length > MAX_MESSAGE_LENGTH) {
      setFeedback({
        kind: "validation",
        target: "message",
        text: `Keep your note to ${MAX_MESSAGE_LENGTH} characters.`,
      });
      input.current?.focus();
      return;
    }
    liveRead.current?.abort();
    const reqSeq = ++fetchSeqRef.current;
    const controller = new AbortController();
    posting.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), POLL_INTERVAL);
    setSubmitting(true);
    setFeedback(null);
    try {
      let challenge = challengeRef.current;
      if (!challenge) {
        const summary = await resolveDeviceSummary();
        const latestData = await getNotes(controller.signal, summary?.keyFingerprint, normalizedSharedNoteId, avatarsOnly);
        if (!controller.signal.aborted && reqSeq === fetchSeqRef.current) {
          applyTracesSnapshot(latestData, Boolean(summary?.keyFingerprint));
          if (typeof latestData.ownMarkId === "string" && latestData.ownMarkId) {
            setLiveError(false);
            setDraft("");
            setFeedback({ kind: "error", text: ALREADY_POSTED_MESSAGE });
            return;
          }
          if (typeof latestData.challenge === "string" && latestData.challenge) {
            challenge = latestData.challenge;
          }
        }
      }
      if (!challenge) {
        throw new Error("Missing challenge");
      }

      let device: DeviceProofPayload;
      try {
        device = await signTraceRequest({
          action: "create",
          challenge,
          message,
        });
      } catch {
        setFeedback({
          kind: "error",
          text: "Couldn’t verify this device to post your note.",
        });
        return;
      }

      const response = await fetch("/api/traces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ message, shape: "round", challenge, device }),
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
          text: ALREADY_POSTED_MESSAGE,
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
        setFeedback({ kind: "error", text: "Comments cannot be changed once sent." });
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
          text: errorText || "Couldn’t post your note. Please try again.",
        });
        return;
      }

      const { mark } = payload;
      if (useAdaptive) {
        submittedIdRef.current = mark.id;
        pendingSaluteIdRef.current = mark.id;
      }
      setFetchedOwnMark(mark);
      setMarks((current) => [mark, ...current.filter((note) => note.id !== mark.id)].slice(0, NOTE_LIMIT));
      const resolvedOwnId =
        typeof payload.ownMarkId === "string" && payload.ownMarkId
          ? payload.ownMarkId
          : mark.id;
      setAnimateBounce(true);
      syncOwnMarkId(resolvedOwnId);
      setLiveError(false);
      setDraft("");
      setFeedback({
        kind: "success",
        text: "Note posted.",
      });
      if (window.matchMedia("(pointer: coarse)").matches || overlay.current?.dataset.typing === "true") {
        input.current?.blur();
      }
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") {
        setFeedback({
          kind: "error",
          text: "Couldn’t post your note. Please try again.",
        });
      }
    } finally {
      window.clearTimeout(timeout);
      if (posting.current === controller) posting.current = null;
      setSubmitting(false);
    }
  }

  const hasText = draft.trim().length > 0;
  const signatureConfirmed = Boolean(justSignedId && ownMark?.id === justSignedId);
  const showSignature = signatureOpen && ownMark !== null && (!ownMark.signature || signatureConfirmed);
  const signaturePreview = signatureConfirmed ? ownMark?.signature : signatureInput.trim();
  const isShareMode = ownMark !== null;
  const isLocked = Boolean(activeOwnId) && !showSignature;
  const shareCopied = Boolean(ownMark && copiedNoteId === ownMark.id);
  const showAction = hasText || submitting || Boolean(activeOwnId);
  const actionApart = showAction;
  const isSignatureInvalid = feedback?.kind === "validation" && feedback.target === "signature";
  const isMessageInvalid = feedback?.kind === "validation" && feedback.target !== "signature";

  const isReducedMotion = useAdaptive ? prefersReducedMotion() : false;

  return (
    <div
      ref={overlay}
      className={styles.overlay}
      role="region"
      aria-label="Guestbook"
      inert={!revealed || undefined}
      data-revealed={revealed}
      data-ready={useAdaptive ? adaptiveReady : notesReady}
      data-adaptive-wall={useAdaptive ? "true" : undefined}
      data-compact-long={useAdaptive ? undefined : needsWideNotes}
    >
      <span className="sr-only" aria-live="polite">
        {copiedNoteId ? "Share link copied to clipboard." : ""}
      </span>
      {useAdaptive && (
        <div ref={rulerRef} className={styles.ruler} aria-hidden="true" inert />
      )}
      {useAdaptive && adaptiveReady && adaptiveLayout && adaptiveLayout.plan.length > 0 && (
        <ul ref={list} className={styles.list} aria-label="Recent notes">
          {adaptiveLayout.plan.map((b, index) => {
            const note = adaptiveLayout.notes[index];
            if (!note) return null;
            const isOwn = activeOwnId !== null && activeOwnId === note.id;
            const isSharedNote = matchesSharedRef(note, normalizedSharedNoteId);
            const isSharedHighlight = highlightedSharedId !== null && highlightedSharedId === note.id;
            const isScroll = adaptiveLayout.cap > 0;
            const isFresh = adaptiveLayout.freshIds.has(b.id);
            const isSubmitted = adaptiveLayout.submittedId === b.id;
            const focusX = adaptiveLayout.scene.focus?.x ?? adaptiveLayout.scene.w * 0.5;
            const originX = b.x + b.w / 2 < focusX ? "100%" : "0%";
            const outwardIdx = adaptiveLayout.outwardOrder.get(b.id) ?? index;
            const lagMs = isSubmitted ? 0 : 380 + outwardIdx * 135;
            const isScrollInert =
              isScroll
              && isFresh
              && !isSubmitted
              && !isReducedMotion
              && !(scrollRevealed?.id === note.id && scrollRevealed?.plan === adaptiveLayout.plan);
            const floatVars = noteFloatStyle(note.id);
            const laneStyle: CSSProperties & Record<string, string> = {
              maxWidth: `${b.key}px`,
              "--bubble-x": `${b.x}px`,
              "--bubble-y": `${b.y}px`,
              "--float-x": floatVars.x,
              "--float-y": floatVars.y,
              "--float-dur": floatVars.dur,
              "--float-delay": isFresh && !isReducedMotion
                ? "calc(var(--adaptive-lag, 0ms) + 320ms)"
                : floatVars.delay,
            };
            if (isScroll) {
              laneStyle["--cap"] = `${adaptiveLayout.cap}px`;
            }
            if (isFresh && !isReducedMotion) {
              laneStyle["--adaptive-origin"] = originX;
              laneStyle["--adaptive-lag"] = `${lagMs}ms`;
            }
            return (
              <li
                key={note.id}
                className={styles.lane}
                style={laneStyle}
                data-id={note.id}
                data-placed="true"
                data-own={isOwn}
                data-shared={isSharedNote ? "true" : undefined}
                data-fresh={isFresh && !isReducedMotion ? "true" : undefined}
                data-scroll={isScroll ? "true" : undefined}
                data-scroll-note-id={isScroll ? note.id : undefined}
              >
                <div
                  tabIndex={isOwn ? -1 : undefined}
                  data-guestbook-bubble=""
                  className={styles.bubble}
                  role="group"
                  aria-label={note.signature ? `Note by ${note.signature}` : "Visitor note"}
                  data-shared-highlight={isSharedHighlight ? "true" : undefined}
                  inert={isScrollInert || undefined}
                  onAnimationStart={
                    isScroll && isFresh ? () => setScrollRevealed({ id: note.id, plan: adaptiveLayout.plan }) : undefined
                  }
                >
                  {note.signature && (
                    <>
                      <SignatureAvatar
                        signature={note.signature}
                        size={32}
                        reveal={justSignedId === note.id}
                        className={styles.noteAvatar}
                      />
                      <span className="sr-only">{note.signature}: </span>
                    </>
                  )}
                  <span
                    className={styles.message}
                    data-guestbook-msg=""
                    dir="auto"
                    tabIndex={isScroll ? 0 : undefined}
                    role={isScroll ? "region" : undefined}
                    aria-label={isScroll ? `Comment by ${note.signature || "Visitor"}` : undefined}
                  >
                    {note.message}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!useAdaptive && !avatarsOnly && marks.length > 0 && (
        <ul ref={list} className={styles.list} aria-label="Recent notes">
          {marks.map((note) => {
            const isOwn = activeOwnId !== null && activeOwnId === note.id;
            const isSharedNote = matchesSharedRef(note, normalizedSharedNoteId);
            const isSharedHighlight = highlightedSharedId !== null && highlightedSharedId === note.id;
            return (
              <li
                key={note.id}
                className={styles.lane}
                data-own={isOwn}
                data-shared={isSharedNote ? "true" : undefined}
                data-long-token={/[!-~]{48}/.test(note.message)}
              >
                <div
                  className={styles.bubble}
                  data-shared-highlight={isSharedHighlight ? "true" : undefined}
                >
                  {note.signature && (
                    <SignatureAvatar signature={note.signature} size={32} reveal={justSignedId === note.id} />
                  )}
                  <span className={styles.message}>
                    {note.signature && <span className="sr-only">{note.signature}: </span>}
                    {note.message}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {showSharedDetailCard && sharedTarget && (
        <div
          className={styles.sharedDetailCard}
          data-shared-detail-card="true"
          data-guestbook-obstacle
          data-shared-highlight={highlightedSharedId === sharedTarget.id ? "true" : undefined}
          role="region"
          aria-label={sharedTarget.signature ? `Shared note by ${sharedTarget.signature}` : "Shared note"}
        >
          <div className={styles.sharedDetailHeader}>
            <div className={styles.sharedDetailMeta}>
              {sharedTarget.signature && (
                <SignatureAvatar
                  signature={sharedTarget.signature}
                  size={32}
                  className={styles.noteAvatar}
                />
              )}
              <span className={styles.sharedDetailAuthor}>
                {sharedTarget.signature ? sharedTarget.signature : "Shared note"}
              </span>
            </div>
            <button
              type="button"
              className={styles.sharedDetailClose}
              aria-label="Close shared note"
              onClick={() => {
                if (normalizedSharedNoteId) setDismissedSharedKey(normalizedSharedNoteId);
              }}
            >
              <NoteGlyph size={16}><path d="m7 7 10 10M17 7 7 17" /></NoteGlyph>
            </button>
          </div>
          <span className={styles.sharedDetailMessage} dir="auto">
            {sharedTarget.message}
          </span>
        </div>
      )}
      <div
        id="leave-a-trace"
        className={styles.dock}
        data-signature-shelf={showShelf || undefined}
        data-awaiting-owner={(useAdaptive && !identityChecked && !liveError) || undefined}
        data-guestbook-obstacle data-hero-dock data-landing-dock
      >
        {showShelf && (
          <div className={styles.signatureShelf}>
            {showPhoneNote && (
              <div ref={phoneNote} className={styles.phoneOwnNote} data-phone-own-note role="group" aria-label="Your note">
                <p className={styles.shelfLabel} aria-hidden="true">Your note</p>
                <p className={styles.phoneNoteText}>{ownMark.message}</p>
              </div>
            )}
            {shelfSignatures.size > 0 && (
              <div>
                <p className={styles.shelfLabel}>Recent signatures</p>
                <ul className={styles.shelfAvatars} aria-label="Recent signatures">
                  {[...shelfSignatures].map(([id, signature]) => (
                    <li key={id}>
                      <span
                        className={styles.avatarBadge}
                        data-shared-highlight={highlightedSharedId === id || undefined}
                      >
                        <SignatureAvatar signature={signature} size={32} reveal={justSignedId === id} />
                        <span className="sr-only">{signature}</span>
                      </span>
                    </li>
                  ))}
                  {hiddenSignatures > 0 && (
                    <li className={styles.shelfOverflow}>
                      <span aria-hidden="true">+{hiddenSignatures}</span>
                      <span className="sr-only">{hiddenSignatures} more {hiddenSignatures === 1 ? "signature" : "signatures"}</span>
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>
        )}
        <div
          className={styles.feedback}
          id="guestbook-feedback"
          role="status"
          aria-live="polite"
          data-background-error={liveError && !feedback}
          data-error={feedback?.kind === "error" || feedback?.kind === "validation"}
          data-success={feedback?.kind === "success"}
          data-info={feedback?.kind === "info"}
        >
          {feedback?.text ?? (liveError && (
            <span className="sr-only">Couldn’t load notes. Retrying automatically.</span>
          ))}
        </div>
        {ownMark && !ownMark.signature && !showSignature && (
          <button data-glass-host="" type="button" className={styles.dockButton} aria-label="Sign your note" onClick={openSignature}>
            <ButtonGlass />
            <NoteGlyph><SealStroke /></NoteGlyph>
          </button>
        )}
        {(!signedWall || signatureConfirmed) && <form
          data-complete={signedWall || undefined}
          inert={signedWall || undefined}
          className={styles.form}
          data-glass-host=""
          data-apart={actionApart}
          data-action={showAction}
          data-state={feedback?.kind ?? "idle"}
          aria-busy={submitting || signingSignature}
          onSubmit={(event) => {
            if (!showSignature) {
              if (!isShareMode && !isLocked) {
                void postNote(event);
              } else {
                event.preventDefault();
              }
              return;
            }
            event.preventDefault();
            if (!signatureConfirmed) void handleSignNote();
          }}
          noValidate
        >
          <ComposerGlass apart={actionApart} />
          {showSignature ? (
            <div
              key="signature"
              className={styles.composerFields}
            >
              <span className={styles.signaturePreview} aria-hidden="true">
                {signaturePreview ? (
                  <SignatureAvatar signature={signaturePreview} size={24} />
                ) : (
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.5" strokeLinecap="round">
                    <circle cx="12" cy="12" r="10" strokeDasharray="2 3" />
                    <path d="M12 8v8m-4-4h8" />
                  </svg>
                )}
              </span>
              <input
                ref={signatureInputRef}
                className={styles.input}
                aria-label="Signature"
                type="text"
                enterKeyHint="done"
                maxLength={MAX_SIGNATURE_LENGTH}
                autoComplete="off"
                aria-describedby={feedback ? "guestbook-feedback" : undefined}
                aria-invalid={isSignatureInvalid}
                placeholder="Signature"
                value={signatureConfirmed ? signaturePreview ?? "" : signatureInput}
                readOnly={signingSignature || signatureConfirmed}
                onChange={(event) => {
                  setSignatureInput(event.target.value);
                  if (feedback) setFeedback(null);
                }}
              />
              <button
                data-glass-host=""
                type="button"
                className={styles.skipSignature}
                disabled={signingSignature || signatureConfirmed}
                aria-label="Skip signing"
                onClick={skipSignature}
              >
                <ButtonGlass />
                <NoteGlyph size={18}><path d="m7 7 10 10M17 7 7 17" /></NoteGlyph>
              </button>
              <button
                data-glass-host=""
                ref={signButtonRef}
                type="submit"
                className={styles.signButton}
                data-signing={signingSignature}
                data-confirmed={signatureConfirmed}
                aria-disabled={signingSignature || signatureConfirmed}
                aria-label={signatureConfirmed ? "Signature locked" : signingSignature ? "Locking signature" : "Sign"}
              >
                <ButtonGlass tinted={!signingSignature && !signatureConfirmed} />
                <NoteGlyph>
                  <g className={styles.actionStroke}><SealStroke /></g>
                  <g className={styles.signSpinner}>
                    <circle cx="12" cy="12" r="8" opacity=".28" />
                    <path d="M12 4a8 8 0 0 1 8 8" />
                  </g>
                  <ConfirmationStroke />
                </NoteGlyph>
              </button>
            </div>
          ) : (
            <div key="note" className={styles.composerFields}>
              <span className={styles.composerGlyph} aria-hidden="true">
                <NoteGlyph size={20}>
                  <path d="M8 4h6l4 4v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm6 0v4h4M9 12h6m-6 4h4" />
                </NoteGlyph>
              </span>
              <input
                ref={input}
                className={styles.input}
                aria-label={isLocked ? "Your posted note (cannot be edited)" : "Guestbook note"}
                type="text"
                enterKeyHint={isLocked ? undefined : "send"}
                autoComplete="off"
                tabIndex={revealed ? undefined : -1}
                aria-describedby={feedback ? "guestbook-feedback" : undefined}
                aria-invalid={isMessageInvalid}
                placeholder={isLocked && !ownMark ? "Loading your posted note…" : "Leave a note…"}
                value={isLocked ? (ownMark?.message ?? "") : draft}
                readOnly={submitting || isLocked}
                data-locked={isLocked || undefined}
                onFocus={() => { if (liveError) void refresh(); }}
                onChange={isLocked ? undefined : (event) => {
                  setDraft(event.target.value);
                  if (feedback) setFeedback(null);
                }}
              />
            </div>
          )}
          <span className={styles.actionSlot} data-glass-drop="">
            {showAction && (
              <button
                className={styles.actionButton}
                type={isShareMode || isLocked ? "button" : "submit"}
                disabled={isLocked ? (!ownMark || submitting) : submitting}
                tabIndex={revealed ? undefined : -1}
                aria-busy={submitting}
                data-mode={isShareMode ? "share" : "send"}
                data-submitting={submitting}
                data-copied={isShareMode && shareCopied}
                aria-label={
                  isShareMode
                    ? (shareCopied ? "Share link copied" : "Share your note")
                    : (submitting ? "Posting guestbook note" : "Post guestbook note")
                }
                onClick={isShareMode ? () => {
                  if (isShareMode && ownMark && !submitting) void handleShareNote(ownMark);
                } : undefined}
              >
                <span ref={actionIconRef} className={styles.actionIcons} aria-hidden="true">
                  <span className={styles.bounceLayer}>
                    <BounceIcon share={isShareMode} visualRef={actionIconRef} animate={animateBounce} />
                  </span>
                  <svg
                    className={`${styles.actionOverlay} ${styles.spinnerIcon}`}
                    width="18"
                    height="18"
                    viewBox="0 0 20 20"
                    fill="none"
                    focusable="false"
                  >
                    <circle
                      cx="10"
                      cy="10"
                      r="6.25"
                      stroke="currentColor"
                      strokeOpacity="0.24"
                      strokeWidth="2"
                    />
                    <path
                      className={styles.spinnerArc}
                      d="M10 3.75A6.25 6.25 0 0 1 16.25 10"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className={`${styles.actionOverlay} ${styles.copiedOverlay}`}>
                    <NoteGlyph size={20}><ConfirmationStroke /></NoteGlyph>
                  </span>
                </span>
              </button>
            )}
          </span>
        </form>}
      </div>
    </div>
  );
}
