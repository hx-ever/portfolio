type Point = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };
type NoteSize = { id: string; slug?: string; width: number; height: number };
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

export type GuestbookScene = {
  width: number;
  height: number;
  notes: readonly NoteSize[];
  obstacles: readonly SceneRect[];
  anchor: SceneRect | null;
  maxNotes: number;
  ceiling?: number;
  floor?: number;
  previous?: GuestbookLayout;
  priorityId?: string | null;
};

const layoutPriorityIds = new WeakMap<GuestbookLayout, string | null>();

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
  sceneLeft: number,
  sceneRight: number,
  sceneTop: number,
  sceneBottom: number,
  silhouette: Box | null,
  gap: number,
) {
  const w = note.width;
  const h = note.height;
  const seed = noteSeed(note.id) >>> 0;
  const anchorLeft = silhouette ? silhouette.left - gap : centerX;
  const anchorRight = silhouette ? silhouette.right + gap : centerX;
  const anchorTop = silhouette ? silhouette.top : sceneTop;
  const anchorBottom = silhouette ? silhouette.bottom : sceneBottom;
  const anchorTopEdge = silhouette ? silhouette.top - gap : sceneTop;
  const anchorBottomEdge = silhouette ? silhouette.bottom + gap : sceneBottom;
  const anchorHeight = Math.max(1, anchorBottom - anchorTop);
  const usableHeight = Math.max(1, sceneBottom - sceneTop);
  const anchorFocusY = silhouette
    ? clamp(anchorTop + anchorHeight * 0.36, sceneTop, sceneBottom)
    : sceneTop + usableHeight * 0.42;

  const ring = placed.length <= 2
    ? placed.length * 0.08
    : clamp(0.16 + (placed.length - 2) / 4.5, 0, 1);
  const innerBias = placed.length <= 2
    ? 1 - placed.length * 0.1
    : clamp(0.8 - (placed.length - 2) * 0.24, 0, 1);
  const fracX = (seed >>> 16) / 65536;
  const fracY = (seed & 65535) / 65536;

  const leftCount = placed.filter(({ box }) => (box.left + box.right) / 2 < centerX).length;
  const rightCount = placed.length - leftCount;
  const leftRoom = Math.max(0, anchorLeft - sceneLeft);
  const rightRoom = Math.max(0, sceneRight - anchorRight);
  const canFitLeft = leftRoom >= w;
  const canFitRight = rightRoom >= w;
  const canFitSide = canFitLeft || canFitRight;

  const preferLeft = canFitLeft !== canFitRight
    ? canFitLeft
    : placed.length === 0 && Math.abs(leftRoom - rightRoom) > 24
      ? leftRoom > rightRoom
      : leftCount !== rightCount
        ? leftCount < rightCount
        : (seed & 1) === 0;

  let targetX: number;
  if (canFitSide) {
    const maxOutward = preferLeft
      ? Math.max(0, anchorLeft - sceneLeft - w)
      : Math.max(0, sceneRight - anchorRight - w);
    const nearSpan = Math.min(maxOutward, Math.max(18, width * 0.055));
    const reach = nearSpan + (maxOutward - nearSpan) * ring;
    const offsetFromAnchor = reach * (0.08 + 0.82 * fracX);
    targetX = preferLeft
      ? anchorLeft - offsetFromAnchor - w / 2
      : anchorRight + offsetFromAnchor + w / 2;
  } else {
    const usableSpan = Math.max(0, sceneRight - sceneLeft - w);
    const spread = usableSpan * (0.22 + 0.72 * ring);
    targetX = clamp(
      centerX + (fracX - 0.5) * spread,
      sceneLeft + w / 2,
      sceneRight - w / 2,
    );
  }

  const minCenterY = Math.min(sceneBottom - h / 2, sceneTop + h / 2);
  const maxCenterY = Math.max(minCenterY, sceneBottom - h / 2);
  const innerY = clamp(anchorTop + anchorHeight * (0.14 + 0.42 * fracY), minCenterY, maxCenterY);
  const wideY = clamp(sceneTop + usableHeight * (0.08 + 0.82 * fracY), minCenterY, maxCenterY);
  const targetY = innerY + (wideY - innerY) * ring;

  const bandTop = anchorTop + anchorHeight * 0.12;
  const bandBottom = anchorTop + anchorHeight * 0.58;
  const innerCushion = width <= 520 ? 10 : 28;
  const nearStep = width <= 520 ? 12 : 30;

  let best: Box | undefined;
  let bestCost = Infinity;

  for (const pocket of pockets) {
    if (pocket.right - pocket.left < w || pocket.bottom - pocket.top < h) continue;
    const minLeft = pocket.left;
    const maxLeft = pocket.right - w;
    const minTop = pocket.top;
    const maxTop = pocket.bottom - h;

    const nearSideLeft = pocket.right <= centerX
      ? maxLeft
      : pocket.left >= centerX
        ? minLeft
        : clamp(centerX - w / 2, minLeft, maxLeft);
    const steppedLeft = pocket.right <= centerX
      ? clamp(maxLeft - nearStep, minLeft, maxLeft)
      : pocket.left >= centerX
        ? clamp(minLeft + nearStep, minLeft, maxLeft)
        : clamp(targetX - w / 2, minLeft, maxLeft);

    const candidates: Array<[number, number]> = [
      [clamp(targetX - w / 2, minLeft, maxLeft), clamp(targetY - h / 2, minTop, maxTop)],
      [nearSideLeft, clamp(targetY - h / 2, minTop, maxTop)],
      [nearSideLeft, clamp(anchorFocusY - h / 2, minTop, maxTop)],
      [steppedLeft, clamp(targetY - h / 2, minTop, maxTop)],
    ];
    for (const [fx, fy] of [[0.18, 0.22], [0.18, 0.78], [0.82, 0.22], [0.82, 0.78]] as const) {
      candidates.push([minLeft + fx * (maxLeft - minLeft), minTop + fy * (maxTop - minTop)]);
    }

    for (const [left, top] of candidates) {
      const right = left + w;
      const bottom = top + h;
      const x = left + w / 2;
      const y = top + h / 2;
      const sameSide = x < centerX ? leftCount : rightCount;
      let nearest = 1;
      for (const { box } of placed) {
        const dx = (x - (box.left + box.right) / 2) / width;
        const dy = (y - (box.top + box.bottom) / 2) / height;
        nearest = Math.min(nearest, dx * dx + dy * dy);
      }

      const aboveOrBelow = silhouette !== null && (bottom <= anchorTopEdge || top >= anchorBottomEdge);
      let gapX: number;
      let gapY: number;
      if (silhouette) {
        if (aboveOrBelow) {
          const edgeGapY = Math.max(0, anchorTopEdge - bottom, top - anchorBottomEdge);
          const belowBias = top >= anchorBottomEdge ? 0.045 : 0;
          gapX = Math.abs(x - centerX) / Math.max(1, width);
          gapY = edgeGapY / Math.max(1, height) + belowBias;
        } else {
          const rawGapX = Math.max(0, anchorLeft - right, left - anchorRight);
          const excessGapX = Math.max(0, rawGapX - innerCushion);
          gapX = (excessGapX + 0.14 * rawGapX) / Math.max(1, width);
          const outsideBand = Math.max(0, bandTop - y, y - bandBottom);
          gapY = (outsideBand + 0.16 * Math.abs(y - anchorFocusY)) / Math.max(1, height);
        }
      } else {
        gapX = Math.abs(x - centerX) / Math.max(1, width);
        gapY = Math.abs(y - anchorFocusY) / Math.max(1, height);
      }

      const charPull = (1.15 * innerBias + 0.06) * Math.hypot(gapX * 1.55, gapY * 0.85);
      const spreadBonus = Math.min(0.36, Math.sqrt(nearest)) * (0.24 + 0.76 * ring);
      const cost = 0.22 * sameSide + charPull + 0.16 * Math.abs(x - targetX) / width
        + 0.18 * Math.abs(y - targetY) / height - spreadBonus;
      if (cost < bestCost) {
        bestCost = cost;
        best = { left, top, right, bottom };
      }
    }
  }
  return best;
}

