"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import SceneLights from "./SceneLights";
import { SIGNATURE_LIGHT } from "@/lib/palette";
import { MASCOT_MODEL_URL } from "@/m7/config";
import type { SceneRect } from "../guestbookLayout";
import { createShoeContact } from "./shoeContact";
import { fitHeroFrame } from "./heroFraming";

const ACCENT = SIGNATURE_LIGHT;
const TARGET_HEIGHT = 2.15; // world units the base model is scaled to fill

// Authored A-pose (== bind pose) arm rotations — the natural "relaxed arms"
// reference we ease toward in idle, since the Idle clip holds the arms raised.
// Keys are the Blender bone names; GLTFLoader strips reserved characters
// (".") from node names, so they're looked up via sanitizeNodeName below.
const REST_ARMS: Record<string, [number, number, number, number]> = {
  "DEF-upper_arm.L": [-0.0409, 0.8091, -0.5025, 0.302],
  "DEF-upper_arm.R": [-0.0409, -0.8091, 0.5025, 0.302],
  "DEF-forearm.L": [0.1377, 0, 0, 0.9905],
  "DEF-forearm.R": [0.1377, 0, 0, 0.9905],
};

export type CharacterPlacement = { bounds: SceneRect; settled: boolean };
export type CharacterSalute = { start: number; side: number; pitch: number };

type HeroCharacterProps = {
  stageRef: RefObject<HTMLElement | null>;
  entranceActive?: boolean;
  wideNonPhone?: boolean;
  ctaVisible?: boolean;
  nonPhoneFocus?: boolean;
  saluteRef?: RefObject<CharacterSalute | null>;
  onPlacementChange?: (placement: CharacterPlacement) => void;
  onUnavailable?: () => void;
};

// Cached once from the bind pose. useGLTF shares the scene across mounts, and
// on remount (route navigation back) its skeleton is left in a posed state, so
// re-measuring its bounding box would shift the centering — the "floating /
// offset on return" bug. Measuring once keeps placement stable.
let cachedFit: { scale: number; center: THREE.Vector3 } | null = null;

