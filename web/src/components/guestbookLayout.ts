type Point = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };
type NoteSize = { id: string; width: number; height: number };
type Motion = { waypoints: [Point, Point, Point]; duration: number; delay: number };
type Bubble = Point & Motion;
type MeasuredBubble = {
  id: string;
  sweep: Box;
  across: number;
  stagger: number;
  motion: Motion;
};

export type SceneRect = { x: number; y: number; width: number; height: number };

export type GuestbookLayout = {
  width: number;
  height: number;
  bubbles: Map<string, Bubble>;
};

const EDGE = 3;
const GAP = 8;
const TAIL = 8;
const MAX_DRIFT_X = 14;
const MAX_DRIFT_Y = 9;
const COMPACT_WIDTH = 520;
const COMPACT_DRIFT_X = 3;
const COMPACT_DRIFT_Y = 4;
const FOCUS_CLEARANCE = 5;
const MAX_STAGGER = 12;
const REFLOW_SLACK = 32;
const SCENE_SEARCH_WIDTH = 48;

type DriftLimit = { x: number; y: number };

export function sceneDriftLimit(width: number): DriftLimit {
  return width <= COMPACT_WIDTH
    ? { x: COMPACT_DRIFT_X, y: COMPACT_DRIFT_Y }
    : { x: MAX_DRIFT_X, y: MAX_DRIFT_Y };
}

export function sceneHorizontalOverhead(width: number) {
  const { x } = sceneDriftLimit(width);
  return EDGE + GAP + 2 * x + Math.max(TAIL, FOCUS_CLEARANCE) + FOCUS_CLEARANCE;
}

function noteSeed(id: string) {
  let seed = 2166136261;
  for (let i = 0; i < id.length; i++) {
    seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
  }
  return seed;
}

export function bubbleSide(id: string) {
  return noteSeed(id) & 1 ? "left" : "right";
}

function noteRandom(id: string) {
  let seed = noteSeed(id);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), seed | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 2 ** 32;
  };
}

function scaleDrift(value: number, limit: number, max: number) {
  if (limit >= max) return value;
  const scaled = Math.round((value * limit) / max);
  if (scaled !== 0 || value === 0) return Math.max(-limit, Math.min(limit, scaled));
  return Math.sign(value);
}

function measureSweep(
  note: NoteSize,
  room?: number,
  drift: DriftLimit = { x: MAX_DRIFT_X, y: MAX_DRIFT_Y },
): MeasuredBubble {
  const random = noteRandom(note.id);
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const horizontal = random() < 0.5 ? -1 : 1;
  const vertical = random() < 0.5 ? -1 : 1;
  const across = random() * 0.7;
  const side = bubbleSide(note.id);
  const rawWaypoints: Motion["waypoints"] = [
    { x: horizontal * between(5, MAX_DRIFT_X), y: vertical * between(-MAX_DRIFT_Y, -3) },
    { x: -horizontal * between(5, MAX_DRIFT_X), y: vertical * between(-4, 4) },
    { x: between(-8, 8), y: vertical * between(3, MAX_DRIFT_Y) },
  ];
  const waypoints: Motion["waypoints"] = [
    { x: scaleDrift(rawWaypoints[0].x, drift.x, MAX_DRIFT_X), y: scaleDrift(rawWaypoints[0].y, drift.y, MAX_DRIFT_Y) },
    { x: scaleDrift(rawWaypoints[1].x, drift.x, MAX_DRIFT_X), y: scaleDrift(rawWaypoints[1].y, drift.y, MAX_DRIFT_Y) },
    { x: scaleDrift(rawWaypoints[2].x, drift.x, MAX_DRIFT_X), y: scaleDrift(rawWaypoints[2].y, drift.y, MAX_DRIFT_Y) },
  ];
  if (room !== undefined) {
    const xs = [0, ...waypoints.map(({ x }) => x)];
    const horizontalScale = Math.min(1, room / (Math.max(...xs) - Math.min(...xs)));
    for (const point of waypoints) point.x = Math.trunc(point.x * horizontalScale);
  }

  const duration = between(110, 195) / 10;
  const delay = -Math.round(random() * duration * 100) / 100;
  const stagger = between(0, MAX_STAGGER);
  // The scene reserves the CSS drift limits even when a note's path is smaller.
  // In the legacy layout, each eased segment stays inside its endpoints.
  const poses = room === undefined
    ? [{ x: -drift.x, y: -drift.y }, { x: drift.x, y: drift.y }]
    : [{ x: 0, y: 0 }, ...waypoints];
  const focus = room === undefined ? FOCUS_CLEARANCE : 0;
  const leftOverhang = side === "left" ? Math.max(TAIL, focus) : focus;
  const rightOverhang = side === "right" ? Math.max(TAIL, focus) : focus;
  const bottomOverhang = room === undefined ? focus : TAIL;

  return {
    id: note.id,
    across: side === "left" ? across : 1 - across,
    stagger,
    motion: { waypoints, duration, delay },
    sweep: {
      left: Math.min(...poses.map(({ x }) => x)) - leftOverhang,
      right: Math.max(...poses.map(({ x }) => x)) + note.width + rightOverhang,
      top: Math.min(...poses.map(({ y }) => y)) - focus,
      bottom: Math.max(...poses.map(({ y }) => y)) + note.height + bottomOverhang,
    },
  };
}

