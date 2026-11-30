"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import styles from "./TraceBoard.module.css";

const SHAPES = ["round", "square", "diamond"] as const;
type Shape = (typeof SHAPES)[number];
type TraceMark = {
  id: string;
  message: string;
  signature: string | null;
  shape: Shape;
  createdAt: string;
};
type TracePage = { marks: TraceMark[]; nextCursor: string | null };
type TraceQuery = { date?: string; before?: string; trace?: string };
type BoardView = { query: TraceQuery; newer?: BoardView };
type BoardRequest = { view: BoardView; savedMark?: TraceMark };
type BoardResult =
  | { request: BoardRequest; view: BoardView; page: TracePage }
  | { request: BoardRequest; error: string };

const LATEST: BoardView = { query: {} };
const SLOT_COUNT = 12;
const MESSAGE_LIMIT = 180;
const SIGNATURE_LIMIT = 32;
const DATE_FORMAT = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function traceRequest<T>(url: string, options: RequestInit, fallback: string): Promise<T> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url, options);
    body = await response.json();
  } catch {
    throw new Error(fallback);
  }
  if (!response.ok) {
    const error = (body as { error?: unknown } | null)?.error;
    throw new Error(typeof error === "string" ? error : fallback);
  }
  return body as T;
}

function getPage(query: TraceQuery, signal: AbortSignal) {
  const params = new URLSearchParams();
  if (query.date) params.set("date", query.date);
  if (query.before) params.set("before", query.before);
  if (query.trace !== undefined) params.set("trace", query.trace);
  const search = params.toString();
  return traceRequest<TracePage>(
    search ? `/api/traces?${search}` : "/api/traces",
    { signal },
    "Couldn’t load traces. Please try again.",
  );
}

function clearSharedTrace() {
  const url = new URL(window.location.href);
  if (url.searchParams.has("trace")) {
    url.searchParams.delete("trace");
    window.history.replaceState(null, "", url);
  }
}

function ShareTrace({ id }: { id: string }) {
  const linkInput = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [manualLink, setManualLink] = useState("");

  useEffect(() => {
    if (manualLink) linkInput.current?.focus();
  }, [manualLink]);

  async function copyLink() {
    const url = new URL("/", window.location.origin);
    url.searchParams.set("trace", id);
    url.hash = "leave-a-trace";
    try {
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
    } catch {
      setManualLink(url.href);
    }
  }

  return (
    <div className={styles.share}>
      {manualLink ? (
        <input
          ref={linkInput}
          type="url"
          readOnly
          value={manualLink}
          aria-label="Permanent trace link"
          onFocus={(event) => event.currentTarget.select()}
        />
      ) : (
        <button type="button" className={styles.textButton} onClick={copyLink}>
          {copied ? "Link copied" : "Copy trace link"}
        </button>
      )}
      <span className={styles.visuallyHidden} role="status">
        {copied ? "Trace link copied." : manualLink ? "Permanent trace link ready to copy." : ""}
      </span>
    </div>
  );
}

