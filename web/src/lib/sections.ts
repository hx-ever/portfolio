import { SIGNATURE, SECTION_COLORS } from "./palette";

export type Layout = "model-left" | "model-right" | "model-center";

export interface ShowcaseSection {
  index: string; // "01".."05"
  id: string;
  name: string;
  tag: string;
  /** Build summary shown in the Showcase. */
  summary: string;
  /** Technical introduction shown in the full case study. */
  description: string;
  /** Describes the studio render when it is the showcase's default view. */
  studioRenderAlt?: string;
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
  /** the case-study link opens the in-site case study overlay instead of
      navigating. AuraEyez, Land Rover, and Hxkeys Air have full studies (PCB
      viewer + firmware); CoreLink and Arx have minimal studies (description +
      repo link only — no PCB/firmware assets exist for them yet). */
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
    studioRenderAlt: "AuraEyez with a satin silver enclosure, amber knobs, and illuminated OLED eyes",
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
    studioRenderAlt: "Land Rover line-following rover with stacked green circuit boards, a graphite chassis, and knobby tires",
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
    studioRenderAlt: "Hxkeys Air macropad with a midnight navy enclosure, ten blue keycaps, and a rotary knob",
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
    tag: "FINAL YEAR PROJECT — EMBEDDED AI",
    summary: "ESP32 smart-home mesh with on-device sensor fusion for air quality and lighting.",
    studioRenderAlt: "CoreLink silver hub with a temperature and humidity dashboard, flanked by the air and light nodes",
    description:
      "A lightweight AI framework for context-aware smart home networks — ESP32 edge devices running on-device sensor fusion and adaptive logic for air quality and lighting control, without a cloud round-trip.",
    // minimal in-site case study (description + repo link); the repo lives in
    // the study's footer rather than as a direct external card link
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
    studioRenderAlt: "Arx quadcopter hovering in a banked pose, with a graphite frame and rose-tipped propellers",
    description:
      "A four-propeller ESP32 drone, built from an open community design and adapted with a custom-designed 3D-printed frame — phone-controlled flight, hands-on with FC/ESC wiring and build tuning.",
    // minimal in-site case study (description + repo link)
    caseStudy: true,
    accent: SECTION_COLORS.arx.accent,
    layout: "model-right",
    motion: "flies in from above and wobble-corrects into a perpetual hover · props never stop",
  },
];
