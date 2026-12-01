import * as THREE from "three";
import { SAFE_BOUNDS, type M7State } from "@/m7/config";
import type { SceneRect } from "../guestbookLayout";

// Half-width and half-depth in the fitted model's units, padded from the
// skinned GLB clips. Keep these nested so a crossfade can reserve the larger
// of its two silhouettes until the blend finishes.
const SILHOUETTES = [
  { halfWidth: 0.51, halfDepth: 0.40 }, // Idle
  { halfWidth: 0.63, halfDepth: 0.56 }, // Sad
  { halfWidth: 0.78, halfDepth: 0.78 }, // Walk and turn
  { halfWidth: 1.00, halfDepth: 0.89 }, // Win
  { halfWidth: 1.05, halfDepth: 1.02 }, // Dance, including its scale transition
] as const;
const TOP = SAFE_BOUNDS.peakLocal + 0.05;
const BOTTOM = SAFE_BOUNDS.feetLocal - 0.05;
const PADDING = 6;
const stagePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

export const POSE_SILHOUETTE: Record<M7State, number> = {
  IDLE: 0,
  BORED: 1,
  ENTRANCE: 2,
  GREETING: 3,
  DANCE: 4,
};

export function projectMascotBounds(
  camera: THREE.Camera,
  viewport: SceneRect,
  position: THREE.Vector3,
  scale: number,
  silhouette: number,
): SceneRect {
  const { halfWidth, halfDepth } = SILHOUETTES[silhouette];
  const point = new THREE.Vector3();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const x of [-halfWidth, halfWidth]) {
    for (const y of [BOTTOM, TOP]) {
      for (const z of [-halfDepth, halfDepth]) {
        point.set(x, y, z).multiplyScalar(scale).add(position).project(camera);
        const px = viewport.x + (point.x + 1) * viewport.width / 2;
        const py = viewport.y + (1 - point.y) * viewport.height / 2;
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        minY = Math.min(minY, py);
        maxY = Math.max(maxY, py);
      }
    }
  }
  const left = Math.floor(minX - PADDING);
  const top = Math.floor(minY - PADDING);
  return {
    x: left,
    y: top,
    width: Math.ceil(maxX + PADDING) - left,
    height: Math.ceil(maxY + PADDING) - top,
  };
}

export function fitHeroFrame(
  camera: THREE.Camera,
  stage: HTMLElement,
  size: { width: number; height: number },
  copy: Element | null,
  dock: Element | null,
  nav: Element | null,
) {
  const stageBox = stage.getBoundingClientRect();
  if (!size.width || !size.height) return null;

  // The canvas fills the stage. Use the renderer's camera size so a resize
  // cannot mix the new projection with the previous canvas DOM dimensions.
  const viewport: SceneRect = { x: 0, y: 0, width: size.width, height: size.height };
  const stacked = getComputedStyle(stage).getPropertyValue("--hero-stacked").trim() === "1";
  const copyBox = copy?.getBoundingClientRect();
  const navBottom = (nav?.getBoundingClientRect().bottom ?? stageBox.top) - stageBox.top;
  // The composer rises above the on-screen keyboard. Keep hxever framed
  // against the usual dock position so typing does not shrink the model.
  const keyboardInset = dock ? Number.parseFloat(getComputedStyle(dock).getPropertyValue("--keyboard-inset")) || 0 : 0;
  const dockTop = (dock?.getBoundingClientRect().top ?? stageBox.bottom - 90) - stageBox.top + keyboardInset;
  const top = Math.max(
    navBottom + SAFE_BOUNDS.navMarginPx,
    stacked && copyBox ? copyBox.bottom - stageBox.top + 10 : 0,
  );
  const bottom = Math.min(dockTop - 8, stageBox.height - SAFE_BOUNDS.bottomMarginPx);
  const left = stacked ? 12 : Math.max(stageBox.width * 0.51, (copyBox?.right ?? stageBox.left) - stageBox.left + 16);
  const right = stageBox.width - (stacked ? 12 : Math.min(72, stageBox.width * 0.06));
  if (bottom - top < 2 * PADDING || right - left < 2 * PADDING) return null;

  camera.updateMatrixWorld();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const centerY = (top + bottom) / 2;
  const worldAt = (x: number, y: number) => {
    ndc.set(2 * (x - viewport.x) / viewport.width - 1, 1 - 2 * (y - viewport.y) / viewport.height);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(stagePlane, new THREE.Vector3());
  };
  const center = worldAt((left + right) / 2, centerY);
  const walkEdge = worldAt(stacked ? viewport.x : viewport.x + viewport.width, centerY);
  if (!center || !walkEdge) return null;

  // Fit the widest animation so placement stays safe through every pose.
  // Project all eight corners: near hands read larger under perspective.
  const position = center.clone();
  const verticalCenter = (TOP + BOTTOM) / 2;
  let low = 0;
  let high = stacked ? 0.68 : 0.85;
  for (let step = 0; step < 10; step++) {
    const scale = (low + high) / 2;
    position.y = center.y - verticalCenter * scale;
    const bounds = projectMascotBounds(camera, viewport, position, scale, POSE_SILHOUETTE.DANCE);
    if (bounds.x >= left && bounds.x + bounds.width <= right &&
        bounds.y >= top && bounds.y + bounds.height <= bottom) {
      low = scale;
    } else {
      high = scale;
    }
  }
  if (low === 0) return null;

  const walkDirection = stacked ? 1 : -1;
  position.y = center.y - verticalCenter * low;
  return {
    position,
    scale: low,
    viewport,
    walkDirection,
    walkStartX: walkEdge.x - walkDirection * 0.9 * low,
  };
}
