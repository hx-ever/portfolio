"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import { ParticlePhysicsEngine } from "./particlePhysics";
import styles from "./LogoParticleIntro.module.css";

export interface LogoParticleIntroProps {
  fading: boolean;
  onReady?: () => void;
  onComplete?: () => void;
  onError?: () => void;
  onInteract?: () => void;
}

// --- Model & Sampling Config (tuned to hx-studio-symbol.glb) ---
const DOT_COUNT = 26000;
const CANDIDATE_COUNT = DOT_COUNT * 5; // 130,000
const MODEL_URL = "/hx-studio-symbol.glb";
const PIVOT_Y = -0.15;
const DOT_SIZE = 20;

const ASSEMBLE_DURATION_S = 2.6;
const SHINE_START_S = 2.34;
const SHINE_END_S = 4.54;
const COMPLETE_NOMINAL_S = 3.8;
const COMPLETE_MIN_S = 3.55;
const INTERACT_EXTEND_S = 1.8;
const MAX_INTERACTIVE_S = 12.0;
const FADE_DURATION_S = 0.85;
const DIAG_THROTTLE_MS = 95;
const INTERACT_NOTIFY_THROTTLE_MS = 150;

const MODEL_CONFIG = {
  targetHeight: 2.895,
  explicitScale: 2.9,
  rotationEuler: [0, 0, 0] as const,
  offset: [0, PIVOT_Y, 0] as const,
  voxelSize: 0.0335,
  shadeR: 0.0457,
};

interface SampledSymbolData {
  positions: Float32Array;
  normals: Float32Array;
  aRand: Float32Array;
  aShade: Float32Array;
  aAccent: Float32Array;
  minX: number;
  maxX: number;
}

function computeSurfaceArea(geometry: THREE.BufferGeometry): number {
  const pos = geometry.attributes.position;
  if (!pos) return 0;
  const idx = geometry.index;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let area = 0;

  if (idx) {
    const arr = idx.array;
    for (let i = 0; i < arr.length; i += 3) {
      a.fromBufferAttribute(pos, arr[i]);
      b.fromBufferAttribute(pos, arr[i + 1]);
      c.fromBufferAttribute(pos, arr[i + 2]);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      cross.crossVectors(ab, ac);
      area += 0.5 * cross.length();
    }
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      cross.crossVectors(ab, ac);
      area += 0.5 * cross.length();
    }
  }
  return area;
}

async function fetchGLB(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!res.body || !res.body.getReader) {
    return await res.arrayBuffer();
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  }
  const buffer = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return buffer.buffer;
}

function parseGLB(buffer: ArrayBuffer): Promise<GLTF> {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(buffer, "", resolve, reject);
  });
}

