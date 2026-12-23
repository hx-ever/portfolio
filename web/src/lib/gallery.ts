export const timings = {
  scene: 645,
  titleOut: 285,
  titleIn: 355,
  titleDelay: 245,
  detailIn: 245,
  detailDelay: 250,
  accent: 360,
  dotOn: 220,
  dotOff: 160,
} as const;

export const clamp = (x: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, x));

export function smooth(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

export interface GalleryPose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  shadow: number;
}

/**
 * Compute outer-group stage pose for normalized travel `p` in [-1, 1].
 * `p = 0` is strictly identity at rest; `+1` is above, `-1` is below.
 */
export function galleryPose(p: number, id: string, aspect = 1): GalleryPose {
  const clamped = clamp(p, -1, 1);
  const amount = Math.min(1.025, Math.sqrt(Math.max(0, aspect) / 1.06));
  const lead = id === "landrover" ? 0.54 : id === "arx" ? -0.21 : 0.14;
  return {
    x: lead * clamped * amount,
    y: clamped * (2.1 + 1.45 * clamped * clamped),
    z: -2 * clamped * clamped,
    rx: -0.41 * clamped,
    ry: 0.6 * clamped,
    rz: -0.065 * clamped,
    scale: 1 - 0.24 * clamped * clamped,
    shadow: (1 - Math.abs(clamped)) ** 4,
  };
}

export interface TransitionSample {
  out: number;
  incoming: number;
  done: boolean;
}

/**
 * Sample outgoing and incoming poses over a reversible 645ms curve.
 * Reversals pass the sampled poses back as `fromOut` and `fromIn`.
 */
export function transition(
  fromIndex: number,
  toIndex: number,
  elapsedMs: number,
  reduced = false,
  fromOut = 0,
  fromIn = -Math.sign(toIndex - fromIndex),
): TransitionSample {
  const dir = Math.sign(toIndex - fromIndex);
  if (!dir) return { out: 0, incoming: 0, done: true };
  const distance = Math.max(Math.abs(dir - fromOut), Math.abs(fromIn));
  const duration = Math.max(
    150,
    timings.scene * Math.pow(Math.min(1, distance), 0.6),
  );
  const t = reduced ? 1 : smooth(elapsedMs / duration);
  return {
    out: fromOut + (dir - fromOut) * t,
    incoming: fromIn * (1 - t),
    done: t === 1,
  };
}

export type WheelInput = Pick<
  WheelEvent,
  | "deltaMode"
  | "deltaX"
  | "deltaY"
  | "ctrlKey"
  | "metaKey"
  | "altKey"
  | "shiftKey"
  | "defaultPrevented"
>;

export interface WheelGate {
  reset(): void;
  read(e: WheelInput, now: number): -1 | 0 | 1 | null;
}

/**
 * Coalesces trackpad momentum bursts into a single step while allowing
 * immediate reversals and leaving horizontal/modifier gestures untouched.
 */
export function createWheelGate(): WheelGate {
  let last = -Infinity;
  let direction = 0;
  let distance = 0;
  let fired = false;
  return {
    reset() {
      last = -Infinity;
      direction = 0;
      distance = 0;
      fired = false;
    },
    read(e: WheelInput, now: number): -1 | 0 | 1 | null {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        !e.deltaY ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY)
      ) {
        return null;
      }
      const sign: -1 | 1 = e.deltaY > 0 ? 1 : -1;
      const pixels =
        Math.abs(e.deltaY) *
        (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? 100 : 1);
      const fresh = now - last > 175;
      last = now;
      if (fresh) {
        fired = false;
        distance = 0;
        direction = sign;
      }
      if (fired && sign === direction) {
        distance = 0;
        return 0;
      }
      if (!fired && sign !== direction) {
        distance = 0;
        direction = sign;
      }
      // A tiny opposite tail cannot unlock the current burst.
      distance += pixels;
      if (distance < 18) return 0;
      fired = true;
      direction = sign;
      distance = 0;
      return sign;
    },
  };
}

/**
 * Binds single-step wheel and keyboard navigation to a mounted gallery root.
 */
