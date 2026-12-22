import { SIGNATURE, SECTION_COLORS } from "./palette";

export type Layout = "model-left" | "model-right" | "model-center";

export interface ShowcaseSection {
  index: string; // "01".."07"
  id: string;
  name: string;
  tag: string;
  /** Build summary shown in the Showcase. */
  summary: string;
  /** Technical introduction shown in the full case study. */
  description: string;
  /** Describes the studio image shown when WebGL is unavailable. */
  studioRenderAlt: string;
  /** case-study link target; an http(s) URL opens in a new tab */
  href?: string;
  /** hover/focus preview panel on the case-study link (glass-pill treatment,
      same interaction language as the Contact dock tooltips). Only sections
      with a real exported asset carry one. */
  preview?: {
    src: string;
    alt: string;
    caption: string;
    /** intrinsic pixel size of the asset (aspect source for layout) */
    width: number;
    height: number;
  };
  /** Opens the in-site case study instead of navigating away. */
  caseStudy?: boolean;
  accent: string;
  layout: Layout;
  motion: string;
}

// The hero + all shared chrome (Contact dock, Experience timeline, live
// status) ride the site's single signature colour.
export const HERO_ACCENT = SIGNATURE;

export const SHOWCASES: ShowcaseSection[] = [
  {
    index: "01",
    id: "auraeyez",
    name: "AuraEyez",
    tag: "PRODUCT — EMBEDDED SYSTEMS",
    summary: "ESP32 desk assistant with a custom PCB, PIR wake, and two-knob controls.",
    description:
      "An ESP32-powered smart assistant with animated RoboEyes on an OLED display, motion-triggered wake behavior, and a two-knob control interface — enclosure, PCB, and firmware built as one system.",
    studioRenderAlt: "AuraEyez desk assistant with two lit eyes and a pair of brass knobs.",
    caseStudy: true,
    accent: SECTION_COLORS.auraeyez.accent,
    layout: "model-left",
    motion: "AuraEyez device rotates with scroll · eyes track cursor · knob hover glow",
  },
  {
    index: "02",
    id: "landrover",
    name: "Land Rover",
    tag: "TEAM LEAD — ROBOTICS",
    summary: "STM32 line-following rover with a hybrid sensor array and dual-loop PID steering.",
    description:
      "An autonomous line-following buggy I led a five-person team to build — STM32 control, dual-loop PID steering, and a hybrid analogue/digital sensor array, engineered from chassis to firmware.",
    studioRenderAlt: "Land Rover from the side, showing the stacked circuit boards and drive wheel.",
    // in-site case study (sensor-board PCB viewer + control-loop firmware
    // view); no public repo for this group project
    caseStudy: true,
    accent: SECTION_COLORS.landrover.accent,
    layout: "model-right",
    motion: "buggy drives in from the right and brakes to a stop · one-time per session",
  },
  {
    index: "03",
    id: "hxkeysair",
    name: "Hxkeys Air",
    tag: "PRODUCT — INPUT DEVICE",
    summary: "10-key RP2040 macropad with a custom PCB, 3D-printed enclosure, and KMK firmware.",
    description:
      "A custom 10-key macropad running KMK firmware on a Seeed Studio XIAO RP2040 — PCB, 3D-printed enclosure, and firmware designed and built as one system.",
    studioRenderAlt: "Hxkeys Air macropad with blue keycaps and a rotary control.",
    // in-site case study (PCB viewer + firmware) — the GitHub repo link
    // lives inside it as the secondary footer link
    caseStudy: true,
    accent: SECTION_COLORS.hxkeysair.accent,
    layout: "model-center",
    motion: "keyboard explodes into keycaps mid-section → reassembles on exit",
  },
  {
    index: "04",
    id: "corelink",
    name: "CoreLink",
    tag: "FINAL YEAR PROJECT — EMBEDDED SYSTEMS",
    summary: "Two wireless sensors and a desk display for checking the room without picking up a phone.",
    studioRenderAlt: "CoreLink hub with a round enclosure and two small sensor modules.",
    description:
      "I wanted to check the air and light in my room without opening another app. I built two battery-powered sensors that send their readings directly to a desk console. A turn of the dial brings up ventilation, light levels or a change in the weather.",
    caseStudy: true,
    accent: SECTION_COLORS.corelink.accent,
    layout: "model-left",
    motion: "hub boots, then link pulses connect each submodule in turn · slow ambient ring while idle · scroll-scrub rotation",
  },
  {
    index: "05",
    id: "arx",
    name: "Arx",
    tag: "BUILD — FPV DRONE",
    summary: "Phone-controlled ESP32 drone with a custom 3D-printed frame and tuned flight controls.",
    studioRenderAlt: "Arx quadcopter with a dark frame and four propellers.",
    description:
      "A four-propeller ESP32 drone, built from an open community design and adapted with a custom-designed 3D-printed frame — phone-controlled flight, hands-on with FC/ESC wiring and build tuning.",
    // minimal in-site case study (description + repo link)
    caseStudy: true,
    accent: SECTION_COLORS.arx.accent,
    layout: "model-right",
    motion: "flies in from above and wobble-corrects into a perpetual hover · props never stop",
  },
  {
    index: "06",
    id: "dragon-claw",
    name: "Dragon Claw Challenge",
    tag: "NUS EDI — INTERACTIVE WEARABLES",
    summary: "A museum game where visitors match a dragon’s claws with their fingers and feel a storm build on their wrist.",
    description:
      "How many claws does the dragon have? It’s an easy detail to miss on a piece of porcelain. Our team at NUS EDI built a game around that question. I programmed the Raspberry Pi to read a visitor’s hand and keep the animation, sound and wristband in sync.",
    studioRenderAlt: "A blue-and-white porcelain dragon plate beside a wristband with four vibration motors.",
    caseStudy: true,
    accent: SECTION_COLORS["dragon-claw"].accent,
    layout: "model-left",
    motion: "The porcelain and band settle together, with a small change of perspective.",
  },
  {
    index: "07",
    id: "smarttag",
    name: "SmartTag",
    tag: "NUS EDI — MASTER’S PROJECT",
    summary: "A luggage tag and wristband designed to wake you if someone carries your bag away on a train.",
    description:
      "Someone slides your suitcase along the rack to make room. Someone else picks it up and walks towards the doors. Which movement should wake you? As the electrical engineer on Team BUGIS at NUS, I’m working on how to tell those two moments apart.",
    studioRenderAlt: "The SmartTag concept with a rounded case and a looped strap.",
    caseStudy: true,
    accent: SECTION_COLORS.smarttag.accent,
    layout: "model-right",
    motion: "The strap turns gently to show the shape of the loop and the tag.",
  },
];
