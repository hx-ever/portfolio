// Pure geometry in CSS pixels. All rectangles are { x, y, w, h } relative to one stage.
// Each note has a unique id, measured variants [{ w, h, key, penalty }] and optional
// weight for known visual density. Input order is strictly newest first.

export type AdaptiveRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type AdaptivePoint = {
  x: number;
  y: number;
};

export type AdaptiveVariant = {
  w: number;
  h: number;
  key: number;
  penalty?: number;
  lines?: number;
};

export type AdaptiveMeasuredNote = {
  id: string;
  variants: readonly AdaptiveVariant[];
  weight?: number;
};

export type AdaptivePlacedBubble = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  key: number;
  penalty: number;
  mass: number;
};

export type AdaptiveScene = {
  w: number;
  h: number;
  edge?: number;
  gap?: number;
  density?: number;
  limit?: number;
  obstacles: readonly AdaptiveRect[];
  body?: AdaptiveRect | null;
  focus?: AdaptivePoint;
  center?: AdaptivePoint;
};

export type AdaptiveComposeOptions = {
  seed?: string | number;
  previous?: readonly AdaptivePlacedBubble[];
  passes?: number;
};

type ResolvedScene = {
  w: number;
  h: number;
  edge: number;
  gap: number;
  density: number;
  limit?: number;
  obstacles: readonly AdaptiveRect[];
  body?: AdaptiveRect | null;
  focus: AdaptivePoint;
  center: AdaptivePoint;
};

export function seed32(str: string | number): number {
  let h = 2166136261;
  for (const c of String(str)) {
    h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619);
  }
  return h >>> 0;
}

