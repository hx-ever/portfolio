"use client";

import { useMemo, useRef, type RefObject } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import StudioLighting from "./StudioLighting";
import { studioFinish } from "./studioFinish";
import { relBox } from "./relBox";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import { useFitClamp, worstCaseHalfExtents } from "./useFitClamp";
import type { SectionPointer } from "@/lib/useSectionPointer";

const MODEL = "/auraeyez.glb";
const TARGET_WIDTH = 1.55; // world units the 80mm device face is scaled to fill

// GLB mesh names (GLTFLoader strips the dots from Blender's "Body1.008" etc.)
const KNOB_MESHES: readonly string[] = ["Body1008", "Body1009"]; // left (-x) and right (+x) knob caps
const GLASS_MESH = "Body5002"; // the OLED cover glass — the visible display area
const CAD_AMBER_MATERIAL = "Paint - Enamel Glossy (Yellow)"; // shared by knob caps + backplate
const OLED_FRAME_MATERIAL = "Plastic - Glossy (Black)"; // screen bezel
const PIR_LENS_MATERIAL = "Glass - Medium Color"; // PIR dome between the knobs
const PIR_RING_MATERIAL = "PEKK - Polyetherketoneketone Reinforced With Carbon Fib_66a7dc3"; // PIR mount ring
const BODY_MATERIAL = "ABS (White)"; // enclosure shell

const KNOB_FINISH = studioFinish("#CB965B", 0.34, 0.74, { clearcoat: 0.24, clearcoatRoughness: 0.34 });
const BEZEL_FINISH = studioFinish("#101217", 0.36, 0.06, { specularIntensity: 0.35, clearcoat: 0.06, clearcoatRoughness: 0.35 });
const DISPLAY_FINISH = studioFinish("#06080B", 0.22, 0, { specularIntensity: 0.24, clearcoat: 0.15 });
const AURA_FINISHES: Record<string, THREE.MeshStandardMaterial> = {
  [BODY_MATERIAL]: studioFinish("#A1A8B2", 0.48, 0.13, { clearcoat: 0.18, clearcoatRoughness: 0.47 }),
  [CAD_AMBER_MATERIAL]: studioFinish("#272C34", 0.43, 0.29, { clearcoat: 0.15 }),
  [OLED_FRAME_MATERIAL]: BEZEL_FINISH,
  [PIR_RING_MATERIAL]: studioFinish("#80532C", 0.34, 0.60, { clearcoat: 0.10 }),
  [PIR_LENS_MATERIAL]: studioFinish("#BCC3C6", 0.32, 0, { ior: 1.42, clearcoat: 0.20, clearcoatRoughness: 0.27 }),
  "Coating - Black Oxide": studioFinish("#191C20", 0.33, 0.68),
  "Paint - Enamel Glossy (Black)": studioFinish("#191C20", 0.33, 0.68),
};
const AUTHORED_FINISHES = new Set([KNOB_FINISH, DISPLAY_FINISH, ...Object.values(AURA_FINISHES)]);

// --- OLED screen (canvas texture) geometry, in canvas pixels ---
// Eye look & behaviour follow the FluxGarage RoboEyes library (default mood +
// "curiosity"): solid rounded-rect eyes that slide as a pair toward the gaze
// target; no pupils, no angled lids.
const TEX_W = 512;
const TEX_H = 256;
const EYE_W = 135;
const EYE_H = 155;
const EYE_GAP = 96; // half-distance between the two eye centres
const EYE_R = 41; // corner radius
const EYE_GLOW_BLUR = 22; // soft white halo around each eye (canvas shadow)
const EYE_GLOW = "rgba(255,255,255,0.55)";
const GAZE_RANGE_X = 40; // whole-eye travel toward the cursor
const GAZE_RANGE_Y = 20;
// RoboEyes curiosity: the outer eye on the side the gaze leans toward grows
// taller in proportion to the horizontal displacement (up to 1.18x at full
// lean) — the "leaning in to look" effect.
const CURIOSITY = 0.18;
const BLINK_PERIOD = 4.2; // seconds between blinks
const BLINK_DUR = 0.16; // total blink length