function fits(box: Box, width: number, occupied: Box[]) {
  return box.left >= EDGE && box.right <= width - EDGE && box.top >= EDGE &&
    occupied.every((other) => (
      box.right + GAP <= other.left || other.right + GAP <= box.left ||
      box.bottom + GAP <= other.top || other.bottom + GAP <= box.top
    ));
}

function firstSpace(bubble: MeasuredBubble, width: number, occupied: Box[]) {
  const { sweep, across, stagger } = bubble;
  const boxWidth = sweep.right - sweep.left;
  const boxHeight = sweep.bottom - sweep.top;
  const preferredLeft = EDGE + Math.round((width - 2 * EDGE - boxWidth) * across);
  const lefts = [preferredLeft, ...occupied.flatMap((box) => [box.left - GAP - boxWidth, box.right + GAP])];
  lefts.sort((a, b) => Math.abs(a - preferredLeft) - Math.abs(b - preferredLeft));
  const bottoms = occupied.map(({ bottom }) => bottom + GAP).sort((a, b) => a - b);

  for (const y of [EDGE, ...bottoms.slice(0, -1)]) {
    const top = y + stagger;
    for (const left of lefts) {
      const box = { left, top, right: left + boxWidth, bottom: top + boxHeight };
      if (fits(box, width, occupied)) return box;
    }
  }

  // The preferred horizontal position always fits below the last occupied box.
  const top = Math.max(EDGE, ...bottoms) + stagger;
  return { left: preferredLeft, top, right: preferredLeft + boxWidth, bottom: top + boxHeight };
}

function arrange(width: number, notes: MeasuredBubble[], anchors?: Map<string, Bubble>, release?: string) {
  const occupied: Box[] = [];
  const bubbles = new Map<string, Bubble>();

  function place(note: MeasuredBubble, box: Box) {
    occupied.push(box);
    bubbles.set(note.id, { x: box.left - note.sweep.left, y: box.top - note.sweep.top, ...note.motion });
  }

  for (const note of notes) {
    if (note.id === release) continue;
    const position = anchors?.get(note.id);
    if (!position) continue;
    const { x, y } = position;
    const { left, top, right, bottom } = note.sweep;
    const box = { left: x + left, top: y + top, right: x + right, bottom: y + bottom };
    if (fits(box, width, occupied)) place(note, box);
  }
  for (const note of notes) {
    if (!bubbles.has(note.id)) place(note, firstSpace(note, width, occupied));
  }

  return { width, height: Math.max(...occupied.map(({ bottom }) => bottom)) + EDGE, bubbles };
}

export function packGuestbook(width: number, notes: NoteSize[], previous?: GuestbookLayout) {
  if (notes.length === 0 || notes.some((note) => (
    note.height <= 0 || note.width <= 0 || note.width + TAIL + 2 * EDGE > width
  ))) return undefined;

  const measured = notes.map((note) => measureSweep(note, width - note.width - TAIL - 2 * EDGE));
  const anchors = previous?.width === width ? previous.bubbles : undefined;
  const layout = arrange(width, measured, anchors);
  const stackHeight = measured.reduce((height, { sweep }) => (
    height + sweep.bottom - sweep.top + MAX_STAGGER
  ), 2 * EDGE + (measured.length - 1) * GAP);
  const heightLimit = stackHeight + (measured.length > 1 ? REFLOW_SLACK : 0);
  if (!anchors || layout.height <= heightLimit) return layout;

  // Reclaim large holes by releasing one anchor at a time, starting near the bottom.
  const survivors = [...anchors].filter(([id]) => layout.bubbles.has(id)).sort(([, a], [, b]) => b.y - a.y);
  for (const [id] of survivors) {
    const compact = arrange(width, measured, anchors, id);
    if (compact.height <= heightLimit) return compact;
  }
  return arrange(width, measured);
}

