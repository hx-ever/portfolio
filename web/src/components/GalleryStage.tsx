"use client";

import {
  Component,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from "react";
import Image from "next/image";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import {
  clamp,
  galleryPose,
  transition,
  type TransitionSample,
} from "@/lib/gallery";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import { SHOWCASES, type ShowcaseSection } from "@/lib/sections";
import type { SectionPointer } from "@/lib/useSectionPointer";
import type ModelCanvasRendererType from "./three/ModelCanvasRenderer";
import { supportsWebGL, type ModelLoader } from "./three/ModelCanvas";
import styles from "./DesignGallery.module.css";

type ModelProps = { progress: number; pointer?: RefObject<SectionPointer> };

const MODELS: Record<string, ModelLoader<ModelProps>> = {
  auraeyez: () => import("./three/AuraEyezModel"),
  landrover: () => import("./three/BuggyModel"),
  hxkeysair: () => import("./three/KeycapModel"),
  corelink: () => import("./three/PulseModel"),
  arx: () => import("./three/EchoModel"),
  smarttag: () => import("./three/SmartTagModel"),
  "dragon-claw": () => import("./three/DragonClawModel"),
};

const GLB_PATHS: Record<string, readonly string[]> = {
  auraeyez: ["/auraeyez.glb"],
  landrover: ["/buggy.glb"],
  hxkeysair: ["/hxkeysair.glb"],
  corelink: ["/corelink.glb", "/airmodule.glb", "/lightmodule.glb"],
  arx: ["/arx.glb"],
  smarttag: ["/smarttag-strap.glb"],
};

const ENTRANCE_TRIGGER_MS = 180;

type SlotRole = "active" | "outgoing" | "pending" | "touch";

interface StageSlotState {
  section: ShowcaseSection;
  index: number;
  role: SlotRole;
  progress: number;
  failed: boolean;
  Renderer?: typeof ModelCanvasRendererType;
  Model?: ComponentType<ModelProps>;
}

interface TouchPoseState {
  active: boolean;
  u: number;
  activeId: string | null;
  neighborId: string | null;
  neighborIndex: number | null;
}

export interface GalleryStageHandle {
  /**
   * Update continuous 1:1 touch drag/settle state without React re-renders per frame.
   * Passing `active = false` clears touch poses and unmounts any touch-staged neighbor.
   */
  setTouchDrag: (
    u: number,
    neighborIndex: number | null,
    active: boolean,
  ) => void;
  /**
   * Promote an already-mounted touch neighbor slot to `active` with zero pose jump.
   * Returns `false` if the destination slot is not yet mounted (caller falls back to normal request).
   */
  commitTouchIndex: (nextIndex: number) => boolean;
  /**
   * True when a desktop wheel/dot/chevron/keyboard transition is animating.
   */
  isTransitionActive: () => boolean;
}

interface PoseAnimState {
  active: boolean;
  fromIndex: number;
  toIndex: number;
  outgoingId: string | null;
  incomingId: string | null;
  startTime: number;
  fromOut: number;
  fromIn: number;
  reduced: boolean;
  holdIncomingPoseId: string | null;
  poses: Record<string, number>;
}

function isUnplayedSpatialEntrance(id: string): boolean {
  if (prefersReducedMotion()) return false;
  try {
    if (id === "landrover") return sessionStorage.getItem("hx_buggy_vroom") !== "1";
    if (id === "arx") return sessionStorage.getItem("hx_echo_flight") !== "1";
  } catch {
    return false;
  }
  return false;
}

function warmNeighbor(index: number, webglReady: boolean | null) {
  if (index < 0 || index >= SHOWCASES.length) return;
  const id = SHOWCASES[index].id;
  if (webglReady === false) {
    if (typeof window !== "undefined") {
      const img = new window.Image();
      img.src = `/showcase-stills/${id}.webp`;
    }
    return;
  }
  void MODELS[id]?.().catch(() => {});
  const paths = GLB_PATHS[id];
  if (paths) {
    for (const path of paths) {
      useGLTF.preload(path, false, false);
    }
  }
}

function sampleAnim(anim: PoseAnimState, now: number): TransitionSample {
  if (!anim.active || !anim.outgoingId || !anim.incomingId) {
    return { out: 0, incoming: 0, done: true };
  }
  const elapsed = Math.max(0, now - anim.startTime);
  const res = transition(
    anim.fromIndex,
    anim.toIndex,
    elapsed,
    anim.reduced,
    anim.fromOut,
    anim.fromIn,
  );
  anim.poses[anim.outgoingId] = res.out;
  anim.poses[anim.incomingId] =
    anim.holdIncomingPoseId === anim.incomingId ? 0 : res.incoming;
  return res;
}

class SlotErrorBoundary extends Component<
  { onFailure: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFailure();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function ReadyNotifier({
  id,
  onReady,
}: {
  id: string;
  onReady: (id: string) => void;
}) {
  useEffect(() => {
    onReady(id);
  }, [id, onReady]);
  return null;
}

// Suspense resolves before Three has painted the canvas. Keep the studio
// poster through the first actual draw, even on a slow shader compilation.
function FirstFrame({ onPaint }: { onPaint: () => void }) {
  const frame = useRef<number | null>(null);
  useFrame(() => {
    if (frame.current === null) frame.current = requestAnimationFrame(onPaint);
  });
  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);
  return null;
}

function PoseGroup({
  id,
  animRef,
  children,
}: {
  id: string;
  animRef: RefObject<PoseAnimState>;
  children: ReactNode;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    const group = groupRef.current;
    if (!group) return;
    const anim = animRef.current;
    if (anim.active) {
      sampleAnim(anim, performance.now());
    }
    const p = anim.poses[id] ?? 0;
    if (p === 0) {
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
      group.scale.setScalar(1);
    } else {
      const aspect =
        state.size.height > 0 ? state.size.width / state.size.height : 1;
      const pose = galleryPose(p, id, aspect);
      group.position.set(pose.x, pose.y, pose.z);
      group.rotation.set(pose.rx, pose.ry, pose.rz);
      group.scale.setScalar(pose.scale);
    }
  });

  return <group ref={groupRef}>{children}</group>;
}

