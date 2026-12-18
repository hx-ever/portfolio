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

function fitAdaptiveHeroFrame(
  camera: THREE.Camera,
  stage: HTMLElement,
  stageBox: DOMRect,
  size: { width: number; height: number },
  stacked: boolean,
  copy: Element | null,
  dock: Element | null,
  controls?: Element | null,
  cta?: Element | null,
  feedback?: Element | null,
) {
  const viewport: SceneRect = { x: 0, y: 0, width: size.width, height: size.height };
  const wide = size.width > 860 && !stacked;
  const copyBox = copy?.getBoundingClientRect();
  const resolvedControls = controls ?? stage.querySelector("[data-landing-controls]");
  const resolvedCta = cta ?? stage.querySelector("[data-landing-cta]");
  const resolvedDock = dock ?? stage.querySelector("[data-landing-dock], [data-hero-dock]");
  const resolvedFeedback = feedback ?? stage.querySelector('#guestbook-feedback, [role="status"]');

  const controlsBox = resolvedControls?.getBoundingClientRect();
  const controlsBottom =
    controlsBox && controlsBox.width > 0 && controlsBox.height > 0
      ? controlsBox.bottom - stageBox.top
      : 0;
  const dockBox = resolvedDock?.getBoundingClientRect();
  const dockTop =
    dockBox && dockBox.width > 0 && dockBox.height > 0
      ? dockBox.top - stageBox.top
      : stageBox.height - 156;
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

  const top = Math.max(
    controlsBottom > 0 ? controlsBottom + 12 : 0,
    wide ? 22 : SAFE_BOUNDS.navMarginPx,
    !wide && copyBox && copyBox.width > 0 && copyBox.height > 0
      ? copyBox.bottom - stageBox.top + 10
      : 0,
  );
  const bottom = Math.min(
    ctaTop - 16,
    feedbackTop - 10,
    dockTop - 16,
    stageBox.height - SAFE_BOUNDS.bottomMarginPx,
  );
  const sideMargin = Math.max(12, Math.round(size.width * 0.14));
  const left = wide
    ? (copyBox && copyBox.width > 0
        ? Math.max(22, copyBox.right - stageBox.left + 16)
        : Math.round(size.width * 0.45))
    : sideMargin;
  const right = wide ? size.width - 22 : size.width - sideMargin;
  if (bottom - top < 2 * PADDING || right - left < 2 * PADDING) return null;

  camera.updateMatrixWorld();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const worldAt = (x: number, y: number) => {
    ndc.set(2 * (x - viewport.x) / viewport.width - 1, 1 - 2 * (y - viewport.y) / viewport.height);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(stagePlane, new THREE.Vector3());
  };

  const desiredCenterX = wide ? size.width * 0.625 : size.width * 0.5;
  const desiredCenterY = wide ? size.height * 0.46 : (top + bottom) / 2;
  const targetPxHeight = wide
    ? Math.min(size.height * 0.62, size.width * 0.42, 740)
    : size.height <= 660 && size.width <= 860
      ? Math.min(size.height * 0.35, size.width * 0.62, 380)
      : Math.min(size.height * 0.39, size.width * 0.62, 380);

  const probeCenter = worldAt(desiredCenterX, desiredCenterY);
  if (!probeCenter) return null;

  const verticalCenter = (TOP + BOTTOM) / 2;
  const unitProbePos = probeCenter.clone();
  unitProbePos.y -= verticalCenter;
  const unitBounds = projectMascotBounds(camera, viewport, unitProbePos, 1, IDLE_EXTENTS);
  const unitW = Math.max(1, unitBounds.width - 2 * PADDING);
  const unitH = Math.max(1, unitBounds.height - 2 * PADDING);
  const targetScale = Math.min(0.95, targetPxHeight / unitH);

  const halfW = (unitW * targetScale) / 2 + PADDING;
  const halfH = (unitH * targetScale) / 2 + PADDING;
  const centerX =
    right - left >= 2 * halfW
      ? Math.min(right - halfW, Math.max(left + halfW, desiredCenterX))
      : (left + right) / 2;
  const centerY =
    bottom - top >= 2 * halfH
      ? Math.min(bottom - halfH, Math.max(top + halfH, desiredCenterY))
      : (top + bottom) / 2;

  const center = worldAt(centerX, centerY);
  if (!center) return null;

  const position = center.clone();
  const fits = (scale: number) => {
    position.y = center.y - verticalCenter * scale;
    const b = projectMascotBounds(camera, viewport, position, scale, IDLE_EXTENTS);
    return b.x >= left && b.x + b.width <= right && b.y >= top && b.y + b.height <= bottom;
  };

  let chosenScale = 0;
  if (fits(targetScale)) {
    chosenScale = targetScale;
  } else {
    let low = 0;
    let high = targetScale;
    for (let step = 0; step < 12; step++) {
      const mid = (low + high) / 2;
      if (fits(mid)) {
        low = mid;
      } else {
        high = mid;
      }
    }
    chosenScale = low;
  }
  if (chosenScale === 0) return null;

  position.y = center.y - verticalCenter * chosenScale;
  // The camera-fit box includes near-plane depth and extra padding. Expose
  // the projected centre plane to the wall, which adds its own pose envelope.
  const bounds = projectMascotBounds(camera, viewport, position, chosenScale, {
    ...IDLE_EXTENTS, halfDepth: 0,
  });
  return { position, scale: chosenScale, bounds };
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
  if (stage.dataset.wallMode === "adaptive" && !phoneCover) {
    return fitAdaptiveHeroFrame(camera, stage, stageBox, size, stacked, copy, dock, controls, cta, feedback);
  }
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
