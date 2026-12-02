"use client";

export interface NoteTagInput {
  id: string;
  message: string;
  signature?: string | null;
}

const CANVAS_WIDTH = 1080;
const CANVAS_HEIGHT = 1560;

const TAG_X = 110;
const TAG_Y = 240;
const TAG_W = 860;
const TAG_H = 1220;
const TAG_RADIUS = 64;
const CENTER_X = CANVAS_WIDTH / 2;

const EYELET_Y = TAG_Y + 70; // 310
const EYELET_HOLE_R = 19;
const GROMMET_OUTER_R = 32;

const MSG_BOX_TOP = 374;
const MSG_BOX_BOTTOM = 696;
const MSG_BOX_HEIGHT = MSG_BOX_BOTTOM - MSG_BOX_TOP; // 322
const MSG_MAX_WIDTH = 716;

const PORTRAIT_SIZE = 420;
const PORTRAIT_X = CENTER_X - PORTRAIT_SIZE / 2; // 330
const PORTRAIT_Y = 734;
const PORTRAIT_RADIUS = 56;

const SIG_BOX_TOP = 1188;
const SIG_BOX_BOTTOM = 1352;
const SIG_BOX_HEIGHT = SIG_BOX_BOTTOM - SIG_BOX_TOP; // 164
const SIG_MAX_WIDTH = 700;

const CAPTION_Y = 1406;

const AVATAR_SRC = "/hxever-avatar.png";
const FALLBACK_SANS =
  '"Instrument Sans", "Bricolage Grotesque", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';
const FALLBACK_DISPLAY =
  '"Bricolage Grotesque", "Instrument Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';
const FALLBACK_MONO =
  '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

const CJK_OR_BREAKABLE_RE =
  /[\u2E80-\u2EFF\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3100-\u312F\u3130-\u318F\u3200-\u32FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF\uAC00-\uD7AF]/;

interface ResolvedFonts {
  body: string;
  display: string;
  mono: string;
}

interface TextLayout {
  fontSize: number;
  lineHeight: number;
  lines: string[];
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function sanitizeRenderText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "");
}

function sanitizeFileId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
  return cleaned || "note";
}

function segmentGraphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

async function resolveSiteFonts(): Promise<ResolvedFonts> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await Promise.race([document.fonts.ready, delay(1500)]);
    } catch {
      // Proceed cleanly with available fonts.
    }
  }

  let body = FALLBACK_SANS;
  let display = FALLBACK_DISPLAY;
  let mono = FALLBACK_MONO;

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const rootStyle = window.getComputedStyle(document.documentElement);
    const bodyStyle = document.body ? window.getComputedStyle(document.body) : null;

    const varBody = rootStyle.getPropertyValue("--font-body").trim();
    const varDisplay = rootStyle.getPropertyValue("--font-display").trim();
    const varMono = rootStyle.getPropertyValue("--font-mono").trim();
    const computedBody = bodyStyle?.fontFamily?.trim();

    if (varBody) {
      body = `${varBody}, ${FALLBACK_SANS}`;
    } else if (computedBody) {
      body = `${computedBody}, ${FALLBACK_SANS}`;
    }

    if (varDisplay) {
      display = `${varDisplay}, ${FALLBACK_DISPLAY}`;
    } else {
      display = body;
    }

    if (varMono) {
      mono = `${varMono}, ${FALLBACK_MONO}`;
    }

    if (document.fonts?.load) {
      try {
        await Promise.race([
          Promise.all([
            document.fonts.load(`500 40px ${body}`),
            document.fonts.load(`600 32px ${display}`),
            document.fonts.load(`500 20px ${mono}`),
          ]),
          delay(800),
        ]);
      } catch {
        // Ignore font preload errors and continue with fallback stack.
      }
    }
  }

  return { body, display, mono };
}