interface StageSlotProps {
  slot: StageSlotState;
  webgl: boolean | null;
  paused: boolean;
  pointer: RefObject<SectionPointer>;
  animRef: RefObject<PoseAnimState>;
  onStillRef: (id: string, el: HTMLDivElement | null) => void;
  onReady: (id: string) => void;
  onFailure: (id: string) => void;
}

function StageSlot({
  slot,
  webgl,
  paused,
  pointer,
  animRef,
  onStillRef,
  onReady,
  onFailure,
}: StageSlotProps) {
  const { section, role, progress, failed, Renderer, Model } = slot;
  const isPending = role === "pending";
  const isOutgoing = role === "outgoing";
  const isTouch = role === "touch";
  const isArx = section.id === "arx";
  const slotRef = useRef<HTMLDivElement>(null);
  const [painted, setPainted] = useState(false);
  const markPainted = useCallback(() => setPainted(true), []);
  // A pending model has its own entrance and waits behind the active model.
  const [needsPoster] = useState(!isPending);
  const showStill = webgl === false || failed;

  // Let the requested project render before downloading up to two other
  // multi-megabyte models. A deliberate navigation still loads immediately.
  useEffect(() => {
    if (paused || role !== "active" || !(painted || showStill)) return;
    const network = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    if (network?.saveData || network?.effectiveType?.includes("2g")) return;
    const timer = window.setTimeout(() => {
      warmNeighbor(slot.index - 1, webgl);
      warmNeighbor(slot.index + 1, webgl);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [painted, paused, role, showStill, slot.index, webgl]);

  useEffect(() => {
    const el = slotRef.current;
    if (!el || webgl === false || failed) return;
    const handleContextLost = () => onFailure(section.id);
    el.addEventListener("webglcontextlost", handleContextLost, true);
    return () => {
      el.removeEventListener("webglcontextlost", handleContextLost, true);
    };
  }, [failed, onFailure, section.id, webgl]);

  // Trigger readiness immediately when WebGL is disabled or failed so stills transition cleanly.
  useEffect(() => {
    if (isPending && (webgl === false || failed)) {
      onReady(section.id);
    }
  }, [failed, isPending, onReady, section.id, webgl]);

  const canRenderCanvas = webgl === true && !failed && Renderer && Model;
  const canvasActive = !paused && !isPending;

  return (
    <div
      ref={slotRef}
      className={`${styles.slot} ${isArx ? styles.bleedTop : ""}`}
      data-role={role}
      data-poster={(needsPoster && !showStill && !painted) || undefined}
      data-project={section.id}
      role="img"
      aria-label={section.studioRenderAlt}
      aria-hidden={isOutgoing || isPending || isTouch || undefined}
      style={{
        zIndex: isPending ? 0 : isOutgoing || isTouch ? 1 : 2,
        opacity: isPending ? 0 : 1,
        pointerEvents: isOutgoing || isPending || isTouch ? "none" : "auto",
      }}
    >
      {(showStill || needsPoster) && (
        <div
          ref={showStill || !painted ? (el) => onStillRef(section.id, el) : undefined}
          className={`${styles.studioStill} ${!showStill && painted ? styles.posterOut : ""}`}
          aria-hidden={(!showStill && painted) || undefined}
        >
          <Image
            src={`/showcase-stills/${section.id}.webp`}
            alt={isOutgoing || isPending || isTouch ? "" : section.studioRenderAlt}
            width={1320}
            height={1040}
            loading="eager"
            fetchPriority={role === "active" ? "high" : "auto"}
            unoptimized
          />
        </div>
      )}
      {canRenderCanvas && (
        <SlotErrorBoundary onFailure={() => onFailure(section.id)}>
          <Renderer
            active={canvasActive}
            cameraPosition={[0, 0, 4]}
            fov={34}
          >
            <PoseGroup id={section.id} animRef={animRef}>
              <Model
                progress={progress}
                pointer={section.id === "auraeyez" && !paused ? pointer : undefined}
              />
              <ReadyNotifier id={section.id} onReady={onReady} />
              {!painted && <FirstFrame onPaint={markPainted} />}
            </PoseGroup>
          </Renderer>
        </SlotErrorBoundary>
      )}
    </div>
  );
}

export interface GalleryStageProps {
  requestedIndex: number;
  committedIndex: number;
  enabled: boolean;
  paused: boolean;
  pointer: RefObject<SectionPointer>;
  onCommitIndex: (nextIndex: number, dir: -1 | 1) => void;
}

const GalleryStage = forwardRef<GalleryStageHandle, GalleryStageProps>(
  function GalleryStage(
    {
      requestedIndex,
      committedIndex,
      enabled,
      paused,
      pointer,
      onCommitIndex,
    }: GalleryStageProps,
    ref,
  ) {
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [slots, setSlots] = useState<StageSlotState[]>([]);

  const animRef = useRef<PoseAnimState>({
    active: false,
    fromIndex: committedIndex,
    toIndex: committedIndex,
    outgoingId: null,
    incomingId: null,
    startTime: 0,
    fromOut: 0,
    fromIn: 0,
    reduced: false,
    holdIncomingPoseId: null,
    poses: {},
  });
  const stillRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const stageRef = useRef<HTMLDivElement>(null);
  const slotsRef = useRef<StageSlotState[]>(slots);
  const committedIndexRef = useRef(committedIndex);
  const requestedIndexRef = useRef(requestedIndex);
  const pendingTargetRef = useRef<number | null>(null);
  const loadTokenRef = useRef(0);
  const touchLoadInFlightRef = useRef(false);
  const touchMountedNeighborRef = useRef<number | null>(null);
  const touchPoseRef = useRef<TouchPoseState>({
    active: false,
    u: 0,
    activeId: null,
    neighborId: null,
    neighborIndex: null,
  });
  const entranceTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const onCommitRef = useRef(onCommitIndex);

  useLayoutEffect(() => {
    slotsRef.current = slots;
    committedIndexRef.current = committedIndex;
    requestedIndexRef.current = requestedIndex;
    onCommitRef.current = onCommitIndex;
  });

  // Detect WebGL support on client once gallery loading is permitted.
  useEffect(() => {
    if (!enabled) return;
    const frame = requestAnimationFrame(() => {
      setWebgl(supportsWebGL());
    });
    return () => cancelAnimationFrame(frame);
  }, [enabled]);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (entranceTimerRef.current !== null) {
      window.clearTimeout(entranceTimerRef.current);
      entranceTimerRef.current = null;
    }
  }, []);

  const applyFallbackStillPoses = useCallback((now: number) => {
    const anim = animRef.current;
    const touch = touchPoseRef.current;
    if (!Object.values(stillRefs.current).some(Boolean)) return;
    const stageEl = stageRef.current;
    const width = stageEl?.clientWidth || 640;
    const height = stageEl?.clientHeight || 480;
    const aspect = height > 0 ? width / height : 1;
    const ids = Array.from(
      new Set(
        [anim.outgoingId, anim.incomingId, touch.activeId, touch.neighborId].filter(
          (id): id is string => Boolean(id),
        ),
      ),
    );
    for (const id of ids) {
      const el = stillRefs.current[id];
      if (!el) continue;
      const p = anim.poses[id] ?? 0;
      if (p === 0) {
        el.style.transform = "";
        el.style.opacity = "1";
      } else {
        const pose = galleryPose(p, id, aspect);
        const pxX = pose.x * (height * 0.28);
        const pxY = -pose.y * (height * 0.26);
        el.style.transform = `translate3d(${pxX.toFixed(1)}px, ${pxY.toFixed(1)}px, 0) scale(${pose.scale.toFixed(4)})`;
        el.style.opacity = String(clamp(1 - Math.abs(p) * 1.15, 0, 1));
      }
    }
    void now;
  }, []);

  const startTransition = useCallback(
    (
      fromIndex: number,
      toIndex: number,
      outgoingId: string,
      incomingId: string,
      fromOut: number,
      fromIn: number,
      holdPose: boolean,
      needsEntranceTrigger: boolean,
    ) => {
      stopLoop();
      const reduced = prefersReducedMotion();
      const now = performance.now();
      const anim = animRef.current;
      anim.active = true;
      anim.fromIndex = fromIndex;
      anim.toIndex = toIndex;
      anim.outgoingId = outgoingId;
      anim.incomingId = incomingId;
      anim.startTime = now;
      anim.fromOut = fromOut;
      anim.fromIn = fromIn;
      anim.reduced = reduced;
      anim.holdIncomingPoseId = holdPose ? incomingId : null;
      anim.poses = {
        [outgoingId]: fromOut,
        [incomingId]: holdPose ? 0 : fromIn,
      };

      const dir: -1 | 1 = toIndex > fromIndex ? 1 : -1;
      onCommitRef.current(toIndex, dir);

      if (needsEntranceTrigger) {
        if (reduced) {
          setSlots((prev) =>
            prev.map((s) =>
              s.section.id === incomingId ? { ...s, progress: 0.5 } : s,
            ),
          );
        } else {
          entranceTimerRef.current = window.setTimeout(() => {
            entranceTimerRef.current = null;
            setSlots((prev) =>
              prev.map((s) =>
                s.section.id === incomingId ? { ...s, progress: 0.5 } : s,
              ),
            );
          }, ENTRANCE_TRIGGER_MS);
        }
      }

      const tick = () => {
        const currentNow = performance.now();
        const res = sampleAnim(animRef.current, currentNow);
        applyFallbackStillPoses(currentNow);
        if (res.done) {
          animRef.current.active = false;
          animRef.current.poses = { [incomingId]: 0 };
          applyFallbackStillPoses(currentNow);
          setSlots((prev) =>
            prev
              .filter((s) => s.section.id === incomingId)
              .map((s) => ({
                ...s,
                role: "active",
                progress: 0.5,
              })),
          );
          rafRef.current = null;
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      if (reduced) {
        tick();
      } else {
        applyFallbackStillPoses(now);
        rafRef.current = requestAnimationFrame(tick);
      }
    },
    [applyFallbackStillPoses, stopLoop],
  );

  // Mount initial active slot once enabled and WebGL detection completes.
  useEffect(() => {
    if (!enabled || webgl === null) return;
    if (slotsRef.current.length > 0) return;

    const targetIndex = requestedIndexRef.current;
    const section = SHOWCASES[targetIndex];
    if (!section) return;

    if (!webgl) {
      const frame = requestAnimationFrame(() => {
        setSlots([
          {
            section,
            index: targetIndex,
            role: "active",
            progress: 0.5,
            failed: false,
          },
        ]);
      });
      return () => cancelAnimationFrame(frame);
    }

    let cancelled = false;
    const token = ++loadTokenRef.current;
    const glbPaths = GLB_PATHS[section.id] ?? [];
    for (const path of glbPaths) useGLTF.preload(path, false, false);

    Promise.all([import("./three/ModelCanvasRenderer"), MODELS[section.id]()])
      .then(([rendererMod, modelMod]) => {
        if (cancelled || token !== loadTokenRef.current) return;
        setSlots([
          {
            section,
            index: targetIndex,
            role: "active",
            progress: 0.5,
            failed: false,
            Renderer: rendererMod.default,
            Model: modelMod.default,
          },
        ]);
      })
      .catch(() => {
        if (cancelled || token !== loadTokenRef.current) return;
        setSlots([
          {
            section,
            index: targetIndex,
            role: "active",
            progress: 0.5,
            failed: true,
          },
        ]);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, webgl]);

  // Handle requestedIndex changes: reverse immediately if mounted, else preload and mount pending slot.
  useEffect(() => {
    if (!enabled || webgl === null) return;
    if (touchPoseRef.current.active) return;
    const currentSlots = slotsRef.current;
    if (currentSlots.length === 0) return;

    const activeSlot = currentSlots.find((s) => s.role === "active");
    if (!activeSlot) return;

    if (requestedIndex === activeSlot.index) {
      // Cancel any queued pending slot if returning to the active exhibit.
      if (pendingTargetRef.current !== null) {
        pendingTargetRef.current = null;
        loadTokenRef.current++;
        const frame = requestAnimationFrame(() => {
          setSlots((prev) => prev.filter((s) => s.role !== "pending"));
        });
        return () => cancelAnimationFrame(frame);
      }
      return;
    }

    const targetSection = SHOWCASES[requestedIndex];
    if (!targetSection) return;

    // Case A: Destination is already mounted as the outgoing slot (mid-transition reversal).
    const existing = currentSlots.find(
      (s) => s.section.id === targetSection.id && s.role === "outgoing",
    );
    if (existing) {
      pendingTargetRef.current = null;
      loadTokenRef.current++;
      const anim = animRef.current;
      const now = performance.now();
      if (anim.active) sampleAnim(anim, now);
      const currentOutPose = anim.poses[activeSlot.section.id] ?? 0;
      const currentInPose = anim.poses[existing.section.id] ?? 0;
      const frame = requestAnimationFrame(() => {
        setSlots((prev) =>
          prev
            .filter((s) => s.role !== "pending")
            .map((s) =>
              s.section.id === existing.section.id
                ? { ...s, role: "active", progress: 0.5 }
                : s.section.id === activeSlot.section.id
                  ? { ...s, role: "outgoing" }
                  : s,
            ),
        );
        startTransition(
          activeSlot.index,
          existing.index,
          activeSlot.section.id,
          existing.section.id,
          currentOutPose,
          currentInPose,
          false,
          false,
        );
      });
      return () => cancelAnimationFrame(frame);
    }

    // Case B: Already loading this exact destination as pending.
    const existingPending = currentSlots.find((s) => s.role === "pending");
    if (existingPending && existingPending.index === requestedIndex) {
      return;
    }

    // Case C: Mid-transition jump to a third exhibit — keep <= 2 canvases while warming destination.
    const outgoingSlot = currentSlots.find((s) => s.role === "outgoing");
    if (outgoingSlot && animRef.current.active) {
      pendingTargetRef.current = requestedIndex;
      warmNeighbor(requestedIndex, webgl);
      return;
    }

    // Case D: At rest (1 slot) — preload destination chunk + GLB and mount as pending until Suspense resolves.
    pendingTargetRef.current = requestedIndex;
    const token = ++loadTokenRef.current;
    const dir = Math.sign(requestedIndex - activeSlot.index);

    if (!webgl) {
      const frame = requestAnimationFrame(() => {
        if (token !== loadTokenRef.current) return;
        animRef.current.poses[targetSection.id] = -dir;
        setSlots((prev) => [
          ...prev.filter((s) => s.role !== "pending"),
          {
            section: targetSection,
            index: requestedIndex,
            role: "pending",
            progress: 0.5,
            failed: false,
          },
        ]);
      });
      return () => cancelAnimationFrame(frame);
    }

    const glbPaths = GLB_PATHS[targetSection.id] ?? [];
    for (const path of glbPaths) useGLTF.preload(path, false, false);

    Promise.all([
      import("./three/ModelCanvasRenderer"),
      MODELS[targetSection.id](),
    ])
      .then(([rendererMod, modelMod]) => {
        if (token !== loadTokenRef.current) return;
        const holdPose = isUnplayedSpatialEntrance(targetSection.id);
        animRef.current.poses[targetSection.id] = holdPose ? 0 : -dir;
        setSlots((prev) => {
          const withoutPending = prev.filter((s) => s.role !== "pending");
          if (withoutPending.length >= 2) return prev;
          return [
            ...withoutPending,
            {
              section: targetSection,
              index: requestedIndex,
              role: "pending",
              progress: prefersReducedMotion() ? 0.5 : 0,
              failed: false,
              Renderer: rendererMod.default,
              Model: modelMod.default,
            },
          ];
        });
      })
      .catch(() => {
        if (token !== loadTokenRef.current) return;
        animRef.current.poses[targetSection.id] = -dir;
        setSlots((prev) => [
          ...prev.filter((s) => s.role !== "pending"),
          {
            section: targetSection,
            index: requestedIndex,
            role: "pending",
            progress: 0.5,
            failed: true,
          },
        ]);
      });
  }, [enabled, requestedIndex, slots, startTransition, webgl]);

  const handleSlotReady = useCallback(
    (readyId: string) => {
      const currentSlots = slotsRef.current;
      const pendingSlot = currentSlots.find(
        (s) => s.section.id === readyId && s.role === "pending",
      );
      if (!pendingSlot) return;
      if (pendingSlot.index !== pendingTargetRef.current) return;

      const activeSlot = currentSlots.find((s) => s.role === "active");
      if (!activeSlot) return;

      pendingTargetRef.current = null;
      const holdPose = isUnplayedSpatialEntrance(readyId);
      const dir = Math.sign(pendingSlot.index - activeSlot.index);

      setSlots((prev) =>
        prev.map((s) => {
          if (s.section.id === activeSlot.section.id) {
            return { ...s, role: "outgoing" };
          }
          if (s.section.id === readyId) {
            return {
              ...s,
              role: "active",
              progress: prefersReducedMotion() ? 0.5 : s.progress,
            };
          }
          return s;
        }),
      );

      startTransition(
        activeSlot.index,
        pendingSlot.index,
        activeSlot.section.id,
        readyId,
        0,
        holdPose ? 0 : -dir,
        holdPose,
        !prefersReducedMotion() && pendingSlot.progress < 0.5,
      );
    },
    [startTransition],
  );

  const handleSlotFailure = useCallback((failedId: string) => {
    setSlots((prev) =>
      prev.map((s) =>
        s.section.id === failedId ? { ...s, failed: true, progress: 0.5 } : s,
      ),
    );
  }, []);

  useEffect(() => stopLoop, [stopLoop]);

  const handleStillRef = useCallback(
    (id: string, el: HTMLDivElement | null) => {
      stillRefs.current[id] = el;
    },
    [],
  );

  const setTouchDrag = useCallback(
    (u: number, neighborIndex: number | null, active: boolean) => {
      const currentSlots = slotsRef.current;
      const activeSlot = currentSlots.find((s) => s.role === "active");
      if (!activeSlot) return;
      const activeId = activeSlot.section.id;

      if (!active) {
        const hadTouchNeighbor = touchMountedNeighborRef.current !== null;
        if (touchLoadInFlightRef.current) {
          loadTokenRef.current += 1;
          touchLoadInFlightRef.current = false;
        }
        touchMountedNeighborRef.current = null;
        const prevIds = {
          activeId: touchPoseRef.current.activeId ?? activeId,
          neighborId: touchPoseRef.current.neighborId,
        };
        animRef.current.poses = { [activeId]: 0 };
        if (prevIds.neighborId && prevIds.neighborId !== activeId) {
          animRef.current.poses[prevIds.neighborId] = 0;
        }
        applyFallbackStillPoses(performance.now());
        touchPoseRef.current = {
          active: false,
          u: 0,
          activeId: null,
          neighborId: null,
          neighborIndex: null,
        };
        if (hadTouchNeighbor || currentSlots.some((s) => s.role === "touch")) {
          setSlots((prev) =>
            prev.some((s) => s.role === "touch")
              ? prev.filter((s) => s.role !== "touch")
              : prev,
          );
        }
        return;
      }

      const validNeighborIndex =
        neighborIndex !== null &&
        neighborIndex >= 0 &&
        neighborIndex < SHOWCASES.length &&
        neighborIndex !== activeSlot.index
          ? neighborIndex
          : null;
      const neighborSection =
        validNeighborIndex !== null ? SHOWCASES[validNeighborIndex] : null;
      const neighborId = neighborSection?.id ?? null;
      const dir =
        Math.sign(u) ||
        (validNeighborIndex !== null
          ? Math.sign(validNeighborIndex - activeSlot.index)
          : 0);

      if (validNeighborIndex !== touchMountedNeighborRef.current) {
        if (touchLoadInFlightRef.current) {
          loadTokenRef.current += 1;
          touchLoadInFlightRef.current = false;
        }
        touchMountedNeighborRef.current = validNeighborIndex;

        if (neighborSection === null || validNeighborIndex === null) {
          setSlots((prev) =>
            prev.some((s) => s.role === "touch")
              ? prev.filter((s) => s.role !== "touch")
              : prev,
          );
        } else {
          const existing = currentSlots.find(
            (s) => s.section.id === neighborSection.id,
          );
          if (existing) {
            if (existing.role !== "touch") {
              setSlots((prev) =>
                prev
                  .filter(
                    (s) =>
                      s.role === "active" || s.section.id === neighborSection.id,
                  )
                  .map((s) =>
                    s.section.id === neighborSection.id
                      ? { ...s, role: "touch", progress: 0.5 }
                      : s,
                  ),
              );
            }
          } else if (webgl === false) {
            animRef.current.poses[neighborSection.id] = dir !== 0 ? u - dir : 0;
            setSlots((prev) => [
              ...prev.filter((s) => s.role === "active"),
              {
                section: neighborSection,
                index: validNeighborIndex,
                role: "touch",
                progress: 0.5,
                failed: false,
              },
            ]);
          } else if (webgl === true) {
            // Drop any opposite-direction touch slot immediately so slot count stays <= 2.
            setSlots((prev) =>
              prev.some((s) => s.role === "touch")
                ? prev.filter((s) => s.role === "active")
                : prev,
            );
            const targetIndex = validNeighborIndex;
            const targetSection = neighborSection;
            const token = ++loadTokenRef.current;
            touchLoadInFlightRef.current = true;
            const glbPaths = GLB_PATHS[targetSection.id] ?? [];
            for (const path of glbPaths) useGLTF.preload(path, false, false);

            Promise.all([
              import("./three/ModelCanvasRenderer"),
              MODELS[targetSection.id](),
            ])
              .then(([rendererMod, modelMod]) => {
                if (
                  token !== loadTokenRef.current ||
                  !touchPoseRef.current.active ||
                  touchMountedNeighborRef.current !== targetIndex
                ) {
                  return;
                }
                touchLoadInFlightRef.current = false;
                setSlots((prev) => {
                  const activeOnly = prev.filter((s) => s.role === "active");
                  if (activeOnly.length >= 2) return activeOnly;
                  return [
                    ...activeOnly,
                    {
                      section: targetSection,
                      index: targetIndex,
                      role: "touch",
                      progress: 0.5,
                      failed: false,
                      Renderer: rendererMod.default,
                      Model: modelMod.default,
                    },
                  ];
                });
              })
              .catch(() => {
                if (
                  token !== loadTokenRef.current ||
                  !touchPoseRef.current.active ||
                  touchMountedNeighborRef.current !== targetIndex
                ) {
                  return;
                }
                touchLoadInFlightRef.current = false;
                setSlots((prev) => [
                  ...prev.filter((s) => s.role === "active"),
                  {
                    section: targetSection,
                    index: targetIndex,
                    role: "touch",
                    progress: 0.5,
                    failed: true,
                  },
                ]);
              });
          }
        }
      }

      touchPoseRef.current = {
        active: true,
        u,
        activeId,
        neighborId,
        neighborIndex: validNeighborIndex,
      };
      animRef.current.poses[activeId] = u;
      if (neighborId && dir !== 0) {
        animRef.current.poses[neighborId] = u - dir;
      }
      applyFallbackStillPoses(performance.now());
    },
    [applyFallbackStillPoses, webgl],
  );

  const commitTouchIndex = useCallback(
    (nextIndex: number): boolean => {
      const nextSection = SHOWCASES[nextIndex];
      if (!nextSection) return false;
      const existing = slotsRef.current.find(
        (s) => s.section.id === nextSection.id,
      );
      if (!existing) {
        setTouchDrag(0, null, false);
        return false;
      }

      stopLoop();
      pendingTargetRef.current = null;
      loadTokenRef.current += 1;
      touchLoadInFlightRef.current = false;
      touchMountedNeighborRef.current = null;
      const prevActiveId = touchPoseRef.current.activeId;
      touchPoseRef.current = {
        active: false,
        u: 0,
        activeId: prevActiveId,
        neighborId: nextSection.id,
        neighborIndex: null,
      };
      animRef.current.active = false;
      animRef.current.poses = { [nextSection.id]: 0 };
      if (prevActiveId && prevActiveId !== nextSection.id) {
        animRef.current.poses[prevActiveId] = 0;
      }
      applyFallbackStillPoses(performance.now());
      touchPoseRef.current.activeId = null;
      touchPoseRef.current.neighborId = null;

      setSlots((prev) =>
        prev
          .filter((s) => s.section.id === nextSection.id)
          .map((s) => ({
            ...s,
            role: "active",
            progress: 0.5,
          })),
      );
      return true;
    },
    [applyFallbackStillPoses, setTouchDrag, stopLoop],
  );

  const isTransitionActive = useCallback(() => animRef.current.active, []);

  useImperativeHandle(
    ref,
    () => ({
      setTouchDrag,
      commitTouchIndex,
      isTransitionActive,
    }),
    [commitTouchIndex, isTransitionActive, setTouchDrag],
  );

  const activeSection = SHOWCASES[committedIndex];
  // Server-render the actual project artwork. Using the same keyed slot
  // preserves the image while WebGL detection and dynamic imports resolve.
  const visibleSlots: StageSlotState[] = enabled && !slots.length && activeSection
    ? [{ section: activeSection, index: committedIndex, role: "active", progress: 0.5, failed: false }]
    : slots;

  return (
    <div
      ref={stageRef}
      className={styles.stage}
      id={activeSection ? `${activeSection.id}-media` : undefined}
    >
      {visibleSlots.map((slot) => (
        <StageSlot
          key={slot.section.id}
          slot={slot}
          webgl={webgl}
          paused={paused}
          pointer={pointer}
          animRef={animRef}
          onStillRef={handleStillRef}
          onReady={handleSlotReady}
          onFailure={handleSlotFailure}
        />
      ))}
    </div>
  );
});

export default GalleryStage;
