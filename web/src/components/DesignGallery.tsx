"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import Image from "next/image";
import CaseStudyCta, { CaseStudyGlyph } from "./CaseStudy";
import DotRail from "./DotRail";
import GalleryStage from "./GalleryStage";
import { bindGalleryInput, clamp, swipe, timings } from "@/lib/gallery";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import { SHOWCASES, type ShowcaseSection } from "@/lib/sections";
import { useSectionPointer } from "@/lib/useSectionPointer";
import ctaStyles from "./Showcase.module.css";
import styles from "./DesignGallery.module.css";

export function resolveProjectIndexFromHash(hash: string): number {
  if (!hash || hash === "#") return -1;
  let id: string;
  try {
    id = decodeURIComponent(hash.startsWith("#") ? hash.slice(1) : hash);
  } catch {
    return -1;
  }
  return SHOWCASES.findIndex((section) => section.id === id);
}

function CtaLink({ section }: { section: ShowcaseSection }) {
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: false });

  const anchorProps = {
    href: section.href ?? (section.id === "arx" ? "/contact" : "#"),
    className: ctaStyles.cta,
    "aria-label": `View case study for ${section.name}`,
    ...(section.href?.startsWith("http")
      ? { target: "_blank", rel: "noopener noreferrer" }
      : {}),
  };
  const preview = section.preview;
  if (!preview) {
    return (
      <a {...anchorProps}>
        <CaseStudyGlyph />
        Case study
      </a>
    );
  }

  const show = () => {
    const wrap = wrapRef.current;
    const panel = panelRef.current;
    if (wrap && panel) {
      const link = wrap.getBoundingClientRect();
      const GAP = 12;
      const MARGIN = 16;
      const NAV_CLEAR = 96;
      const fitsAbove = link.top - GAP - panel.offsetHeight >= NAV_CLEAR;
      const top = Math.min(
        fitsAbove ? link.top - GAP - panel.offsetHeight : link.bottom + GAP,
        window.innerHeight - panel.offsetHeight - MARGIN,
      );
      const left = Math.max(
        MARGIN,
        Math.min(link.left, window.innerWidth - panel.offsetWidth - MARGIN),
      );
      setPos({ top, left, below: !fitsAbove });
    }
    setVisible(true);
  };
  const hide = () => setVisible(false);

  return (
    <span
      ref={wrapRef}
      className={ctaStyles.previewWrap}
      onMouseEnter={show}
      onMouseLeave={hide}
    >
      <a {...anchorProps} onFocus={show} onBlur={hide}>
        <CaseStudyGlyph />
        Case study
      </a>
      <div
        ref={panelRef}
        className={ctaStyles.previewPanel}
        data-visible={visible}
        data-placement={pos.below ? "below" : "above"}
        style={{ top: pos.top, left: pos.left }}
      >
        <Image
          src={preview.src}
          alt={preview.alt}
          width={preview.width}
          height={preview.height}
          className={ctaStyles.previewImage}
        />
        <span className={ctaStyles.previewCaption}>{preview.caption}</span>
      </div>
    </span>
  );
}

interface OutgoingCopy {
  section: ShowcaseSection;
  dir: -1 | 1;
  key: number;
}

export interface DesignGalleryProps {
  initialIndex?: number;
  landingVisible: boolean;
  canLoadDesigns: boolean;
  sharedNoteId: string | null;
  mainRef: RefObject<HTMLElement | null>;
  onDismissLandingForHash: () => void;
}