function sampleSymbolDots(gltfScene: THREE.Group): SampledSymbolData {
  gltfScene.updateMatrixWorld(true);

  const rawMeshes: Array<{ geom: THREE.BufferGeometry }> = [];
  const worldBox = new THREE.Box3();

  gltfScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry?.attributes.position) return;
    const geom = obj.geometry.clone();
    geom.applyMatrix4(obj.matrixWorld);
    if (!geom.attributes.normal) {
      geom.computeVertexNormals();
    }
    geom.computeBoundingBox();
    if (geom.boundingBox) {
      worldBox.union(geom.boundingBox);
    }
    rawMeshes.push({ geom });
  });

  if (rawMeshes.length === 0) {
    throw new Error("No meshes found in GLB");
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  worldBox.getCenter(center);
  worldBox.getSize(size);

  const scale =
    MODEL_CONFIG.explicitScale !== null
      ? MODEL_CONFIG.explicitScale
      : MODEL_CONFIG.targetHeight / Math.max(size.y, 1e-4);

  const rotMatrix = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(
      MODEL_CONFIG.rotationEuler[0],
      MODEL_CONFIG.rotationEuler[1],
      MODEL_CONFIG.rotationEuler[2],
      "XYZ",
    ),
  );

  const normMatrix = new THREE.Matrix4()
    .makeTranslation(MODEL_CONFIG.offset[0], MODEL_CONFIG.offset[1], MODEL_CONFIG.offset[2])
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(rotMatrix)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));

  let totalArea = 0;
  const parts: Array<{ geom: THREE.BufferGeometry; area: number }> = [];
  for (const item of rawMeshes) {
    item.geom.applyMatrix4(normMatrix);
    if (!item.geom.attributes.normal) {
      item.geom.computeVertexNormals();
    }
    const area = computeSurfaceArea(item.geom);
    if (area <= 0) {
      item.geom.dispose();
      continue;
    }
    totalArea += area;
    parts.push({ geom: item.geom, area });
  }

  if (parts.length === 0 || totalArea <= 0) {
    throw new Error("Zero surface area in GLB meshes");
  }

  // Allocate CANDIDATE_COUNT proportionally to surface area
  const counts = parts.map((p) => Math.floor((p.area / totalArea) * CANDIDATE_COUNT));
  const allocated = counts.reduce((a, b) => a + b, 0);
  let rem = CANDIDATE_COUNT - allocated;
  for (let i = 0; rem > 0; i = (i + 1) % counts.length, rem--) {
    counts[i]++;
  }

  const candPos = new Float32Array(CANDIDATE_COUNT * 3);
  const candNorm = new Float32Array(CANDIDATE_COUNT * 3);
  const candAccent = new Float32Array(CANDIDATE_COUNT);
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();

  let cursor = 0;
  for (let p = 0; p < parts.length; p++) {
    const part = parts[p];
    const n = counts[p];
    if (n <= 0) {
      part.geom.dispose();
      continue;
    }
    const dummyMesh = new THREE.Mesh(part.geom);
    const sampler = new MeshSurfaceSampler(dummyMesh).build();
    for (let i = 0; i < n; i++) {
      sampler.sample(tmpPos, tmpNorm);
      tmpNorm.normalize();
      const idx3 = cursor * 3;
      candPos[idx3] = tmpPos.x;
      candPos[idx3 + 1] = tmpPos.y;
      candPos[idx3 + 2] = tmpPos.z;
      candNorm[idx3] = tmpNorm.x;
      candNorm[idx3 + 1] = tmpNorm.y;
      candNorm[idx3 + 2] = tmpNorm.z;
      // Highlight front bevels (z_world > 0.162 and 0.05 <= nz <= 0.95) for cobalt glint & sheen
      const isFrontBevel = tmpPos.z > 0.162 && tmpNorm.z >= 0.05 && tmpNorm.z <= 0.95;
      const isEdgeBevel = tmpPos.z > 0.0 && tmpNorm.z >= 0.05 && tmpNorm.z <= 0.95;
      candAccent[cursor] = isFrontBevel ? 0.9 : isEdgeBevel ? 0.45 : 0.0;
      cursor++;
    }
    part.geom.dispose();
  }

  // --- Voxel Thinning ---
  const voxelSize = MODEL_CONFIG.voxelSize;
  const invVoxel = 1.0 / voxelSize;
  const voxelBuckets = new Map<number, number[]>();

  for (let i = 0; i < CANDIDATE_COUNT; i++) {
    const i3 = i * 3;
    const vx = Math.floor(candPos[i3] * invVoxel) + 512;
    const vy = Math.floor(candPos[i3 + 1] * invVoxel) + 512;
    const vz = Math.floor(candPos[i3 + 2] * invVoxel) + 512;
    const key = vx + vy * 1024 + vz * 1048576;
    let bucket = voxelBuckets.get(key);
    if (!bucket) {
      bucket = [];
      voxelBuckets.set(key, bucket);
    }
    bucket.push(i);
  }

  const targetKept = Math.ceil(1.8 * DOT_COUNT);
  const bucketList = Array.from(voxelBuckets.values());
  let maxBucket = 0;
  for (let i = 0; i < bucketList.length; i++) {
    if (bucketList[i].length > maxBucket) maxBucket = bucketList[i].length;
  }

  let lo = 1;
  let hi = Math.max(1, maxBucket);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    let sum = 0;
    for (let i = 0; i < bucketList.length; i++) {
      const len = bucketList[i].length;
      sum += len < mid ? len : mid;
    }
    if (sum >= targetKept) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  const cap = lo;

  const kept: number[] = [];
  for (let b = 0; b < bucketList.length; b++) {
    const bucket = bucketList[b];
    const len = bucket.length;
    if (len <= cap) {
      for (let j = 0; j < len; j++) kept.push(bucket[j]);
    } else {
      // Partial Fisher-Yates to keep cap random elements
      for (let j = 0; j < cap; j++) {
        const swapIdx = j + Math.floor(Math.random() * (len - j));
        const tmp = bucket[j];
        bucket[j] = bucket[swapIdx];
        bucket[swapIdx] = tmp;
        kept.push(bucket[j]);
      }
    }
  }

  // Shuffle kept indices
  for (let i = kept.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = kept[i];
    kept[i] = kept[j];
    kept[j] = tmp;
  }

  const chosen = new Int32Array(DOT_COUNT);
  const take = Math.min(DOT_COUNT, kept.length);
  for (let i = 0; i < take; i++) chosen[i] = kept[i];
  for (let i = take; i < DOT_COUNT; i++) {
    chosen[i] = Math.floor(Math.random() * CANDIDATE_COUNT);
  }

  // Back-to-front Z-sort once at geometry creation time (stationary logo, camera on +Z)
  chosen.sort((a, b) => candPos[a * 3 + 2] - candPos[b * 3 + 2]);

  // --- Depth Shading (aShade: ridge, thin) via spatial hash on first half of candidates ---
  const R = MODEL_CONFIG.shadeR;
  const R2 = R * R;
  const invR = 1.0 / R;
  const halfCount = Math.floor(CANDIDATE_COUNT / 2);

  const gridHead = new Map<number, number>();
  const gridNext = new Int32Array(halfCount);
  gridNext.fill(-1);

  for (let i = 0; i < halfCount; i++) {
    const i3 = i * 3;
    const gx = Math.floor(candPos[i3] * invR) + 512;
    const gy = Math.floor(candPos[i3 + 1] * invR) + 512;
    const gz = Math.floor(candPos[i3 + 2] * invR) + 512;
    const key = gx + gy * 1024 + gz * 1048576;
    const prev = gridHead.get(key);
    gridNext[i] = prev === undefined ? -1 : prev;
    gridHead.set(key, i);
  }

  const positions = new Float32Array(DOT_COUNT * 3);
  const normals = new Float32Array(DOT_COUNT * 3);
  const aRand = new Float32Array(DOT_COUNT);
  const aAccent = new Float32Array(DOT_COUNT);
  const rawRidge = new Float32Array(DOT_COUNT);
  const absRidge = new Float32Array(DOT_COUNT);
  const neighborCounts = new Float32Array(DOT_COUNT);

  let minX = Infinity;
  let maxX = -Infinity;

  for (let i = 0; i < DOT_COUNT; i++) {
    const ci = chosen[i];
    const ci3 = ci * 3;
    const i3 = i * 3;

    const px = candPos[ci3];
    const py = candPos[ci3 + 1];
    const pz = candPos[ci3 + 2];
    const nx = candNorm[ci3];
    const ny = candNorm[ci3 + 1];
    const nz = candNorm[ci3 + 2];

    positions[i3] = px;
    positions[i3 + 1] = py;
    positions[i3 + 2] = pz;
    normals[i3] = nx;
    normals[i3 + 1] = ny;
    normals[i3 + 2] = nz;
    aRand[i] = Math.random();
    aAccent[i] = candAccent[ci];

    if (px < minX) minX = px;
    if (px > maxX) maxX = px;

    const gx = Math.floor(px * invR) + 512;
    const gy = Math.floor(py * invR) + 512;
    const gz = Math.floor(pz * invR) + 512;

    let ox = 0;
    let oy = 0;
    let oz = 0;
    let cnt = 0;

    for (let dx = -1; dx <= 1; dx++) {
      const kx = gx + dx;
      for (let dy = -1; dy <= 1; dy++) {
        const kxy = kx + (gy + dy) * 1024;
        for (let dz = -1; dz <= 1; dz++) {
          const key = kxy + (gz + dz) * 1048576;
          let idx = gridHead.get(key);
          while (idx !== undefined && idx !== -1) {
            const q3 = idx * 3;
            const ddx = candPos[q3] - px;
            const ddy = candPos[q3 + 1] - py;
            const ddz = candPos[q3 + 2] - pz;
            const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
            if (d2 <= R2 && d2 > 1e-10) {
              ox += ddx;
              oy += ddy;
              oz += ddz;
              cnt++;
            }
            idx = gridNext[idx];
          }
        }
      }
    }

    neighborCounts[i] = cnt;
    if (cnt > 0) {
      const invC = 1.0 / cnt;
      const rVal = -((ox * invC) * nx + (oy * invC) * ny + (oz * invC) * nz) * invR;
      rawRidge[i] = rVal;
      absRidge[i] = Math.abs(rVal);
    } else {
      rawRidge[i] = 0;
      absRidge[i] = 0;
    }
  }

  const sortedAbsRidge = absRidge.slice().sort();
  const p90 = Math.max(sortedAbsRidge[Math.floor(DOT_COUNT * 0.9)], 1e-4);

  const sortedCounts = neighborCounts.slice().sort();
  const medianCount = Math.max(sortedCounts[Math.floor(DOT_COUNT * 0.5)], 1);
  const thinDenom = 0.55 * medianCount;

  const aShade = new Float32Array(DOT_COUNT * 2);
  for (let i = 0; i < DOT_COUNT; i++) {
    const ridge = Math.max(-1, Math.min(1, rawRidge[i] / p90));
    const thin = Math.max(0, Math.min(1, 1 - neighborCounts[i] / thinDenom));
    aShade[i * 2] = ridge;
    aShade[i * 2 + 1] = thin;
  }

  return { positions, normals, aRand, aShade, aAccent, minX, maxX };
}