export default function HeroCharacter({
  stageRef,
  entranceActive = true,
  wideNonPhone = false,
  ctaVisible = false,
  nonPhoneFocus = false,
  saluteRef,
  onPlacementChange,
  onUnavailable,
}: HeroCharacterProps) {
  const root = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(MASCOT_MODEL_URL, false, false);

  const contact = useRef<ReturnType<typeof createShoeContact>>(null);
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const ready = useRef(false);
  const hasPositioned = useRef(false);
  const currentScale = useRef(1);
  const basePosition = useRef(new THREE.Vector3());
  const ctaVisibleRef = useRef(ctaVisible);
  const entranceActiveRef = useRef(entranceActive);
  const wideNonPhoneRef = useRef(wideNonPhone);
  const isWideDesktopRef = useRef(false);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    ctaVisibleRef.current = ctaVisible;
  }, [ctaVisible]);

  useEffect(() => {
    entranceActiveRef.current = entranceActive;
  }, [entranceActive]);

  useEffect(() => {
    wideNonPhoneRef.current = wideNonPhone;
  }, [wideNonPhone]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      reducedMotionRef.current = mq.matches;
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const obstacles = useRef<{
    copy: Element | null;
    dock: Element | null;
    nav: Element | null;
    controls: Element | null;
    cta: Element | null;
    feedback: Element | null;
  }>(null);
  const needsMeasure = useRef(true);
  const lastSize = useRef<{ width: number; height: number }>(null);
  const framing = useRef<ReturnType<typeof fitHeroFrame>>(null);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const copy = stage.querySelector("[data-hero-copy]");
    const dock = stage.querySelector("[data-landing-dock], [data-hero-dock]");
    const nav = document.querySelector('nav[aria-label="Primary"]');
    const controls = stage.querySelector("[data-landing-controls]");
    const cta = stage.querySelector("[data-landing-cta]");
    const feedback = stage.querySelector('#guestbook-feedback, [role="status"]');
    obstacles.current = { copy, dock, nav, controls, cta, feedback };
    needsMeasure.current = true;
    const markDirty = () => { needsMeasure.current = true; };
    const observer = new ResizeObserver(markDirty);
    for (const element of [stage, copy, dock, nav, controls, cta, feedback]) {
      if (element) observer.observe(element);
    }
    const mutationObserver = new MutationObserver(markDirty);
    mutationObserver.observe(stage, {
      attributes: true,
      attributeFilter: ["data-guestbook-compact-long", "data-wall-mode", "data-phase"],
    });
    if (feedback) {
      mutationObserver.observe(feedback, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
      });
    }
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", markDirty);
    viewport?.addEventListener("scroll", markDirty);
    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
      viewport?.removeEventListener("resize", markDirty);
      viewport?.removeEventListener("scroll", markDirty);
    };
  }, [stageRef]);

  const fit = useMemo(() => {
    if (cachedFit) return cachedFit;
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const scale = size.y > 0 ? TARGET_HEIGHT / size.y : 1;
    // Idempotent cache: the model is a singleton, so this always computes the
    // same value; storing it keeps placement stable across remounts.
    // eslint-disable-next-line react-hooks/globals
    cachedFit = { scale, center };
    return cachedFit;
  }, [scene]);

  const publication = useRef<SceneRect | null>(null);

  // Arm bones + their relaxed target quaternions, resolved once.
  const armTargets = useMemo(() => {
    return Object.entries(REST_ARMS)
      .map(([name, q]) => {
        const bone = scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
        return bone ? { bone, target: new THREE.Quaternion(q[0], q[1], q[2], q[3]) } : null;
      })
      .filter((x): x is { bone: THREE.Object3D; target: THREE.Quaternion } => x !== null);
  }, [scene]);

  useEffect(() => {
    const source = animations.find((clip) => clip.name === "Idle");
    if (!source) return;

    // Remove root translation so the authored loop stays at its resting spot.
    const tracks = source.tracks.filter((track) => track.name !== "root.position");
    const clip = new THREE.AnimationClip(source.name, source.duration, tracks, source.blendMode);
    const action = mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity).play();
    ready.current = true;

    return () => {
      ready.current = false;
      action.stop();
      mixer.uncacheAction(clip);
    };
  }, [animations, mixer]);

  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const sway = useMemo(() => new THREE.Quaternion(), []);
  const swayAxis = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  const liveStartRef = useRef<number | null>(null);

  useFrame((state, delta) => {
    const g = root.current;
    if (!g || !ready.current) return;
    const isReduced = reducedMotionRef.current;
    const active = entranceActiveRef.current;
    const dt = Math.min(delta, 0.05); // guard against a large first-frame stall
    if (!active) {
      liveStartRef.current = null;
    } else if (liveStartRef.current === null) {
      liveStartRef.current = state.clock.elapsedTime;
    }
    const t = !active || liveStartRef.current === null
      ? 0
      : Math.max(0, state.clock.elapsedTime - liveStartRef.current);
    const wakeRamp = Math.min(1, t / 0.6);
    const wakeSmooth = isReduced ? 0 : wakeRamp * wakeRamp * (3 - 2 * wakeRamp);
    const entranceU = !active ? 0 : isReduced ? 1 : Math.min(1, t / 0.72);
    const entranceRemaining = Math.pow(1 - entranceU, 4);
    const firstFrame = !hasPositioned.current;
    if (!active || isReduced) {
      if (firstFrame) mixer.setTime(0.36);
    } else {
      mixer.update(dt * wakeSmooth);
    }

    const stage = stageRef.current;
    const measured = obstacles.current;
    if (!stage || !measured) return;
    const viewportChanged =
      lastSize.current?.width !== state.size.width || lastSize.current?.height !== state.size.height;
    const resized = needsMeasure.current || viewportChanged;
    if (resized) {
      needsMeasure.current = false;
      lastSize.current = state.size;
      const stacked = getComputedStyle(stage).getPropertyValue("--hero-stacked").trim() === "1";
      isWideDesktopRef.current = wideNonPhoneRef.current && state.size.width > 860 && !stacked;
      framing.current = fitHeroFrame(
        state.camera,
        stage,
        state.size,
        measured.copy,
        measured.dock,
        measured.nav,
        measured.controls,
        measured.cta,
        measured.feedback,
      );
    }
    const frame = framing.current;
    if (!frame) {
      g.visible = false;
      hasPositioned.current = false;
      if (publication.current) {
        publication.current = null;
        onUnavailable?.();
      }
      return;
    }

    const isCtaActive = ctaVisibleRef.current || stage.dataset.phase === "cta";
    const ctaLift = isCtaActive && !isReduced ? Math.min(0.04, frame.scale * 0.055) : 0;
    const ctaBreath = isCtaActive && !isReduced ? Math.sin(t * 1.45) * 0.008 * wakeSmooth : 0;
    const targetY = frame.position.y + ctaLift + ctaBreath;
    const targetScale = frame.scale * (isCtaActive && !isReduced ? 1.012 : 1);

    if (firstFrame || viewportChanged || isReduced || !active) {
      currentScale.current = targetScale;
      basePosition.current.set(frame.position.x, targetY, frame.position.z);
      hasPositioned.current = true;
    } else {
      const dampRate = 6.2;
      currentScale.current = THREE.MathUtils.damp(currentScale.current, targetScale, dampRate, dt);
      basePosition.current.x = THREE.MathUtils.damp(basePosition.current.x, frame.position.x, dampRate, dt);
      basePosition.current.y = THREE.MathUtils.damp(basePosition.current.y, targetY, dampRate, dt);
      basePosition.current.z = THREE.MathUtils.damp(basePosition.current.z, frame.position.z, dampRate, dt);
    }
    const arrivalScale = 1 - 0.04 * entranceRemaining;
    const arrivalY = -0.045 * entranceRemaining;
    const arrivalRotY = isWideDesktopRef.current ? -0.04 * entranceRemaining : 0;
    g.scale.setScalar(currentScale.current * arrivalScale);
    g.position.set(basePosition.current.x, basePosition.current.y + arrivalY, basePosition.current.z);

    if (nonPhoneFocus) {
      const beat = saluteRef?.current ?? null;
      if (beat && !isReduced) {
        const elapsed = performance.now() - beat.start;
        const u = Math.min(1, Math.max(0, elapsed / 1220));
        const turn = Math.sin(Math.PI * u) ** 2;
        g.rotation.y = turn * beat.side * 0.153 + arrivalRotY;
        g.rotation.x = turn * beat.pitch * 0.05;
        if (elapsed >= 1220 && saluteRef) {
          saluteRef.current = null;
        }
      } else {
        g.rotation.y = arrivalRotY;
        g.rotation.x = 0;
        if (beat && isReduced && saluteRef) {
          saluteRef.current = null;
        }
      }
    } else {
      g.rotation.set(0, arrivalRotY, 0);
    }
    g.visible = true;

    // Ease the raised arms in the authored clip toward the relaxed A-pose.
    armTargets.forEach(({ bone, target }, i) => {
      const swayAngle = !active || isReduced ? 0 : Math.sin(t * 0.8 + i) * 0.025 * wakeSmooth;
      sway.setFromAxisAngle(swayAxis, swayAngle);
      tmpQ.copy(target).multiply(sway);
      bone.quaternion.slerp(tmpQ, firstFrame || isReduced ? 1 : 0.2);
    });

    if (nonPhoneFocus) {
      g.updateMatrixWorld(true);
      contact.current ??= createShoeContact(scene, stage, g.position.x);
      contact.current?.(state.camera, state.size.width, state.size.height);
    } else {
      contact.current = null;
    }

    if (!onPlacementChange || !resized) return;
    const { bounds } = frame;
    const last = publication.current;
    if (last?.x === bounds.x && last.y === bounds.y &&
        last.width === bounds.width && last.height === bounds.height) return;
    publication.current = bounds;
    onPlacementChange({ bounds, settled: true });
  });

  return (
    <>
      {nonPhoneFocus ? (
        <>
          <hemisphereLight args={["#f8fbff", "#e5e7ff", 0.65]} />
          <directionalLight color="#fff0da" position={[-3, 4, 5]} intensity={1.58} />
          <directionalLight color="#dfefff" position={[4, 1, 3]} intensity={0.67} />
          <directionalLight color="#c4ecff" position={[2.8, 3.1, -3.8]} intensity={1.94} />
        </>
      ) : (
        <>
          <SceneLights accent={ACCENT} accentIntensity={1.1} />
          {/* Neutral front fill keeps the jacket color readable under the blue rim light. */}
          <directionalLight position={[0, 1, 7]} intensity={0.9} color="#ffffff" />
        </>
      )}
      <group ref={root} visible={false}>
        <primitive
          object={scene}
          scale={fit.scale}
          position={[
            -fit.center.x * fit.scale,
            -fit.center.y * fit.scale,
            -fit.center.z * fit.scale,
          ]}
        />
      </group>
    </>
  );
}
