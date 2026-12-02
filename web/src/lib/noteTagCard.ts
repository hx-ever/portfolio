"use client";

export interface NoteTagInput {
  id: string;
  message: string;
  signature?: string | null;
}

const TEMPLATE_SRC = "/hxever-tag-template.jpg";
const AVATAR_SRC = "/hxever-avatar.png";

// Exact pixel dimensions & layout coordinates for /hxever-tag-template.jpg (1104x1372).
const TEMPLATE_WIDTH = 1104;
const TEMPLATE_HEIGHT = 1372;

const PHOTO_MSG_BOX = {
  left: 276,
  top: 434,
  width: 550,
  height: 276,
  centerX: 551,
} as const;

const PHOTO_AVATAR_BOX = {
  x: 422,
  y: 740,
  width: 260,
  height: 268,
  cornerRadius: 40,
} as const;

const PHOTO_NAME_REGION = {
  centerX: 551,
  baselineY: 1092,
  maxWidth: 550,
  safeTop: 1034,
  safeBottom: 1118,
} as const;

const PHOTO_SITE_LINK = {
  centerX: 551,
  baselineY: 1150,
} as const;

const PHOTO_MSG_COLOR = "#f1e2c6";
const PHOTO_NAME_COLOR = "#a8a49b";
const PHOTO_LINK_COLOR = "rgba(168, 164, 155, 0.58)";

// Procedural fallback geometry (used only if /hxever-tag-template.jpg fails to load).
const FALLBACK_CANVAS_WIDTH = 1080;
const FALLBACK_CANVAS_HEIGHT = 1560;
const TAG_X = 110;
const TAG_Y = 240;
const TAG_W = 860;
const TAG_H = 1220;
const TAG_RADIUS = 64;
const FALLBACK_CENTER_X = FALLBACK_CANVAS_WIDTH / 2;
const EYELET_Y = TAG_Y + 70;
const EYELET_HOLE_R = 19;
const GROMMET_OUTER_R = 32;
const FALLBACK_MSG_TOP = 374;
const FALLBACK_MSG_HEIGHT = 322;
const FALLBACK_MSG_MAX_WIDTH = 716;
const FALLBACK_PORTRAIT_SIZE = 420;
const FALLBACK_PORTRAIT_X = FALLBACK_CENTER_X - FALLBACK_PORTRAIT_SIZE / 2;
const FALLBACK_PORTRAIT_Y = 734;
const FALLBACK_PORTRAIT_RADIUS = 56;
const FALLBACK_SIG_TOP = 1188;
const FALLBACK_SIG_HEIGHT = 164;
const FALLBACK_SIG_MAX_WIDTH = 700;
const FALLBACK_CAPTION_Y = 1406;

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
            document.fonts.load(`700 44px ${display}`),
            document.fonts.load(`500 32px ${body}`),
            document.fonts.load(`500 18px ${mono}`),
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

