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
import { usePathname } from "next/navigation";
import CaseStudyCta, { CaseStudyGlyph } from "./CaseStudy";
import DotRail from "./DotRail";
import GalleryStage, { type GalleryStageHandle } from "./GalleryStage";
import {
  TOUCH_SPRING_OMEGA,
  bindGalleryInput,
  clamp,
  criticallyDampedSpring,
  dragProgress,
  resolveTouchRelease,
  timings,
} from "@/lib/gallery";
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

const TOUCH_SLOP_PX = 8;
const TOUCH_VELOCITY_DECAY_MS = 65;
const TOUCH_VELOCITY_WINDOW_MS = 100;
const TOUCH_MAX_SAMPLES = 8;
const TOUCH_IGNORE_SELECTOR =
  'button, a, dialog, input, select, textarea, [contenteditable], [role="slider"], [popover], [data-gallery-ignore]';

function hasOpenOverlay(): boolean {
  try {
    return Boolean(
      document.querySelector(
        'dialog[open], [aria-modal="true"]:not([hidden]), :popover-open',
      ),
    );
  } catch {
    return Boolean(
      document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])'),
    );
  }
}

function getDragSpanPx(): number {
  return clamp(window.innerHeight * 0.52, 220, 460);
}

function inverseRubberBandProgress(
  u: number,
  maxProgress = 0.24,
  c = 0.55,
): number {
  if (u === 0) return 0;
  const clamped = Math.min(Math.abs(u), maxProgress - 0.001);
  return (
    Math.sign(u) * ((maxProgress * clamped) / (c * (maxProgress - clamped)))
  );
}

interface TouchSample {
  y: number;
  t: number;
}

interface ActiveTouchGesture {
  id: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastMoveTime: number;
  baseDy: number;
  dragSpanPx: number;
  axis: "none" | "x" | "y";
  caughtMidSettle: boolean;
  samples: TouchSample[];
}

interface TouchSpringState {
  active: boolean;
  startTime: number;
  x0: number;
  v0: number;
  targetU: number;
  dragSpanPx: number;
  commitIndex: number | null;
  currentU: number;
}