export default function DesignGallery({
  initialIndex = 0,
  landingVisible,
  canLoadDesigns,
  sharedNoteId,
  mainRef,
  onDismissLandingForHash,
}: DesignGalleryProps) {
  const [requestedIndex, setRequestedIndex] = useState(initialIndex);
  const [committedIndex, setCommittedIndex] = useState(initialIndex);
  const [prevInitialIndex, setPrevInitialIndex] = useState(initialIndex);
  const [transitionMeta, setTransitionMeta] = useState<{
    id: number;
    dir: -1 | 1;
  }>({ id: 0, dir: 1 });
  const [outgoingCopy, setOutgoingCopy] = useState<OutgoingCopy | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const galleryRef = useRef<HTMLElement>(null);
  const touchStartRef = useRef<{ id: number; x: number; y: number } | null>(
    null,
  );
  const committedIndexRef = useRef(committedIndex);
  const requestedIndexRef = useRef(requestedIndex);
  const landingVisibleRef = useRef(landingVisible);
  const dialogOpenRef = useRef(dialogOpen);
  const sharedNoteIdRef = useRef(sharedNoteId);
  const skipUrlSyncRef = useRef(false);
  const outgoingTimerRef = useRef<number | null>(null);
  const transitionSeqRef = useRef(0);

  const activeSection = SHOWCASES[committedIndex] ?? SHOWCASES[0];
  const pointer = useSectionPointer(
    galleryRef,
    activeSection.id === "auraeyez" && !landingVisible && !dialogOpen,
  );

  useLayoutEffect(() => {
    committedIndexRef.current = committedIndex;
    requestedIndexRef.current = requestedIndex;
    landingVisibleRef.current = landingVisible;
    dialogOpenRef.current = dialogOpen;
    sharedNoteIdRef.current = sharedNoteId;
  });

  // Sync initialIndex updates if resolved on client hydration from URL hash.
  if (initialIndex !== prevInitialIndex) {
    setPrevInitialIndex(initialIndex);
    setRequestedIndex(initialIndex);
    setCommittedIndex(initialIndex);
  }

  // Observe open <dialog> modals in document.body to suspend gallery input & pause WebGL.
  useEffect(() => {
    const syncDialogState = () => {
      setDialogOpen(Boolean(document.querySelector("dialog[open]")));
    };
    syncDialogState();
    const observer = new MutationObserver(syncDialogState);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, []);

  const canNavigate = useCallback(() => {
    if (landingVisibleRef.current || dialogOpenRef.current) return false;
    if (document.documentElement.scrollHeight > window.innerHeight + 4) {
      return false;
    }
    return true;
  }, []);

  const requestIndex = useCallback((next: number, fromHistory = false) => {
    const clamped = clamp(next, 0, SHOWCASES.length - 1);
    if (clamped === requestedIndexRef.current) return;
    if (dialogOpenRef.current || landingVisibleRef.current) return;
    skipUrlSyncRef.current = fromHistory;
    setRequestedIndex(clamped);
  }, []);

  const stepBy = useCallback(
    (delta: -1 | 1) => {
      if (!canNavigate()) return;
      const next = requestedIndexRef.current + delta;
      if (next < 0 || next >= SHOWCASES.length) return;
      requestIndex(next);
    },
    [canNavigate, requestIndex],
  );

  const selectIndex = useCallback(
    (index: number) => {
      if (landingVisibleRef.current || dialogOpenRef.current) return;
      if (index < 0 || index >= SHOWCASES.length) return;
      requestIndex(index);
    },
    [requestIndex],
  );

  const jumpEdge = useCallback(
    (edge: "first" | "last") => {
      if (!canNavigate()) return;
      requestIndex(edge === "first" ? 0 : SHOWCASES.length - 1);
    },
    [canNavigate, requestIndex],
  );

  // Bind wheel + keyboard input once on the mounted gallery root.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return bindGalleryInput(root, canNavigate, stepBy, jumpEdge);
  }, [canNavigate, jumpEdge, stepBy]);

  // Handle browser Back/Forward (popstate) and direct hash changes (hashchange).
  useEffect(() => {
    const onLocationChange = () => {
      if (document.querySelector("dialog[open]")) return;
      const idx = resolveProjectIndexFromHash(window.location.hash);
      if (idx < 0) return;

      if (landingVisibleRef.current) {
        if (sharedNoteIdRef.current) return;
        setRequestedIndex(idx);
        setCommittedIndex(idx);
        onDismissLandingForHash();
        return;
      }

      if (idx !== requestedIndexRef.current) {
        requestIndex(idx, true);
      }
    };

    window.addEventListener("hashchange", onLocationChange);
    window.addEventListener("popstate", onLocationChange);
    return () => {
      window.removeEventListener("hashchange", onLocationChange);
      window.removeEventListener("popstate", onLocationChange);
    };
  }, [onDismissLandingForHash, requestIndex]);

  useEffect(() => {
    return () => {
      if (outgoingTimerRef.current !== null) {
        window.clearTimeout(outgoingTimerRef.current);
      }
    };
  }, []);

  const handleCommitIndex = useCallback(
    (nextIndex: number, dir: -1 | 1) => {
      const prevIndex = committedIndexRef.current;
      const nextSection = SHOWCASES[nextIndex];
      if (!nextSection) return;

      const reduced = prefersReducedMotion();
      if (!reduced && prevIndex !== nextIndex) {
        transitionSeqRef.current += 1;
        const nextId = transitionSeqRef.current;
        const prevSection = SHOWCASES[prevIndex];
        if (outgoingTimerRef.current !== null) {
          window.clearTimeout(outgoingTimerRef.current);
        }
        setOutgoingCopy({
          section: prevSection,
          dir,
          key: nextId,
        });
        setTransitionMeta({ id: nextId, dir });
        outgoingTimerRef.current = window.setTimeout(() => {
          outgoingTimerRef.current = null;
          setOutgoingCopy(null);
        }, timings.titleOut);
      } else {
        setOutgoingCopy(null);
        setTransitionMeta({ id: 0, dir });
      }

      setCommittedIndex(nextIndex);
      setAnnouncement(
        `${nextSection.index} of ${SHOWCASES.length}: ${nextSection.name} — ${nextSection.tag}`,
      );

      if (!landingVisibleRef.current) {
        if (skipUrlSyncRef.current) {
          skipUrlSyncRef.current = false;
        } else if (window.location.hash !== `#${nextSection.id}`) {
          window.history.replaceState(null, "", `#${nextSection.id}`);
        }
      }
    },
    [],
  );

  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!canNavigate() || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target instanceof Element ? e.target : null;
    if (
      target?.closest(
        'dialog, input, select, textarea, [contenteditable], [role="slider"], [data-gallery-ignore]',
      )
    ) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    touchStartRef.current = {
      id: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
    };
  };

  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length > 1) {
      touchStartRef.current = null;
    }
  };

  const onTouchCancel = () => {
    touchStartRef.current = null;
  };

  const onTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || !canNavigate() || e.touches.length > 0) return;

    let ended: React.Touch | undefined;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const candidate = e.changedTouches[i];
      if (candidate.identifier === start.id) {
        ended = candidate;
        break;
      }
    }
    if (!ended) return;

    const dir = swipe(ended.clientX - start.x, ended.clientY - start.y);
    if (dir !== 0) {
      stepBy(dir);
    }
  };

  const isTransitioning = transitionMeta.id > 0;

  return (
    <div
      ref={rootRef}
      className={styles.galleryRoot}
      data-design-gallery=""
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchCancel={onTouchCancel}
      onTouchEnd={onTouchEnd}
    >
      <DotRail
        activeIndex={committedIndex}
        onSelect={selectIndex}
        onStep={stepBy}
        visible={!landingVisible}
      />

      <main ref={mainRef} id="main-content" tabIndex={-1}>
        <h1 className="sr-only">Selected designs by Hsu Hsin-Wei</h1>
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </p>

        <section
          ref={galleryRef}
          id={activeSection.id}
          aria-label={`${activeSection.name} exhibit`}
          className={styles.gallery}
          style={
            {
              "--accent": activeSection.accent,
              "--project-accent": activeSection.accent,
              "--travel-dir": transitionMeta.dir,
            } as React.CSSProperties
          }
        >
          <div className={styles.layout}>
            <GalleryStage
              requestedIndex={requestedIndex}
              committedIndex={committedIndex}
              enabled={canLoadDesigns}
              paused={landingVisible || dialogOpen}
              pointer={pointer}
              onCommitIndex={handleCommitIndex}
            />

            <div className={styles.copy}>
              <div className={styles.copyText}>
                {outgoingCopy && (
                  <div
                    key={`out-${outgoingCopy.key}`}
                    className={styles.copyOutgoing}
                    aria-hidden="true"
                    inert
                    style={
                      {
                        "--travel-dir": outgoingCopy.dir,
                      } as React.CSSProperties
                    }
                  >
                    <span className={`${styles.tag} ${styles.detailOut}`}>
                      <span className={styles.tagIndex}>
                        {outgoingCopy.section.index}
                      </span>{" "}
                      · {outgoingCopy.section.tag}
                    </span>
                    <div className={styles.titleMask}>
                      <div className={`${styles.title} ${styles.titleOut}`}>
                        {outgoingCopy.section.name}
                      </div>
                    </div>
                    <p className={`${styles.description} ${styles.detailOut}`}>
                      {outgoingCopy.section.summary}
                    </p>
                  </div>
                )}

                <span
                  key={
                    isTransitioning
                      ? `tag-${activeSection.id}-${transitionMeta.id}`
                      : "tag-initial"
                  }
                  className={`${styles.tag} ${isTransitioning ? styles.detailIn : ""}`}
                >
                  <span className={styles.tagIndex}>{activeSection.index}</span>{" "}
                  · {activeSection.tag}
                </span>

                <div className={styles.titleMask}>
                  <h2
                    key={
                      isTransitioning
                        ? `title-${activeSection.id}-${transitionMeta.id}`
                        : "title-initial"
                    }
                    className={`${styles.title} ${isTransitioning ? styles.titleIn : ""}`}
                  >
                    {activeSection.name}
                  </h2>
                </div>

                <p
                  key={
                    isTransitioning
                      ? `desc-${activeSection.id}-${transitionMeta.id}`
                      : "desc-initial"
                  }
                  className={`${styles.description} ${isTransitioning ? styles.detailIn : ""}`}
                >
                  {activeSection.summary}
                </p>
              </div>

              <div className={styles.ctaRow}>
                {activeSection.caseStudy ? (
                  <CaseStudyCta section={activeSection} />
                ) : (
                  <CtaLink section={activeSection} />
                )}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