function loadCanvasImage(src: string): Promise<HTMLImageElement | null> {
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
  fontWeight: number,
  maxWidth: number,
  maxHeight: number,
  scale = 1,
): TextLayout {
  const cleaned = sanitizeRenderText(rawMessage).trim() || " ";
  const charCount = segmentGraphemes(cleaned).length;

  let baseStartSize = 50;
  if (charCount > 115) {
    baseStartSize = 32;
  } else if (charCount > 65) {
    baseStartSize = 36;
  } else if (charCount > 24) {
    baseStartSize = 42;
  }

  const startSize = Math.round(baseStartSize * scale);
  const minSize = Math.max(14, Math.round(16 * scale));
  const step = Math.max(1, Math.round(2 * scale));

  for (let size = startSize; size >= minSize; size -= step) {
    const lineHeight = Math.round(size * 1.32);
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, cleaned, maxWidth);
    const totalHeight = lines.length * lineHeight;

    const widestOk = lines.every((line) => ctx.measureText(line).width <= maxWidth + 1);
    if (totalHeight <= maxHeight && widestOk) {
      return { fontSize: size, lineHeight, lines };
    }
  }

  const fallbackSize = minSize;
  const fallbackLineHeight = Math.round(fallbackSize * 1.3);
  ctx.font = `${fontWeight} ${fallbackSize}px ${fontFamily}`;
  const rawLines = wrapTextLines(ctx, cleaned, maxWidth);
  const maxLines = Math.max(1, Math.floor(maxHeight / fallbackLineHeight));
  const lines = clampLinesWithEllipsis(ctx, rawLines, maxLines, maxWidth);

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
  fontWeight: number,
  maxWidth: number,
  maxHeight: number,
  singleMaxSize = 32,
  singleMinSize = 24,
  multiMaxSize = 24,
  multiMinSize = 18,
): TextLayout {
  const cleaned = sanitizeRenderText(rawSignature ?? "")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const displayName = cleaned || "Anonymous";

  for (let size = singleMaxSize; size >= singleMinSize; size -= 2) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    if (ctx.measureText(displayName).width <= maxWidth) {
      return {
        fontSize: size,
        lineHeight: Math.round(size * 1.25),
        lines: [displayName],
      };
    }
  }

  for (let size = multiMaxSize; size >= multiMinSize; size -= 2) {
    const lineHeight = Math.round(size * 1.25);
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, displayName, maxWidth);
    if (
      lines.length * lineHeight <= maxHeight &&
      lines.every((line) => ctx.measureText(line).width <= maxWidth + 1)
    ) {
      return { fontSize: size, lineHeight, lines };
    }
  }

  const fallbackSize = multiMinSize;
  const fallbackLineHeight = Math.round(fallbackSize * 1.24);
  ctx.font = `${fontWeight} ${fallbackSize}px ${fontFamily}`;
  const maxLines = Math.max(1, Math.floor(maxHeight / fallbackLineHeight));
  const lines = clampLinesWithEllipsis(
    ctx,
    wrapTextLines(ctx, displayName, maxWidth),
    maxLines,
    maxWidth,
  );

  return {
    fontSize: fallbackSize,
    lineHeight: fallbackLineHeight,
    lines,
  };
}

