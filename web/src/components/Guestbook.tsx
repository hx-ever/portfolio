"use client";

import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
  type FormEvent, type ReactNode, type RefObject,
} from "react";
import {
  bubbleSide, packGuestbookScene, sceneDriftLimit, sceneHorizontalOverhead,
  type GuestbookLayout, type SceneRect,
} from "./guestbookLayout";
import styles from "./Guestbook.module.css";

type Note = { id: string; message: string; signature: string | null; createdAt: string };
type NotePage = { marks: Note[]; nextCursor: string | null };
type Query = { before: string } | { trace: string } | null;
type ArchiveView = { note: Note } | { query: Query };
type Feedback = { kind: "validation" | "error" | "success"; text: string };
type GuestbookProps = {
  stageRef: RefObject<HTMLElement | null>;
  characterBounds: SceneRect | null;
  characterSettled: boolean;
  composerCompanion: ReactNode;
};

const LIVE_LIMIT = 3;
const ARCHIVE_LIMIT = 12;
const LIVE_INTERVAL = 20_000;
const LOAD_ERROR = "Couldn’t load notes. Please try again.";
const UNAVAILABLE = "This note is unavailable.";
const DATE_FORMAT = new Intl.DateTimeFormat("en", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

async function getNotes(query: Query, limit: number, signal: AbortSignal): Promise<NotePage> {
  const params = new URLSearchParams({ limit: String(limit), ...query });
  const response = await fetch(`/api/traces?${params}`, { signal });
  if (response.status === 404 && query && "trace" in query) throw new Error(UNAVAILABLE);
  if (!response.ok) throw new Error(LOAD_ERROR);
  return response.json();
}

function setSharedNote(id: string | null) {
  const url = new URL(window.location.href);
  if (id !== null) {
    url.searchParams.set("trace", id);
    url.hash = "leave-a-trace";
  } else {
    url.searchParams.delete("trace");
  }
  window.history.replaceState(window.history.state, "", url);
}

function Archive({ view, navigate, dismiss }: {
  view: ArchiveView;
  navigate: (view: ArchiveView) => void;
  dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ view: ArchiveView; page?: NotePage; error?: string } | null>(null);

  useLayoutEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    heading.current?.focus({ preventScroll: true });
    if (scrollArea.current) scrollArea.current.scrollTop = 0;
  }, [view]);

  useEffect(() => {
    if (!("query" in view)) return;
    const { query } = view;
    const trace = query && "trace" in query ? query.trace : null;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort("timeout"), LIVE_INTERVAL);
    async function read() {
      try {
        const page = await getNotes(query, trace === null ? ARCHIVE_LIMIT : 1, controller.signal);
        if (controller.signal.aborted) return;
        if (trace !== null && page.marks[0]?.id !== trace) throw new Error(UNAVAILABLE);
        setResult({ view, page });
      } catch (error) {
        if (!controller.signal.aborted || controller.signal.reason === "timeout") {
          setResult({ view, error: error instanceof Error && error.message === UNAVAILABLE ? UNAVAILABLE : LOAD_ERROR });
        }
      } finally {
        window.clearTimeout(timeout);
      }
    }
    void read();
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [view]);

  const current = result?.view === view ? result : null;
  const marks = "note" in view ? [view.note] : current?.page?.marks;
  const detail = "note" in view || Boolean(view.query && "trace" in view.query);
  const cursor = detail ? null : current?.page?.nextCursor;
  function close() {
    dialog.current?.close();
    dismiss();
  }
  return (
    <dialog ref={dialog} className={styles.drawer} aria-labelledby="guestbook-archive-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <header className={styles.drawerHeader}>
        <h2 ref={heading} tabIndex={-1} id="guestbook-archive-title">{detail ? "Guestbook note" : "All notes"}</h2>
        <button type="button" onClick={close}>Close</button>
      </header>
      <div ref={scrollArea} className={styles.scrollArea} tabIndex={0} role="region" aria-label="Guestbook entries">
        {marks?.map((note) => (
          <article key={note.id} className={styles.entry}>
            <p>{note.message}</p>
            <div className={styles.byline}>
              {note.signature && <span>{note.signature}</span>}
              <a href={`/?trace=${encodeURIComponent(note.id)}#leave-a-trace`}
                aria-label={`Permalink to note from ${DATE_FORMAT.format(new Date(note.createdAt))}`}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  setSharedNote(note.id);
                  navigate({ note });
                }}>
                <time dateTime={note.createdAt}>{DATE_FORMAT.format(new Date(note.createdAt))}</time>
              </a>
            </div>
          </article>
        ))}
        <p role="status">{current?.error ?? (!marks ? "Loading notes…" : !marks.length ? "No notes yet." : "")}</p>
      </div>
      {(cursor || current?.error || detail || ("query" in view && view.query)) && (
        <footer className={styles.paging}>
          {current?.error && <button type="button" onClick={() => navigate({ ...view })}>Retry</button>}
          {cursor && <button type="button" onClick={() => navigate({ query: { before: cursor } })}>Older notes →</button>}
          {(detail || ("query" in view && view.query)) && (
            <button type="button" onClick={() => { setSharedNote(null); navigate({ query: null }); }}>
              {detail ? "All notes" : "Back to latest"}
            </button>
          )}
        </footer>
      )}
    </dialog>
  );
}