function random(seed: string | number): () => number {
  let n = seed32(seed);
  return () => {
    n = (n + 0x6D2B79F5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clear(a: AdaptiveRect, b: AdaptiveRect, g = 0): boolean {
  return (
    a.x + a.w + g <= b.x ||
    b.x + b.w + g <= a.x ||
    a.y + a.h + g <= b.y ||
    b.y + b.h + g <= a.y
  );
}

function valid(b: AdaptiveRect): boolean {
  return (
    Number.isFinite(b.x) &&
    Number.isFinite(b.y) &&
    Number.isFinite(b.w) &&
    Number.isFinite(b.h) &&
    b.w > 0 &&
    b.h > 0
  );
}

export function safe(
  b: AdaptiveRect,
  s: Pick<AdaptiveScene, "w" | "h" | "edge" | "gap" | "obstacles">,
  others: readonly AdaptiveRect[] = [],
): boolean {
  const small = s.w <= 860;
  const edge = s.edge ?? (small ? 10 : 22);
  const gap = s.gap ?? (small ? 10 : 18);
  return (
    valid(b) &&
    b.x >= edge &&
    b.y >= edge &&
    b.x + b.w <= s.w - edge &&
    b.y + b.h <= s.h - edge &&
    s.obstacles.every((o) => clear(b, o, gap)) &&
    others.every((o) => clear(b, o, gap))
  );
}

const clamp = (v: number, l: number, h: number): number => Math.max(l, Math.min(h, v));
const cx = (b: AdaptiveRect): number => b.x + b.w / 2;
const cy = (b: AdaptiveRect): number => b.y + b.h / 2;

// Sample legal x intervals along random and obstacle-tangent scanlines.
// Inflating obstacles by the whole note footprint and gap gives forbidden origins.
function pool(
  note: AdaptiveMeasuredNote,
  s: ResolvedScene,
  rand: () => number,
  old?: AdaptivePlacedBubble,
): AdaptivePlacedBubble[] {
  const { w: W, h: H, gap: g, edge: e, obstacles } = s;
  const out: AdaptivePlacedBubble[] = [];
  for (const v of note.variants) {
    const { w, h } = v;
    const r = W - e - w;
    const b = H - e - h;
    if (r < e || b < e || !Number.isFinite(r + b) || w <= 0 || h <= 0) continue;
    const base: Omit<AdaptivePlacedBubble, "x" | "y"> = {
      id: note.id,
      w,
      h,
      key: v.key,
      penalty: v.penalty || 0,
      mass: Math.sqrt(w * h) * (note.weight || 1),
    };
    if (old && old.w === w && old.h === h && old.key === v.key && safe(old, s)) {
      out.push({ ...base, x: old.x, y: old.y });
    }
    // Start with legal positions flanking the shoulders, then sample free space.
    if (s.body) {
      const a = s.body;
      for (const side of [-1, 1]) {
        for (const height of [0.22, 0.37, 0.55, 0.73, 0.92]) {
          const offset = g + (6 + rand() * 28) * (s.w > 860 ? 1 : 0.48);
          const x = Math.round(side < 0 ? a.x - w - offset : a.x + a.w + offset);
          const y = Math.round(a.y + height * a.h - h / 2 + (rand() - 0.5) * a.h * 0.14);
          const q: AdaptivePlacedBubble = { ...base, x: clamp(x, e, r), y: clamp(y, e, b) };
          if (safe(q, s)) out.push(q);
        }
      }
    }
    const ys = [e, b];
    for (const o of obstacles) {
      ys.push(Math.floor(o.y - g - h), Math.ceil(o.y + o.h + g));
    }
    for (let j = 0; j < 29; j++) {
      ys.push(Math.round(e + ((b - e) * (j + rand())) / 29));
    }
    for (const y of new Set(ys)) {
      if (y < e || y > b) continue;
      let spans: Array<[number, number]> = [[e, r]];
      for (const o of obstacles) {
        if (y + h + g <= o.y || o.y + o.h + g <= y) continue;
        const l = Math.floor(o.x - w - g);
        const u = Math.ceil(o.x + o.w + g);
        const tmp: Array<[number, number]> = [];
        for (const [a, z] of spans) {
          if (a <= l) tmp.push([a, Math.min(l, z)]);
          if (z >= u) tmp.push([Math.max(a, u), z]);
        }
        spans = tmp;
      }
      for (const [a, z] of spans) {
        const n = 1 + Math.floor((z - a) / 210);
        for (let k = 0; k < n; k++) {
          const x = Math.round(a + ((z - a) * (k + rand())) / n);
          const box: AdaptivePlacedBubble = { ...base, x, y };
          if (safe(box, s)) out.push(box);
        }
      }
    }
  }
  return out;
}

function displace(b: AdaptivePlacedBubble, p?: AdaptivePlacedBubble | null): number {
  if (!p) return 0;
  if (p.x === b.x && p.y === b.y && p.key === b.key) return 0;
  return 0.42 + Math.min(1, Math.hypot(b.x - p.x, b.y - p.y) / 210);
}

// Distance from the nearest bubble edge to the protected upper torso.
// A small centre term prevents a wide bubble spanning an entire distant lane.
export function reach(
  b: AdaptiveRect,
  s: Pick<AdaptiveScene, "w" | "h" | "body" | "focus">,
): number {
  const focus = s.focus ?? { x: s.w * 0.5, y: s.h * 0.45 };
  const x = clamp(focus.x, b.x, b.x + b.w);
  const y = clamp(focus.y, b.y, b.y + b.h);
  const unit = Math.max(120, s.body?.h || s.h * 0.5);
  return (
    (0.82 * Math.hypot(x - focus.x, (y - focus.y) * 0.92) +
      0.18 * Math.hypot(cx(b) - focus.x, cy(b) - focus.y)) /
    unit
  );
}

function energy(
  b: AdaptivePlacedBubble,
  placed: readonly AdaptivePlacedBubble[],
  s: ResolvedScene,
  previous?: AdaptivePlacedBubble | null,
): number {
  const x = cx(b);
  const y = cy(b);
  const W = s.w;
  const H = s.h;
  let nearest = 2;
  let align = 0;
  let repel = 0;
  for (const a of placed) {
    if (!clear(a, b, s.gap)) return Infinity;
    const ox = Math.abs(cx(a) - x);
    const oy = Math.abs(cy(a) - y);
    const d = Math.hypot(ox / W, oy / H);
    nearest = Math.min(nearest, d);
    const edgeDist = Math.hypot(
      Math.max(0, ox - (a.w + b.w) / 2),
      Math.max(0, oy - (a.h + b.h) / 2),
    );
    repel += Math.max(0, 1 - edgeDist / (s.gap * 2.5)) ** 2;
    if (Math.min(Math.abs(a.x - b.x), ox) < 9 && oy < H * 0.4) align += 0.12;
    if (oy < 34 && ox < W * 0.55) align += 0.19 * (1 - oy / 34);
    const innerEdge = x < s.focus.x ? b.x + b.w : b.x;
    const adjacent = cx(a) < s.focus.x ? a.x + a.w : a.x;
    if (oy < H * 0.3 && Math.abs(adjacent - innerEdge) < 36) {
      align += 0.21 * (1 - Math.abs(adjacent - innerEdge) / 36);
    }
  }
  const rim = Math.min(b.x, W - b.x - b.w, b.y, H - b.y - b.h);
  const ring = reach(b, s);

  const side = x < s.focus.x ? -1 : 1;
  const imbalance = placed.reduce((n, a) => n + (cx(a) < s.focus.x ? -1 : 1), 0);
  const same =
    placed.length && Math.sign(imbalance) === side
      ? Math.min(0.56, 0.28 * Math.abs(imbalance))
      : 0;
  const centrality = placed.length < 2 ? 2.8 : 1.58;
  const aboveOrBelow = Boolean(s.body && x > s.body.x && x < s.body.x + s.body.w);
  const flankPenalty = aboveOrBelow && placed.length < 3 ? 0.48 : 0;
  return (
    ring * centrality +
    flankPenalty +
    same +
    repel * 0.34 +
    align * 0.85 +
    b.penalty * 0.9 +
    Math.max(0, 1 - rim / (s.edge * 2.1)) * 0.16 -
    Math.min(nearest, 0.23) * 1.42 +
    displace(b, previous) * 2.2
  );
}

function finalScore(
  arr: readonly AdaptivePlacedBubble[],
  s: ResolvedScene,
  previous: Map<string, AdaptivePlacedBubble>,
): number {
  if (!arr.length) return -Infinity;
  let m = 0;
  let x = 0;
  let y = 0;
  let cost = 0;
  let area = 0;
  for (let i = 0; i < arr.length; i++) {
    const b = arr[i];
    m += b.mass;
    x += b.mass * cx(b);
    y += b.mass * cy(b);
    area += b.w * b.h;
    cost += energy(b, arr.slice(0, i), s, previous.get(b.id));
  }
  const balance = Math.hypot(x / m / s.w - s.center.x, y / m / s.h - s.center.y);
  const budget = area / (s.w * s.h);
  return (
    arr.length * 2.8 -
    cost * 0.62 -
    3.0 * balance -
    18 * Math.max(0, budget - s.density) ** 2
  );
}

// Notes must already be eligible, deduplicated and sorted newest-first.
// A missing variant is a stopping point. Never filter out a failed row.
export function compose(
  scene: AdaptiveScene,
  notes: readonly AdaptiveMeasuredNote[],
  options: AdaptiveComposeOptions = {},
): AdaptivePlacedBubble[] {
  const small = scene.w <= 860;
  const s: ResolvedScene = {
    edge: scene.edge ?? (small ? 10 : 22),
    gap: scene.gap ?? (small ? 10 : 18),
    density: scene.density ?? (small ? 0.235 : 0.185),
    ...scene,
    center: scene.center ?? { x: 0.52, y: 0.43 },
    focus: scene.focus ?? { x: scene.w * 0.5, y: scene.h * 0.45 },
  };
  if (
    !Number.isFinite(s.w + s.h) ||
    s.w <= 0 ||
    s.h <= 0 ||
    s.obstacles.some((o) => !valid(o))
  ) {
    return [];
  }
  const limit =
    s.limit ??
    (small
      ? clamp(Math.round((s.w * s.h) / 54000), 2, 9)
      : clamp(Math.round((s.w * s.h) / 113000), 4, 11));
  const budget = s.w * s.h * s.density;
  const seed = String(options.seed ?? 1);
  const previous = new Map((options.previous ?? []).map((b) => [b.id, b]));
  const working: Array<{ id: string; candidates: AdaptivePlacedBubble[] }> = [];
  const seen = new Set<string>();
  for (const n of notes.slice(0, Math.max(0, limit))) {
    if (n.id == null || seen.has(n.id)) break;
    seen.add(n.id);
    const candidates = pool(n, s, random(`${seed}/${n.id}`), previous.get(n.id));
    if (!candidates.length) break;
    working.push({ id: n.id, candidates });
  }
  let winner: AdaptivePlacedBubble[] = [];
  let score = -Infinity;
  const passes = options.passes ?? 9;
  for (let pass = 0; pass < passes; pass++) {
    const rnd = random(`${seed}/trial/${pass}`);
    const placed: AdaptivePlacedBubble[] = [];
    let used = 0;
    for (const n of working) {
      let best: AdaptivePlacedBubble | undefined;
      let cost = Infinity;
      let charge = 0;
      for (const b of n.candidates) {
        const footprint = (b.w + s.gap) * (b.h + s.gap);
        if (placed.length && used + footprint > budget) continue;
        const v =
          energy(b, placed, s, pass < 6 ? previous.get(n.id) : null) +
          rnd() * (pass === 0 ? 0 : 0.28) +
          (pass % 3 === 2 ? (3 * footprint) / budget : 0);
        if (v < cost) {
          best = b;
          cost = v;
          charge = footprint;
        }
      }
      if (!best) break;
      placed.push(best);
      used += charge;
    }
    if (placed.length < winner.length) continue;
    const val = finalScore(placed, s, previous);
    if (placed.length > winner.length || val > score) {
      winner = placed;
      score = val;
    }
  }
  return winner.every((b, i) => b.id === notes[i].id && safe(b, s, winner.slice(0, i)))
    ? winner
    : [];
}

/**
 * Deduplicate by stable id and sort newest-first using parsed createdAt timestamps
 * with a descending unique id tie-breaker, preserving canonical order when
 * timestamps are absent.
 */
export function normalizeAdaptiveFeed<T extends { id: string; createdAt?: string }>(
  items: readonly T[],
): T[] {
  const seen = new Set<string>();
  const entries: Array<{ item: T; index: number; timeMs: number | null }> = [];
  for (const item of items) {
    if (!item || typeof item.id !== "string" || item.id.length === 0 || seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    const rawTime = typeof item.createdAt === "string" ? item.createdAt.trim() : "";
    const parsed = rawTime ? Date.parse(rawTime) : Number.NaN;
    entries.push({
      item,
      index: entries.length,
      timeMs: Number.isFinite(parsed) ? parsed : null,
    });
  }
  entries.sort((a, b) => {
    if (a.timeMs !== null && b.timeMs !== null) {
      if (a.timeMs !== b.timeMs) return b.timeMs - a.timeMs;
      if (a.item.id !== b.item.id) return a.item.id > b.item.id ? -1 : 1;
      return a.index - b.index;
    }
    if (a.timeMs !== null) return -1;
    if (b.timeMs !== null) return 1;
    return a.index - b.index;
  });
  return entries.map((entry) => entry.item);
}