function readFilteredVelocityY(
  gesture: ActiveTouchGesture,
  now: number,
): number {
  const { samples, lastMoveTime } = gesture;
  if (samples.length < 2 || now - lastMoveTime > TOUCH_VELOCITY_DECAY_MS) {
    return 0;
  }
  const latest = samples[samples.length - 1];
  let oldest = samples[samples.length - 2];
  for (let i = samples.length - 2; i >= 0; i -= 1) {
    const candidate = samples[i];
    if (latest.t - candidate.t > TOUCH_VELOCITY_WINDOW_MS) break;
    oldest = candidate;
  }
  const dt = latest.t - oldest.t;
  if (dt < 4) return 0;
  return clamp((latest.y - oldest.y) / dt, -4, 4);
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
  const stageRef = useRef<GalleryStageHandle>(null);
  const previewCopyRef = useRef<HTMLDivElement>(null);
  const previewTagIndexRef = useRef<HTMLSpanElement>(null);
  const previewTagLabelRef = useRef<HTMLSpanElement>(null);
  const previewTitleRef = useRef<HTMLDivElement>(null);
  const previewDescRef = useRef<HTMLParagraphElement>(null);
  const touchGestureRef = useRef<ActiveTouchGesture | null>(null);
  const touchSpringRef = useRef<TouchSpringState>({
    active: false,
    startTime: 0,
    x0: 0,
    v0: 0,
    targetU: 0,
    dragSpanPx: 360,
    commitIndex: null,
    currentU: 0,
  });
  const touchOffsetRef = useRef(0);
  const lastPreviewIndexRef = useRef<number | null>(null);
  const pendingTouchClearRef = useRef(false);
  const dragRafRef = useRef<number | null>(null);
  const springRafRef = useRef<number | null>(null);
  const committedIndexRef = useRef(committedIndex);
  const requestedIndexRef = useRef(requestedIndex);
  const landingVisibleRef = useRef(landingVisible);
  const dialogOpenRef = useRef(dialogOpen);
  const sharedNoteIdRef = useRef(sharedNoteId);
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

  const requestIndex = useCallback((next: number) => {
    const clamped = clamp(next, 0, SHOWCASES.length - 1);
    if (clamped === requestedIndexRef.current) return;
    if (dialogOpenRef.current || landingVisibleRef.current) return;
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
    return bindGalleryInput(root, canNavigate, stepBy, jumpEdge, () => landingVisibleRef.current);
  }, [canNavigate, jumpEdge, stepBy]);

  // Replace the address only after the model commits. A Next navigation here
  // would remount the stage and interrupt the transition. Old hashes still work.
  useEffect(() => {
    if (landingVisible) return;
    const url = new URL(window.location.href);
    // /designs#project redirects to the first exhibit with the fragment intact.
    // Let hydration select that project before removing the legacy fragment.
    const legacyIndex = resolveProjectIndexFromHash(url.hash);
    if (legacyIndex >= 0 && SHOWCASES[legacyIndex].id !== activeSection.id) return;
    const path = `/designs/${activeSection.id}`;
    if (url.pathname !== path || legacyIndex >= 0) {
      url.pathname = path;
      url.searchParams.delete("note");
      if (legacyIndex >= 0) url.hash = "";
      window.history.replaceState(null, "", url);
    }
  }, [activeSection, landingVisible]);

  // Wait for the router to finish the shallow URL update before setting the
  // tab title or hydration of an old /#project link can restore the home title.
  const pathname = usePathname();
  useEffect(() => {
    if (!landingVisible && pathname === `/designs/${activeSection.id}`) {
      document.title = `${activeSection.name} · Hsu Hsin-Wei`;
    }
  }, [activeSection, landingVisible, pathname]);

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
        requestIndex(idx);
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
    (nextIndex: number, dir: -1 | 1, skipCopyAnim = false) => {
      const prevIndex = committedIndexRef.current;
      const nextSection = SHOWCASES[nextIndex];
      if (!nextSection) return;

      const reduced = prefersReducedMotion();
      if (outgoingTimerRef.current !== null) {
        window.clearTimeout(outgoingTimerRef.current);
        outgoingTimerRef.current = null;
      }

      if (!reduced && !skipCopyAnim && prevIndex !== nextIndex) {
        transitionSeqRef.current += 1;
        const nextId = transitionSeqRef.current;
        const prevSection = SHOWCASES[prevIndex];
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
    },
    [],
  );

  const clearTouchVisuals = useCallback(() => {
    const galleryEl = galleryRef.current;
    if (galleryEl) {
      delete galleryEl.dataset.touchActive;
      delete galleryEl.dataset.touchNeighbor;
      galleryEl.style.removeProperty("--touch-u");
      galleryEl.style.removeProperty("--touch-px");
      galleryEl.style.removeProperty("--touch-abs");
      galleryEl.style.removeProperty("--touch-dir");
    }
    lastPreviewIndexRef.current = null;
    pendingTouchClearRef.current = false;
  }, []);

  const applyTouchVisuals = useCallback((u: number, dragSpanPx: number) => {
    const activeIndex = committedIndexRef.current;
    const dir = Math.sign(u);
    const candidateIndex = dir !== 0 ? activeIndex + dir : null;
    const neighborIndex =
      candidateIndex !== null &&
      candidateIndex >= 0 &&
      candidateIndex < SHOWCASES.length
        ? candidateIndex
        : null;

    const galleryEl = galleryRef.current;
    if (galleryEl) {
      galleryEl.dataset.touchActive = "true";
      if (neighborIndex !== null) {
        galleryEl.dataset.touchNeighbor = "true";
      } else {
        delete galleryEl.dataset.touchNeighbor;
      }
      galleryEl.style.setProperty("--touch-u", u.toFixed(4));
      galleryEl.style.setProperty("--touch-px", `${(-u * dragSpanPx).toFixed(2)}px`);
      galleryEl.style.setProperty("--touch-abs", Math.min(1, Math.abs(u)).toFixed(4));
      if (dir !== 0) {
        galleryEl.style.setProperty("--touch-dir", String(dir));
      }
    }

    if (neighborIndex !== lastPreviewIndexRef.current) {
      lastPreviewIndexRef.current = neighborIndex;
      const previewEl = previewCopyRef.current;
      if (neighborIndex !== null && previewEl) {
        const neighbor = SHOWCASES[neighborIndex];
        previewEl.style.setProperty("--preview-accent", neighbor.accent);
        if (previewTagIndexRef.current) {
          previewTagIndexRef.current.textContent = neighbor.index;
        }
        if (previewTagLabelRef.current) {
          previewTagLabelRef.current.textContent = ` · ${neighbor.tag}`;
        }
        if (previewTitleRef.current) {
          previewTitleRef.current.textContent = neighbor.name;
        }
        if (previewDescRef.current) {
          previewDescRef.current.textContent = neighbor.summary;
        }
      }
    }

    stageRef.current?.setTouchDrag(u, neighborIndex, true);
  }, []);

  const cancelTouchRafs = useCallback(() => {
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    if (springRafRef.current !== null) {
      cancelAnimationFrame(springRafRef.current);
      springRafRef.current = null;
    }
  }, []);

  // Clear touch CSS custom properties before paint once React commits the new active section.
  useLayoutEffect(() => {
    if (pendingTouchClearRef.current) {
      clearTouchVisuals();
    }
  }, [clearTouchVisuals, committedIndex]);

  // Cancel any in-flight touch drag/spring if a dialog opens or landing view returns.
  useEffect(() => {
    if (!dialogOpen && !landingVisible) return;
    touchGestureRef.current = null;
    touchSpringRef.current.active = false;
    touchOffsetRef.current = 0;
    cancelTouchRafs();
    stageRef.current?.setTouchDrag(0, null, false);
    clearTouchVisuals();
  }, [cancelTouchRafs, clearTouchVisuals, dialogOpen, landingVisible]);

  // Native vertical touch paging listeners (passive: false so touchmove preventDefault works).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const viewport = window.visualViewport;
    const zoomed = () => (viewport?.scale ?? 1) > 1;
    const syncZoom = () => root.toggleAttribute("data-zoomed", zoomed());

    const launchSpring = (
      fromU: number,
      velocityY_pxPerMs: number,
      dragSpanPx: number,
      targetU: number,
      commitIndex: number | null,
    ) => {
      cancelTouchRafs();
      const x0 = fromU - targetU;
      const v0 = clamp((-velocityY_pxPerMs * 1000) / dragSpanPx, -6, 6);
      const spring = touchSpringRef.current;
      spring.active = true;
      spring.startTime = performance.now();
      spring.x0 = x0;
      spring.v0 = v0;
      spring.targetU = targetU;
      spring.dragSpanPx = dragSpanPx;
      spring.commitIndex = commitIndex;
      spring.currentU = fromU;

      const step = () => {
        if (!touchSpringRef.current.active) {
          springRafRef.current = null;
          return;
        }
        const now = performance.now();
        const tSec = Math.max(0, (now - spring.startTime) / 1000);
        const { x, done } = criticallyDampedSpring(
          spring.x0,
          spring.v0,
          TOUCH_SPRING_OMEGA,
          tSec,
        );
        const u = done ? spring.targetU : spring.targetU + x;
        spring.currentU = u;
        touchOffsetRef.current = u;

        if (done) {
          springRafRef.current = null;
          spring.active = false;
          touchOffsetRef.current = 0;

          if (
            spring.commitIndex !== null &&
            spring.commitIndex !== committedIndexRef.current
          ) {
            const nextIndex = spring.commitIndex;
            const dir: -1 | 1 =
              nextIndex > committedIndexRef.current ? 1 : -1;
            const promoted =
              stageRef.current?.commitTouchIndex(nextIndex) ?? false;
            if (promoted) {
              pendingTouchClearRef.current = true;
              setRequestedIndex(nextIndex);
              handleCommitIndex(nextIndex, dir, true);
            } else {
              clearTouchVisuals();
              requestIndex(nextIndex);
            }
          } else {
            stageRef.current?.setTouchDrag(0, null, false);
            clearTouchVisuals();
          }
          return;
        }

        applyTouchVisuals(u, spring.dragSpanPx);
        springRafRef.current = requestAnimationFrame(step);
      };

      applyTouchVisuals(fromU, dragSpanPx);
      springRafRef.current = requestAnimationFrame(step);
    };

    const computeU = (gesture: ActiveTouchGesture, effectiveDy: number) => {
      const activeIndex = committedIndexRef.current;
      return dragProgress(
        effectiveDy,
        gesture.dragSpanPx,
        activeIndex <= 0,
        activeIndex >= SHOWCASES.length - 1,
      );
    };

    const flushDragFrame = (gesture: ActiveTouchGesture) => {
      const effectiveDy = gesture.baseDy + (gesture.lastY - gesture.startY);
      const u = computeU(gesture, effectiveDy);
      touchOffsetRef.current = u;
      if (!prefersReducedMotion()) {
        applyTouchVisuals(u, gesture.dragSpanPx);
      }
    };

    const settleGesture = (
      gesture: ActiveTouchGesture,
      velocityY_pxPerMs: number,
    ) => {
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
      const effectiveDy = gesture.baseDy + (gesture.lastY - gesture.startY);
      const u = computeU(gesture, effectiveDy);
      touchOffsetRef.current = u;

      const activeIndex = committedIndexRef.current;
      const dir = Math.sign(u);
      const nextIndex = dir !== 0 ? activeIndex + dir : activeIndex;
      const hasNeighbor =
        dir !== 0 && nextIndex >= 0 && nextIndex < SHOWCASES.length;
      const shouldCommit = resolveTouchRelease(
        u,
        velocityY_pxPerMs,
        effectiveDy,
        gesture.dragSpanPx,
        hasNeighbor,
      );

      if (prefersReducedMotion()) {
        touchOffsetRef.current = 0;
        if (shouldCommit && hasNeighbor) {
          stepBy(dir > 0 ? 1 : -1);
        }
        return;
      }

      if (shouldCommit && hasNeighbor) {
        launchSpring(u, velocityY_pxPerMs, gesture.dragSpanPx, dir, nextIndex);
      } else {
        launchSpring(u, velocityY_pxPerMs, gesture.dragSpanPx, 0, null);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (zoomed() || e.touches.length !== 1) {
        finishTouch(e, true);
        return;
      }
      if (!canNavigate() || hasOpenOverlay()) {
        return;
      }
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(TOUCH_IGNORE_SELECTOR)) {
        return;
      }

      // Mid-settle catch: cancel the active touch spring and preserve its continuous offset `u`.
      const caughtMidSettle = touchSpringRef.current.active;
      if (!caughtMidSettle && stageRef.current?.isTransitionActive()) {
        return;
      }

      const touch = e.touches[0];
      const now = performance.now();
      const dragSpanPx = getDragSpanPx();
      let baseDy = 0;

      if (caughtMidSettle) {
        const caughtU = touchSpringRef.current.currentU;
        touchSpringRef.current.active = false;
        cancelTouchRafs();
        const activeIndex = committedIndexRef.current;
        const isOverDrag =
          (activeIndex <= 0 && caughtU < 0) ||
          (activeIndex >= SHOWCASES.length - 1 && caughtU > 0);
        baseDy = isOverDrag
          ? -inverseRubberBandProgress(caughtU) * dragSpanPx
          : -caughtU * dragSpanPx;
        touchOffsetRef.current = caughtU;
      }

      touchGestureRef.current = {
        id: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        lastMoveTime: now,
        baseDy,
        dragSpanPx,
        axis: caughtMidSettle ? "y" : "none",
        caughtMidSettle,
        samples: [{ y: touch.clientY, t: now }],
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const gesture = touchGestureRef.current;
      if (!gesture) return;

      if (zoomed() || e.touches.length !== 1 || !canNavigate() || hasOpenOverlay()) {
        finishTouch(e, true);
        return;
      }

      const touch = e.touches[0];
      if (touch.identifier !== gesture.id) return;

      const now = performance.now();
      gesture.lastX = touch.clientX;
      gesture.lastY = touch.clientY;
      gesture.lastMoveTime = now;
      gesture.samples.push({ y: touch.clientY, t: now });
      if (gesture.samples.length > TOUCH_MAX_SAMPLES) {
        gesture.samples.shift();
      }

      if (gesture.axis === "none") {
        const dx = touch.clientX - gesture.startX;
        const dy = touch.clientY - gesture.startY;
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        if (absDx > absDy * 1.15 && absDx >= TOUCH_SLOP_PX) {
          gesture.axis = "x";
          touchGestureRef.current = null;
          return;
        }
        if (absDy >= TOUCH_SLOP_PX && absDy >= absDx) {
          gesture.axis = "y";
          // Re-anchor slightly past slop only if not catching a live settle to keep initial jump tiny.
          if (!gesture.caughtMidSettle) {
            gesture.startY = touch.clientY - Math.sign(dy) * TOUCH_SLOP_PX;
          }
        } else {
          return;
        }
      }

      if (gesture.axis === "y") {
        if (e.cancelable) e.preventDefault();
        if (!prefersReducedMotion() && dragRafRef.current === null) {
          dragRafRef.current = requestAnimationFrame(() => {
            dragRafRef.current = null;
            const current = touchGestureRef.current;
            if (!current || current.axis !== "y") return;
            flushDragFrame(current);
          });
        }
      }
    };

    const finishTouch = (e: TouchEvent, cancelled: boolean) => {
      const gesture = touchGestureRef.current;
      if (!gesture) return;

      let ended: Touch | undefined;
      for (let i = 0; i < e.changedTouches.length; i += 1) {
        const candidate = e.changedTouches[i];
        if (candidate.identifier === gesture.id) {
          ended = candidate;
          break;
        }
      }
      if (!ended && !cancelled) return;

      touchGestureRef.current = null;
      if (ended) {
        gesture.lastX = ended.clientX;
        gesture.lastY = ended.clientY;
      }

      if (gesture.axis !== "y") return;

      const velocityY = cancelled
        ? 0
        : readFilteredVelocityY(gesture, performance.now());
      if (cancelled) {
        if (prefersReducedMotion()) {
          touchOffsetRef.current = 0;
          return;
        }
        if (dragRafRef.current !== null) {
          cancelAnimationFrame(dragRafRef.current);
          dragRafRef.current = null;
        }
        const effectiveDy = gesture.baseDy + (gesture.lastY - gesture.startY);
        const u = computeU(gesture, effectiveDy);
        launchSpring(u, 0, gesture.dragSpanPx, 0, null);
        return;
      }

      settleGesture(gesture, velocityY);
    };

    const onTouchEnd = (e: TouchEvent) => finishTouch(e, zoomed());
    const onTouchCancel = (e: TouchEvent) => finishTouch(e, true);

    syncZoom();
    viewport?.addEventListener("resize", syncZoom);
    root.addEventListener("touchstart", onTouchStart, { passive: true });
    root.addEventListener("touchmove", onTouchMove, { passive: false });
    root.addEventListener("touchend", onTouchEnd, { passive: true });
    root.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      viewport?.removeEventListener("resize", syncZoom);
      root.removeEventListener("touchstart", onTouchStart);
      root.removeEventListener("touchmove", onTouchMove);
      root.removeEventListener("touchend", onTouchEnd);
      root.removeEventListener("touchcancel", onTouchCancel);
      cancelTouchRafs();
    };
  }, [
    applyTouchVisuals,
    canNavigate,
    cancelTouchRafs,
    clearTouchVisuals,
    handleCommitIndex,
    requestIndex,
    stepBy,
  ]);

  const isTransitioning = transitionMeta.id > 0;

  return (
    <div
      ref={rootRef}
      className={styles.galleryRoot}
      data-design-gallery=""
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
              ref={stageRef}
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

                <div className={styles.copyActive}>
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

                <div
                  ref={previewCopyRef}
                  className={styles.copyTouchPreview}
                  aria-hidden="true"
                >
                  <span className={styles.tag}>
                    <span ref={previewTagIndexRef} className={styles.tagIndex} />
                    <span ref={previewTagLabelRef} />
                  </span>
                  <div className={styles.titleMask}>
                    <div ref={previewTitleRef} className={styles.title} />
                  </div>
                  <p ref={previewDescRef} className={styles.description} />
                </div>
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