function drawCenteredTextBlock(
  ctx: CanvasRenderingContext2D,
  layout: TextLayout,
  centerX: number,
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
    ctx.fillText(layout.lines[i], centerX, firstCenterY + i * layout.lineHeight);
  }
  ctx.restore();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const srcRatio = img.naturalWidth / img.naturalHeight;
  const dstRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (srcRatio > dstRatio) {
    sw = img.naturalHeight * dstRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else if (srcRatio < dstRatio) {
    sh = img.naturalWidth / dstRatio;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawFallbackPortrait(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const s = Math.min(w, h) / 420;

  const bg = ctx.createRadialGradient(cx, cy - 20 * s, 20 * s, cx, cy, Math.max(w, h) * 0.68);
  bg.addColorStop(0, "#292329");
  bg.addColorStop(0.55, "#17161e");
  bg.addColorStop(1, "#0c0c10");
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const aura = ctx.createRadialGradient(cx, cy - 18 * s, 36 * s, cx, cy - 18 * s, 175 * s);
  aura.addColorStop(0, "rgba(216, 158, 100, 0.22)");
  aura.addColorStop(1, "rgba(216, 158, 100, 0)");
  ctx.fillStyle = aura;
  ctx.fillRect(x, y, w, h);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 134 * s, y + h + 8 * s);
  ctx.quadraticCurveTo(cx - 120 * s, cy + 88 * s, cx - 54 * s, cy + 72 * s);
  ctx.lineTo(cx + 54 * s, cy + 72 * s);
  ctx.quadraticCurveTo(cx + 120 * s, cy + 88 * s, cx + 134 * s, y + h + 8 * s);
  ctx.closePath();
  const jacketGrad = ctx.createLinearGradient(cx, cy + 68 * s, cx, y + h);
  jacketGrad.addColorStop(0, "#b8ae9c");
  jacketGrad.addColorStop(1, "#6f675b");
  ctx.fillStyle = jacketGrad;
  ctx.fill();

  ctx.beginPath();
  traceRoundedRect(ctx, cx - 32 * s, cy + 28 * s, 64 * s, 62 * s, 24 * s);
  ctx.fillStyle = "#c8c9d0";
  ctx.fill();

  ctx.beginPath();
  traceRoundedRect(ctx, cx - 70 * s, cy - 102 * s, 140 * s, 154 * s, 64 * s);
  const chromeHead = ctx.createLinearGradient(cx - 70 * s, cy - 102 * s, cx + 70 * s, cy + 52 * s);
  chromeHead.addColorStop(0, "#ededf2");
  chromeHead.addColorStop(0.55, "#b7bac4");
  chromeHead.addColorStop(1, "#7b7f8c");
  ctx.fillStyle = chromeHead;
  ctx.fill();
  ctx.strokeStyle = "rgba(216, 158, 100, 0.45)";
  ctx.lineWidth = Math.max(1.5, 2 * s);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - 68 * s, cy - 68 * s);
  ctx.quadraticCurveTo(cx - 72 * s, cy - 122 * s, cx - 36 * s, cy - 118 * s);
  ctx.quadraticCurveTo(cx - 18 * s, cy - 134 * s, cx + 4 * s, cy - 120 * s);
  ctx.quadraticCurveTo(cx + 30 * s, cy - 134 * s, cx + 52 * s, cy - 114 * s);
  ctx.quadraticCurveTo(cx + 76 * s, cy - 104 * s, cx + 68 * s, cy - 68 * s);
  ctx.quadraticCurveTo(cx, cy - 82 * s, cx - 68 * s, cy - 68 * s);
  ctx.closePath();
  ctx.fillStyle = "#26252e";
  ctx.fill();

  ctx.strokeStyle = "#d89e64";
  ctx.lineWidth = Math.max(2.5, 5 * s);
  ctx.beginPath();
  ctx.arc(cx - 28 * s, cy - 28 * s, 22 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + 28 * s, cy - 28 * s, 22 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 6 * s, cy - 28 * s);
  ctx.lineTo(cx + 6 * s, cy - 28 * s);
  ctx.stroke();

  ctx.fillStyle = "#191820";
  ctx.beginPath();
  ctx.arc(cx - 28 * s, cy - 28 * s, 5 * s, 0, Math.PI * 2);
  ctx.arc(cx + 28 * s, cy - 28 * s, 5 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy + 8 * s, 18 * s, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.strokeStyle = "#2b2a34";
  ctx.lineWidth = Math.max(2.5, 4.5 * s);
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

function renderPhotoTemplateTag(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  templateImg: HTMLImageElement,
  avatar: HTMLImageElement | null,
  fonts: ResolvedFonts,
  input: NoteTagInput,
): void {
  const width = templateImg.naturalWidth || TEMPLATE_WIDTH;
  const height = templateImg.naturalHeight || TEMPLATE_HEIGHT;
  canvas.width = width;
  canvas.height = height;

  const sx = width / TEMPLATE_WIDTH;
  const sy = height / TEMPLATE_HEIGHT;
  const scale = Math.min(sx, sy);

  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 1. Full-bleed cleaned photographic hang-tag template.
  ctx.drawImage(templateImg, 0, 0, width, height);

  // 2. Upper comment content inside the safe box (below copper eyelet, above avatar).
  const msgTop = PHOTO_MSG_BOX.top * sy;
  const msgWidth = PHOTO_MSG_BOX.width * sx;
  const msgHeight = PHOTO_MSG_BOX.height * sy;
  const msgCenterX = PHOTO_MSG_BOX.centerX * sx;

  const messageLayout = layoutMessageText(
    ctx,
    input.message,
    fonts.display,
    700,
    msgWidth,
    msgHeight,
    scale * 0.84,
  );
  drawCenteredTextBlock(
    ctx,
    messageLayout,
    msgCenterX,
    msgTop,
    msgHeight,
    700,
    fonts.display,
    PHOTO_MSG_COLOR,
  );

  // 3. Rounded-square avatar inner window inside the photographic copper rim.
  const avX = PHOTO_AVATAR_BOX.x * sx;
  const avY = PHOTO_AVATAR_BOX.y * sy;
  const avW = PHOTO_AVATAR_BOX.width * sx;
  const avH = PHOTO_AVATAR_BOX.height * sy;
  const avR = PHOTO_AVATAR_BOX.cornerRadius * scale;

  ctx.save();
  ctx.beginPath();
  traceRoundedRect(ctx, avX, avY, avW, avH, avR);
  ctx.clip();

  // Solid obsidian base guarantees 100% replacement of the placeholder portrait.
  ctx.fillStyle = "#121218";
  ctx.fillRect(avX, avY, avW, avH);

  if (avatar) {
    drawCoverImage(ctx, avatar, avX, avY, avW, avH);
  } else {
    drawFallbackPortrait(ctx, avX, avY, avW, avH);
  }

  // Subtle recessed inner vignette so the portrait seats naturally into the copper bezel.
  const avCenterX = avX + avW / 2;
  const avCenterY = avY + avH / 2;
  const innerShade = ctx.createRadialGradient(
    avCenterX,
    avCenterY,
    Math.min(avW, avH) * 0.34,
    avCenterX,
    avCenterY,
    Math.max(avW, avH) * 0.72,
  );
  innerShade.addColorStop(0, "rgba(0, 0, 0, 0)");
  innerShade.addColorStop(1, "rgba(0, 0, 0, 0.32)");
  ctx.fillStyle = innerShade;
  ctx.fillRect(avX, avY, avW, avH);

  // Delicate inner seam shadow right next to the photographic copper rim.
  ctx.beginPath();
  traceRoundedRect(ctx, avX + 0.5, avY + 0.5, avW - 1, avH - 1, Math.max(0, avR - 0.5));
  ctx.strokeStyle = "rgba(18, 12, 8, 0.48)";
  ctx.lineWidth = Math.max(1.5, 2 * scale);
  ctx.stroke();
  ctx.restore();

  // 4. Lower section — Name centered beneath the portrait frame.
  const nameCenterX = PHOTO_NAME_REGION.centerX * sx;
  const nameBaselineY = PHOTO_NAME_REGION.baselineY * sy;
  const nameMaxWidth = PHOTO_NAME_REGION.maxWidth * sx;
  const nameSafeTop = PHOTO_NAME_REGION.safeTop * sy;
  const nameSafeBottom = PHOTO_NAME_REGION.safeBottom * sy;

  const signatureLayout = layoutSignatureText(
    ctx,
    input.signature,
    fonts.body,
    500,
    nameMaxWidth,
    nameSafeBottom - nameSafeTop,
    Math.round(30 * scale),
    Math.round(22 * scale),
    Math.round(22 * scale),
    Math.round(16 * scale),
  );

  if (signatureLayout.lines.length === 1) {
    ctx.save();
    ctx.font = `500 ${signatureLayout.fontSize}px ${fonts.body}`;
    ctx.fillStyle = PHOTO_NAME_COLOR;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(signatureLayout.lines[0], nameCenterX, nameBaselineY);
    ctx.restore();
  } else {
    drawCenteredTextBlock(
      ctx,
      signatureLayout,
      nameCenterX,
      nameSafeTop,
      nameSafeBottom - nameSafeTop,
      500,
      fonts.body,
      PHOTO_NAME_COLOR,
    );
  }

  // 5. Quiet website caption near the bottom edge above the copper rim.
  ctx.save();
  ctx.font = `500 ${Math.round(17 * scale)}px ${fonts.mono}`;
  ctx.fillStyle = PHOTO_LINK_COLOR;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("hankhsu.com", PHOTO_SITE_LINK.centerX * sx, PHOTO_SITE_LINK.baselineY * sy);
  ctx.restore();
}

// --- Procedural fallback renderer (invoked only if /hxever-tag-template.jpg fails to load) ---

function buildTagBodyWithHolePath(): Path2D {
  const path = new Path2D();
  traceRoundedRect(path, TAG_X, TAG_Y, TAG_W, TAG_H, TAG_RADIUS);
  path.moveTo(FALLBACK_CENTER_X + EYELET_HOLE_R, EYELET_Y);
  path.arc(FALLBACK_CENTER_X, EYELET_Y, EYELET_HOLE_R, 0, Math.PI * 2, true);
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

  ctx.beginPath();
  buildPath();
  ctx.strokeStyle = "rgba(10, 9, 13, 0.56)";
  ctx.lineWidth = width + 3;
  ctx.stroke();

  ctx.beginPath();
  buildPath();
  ctx.strokeStyle = shadeFactor < 1 ? "#3a312b" : "#56493f";
  ctx.lineWidth = width;
  ctx.stroke();

  ctx.beginPath();
  buildPath();
  ctx.strokeStyle = shadeFactor < 1 ? "#51443c" : "#7c6a5c";
  ctx.lineWidth = width * 0.56;
  ctx.stroke();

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
  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(FALLBACK_CENTER_X + 3, 108);
      ctx.bezierCurveTo(
        FALLBACK_CENTER_X + 64,
        158,
        FALLBACK_CENTER_X + 46,
        224,
        FALLBACK_CENTER_X + 10,
        EYELET_Y - 2,
      );
    },
    11,
    0.85,
  );
}

