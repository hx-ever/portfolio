type Point = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };
type NoteSize = { id: string; width: number; height: number };
export type SceneRect = { x: number; y: number; width: number; height: number };

export type GuestbookLayout = {
  width: number;
  height: number;
  bubbles: Map<string, Point>;
};

function margins(width: number) {
  return width <= 520 ? { edge: 8, gap: 12 } : { edge: 14, gap: 20 };
}

export function sceneHorizontalOverhead(width: number) {
  const { edge, gap } = margins(width);
  return edge + gap;
}

function noteSeed(id: string) {
  let seed = 2166136261;
  for (let i = 0; i < id.length; i++) {
    seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
  }
  return seed;
}

type GuestbookScene = {
  width: number;
  height: number;
  notes: readonly NoteSize[];
  obstacles: readonly SceneRect[];
  anchor: SceneRect | null;
  maxNotes: number;
  floor?: number;
  previous?: GuestbookLayout;
};

function toBox({ x, y, width, height }: SceneRect): Box {
  return { left: x, top: y, right: x + width, bottom: y + height };
}

function hasArea({ left, top, right, bottom }: Box) {
  return [left, top, right, bottom].every(Number.isFinite) && right > left && bottom > top;
}

function contains(outer: Box, inner: Box) {
  return outer.left <= inner.left && outer.top <= inner.top &&
    outer.right >= inner.right && outer.bottom >= inner.bottom;
}

function excludeBox(pockets: Box[], box: Box, gap: number) {
  const left = box.left - gap;
  const top = box.top - gap;
  const right = box.right + gap;
  const bottom = box.bottom + gap;
  const split = pockets.flatMap((pocket) => {
    if (right <= pocket.left || left >= pocket.right || bottom <= pocket.top || top >= pocket.bottom) {
      return [pocket];
    }

    // Overlapping strips retain every way a bubble can fit beside this box.
    return [
      { ...pocket, right: left },
      { ...pocket, left: right },
      { ...pocket, bottom: top },
      { ...pocket, top: bottom },
    ].filter(hasArea);
  });

  return split.filter((pocket, index) => !split.some((other, otherIndex) => (
    contains(other, pocket) && (otherIndex < index || !contains(pocket, other))
  )));
}

type Placement = { note: NoteSize; box: Box };

function clamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(high, value));
}

function chooseBox(
  note: NoteSize,
  pockets: Box[],
  placed: Placement[],
  width: number,
  height: number,
  centerX: number,
  sceneTop: number,
  sceneBottom: number,
) {
  const w = note.width;
  const h = note.height;
  const seed = noteSeed(note.id) >>> 0;
  const preferLeft = (seed & 1) === 0;
  const sideFraction = 0.2 + 0.55 * ((seed >>> 16) / 65536);
  const targetX = preferLeft ? centerX * sideFraction : width - (width - centerX) * sideFraction;
  const usableHeight = Math.max(1, sceneBottom - sceneTop);
  const targetY = clamp(
    sceneTop + usableHeight * (0.08 + 0.82 * ((seed & 65535) / 65536)),
    sceneTop,
    sceneBottom,
  );
  const leftCount = placed.filter(({ box }) => (box.left + box.right) / 2 < centerX).length;
  let best: Box | undefined;
  let bestCost = Infinity;

  for (const pocket of pockets) {
    if (pocket.right - pocket.left < w || pocket.bottom - pocket.top < h) continue;
    // The projected target gives isolated notes breathing room. The two
    // interior alternatives also sample the other side of a broad free strip.
    for (const fraction of [0, 0.22, 0.78]) {
      const left = fraction ? pocket.left + fraction * (pocket.right - pocket.left - w)
        : clamp(targetX - w / 2, pocket.left, pocket.right - w);
      const top = fraction ? pocket.top + fraction * (pocket.bottom - pocket.top - h)
        : clamp(targetY - h / 2, pocket.top, pocket.bottom - h);
      const x = left + w / 2;
      const y = top + h / 2;
      const sameSide = x < centerX ? leftCount : placed.length - leftCount;
      let nearest = 1;
      for (const { box } of placed) {
        const dx = (x - (box.left + box.right) / 2) / width;
        const dy = (y - (box.top + box.bottom) / 2) / height;
        nearest = Math.min(nearest, dx * dx + dy * dy);
      }
      const cost = 0.22 * sameSide + 0.14 * Math.abs(x - targetX) / width
        + 0.16 * Math.abs(y - targetY) / height - Math.min(0.36, Math.sqrt(nearest));
      if (cost < bestCost) {
        bestCost = cost;
        best = { left, top, right: left + w, bottom: top + h };
      }
    }
  }
  return best;
}

