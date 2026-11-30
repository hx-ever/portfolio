"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import styles from "./Guestbook.module.css";
import { bubbleSide, packGuestbook, type GuestbookLayout } from "./guestbookLayout";

type Note = {
  id: string;
  message: string;
  signature: string | null;
  createdAt: string;
};
type NotePage = { marks: Note[]; nextCursor: string | null };
type NoteQuery = { before: string } | { trace: string } | null;
type PageRequest = { query: NoteQuery; saved?: Note };
type PageResult =
  | { request: PageRequest; query: NoteQuery; page: NotePage }
  | { request: PageRequest; error: string };
type Feedback = { kind: "validation" | "error" | "success"; text: string };

const PAGE_SIZE = 3;
const MESSAGE_LIMIT = 180;
const LIVE_REFRESH_INTERVAL = 20_000;
const LOAD_ERROR = "Couldn’t load notes. Please try again.";
const POST_ERROR = "Couldn’t post your note. Please try again.";
const DATE_FORMAT = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

async function getNotes(query: NoteQuery, signal: AbortSignal): Promise<NotePage> {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), ...query });
  const response = await fetch(`/api/traces?${params}`, { signal });
  if (response.status === 404 && query && "trace" in query) {
    throw new Error("This note is unavailable.");
  }
  if (!response.ok) throw new Error(LOAD_ERROR);
  return response.json();
}

function withSavedNote(saved: Note, marks: Note[]) {
  return [saved, ...marks.filter(({ id }) => id !== saved.id)].slice(0, PAGE_SIZE);
}

function samePage(previous: NotePage, next: NotePage) {
  return previous.nextCursor === next.nextCursor && previous.marks.length === next.marks.length &&
    previous.marks.every((note, index) => {
      const nextNote = next.marks[index];
      return note.id === nextNote.id && note.message === nextNote.message &&
        note.signature === nextNote.signature && note.createdAt === nextNote.createdAt;
    });
}

function clearSharedNote() {
  const url = new URL(window.location.href);
  if (url.searchParams.has("trace")) {
    url.searchParams.delete("trace");
    window.history.replaceState(null, "", url);
  }
}