function drawFrontCordAndKnot(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.clip(buildTagBodyWithHolePath(), "evenodd");
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0, 0, 0, 0.58)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.moveTo(FALLBACK_CENTER_X + 1, EYELET_Y + 15);
  ctx.bezierCurveTo(
    FALLBACK_CENTER_X - 22,
    EYELET_Y + 28,
    FALLBACK_CENTER_X - 32,
    TAG_Y + 16,
    FALLBACK_CENTER_X - 42,
    214,
  );
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.restore();

  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(FALLBACK_CENTER_X + 1, EYELET_Y + 15);
      ctx.bezierCurveTo(
        FALLBACK_CENTER_X - 22,
        EYELET_Y + 28,
        FALLBACK_CENTER_X - 32,
        TAG_Y + 16,
        FALLBACK_CENTER_X - 42,
        214,
      );
      ctx.bezierCurveTo(
        FALLBACK_CENTER_X - 58,
        166,
        FALLBACK_CENTER_X - 44,
        128,
        FALLBACK_CENTER_X - 3,
        106,
      );
    },
    11,
    1,
  );

  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(FALLBACK_CENTER_X - 14, EYELET_Y + 16);
      ctx.quadraticCurveTo(
        FALLBACK_CENTER_X + 1,
        EYELET_Y + 24,
        FALLBACK_CENTER_X + 13,
        EYELET_Y + 12,
      );
    },
    9,
    0.95,
  );

  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(FALLBACK_CENTER_X - 4, 94);
      ctx.quadraticCurveTo(FALLBACK_CENTER_X - 18, 64, FALLBACK_CENTER_X - 28, 42);
    },
    9.5,
    0.92,
  );
  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(FALLBACK_CENTER_X + 4, 94);
      ctx.quadraticCurveTo(FALLBACK_CENTER_X + 17, 60, FALLBACK_CENTER_X + 30, 34);
    },
    9.5,
    1,
  );

  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(FALLBACK_CENTER_X - 14, 96);
      ctx.bezierCurveTo(
        FALLBACK_CENTER_X - 6,
        86,
        FALLBACK_CENTER_X + 14,
        90,
        FALLBACK_CENTER_X + 15,
        104,
      );
    },
    13,
    0.88,
  );

  ctx.save();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(FALLBACK_CENTER_X - 13, 105);
  ctx.quadraticCurveTo(FALLBACK_CENTER_X, 99, FALLBACK_CENTER_X + 14, 97);
  ctx.strokeStyle = "rgba(8, 7, 10, 0.55)";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();

  strokeCordSegment(
    ctx,
    () => {
      ctx.moveTo(FALLBACK_CENTER_X - 15, 105);
      ctx.bezierCurveTo(
        FALLBACK_CENTER_X - 8,
        114,
        FALLBACK_CENTER_X + 10,
        110,
        FALLBACK_CENTER_X + 14,
        96,
      );
    },
    13,
    1,
  );
}