// --- Shaders ---
const symbolVertexShader = /* glsl */ `
  attribute float aRand;
  attribute vec2 aShade;
  attribute float aAccent;
  attribute vec3 aOffset;

  uniform float uTime;
  uniform float uAssemble;
  uniform float uSize;
  uniform float uGlint;
  uniform float uShine;
  uniform vec2 uHead;
  uniform vec3 uLight;

  varying float vBright;
  varying float vAlpha;
  varying float vShine;
  varying float vGlint;
  varying float vAccent;
  varying float vLit;
  varying float vEnergy;

  mat3 rotY(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat3(
      c, 0.0, s,
      0.0, 1.0, 0.0,
      -s, 0.0, c
    );
  }

  mat3 rotX(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat3(
      1.0, 0.0, 0.0,
      0.0, c, -s,
      0.0, s, c
    );
  }

  void main() {
    const vec3 PIVOT = vec3(0.0, -0.15, 0.0);

    mat3 headRot = rotY(uHead.x) * rotX(uHead.y);
    vec3 turnedPos = headRot * (position - PIVOT) + PIVOT;
    vec3 turnedNorm = normalize(headRot * normal);

    // Subtle living breath
    vec3 homePos = turnedPos + turnedNorm * (sin(uTime * 1.4 + aRand * 60.0) * 0.006);

    // Deterministic per-dot hashes for 3D scatter & arc
    float r2 = fract(sin(aRand * 91.7) * 43758.5453);
    float r3 = fract(sin(aRand * 217.3 + 13.7) * 28461.9123);
    float r4 = fract(sin(aRand * 419.1 + 7.3) * 19532.4719);

    float t = clamp((uAssemble - aRand * 0.45) / 0.55, 0.0, 1.0);
    float e = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(max(0.0, -2.0 * t + 2.0), 3.0) * 0.5;

    // Wide 3D scatter cloud -> converges into logo
    float theta = aRand * 6.28318530718;
    float cosPhi = 2.0 * r3 - 1.0;
    float sinPhi = sqrt(max(0.0, 1.0 - cosPhi * cosPhi));
    float rad = mix(2.0, 5.8, pow(r4, 0.72));
    vec3 scatterPos = PIVOT + vec3(
      sinPhi * cos(theta) * rad * 1.35,
      cosPhi * rad * 0.92,
      sinPhi * sin(theta) * rad * 0.85 - 0.5
    );

    vec3 arc = vec3(
      sin(aRand * 40.0 + uTime * 0.3),
      cos(aRand * 31.0),
      0.9 + r2 * 1.4
    ) * sin(e * 3.14159265) * 0.45;

    vec3 worldPos = mix(scatterPos, homePos, e) + arc + aOffset * mix(0.35, 1.0, e);

    // Interactive magnetic cursor light + soft key + rim (calibrated for #eff4ff light backdrop)
    vec3 toLight = uLight - worldPos;
    float distL = length(toLight);
    vec3 L = toLight / max(distL, 0.0001);
    float facing = dot(turnedNorm, L);
    float lit = max(0.0, facing) / (1.0 + distL * distL * 0.24);

    vec3 keyDir = normalize(vec3(-0.6, 0.7, 0.8));
    float key = max(0.0, dot(turnedNorm, keyDir));

    vec3 viewDir = normalize(cameraPosition - worldPos);
    float rim = pow(max(0.0, 1.0 - clamp(dot(turnedNorm, viewDir), 0.0, 1.0)), 2.5);

    float baseLight = 0.76 + key * 0.28 + rim * 0.12;
    float shadowWrap = mix(0.86, 1.0, smoothstep(-0.35, 0.25, facing));
    float brightness = baseLight * shadowWrap + lit * 0.42;

    // Subtle ridge / thin depth modulation
    float ridge = aShade.x;
    float thin = aShade.y;
    brightness *= (1.0 + ridge * 0.12) * (1.0 + thin * 0.06);

    // Subtle per-dot anodized grain variation
    brightness *= (0.90 + r2 * 0.20);

    // Periodic cobalt glint sweep across symbol edges & ridges
    float glintBand = smoothstep(0.09, 0.0, abs(position.x - uGlint));
    float glintMask = clamp(0.35 + max(0.0, ridge) * 0.65 + aAccent * 0.5, 0.0, 1.0);
    float glint = glintBand * glintMask * e;
    brightness += glint * 0.28;

    // Post-assembly diagonal metallic shine sweep
    float band = turnedPos.y - turnedPos.x * 0.5 - uShine;
    float shine = exp(-band * band * 4.0) * e;
    brightness += shine * 0.36;

    float viewFacing = abs(dot(turnedNorm, viewDir));
    float dotAlpha = mix(0.45, 0.92, r2);
    float edgeFactor = mix(0.58, 1.0, smoothstep(0.0, 0.65, viewFacing));
    dotAlpha *= edgeFactor;

    float energy = clamp(length(aOffset) * 2.8, 0.0, 1.0);

    vBright = brightness;
    vAlpha = dotAlpha * mix(0.45, 1.0, e);
    vShine = shine;
    vGlint = glint;
    vAccent = aAccent * 0.24 + max(0.0, ridge) * 0.08;
    vLit = clamp(lit * 1.25, 0.0, 1.0);
    vEnergy = energy;

    vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = uSize * (0.52 + r2 * r2 * 1.15) * (1.0 + shine * 0.22 + energy * 0.16) / max(-mvPosition.z, 0.1);
  }
`;

