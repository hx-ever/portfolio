"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import SceneLights from "./SceneLights";
import { SIGNATURE_LIGHT } from "@/lib/palette";
import { hasHover, prefersReducedMotion } from "@/lib/reducedMotion";
import { useSectionPointer } from "@/lib/useSectionPointer";
import { MASCOT_MODEL_URL } from "@/m7/config";
import type { SceneRect } from "../guestbookLayout";
import { fitHeroFrame } from "./heroFraming";

const ACCENT = SIGNATURE_LIGHT; // signature copper rim light — the hero is chrome
const TARGET_HEIGHT = 2.15; // world units the base model is scaled to fill

// The jacket is baked into a shared palette-atlas texture (one mesh, one
// material), so recolor just its swatch. The requested colour is #B7AC99;
// the texel is written a little lighter (#C8C4B0) to compensate for the
// scene's ACES tone mapping so the jacket reads on-screen as that greige
// rather than a muted dark brown.
const JACKET_FROM = [0xde, 0x33, 0x00] as const;
const JACKET_TO = [0xc8, 0xc4, 0xb0] as const;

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

type HeroCharacterProps = {
  stageRef: RefObject<HTMLElement | null>;
  ctaVisible?: boolean;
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
  ctaVisible = false,
  onPlacementChange,
  onUnavailable,
}: HeroCharacterProps) {
  const root = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(MASCOT_MODEL_URL, false, false);

  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const ready = useRef(false);
  const hasPositioned = useRef(false);
  const currentScale = useRef(1);
  const ctaVisibleRef = useRef(ctaVisible);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    ctaVisibleRef.current = ctaVisible;
  }, [ctaVisible]);

  const [pointerEnabled, setPointerEnabled] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      const reduced = prefersReducedMotion();
      reducedMotionRef.current = reduced;
      setPointerEnabled(!reduced && hasHover());
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const pointer = useSectionPointer(stageRef, pointerEnabled);

  const obstacles = useRef<{
    copy: Element | null;
    dock: Element | null;
    nav: Element | null;
    controls: Element | null;
    cta: Element | null;
    feedback: Element | null;
  }>(null);
  const needsMeasure = useRef(true);
  const lastSize = useRef<object>(null);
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
    mutationObserver.observe(stage, { attributes: true, attributeFilter: ["data-guestbook-compact-long"] });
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

  // Recolor the jacket swatch in the shared texture, once per loaded scene.
  useEffect(() => {
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!mesh.isMesh || !mat?.map?.image || mat.userData.jacketRecolored) return;
      const img = mat.map.image as CanvasImageSource & { width: number; height: number };
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = pixels.data;
      const th = 40;
      for (let i = 0; i < d.length; i += 4) {
        if (
          Math.abs(d[i] - JACKET_FROM[0]) < th &&
          Math.abs(d[i + 1] - JACKET_FROM[1]) < th &&
          Math.abs(d[i + 2] - JACKET_FROM[2]) < th
        ) {
          d[i] = JACKET_TO[0];
          d[i + 1] = JACKET_TO[1];
          d[i + 2] = JACKET_TO[2];
        }
      }
      ctx.putImageData(pixels, 0, 0);
      mat.map.image = canvas;
      mat.map.needsUpdate = true;
      mat.userData.jacketRecolored = true;
      mat.needsUpdate = true;
    });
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

  useFrame((state, delta) => {
    const g = root.current;
    if (!g || !ready.current) return;
    const dt = Math.min(delta, 0.05); // guard against a large first-frame stall
    mixer.update(dt);

    const stage = stageRef.current;
    const measured = obstacles.current;
    if (!stage || !measured) return;
    const resized = needsMeasure.current || lastSize.current !== state.size;
    if (resized) {
      needsMeasure.current = false;
      lastSize.current = state.size;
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

    const t = state.clock.elapsedTime;
    const isReduced = reducedMotionRef.current;
    const isCtaActive = ctaVisibleRef.current || stage.dataset.phase === "cta";
    const ctaLift = isCtaActive && !isReduced ? Math.min(0.04, frame.scale * 0.055) : 0;
    const ctaBreath = isCtaActive && !isReduced ? Math.sin(t * 1.45) * 0.008 : 0;
    const targetY = frame.position.y + ctaLift + ctaBreath;
    const targetScale = frame.scale * (isCtaActive && !isReduced ? 1.012 : 1);

    if (!hasPositioned.current || isReduced) {
      currentScale.current = targetScale;
      g.scale.setScalar(targetScale);
      g.position.set(frame.position.x, targetY, frame.position.z);
      hasPositioned.current = true;
    } else {
      const dampRate = 6.2;
      currentScale.current = THREE.MathUtils.damp(currentScale.current, targetScale, dampRate, dt);
      g.scale.setScalar(currentScale.current);
      g.position.x = THREE.MathUtils.damp(g.position.x, frame.position.x, dampRate, dt);
      g.position.y = THREE.MathUtils.damp(g.position.y, targetY, dampRate, dt);
      g.position.z = THREE.MathUtils.damp(g.position.z, frame.position.z, dampRate, dt);
    }
    g.visible = true;

    // Gentle damped look-toward-cursor rotation for a tactile, alive presence.
    const activePointer = pointerEnabled && pointer.current.inside;
    const targetRotY = activePointer ? pointer.current.x * 0.28 : 0;
    const targetRotX = activePointer ? pointer.current.y * 0.11 : 0;
    const targetRotZ = activePointer ? -pointer.current.x * 0.028 : 0;
    const dampLambda = activePointer ? 5.2 : 3.2;
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, targetRotY, dampLambda, dt);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, targetRotX, dampLambda, dt);
    g.rotation.z = THREE.MathUtils.damp(g.rotation.z, targetRotZ, dampLambda, dt);

    // Ease the raised arms in the authored clip toward the relaxed A-pose.
    armTargets.forEach(({ bone, target }, i) => {
      sway.setFromAxisAngle(swayAxis, Math.sin(t * 0.8 + i) * 0.025);
      tmpQ.copy(target).multiply(sway);
      bone.quaternion.slerp(tmpQ, 0.2);
    });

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
      <SceneLights accent={ACCENT} accentIntensity={1.1} />
      {/* Neutral front fill so the coat's camera-facing surfaces catch light
          and the greige jacket reads as brightly as the light rig allows. */}
      <directionalLight position={[0, 1, 7]} intensity={0.9} color="#ffffff" />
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