// Keep the resting figure's space clear even when WebGL never supplies bounds.
function fallbackBounds(width: number, height: number, top: number, bottom: number): SceneRect {
  const stacked = width <= 860 || height <= 530;
  const center = width * (stacked ? 0.5 : 0.73);
  const room = Math.max(0, bottom - top);
  const span = Math.min(width * (stacked ? 0.46 : 0.41), room * 0.55);
  return { x: center - span / 2, y: top, width: span, height: room };
}

export default function Guestbook({ stageRef, characterBounds, characterSettled, composerCompanion }: GuestbookProps) {
  const overlay = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const allNotes = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const previousLayout = useRef<GuestbookLayout | undefined>(undefined);
  const liveRead = useRef<AbortController | null>(null);
  const posting = useRef<AbortController | null>(null);
  const submission = useRef<{ id: string; message: string } | null>(null);
  const [marks, setMarks] = useState<Note[]>([]);
  const [archive, setArchive] = useState<ArchiveView | null>(null);
  const [introTimeout, setIntroTimeout] = useState(false);
  const [liveError, setLiveError] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const refresh = useCallback(async () => {
    if (liveRead.current || posting.current || list.current?.contains(document.activeElement)) return;
    const controller = new AbortController();
    liveRead.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), LIVE_INTERVAL);
    try {
      const { marks: latest } = await getNotes(null, LIVE_LIMIT, controller.signal);
      if (!controller.signal.aborted && !list.current?.contains(document.activeElement)) {
        setMarks((current) => current.length === latest.length && current.every((note, i) => note.id === latest[i].id)
          ? current : latest);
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
      if (overlay.current) overlay.current.dataset.active = String(active);
      if (active && interval === undefined) {
        void refresh();
        interval = window.setInterval(refresh, LIVE_INTERVAL);
      } else if (!active) {
        window.clearInterval(interval);
        interval = undefined;
        liveRead.current?.abort();
        liveRead.current = null;
      }
    }
    function openShared() {
      const trace = new URLSearchParams(window.location.search).get("trace");
      if (trace !== null) {
        opener.current = allNotes.current;
        setArchive({ query: { trace } });
      }
    }
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        painted = true;
        openShared();
        sync();
      });
    });
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      intersects = entry.isIntersecting;
      sync();
    });
    observer?.observe(stage);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("popstate", openShared);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("popstate", openShared);
      window.clearInterval(interval);
      liveRead.current?.abort();
      liveRead.current = null;
      posting.current?.abort();
    };
  }, [stageRef, refresh]);

  const hasPlacement = characterBounds !== null;
  const previewsReady = hasPlacement ? characterSettled : introTimeout;
  useEffect(() => {
    if (characterSettled && hasPlacement) return;
    const timer = window.setTimeout(() => setIntroTimeout(true), 8000);
    return () => window.clearTimeout(timer);
  }, [characterSettled, hasPlacement]);

  useEffect(() => {
    const stage = stageRef.current;
    const layer = overlay.current;
    const field = input.current;
    if (!stage || !layer || !field) return;
    const viewport = window.visualViewport;
    function sync() {
      if (!stage || !layer) return;
      const focused = document.activeElement === field;
      // Keep the dock under a tapping finger while focus moves to Post and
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
    const stage = stageRef.current;
    const field = list.current;
    if (!stage || !field || !marks.length || !previewsReady) return;
    const lanes = Array.from(field.children) as HTMLLIElement[];
    const elements = Array.from(stage.querySelectorAll<HTMLElement>("[data-guestbook-obstacle]"));
    const nav = document.querySelector<HTMLElement>('nav[aria-label="Primary"]');
    const copy = stage.querySelector<HTMLElement>("[data-hero-copy]");
    const dock = stage.querySelector<HTMLElement>("[data-hero-dock]");
    if (nav) elements.push(nav);
    const status = overlay.current?.querySelector<HTMLElement>('[role="status"]');
    if (status) elements.push(status);
    function measure() {
      if (!stage || !field) return;
      const { width, height, left, top } = stage.getBoundingClientRect();
      const stacked = width <= 860 || height <= 530;
      const ceiling = (stacked ? copy : nav)?.getBoundingClientRect().bottom ?? top;
      const floor = dock?.getBoundingClientRect().top ?? top + height;
      const anchor = characterBounds ?? fallbackBounds(width, height, ceiling - top, floor - top);
      const drift = sceneDriftLimit(width);
      field.style.setProperty("--drift-limit-x", `${drift.x}px`);
      field.style.setProperty("--drift-limit-y", `${drift.y}px`);
      // A narrow phone can still fit a two-line preview beside the resting
      // figure. Leave horizontal room for its tail, drift, focus ring and gap.
      const sideRoom = Math.max(anchor.x, width - anchor.x - anchor.width);
      const previewRoom = Math.max(44, Math.floor(sideRoom - sceneHorizontalOverhead(width) - 1));
      field.style.setProperty("--preview-room", `${previewRoom}px`);
      const obstacles = elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.left - left, y: rect.top - top, width: rect.width, height: rect.height };
      }).filter((rect) => rect.width > 0 && rect.height > 0);
      const notes = lanes.map((lane, index) => {
        const rect = lane.getBoundingClientRect();
        return { id: marks[index].id, width: Math.ceil(rect.width), height: Math.ceil(rect.height) };
      });
      const maxNotes = width > 860 && height > 500 ? 3 : height < 680 ? 1 : 2;
      const layout = packGuestbookScene({
        width, height, notes, obstacles: [...obstacles, anchor], anchor, maxNotes, previous: previousLayout.current,
      });
      lanes.forEach((lane, index) => {
        const bubble = layout.bubbles.get(notes[index].id);
        lane.dataset.placed = String(Boolean(bubble));
        if (!bubble) return;
        lane.style.setProperty("--bubble-x", `${bubble.x}px`);
        lane.style.setProperty("--bubble-y", `${bubble.y}px`);
        lane.style.setProperty("--drift-duration", `${bubble.duration}s`);
        lane.style.setProperty("--drift-delay", `${bubble.delay}s`);
        bubble.waypoints.forEach(({ x, y }, i) => {
          lane.style.setProperty(`--drift-x${i + 1}`, `${x}px`);
          lane.style.setProperty(`--drift-y${i + 1}`, `${y}px`);
        });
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
  }, [stageRef, marks, characterBounds, previewsReady]);

  async function postNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (posting.current) return;
    const message = draft.trim();
    if (!message || [...message].length > 180) {
      setFeedback({ kind: "validation", text: message ? "Keep your note to 180 characters." : "Write a note before posting." });
      input.current?.focus();
      return;
    }
    liveRead.current?.abort();
    const controller = new AbortController();
    posting.current = controller;
    const timeout = window.setTimeout(() => controller.abort("timeout"), LIVE_INTERVAL);
    setSubmitting(true);
    setFeedback(null);
    try {
      if (submission.current?.message !== message) submission.current = { id: crypto.randomUUID(), message };
      const response = await fetch("/api/traces", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ message, shape: "round", submissionId: submission.current.id }),
      });
      if (response.status === 429) {
        setFeedback({ kind: "error", text: "Too many notes. Try again shortly." });
        return;
      }
      if (!response.ok) throw new Error();
      const { mark }: { mark: Note } = await response.json();
      setMarks((current) => [mark, ...current.filter((note) => note.id !== mark.id)].slice(0, LIVE_LIMIT));
      setSavedId(mark.id);
      setLiveError(false);
      submission.current = null;
      setDraft("");
      setFeedback({ kind: "success", text: "Note posted." });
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

  function openArchive(view: ArchiveView, trigger: HTMLElement) {
    opener.current = trigger;
    setArchive(view);
  }

  return (
    <div ref={overlay} className={styles.overlay} role="region" aria-label="Guestbook"
      data-ready={previewsReady} data-reading={archive !== null}>
      <ul ref={list} className={styles.list} aria-label="Recent notes">
        {marks.map((note) => (
          <li key={note.id} className={styles.lane} data-side={bubbleSide(note.id)} data-own={savedId === note.id}>
            <div className={styles.bubbleMotion}>
              <button type="button" className={styles.bubble} aria-haspopup="dialog"
                onClick={(event) => openArchive({ note }, event.currentTarget)}>
                <span className={styles.preview}>{note.message}</span>
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div id="leave-a-trace" className={styles.dock} data-guestbook-obstacle data-hero-dock>
        <form className={styles.form} onSubmit={postNote}>
          <input ref={input} className={styles.input} aria-label="Guestbook note" type="text" enterKeyHint="send"
            aria-describedby={feedback ? "guestbook-feedback" : undefined} aria-invalid={feedback?.kind === "validation"}
            placeholder="Leave a note…" value={draft} readOnly={submitting}
            onChange={(event) => { setDraft(event.target.value); setFeedback(null); }} />
          <button className={styles.post} type="submit" aria-disabled={submitting}>{submitting ? "Posting…" : "Post"}</button>
        </form>
        <div className={styles.actions}>
          <button ref={allNotes} className={styles.allNotes} type="button" aria-haspopup="dialog"
            onClick={(event) => openArchive({ query: null }, event.currentTarget)}>All notes</button>
          {composerCompanion}
        </div>
        <div className={styles.feedback} id="guestbook-feedback" role="status" data-error={feedback?.kind === "error" || feedback?.kind === "validation"}>
          {feedback?.text ?? (liveError ? <button type="button" onClick={refresh}>Couldn’t load notes. Retry</button> : null)}
        </div>
      </div>
      {archive && <Archive view={archive} navigate={setArchive} dismiss={() => {
        setArchive(null);
        setSharedNote(null);
        const trigger = opener.current;
        (trigger?.isConnected && trigger.getClientRects().length && getComputedStyle(trigger).visibility === "visible"
          ? trigger : allNotes.current)?.focus({ preventScroll: true });
      }} />}
    </div>
  );
}
