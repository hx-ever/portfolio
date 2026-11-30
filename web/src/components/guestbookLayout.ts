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

export type GuestbookLayout = {
  width: number;
  height: number;
  bubbles: Map<string, Bubble>;
};

const EDGE = 3;
const GAP = 8;
const TAIL = 8;
const MAX_STAGGER = 12;
const REFLOW_SLACK = 32;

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

function measureSweep(note: NoteSize, room: number): MeasuredBubble {
  const random = noteRandom(note.id);
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const horizontal = random() < 0.5 ? -1 : 1;
  const vertical = random() < 0.5 ? -1 : 1;
  const across = random() * 0.7;
  const side = bubbleSide(note.id);
  const waypoints: Motion["waypoints"] = [
    { x: horizontal * between(5, 14), y: vertical * between(-9, -3) },
    { x: -horizontal * between(5, 14), y: vertical * between(-4, 4) },
    { x: between(-8, 8), y: vertical * between(3, 9) },
  ];
  const xs = [0, ...waypoints.map(({ x }) => x)];
  const horizontalScale = Math.min(1, room / (Math.max(...xs) - Math.min(...xs)));
  for (const point of waypoints) point.x = Math.trunc(point.x * horizontalScale);

  const duration = between(110, 195) / 10;
  const delay = -Math.round(random() * duration * 100) / 100;
  const stagger = between(0, MAX_STAGGER);
  const poses = [{ x: 0, y: 0 }, ...waypoints];

  return {
    id: note.id,
    across: side === "left" ? across : 1 - across,
    stagger,
    motion: { waypoints, duration, delay },
    // Each eased segment stays inside the extrema of its endpoints.
    sweep: {
      left: Math.min(...poses.map(({ x }) => x)) - (side === "left" ? TAIL : 0),
      right: Math.max(...poses.map(({ x }) => x)) + note.width + (side === "right" ? TAIL : 0),
      top: Math.min(...poses.map(({ y }) => y)),
      bottom: Math.max(...poses.map(({ y }) => y)) + note.height + TAIL,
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