// --- one-time "power-on" entrance (per session, like the hero walk-in) ---
// The device never moves: it sits in place dark, a light sweep crosses the
// body revealing its true materials, the screen double-flickers and the eyes
// fade in, and the section's amber glow blooms up alongside them.
const POWER_KEY = "hx_aura_power_played"; // sessionStorage flag
const POWER_TRIGGER = 0.15; // section progress at which the sequence starts
// Timeline, seconds from trigger:
const T_SWEEP_START = 0.2; // "off" hold before anything changes
const T_SWEEP_END = 0.85; // sweep fully across the body (~0.65s)
const T_BOOT = 0.68; // screen boot — as the sweep clears the screen area
const D_BOOT = 0.37; // backlight fades in smoothly over the same window
const SCREEN_LIT = 0.22; // settled backlight level — a normally-lit panel, not a flash
const T_EYES = 0.9; // eyes fade/scale in as the flicker settles
const D_EYES = 0.35;
const T_GLOW = 1.1; // ambient bloom, overlapping the eye fade
const D_GLOW = 0.45;
const T_DONE = 1.55; // sweep start → full glow ≈ 1.35s
// Sweep front travel in world-x (device face is ~1.55 wide, centred).
const SWEEP_FROM = -1.2;
const SWEEP_TO = 1.2;

// Shared shader uniform for the sweep front's world-x. Module-level so the
// GLB's cached materials (compiled once, kept across mounts) always read the
// live value: -10 parks everything dark, 10 is fully lit/normal.
const sweepUniform = { value: 10 };

/**
 * Injects the power-on sweep into a standard/physical material (idempotent):
 * fragments left of the sweep front render at their true look, everything
 * ahead of it is dimmed to a dark-but-readable tone, and a soft warm band
 * rides the front. The dim scales the FINAL output (post-lighting), because
 * dielectric specular/env response is independent of diffuseColor — dimming
 * only the diffuse leaves the body's sheen fully bright.
 */
function injectSweep(mat: THREE.MeshStandardMaterial) {
  if (mat.userData.sweepInjected) return;
  mat.userData.sweepInjected = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSweep = sweepUniform;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vSweepX;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSweepX = (modelMatrix * vec4(position, 1.0)).x;"
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying float vSweepX;\nuniform float uSweep;"
      )
      .replace(
        "#include <dithering_fragment>",
        `#include <dithering_fragment>
        float sweepLit = smoothstep(vSweepX - 0.05, vSweepX + 0.3, uSweep);
        float sweepD = (uSweep - vSweepX) / 0.15;
        gl_FragColor.rgb = gl_FragColor.rgb * mix(0.16, 1.0, sweepLit)
          + vec3(1.0, 0.96, 0.88) * exp(-sweepD * sweepD) * 0.4;`
      );
  };
}

function powerAlreadyPlayed() {
  try {
    return sessionStorage.getItem(POWER_KEY) === "1";
  } catch {
    return false;
  }
}

function markPowerPlayed() {
  try {
    sessionStorage.setItem(POWER_KEY, "1");
  } catch {
    /* private mode — fall back to replaying, harmless */
  }
}

