"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import SceneLights from "./SceneLights";
import { SIGNATURE } from "@/lib/palette";
import { isKonamiInProgress } from "@/easter-eggs/konami";
import { useDanceTriggers } from "@/easter-eggs/useDanceTriggers";
import { CROSSFADE_S, MASCOT_MODEL_URL, M7StateMachine, useBoredom } from "@/m7";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import type { SceneRect } from "../guestbookLayout";
import { fitHeroFrame, POSE_SILHOUETTE, projectMascotBounds } from "./heroFraming";

const ACCENT = SIGNATURE; // signature copper rim light — the hero is chrome
const TARGET_HEIGHT = 2.15; // world units the base model is scaled to fill
const WALK_SPEED_LOCAL = 0.72; // root units/sec from the "Walk (RM)" clip
const INTRO_KEY = "hx_intro_played"; // sessionStorage: walk-in plays once/session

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

/** Placement phase of the walk-in (the clips themselves are the state
 *  machine's job — see src/m7/). */
type Phase = "walk" | "settle" | "idle";

export type CharacterPlacement = { bounds: SceneRect; settled: boolean };

type HeroCharacterProps = {
  stageRef: RefObject<HTMLElement | null>;
  onPlacementChange?: (placement: CharacterPlacement) => void;
  onUnavailable?: () => void;
};

// Cached once from the bind pose. useGLTF shares the scene across mounts, and
// on remount (route navigation back) its skeleton is left in a posed state, so
// re-measuring its bounding box would shift the centering — the "floating /
// offset on return" bug. Measuring once keeps placement stable.
let cachedFit: { scale: number; center: THREE.Vector3 } | null = null;

function introAlreadyPlayed() {
  try {
    return sessionStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return false;
  }
}
function markIntroPlayed() {
  try {
    sessionStorage.setItem(INTRO_KEY, "1");
  } catch {
    /* private mode — fall back to replaying, harmless */
  }
}

/**
 * The hero mascot: the rigged m_7 GLB. On the first landing of a session it
 * walks in from the edge of the stage in side profile using the real "Walk" cycle,
 * arrives at its resting spot, turns to face the camera, and crossfades into
 * "Idle". On any later mount (route navigation back to the home page) it
 * appears already standing at the resting position — no walk-in, no offset.
 * Idle arms are eased to the A-pose so they hang naturally.
 *
 * Which clip plays is decided by the m_7 state machine (src/m7/): walk-in,
 * idle, boredom, welcome-back greeting and the Konami dance all go through
 * it. This component keeps placement (walk path, settle turn, resting spot)
 * and applies the post-mixer overrides: in-place lock and relaxed arms.
 */