function loadAvatarImage(src: string): Promise<HTMLImageElement | null> {
  if (typeof Image === "undefined") return Promise.resolve(null);

  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), 5000);

    img.crossOrigin = "anonymous";
    img.onload = async () => {
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        finish(null);
        return;
      }
      if (typeof img.decode === "function") {
        try {
          await img.decode();
        } catch {
          // Draw even if decode rejects after load.
        }
      }
      finish(img);
    };
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function traceRoundedRect(
  target: CanvasPath,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  target.moveTo(x + radius, y);
  target.lineTo(x + w - radius, y);
  target.arcTo(x + w, y, x + w, y + radius, radius);
  target.lineTo(x + w, y + h - radius);
  target.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  target.lineTo(x + radius, y + h);
  target.arcTo(x, y + h, x, y + h - radius, radius);
  target.lineTo(x, y + radius);
  target.arcTo(x, y, x + radius, y, radius);
  target.closePath();
}

function wrapParagraph(
  ctx: CanvasRenderingContext2D,
  paragraph: string,
  maxWidth: number,
): string[] {
  const trimmed = paragraph.replace(/^[ \t]+|[ \t]+$/g, "");
  if (!trimmed) return [""];

  const graphemes = segmentGraphemes(trimmed);
  const lines: string[] = [];
  let start = 0;

  while (start < graphemes.length) {
    while (start < graphemes.length && /\s/.test(graphemes[start]) && start > 0) {
      start += 1;
    }
    if (start >= graphemes.length) break;

    let current = "";
    let lastBreakIdx = -1;
    let i = start;

    for (; i < graphemes.length; i += 1) {
      const g = graphemes[i];
      const candidate = current + g;

      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        if (/\s/.test(g)) {
          lastBreakIdx = i;
        } else if (CJK_OR_BREAKABLE_RE.test(g) || g === "-" || g === "/") {
          lastBreakIdx = i + 1;
        }
      } else {
        break;
      }
    }

    if (i >= graphemes.length) {
      const endLine = current.replace(/[ \t]+$/g, "");
      if (endLine) lines.push(endLine);
      break;
    }

    if (lastBreakIdx > start) {
      const slice = graphemes.slice(start, lastBreakIdx).join("").replace(/[ \t]+$/g, "");
      if (slice) {
        lines.push(slice);
      } else {
        // Fallback if break fell purely on leading spaces.
        const forcedEnd = Math.max(start + 1, i);
        lines.push(graphemes.slice(start, forcedEnd).join(""));
        start = forcedEnd;
        continue;
      }
      start = lastBreakIdx;
      while (start < graphemes.length && /\s/.test(graphemes[start])) {
        start += 1;
      }
    } else {
      // Unbroken long token (URL or continuous ASCII/emoji string): character-wrap safely.
      const forcedEnd = Math.max(start + 1, i);
      lines.push(graphemes.slice(start, forcedEnd).join(""));
      start = forcedEnd;
    }
  }

  return lines.length > 0 ? lines : [""];
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split("\n");
  const allLines: string[] = [];

  for (const para of paragraphs) {
    const wrapped = wrapParagraph(ctx, para, maxWidth);
    allLines.push(...wrapped);
  }

  return allLines.length > 0 ? allLines : [""];
}

function clampLinesWithEllipsis(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  maxLines: number,
  maxWidth: number,
): string[] {
  if (lines.length <= maxLines) return lines;
  const clamped = lines.slice(0, Math.max(1, maxLines));
  const lastIdx = clamped.length - 1;
  const graphemes = segmentGraphemes(clamped[lastIdx]);

  while (graphemes.length > 0) {
    const candidate = `${graphemes.join("").replace(/[ \t]+$/g, "")}…`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      clamped[lastIdx] = candidate;
      return clamped;
    }
    graphemes.pop();
  }

  clamped[lastIdx] = "…";
  return clamped;
}

