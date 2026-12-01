"use client";

import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
  type CSSProperties, type FormEvent, type RefObject,
} from "react";
import {
  packGuestbookScene, sceneHorizontalOverhead,
  type GuestbookLayout, type SceneRect,
} from "./guestbookLayout";
import styles from "./Guestbook.module.css";

type Note = { id: string; message: string };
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
const LOAD_ERROR = "Couldn’t load notes. Please try again.";

function isLongNote(message: string) {
  let weight = 0;
  for (const ch of message) {
    weight += ch.charCodeAt(0) > 0x2e7f ? 1.8 : 1;
    if (weight >= COMPACT_LONG_WEIGHT) return true;
  }
  return false;
}

async function getNotes(signal: AbortSignal): Promise<{ marks: Note[] }> {
  const response = await fetch(`/api/traces?limit=${NOTE_LIMIT}`, { signal });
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
  const previousLayout = useRef<GuestbookLayout | undefined>(undefined);
  const liveRead = useRef<AbortController | null>(null);
  const posting = useRef<AbortController | null>(null);
  const submission = useRef<{ id: string; message: string } | null>(null);
  const [marks, setMarks] = useState<Note[]>([]);
  const [liveError, setLiveError] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const refresh = useCallback(async () => {
    if (liveRead.current || posting.current) return;
    const controller = new AbortController();
    liveRead.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), POLL_INTERVAL);
    try {
      const { marks: latest } = await getNotes(controller.signal);
      if (!controller.signal.aborted) {
        setMarks((current) => (
          current.length === latest.length && current.every((note, i) => note.id === latest[i].id)
            ? current : latest
        ));
        setLiveError(false);
      }
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") setLiveError(true);
    } finally {
      window.clearTimeout(timeout);
      if (liveRead.current === controller) liveRead.current = null;
    }
  }, []);

  useEffect(() => {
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
  }, [stageRef, refresh]);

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
      layer.dataset.typing = String(inset > 40 || (focused && window.matchMedia("(pointer: coarse)").matches));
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
  }, [stageRef, marks, characterBounds, notesReady, needsWideNotes]);

  async function postNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (posting.current) return;
    const message = draft.trim();
    if (!message || [...message].length > MAX_MESSAGE_LENGTH) {
      setFeedback({
        kind: "validation",
        text: message ? `Keep your note to ${MAX_MESSAGE_LENGTH} characters.` : "Write a note before posting.",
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
      if (submission.current?.message !== message) submission.current = { id: crypto.randomUUID(), message };
      const response = await fetch("/api/traces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ message, shape: "round", submissionId: submission.current.id }),
      });
      if (response.status === 429) {
        setFeedback({ kind: "error", text: "Too many notes. Try again shortly." });
        return;
      }
      if (!response.ok) throw new Error();
      const { mark }: { mark: Note } = await response.json();
      setMarks((current) => [mark, ...current.filter((note) => note.id !== mark.id)].slice(0, NOTE_LIMIT));
      setSavedId(mark.id);
      setLiveError(false);
      submission.current = null;
      setDraft("");
      setFeedback({ kind: "success", text: "Note posted." });
      onNotePosted?.();
      if (window.matchMedia("(pointer: coarse)").matches || overlay.current?.dataset.typing === "true") {
        input.current?.blur();
      }
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") {
        setFeedback({ kind: "error", text: "Couldn’t post your note. Please try again." });
      }
    } finally {
      window.clearTimeout(timeout);
      posting.current = null;
      setSubmitting(false);
    }
  }

  const hasText = draft.trim().length > 0;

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
          {marks.map((note, index) => (
            <li
              key={note.id}
              className={styles.lane}
              style={{ "--bubble-index": Math.min(index, 8) } as CSSProperties}
              data-own={savedId === note.id}
              data-long-token={/[!-~]{48}/.test(note.message)}
            >
              <p className={styles.bubble}>{note.message}</p>
            </li>
          ))}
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
            placeholder="Leave a note…"
            value={draft}
            readOnly={submitting}
            onChange={(event) => {
              setDraft(event.target.value);
              if (feedback) setFeedback(null);
              onInputTick?.();
            }}
          />
          <button
            className={styles.send}
            type="submit"
            disabled={submitting}
            tabIndex={revealed ? undefined : -1}
            aria-busy={submitting}
            data-ready={hasText && !submitting}
            aria-label={submitting ? "Posting guestbook note" : "Post guestbook note"}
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
    </div>
  );
}