function easeOutCubic(p: number) {
  return 1 - Math.pow(1 - p, 3);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * The AuraEyez desk assistant — the real CAD assembly (converted GLB) with the
 * interactive layers placed on its actual parts:
 *  - a canvas-textured plane sits on the OLED cover glass, so the RoboEyes
 *    (default mood + curiosity) track the cursor while it is inside the
 *    section and ease back to centre when it leaves — perspective-correct as
 *    the device rotates;
 *  - each rotary knob cap raycasts hover and gets a soft amber halo;
 *  - on its first scroll into view each session it "powers on" in place: a
 *    light sweep reveals the body, the screen double-flickers and the eyes
 *    fade in, and the section's amber glow blooms up — no motion, only
 *    materials and light;
 *  - the whole device rotates with scroll via the shared progress prop, so
 *    these interactions layer on top of the existing scroll-scrub system.
 */
export default function AuraEyezModel({
  progress,
  pointer,
}: {
  progress: number;
  pointer?: RefObject<SectionPointer>;
}) {
  const group = useRef<THREE.Group>(null);
  const screenMat = useRef<THREE.MeshBasicMaterial>(null);
  const rings = useRef<(THREE.Mesh | null)[]>([null, null]);
  const hovered = useRef([false, false]);
  const glow = useRef([0, 0]);
  const gaze = useRef({ x: 0, y: 0 });

  // Power-on entrance state; skipped entirely when already played this session.
  const power = useRef<{ phase: "waiting" | "running" | "done"; t: number } | null>(null);
  if (power.current == null) {
    power.current = { phase: powerAlreadyPlayed() || prefersReducedMotion() ? "done" : "waiting", t: 0 };
  }
  // The section's DOM glow element is driven via a CSS variable during the
  // ambient-bloom step; resolved lazily from the canvas' ancestors.
  const sectionEl = useRef<HTMLElement | null>(null);

  const { scene } = useGLTF(MODEL, false, false);

  const gl = useThree((s) => s.gl);

  // Measure the CAD assembly once: overall fit, plus where the OLED glass and
  // the two knob caps sit — expressed in the face-to-camera frame (the device
  // face points -Y in the file; the -90° X rotation below turns it to +Z).
  const layout = useMemo(() => {
    scene.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(scene.matrixWorld).invert();

    // Only knob caps are raycastable. Finish substitutions are local to part
    // names so neighboring CAD parts sharing a material get the right finish.
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (KNOB_MESHES.includes(mesh.name)) {
        mesh.material = KNOB_FINISH;
        injectSweep(KNOB_FINISH);
        return;
      }
      mesh.raycast = () => {};
      const finish = (material: THREE.Material) => {
        const matching = mesh.name === GLASS_MESH ? DISPLAY_FINISH
          : mesh.name === "Body4002" ? BEZEL_FINISH
          : AURA_FINISHES[material.name];
        const result = matching ?? (material as THREE.MeshStandardMaterial);
        if (result.isMeshStandardMaterial) {
          injectSweep(result);
          if (!AUTHORED_FINISHES.has(result)) {
            result.metalness = 0;
            result.roughness = 0.62;
          }
        }
        return result;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(finish) : finish(mesh.material);
    });

    const device = relBox(scene, inv);
    const center = device.getCenter(new THREE.Vector3());
    const size = device.getSize(new THREE.Vector3());
    // GLB world point -> position in the rotated frame (device re-centred).
    const post = (x: number, y: number, z: number): [number, number, number] => [
      x - center.x,
      z - center.z,
      -(y - center.y),
    ];

    const glass = scene.getObjectByName(GLASS_MESH);
    const gBox = relBox(glass ?? scene, inv);
    const gCenter = gBox.getCenter(new THREE.Vector3());
    const gSize = gBox.getSize(new THREE.Vector3());

    const knobs = KNOB_MESHES.map((name) => {
      const knob = scene.getObjectByName(name);
      const box = relBox(knob ?? scene, inv);
      const c = box.getCenter(new THREE.Vector3());
      return {
        // halo sits at the knob's base, just proud of the shell face
        pos: post(c.x, box.max.y - 0.0008, c.z),
        radius: (box.max.x - box.min.x) / 2,
      };
    });

    const scale = TARGET_WIDTH / size.x;
    // Worst-case on-screen extents across the scroll-scrub yaw range, for
    // the shared fit-to-frustum clamp (chain mirrors the JSX group nesting).
    const fitHalf = worstCaseHalfExtents(
      size.clone().multiplyScalar(scale),
      (yaw) => [
        new THREE.Euler(-0.09, 0, 0),
        new THREE.Euler(0, yaw, 0),
        new THREE.Euler(-Math.PI / 2, 0, 0),
      ],
      [-26, 0, 20]
    );

    return {
      center,
      scale,
      fitHalf,
      // eye plane hovers a hair's breadth in front of the cover glass
      eye: { pos: post(gCenter.x, gBox.min.y - 0.0004, gCenter.z), w: gSize.x, h: gSize.z },
      knobs,
    };
  }, [scene]);

  const fitGroup = useFitClamp(layout.fitHalf.w, layout.fitHalf.h);

  // Soft annular glow sprite for the knob halos — transparent under the knob,
  // peaking just past its edge, fading out. Reads as light, not as a solid ring.
  const halo = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(216,158,100,0)");
    g.addColorStop(0.42, "rgba(216,158,100,0)");
    g.addColorStop(0.56, "rgba(216,158,100,0.85)");
    g.addColorStop(1, "rgba(216,158,100,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  // The OLED canvas + its texture live in a ref (mutable, render-persistent),
  // lazily created once. The Canvas only mounts in the browser (behind an
  // IntersectionObserver), so `document` is always available in this callback.
  const gfx = useRef<{
    ctx: CanvasRenderingContext2D;
    texture: THREE.CanvasTexture;
  } | null>(null);
  if (gfx.current == null) {
    const canvas = document.createElement("canvas");
    canvas.width = TEX_W;
    canvas.height = TEX_H;
    const ctx = canvas.getContext("2d")!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    gfx.current = { ctx, texture };
  }

  // Redraw the eyes onto the canvas for the given eased gaze offset + blink.
  // RoboEyes default mood: two solid rounded rects that slide as a pair toward
  // the gaze; curiosity grows only the outer eye on the lean side, from centre.
  // The canvas is transparent — the GLB's own cover glass is the display
  // background. `eyeAlpha` fades/scales the eyes in during the power-on boot;
  // `lit` is the panel backlight alpha — it fades in during boot and holds
  // at SCREEN_LIT, so the settled screen reads as a normally-lit display.
  const draw = (
    ctx: CanvasRenderingContext2D,
    texture: THREE.CanvasTexture,
    nx: number,
    ny: number,
    blink: number,
    eyeAlpha: number,
    lit: number
  ) => {
    ctx.clearRect(0, 0, TEX_W, TEX_H);
    // dark display panel — pairs with the near-black bezel so the white
    // eyes and their glow pop against the light body
    ctx.fillStyle = "#06080B";
    ctx.fillRect(0, 0, TEX_W, TEX_H);

    if (lit > 0) {
      ctx.fillStyle = `rgba(58,65,78,${lit.toFixed(3)})`;
      ctx.fillRect(0, 0, TEX_W, TEX_H);
    }

    if (eyeAlpha > 0) {
      const oy = ny * GAZE_RANGE_Y;
      const lid = 1 - blink * 0.92; // eye height factor while blinking
      const grow = easeOutCubic(eyeAlpha); // fade + scale in together

      // Pure white eyes with a soft white halo. The glow is a canvas shadow on
      // the same fill, so it moves and reshapes with each eye (gaze + curiosity).
      ctx.save();
      ctx.globalAlpha = grow;
      ctx.fillStyle = "#FFFFFF";
      ctx.shadowColor = EYE_GLOW;
      ctx.shadowBlur = EYE_GLOW_BLUR * grow;
      for (const side of [-1, 1]) {
        const cx = TEX_W / 2 + side * EYE_GAP + nx * GAZE_RANGE_X;
        const cy = TEX_H / 2 + oy;
        // lean ∈ [0,1]: how far the gaze has moved toward this eye's own side
        const lean = Math.max(0, side * nx);
        const w = EYE_W * grow;
        const h = EYE_H * (1 + CURIOSITY * lean) * lid * grow;

        roundRect(ctx, cx - w / 2, cy - h / 2, w, h, EYE_R * grow);
        ctx.fill();
      }
      ctx.restore();
    }
    texture.needsUpdate = true;
  };

  // Knob hover — R3F bubbles child-mesh hits up to the <primitive> handlers,
  // and everything except the knob caps has raycasting disabled above.
  const setKnobHover = (e: ThreeEvent<PointerEvent>, value: boolean) => {
    const i = KNOB_MESHES.indexOf(e.object.name);
    if (i === -1) return;
    if (value) e.stopPropagation();
    hovered.current[i] = value;
  };

  useFrame((state, delta) => {
    const g = gfx.current;
    if (!g) return;

    // Bind the OLED texture to the screen material once it exists.
    if (screenMat.current && screenMat.current.map !== g.texture) {
      screenMat.current.map = g.texture;
      screenMat.current.needsUpdate = true;
    }

    // Scroll-linked rotation — same lerp-toward-target pattern as the
    // siblings; the model never moves during the power-on, so this runs
    // unconditionally from the very first frame.
    if (group.current) {
      const targetY = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(-26, 20, progress));
      group.current.rotation.y = THREE.MathUtils.lerp(group.current.rotation.y, targetY, 0.08);
    }

    // Power-on sequence: off hold → light sweep → screen boot → ambient bloom.
    // Everything is driven by material/light state; position never changes.
    const pw = power.current!;
    if (sectionEl.current == null) {
      sectionEl.current = gl.domElement.closest("section");
      // Park the section's amber glow at zero until the bloom step.
      if (pw.phase !== "done") sectionEl.current?.style.setProperty("--glow-opacity", "0");
    }
    let eyeAlpha = 1;
    let lit = SCREEN_LIT;
    if (pw.phase === "waiting") {
      sweepUniform.value = -10; // whole body parked dark
      eyeAlpha = 0;
      lit = 0;
      if (progress >= POWER_TRIGGER) {
        pw.phase = "running";
        pw.t = 0;
      }
    } else if (pw.phase === "running") {
      // clamp: a resumed frameloop's first delta can span seconds — it must
      // not fast-forward (skip) the power-on timeline
      pw.t += Math.min(delta, 0.1);
      const t = pw.t;
      // light sweep front, world-x
      sweepUniform.value =
        t < T_SWEEP_START
          ? -10
          : t >= T_SWEEP_END
            ? 10
            : THREE.MathUtils.lerp(
                SWEEP_FROM,
                SWEEP_TO,
                (t - T_SWEEP_START) / (T_SWEEP_END - T_SWEEP_START)
              );
      // screen boot: the backlight fades in smoothly to its resting level
      lit = SCREEN_LIT * easeOutCubic(THREE.MathUtils.clamp((t - T_BOOT) / D_BOOT, 0, 1));
      eyeAlpha = THREE.MathUtils.clamp((t - T_EYES) / D_EYES, 0, 1);
      // ambient bloom, overlapping the eye fade
      const glow01 = THREE.MathUtils.clamp((t - T_GLOW) / D_GLOW, 0, 1);
      sectionEl.current?.style.setProperty("--glow-opacity", glow01.toFixed(3));
      if (t >= T_DONE) {
        pw.phase = "done";
        sweepUniform.value = 10;
        sectionEl.current?.style.setProperty("--glow-opacity", "1");
        markPowerPlayed();
      }
    } else {
      sweepUniform.value = 10; // steady state — fully lit
    }

    // Eyes: ease the gaze toward the cursor while inside; back to centre when out.
    const p = pointer?.current;
    const tx = p?.inside ? p.x : 0;
    const ty = p?.inside ? p.y : 0;
    gaze.current.x = THREE.MathUtils.lerp(gaze.current.x, tx, 0.12);
    gaze.current.y = THREE.MathUtils.lerp(gaze.current.y, ty, 0.12);

    // Occasional blink (triangular open→closed→open).
    const t = state.clock.elapsedTime % BLINK_PERIOD;
    const half = BLINK_DUR / 2;
    const blink = t < half ? t / half : t < BLINK_DUR ? (BLINK_DUR - t) / half : 0;

    draw(g.ctx, g.texture, gaze.current.x, gaze.current.y, blink, eyeAlpha, lit);

    // Knob halos: ~180ms ease toward hovered/rest (independent of the eyes).
    for (let i = 0; i < rings.current.length; i++) {
      glow.current[i] = THREE.MathUtils.lerp(glow.current[i], hovered.current[i] ? 1 : 0, 0.15);
      const ring = rings.current[i];
      if (!ring) continue;
      (ring.material as THREE.MeshBasicMaterial).opacity = glow.current[i] * 0.55;
      const s = 1 + glow.current[i] * 0.1;
      ring.scale.set(s, s, 1);
    }
  });

  return (
    <>
      <StudioLighting project="auraeyez" />
      {/* static tilt for depth; scroll rotation lives on the inner group */}
      <group rotation={[-0.09, 0, 0]}>
        <group ref={group}>
          <group ref={fitGroup}>
          <group scale={layout.scale}>
            {/* the CAD assembly, re-centred and rotated face-to-camera */}
            <group rotation={[-Math.PI / 2, 0, 0]}>
              <primitive
                object={scene}
                position={[-layout.center.x, -layout.center.y, -layout.center.z]}
                onPointerOver={(e: ThreeEvent<PointerEvent>) => setKnobHover(e, true)}
                onPointerOut={(e: ThreeEvent<PointerEvent>) => setKnobHover(e, false)}
              />
            </group>

            {/* OLED eyes: transparent canvas plane over the cover glass — the
                GLB's own glass is the display background (texture bound in useFrame) */}
            <mesh position={layout.eye.pos}>
              <planeGeometry args={[layout.eye.w, layout.eye.h]} />
              <meshBasicMaterial ref={screenMat} transparent depthWrite={false} toneMapped={false} />
            </mesh>

            {/* knob hover halos */}
            {layout.knobs.map((k, i) => (
              <mesh
                key={i}
                ref={(m) => {
                  rings.current[i] = m;
                }}
                position={k.pos}
              >
                {/* knob edge lands at the gradient's peak (~0.56 of half-extent) */}
                <planeGeometry args={[k.radius * 3.6, k.radius * 3.6]} />
                <meshBasicMaterial
                  map={halo}
                  transparent
                  opacity={0}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                  toneMapped={false}
                />
              </mesh>
            ))}
          </group>
          </group>
        </group>
      </group>
    </>
  );
}