export function bindGalleryInput(
  root: HTMLElement,
  enabled: () => boolean,
  step: (direction: -1 | 1) => void,
  jump: (edge: "first" | "last") => void,
  covered: () => boolean,
): () => void {
  const gate = createWheelGate();

  function blocked(e: Event): boolean {
    const target = e.target instanceof Element ? e.target : null;
    return (
      !enabled() ||
      Boolean(
        document.querySelector(
          'dialog[open], [aria-modal="true"]:not([hidden]), :popover-open',
        ),
      ) ||
      Boolean(
        target?.closest(
          'dialog, input, select, textarea, [contenteditable], [role="slider"], [data-gallery-ignore]',
        ),
      )
    );
  }

  // Its momentum belongs to the cover, even while the cover slides away.
  function trackOpeningGesture(e: WheelEvent) {
    if (covered()) gate.read(e, performance.now());
  }

  function wheel(e: WheelEvent) {
    if (covered() || (window.visualViewport?.scale ?? 1) > 1) return;
    if (blocked(e)) {
      gate.reset();
      return;
    }
    const d = gate.read(e, performance.now());
    if (d === null) return;
    if (e.cancelable) e.preventDefault();
    if (d) step(d);
  }

  function key(e: KeyboardEvent) {
    if (
      blocked(e) ||
      e.defaultPrevented ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey
    ) {
      return;
    }
    if (
      e.target instanceof Element &&
      e.target !== document.body &&
      !root.contains(e.target)
    ) {
      return;
    }
    const prev = ["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key);
    const next = ["ArrowDown", "ArrowRight", "PageDown"].includes(e.key);
    if (!prev && !next && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    if (e.repeat) return;
    if (prev || next) step(prev ? -1 : 1);
    else jump(e.key === "Home" ? "first" : "last");
  }

  document.addEventListener("wheel", trackOpeningGesture, { passive: true });
  root.addEventListener("wheel", wheel, { passive: false });
  document.addEventListener("keydown", key);
  return () => {
    document.removeEventListener("wheel", trackOpeningGesture);
    root.removeEventListener("wheel", wheel);
    document.removeEventListener("keydown", key);
  };
}

/**
 * Resolves a single vertical touch swipe into -1 (previous), +1 (next), or 0.
 */
export function swipe(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dy) < 44 || Math.abs(dy) < Math.abs(dx) * 1.25) return 0;
  return dy < 0 ? 1 : -1;
}

export const TOUCH_SPRING_OMEGA = 14;
const RUBBER_BAND_MAX_PROGRESS = 0.24;

/**
 * Apple asymptotic rubber-band resistance for over-drag beyond a boundary.
 */
export function rubberBand(
  overDragPx: number,
  dimensionPx: number,
  c = 0.55,
): number {
  if (overDragPx === 0 || dimensionPx <= 0) return 0;
  const abs = Math.abs(overDragPx);
  return (
    (Math.sign(overDragPx) * c * abs * dimensionPx) /
    (dimensionPx + c * abs)
  );
}

/**
 * Maps vertical finger displacement (`dyPx`) into normalized page progress `u`.
 * Swiping UP (`dyPx < 0`) yields `u > 0` toward `index + 1`; DOWN yields `u < 0`.
 * Over-drag past the first or last exhibit applies asymptotic rubber-band resistance
 * capped smoothly around ±0.24.
 */
export function dragProgress(
  dyPx: number,
  dragSpanPx: number,
  atStart: boolean,
  atEnd: boolean,
): number {
  if (dyPx === 0 || dragSpanPx <= 0) return 0;
  const rawU = -dyPx / dragSpanPx;
  if ((atStart && rawU < 0) || (atEnd && rawU > 0)) {
    return rubberBand(rawU, RUBBER_BAND_MAX_PROGRESS, 0.55);
  }
  return clamp(rawU, -1, 1);
}

/**
 * Decides whether releasing a vertical touch drag commits to the neighbor exhibit
 * (`true`) or springs back to the current exhibit (`false`).
 * Callers should decay `velocityY_pxPerMs` to `0` when the last move event was
 * more than 65ms before release so drag-hold-release resolves by position only.
 */
export function resolveTouchRelease(
  u: number,
  velocityY_pxPerMs: number,
  dyPx: number,
  dragSpanPx: number,
  hasNeighbor: boolean,
): boolean {
  if (!hasNeighbor || dragSpanPx <= 0) return false;
  const dir = Math.sign(u);
  if (dir === 0) return false;
  const vU = -velocityY_pxPerMs;
  const flick =
    Math.abs(velocityY_pxPerMs) >= 0.32 &&
    Math.sign(vU) === dir &&
    Math.abs(dyPx) >= 18;
  const projected = u + (vU / dragSpanPx) * 190;
  const projectedCommit = Math.abs(projected) >= 0.36 && vU * dir > -0.25;
  return flick || projectedCommit;
}

/**
 * Evaluates a critically damped spring (`ζ = 1`) from initial offset `x0` and
 * velocity `v0` (in matching units and units/sec). Zero overshoot for calm releases
 * and C1 continuous handoff from release velocity.
 */
export function criticallyDampedSpring(
  x0: number,
  v0: number,
  omega: number,
  tSec: number,
): { x: number; v: number; done: boolean } {
  const t = Math.max(0, tSec);
  const exp = Math.exp(-omega * t);
  const c = v0 + omega * x0;
  const x = (x0 + c * t) * exp;
  const v = (v0 - omega * c * t) * exp;
  const done = Math.abs(x) < 0.002 && Math.abs(v) < 0.015;
  return { x, v, done };
}