const symbolFragmentShader = /* glsl */ `
  uniform vec3 uInk;
  uniform vec3 uBlue;
  uniform vec3 uCream;
  uniform float uFade;

  varying float vBright;
  varying float vAlpha;
  varying float vShine;
  varying float vGlint;
  varying float vAccent;
  varying float vLit;
  varying float vEnergy;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv);
    if (r > 0.5) discard;

    float disc = smoothstep(0.5, 0.10, r);
    float alpha = disc * vAlpha * uFade;
    if (alpha < 0.004) discard;

    vec3 col = uInk;
    col = mix(col, uBlue, clamp(vAccent + vGlint * 0.55 + vEnergy * 0.58, 0.0, 0.86));
    col = mix(col, uCream, clamp(vLit * 0.34 + vShine * 0.48 + vEnergy * 0.26, 0.0, 0.78));
    col *= clamp(vBright, 0.58, 1.38);

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), alpha);
    #include <colorspace_fragment>
  }
`;

const haloVertexShader = /* glsl */ `
  uniform vec3 uRingPos;
  uniform float uDpr;
  uniform float uOn;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(uRingPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = 180.0 * uDpr * (0.75 + 0.25 * uOn) / max(-mvPosition.z, 0.1);
  }
`;

const haloFragmentShader = /* glsl */ `
  uniform vec3 uRingColor;
  uniform float uOn;
  uniform float uFade;

  void main() {
    float r = 2.0 * length(gl_PointCoord - 0.5);
    if (r > 1.0) discard;

    float centerDot = smoothstep(0.13, 0.04, r) * 0.42;
    float ringDist = abs(r - 0.66);
    float ring = exp(-ringDist * ringDist * 85.0) * 0.34;
    float aura = exp(-4.2 * r * r) * 0.10;
    float alpha = (centerDot + ring + aura) * uOn * uFade;
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(uRingColor, alpha);
    #include <colorspace_fragment>
  }
`;