export function packGuestbookScene({ width, height, notes, obstacles, anchor, maxNotes, floor, previous }: GuestbookScene): GuestbookLayout {
  const bubbles = new Map<string, Point>();
  const layout = { width, height, bubbles };
  const { edge, gap } = margins(width);
  const bottom = floor !== undefined && Number.isFinite(floor)
    ? Math.min(height - edge, floor - gap)
    : height - edge;
  const scene = { left: edge, top: edge, right: width - edge, bottom };
  if (!hasArea(scene) || !(maxNotes >= 1)) return layout;

  const silhouette = anchor && hasArea(toBox(anchor)) ? toBox(anchor) : null;
  let initial = [scene];
  for (const rect of obstacles) {
    const box = toBox(rect);
    if (hasArea(box)) initial = excludeBox(initial, box, gap);
  }
  if (silhouette) initial = excludeBox(initial, silhouette, gap);
  const centerX = silhouette ? (silhouette.left + silhouette.right) / 2 : width / 2;

  // A typical short note costs one slot. Larger wrapped messages consume
  // several slots, but even the largest can use the entire budget by itself.
  const capacity = Math.min(height <= 500 ? 4 : width <= 520 ? 5 : 12,
    Math.max(1, Math.round(width * height / 72000)));
  const limit = Math.min(capacity, Math.floor(maxNotes));
  const seen = new Set<string>();
  const candidates = notes.filter(({ id, width, height }) => {
    if (seen.has(id) || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return false;
    seen.add(id);
    return true;
  });

  function weight(note: NoteSize) {
    const areaPerSlot = width <= 520 ? 16_000 : 7_200;
    return Math.min(capacity, Math.max(1, note.width * note.height / areaPerSlot));
  }

  function arrange(reservations: Placement[]) {
    let pockets = initial;
    let remaining = capacity;
    const placed: Placement[] = [];
    const positions = new Map<string, Point>();
    function place(note: NoteSize, box: Box) {
      placed.push({ note, box });
      pockets = excludeBox(pockets, box, gap);
      remaining -= weight(note);
      positions.set(note.id, { x: box.left, y: box.top });
    }
    for (const { note, box } of reservations) {
      if (placed.length >= limit) break;
      if (weight(note) <= remaining && pockets.some(pocket => contains(pocket, box))) place(note, box);
    }
    for (const note of candidates) {
      if (placed.length >= limit) break;
      if (weight(note) > remaining || positions.has(note.id)) continue;
      const box = chooseBox(note, pockets, placed, width, height, centerX, scene.top, scene.bottom);
      if (box) place(note, box);
    }
    return positions;
  }

  // Release the oldest reservation first. Compare visible IDs newest-first
  // so an arriving note has priority and ties retain the most anchors.
  const reservations: Placement[] = [];
  if (previous?.width === width && previous.height === height) {
    for (const note of candidates) {
      const old = previous.bubbles.get(note.id);
      if (old) reservations.push({ note, box: toBox({ ...old, width: note.width, height: note.height }) });
    }
  }
  let result = arrange(reservations);
  for (let keep = reservations.length - 1; keep >= 0; keep--) {
    if (candidates.slice(0, limit).every(note => result.has(note.id))) break;
    const trial = arrange(reservations.slice(0, keep));
    const difference = candidates.find(note => result.has(note.id) !== trial.has(note.id));
    if (difference && trial.has(difference.id)) result = trial;
  }
  return { width, height, bubbles: result };
}