type GuestbookScene = {
  width: number;
  height: number;
  notes: readonly NoteSize[];
  obstacles: readonly SceneRect[];
  anchor: SceneRect | null;
  maxNotes: number;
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

function excludeBox(pockets: Box[], box: Box) {
  const left = box.left - GAP;
  const top = box.top - GAP;
  const right = box.right + GAP;
  const bottom = box.bottom + GAP;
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

function preferredPositions(note: MeasuredBubble, anchor: SceneRect): [Point, Point] {
  const random = noteRandom(note.id);
  const distance = GAP + 4 + random() * 20;
  const { sweep } = note;
  const y = anchor.y + anchor.height * (0.42 + random() * 0.2) - (sweep.top + sweep.bottom) / 2;
  const left = { x: anchor.x - distance - sweep.right, y };
  const right = { x: anchor.x + anchor.width + distance - sweep.left, y };
  return bubbleSide(note.id) === "left" ? [left, right] : [right, left];
}

function sceneCandidates(pockets: Box[], sweep: Box, preferences: [Point, Point], centerX: number, old?: Point) {
  const [preferred, alternate] = preferences;
  const candidates: { point: Point; score: number; retained: boolean; rightSide: boolean }[] = [];
  const seen = new Set<string>();

  function add(point: Point) {
    const key = `${point.x},${point.y}`;
    if (seen.has(key)) return;
    seen.add(key);
    const distance = (target: Point) => Math.abs(point.x - target.x) + 1.25 * Math.abs(point.y - target.y);
    candidates.push({
      point,
      score: Math.min(distance(preferred), distance(alternate) + 24),
      retained: point.x === old?.x && point.y === old.y,
      rightSide: point.x + (sweep.left + sweep.right) / 2 > centerX,
    });
  }

  for (const pocket of pockets) {
    const left = pocket.left - sweep.left;
    const right = pocket.right - sweep.right;
    const top = pocket.top - sweep.top;
    const bottom = pocket.bottom - sweep.bottom;
    if (left > right || top > bottom) continue;

    if (old && old.x >= left && old.x <= right && old.y >= top && old.y <= bottom) add(old);
    for (const { x, y } of preferences) {
      add({ x: Math.max(left, Math.min(right, x)), y: Math.max(top, Math.min(bottom, y)) });
    }
    // Corners let a later, larger note use the rest of a pocket.
    add({ x: left, y: top });
    add({ x: right, y: top });
    add({ x: left, y: bottom });
    add({ x: right, y: bottom });
  }

  return candidates;
}

export function packGuestbookScene({ width, height, notes, obstacles, anchor, maxNotes, previous }: GuestbookScene): GuestbookLayout {
  const empty = { width, height, bubbles: new Map<string, Bubble>() };
  const scene = { left: EDGE, top: EDGE, right: width - EDGE, bottom: height - EDGE };
  const limit = Math.floor(maxNotes);
  if (!hasArea(scene) || !(limit > 0)) return empty;

  const pockets = obstacles.map(toBox).filter(hasArea).reduce(excludeBox, [scene]);
  const target = anchor && hasArea(toBox(anchor))
    ? anchor
    : { x: width * 0.42, y: height * 0.25, width: width * 0.16, height: height * 0.5 };
  const stablePositions = previous?.width === width && previous?.height === height ? previous.bubbles : undefined;
  const centerX = target.x + target.width / 2;
  const drift = sceneDriftLimit(width);
  const crowdingCost = limit > 1 ? 120 : 0;
  let layouts = [{ pockets, bubbles: empty.bubbles, retained: 0, score: 0, rightCount: 0 }];
  const seen = new Set<string>();

  // Notes arrive newest first. Try alternative arrangements before skipping one.
  for (const size of notes) {
    if (seen.has(size.id) || !Number.isFinite(size.width) || !Number.isFinite(size.height) ||
        size.width <= 0 || size.height <= 0) continue;
    seen.add(size.id);

    const note = measureSweep(size, undefined, drift);
    const preferences = preferredPositions(note, target);
    const old = stablePositions?.get(note.id);
    const choices = layouts.flatMap((layout) => sceneCandidates(layout.pockets, note.sweep, preferences, centerX, old)
      .map(({ point, retained, score, rightSide }) => ({
        layout,
        point,
        retained: layout.retained + Number(retained),
        // Give each side room to breathe, while allowing either side to
        // take extra notes when the other is blocked by page controls.
        score: layout.score + score + crowdingCost *
          (rightSide ? layout.rightCount : layout.bubbles.size - layout.rightCount),
        rightCount: layout.rightCount + Number(rightSide),
      })));
    if (!choices.length) continue;

    // Keep alternatives for later notes while bounding work as the scene resizes.
    choices.sort((a, b) => b.retained - a.retained || a.score - b.score);
    layouts = choices.slice(0, SCENE_SEARCH_WIDTH).map(({ layout, point: { x, y }, retained, score, rightCount }) => {
      const { left, top, right, bottom } = note.sweep;
      const box = { left: x + left, top: y + top, right: x + right, bottom: y + bottom };
      const bubbles = new Map(layout.bubbles).set(note.id, { x, y, ...note.motion });
      return { pockets: excludeBox(layout.pockets, box), bubbles, retained, score, rightCount };
    });
    if (layouts[0].bubbles.size >= limit) break;
  }

  return { width, height, bubbles: layouts[0].bubbles };
}