export default function LogoParticleIntro({
  fading,
  onReady,
  onComplete,
  onError,
  onInteract,
}: LogoParticleIntroProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fadingRef = useRef(fading);
  const fadeStartNowRef = useRef<number | null>(null);
  const onReadyRef = useRef(onReady);
  const onCompleteRef = useRef(onComplete);
  const onErrorRef = useRef(onError);
  const onInteractRef = useRef(onInteract);

  useEffect(() => {
    fadingRef.current = fading;
    if (fading) {
      if (fadeStartNowRef.current === null) {
        fadeStartNowRef.current = performance.now();
      }
    } else {
      fadeStartNowRef.current = null;
    }
  }, [fading]);

  useEffect(() => {
    onReadyRef.current = onReady;
    onCompleteRef.current = onComplete;
    onErrorRef.current = onError;
    onInteractRef.current = onInteract;
  }, [onReady, onComplete, onError, onInteract]);

  useEffect(() => {
    const rootEl = rootRef.current;
    const stageEl = stageRef.current;
    if (!rootEl || !stageEl) return;

    let disposed = false;
    let readyCalled = false;
    let completeCalled = false;
    let errorCalled = false;
    let rafId = 0;
    let touchIdleTimer: number | undefined;
    let reducedCompleteTimer: number | undefined;

    let renderer: THREE.WebGLRenderer | null = null;
    let symbolGeom: THREE.BufferGeometry | null = null;
    let symbolMat: THREE.ShaderMaterial | null = null;
    let haloGeom: THREE.BufferGeometry | null = null;
    let haloMat: THREE.ShaderMaterial | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let onResize: (() => void) | null = null;
    let onPointerMove: ((e: PointerEvent) => void) | null = null;
    let onPointerDown: ((e: PointerEvent) => void) | null = null;
    let onPointerLeave: (() => void) | null = null;
    let onContextLost: ((e: Event) => void) | null = null;

    const abortController = new AbortController();
    const mountStartNow = performance.now();

    const emitReady = () => {
      if (disposed || readyCalled) return;
      readyCalled = true;
      onReadyRef.current?.();
    };

    const emitComplete = () => {
      if (disposed || completeCalled) return;
      completeCalled = true;
      onCompleteRef.current?.();
    };

    const emitError = () => {
      if (disposed || errorCalled) return;
      errorCalled = true;
      onErrorRef.current?.();
    };

    const reducedMotion = prefersReducedMotion();

    async function init() {
      if (!rootEl || !stageEl) return;

      try {
        const buffer = await fetchGLB(MODEL_URL, abortController.signal);
        if (disposed) return;

        const gltf = await parseGLB(buffer);
        if (disposed) return;

        const data = sampleSymbolDots(gltf.scene);
        if (disposed) return;

        const loadSeconds = Math.max(0, (performance.now() - mountStartNow) / 1000);
        const baseTargetS = Math.max(
          COMPLETE_MIN_S,
          COMPLETE_NOMINAL_S - Math.max(0, loadSeconds - 0.3),
        );

        // --- WebGL Renderer & Camera ---
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        renderer = new THREE.WebGLRenderer({
          antialias: false,
          alpha: true,
          powerPreference: "high-performance",
        });

        const gl = renderer.getContext();
        if (!gl) {
          throw new Error("WebGL context unavailable");
        }

        renderer.setPixelRatio(dpr);
        renderer.setClearColor(0xeff4ff, 0);

        onContextLost = (event: Event) => {
          event.preventDefault();
          emitError();
        };
        renderer.domElement.addEventListener("webglcontextlost", onContextLost, false);
        stageEl.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
        const target = new THREE.Vector3(0, PIVOT_Y, 0);
        const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(15));

        const resize = () => {
          if (!renderer || disposed) return;
          const w = stageEl.clientWidth || window.innerWidth;
          const h = stageEl.clientHeight || window.innerHeight;
          const aspect = w / Math.max(h, 1);
          const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
          renderer.setPixelRatio(nextDpr);
          renderer.setSize(w, h, false);
          camera.aspect = aspect;
          camera.updateProjectionMatrix();
          const dist = Math.max(2.35 / tanHalfFov, 1.7 / (tanHalfFov * aspect));
          camera.position.set(0, PIVOT_Y, dist);
          camera.lookAt(target);
          if (symbolMat) {
            symbolMat.uniforms.uSize.value = DOT_SIZE * nextDpr;
          }
          if (haloMat) {
            haloMat.uniforms.uDpr.value = nextDpr;
          }
        };

        // --- 1. Symbol Points (26,000 dots) + Symplectic Physics ---
        const physics = new ParticlePhysicsEngine(data.positions, data.aRand);
        const offsetAttr = new THREE.BufferAttribute(physics.offsets, 3);
        offsetAttr.setUsage(THREE.DynamicDrawUsage);

        symbolGeom = new THREE.BufferGeometry();
        symbolGeom.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
        symbolGeom.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
        symbolGeom.setAttribute("aRand", new THREE.BufferAttribute(data.aRand, 1));
        symbolGeom.setAttribute("aShade", new THREE.BufferAttribute(data.aShade, 2));
        symbolGeom.setAttribute("aAccent", new THREE.BufferAttribute(data.aAccent, 1));
        symbolGeom.setAttribute("aOffset", offsetAttr);

        const symbolUniforms = {
          uTime: { value: 0 },
          uAssemble: { value: reducedMotion ? 1 : 0 },
          uSize: { value: DOT_SIZE * dpr },
          uGlint: { value: -9 },
          uShine: { value: 99 },
          uHead: { value: new THREE.Vector2(0, 0) },
          uLight: { value: new THREE.Vector3(-1.4, 1.2, 1.6) },
          uInk: { value: new THREE.Color("#14234d") },
          uBlue: { value: new THREE.Color("#283ff4") },
          uCream: { value: new THREE.Color("#5b73ff") },
          uFade: { value: 1 },
        };

        symbolMat = new THREE.ShaderMaterial({
          uniforms: symbolUniforms,
          vertexShader: symbolVertexShader,
          fragmentShader: symbolFragmentShader,
          transparent: true,
          depthTest: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
        });

        const symbolPoints = new THREE.Points(symbolGeom, symbolMat);
        symbolPoints.frustumCulled = false;
        scene.add(symbolPoints);

        // --- 2. Magnetic-Field Cursor Halo/Ring (1 point, NormalBlending) ---
        haloGeom = new THREE.BufferGeometry();
        haloGeom.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 3));

        const haloUniforms = {
          uRingPos: { value: new THREE.Vector3(0, PIVOT_Y, 0.04) },
          uRingColor: { value: new THREE.Color("#283ff4") },
          uDpr: { value: dpr },
          uOn: { value: 0 },
          uFade: symbolUniforms.uFade,
        };

        haloMat = new THREE.ShaderMaterial({
          uniforms: haloUniforms,
          vertexShader: haloVertexShader,
          fragmentShader: haloFragmentShader,
          transparent: true,
          depthWrite: false,
          blending: THREE.NormalBlending,
        });

        const haloPoints = new THREE.Points(haloGeom, haloMat);
        haloPoints.frustumCulled = false;
        scene.add(haloPoints);

        resize();
        onResize = resize;
        window.addEventListener("resize", onResize);
        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(resize);
          resizeObserver.observe(stageEl);
        }

        // --- Pointer & Magnetic Interaction on z = 0 Logo Plane ---
        const raycaster = new THREE.Raycaster();
        const logoPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
        const pointerNdc = new THREE.Vector2();
        const rayHit = new THREE.Vector3();
        const lightTarget = new THREE.Vector3(-1.4, 1.2, 1.6);

        let pointerActive = false;
        let cursorX = 0;
        let cursorY = 0;
        let cursorVx = 0;
        let cursorVy = 0;
        let lastPointerMs = 0;

        let animStartNow: number | null = null;
        let hasInteracted = false;
        let lastInteractionElapsedS = 0;
        let lastInteractNotifyNow = -Infinity;

        const updatePointer = (clientX: number, clientY: number, isTouch: boolean) => {
          if (disposed) return;
          const rect = stageEl.getBoundingClientRect();
          const w = Math.max(rect.width || window.innerWidth, 1);
          const h = Math.max(rect.height || window.innerHeight, 1);
          pointerNdc.x = ((clientX - rect.left) / w) * 2 - 1;
          pointerNdc.y = -((clientY - rect.top) / h) * 2 + 1;

          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(logoPlane, rayHit)) {
            const nowMs = performance.now();
            if (pointerActive && lastPointerMs > 0) {
              const pDt = Math.max((nowMs - lastPointerMs) / 1000, 0.004);
              cursorVx = (rayHit.x - cursorX) / pDt;
              cursorVy = (rayHit.y - cursorY) / pDt;
            } else {
              cursorVx = 0;
              cursorVy = 0;
            }
            cursorX = rayHit.x;
            cursorY = rayHit.y;
            lastPointerMs = nowMs;

            haloUniforms.uRingPos.value.set(cursorX, cursorY, 0.04);
            lightTarget.set(cursorX, cursorY, 1.45);
          }

          pointerActive = true;

          if (!fadingRef.current) {
            const nowMs = performance.now();
            hasInteracted = true;
            lastInteractionElapsedS =
              animStartNow !== null ? Math.max(0, (nowMs - animStartNow) / 1000) : 0;
            if (nowMs - lastInteractNotifyNow >= INTERACT_NOTIFY_THROTTLE_MS) {
              lastInteractNotifyNow = nowMs;
              onInteractRef.current?.();
            }
          }

          if (reducedMotion) {
            symbolUniforms.uLight.value.copy(lightTarget);
          }

          if (isTouch) {
            if (touchIdleTimer !== undefined) {
              window.clearTimeout(touchIdleTimer);
            }
            touchIdleTimer = window.setTimeout(() => {
              pointerActive = false;
            }, 1500);
          }
        };

        onPointerMove = (e: PointerEvent) => {
          updatePointer(e.clientX, e.clientY, e.pointerType === "touch");
        };
        onPointerDown = (e: PointerEvent) => {
          updatePointer(e.clientX, e.clientY, e.pointerType === "touch");
        };
        onPointerLeave = () => {
          pointerActive = false;
          cursorVx = 0;
          cursorVy = 0;
        };

        window.addEventListener("pointermove", onPointerMove, { passive: true });
        window.addEventListener("pointerdown", onPointerDown, { passive: true });
        window.addEventListener("pointerleave", onPointerLeave);
        document.addEventListener("mouseleave", onPointerLeave);

        // --- Timeline & Render Loop ---
        const glintMinX = data.minX - 0.15;
        const glintMaxX = data.maxX + 0.15;

        let lastNow: number | null = null;
        let lastDiagNow = -Infinity;
        let lastReportedDisplaced = 0;

        if (reducedMotion) {
          reducedCompleteTimer = window.setTimeout(() => {
            emitComplete();
          }, 120);
        }

        const frame = (now: number) => {
          if (disposed || !renderer) return;

          if (animStartNow === null) {
            animStartNow = now;
          }
          if (lastNow === null) {
            lastNow = now;
          }

          const elapsed = Math.max(0, (now - animStartNow) / 1000);
          const dt = Math.min(Math.max((now - lastNow) / 1000, 0), 0.5);
          lastNow = now;

          if (!reducedMotion) {
            symbolUniforms.uTime.value = elapsed;

            // Assembly 0 -> 1 over 2.6s in wall-clock time
            const assemble = Math.min(1, elapsed / ASSEMBLE_DURATION_S);
            symbolUniforms.uAssemble.value = assemble;

            // Magnetic halo visibility (only active while pointer is active)
            const haloGoal = pointerActive ? 1 : 0;
            haloUniforms.uOn.value +=
              (haloGoal - haloUniforms.uOn.value) * (1 - Math.exp(-10 * dt));

            // Diagonal shine sweep: t = 2.34..4.54s
            if (elapsed >= SHINE_START_S && elapsed <= SHINE_END_S) {
              const s = (elapsed - SHINE_START_S) / 2.2;
              symbolUniforms.uShine.value = 2.8 - (1 - (1 - s) * (1 - s)) * 7.4;
            } else {
              symbolUniforms.uShine.value = 99;
            }

            // Periodic cobalt glint sweep: starts at t = 4.6s, repeats every 4.2s, 0.9s sweep
            if (elapsed >= 4.6) {
              const cycle = (elapsed - 4.6) % 4.2;
              if (cycle <= 0.9) {
                const g = cycle / 0.9;
                symbolUniforms.uGlint.value = glintMinX + (glintMaxX - glintMinX) * g;
              } else {
                symbolUniforms.uGlint.value = -9;
              }
            } else {
              symbolUniforms.uGlint.value = -9;
            }

            // Pointer vs idle light orbit
            if (!pointerActive) {
              lightTarget.set(
                1.9 * Math.sin(0.45 * elapsed),
                0.5 + 0.8 * Math.cos(0.33 * elapsed),
                2.6,
              );
            }

            const lightRate = 1 - Math.exp(-5 * dt);
            symbolUniforms.uLight.value.lerp(lightTarget, lightRate);

            // Symplectic Euler magnetic repulsion + damped harmonic spring restoration
            const stats = physics.step({
              dt,
              cursorActive: pointerActive,
              cursorX,
              cursorY,
              cursorZ: 0,
              cursorVx,
              cursorVy,
            });
            offsetAttr.needsUpdate = true;

            const wakeDecay = Math.exp(-12 * dt);
            cursorVx *= wakeDecay;
            cursorVy *= wakeDecay;

            const justSettled = stats.displacedCount === 0 && lastReportedDisplaced > 0;
            if (justSettled || now - lastDiagNow >= DIAG_THROTTLE_MS) {
              lastDiagNow = now;
              lastReportedDisplaced = stats.displacedCount;
              rootEl.dataset.displacedCount = String(stats.displacedCount);
              rootEl.dataset.maxOffset = stats.maxOffset.toFixed(3);
            }

            const completeDeadlineS = hasInteracted
              ? Math.min(
                  MAX_INTERACTIVE_S,
                  Math.max(baseTargetS, lastInteractionElapsedS + INTERACT_EXTEND_S),
                )
              : baseTargetS;

            if (!fadingRef.current && elapsed >= completeDeadlineS) {
              emitComplete();
            }
          }

          // Smooth wall-clock particle & halo dissolve when fading becomes true (~850ms)
          if (fadingRef.current) {
            if (fadeStartNowRef.current === null) {
              fadeStartNowRef.current = now;
            }
            const fadeElapsed = Math.max(0, (now - fadeStartNowRef.current) / 1000);
            const fadeProgress = Math.min(1, fadeElapsed / FADE_DURATION_S);
            symbolUniforms.uFade.value = Math.pow(1 - fadeProgress, 2.2);
          }

          renderer.render(scene, camera);
          emitReady();

          if (!disposed) {
            rafId = requestAnimationFrame(frame);
          }
        };

        rafId = requestAnimationFrame(frame);
      } catch (err) {
        if (disposed || abortController.signal.aborted) return;
        console.error("LogoParticleIntro failed to initialize:", err);
        emitError();
      }
    }

    void init();

    return () => {
      disposed = true;
      abortController.abort();
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      if (touchIdleTimer !== undefined) {
        window.clearTimeout(touchIdleTimer);
      }
      if (reducedCompleteTimer !== undefined) {
        window.clearTimeout(reducedCompleteTimer);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (onResize) {
        window.removeEventListener("resize", onResize);
      }
      if (onPointerMove) {
        window.removeEventListener("pointermove", onPointerMove);
      }
      if (onPointerDown) {
        window.removeEventListener("pointerdown", onPointerDown);
      }
      if (onPointerLeave) {
        window.removeEventListener("pointerleave", onPointerLeave);
        document.removeEventListener("mouseleave", onPointerLeave);
      }
      symbolGeom?.dispose();
      symbolMat?.dispose();
      haloGeom?.dispose();
      haloMat?.dispose();
      if (renderer) {
        if (onContextLost) {
          renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
        }
        renderer.dispose();
        try {
          renderer.forceContextLoss();
        } catch {
          // Context may already be lost
        }
        renderer.domElement.remove();
      }
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className={styles.root}
      data-fading={fading}
      data-dot-count={DOT_COUNT}
      data-displaced-count="0"
      data-max-offset="0.000"
      aria-hidden="true"
    >
      <div ref={stageRef} className={styles.stage} />
    </div>
  );
}
