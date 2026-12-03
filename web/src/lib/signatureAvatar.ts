export type AvatarPaletteId =
  | "graphite"
  | "slate-blue"
  | "oxide-copper"
  | "moss"
  | "plum"
  | "warm-stone";

export interface AvatarPalette {
  id: AvatarPaletteId | "neutral";
  face: string;
  text: string;
  rim: string;
}

export const AVATAR_PALETTES: readonly AvatarPalette[] = [
  { id: "graphite", face: "#23252A", text: "#ECEEF2", rim: "#787E8C" },
  { id: "slate-blue", face: "#1E2633", text: "#E5EDF8", rim: "#6B85A8" },
  { id: "oxide-copper", face: "#2C2019", text: "#F6E9DA", rim: "#D89E64" },
  { id: "moss", face: "#1E2922", text: "#E4F0E7", rim: "#6E9478" },
  { id: "plum", face: "#2B202C", text: "#F1E6F2", rim: "#9A749E" },
  { id: "warm-stone", face: "#2A2622", text: "#F0ECE4", rim: "#A49888" },
] as const;

export const NEUTRAL_AVATAR_PALETTE: AvatarPalette = {
  id: "neutral",
  face: "#1D1E22",
  text: "#B8BBC2",
  rim: "#4E525C",
};

export const AVATAR_NOTCHES = [12, 3, 6, 9] as const;

export type AvatarNotchClock = (typeof AVATAR_NOTCHES)[number];

export interface SignatureAvatarSpec {
  neutral: boolean;
  monogram: string;
  isCjk: boolean;
  palette: AvatarPalette;
  paletteIndex: number | null;
  notchClock: AvatarNotchClock | null;
  hash: number;
  seed: string;
}

const READABLE_GRAPHEME_RE = /\p{L}|\p{N}/u;
const CJK_GRAPHEME_RE =
  /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/u;

const UTF8_ENCODER = new TextEncoder();
const GRAPHEME_SEGMENTER =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

export function normalizeSignatureForAvatar(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFC");
}

export function fnv1a32Utf8(seed: string): number {
  const bytes = UTF8_ENCODER.encode(seed);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function segmentGraphemes(input: string): string[] {
  if (!input) return [];
  if (GRAPHEME_SEGMENTER) {
    return Array.from(GRAPHEME_SEGMENTER.segment(input), (item) => item.segment);
  }
  return Array.from(input);
}

function isReadableGrapheme(grapheme: string): boolean {
  return READABLE_GRAPHEME_RE.test(grapheme);
}

function isCjkGrapheme(grapheme: string): boolean {
  return CJK_GRAPHEME_RE.test(grapheme);
}

export function generateSignatureAvatar(
  signature?: string | null,
): SignatureAvatarSpec {
  const normalized = normalizeSignatureForAvatar(signature ?? "");
  const seed = normalized.toLocaleLowerCase("en-US");
  const hash = fnv1a32Utf8(seed);

  const tokens = normalized ? normalized.split(" ") : [];
  const meaningfulWords = tokens
    .map((token) => segmentGraphemes(token).filter(isReadableGrapheme))
    .filter((graphemes) => graphemes.length > 0);

  if (meaningfulWords.length === 0) {
    return {
      neutral: true,
      monogram: "",
      isCjk: false,
      palette: NEUTRAL_AVATAR_PALETTE,
      paletteIndex: null,
      notchClock: null,
      hash,
      seed,
    };
  }

  let monogram: string;
  let isCjk: boolean;

  if (meaningfulWords.length >= 2) {
    const first = meaningfulWords[0][0];
    const last = meaningfulWords[meaningfulWords.length - 1][0];
    monogram = first.toLocaleUpperCase() + last.toLocaleUpperCase();
    isCjk = isCjkGrapheme(first) || isCjkGrapheme(last);
  } else {
    const readable = meaningfulWords[0];
    if (
      isCjkGrapheme(readable[0]) &&
      readable.length >= 2 &&
      isCjkGrapheme(readable[1])
    ) {
      monogram = readable[0] + readable[1];
      isCjk = true;
    } else {
      monogram = readable[0].toLocaleUpperCase();
      isCjk = isCjkGrapheme(readable[0]);
    }
  }

  const paletteIndex = hash % AVATAR_PALETTES.length;
  const notchClock =
    AVATAR_NOTCHES[Math.floor(hash / AVATAR_PALETTES.length) % AVATAR_NOTCHES.length];

  return {
    neutral: false,
    monogram,
    isCjk,
    palette: AVATAR_PALETTES[paletteIndex],
    paletteIndex,
    notchClock,
    hash,
    seed,
  };
}
