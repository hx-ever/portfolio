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
  contour?: readonly AdaptiveRect[];
  body?: AdaptiveRect | null;
  focus?: AdaptivePoint;
  center?: AdaptivePoint;
};

export type AdaptiveComposeOptions = {
  seed?: string | number;
  previous?: readonly AdaptivePlacedBubble[];
  passes?: number;
};

type ResolvedScene = AdaptiveScene & {
  body: AdaptiveRect;
  focus: AdaptivePoint;
  contour: readonly AdaptiveRect[];
  gap: number;
  limit: number;
};
type Candidate = AdaptivePlacedBubble & {
  d: number;
  side: number;
  inner: number;
  charge: number;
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
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clear(a: AdaptiveRect, b: AdaptiveRect, g = 0): boolean {
  return a.x + a.w + g <= b.x || b.x + b.w + g <= a.x || a.y + a.h + g <= b.y || b.y + b.h + g <= a.y;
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

// Body-normalized clearance to the closest section of the protected silhouette.
function gapTo(a: AdaptiveRect, b: AdaptiveRect) {
  return Math.hypot(
    Math.max(a.x - b.x - b.w, b.x - a.x - a.w, 0),
    Math.max(a.y - b.y - b.h, b.y - a.y - a.h, 0),
  );
}
export function clearance(b: AdaptiveRect, s: AdaptiveScene) {
  return Math.min(...(s.contour ?? (s.body ? [s.body] : [])).map((r) => gapTo(b, r)));
}
export function reach(b: AdaptiveRect, s: AdaptiveScene) {
  if (!s.body || !s.focus) return 0;
  const f = s.focus;
  return (clearance(b, s) + 0.42 * Math.abs(cy(b) - f.y) + 0.08 * Math.abs(cx(b) - f.x)) / s.body.h;
}
export function outline(body: AdaptiveRect): AdaptiveRect[] {
  const { x, y, w, h } = body;
  // [start, end, half width] normalized by character height. Allow room for the idle sleeves and nod.
  return [
    [-0.03, 0.235, 0.15],
    [0.23, 0.34, 0.186],
    [0.33, 0.628, 0.275],
    [0.62, 0.913, 0.14],
    [0.91, 1.033, 0.168],
  ].map(([a, z, r]) => ({ x: x + w / 2 - r * h, y: y + a * h, w: 2 * r * h, h: (z - a) * h }));
}
function candidates(
  row: AdaptiveMeasuredNote,
  s: ResolvedScene,
  rng: () => number,
  old?: AdaptivePlacedBubble,
) {
  const out: Candidate[] = [],
    H = s.body.h,
    X = s.focus.x;
  const maxGap = Math.max(66, Math.min(H * 0.27, 138));
  for (const v of row.variants) {
    const { w, h, key, penalty = 0 } = v;
    function tryAt(x: number, y: number) {
      const b = { id: row.id, x: Math.round(x), y: Math.round(y), w, h, key, penalty };
      if (!safe(b, s)) return;
      const d = clearance(b, s);
      if (d > maxGap || cy(b) < s.body.y - 0.042 * H || cy(b) > s.body.y + 0.92 * H) return;
      const side = cx(b) < X ? -1 : 1;
      out.push({
        ...b,
        mass: Math.sqrt(w * h) * (row.weight ?? 1),
        d,
        side,
        inner: side < 0 ? b.x + w : b.x,
        charge: (w + s.gap) * (h + s.gap),
      });
    }
    if (old) {
      tryAt(old.x, old.y);
      tryAt(old.x + old.w - w, old.y);
      tryAt(old.x + (old.w - w) / 2, old.y + (old.h - h) / 2);
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 60; i++) {
        const y = Math.round(s.body.y + H * (-0.042 + (0.962 * (i + rng())) / 60) - h / 2);
        const width = Math.max(
          0,
          ...s.contour.filter((r) => r.y < y + h + s.gap && r.y + r.h + s.gap > y).map((r) => r.w / 2),
        );
        for (const offset of [s.gap + 1 + rng() * H * 0.075, H * (0.094 + rng() * 0.215)]) {
          tryAt(X + side * (width + offset) - (side < 0 ? w : 0), y);
        }
      }
    }
  }
  return out;
}
function score(
  b: Candidate,
  list: Candidate[],
  s: ResolvedScene,
  goal: { y: number; depth: number; space: number },
  old?: AdaptivePlacedBubble,
) {
  const H = s.body.h,
    at = cy(b),
    small = b.w <= 0.26 * H;
  let balance = 0,
    nearest = Infinity,
    lines = 0,
    parallel = 0;
  for (const a of list) {
    if (!clear(a, b, s.gap)) return Infinity;
    balance += (a.side * a.mass) / H;
    const dy = Math.abs(at - cy(a));
    if (a.side === b.side) {
      const dx = Math.abs(a.inner - b.inner);
      const d = gapTo(a, b);
      nearest = Math.min(nearest, d);
      // Penalize repeated near-columns and a mechanical vertical rhythm.
      lines += Math.max(0, 1 - dx / (0.117 * H)) ** 2 * (dy < 0.36 * H ? 1.42 : 0.55);
      parallel += Number(dx < 0.062 * H);
      if (dy < 0.32 * H) lines += 0.56 * Math.max(0, 1 - Math.abs(cx(a) - cx(b)) / (0.105 * H));
    } else {
      lines += 0.72 * Math.max(0, 1 - dy / (0.119 * H)) ** 2;
    }
  }
  let cost = lines + Math.max(0, parallel - 1) * 2 + b.penalty * 1.23;
  cost += Math.max(0, b.side * balance) * 2.5;
  cost += Math.abs((at - s.body.y) / H - goal.y) * 1.4;
  cost += Math.abs(b.d / H - goal.depth) * 3.9;
  cost += Math.abs((at - s.focus.y) / H) * 0.64;
  if (Number.isFinite(nearest)) {
    cost += Math.abs(nearest / H - goal.space) * 3.9;
    // A short reaction can sit beside its neighbour with a little vertical offset.
    for (const a of list)
      if (a.side === b.side && Math.min(a.w, b.w) < H * 0.23) {
        const dx = Math.max(a.x - b.x - b.w, b.x - a.x - a.w);
        const dy = Math.abs(cy(a) - at);
        if (dx >= s.gap && dx <= s.gap + H * 0.066 && dy > 13 && dy < (a.h + b.h) * 0.54) {
          cost -= 1.25;
          break;
        }
      }
    if (nearest > H * 0.21) cost += 1.3;
  }
  if (b.d > H * 0.17 && nearest > H * 0.15) cost += 1.6;
  if (!small) cost += Math.max(0, b.d / H - 0.12) * 4;
  if (old && (b.x !== old.x || b.y !== old.y || b.key !== old.key))
    cost += 1.1 + Math.min(1, Math.hypot(b.x - old.x, b.y - old.y) / H) * 3;
  return cost;
}
// Measure every message before solving. A blocked row always stops the prefix.
export function compose(
  scene: AdaptiveScene,
  rows: readonly AdaptiveMeasuredNote[],
  { seed = 1, previous = [], passes = 12 }: AdaptiveComposeOptions = {},
): AdaptivePlacedBubble[] {
  if (!scene.body || !valid(scene.body) || !Number.isFinite(scene.w + scene.h)) return [];
  const body = scene.body;
  const contour = scene.contour ?? outline(body);
  const s: ResolvedScene = {
    ...scene,
    body,
    focus: scene.focus ?? { x: cx(body), y: body.y + body.h * 0.345 },
    gap: scene.gap ?? clamp(Math.round(body.h * 0.032), 11, 18),
    limit: scene.limit ?? 11,
    contour,
    obstacles: scene.contour ? scene.obstacles : [...scene.obstacles, ...contour],
  };

  const old = new Map(previous.map((b) => [b.id, b]));
  const budget = s.w * s.h * (s.density ?? 0.166),
    items: Candidate[][] = [];
  for (const row of rows.slice(0, s.limit)) {
    const pool = candidates(row, s, random(seed + ":" + row.id), old.get(row.id));
    if (!pool.length) break;
    items.push(pool);
  }
  let winner: Candidate[] = [],
    best = Infinity;
  for (let p = 0; p < passes; p++) {
    const list: Candidate[] = [],
      rng = random(seed + "@" + p);
    let total = 0,
      area = 0;
    for (const pool of items) {
      let pick,
        min = Infinity;
      const goal = {
        y: list.length < 2 ? 0.18 + rng() * 0.31 : 0.015 + rng() * 0.75,
        depth: list.length < 2 ? 0.049 + rng() * 0.032 : 0.048 + rng() * 0.136,
        space: rng() < 0.52 ? 0.036 : 0.139,
      };
      for (const b of pool) {
        if (list.length && b.charge + area > budget) continue;
        const value = score(b, list, s, goal, p < 9 ? old.get(b.id) : undefined) + rng() * 0.22;
        if (value < min) {
          min = value;
          pick = b;
        }
      }
      if (!pick) break;
      list.push(pick);
      total += min;
      area += pick.charge;
    }
    for (const b of list) {
      const q = old.get(b.id);
      if (q) total += Math.min(1, Math.hypot(b.x - q.x, b.y - q.y) / s.body.h) * 8;
    }
    if (list.length > winner.length || (list.length === winner.length && total < best)) {
      winner = list;
      best = total;
    }
  }
  // Repair a single changed footprint first, even if a new arrival displaced the author's row.
  if (previous.length && winner.length) {
    const hold: Candidate[] = [];
    let area = 0,
      changed = -1;
    for (let i = 0; i < winner.length; i++) {
      const q = old.get(rows[i].id);
      const match =
        q &&
        items[i].find((b) => b.key === q.key && b.x === q.x && b.y === q.y && b.w === q.w && b.h === q.h);
      if (!match) {
        changed = i;
        continue;
      }
      hold.push(match);
      area += match.charge;
    }
    if (hold.length === winner.length && (area <= budget || hold.length === 1)) return hold;
    if (hold.length === winner.length - 1) {
      const prior = old.get(rows[changed].id);
      const priorEdge = prior && (cx(prior) < s.focus.x ? prior.x + prior.w : prior.x);
      let choice,
        min = Infinity;
      for (const b of items[changed]) {
        if (hold.length && area + b.charge > budget) continue;
        const cost =
          score(b, hold, s, { y: 0.32, space: 0.066, depth: 0.087 }, prior) +
          (prior && priorEdge !== undefined ? Math.hypot(b.inner - priorEdge, b.y - prior.y) * 0.16 : 0);
        if (cost < min) {
          min = cost;
          choice = b;
        }
      }
      if (choice) {
        hold.splice(changed, 0, choice);
        winner = hold;
      }
    }
  }
  return winner.every((b, i) => b.id === rows[i].id && safe(b, s, winner.slice(0, i))) ? winner : [];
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