function drawProceduralTagBody(ctx: CanvasRenderingContext2D): void {
  const tagWithHole = buildTagBodyWithHolePath();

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

  ctx.save();
  ctx.clip(tagWithHole, "evenodd");

  const surfaceGrad = ctx.createLinearGradient(TAG_X, TAG_Y, TAG_X + TAG_W * 0.25, TAG_Y + TAG_H);
  surfaceGrad.addColorStop(0, "#191820");
  surfaceGrad.addColorStop(0.45, "#131319");
  surfaceGrad.addColorStop(1, "#0e0e13");
  ctx.fillStyle = surfaceGrad;
  ctx.fillRect(TAG_X, TAG_Y, TAG_W, TAG_H);

  const copperGlow = ctx.createRadialGradient(
    FALLBACK_CENTER_X,
    FALLBACK_PORTRAIT_Y + FALLBACK_PORTRAIT_SIZE * 0.35,
    40,
    FALLBACK_CENTER_X,
    FALLBACK_PORTRAIT_Y + FALLBACK_PORTRAIT_SIZE * 0.35,
    540,
  );
  copperGlow.addColorStop(0, "rgba(216, 158, 100, 0.065)");
  copperGlow.addColorStop(0.55, "rgba(216, 158, 100, 0.02)");
  copperGlow.addColorStop(1, "rgba(216, 158, 100, 0)");
  ctx.fillStyle = copperGlow;
  ctx.fillRect(TAG_X, TAG_Y, TAG_W, TAG_H);

  const topHighlight = ctx.createLinearGradient(TAG_X, TAG_Y, TAG_X, TAG_Y + 120);
  topHighlight.addColorStop(0, "rgba(255, 255, 255, 0.06)");
  topHighlight.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = topHighlight;
  ctx.fillRect(TAG_X, TAG_Y, TAG_W, 120);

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

  ctx.save();
  ctx.beginPath();
  ctx.arc(FALLBACK_CENTER_X, EYELET_Y, GROMMET_OUTER_R, 0, Math.PI * 2);
  ctx.arc(FALLBACK_CENTER_X, EYELET_Y, EYELET_HOLE_R, 0, Math.PI * 2, true);
  const grommetGrad = ctx.createLinearGradient(
    FALLBACK_CENTER_X - GROMMET_OUTER_R,
    EYELET_Y - GROMMET_OUTER_R,
    FALLBACK_CENTER_X + GROMMET_OUTER_R,
    EYELET_Y + GROMMET_OUTER_R,
  );
  grommetGrad.addColorStop(0, "#e6b480");
  grommetGrad.addColorStop(0.45, "#a77547");
  grommetGrad.addColorStop(1, "#5d3e23");
  ctx.fillStyle = grommetGrad;
  ctx.fill("evenodd");

  ctx.beginPath();
  ctx.arc(FALLBACK_CENTER_X, EYELET_Y, GROMMET_OUTER_R, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(FALLBACK_CENTER_X, EYELET_Y, EYELET_HOLE_R + 0.75, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(24, 16, 10, 0.72)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function renderProceduralFallbackTag(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  avatar: HTMLImageElement | null,
  fonts: ResolvedFonts,
  input: NoteTagInput,
): void {
  canvas.width = FALLBACK_CANVAS_WIDTH;
  canvas.height = FALLBACK_CANVAS_HEIGHT;

  ctx.clearRect(0, 0, FALLBACK_CANVAS_WIDTH, FALLBACK_CANVAS_HEIGHT);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  drawBackCordLoop(ctx);
  drawProceduralTagBody(ctx);
  drawFrontCordAndKnot(ctx);

  const messageLayout = layoutMessageText(
    ctx,
    input.message,
    fonts.body,
    500,
    FALLBACK_MSG_MAX_WIDTH,
    FALLBACK_MSG_HEIGHT,
  );
  drawCenteredTextBlock(
    ctx,
    messageLayout,
    FALLBACK_CENTER_X,
    FALLBACK_MSG_TOP,
    FALLBACK_MSG_HEIGHT,
    500,
    fonts.body,
    PHOTO_MSG_COLOR,
  );

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  ctx.beginPath();
  traceRoundedRect(
    ctx,
    FALLBACK_PORTRAIT_X,
    FALLBACK_PORTRAIT_Y,
    FALLBACK_PORTRAIT_SIZE,
    FALLBACK_PORTRAIT_SIZE,
    FALLBACK_PORTRAIT_RADIUS,
  );
  ctx.fillStyle = "#0b0b0f";
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  traceRoundedRect(
    ctx,
    FALLBACK_PORTRAIT_X,
    FALLBACK_PORTRAIT_Y,
    FALLBACK_PORTRAIT_SIZE,
    FALLBACK_PORTRAIT_SIZE,
    FALLBACK_PORTRAIT_RADIUS,
  );
  ctx.clip();

  if (avatar) {
    drawCoverImage(
      ctx,
      avatar,
      FALLBACK_PORTRAIT_X,
      FALLBACK_PORTRAIT_Y,
      FALLBACK_PORTRAIT_SIZE,
      FALLBACK_PORTRAIT_SIZE,
    );
  } else {
    drawFallbackPortrait(
      ctx,
      FALLBACK_PORTRAIT_X,
      FALLBACK_PORTRAIT_Y,
      FALLBACK_PORTRAIT_SIZE,
      FALLBACK_PORTRAIT_SIZE,
    );
  }

  const vignette = ctx.createRadialGradient(
    FALLBACK_CENTER_X,
    FALLBACK_PORTRAIT_Y + FALLBACK_PORTRAIT_SIZE / 2,
    FALLBACK_PORTRAIT_SIZE * 0.34,
    FALLBACK_CENTER_X,
    FALLBACK_PORTRAIT_Y + FALLBACK_PORTRAIT_SIZE / 2,
    FALLBACK_PORTRAIT_SIZE * 0.72,
  );
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.26)");
  ctx.fillStyle = vignette;
  ctx.fillRect(
    FALLBACK_PORTRAIT_X,
    FALLBACK_PORTRAIT_Y,
    FALLBACK_PORTRAIT_SIZE,
    FALLBACK_PORTRAIT_SIZE,
  );
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  traceRoundedRect(
    ctx,
    FALLBACK_PORTRAIT_X + 1.25,
    FALLBACK_PORTRAIT_Y + 1.25,
    FALLBACK_PORTRAIT_SIZE - 2.5,
    FALLBACK_PORTRAIT_SIZE - 2.5,
    FALLBACK_PORTRAIT_RADIUS - 1.25,
  );
  const rimGrad = ctx.createLinearGradient(
    FALLBACK_PORTRAIT_X,
    FALLBACK_PORTRAIT_Y,
    FALLBACK_PORTRAIT_X + FALLBACK_PORTRAIT_SIZE,
    FALLBACK_PORTRAIT_Y + FALLBACK_PORTRAIT_SIZE,
  );
  rimGrad.addColorStop(0, "rgba(216, 158, 100, 0.72)");
  rimGrad.addColorStop(0.5, "rgba(216, 158, 100, 0.34)");
  rimGrad.addColorStop(1, "rgba(216, 158, 100, 0.56)");
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  const signatureLayout = layoutSignatureText(
    ctx,
    input.signature,
    fonts.display,
    600,
    FALLBACK_SIG_MAX_WIDTH,
    FALLBACK_SIG_HEIGHT,
    38,
    28,
    30,
    20,
  );
  drawCenteredTextBlock(
    ctx,
    signatureLayout,
    FALLBACK_CENTER_X,
    FALLBACK_SIG_TOP,
    FALLBACK_SIG_HEIGHT,
    600,
    fonts.display,
    PHOTO_NAME_COLOR,
  );

  ctx.save();
  ctx.font = `500 20px ${fonts.mono}`;
  ctx.fillStyle = PHOTO_LINK_COLOR;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("hankhsu.com", FALLBACK_CENTER_X, FALLBACK_CAPTION_Y);
  ctx.restore();
}

export async function renderNoteTagBlob(input: NoteTagInput): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("Note tag rendering requires a browser document.");
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context.");
  }

  const [fonts, templateImg, avatar] = await Promise.all([
    resolveSiteFonts(),
    loadCanvasImage(TEMPLATE_SRC),
    loadCanvasImage(AVATAR_SRC),
  ]);

  if (templateImg) {
    renderPhotoTemplateTag(canvas, ctx, templateImg, avatar, fonts, input);
  } else {
    renderProceduralFallbackTag(canvas, ctx, avatar, fonts, input);
  }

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
