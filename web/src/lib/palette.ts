/** Browser chrome mirrors --bg in globals.css. */
export const PAPER = "#EEE8DD";

/** Copper ink for interface accents, and its brighter counterpart for lighting. */
export const SIGNATURE = "#89521E";
export const SIGNATURE_LIGHT = "#D89E64";

interface SectionColor {
  accent: string;
  rgb: string;
  modelAccent: string;
  modelRgb?: string;
}

export const SECTION_COLORS = {
  auraeyez: { accent: SIGNATURE, rgb: "137,82,30", modelAccent: SIGNATURE_LIGHT },
  landrover: { accent: "#3D651F", rgb: "61,101,31", modelAccent: "#83C25D" },
  hxkeysair: { accent: "#256A70", rgb: "37,106,112", modelAccent: "#51BEC8" },
  corelink: { accent: "#5F4AA0", rgb: "95,74,160", modelAccent: "#917EDD", modelRgb: "145,126,221" },
  arx: { accent: "#A03E51", rgb: "160,62,81", modelAccent: "#DC7482" },
} satisfies Record<"auraeyez" | "landrover" | "hxkeysair" | "corelink" | "arx",
  SectionColor
>;