export default function TraceBoard() {
  const panel = useRef<HTMLDivElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const browseButton = useRef<HTMLButtonElement>(null);
  const submission = useRef<{ draft: string; id: string } | null>(null);

  const [request, setRequest] = useState<BoardRequest | null>(null);
  const [result, setResult] = useState<BoardResult | null>(null);
  const [selection, setSelection] = useState<{ request: BoardRequest; id: string } | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [date, setDate] = useState("");
  const [message, setMessage] = useState("");
  const [signature, setSignature] = useState("");
  const [shape, setShape] = useState<Shape>("round");
  const [submitting, setSubmitting] = useState(false);
  const [publishError, setPublishError] = useState("");
  const savedMark = request?.savedMark;

  useEffect(() => {
    if (savedMark) reader.current?.focus();
  }, [savedMark]);

  const engage = useCallback(() => {
    const trace = new URLSearchParams(window.location.search).get("trace");
    setRequest((current) => current ?? { view: trace === null ? LATEST : { query: { trace } } });
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("trace") || !("IntersectionObserver" in window)) {
      const frame = window.requestAnimationFrame(engage);
      return () => window.cancelAnimationFrame(frame);
    }
    const element = panel.current;
    if (!element) return;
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

    async function load(current: BoardRequest) {
      let view = current.view;
      try {
        let page = await getPage(view.query, controller.signal);
        const saved = current.savedMark;
        if (saved && !page.marks.some(({ id }) => id === saved.id)) {
          // A replay or a burst of new traces can put the saved note beyond the latest page.
          view = { query: { trace: saved.id }, newer: LATEST };
          page = await getPage(view.query, controller.signal);
        }
        if (!controller.signal.aborted) setResult({ request: current, view, page });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({ request: current, error: errorMessage(error, "Couldn’t load traces.") });
        }
      }
    }

    void load(request);
    return () => controller.abort();
  }, [request]);

  const currentResult = result?.request === request ? result : null;
  const page = currentResult && "page" in currentResult ? currentResult.page : null;
  const error = currentResult && "error" in currentResult ? currentResult.error : "";
  const view = currentResult && "view" in currentResult ? currentResult.view : request?.view ?? LATEST;
  const loading = request !== null && currentResult === null;
  const previousLatest = result && "page" in result && result.view === LATEST ? result.page.marks : [];
  const marks = page?.marks ?? (savedMark
    ? [savedMark, ...previousLatest.filter(({ id }) => id !== savedMark.id)].slice(0, SLOT_COUNT)
    : []);
  const selectedId = selection && selection.request === request
    ? selection.id
    : savedMark?.id ?? view.query.trace;
  const selected = marks.find(({ id }) => id === selectedId) ?? marks.find(({ id }) => id === savedMark?.id);
  const messageLength = [...message.trim()].length;
  const signatureLength = [...signature.trim()].length;
  const canPublish = messageLength > 0 && messageLength <= MESSAGE_LIMIT && signatureLength <= SIGNATURE_LIMIT;
  const latest = view === LATEST;
  let readerStatus = "Notes from visitors appear here.";
  if (error) readerStatus = error;
  else if (loading) readerStatus = "Loading traces…";
  else if (page?.marks.length) readerStatus = "Select a pad to read its trace.";
  else if (page) readerStatus = view.query.date ? "No traces on or before this date." : "No traces yet. Leave the first one.";

  function show(view: BoardView) {
    setRequest({ view });
  }

  function showLatest() {
    if (latest) return;
    clearSharedTrace();
    setDate("");
    show(LATEST);
    if (!browsing) browseButton.current?.focus({ preventScroll: true });
  }

  function filterByDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (date) show({ query: { date } });
    else showLatest();
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !canPublish) return;

    setSubmitting(true);
    setPublishError("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const content = { message: message.trim(), signature: signature.trim(), shape };
      const draft = JSON.stringify(content);
      if (submission.current?.draft !== draft) {
        submission.current = { draft, id: window.crypto.randomUUID() };
      }
      const { mark } = await traceRequest<{ mark: TraceMark }>("/api/traces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...content, submissionId: submission.current.id }),
        signal: controller.signal,
      }, "Couldn’t publish your trace. Please try again.");

      submission.current = null;
      setMessage("");
      setSignature("");
      setShape("round");
      setDate("");
      clearSharedTrace();
      setRequest({ view: LATEST, savedMark: mark });
      dialog.current?.close();
    } catch (error) {
      setPublishError(errorMessage(error, "Couldn’t publish your trace."));
    } finally {
      window.clearTimeout(timeout);
      setSubmitting(false);
    }
  }

  return (
    <section id="leave-a-trace" className={styles.section} aria-labelledby="trace-title">
      <div ref={panel} className={styles.panel} onFocus={engage}>
        <header className={styles.header}>
          <div>
            <h2 id="trace-title">Leave a Trace<span>.</span></h2>
            <p>A public guestbook for this portfolio.</p>
          </div>
          <button
            type="button"
            className={styles.primary}
            aria-haspopup="dialog"
            onClick={() => {
              engage();
              dialog.current?.showModal();
            }}
          >
            Leave a trace
          </button>
        </header>

        <div className={styles.grid} role="group" aria-label="Trace board" aria-busy={loading}>
          {Array.from({ length: SLOT_COUNT }, (_, index) => {
            const mark = marks[index];
            if (!mark || !request) {
              return (
                <div key={index} className={styles.slot} aria-hidden="true">
                  <span className={styles.pad} data-shape="round" />
                </div>
              );
            }
            return (
              <button
                key={index}
                className={styles.slot}
                type="button"
                aria-label={`Trace ${index + 1} by ${mark.signature || "an anonymous visitor"}`}
                aria-controls="trace-reader"
                aria-pressed={mark.id === selected?.id}
                onClick={() => setSelection({ request, id: mark.id })}
              >
                <span className={styles.pad} data-shape={mark.shape} aria-hidden="true" />
              </button>
            );
          })}
        </div>

        <div
          id="trace-reader"
          ref={reader}
          className={styles.reader}
          role="region"
          aria-label="Trace reader"
          tabIndex={-1}
        >
          <div className={styles.reading} aria-live="polite" aria-atomic="true">
            {selected ? (
              <>
                <p key={selected.id} className={styles.message} tabIndex={0} dir="auto">{selected.message}</p>
                <p className={styles.byline}>
                  <span dir="auto">{selected.signature || "Anonymous"}</span>
                  <time dateTime={selected.createdAt}>{DATE_FORMAT.format(new Date(selected.createdAt))} UTC</time>
                </p>
              </>
            ) : (
              <p className={styles.placeholder}>{readerStatus}</p>
            )}
          </div>
          <div className={styles.readerActions}>
            {selected && <ShareTrace key={selected.id} id={selected.id} />}
            {error && request && (
              <button
                type="button"
                className={styles.textButton}
                onClick={() => {
                  setRequest({ ...request });
                  reader.current?.focus({ preventScroll: true });
                }}
              >
                Retry {selected ? "board refresh" : "loading traces"}
              </button>
            )}
          </div>
        </div>

        <div className={styles.archive}>
          <div className={styles.archiveTop}>
            <button
              ref={browseButton}
              type="button"
              className={styles.textButton}
              aria-controls="trace-archive"
              aria-expanded={browsing}
              onClick={() => {
                engage();
                setBrowsing(!browsing);
              }}
            >
              Browse past traces <span className={styles.chevron} aria-hidden="true" />
            </button>
            {(!latest || browsing) && (
              <button type="button" className={styles.textButton} onClick={showLatest} aria-disabled={latest}>
                Return to latest
              </button>
            )}
          </div>
          <div id="trace-archive" className={styles.archiveControls} hidden={!browsing}>
            <form className={styles.dateFilter} onSubmit={filterByDate}>
              <label htmlFor="trace-date">On or before (UTC)</label>
              <input
                id="trace-date"
                type="date"
                max="9999-12-31"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
              <button type="submit" className={styles.secondary}>Apply</button>
            </form>
            <div className={styles.paging} role="group" aria-label="Trace pages">
              <button
                type="button"
                className={styles.secondary}
                onClick={() => { if (!loading && view.newer) show(view.newer); }}
                aria-disabled={!view.newer || loading}
              >
                Newer
              </button>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => {
                  if (page?.nextCursor) show({
                    query: { date: view.query.date, before: page.nextCursor },
                    newer: view,
                  });
                }}
                aria-disabled={!page?.nextCursor}
              >
                Older
              </button>
            </div>
          </div>
        </div>

        <dialog
          ref={dialog}
          className={styles.dialog}
          aria-labelledby="trace-dialog-title"
          aria-describedby="trace-public"
          onCancel={(event) => { if (submitting) event.preventDefault(); }}
        >
          <h2 id="trace-dialog-title">Leave a trace</h2>
          <p id="trace-public" className={styles.publicNotice}>Your message and signature will be public.</p>
          <form className={styles.composer} onSubmit={publish}>
            <fieldset className={styles.fields} disabled={submitting}>
              <div className={styles.field}>
                <div className={styles.fieldHeader}>
                  <label htmlFor="trace-message">Message</label>
                  <span id="trace-message-limit">{messageLength} / {MESSAGE_LIMIT}</span>
                </div>
                <textarea
                  id="trace-message"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  aria-describedby="trace-message-limit"
                  aria-invalid={messageLength > MESSAGE_LIMIT}
                  rows={3}
                  required
                />
              </div>
              <div className={styles.field}>
                <div className={styles.fieldHeader}>
                  <label htmlFor="trace-signature">Signature (optional)</label>
                  <span id="trace-signature-limit">{signatureLength} / {SIGNATURE_LIMIT}</span>
                </div>
                <input
                  id="trace-signature"
                  type="text"
                  value={signature}
                  onChange={(event) => setSignature(event.target.value)}
                  aria-describedby="trace-signature-limit"
                  aria-invalid={signatureLength > SIGNATURE_LIMIT}
                />
              </div>
              <fieldset className={styles.shapeField}>
                <legend>Pad shape</legend>
                <div className={styles.shapes}>
                  {SHAPES.map((option) => (
                    <label key={option} className={styles.shapeOption}>
                      <input
                        type="radio"
                        name="trace-shape"
                        value={option}
                        checked={shape === option}
                        onChange={() => setShape(option)}
                      />
                      <span className={styles.pad} data-shape={option} aria-hidden="true" />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </fieldset>
            {publishError && <p className={styles.formError} role="alert">{publishError}</p>}
            <span className={styles.visuallyHidden} role="status">{submitting ? "Publishing your trace." : ""}</span>
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => dialog.current?.close()}
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.primary}
                disabled={submitting || !canPublish}
              >
                {submitting ? "Publishing…" : publishError ? "Try again" : "Publish trace"}
              </button>
            </div>
          </form>
        </dialog>
      </div>
    </section>
  );
}
