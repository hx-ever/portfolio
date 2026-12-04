import * as THREE from "three";
import { SAFE_BOUNDS } from "@/m7/config";
import type { SceneRect } from "../guestbookLayout";

const IDLE_EXTENTS = { halfWidth: 0.51, halfDepth: 0.40 };
// Retain the original framing clearance so the idle model keeps its size
// across viewport sizes. Guestbook notes reserve the smaller idle footprint.
const FRAMING_EXTENTS = { halfWidth: 1.05, halfDepth: 1.02 };
const TOP = SAFE_BOUNDS.peakLocal + 0.05;
const BOTTOM = SAFE_BOUNDS.feetLocal - 0.05;
const PADDING = 6;
const stagePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

function projectMascotBounds(
  camera: THREE.Camera,
  viewport: SceneRect,
  position: THREE.Vector3,
  scale: number,
  { halfWidth, halfDepth }: typeof IDLE_EXTENTS,
): SceneRect {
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
  controls?: Element | null,
  cta?: Element | null,
  feedback?: Element | null,
) {
  const stageBox = stage.getBoundingClientRect();
  if (!size.width || !size.height) return null;

  // The canvas fills the stage. Use the renderer's camera size so a resize
  // cannot mix the new projection with the previous canvas DOM dimensions.
  const viewport: SceneRect = { x: 0, y: 0, width: size.width, height: size.height };
  const style = getComputedStyle(stage);
  const stacked = style.getPropertyValue("--hero-stacked").trim() === "1";
  const phoneCover = style.getPropertyValue("--cover-phone").trim() === "1";
  const artBox = phoneCover ? stage.querySelector("[data-cover-art]")?.getBoundingClientRect() : null;
  const compactLong = stage.dataset.guestbookCompactLong === "true" && stageBox.width <= 520 && stageBox.height > stageBox.width;
  const copyBox = copy?.getBoundingClientRect();
  const resolvedControls = controls ?? stage.querySelector("[data-landing-controls]");
  const openStage = copy === null || resolvedControls !== null;
  const resolvedCta = cta ?? stage.querySelector("[data-landing-cta]");
  const resolvedDock = dock ?? stage.querySelector("[data-landing-dock], [data-hero-dock]");
  const resolvedFeedback = feedback ?? stage.querySelector('#guestbook-feedback, [role="status"]');
  const controlsBox = resolvedControls?.getBoundingClientRect();
  const controlsBottom =
    controlsBox && controlsBox.width > 0 && controlsBox.height > 0
      ? controlsBox.bottom - stageBox.top
      : 0;
  const navBox = nav?.getBoundingClientRect();
  const navBottom =
    !openStage && navBox && navBox.width > 0 && navBox.height > 0
      ? navBox.bottom - stageBox.top
      : 0;
  // In the landing mask the composer remains an obstacle above the keyboard.
  const keyboardInset = !openStage && resolvedDock ? Number.parseFloat(getComputedStyle(resolvedDock).getPropertyValue("--keyboard-inset")) || 0 : 0;
  const dockBox = resolvedDock?.getBoundingClientRect();
  const dockTop =
    dockBox && dockBox.width > 0 && dockBox.height > 0
      ? dockBox.top - stageBox.top + keyboardInset
      : stageBox.height - (openStage ? 156 : 90) + keyboardInset;
  const ctaHidden = resolvedCta ? getComputedStyle(resolvedCta).visibility === "hidden" : false;
  const ctaBox = ctaHidden ? undefined : resolvedCta?.getBoundingClientRect();
  const ctaTop =
    ctaBox && ctaBox.width > 0 && ctaBox.height > 0
      ? ctaBox.top - stageBox.top
      : stageBox.height;
  const feedbackBox = resolvedFeedback?.getBoundingClientRect();
  const feedbackTop =
    feedbackBox && feedbackBox.width > 0 && feedbackBox.height > 0
      ? feedbackBox.top - stageBox.top
      : stageBox.height;
  const top = artBox ? artBox.top - stageBox.top + 6 : openStage
    ? Math.max(
        controlsBottom > 0 ? controlsBottom + 12 : 44,
        SAFE_BOUNDS.navMarginPx + 16,
        stacked && copyBox ? copyBox.bottom - stageBox.top + 10 : 0,
      )
    : Math.max(
        navBottom + SAFE_BOUNDS.navMarginPx,
        stacked && copyBox ? copyBox.bottom - stageBox.top + 10 : 0,
      );
  const bottom = artBox ? artBox.bottom - stageBox.top - 6 : openStage
    ? Math.min(ctaTop - 18, feedbackTop - 10, dockTop - 18, stageBox.height - SAFE_BOUNDS.bottomMarginPx)
    : Math.min(dockTop - 8, ctaTop - 8, stageBox.height - SAFE_BOUNDS.bottomMarginPx);
  const sideInset = Math.round(stageBox.width * 0.22);
  const left = artBox
    ? artBox.left - stageBox.left
    : compactLong
    ? Math.round(stageBox.width * 0.62)
    : stacked
      ? 12
      : openStage && !copyBox
        ? sideInset
        : Math.max(stageBox.width * 0.51, (copyBox?.right ?? stageBox.left) - stageBox.left + 16);
  const right = artBox
    ? artBox.right - stageBox.left
    : compactLong
    ? stageBox.width - 8
    : stacked
      ? stageBox.width - 12
      : openStage && !copyBox
        ? stageBox.width - sideInset
        : stageBox.width - Math.min(72, stageBox.width * 0.06);
  if (bottom - top < 2 * PADDING || right - left < 2 * PADDING) return null;

  camera.updateMatrixWorld();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const centerY = !artBox && openStage && !stacked
    ? top + (bottom - top) * 0.485
    : (top + bottom) / 2;
  const worldAt = (x: number, y: number) => {
    ndc.set(2 * (x - viewport.x) / viewport.width - 1, 1 - 2 * (y - viewport.y) / viewport.height);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(stagePlane, new THREE.Vector3());
  };
  const center = worldAt((left + right) / 2, centerY);
  if (!center) return null;

  const position = center.clone();
  const verticalCenter = (TOP + BOTTOM) / 2;
  // The phone frame and narrow note lane only need clearance for the idle pose.
  const framingExtents = artBox || compactLong ? IDLE_EXTENTS : FRAMING_EXTENTS;
  let low = 0;
  let high = stacked ? 0.68 : 0.85;
  for (let step = 0; step < 10; step++) {
    const scale = (low + high) / 2;
    position.y = center.y - verticalCenter * scale;
    const bounds = projectMascotBounds(camera, viewport, position, scale, framingExtents);
    if (bounds.x >= left && bounds.x + bounds.width <= right &&
        bounds.y >= top && bounds.y + bounds.height <= bottom) {
      low = scale;
    } else {
      high = scale;
    }
  }
  if (low === 0) return null;

  position.y = center.y - verticalCenter * low;
  return {
    position,
    scale: low,
    bounds: projectMascotBounds(camera, viewport, position, low, IDLE_EXTENTS),
  };
}
