/** Browser chrome mirrors --bg in globals.css. */
export const PAPER = "#EFF4FF";

/** Electric Blue for controls, with brighter blue for the 3D lights. */
export const SIGNATURE = "#283FF4";
export const SIGNATURE_LIGHT = "#748DFF";

interface SectionColor {
  accent: string;
  modelAccent: string;
  modelRgb?: string;
}

export const SECTION_COLORS = {
  auraeyez: { accent: SIGNATURE, modelAccent: SIGNATURE_LIGHT },
  landrover: { accent: "#243D98", modelAccent: SIGNATURE_LIGHT },
  hxkeysair: { accent: "#005A8C", modelAccent: "#45C5FF" },
  corelink: { accent: "#5F2BC6", modelAccent: "#935EFF", modelRgb: "147,94,255" },
  arx: { accent: "#AE135B", modelAccent: "#FF63AE" },
} satisfies Record<"auraeyez" | "landrover" | "hxkeysair" | "corelink" | "arx",
  SectionColor
>;
