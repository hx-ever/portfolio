const clamp = (p: number) => Math.max(0, Math.min(1, p));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Normalized logarithmic zoom progress in [0, 1] for the viewer scale range. */
export function zoomProgress(scale: number, maximum = 6): number {
  return maximum > 1 ? clamp(Math.log(Math.max(1, scale)) / Math.log(maximum)) : 0;
}

/** Corner bracket path expanding linearly from radius 8 to 10 in a 24x24 viewBox. */
export function bracketPath(progress: number): string {
  const r = 8 + 2 * clamp(progress);
  return [1, -1]
    .flatMap((x) => [1, -1].map((y) => `M${12 + x * (r - 5)} ${12 + y * r}h${x * 5}v${-y * 5}`))
    .join(" ");
}

/**
 * Single-value rAF animation channel that retargets smoothly from its current
 * value, respects `prefers-reduced-motion: reduce` (including live changes),
 * and cancels pending frames on dispose.
 */
export function channel(initial: number, paint: (value: number) => void) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let value = initial;
  let goal = initial;
  let id = 0;

  function finish() {
    cancelAnimationFrame(id);
    value = goal;
    paint(value);
  }

  function changed() {
    if (reduce.matches) finish();
  }

  reduce.addEventListener("change", changed);
  finish();

  return {
    to(next: number, ms: number, linear = false) {
      cancelAnimationFrame(id);
      goal = next;
      if (reduce.matches || ms <= 0 || next === value) return finish();
      const from = value;
      const start = performance.now();
      function step(now: number) {
        const t = clamp((now - start) / ms);
        value = mix(from, next, linear ? t : t * t * (3 - 2 * t));
        paint(value);
        if (t < 1) id = requestAnimationFrame(step);
      }
      id = requestAnimationFrame(step);
    },
    dispose() {
      cancelAnimationFrame(id);
      reduce.removeEventListener("change", changed);
    },
  };
}

/**
 * Tracks the active `[aria-pressed="true"]` button inside `group` and positions
 * `chip` over it. Leaves `chip` hidden until the active button has non-zero
 * laid-out dimensions (e.g. while a parent `<dialog>` is not yet open).
 */
export function sideHighlight(group: HTMLElement, chip: HTMLElement) {
  function update() {
    const button = group.querySelector<HTMLElement>('button[aria-pressed="true"]');
    if (!button || button.offsetWidth === 0 || button.offsetHeight === 0) return;
    chip.style.left = `${button.offsetLeft}px`;
    chip.style.top = `${button.offsetTop}px`;
    chip.style.width = `${button.offsetWidth}px`;
    chip.style.height = `${button.offsetHeight}px`;
    chip.hidden = false;
  }

  const resize = new ResizeObserver(update);
  resize.observe(group);
  group.querySelectorAll("button").forEach((b) => resize.observe(b));
  update();

  return {
    update,
    dispose: () => resize.disconnect(),
  };
}