export default function Guestbook() {
  const panel = useRef<HTMLDivElement>(null);
  const notesRegion = useRef<HTMLDivElement>(null);
  const messageField = useRef<HTMLDivElement>(null);
  const formRow = useRef<HTMLDivElement>(null);
  const noteList = useRef<HTMLUListElement>(null);
  const noteLayout = useRef<GuestbookLayout>(null);
  const refreshController = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const submission = useRef<{ message: string; id: string } | null>(null);

  const [request, setRequest] = useState<PageRequest | null>(null);
  const [result, setResult] = useState<PageResult | null>(null);
  const [visibleRequest, setVisibleRequest] = useState<PageRequest | null>(null);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const engage = useCallback(() => {
    const trace = new URLSearchParams(window.location.search).get("trace");
    setRequest((current) => current ?? { query: trace === null ? null : { trace } });
  }, []);

  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    if (new URLSearchParams(window.location.search).has("trace") || !("IntersectionObserver" in window)) {
      const frame = window.requestAnimationFrame(engage);
      return () => window.cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      engage();
    }, { rootMargin: "40px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [engage]);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();

    async function load(current: PageRequest) {
      let { query } = current;
      const { saved } = current;
      try {
        let page = await getNotes(query, controller.signal);
        // An idempotent retry may return a note that has aged out of the latest page.
        if (saved && !page.marks.some(({ id }) => id === saved.id)) {
          query = { trace: saved.id };
          page = await getNotes(query, controller.signal);
        }
        if (saved) page = { ...page, marks: withSavedNote(saved, page.marks) };
        if (!controller.signal.aborted) setResult({ request: current, query, page });
      } catch (error) {
        if (!controller.signal.aborted) {
          const notFound = error instanceof Error && error.message === "This note is unavailable.";
          setResult({ request: current, error: notFound ? error.message : LOAD_ERROR });
        }
      }
    }

    void load(request);
    return () => controller.abort();
  }, [request]);

  const current = result?.request === request ? result : null;
  const currentPage = current && "page" in current ? current : null;
  const previousPage = result && "page" in result ? result : null;
  const query = currentPage ? currentPage.query : request?.query;
  const highlightedId = query && "trace" in query ? query.trace : null;
  const readError = current && "error" in current ? current.error : "";
  const loading = request !== null && current === null;
  const nextCursor = currentPage?.page.nextCursor;
  const saved = request?.saved;
  const marks = useMemo(() => currentPage?.page.marks ?? (saved
    ? withSavedNote(saved, previousPage?.query === null ? previousPage.page.marks : [])
    : previousPage?.page.marks ?? []), [currentPage, previousPage, saved]);
  const latestRequest = currentPage?.query === null ? currentPage.request : null;
  const isLiveVisible = latestRequest !== null && visibleRequest === latestRequest;

  useLayoutEffect(() => {
    const list = noteList.current;
    const row = formRow.current;
    if (!list || !row) {
      noteLayout.current = null;
      return;
    }

    const lanes = Array.from(list.children) as HTMLLIElement[];
    let lastWidth: number | undefined;
    let lastSizes: { width: number; height: number }[] = [];

    const measure = () => {
      // Layout dimensions ignore transforms. Round toward extra clearance on fractional pixels.
      const width = list.clientWidth - 1;
      const sizes = lanes.map((lane, index) => {
        const width = lane.offsetWidth;
        const height = lane.offsetHeight;
        return { id: marks[index].id, width: width ? width + 1 : 0, height: height ? height + 1 : 0 };
      });
      if (width === lastWidth && sizes.every((size, index) => (
        size.width === lastSizes[index].width && size.height === lastSizes[index].height
      ))) return;
      lastWidth = width;
      lastSizes = sizes;

      const layout = packGuestbook(width, sizes, noteLayout.current ?? undefined);
      if (!layout) {
        list.dataset.packed = "false";
        list.style.removeProperty("--scene-height");
        return;
      }

      lanes.forEach((lane, index) => {
        const bubble = layout.bubbles.get(marks[index].id)!;
        lane.style.setProperty("--bubble-x", `${bubble.x}px`);
        lane.style.setProperty("--bubble-y", `${bubble.y}px`);
        lane.style.setProperty("--drift-duration", `${bubble.duration}s`);
        lane.style.setProperty("--drift-delay", `${bubble.delay}s`);
        bubble.waypoints.forEach(({ x, y }, waypoint) => {
          lane.style.setProperty(`--drift-x${waypoint + 1}`, `${x}px`);
          lane.style.setProperty(`--drift-y${waypoint + 1}`, `${y}px`);
        });
      });
      list.style.setProperty("--scene-height", `${layout.height}px`);
      list.dataset.packed = "true";
      noteLayout.current = layout;
    };

    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    // The form row tracks the panel width without observing changes to the scene's own height.
    observer?.observe(row);
    lanes.forEach((lane) => observer?.observe(lane, { box: "border-box" }));
    window.addEventListener("resize", measure);
    if (!observer) document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      if (!observer) document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [marks]);

  useEffect(() => {
    const field = messageField.current;
    const region = notesRegion.current;
    if (!latestRequest || !field || !region || !("IntersectionObserver" in window)) return;

    const activeRequest = latestRequest;
    let intersects = false;
    let interval: number | undefined;
    const isVisible = () => intersects && document.visibilityState === "visible";
    const hasFocus = () => document.activeElement !== region && region.contains(document.activeElement);
    const abortRefresh = () => refreshController.current?.abort();

    async function refresh() {
      if (refreshController.current || !isVisible() || hasFocus()) return;
      const controller = new AbortController();
      refreshController.current = controller;
      const timeout = window.setTimeout(() => controller.abort(), LIVE_REFRESH_INTERVAL);
      try {
        const page = await getNotes(null, controller.signal);
        if (controller.signal.aborted || !isVisible() || hasFocus()) return;
        setResult((previous) => {
          if (previous?.request !== activeRequest || !("page" in previous) || samePage(previous.page, page)) {
            return previous;
          }
          return { ...previous, page };
        });
      } catch {
        // Keep the displayed page when a background read fails.
      } finally {
        window.clearTimeout(timeout);
        if (refreshController.current === controller) refreshController.current = null;
      }
    }

    function syncVisibility() {
      const visible = isVisible();
      setVisibleRequest(visible ? activeRequest : null);
      if (visible && !submitting) {
        interval ??= window.setInterval(() => void refresh(), LIVE_REFRESH_INTERVAL);
      } else {
        window.clearInterval(interval);
        interval = undefined;
        abortRefresh();
      }
    }

    const threshold = 0.01;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      intersects = entry.isIntersecting && entry.intersectionRatio >= threshold;
      syncVisibility();
    }, { threshold });
    observer.observe(field);
    document.addEventListener("visibilitychange", syncVisibility);
    region.addEventListener("focusin", abortRefresh);
    return () => {
      observer.disconnect();
      observer.takeRecords();
      document.removeEventListener("visibilitychange", syncVisibility);
      region.removeEventListener("focusin", abortRefresh);
      window.clearInterval(interval);
      abortRefresh();
    };
  }, [latestRequest, submitting]);

  function navigate(query: NoteQuery) {
    refreshController.current?.abort();
    clearSharedNote();
    notesRegion.current?.focus({ preventScroll: true });
    setRequest({ query });
  }

  async function postNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const message = draft.trim();
    if (!message || [...message].length > MESSAGE_LIMIT) {
      setFeedback({
        kind: "validation",
        text: message ? "Keep your note to 180 characters." : "Write a note before posting.",
      });
      input.current?.focus();
      return;
    }

    refreshController.current?.abort();
    setSubmitting(true);
    setFeedback(null);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      if (submission.current?.message !== message) {
        submission.current = { message, id: window.crypto.randomUUID() };
      }
      const response = await fetch("/api/traces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, shape: "round", submissionId: submission.current.id }),
        signal: controller.signal,
      });
      if (response.status === 429) {
        setFeedback({ kind: "error", text: "Too many notes. Try again shortly." });
        return;
      }
      if (!response.ok) throw new Error(POST_ERROR);
      const { mark }: { mark: Note } = await response.json();
      submission.current = null;
      setSavedNoteId(mark.id);
      setDraft("");
      setFeedback({ kind: "success", text: "Note posted." });
      clearSharedNote();
      setRequest({ query: null, saved: mark });
    } catch {
      setFeedback({ kind: "error", text: POST_ERROR });
    } finally {
      window.clearTimeout(timeout);
      setSubmitting(false);
    }
  }

  return (
    <section id="leave-a-trace" className={styles.section} aria-labelledby="guestbook-title">
      <div ref={panel} className={styles.panel} onFocus={engage}>
        <h2 id="guestbook-title">Guestbook</h2>
        <form onSubmit={postNote}>
          <div ref={formRow} className={styles.formRow}>
            <input
              ref={input}
              className={styles.input}
              type="text"
              aria-label="Guestbook note"
              aria-describedby={feedback?.kind === "validation" ? "guestbook-feedback" : undefined}
              aria-invalid={feedback?.kind === "validation"}
              placeholder="Leave a note…"
              value={draft}
              readOnly={submitting}
              onChange={(event) => {
                setDraft(event.target.value);
                setFeedback(null);
              }}
            />
            <button className={styles.postButton} type="submit" aria-disabled={submitting}>
              {submitting ? "Posting…" : "Post"}
            </button>
          </div>
          <p
            id="guestbook-feedback"
            className={styles.feedback}
            data-error={feedback !== null && feedback.kind !== "success"}
            role="status"
          >
            {submitting ? "Posting your note…" : feedback?.text}
          </p>
        </form>

        <div ref={notesRegion} className={styles.notes} role="region" aria-label="Guestbook notes" tabIndex={-1}>
          <div ref={messageField} className={styles.messageField}>
            {marks.length > 0 && (
              <ul
                ref={noteList}
                className={styles.list}
                role="list"
                aria-busy={loading}
                data-stream={query === null}
                data-live={isLiveVisible}
                data-packed={false}
              >
                {marks.map(({ id, message, signature, createdAt }) => (
                  <li
                    key={id}
                    className={styles.bubbleLane}
                    data-highlighted={id === highlightedId}
                    data-own={id === savedNoteId}
                    data-side={bubbleSide(id)}
                  >
                    <div className={styles.bubbleMotion}>
                      <div className={styles.bubble}>
                        <p className={styles.message}>{message}</p>
                        <div className={styles.byline}>
                          {signature && <span>{signature}</span>}
                          <a
                            href={`/?trace=${encodeURIComponent(id)}#leave-a-trace`}
                            aria-label={`Permalink to note from ${DATE_FORMAT.format(new Date(createdAt))}`}
                            aria-current={id === highlightedId ? "true" : undefined}
                          >
                            <time dateTime={createdAt}>{DATE_FORMAT.format(new Date(createdAt))}</time>
                          </a>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <p className={styles.status} role="status">
              {readError || (loading ? "Loading notes…" : currentPage && marks.length === 0
                ? "Thanks for stopping by. Want to leave a few words?"
                : "")}
            </p>
          </div>

          {(nextCursor || query || readError) && (
            <div className={styles.paging}>
              {readError && request && (
                <button type="button" onClick={() => {
                  notesRegion.current?.focus({ preventScroll: true });
                  setRequest({ ...request });
                }}>
                  Retry loading notes
                </button>
              )}
              {nextCursor && (
                <button type="button" onClick={() => navigate({ before: nextCursor })}>
                  Read older notes
                </button>
              )}
              {query && !loading && (
                <button type="button" onClick={() => navigate(null)}>
                  Back to latest
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