function layoutMessageText(
  ctx: CanvasRenderingContext2D,
  rawMessage: string,
  fontFamily: string,
): TextLayout {
  const cleaned = sanitizeRenderText(rawMessage).trim() || " ";
  const charCount = segmentGraphemes(cleaned).length;

  let startSize = 50;
  if (charCount > 115) {
    startSize = 34;
  } else if (charCount > 65) {
    startSize = 38;
  } else if (charCount > 26) {
    startSize = 44;
  }

  const minSize = 18;
  for (let size = startSize; size >= minSize; size -= 2) {
    const lineHeight = Math.round(size * 1.36);
    ctx.font = `500 ${size}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, cleaned, MSG_MAX_WIDTH);
    const totalHeight = lines.length * lineHeight;

    const widestOk = lines.every((line) => ctx.measureText(line).width <= MSG_MAX_WIDTH + 1);
    if (totalHeight <= MSG_BOX_HEIGHT && widestOk) {
      return { fontSize: size, lineHeight, lines };
    }
  }

  const fallbackSize = 18;
  const fallbackLineHeight = Math.round(fallbackSize * 1.34);
  ctx.font = `500 ${fallbackSize}px ${fontFamily}`;
  const rawLines = wrapTextLines(ctx, cleaned, MSG_MAX_WIDTH);
  const maxLines = Math.max(1, Math.floor(MSG_BOX_HEIGHT / fallbackLineHeight));
  const lines = clampLinesWithEllipsis(ctx, rawLines, maxLines, MSG_MAX_WIDTH);

  return {
    fontSize: fallbackSize,
    lineHeight: fallbackLineHeight,
    lines,
  };
}

function layoutSignatureText(
  ctx: CanvasRenderingContext2D,
  rawSignature: string | null | undefined,
  fontFamily: string,
): TextLayout {
  const cleaned = sanitizeRenderText(rawSignature ?? "")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const displayName = cleaned || "Anonymous";

  // Prefer a clean single line for typical signatures.
  for (let size = 38; size >= 28; size -= 2) {
    ctx.font = `600 ${size}px ${fontFamily}`;
    if (ctx.measureText(displayName).width <= SIG_MAX_WIDTH) {
      return {
        fontSize: size,
        lineHeight: Math.round(size * 1.28),
        lines: [displayName],
      };
    }
  }

  // Allow safe wrapping for long 40-char names, CJK, or wide emoji names.
  for (let size = 30; size >= 20; size -= 2) {
    const lineHeight = Math.round(size * 1.28);
    ctx.font = `600 ${size}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, displayName, SIG_MAX_WIDTH);
    if (
      lines.length * lineHeight <= SIG_BOX_HEIGHT &&
      lines.every((line) => ctx.measureText(line).width <= SIG_MAX_WIDTH + 1)
    ) {
      return { fontSize: size, lineHeight, lines };
    }
  }

  const fallbackSize = 20;
  const fallbackLineHeight = Math.round(fallbackSize * 1.28);
  ctx.font = `600 ${fallbackSize}px ${fontFamily}`;
  const maxLines = Math.max(1, Math.floor(SIG_BOX_HEIGHT / fallbackLineHeight));
  const lines = clampLinesWithEllipsis(
    ctx,
    wrapTextLines(ctx, displayName, SIG_MAX_WIDTH),
    maxLines,
    SIG_MAX_WIDTH,
  );

  return {
    fontSize: fallbackSize,
    lineHeight: fallbackLineHeight,
    lines,
  };
}

function buildTagBodyWithHolePath(): Path2D {
  const path = new Path2D();
  traceRoundedRect(path, TAG_X, TAG_Y, TAG_W, TAG_H, TAG_RADIUS);
  path.moveTo(CENTER_X + EYELET_HOLE_R, EYELET_Y);
  path.arc(CENTER_X, EYELET_Y, EYELET_HOLE_R, 0, Math.PI * 2, true);
  return path;
}

