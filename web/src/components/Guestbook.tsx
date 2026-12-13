"use client";

import ButtonGlass, { ComposerGlass } from "@/components/ButtonGlass";
import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
  type FormEvent, type ReactNode, type RefObject,
} from "react";
import {
  getDeviceSummary,
  signTraceRequest,
  type DeviceIdentitySummary,
  type DeviceProofPayload,
} from "@/lib/deviceIdentity";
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

function PencilStroke() {
  return <path d="m5 15-1 5 5-1L20 8l-4-4L5 15Zm9-9 4 4" />;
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
type GuestbookProps = {
  stageRef: RefObject<HTMLElement | null>;
  characterBounds: SceneRect | null;
  characterUnavailable?: boolean;
  characterSettled: boolean;
  revealed?: boolean;
  sharedNoteId?: string | null;
  avatarsOnly?: boolean;
};

const NOTE_LIMIT = 12;
const SHELF_AVATAR_LIMIT = 5;
const POLL_INTERVAL = 20_000;
const MAX_MESSAGE_LENGTH = 180;
const MAX_SIGNATURE_LENGTH = 40;
const COMPACT_LONG_WEIGHT = 72;
const SUCCESS_DISMISS_MS = 4_000;
const SENT_FEEDBACK_MS = 1_100;
const SIGNATURE_CONFIRM_MS = 1_450;
const COPY_FEEDBACK_MS = 2_000;
const SHARED_HIGHLIGHT_MS = 2_500;
const LOAD_ERROR = "Couldn’t load notes. Please try again.";
const EMPTY_EDIT_MESSAGE = "Your note can’t be empty — notes can be edited, not deleted.";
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

export default function Guestbook({
  stageRef,
  characterBounds,
  characterUnavailable,
  characterSettled,
  revealed = true,
  sharedNoteId = null,
  avatarsOnly = false,
}: GuestbookProps) {
  const normalizedSharedNoteId = sharedNoteId?.trim() || null;
  const overlay = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const phoneNote = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const signatureInputRef = useRef<HTMLInputElement>(null);
  const signButtonRef = useRef<HTMLButtonElement>(null);
  const focusFrameRef = useRef<number>(0);
  const sentTimerRef = useRef<number>(0);
  const copyTimerRef = useRef<number>(0);
  const sharedHighlightTimerRef = useRef<number>(0);
  const previousLayout = useRef<GuestbookLayout | undefined>(undefined);
  const liveRead = useRef<AbortController | null>(null);
  const posting = useRef<AbortController | null>(null);
  const signingRef = useRef<AbortController | null>(null);
  const highlightedSharedKeyRef = useRef<string | null>(null);
  const missingSharedKeyRef = useRef<string | null>(null);
  const deviceSummaryRef = useRef<Promise<DeviceIdentitySummary | null> | null>(null);
  const challengeRef = useRef<string | null>(null);
  const [marks, setMarks] = useState<Note[]>([]);
  const [signatureSummary, setSignatureSummary] = useState<TraceSignatureSummary | null>(null);
  const [liveError, setLiveError] = useState(false);
  const [ownMarkId, setOwnMarkId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [signatureInput, setSignatureInput] = useState("");
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [signingSignature, setSigningSignature] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [copiedNoteId, setCopiedNoteId] = useState<string | null>(null);
  const [justSignedId, setJustSignedId] = useState<string | null>(null);
  const [highlightedSharedId, setHighlightedSharedId] = useState<string | null>(null);

  const clearSent = useCallback(() => {
    window.clearTimeout(sentTimerRef.current);
    sentTimerRef.current = 0;
    setSent(false);
  }, []);

  const triggerSent = useCallback(() => {
    window.clearTimeout(sentTimerRef.current);
    setSent(true);
    sentTimerRef.current = window.setTimeout(() => {
      sentTimerRef.current = 0;
      setSent(false);
    }, SENT_FEEDBACK_MS);
  }, []);

  useEffect(() => {
    return () => {
      window.clearTimeout(sentTimerRef.current);
      window.clearTimeout(copyTimerRef.current);
      window.clearTimeout(sharedHighlightTimerRef.current);
      cancelAnimationFrame(focusFrameRef.current);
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
    if (liveRead.current || posting.current || signingRef.current) return;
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
        sharedMark: latestSharedMark,
        sharedNoteMissing: latestSharedNoteMissing,
        signatureSummary: latestSignatures,
      } = await getNotes(controller.signal, summary?.keyFingerprint, normalizedSharedNoteId, avatarsOnly);
      if (!controller.signal.aborted) {
        if (latestSignatures) setSignatureSummary(latestSignatures);
        if (Array.isArray(latest)) {
          setMarks((current) => (
            current.length === latest.length
            && current.every(
              (note, i) =>
                note.id === latest[i].id
                && (note.slug ?? "") === (latest[i].slug ?? "")
                && note.message === latest[i].message
                && (note.signature ?? "") === (latest[i].signature ?? ""),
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
        if (normalizedSharedNoteId && latestSharedNoteMissing) {
          if (missingSharedKeyRef.current !== normalizedSharedNoteId) {
            missingSharedKeyRef.current = normalizedSharedNoteId;
            setFeedback((current) =>
              current?.kind === "error" || current?.kind === "validation"
                ? current
                : { kind: "info", text: SHARED_MISSING_MESSAGE },
            );
          }
        } else if (normalizedSharedNoteId && latestSharedMark) {
          missingSharedKeyRef.current = null;
        }
        setLiveError(false);
      }
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") setLiveError(true);
    } finally {
      window.clearTimeout(timeout);
      if (liveRead.current === controller) liveRead.current = null;
    }
  }, [resolveDeviceSummary, syncOwnMarkId, normalizedSharedNoteId, setFeedback, avatarsOnly]);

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
  const ownMark = marks.find((m) => m.id === activeOwnId) ?? null;
  const showPhoneNote = avatarsOnly && ownMark !== null;
  const sharedMarkInWall = normalizedSharedNoteId
    ? marks.find((note) => matchesSharedRef(note, normalizedSharedNoteId)) ?? null
    : null;
  const priorityNoteId = sharedMarkInWall?.id ?? normalizedSharedNoteId ?? activeOwnId;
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
  const needsWideNotes = !avatarsOnly && (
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
    const stage = stageRef.current;
    if (!stage) return;
    stage.dataset.guestbookCompactLong = String(needsWideNotes);
    return () => {
      delete stage.dataset.guestbookCompactLong;
    };
  }, [stageRef, needsWideNotes]);

  useEffect(() => {
    if (!normalizedSharedNoteId || !notesReady) return;
    const matchedNote = marks.find((note) => matchesSharedRef(note, normalizedSharedNoteId));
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
  }, [normalizedSharedNoteId, notesReady, marks]);

  useEffect(() => {
    if (feedback?.kind !== "success") return;
    const timer = window.setTimeout(() => setFeedback(null), SUCCESS_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!justSignedId) return;
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      const restoreFocus = active === signButtonRef.current || active === signatureInputRef.current;
      setSignatureOpen(false);
      setJustSignedId(null);
      if (restoreFocus) {
        cancelAnimationFrame(focusFrameRef.current);
        focusFrameRef.current = requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
      }
    }, SIGNATURE_CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [justSignedId]);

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

  useLayoutEffect(() => {
    if (avatarsOnly || !marks.length) {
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
  }, [stageRef, marks, avatarsOnly, characterBounds, characterUnavailable, notesReady, needsWideNotes, priorityNoteId]);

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

  function selectOwnNote(fallbackMessage: string) {
    if (submitting || signingSignature) return;
    const text = ownMark?.message ?? fallbackMessage;
    setSignatureOpen(false);
    setJustSignedId(null);
    setDraft(text);
    if (sent) clearSent();
    if (feedback) setFeedback(null);
    const focusEdit = () => {
      input.current?.setSelectionRange(text.length, text.length);
      return input.current;
    };
    if (input.current) focusEdit()?.focus({ preventScroll: true });
    else focusComposer(focusEdit);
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
        if (latestData.signatureSummary) setSignatureSummary(latestData.signatureSummary);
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
      setSignatureSummary((current) => current && { ...current, total: current.total + 1 });
      setMarks((current) =>
        current.some((note) => note.id === mark.id)
          ? current.map((note) => (note.id === mark.id ? mark : note))
          : [mark, ...current].slice(0, NOTE_LIMIT),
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

  async function postNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (posting.current || signingRef.current) return;
    const isEditing = Boolean(activeOwnId);
    const message = draft.trim();
    if (!message) {
      setFeedback({
        kind: "validation",
        target: "message",
        text: isEditing ? EMPTY_EDIT_MESSAGE : "Write a note before posting.",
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
    const controller = new AbortController();
    posting.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), POLL_INTERVAL);
    setSubmitting(true);
    clearSent();
    setFeedback(null);
    try {
      let challenge = challengeRef.current;
      if (!challenge) {
        const summary = await resolveDeviceSummary();
        const latestData = await getNotes(controller.signal, summary?.keyFingerprint, normalizedSharedNoteId, avatarsOnly);
        if (latestData.signatureSummary) setSignatureSummary(latestData.signatureSummary);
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
        setFeedback({ kind: "validation", target: "message", text: EMPTY_EDIT_MESSAGE });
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
      if (isEditing) {
        triggerSent();
      } else if (!mark.signature) {
        const returnFocus = overlay.current?.contains(document.activeElement) || document.activeElement === document.body;
        setSignatureOpen(true);
        if (returnFocus) focusComposer(() => signButtonRef.current);
      }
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
  const signatureConfirmed = Boolean(justSignedId && ownMark?.id === justSignedId);
  const showSignature = signatureOpen && ownMark !== null && (!ownMark.signature || signatureConfirmed);
  const signaturePreview = signatureConfirmed ? ownMark?.signature : signatureInput.trim();
  const shareCopied = Boolean(ownMark && copiedNoteId === ownMark.id);
  const showSend = !showSignature && (hasText || submitting || sent);
  const showShare = !showSend && ownMark !== null;
  const actionApart = showSend ? !submitting && !sent : showShare && !shareCopied;
  const isSignatureInvalid = feedback?.kind === "validation" && feedback.target === "signature";
  const isMessageInvalid = feedback?.kind === "validation" && feedback.target !== "signature";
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
      <span className="sr-only" aria-live="polite">
        {copiedNoteId ? "Share link copied to clipboard." : ""}
      </span>
      {!avatarsOnly && marks.length > 0 && (
        <ul ref={list} className={styles.list} aria-label="Recent notes">
          {marks.map((note) => {
            const isOwn = activeOwnId !== null && activeOwnId === note.id;
            const isSharedNote = matchesSharedRef(note, normalizedSharedNoteId);
            const isSharedHighlight = highlightedSharedId !== null && highlightedSharedId === note.id;
            const Bubble = isOwn ? "button" : "div";
            return (
              <li
                key={note.id}
                className={styles.lane}
                data-own={isOwn}
                data-shared={isSharedNote ? "true" : undefined}
                data-long-token={/[!-~]{48}/.test(note.message)}
              >
                <Bubble
                  data-glass-host={isOwn ? "" : undefined}
                  className={styles.bubble}
                  data-shared-highlight={isSharedHighlight ? "true" : undefined}
                  type={isOwn ? "button" : undefined}
                  aria-label={isOwn ? `Edit your note${note.signature ? ` (${note.signature})` : ""}: ${note.message}` : undefined}
                  onClick={isOwn ? () => selectOwnNote(note.message) : undefined}
                >
                  {isOwn && <ButtonGlass />}
                  {note.signature && (
                    <SignatureAvatar signature={note.signature} size={32} reveal={justSignedId === note.id} />
                  )}
                  <span className={styles.message}>
                    {!isOwn && note.signature && <span className="sr-only">{note.signature}: </span>}
                    {note.message}
                  </span>
                  {isOwn && (
                    <span className={styles.editIndicator} aria-hidden="true">
                      <NoteGlyph size={12}><PencilStroke /></NoteGlyph>
                    </span>
                  )}
                </Bubble>
              </li>
            );
          })}
        </ul>
      )}
      <div
        id="leave-a-trace"
        className={styles.dock}
        data-signature-shelf={showShelf || undefined}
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
                  {[...shelfSignatures].map(([id, signature]) => {
                    const signedOwnNote = ownMark?.id === id ? ownMark : null;
                    const Badge = signedOwnNote ? "button" : "span";
                    return (
                      <li key={id}>
                        <Badge
                          data-glass-host={signedOwnNote ? "" : undefined}
                          className={styles.avatarBadge}
                          type={signedOwnNote ? "button" : undefined}
                          aria-label={signedOwnNote ? `Edit your note signed ${signature}` : undefined}
                          data-shared-highlight={highlightedSharedId === id || undefined}
                          onClick={signedOwnNote ? () => selectOwnNote(signedOwnNote.message) : undefined}
                        >
                          {signedOwnNote && <ButtonGlass />}
                          <SignatureAvatar signature={signature} size={32} reveal={justSignedId === id} />
                          {!signedOwnNote && <span className="sr-only">{signature}</span>}
                        </Badge>
                      </li>
                    );
                  })}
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
        <form
          className={styles.form}
          data-glass-host=""
          data-apart={actionApart}
          data-action={showSend || showShare}
          data-state={feedback?.kind ?? "idle"}
          aria-busy={submitting || signingSignature}
          onSubmit={(event) => {
            if (!showSignature) {
              void postNote(event);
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
              <span className={styles.composerGlyph} data-editing={Boolean(activeOwnId)} aria-hidden="true">
                <NoteGlyph size={20}>
                  <g className={styles.noteStroke}>
                    <path d="M8 4h6l4 4v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm6 0v4h4M9 12h6m-6 4h4" />
                  </g>
                  <g className={styles.pencilStroke}><PencilStroke /></g>
                </NoteGlyph>
              </span>
              <input
                ref={input}
                className={styles.input}
                aria-label="Guestbook note"
                type="text"
                enterKeyHint="send"
                autoComplete="off"
                tabIndex={revealed ? undefined : -1}
                aria-describedby={feedback ? "guestbook-feedback" : undefined}
                aria-invalid={isMessageInvalid}
                placeholder="Leave a note…"
                value={draft}
                readOnly={submitting}
                onFocus={() => { if (liveError) void refresh(); }}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (sent) clearSent();
                  if (feedback) setFeedback(null);
                }}
              />
            </div>
          )}
          <span className={styles.actionSlot} data-glass-drop="">
            {showSend ? (
              <button
                key="send"
                className={styles.send}
                type="submit"
                disabled={submitting || sent}
                tabIndex={revealed ? undefined : -1}
                aria-busy={submitting}
                data-submitting={submitting}
                data-sent={sent && !submitting}
                aria-label={sent ? "Note updated" : sendAriaLabel}
              >
                <span className={styles.sendIcons} aria-hidden="true">
                  <svg
                    className={`${styles.sendIcon} ${styles.arrowIcon}`}
                    width="18"
                    height="18"
                    viewBox="0 0 20 20"
                    fill="none"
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
                  <svg
                    className={`${styles.sendIcon} ${styles.spinnerIcon}`}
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
                      d="M10 3.75A6.25 6.25 0 0 1 16.25 10"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                  <svg
                    className={`${styles.sendIcon} ${styles.checkIcon}`}
                    width="18"
                    height="18"
                    viewBox="0 0 20 20"
                    fill="none"
                    focusable="false"
                  >
                    <path
                      d="M5.5 10.5L8.75 13.75L14.75 7.25"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </button>
            ) : showShare ? (
              <button
                type="button"
                key="share"
                className={styles.shareButton}
                tabIndex={revealed ? undefined : -1}
                data-copied={shareCopied}
                aria-label={shareCopied ? "Share link copied" : "Share your note"}
                onClick={() => void handleShareNote(ownMark)}
              >
                <NoteGlyph>
                  <g className={styles.actionStroke}>
                    <path d="M12 15V3m-4 4 4-4 4 4M7.5 10H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1.5" />
                  </g>
                  <ConfirmationStroke />
                </NoteGlyph>
              </button>
            ) : null}
          </span>
        </form>
        {ownMark && !ownMark.signature && !showSignature && (
          <button data-glass-host="" type="button" className={styles.dockButton} aria-label="Sign your note" onClick={openSignature}>
            <ButtonGlass />
            <NoteGlyph><SealStroke /></NoteGlyph>
          </button>
        )}
      </div>
    </div>
  );
}