export function packGuestbookScene({
  width,
  height,
  notes,
  obstacles,
  anchor,
  maxNotes,
  ceiling,
  floor,
  previous,
  priorityId,
}: GuestbookScene): GuestbookLayout {
  const bubbles = new Map<string, Point>();
  const layout: GuestbookLayout = { width, height, bubbles };
  const { edge, gap } = margins(width);
  const silhouette = anchor && hasArea(toBox(anchor)) ? toBox(anchor) : null;

  function buildPockets(sceneEdge: number, boxGap: number) {
    const maxBottom = floor !== undefined && Number.isFinite(floor)
      ? Math.min(height - sceneEdge, floor - boxGap)
      : height - sceneEdge;
    const bounds: Box = {
      left: sceneEdge,
      top: Math.max(sceneEdge, ceiling ?? 0),
      right: width - sceneEdge,
      bottom: maxBottom,
    };
    if (!hasArea(bounds)) return { bounds, pockets: [] as Box[] };
    let pockets = [bounds];
    for (const rect of obstacles) {
      const box = toBox(rect);
      if (hasArea(box)) pockets = excludeBox(pockets, box, boxGap);
    }
    if (silhouette) pockets = excludeBox(pockets, silhouette, boxGap);
    return { bounds, pockets };
  }

  const { bounds: scene, pockets: initial } = buildPockets(edge, gap);
  if (!hasArea(scene) || !(maxNotes >= 1)) return layout;

  const centerX = silhouette ? (silhouette.left + silhouette.right) / 2 : width / 2;

  // A typical short note costs one slot. Larger wrapped messages consume
  // several slots, but even the largest can use the entire budget by itself.
  const areaPerSlot = width <= 520 && height > 500 ? 32_000 : 72_000;
  const capacity = clamp(Math.round(width * height / areaPerSlot), 1, height <= 500 ? 4 : 12);
  const limit = Math.min(capacity, Math.floor(maxNotes));
  const seen = new Set<string>();
  const candidates = notes.filter(({ id, width, height }) => {
    if (seen.has(id) || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return false;
    seen.add(id);
    return true;
  });

  const normalizedPriorityId = typeof priorityId === "string" ? priorityId.trim() : "";
  const normalizedPriorityLower = normalizedPriorityId.toLowerCase();
  const priorityNote = normalizedPriorityId
    ? candidates.find(
        (note) =>
          note.id === normalizedPriorityId ||
          (typeof note.slug === "string" && note.slug.trim().toLowerCase() === normalizedPriorityLower),
      ) ?? null
    : null;
  const orderedCandidates = priorityNote
    ? [priorityNote, ...candidates.filter((note) => note !== priorityNote)]
    : candidates;

  function weight(note: NoteSize) {
    const noteAreaPerSlot = width <= 520 ? 20_000 : 26_000;
    return Math.min(capacity, Math.max(1, note.width * note.height / noteAreaPerSlot));
  }

  function placePriorityNote(note: NoteSize) {
    const primary = chooseBox(
      note,
      initial,
      [],
      width,
      height,
      centerX,
      scene.left,
      scene.right,
      scene.top,
      scene.bottom,
      silhouette,
      gap,
    );
    if (primary) return primary;

    // On narrowest viewports (320px-375px), relax margin/gap slightly while still
    // strictly avoiding hxever, controls, dock, CTA, and viewport clipping.
    for (const tightGap of [Math.min(gap, 4), 0]) {
      const tightEdge = Math.min(edge, tightGap === 0 ? 2 : 4);
      const { bounds: tightScene, pockets: tightPockets } = buildPockets(tightEdge, tightGap);
      if (!hasArea(tightScene) || !tightPockets.length) continue;
      const fallback = chooseBox(
        note,
        tightPockets,
        [],
        width,
        height,
        centerX,
        tightScene.left,
        tightScene.right,
        tightScene.top,
        tightScene.bottom,
        silhouette,
        tightGap,
      );
      if (fallback) return fallback;
    }
    return undefined;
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
    if (priorityNote) {
      const priorityReservation = reservations.find(({ note }) => note.id === priorityNote.id);
      if (
        priorityReservation
        && weight(priorityNote) <= remaining
        && pockets.some((pocket) => contains(pocket, priorityReservation.box))
      ) {
        place(priorityNote, priorityReservation.box);
      } else {
        const box = placePriorityNote(priorityNote);
        if (box) place(priorityNote, box);
      }
    }
    for (const { note, box } of reservations) {
      if (placed.length >= limit) break;
      if (note.id === priorityNote?.id || positions.has(note.id)) continue;
      if (weight(note) <= remaining && pockets.some(pocket => contains(pocket, box))) place(note, box);
    }
    for (const note of orderedCandidates) {
      if (placed.length >= limit) break;
      if (weight(note) > remaining || positions.has(note.id)) continue;
      const box = chooseBox(
        note,
        pockets,
        placed,
        width,
        height,
        centerX,
        scene.left,
        scene.right,
        scene.top,
        scene.bottom,
        silhouette,
        gap,
      );
      if (box) place(note, box);
    }
    return positions;
  }

  // Release the oldest reservation first. Compare visible IDs newest-first
  // so an arriving note has priority and ties retain the most anchors.
  const previousPriorityId = previous ? layoutPriorityIds.get(previous) ?? null : null;
  const reservations: Placement[] = [];
  if (previous?.width === width && previous.height === height) {
    for (const note of orderedCandidates) {
      if (note === priorityNote && previousPriorityId !== priorityNote.id) continue;
      const old = previous.bubbles.get(note.id);
      if (old) reservations.push({ note, box: toBox({ ...old, width: note.width, height: note.height }) });
    }
  }
  let result = arrange(reservations);
  for (let keep = reservations.length - 1; keep >= 0; keep--) {
    if (orderedCandidates.slice(0, limit).every(note => result.has(note.id))) break;
    const trial = arrange(reservations.slice(0, keep));
    const difference = orderedCandidates.find(note => result.has(note.id) !== trial.has(note.id));
    if (difference && trial.has(difference.id)) result = trial;
  }
  const packed: GuestbookLayout = { width, height, bubbles: result };
  layoutPriorityIds.set(packed, priorityNote?.id ?? null);
  return packed;
}