function strokeCordSegment(
  ctx: CanvasRenderingContext2D,
  buildPath: () => void,
  width: number,
  shadeFactor = 1,
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Crisp outer contour so the cord separates cleanly on both light and dark viewers.
  ctx.beginPath();
  buildPath();
  ctx.strokeStyle = "rgba(10, 9, 13, 0.56)";
  ctx.lineWidth = width + 3;
  ctx.stroke();

  // Main warm waxed cord base.
  ctx.beginPath();
  buildPath();
  ctx.strokeStyle = shadeFactor < 1 ? "#3a312b" : "#56493f";
  ctx.lineWidth = width;
  ctx.stroke();

  // Inner braided midtone.
  ctx.beginPath();
  buildPath();
  ctx.strokeStyle = shadeFactor < 1 ? "#51443c" : "#7c6a5c";
  ctx.lineWidth = width * 0.56;
  ctx.stroke();

  // Subtle top-left copper-warm specular ridge.
  ctx.translate(-1.4, -1.4);
  ctx.beginPath();
  buildPath();
  ctx.strokeStyle =
    shadeFactor < 1 ? "rgba(216, 158, 100, 0.24)" : "rgba(232, 194, 152, 0.52)";
  ctx.lineWidth = Math.max(2, width * 0.2);
  ctx.stroke();

  ctx.restore();
}

function drawBackCordLoop(ctx: CanvasRenderingContext2D): void {
  // Right loop strand running from the knot down behind the tag's top edge into the eyelet.
  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(CENTER_X + 3, 108);
      ctx.bezierCurveTo(CENTER_X + 64, 158, CENTER_X + 46, 224, CENTER_X + 10, EYELET_Y - 2);
    },
    11,
    0.85,
  );
}

function drawFrontCordAndKnot(ctx: CanvasRenderingContext2D): void {
  // Contact shadow cast by the front cord onto the tag face and grommet rim.
  ctx.save();
  ctx.clip(buildTagBodyWithHolePath(), "evenodd");
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0, 0, 0, 0.58)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.moveTo(CENTER_X + 1, EYELET_Y + 15);
  ctx.bezierCurveTo(
    CENTER_X - 22,
    EYELET_Y + 28,
    CENTER_X - 32,
    TAG_Y + 16,
    CENTER_X - 42,
    214,
  );
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.restore();

  // Left loop strand emerging through the front of the eyelet and curving up to the knot.
  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(CENTER_X + 1, EYELET_Y + 15);
      ctx.bezierCurveTo(
        CENTER_X - 22,
        EYELET_Y + 28,
        CENTER_X - 32,
        TAG_Y + 16,
        CENTER_X - 42,
        214,
      );
      ctx.bezierCurveTo(CENTER_X - 58, 166, CENTER_X - 44, 128, CENTER_X - 3, 106);
    },
    11,
    1,
  );

  // Small cinch wrap hugging the bottom-front lip of the eyelet hole.
  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(CENTER_X - 14, EYELET_Y + 16);
      ctx.quadraticCurveTo(CENTER_X + 1, EYELET_Y + 24, CENTER_X + 13, EYELET_Y + 12);
    },
    9,
    0.95,
  );

  // Two loose cord tails emerging cleanly from the top of the knot.
  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(CENTER_X - 4, 94);
      ctx.quadraticCurveTo(CENTER_X - 18, 64, CENTER_X - 28, 42);
    },
    9.5,
    0.92,
  );
  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(CENTER_X + 4, 94);
      ctx.quadraticCurveTo(CENTER_X + 17, 60, CENTER_X + 30, 34);
    },
    9.5,
    1,
  );

  // Sculpted overhand knot at the apex of the loop.
  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(CENTER_X - 14, 96);
      ctx.bezierCurveTo(CENTER_X - 6, 86, CENTER_X + 14, 90, CENTER_X + 15, 104);
    },
    13,
    0.88,
  );

  // Subtle crease shadow separating the knot wraps.
  ctx.save();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(CENTER_X - 13, 105);
  ctx.quadraticCurveTo(CENTER_X, 99, CENTER_X + 14, 97);
  ctx.strokeStyle = "rgba(8, 7, 10, 0.55)";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();

  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(CENTER_X - 15, 105);
      ctx.bezierCurveTo(CENTER_X - 8, 114, CENTER_X + 10, 110, CENTER_X + 14, 96);
    },
    13,
    1,
  );
}