export default function HeroCharacter({ stageRef, onPlacementChange, onUnavailable }: HeroCharacterProps) {
  const root = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(MASCOT_MODEL_URL, false, false);

  // One mixer, driven manually so the overrides run after mixer.update. Only
  // the state machine ever touches it.
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const machine = useMemo(
    () => new M7StateMachine(mixer, animations, scene, TARGET_HEIGHT, prefersReducedMotion),
    [mixer, animations, scene]
  );
  // identity wrapper the machine nudges to keep m_7 on his resting spot
  const inPlace = useRef<THREE.Group>(null);

  const obstacles = useRef<{ copy: Element | null; dock: Element | null; nav: Element | null }>(null);
  const needsMeasure = useRef(true);
  const lastSize = useRef<object>(null);
  const framing = useRef<ReturnType<typeof fitHeroFrame>>(null);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const copy = stage.querySelector("[data-hero-copy]");
    const dock = stage.querySelector("[data-hero-dock]");
    const nav = document.querySelector('nav[aria-label="Primary"]');
    obstacles.current = { copy, dock, nav };
    needsMeasure.current = true;
    const markDirty = () => { needsMeasure.current = true; };
    const observer = new ResizeObserver(markDirty);
    for (const element of [stage, copy, dock, nav]) {
      if (element) observer.observe(element);
    }
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", markDirty);
    viewport?.addEventListener("scroll", markDirty);
    return () => {
      observer.disconnect();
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

  const phase = useRef<Phase>("walk");
  const ready = useRef(false);
  const needStart = useRef(false);
  const walkDirection = useRef(1);
  const pose = useRef({ current: 0, reserved: 0, blendRemaining: 0 });
  const publication = useRef<(CharacterPlacement & { silhouette: number }) | null>(null);

  // Hidden easter egg (Konami / five taps) → DANCE, and the boredom /
  // welcome-back reaction → BORED / GREETING. Both only make requests; the
  // machine decides.
  useDanceTriggers(machine, scene);
  useBoredom(machine, isKonamiInProgress);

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

  // Place the character and decide the entrance once (not on resize).
  useEffect(() => {
    const g = root.current;
    if (!g || !machine.has("IDLE")) return;
    const skipIntro = introAlreadyPlayed() || prefersReducedMotion() || !machine.has("ENTRANCE");

    machine.start(skipIntro ? "IDLE" : "ENTRANCE");
    phase.current = skipIntro ? "idle" : "walk";
    // Defer positioning to the first frame so it uses the measured viewport.
    needStart.current = true;
    ready.current = true;

    return () => machine.dispose();
  }, [machine]);

  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const sway = useMemo(() => new THREE.Quaternion(), []);
  const swayAxis = useMemo(() => new THREE.Vector3(0, 0, 1), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05); // guard against a large first-frame stall
    mixer.update(dt);
    machine.update(dt);
    machine.applyInPlace(inPlace.current); // hips lock + framing (non-idle clips)
    const g = root.current;
    if (!g || !ready.current) return;

    const stage = stageRef.current;
    const measured = obstacles.current;
    if (!stage || !measured) return;
    const resized = needsMeasure.current || lastSize.current !== state.size;
    if (resized) {
      needsMeasure.current = false;
      lastSize.current = state.size;
      const previous = framing.current;
      const next = fitHeroFrame(state.camera, stage, state.size, measured.copy, measured.dock, measured.nav);
      if (previous && next && phase.current === "walk") {
        g.position.x = next.position.x + (g.position.x - previous.position.x) * next.scale / previous.scale;
      }
      framing.current = next;
    }
    const frame = framing.current;
    if (!frame) {
      g.visible = false;
      if (publication.current) {
        publication.current = null;
        onUnavailable?.();
      }
      return;
    }

    const targetX = frame.position.x;
    g.scale.setScalar(frame.scale);
    g.position.y = frame.position.y;
    if (needStart.current) {
      walkDirection.current = frame.walkDirection;
      if (phase.current === "walk") {
        g.position.x = frame.walkStartX;
        g.rotation.y = walkDirection.current * Math.PI / 2;
      } else {
        g.position.x = targetX;
        g.rotation.y = 0;
      }
      needStart.current = false;
    } else if (phase.current === "walk") {
      // Scale the translation with the model so the stride stays in step.
      const direction = walkDirection.current;
      g.position.x += direction * WALK_SPEED_LOCAL * fit.scale * frame.scale * dt;
      if ((g.position.x - targetX) * direction >= 0) {
        g.position.x = targetX;
        machine.entranceArrived(); // Walk → Idle crossfade; still ENTRANCE
        phase.current = "settle";
      }
    } else if (phase.current === "settle") {
      g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, 0, 0.12);
      g.position.x = targetX;
      if (Math.abs(g.rotation.y) < 0.01) {
        g.rotation.y = 0;
        phase.current = "idle";
        machine.entranceComplete(); // now IDLE: queued requests may start
        markIntroPlayed(); // never replay the walk-in this session
      }
    } else {
      g.position.x = targetX;
    }
    g.visible = true;

    // Idle/settle: ease arms toward the relaxed A-pose (with a subtle sway),
    // applied after the clip so it overrides the raised authored pose. The
    // machine fades this out for clips that own their arms (Sad/Win/Dance).
    const armWeight = machine.armWeight;
    if (phase.current !== "walk" && armWeight > 0) {
      const t = state.clock.elapsedTime;
      armTargets.forEach(({ bone, target }, i) => {
        sway.setFromAxisAngle(swayAxis, Math.sin(t * 0.8 + i) * 0.025);
        tmpQ.copy(target).multiply(sway);
        bone.quaternion.slerp(tmpQ, 0.2 * armWeight);
      });
    }

    if (!onPlacementChange) return;
    const currentPose = POSE_SILHOUETTE[machine.getState()];
    const blend = pose.current;
    if (blend.current !== currentPose) {
      blend.reserved = Math.max(blend.reserved, currentPose);
      blend.current = currentPose;
      blend.blendRemaining = CROSSFADE_S;
    } else if (blend.blendRemaining > 0) {
      blend.blendRemaining -= dt;
    }
    if (blend.blendRemaining <= 0) blend.reserved = blend.current;

    const settled = phase.current === "idle";
    const last = publication.current;
    if (!resized && last?.settled === settled && last.silhouette === blend.reserved) return;
    const bounds = projectMascotBounds(state.camera, frame.viewport, frame.position, frame.scale, blend.reserved);
    // Reserve the approach lane once, then release it after the turn. The
    // walk can run at its own pace without repacking notes every frame.
    if (phase.current === "walk") {
      if (walkDirection.current > 0) {
        bounds.width += bounds.x;
        bounds.x = 0;
      } else {
        bounds.width = Math.ceil(frame.viewport.x + frame.viewport.width) - bounds.x;
      }
    }
    publication.current = { bounds, settled, silhouette: blend.reserved };
    if (last?.settled === settled && last.bounds.x === bounds.x && last.bounds.y === bounds.y &&
        last.bounds.width === bounds.width && last.bounds.height === bounds.height) return;
    onPlacementChange({ bounds, settled });
  });

  return (
    <>
      <SceneLights accent={ACCENT} accentIntensity={1.1} />
      {/* Neutral front fill so the coat's camera-facing surfaces catch light
          and the greige jacket reads as brightly as the light rig allows. */}
      <directionalLight position={[0, 1, 7]} intensity={0.9} color="#ffffff" />
      <group ref={root} visible={false}>
        {/* identity wrapper; the state machine's in-place lock + framing */}
        <group ref={inPlace}>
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
      </group>
    </>
  );
}

// This module loads near the viewport. Parse the prefetched asset while the
// canvas initializes so a fast connection does not wait on a second stage.
useGLTF.preload(MASCOT_MODEL_URL, false, false);