function drawTagBody(ctx: CanvasRenderingContext2D): void {
  const tagWithHole = buildTagBodyWithHolePath();

  // Multi-layered drop shadow so the tag sits tactilely on both light and dark viewers.
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.48)";
  ctx.shadowBlur = 46;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = "#0e0e13";
  ctx.fill(tagWithHole, "evenodd");
  ctx.restore();

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.34)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#0e0e13";
  ctx.fill(tagWithHole, "evenodd");
  ctx.restore();

  // Clip interior surfaces with the punched eyelet hole excluded.
  ctx.save();
  ctx.clip(tagWithHole, "evenodd");

  // Subtle #0e0e13 -> #191820 studio surface gradient.
  const surfaceGrad = ctx.createLinearGradient(TAG_X, TAG_Y, TAG_X + TAG_W * 0.25, TAG_Y + TAG_H);
  surfaceGrad.addColorStop(0, "#191820");
  surfaceGrad.addColorStop(0.45, "#131319");
  surfaceGrad.addColorStop(1, "#0e0e13");
  ctx.fillStyle = surfaceGrad;
  ctx.fillRect(TAG_X, TAG_Y, TAG_W, TAG_H);

  // Faint warm copper studio aura behind the upper/center face.
  const copperGlow = ctx.createRadialGradient(
    CENTER_X,
    PORTRAIT_Y + PORTRAIT_SIZE * 0.35,
    40,
    CENTER_X,
    PORTRAIT_Y + PORTRAIT_SIZE * 0.35,
    540,
  );
  copperGlow.addColorStop(0, "rgba(216, 158, 100, 0.065)");
  copperGlow.addColorStop(0.55, "rgba(216, 158, 100, 0.02)");
  copperGlow.addColorStop(1, "rgba(216, 158, 100, 0)");
  ctx.fillStyle = copperGlow;
  ctx.fillRect(TAG_X, TAG_Y, TAG_W, TAG_H);

  // Faint top specular edge highlight.
  const topHighlight = ctx.createLinearGradient(TAG_X, TAG_Y, TAG_X, TAG_Y + 120);
  topHighlight.addColorStop(0, "rgba(255, 255, 255, 0.06)");
  topHighlight.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = topHighlight;
  ctx.fillRect(TAG_X, TAG_Y, TAG_W, 120);

  // Inner top specular rim bevel.
  ctx.beginPath();
  traceRoundedRect(ctx, TAG_X + 1.5, TAG_Y + 1.5, TAG_W - 3, TAG_H - 3, TAG_RADIUS - 1.5);
  const innerRim = ctx.createLinearGradient(TAG_X, TAG_Y, TAG_X, TAG_Y + TAG_H);
  innerRim.addColorStop(0, "rgba(255, 255, 255, 0.16)");
  innerRim.addColorStop(0.18, "rgba(216, 158, 100, 0.08)");
  innerRim.addColorStop(0.85, "rgba(255, 255, 255, 0.02)");
  innerRim.addColorStop(1, "rgba(0, 0, 0, 0.38)");
  ctx.strokeStyle = innerRim;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  // Outer soft copper-tinted hairline border.
  ctx.save();
  ctx.beginPath();
  traceRoundedRect(ctx, TAG_X + 0.75, TAG_Y + 0.75, TAG_W - 1.5, TAG_H - 1.5, TAG_RADIUS - 0.75);
  const borderGrad = ctx.createLinearGradient(TAG_X, TAG_Y, TAG_X + TAG_W, TAG_Y + TAG_H);
  borderGrad.addColorStop(0, "rgba(216, 158, 100, 0.44)");
  borderGrad.addColorStop(0.5, "rgba(216, 158, 100, 0.24)");
  borderGrad.addColorStop(1, "rgba(216, 158, 100, 0.34)");
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Punched metallic copper grommet / eyelet ring.
  ctx.save();
  ctx.beginPath();
  ctx.arc(CENTER_X, EYELET_Y, GROMMET_OUTER_R, 0, Math.PI * 2);
  ctx.arc(CENTER_X, EYELET_Y, EYELET_HOLE_R, 0, Math.PI * 2, true);
  const grommetGrad = ctx.createLinearGradient(
    CENTER_X - GROMMET_OUTER_R,
    EYELET_Y - GROMMET_OUTER_R,
    CENTER_X + GROMMET_OUTER_R,
    EYELET_Y + GROMMET_OUTER_R,
  );
  grommetGrad.addColorStop(0, "#e6b480");
  grommetGrad.addColorStop(0.45, "#a77547");
  grommetGrad.addColorStop(1, "#5d3e23");
  ctx.fillStyle = grommetGrad;
  ctx.fill("evenodd");

  // Inner hole rim & outer grommet bevel.
  ctx.beginPath();
  ctx.arc(CENTER_X, EYELET_Y, GROMMET_OUTER_R, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(CENTER_X, EYELET_Y, EYELET_HOLE_R + 0.75, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(24, 16, 10, 0.72)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawFallbackPortrait(ctx: CanvasRenderingContext2D): void {
  const cx = PORTRAIT_X + PORTRAIT_SIZE / 2;
  const cy = PORTRAIT_Y + PORTRAIT_SIZE / 2;

  // Warm obsidian-copper backdrop.
  const bg = ctx.createRadialGradient(cx, cy - 20, 20, cx, cy, PORTRAIT_SIZE * 0.68);
  bg.addColorStop(0, "#292329");
  bg.addColorStop(0.55, "#17161e");
  bg.addColorStop(1, "#0c0c10");
  ctx.fillStyle = bg;
  ctx.fillRect(PORTRAIT_X, PORTRAIT_Y, PORTRAIT_SIZE, PORTRAIT_SIZE);

  // Subtle rim aura behind silhouette.
  const aura = ctx.createRadialGradient(cx, cy - 18, 36, cx, cy - 18, 175);
  aura.addColorStop(0, "rgba(216, 158, 100, 0.22)");
  aura.addColorStop(1, "rgba(216, 158, 100, 0)");
  ctx.fillStyle = aura;
  ctx.fillRect(PORTRAIT_X, PORTRAIT_Y, PORTRAIT_SIZE, PORTRAIT_SIZE);

  // Shoulders / jacket silhouette (#B7AC99 muted greige matching HeroCharacter).
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 134, PORTRAIT_Y + PORTRAIT_SIZE + 8);
  ctx.quadraticCurveTo(cx - 120, cy + 88, cx - 54, cy + 72);
  ctx.lineTo(cx + 54, cy + 72);
  ctx.quadraticCurveTo(cx + 120, cy + 88, cx + 134, PORTRAIT_Y + PORTRAIT_SIZE + 8);
  ctx.closePath();
  const jacketGrad = ctx.createLinearGradient(cx, cy + 68, cx, PORTRAIT_Y + PORTRAIT_SIZE);
  jacketGrad.addColorStop(0, "#b8ae9c");
  jacketGrad.addColorStop(1, "#6f675b");
  ctx.fillStyle = jacketGrad;
  ctx.fill();

  // Neck.
  ctx.beginPath();
  traceRoundedRect(ctx, cx - 32, cy + 28, 64, 62, 24);
  ctx.fillStyle = "#c8c9d0";
  ctx.fill();

  // Chrome head silhouette.
  ctx.beginPath();
  traceRoundedRect(ctx, cx - 70, cy - 102, 140, 154, 64);
  const chromeHead = ctx.createLinearGradient(cx - 70, cy - 102, cx + 70, cy + 52);
  chromeHead.addColorStop(0, "#ededf2");
  chromeHead.addColorStop(0.55, "#b7bac4");
  chromeHead.addColorStop(1, "#7b7f8c");
  ctx.fillStyle = chromeHead;
  ctx.fill();
  ctx.strokeStyle = "rgba(216, 158, 100, 0.45)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Curly top hair crest echoing the sketch & mascot silhouette.
  ctx.beginPath();
  ctx.moveTo(cx - 68, cy - 68);
  ctx.quadraticCurveTo(cx - 72, cy - 122, cx - 36, cy - 118);
  ctx.quadraticCurveTo(cx - 18, cy - 134, cx + 4, cy - 120);
  ctx.quadraticCurveTo(cx + 30, cy - 134, cx + 52, cy - 114);
  ctx.quadraticCurveTo(cx + 76, cy - 104, cx + 68, cy - 68);
  ctx.quadraticCurveTo(cx, cy - 82, cx - 68, cy - 68);
  ctx.closePath();
  ctx.fillStyle = "#26252e";
  ctx.fill();

  // Signature round glasses with warm copper accent rim.
  ctx.strokeStyle = "#d89e64";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx - 28, cy - 28, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + 28, cy - 28, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 6, cy - 28);
  ctx.lineTo(cx + 6, cy - 28);
  ctx.stroke();

  // Eyes & warm smile.
  ctx.fillStyle = "#191820";
  ctx.beginPath();
  ctx.arc(cx - 28, cy - 28, 5, 0, Math.PI * 2);
  ctx.arc(cx + 28, cy - 28, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy + 8, 18, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.strokeStyle = "#2b2a34";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

function drawPortraitFrame(
  ctx: CanvasRenderingContext2D,
  avatar: HTMLImageElement | null,
): void {
  // Subtle recessed backing + copper rim glow behind the portrait frame.
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  ctx.beginPath();
  traceRoundedRect(ctx, PORTRAIT_X, PORTRAIT_Y, PORTRAIT_SIZE, PORTRAIT_SIZE, PORTRAIT_RADIUS);
  ctx.fillStyle = "#0b0b0f";
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  traceRoundedRect(ctx, PORTRAIT_X, PORTRAIT_Y, PORTRAIT_SIZE, PORTRAIT_SIZE, PORTRAIT_RADIUS);
  ctx.clip();

  if (avatar) {
    // Cover-fit square crop centered on the portrait.
    const srcRatio = avatar.naturalWidth / avatar.naturalHeight;
    let sx = 0;
    let sy = 0;
    let sw = avatar.naturalWidth;
    let sh = avatar.naturalHeight;

    if (srcRatio > 1) {
      sw = avatar.naturalHeight;
      sx = (avatar.naturalWidth - sw) / 2;
    } else if (srcRatio < 1) {
      sh = avatar.naturalWidth;
      sy = (avatar.naturalHeight - sh) / 2;
    }

    ctx.drawImage(
      avatar,
      sx,
      sy,
      sw,
      sh,
      PORTRAIT_X,
      PORTRAIT_Y,
      PORTRAIT_SIZE,
      PORTRAIT_SIZE,
    );
  } else {
    drawFallbackPortrait(ctx);
  }

  // Subtle inner edge vignette so the portrait sits cleanly inside its frame.
  const vignette = ctx.createRadialGradient(
    CENTER_X,
    PORTRAIT_Y + PORTRAIT_SIZE / 2,
    PORTRAIT_SIZE * 0.34,
    CENTER_X,
    PORTRAIT_Y + PORTRAIT_SIZE / 2,
    PORTRAIT_SIZE * 0.72,
  );
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.26)");
  ctx.fillStyle = vignette;
  ctx.fillRect(PORTRAIT_X, PORTRAIT_Y, PORTRAIT_SIZE, PORTRAIT_SIZE);

  ctx.restore();

  // Warm copper-tinted rim border.
  ctx.save();
  ctx.beginPath();
  traceRoundedRect(
    ctx,
    PORTRAIT_X + 1.25,
    PORTRAIT_Y + 1.25,
    PORTRAIT_SIZE - 2.5,
    PORTRAIT_SIZE - 2.5,
    PORTRAIT_RADIUS - 1.25,
  );
  const rimGrad = ctx.createLinearGradient(
    PORTRAIT_X,
    PORTRAIT_Y,
    PORTRAIT_X + PORTRAIT_SIZE,
    PORTRAIT_Y + PORTRAIT_SIZE,
  );
  rimGrad.addColorStop(0, "rgba(216, 158, 100, 0.72)");
  rimGrad.addColorStop(0.5, "rgba(216, 158, 100, 0.34)");
  rimGrad.addColorStop(1, "rgba(216, 158, 100, 0.56)");
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  layout: TextLayout,
  boxTop: number,
  boxHeight: number,
  fontWeight: number,
  fontFamily: string,
  fillStyle: string,
): void {
  ctx.save();
  ctx.font = `${fontWeight} ${layout.fontSize}px ${fontFamily}`;
  ctx.fillStyle = fillStyle;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const totalHeight = layout.lines.length * layout.lineHeight;
  const firstCenterY = boxTop + (boxHeight - totalHeight) / 2 + layout.lineHeight / 2;

  for (let i = 0; i < layout.lines.length; i += 1) {
    ctx.fillText(layout.lines[i], CENTER_X, firstCenterY + i * layout.lineHeight);
  }
  ctx.restore();
}

export async function renderNoteTagBlob(input: NoteTagInput): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("Note tag rendering requires a browser document.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context.");
  }

  const [fonts, avatar] = await Promise.all([
    resolveSiteFonts(),
    loadAvatarImage(AVATAR_SRC),
  ]);

  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // Layer 1: Cord behind tag top edge + inside punched eyelet.
  drawBackCordLoop(ctx);

  // Layer 2: Tactile obsidian + copper hang tag body with punched grommet.
  drawTagBody(ctx);

  // Layer 3: Front cord passing out of eyelet up to the tied knot.
  drawFrontCordAndKnot(ctx);

  // Layer 4: Upper section — Comment content (strictly plain text via fillText).
  const messageLayout = layoutMessageText(ctx, input.message, fonts.body);
  drawTextBlock(
    ctx,
    messageLayout,
    MSG_BOX_TOP,
    MSG_BOX_HEIGHT,
    500,
    fonts.body,
    "#F5F5F7",
  );

  // Layer 5: Center section — Rounded-square framed hxever portrait.
  drawPortraitFrame(ctx, avatar);

  // Layer 6: Lower section — Signature name + subtle hankhsu.com micro-caption.
  const signatureLayout = layoutSignatureText(ctx, input.signature, fonts.display);
  drawTextBlock(
    ctx,
    signatureLayout,
    SIG_BOX_TOP,
    SIG_BOX_HEIGHT,
    600,
    fonts.display,
    "#D89E64",
  );

  ctx.save();
  ctx.font = `500 20px ${fonts.mono}`;
  ctx.fillStyle = "rgba(245, 245, 247, 0.36)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("hankhsu.com", CENTER_X, CAPTION_Y);
  ctx.restore();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Failed to export comment tag PNG."));
      }
    }, "image/png");
  });
}

export async function downloadNoteTag(input: NoteTagInput): Promise<void> {
  if (typeof document === "undefined") {
    throw new Error("Note tag download requires a browser document.");
  }

  const blob = await renderNoteTagBlob(input);
  const safeId = sanitizeFileId(input.id);
  const url = URL.createObjectURL(blob);

  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = `hxever-tag-${safeId}.png`;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1500);
  }
}
