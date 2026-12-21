"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type MouseEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import type { ShowcaseSection } from "@/lib/sections";
import ctaStyles from "./Showcase.module.css";
import styles from "./CaseStudy.module.css";
import { bracketPath, channel, sideHighlight, zoomProgress } from "./pcbMotion";

// ---------------------------------------------------------------------------
// Case-study registry. A section opts in with `caseStudy: true` in
// sections.ts and gets its content from this table, keyed by section id.
// Studies share a header and can include a prototype photo or an interactive
// board viewer, a system diagram, code excerpts, results and a repository.
// ---------------------------------------------------------------------------

interface Capability {
  label: string;
  desc: string;
  /** short verbatim code peek — omitted when the project has no public source */
  snippet?: string;
}

interface FlowStep {
  label: string;
  detail: string;
  alternatives?: { label: string; detail: string }[];
}

interface BoardInspection {
  sides: { id: string; label: string; src: string }[];
  caption: string;
  width: number;
  height: number;
}

interface CaseStudyConfig {
  /** secondary footer link — omitted when there's no public repository */
  repo?: string;
  inspection?: BoardInspection | {
    title: string;
    src: string;
    alt: string;
    width: number;
    height: number;
  };
  systemLabel?: string;
  results?: { label: string; Content: ComponentType };
  firmwareNote?: string;
  Diagram?: ComponentType<{ accent: string }>;
  mobileFlow?: FlowStep[];
  capabilities?: Capability[];
}

// ---- AuraEyez (auraeyez) ------------------------------------------------------

// Snippets are verbatim-trimmed from AuraEyez.ino.
const AURA_CAPABILITIES: Capability[] = [
  {
    label: "Motion-triggered wake",
    desc: "A PIR sensor keeps the OLED alive; ten seconds without motion and the display sleeps until someone walks by.",
    snippet: `if (digitalRead(PIR_PIN) == HIGH) {
  lastMotionTime = now;
  display.ssd1306_command(SSD1306_DISPLAYON);
}
if (now - lastMotionTime > SCREEN_TIMEOUT) {
  display.ssd1306_command(SSD1306_DISPLAYOFF);
  return; // asleep — skip the rest of the loop
}`,
  },
  {
    label: "Live environmental sensing",
    desc: "An HDC1080 supplies temperature and humidity through a two-phase trigger-then-read poll that never blocks the loop.",
    snippet: `// phase 1: kick off a conversion, note the time
Wire.beginTransmission(HDC1080_ADDR);
Wire.write(REG_TEMP);
Wire.endTransmission();
// phase 2 (next pass, >=15 ms later): read it
uint16_t raw  = (Wire.read() << 8) | Wire.read();
float celsius = (raw / 65536.0f) * 165.0f - 40.0f;`,
  },
  {
    label: "Rotary encoder navigation",
    desc: "Quadrature counts wrap around the three-entry menu; pressing the knob commits the highlighted page.",
    snippet: `long pos = (encoder.read() - menuEncoderBaseline) / 4;
if (pos < 0) pos += menuLength;
pos %= menuLength; // wraps around the menu
if (pos != menuSelectedIndex) {
  menuSelectedIndex = pos;
  drawMenu();
}`,
  },
  {
    label: "Animated idle face",
    desc: "RoboEyes drives the main screen — auto-blinking and wandering gaze make the device read as awake, not idle.",
    snippet: `roboEyes.begin(SCREEN_WIDTH, SCREEN_HEIGHT, 60);
roboEyes.setAutoblinker(ON, 3, 2); // blink ~every 3 s
roboEyes.setIdleMode(ON, 2, 2);    // gaze wanders on its own`,
  },
];

/**
 * AuraEyez's actual firmware state machine — glass-chip nodes, hairline
 * edges, the accent reserved for the resting state. Transitions mirror
 * AuraEyes.ino: nav button toggles MAIN↔MENU (and recalls the last page),
 * the encoder selects into the three sub-pages and steps back out, and the
 * PIR boundary gates the whole display.
 */
function AuraDiagram({ accent }: { accent: string }) {
  return (
    <svg
      viewBox="0 0 720 330"
      className={styles.diagram}
      role="img"
      aria-label="Firmware state machine: the nav button toggles between the main face and the menu; the rotary encoder selects the temperature, humidity, or about page and steps back to the menu; a PIR motion boundary wakes the display and sleeps it after ten seconds idle."
    >
      <defs>
        <marker id="cs-arrow" viewBox="0 0 8 8" refX={7} refY={4} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
          <path d="M0,0.8 L7.2,4 L0,7.2 Z" fill="var(--diagram-stroke)" />
        </marker>
      </defs>

      {/* PIR gate: the whole machine only runs while the display is awake */}
      <rect x={12} y={34} width={696} height={284} rx={20} fill="none" stroke="var(--hairline)" strokeDasharray="5 7" />
      <text x={30} y={22} className={styles.diagramNote}>
        PIR motion → display on · sleeps after 10 s without motion
      </text>

      {/* MAIN ↔ MENU */}
      <path d="M 168 160 C 210 128, 250 128, 292 160" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow)" />
      <path d="M 292 192 C 250 224, 210 224, 168 192" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow)" />
      <text x={230} y={118} textAnchor="middle" className={styles.diagramNote}>nav button</text>
      <text x={230} y={244} textAnchor="middle" className={styles.diagramNote}>nav button · recalls last page</text>

      {/* MENU -> sub-pages (encoder select), sub-pages -> MENU (encoder press) */}
      <path d="M 420 160 C 470 120, 500 92, 534 78" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow)" />
      <path d="M 422 172 L 532 172" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow)" />
      <path d="M 420 184 C 470 224, 500 252, 534 266" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow)" />
      <path d="M 534 94 C 496 118, 466 140, 424 160" fill="none" stroke="var(--control-line)" markerEnd="url(#cs-arrow)" />
      <path d="M 532 186 C 500 196, 470 196, 426 186" fill="none" stroke="var(--control-line)" markerEnd="url(#cs-arrow)" />
      <path d="M 534 250 C 496 226, 466 204, 424 184" fill="none" stroke="var(--control-line)" markerEnd="url(#cs-arrow)" />
      <text x={472} y={100} textAnchor="middle" className={styles.diagramNote}>encoder select</text>
      <text x={478} y={214} textAnchor="middle" className={styles.diagramNote}>encoder press · back</text>

      <DiagramNode x={106} y={176} label="MAIN · RoboEyes" accent={accent} />
      <DiagramNode x={358} y={176} label="MENU" />
      <DiagramNode x={596} y={78} label="TEMPERATURE" />
      <DiagramNode x={596} y={172} label="HUMIDITY" />
      <DiagramNode x={596} y={266} label="ABOUT" />
    </svg>
  );
}

// ---- Hxkeys Air (hxkeysair) ---------------------------------------------------

// Snippets are verbatim-trimmed from Firmware/code.py in the KMK repo.
const KEYS_CAPABILITIES: Capability[] = [
  {
    label: "Snap-tap strafe keys",
    desc: "The WASD keys are macros: releasing one instantly taps the opposite direction, so counter-strafes land without the finger dance.",
    snippet: `Astop = KC.MACRO(
    on_press=(Tap(KC.A),),
    on_hold=(Press(KC.A),),
    # releasing A fires a tap of D — the counter-strafe
    on_release=(Release(KC.A), Tap(KC.D)),
)`,
  },
  {
    label: "Two layers, one toggle",
    desc: "KC.TG(1) flips the whole board between a gaming pad and a launcher pad — the same ten keys, two personalities.",
    snippet: `keyboard.keymap = [
    # layer 0 — snap-tap WASD, shift, backspace
    [KC.TG(1), Wstop, KC.E,  KC.R,
     Astop,    Sstop, Dstop, KC.F, ...],
    # layer 1 — app launchers and typing macros
    [KC.TG(1), KC.NO, Email, KC.NO, Arc, ...],
]`,
  },
  {
    label: "Per-layer rotary encoder",
    desc: "The knob is volume and mute on the base layer; on the macro layer the same detents ride the RGB hue instead.",
    snippet: `encoder_handler.map = [
    # layer 0 — volume control
    ((KC.VOLU, KC.VOLD, KC.MUTE),),
    # layer 1 — RGB control
    ((KC.RGB_HUI, KC.RGB_HUD, KC.RGB_TOG),),
]`,
  },
  {
    label: "App-launch & typing macros",
    desc: "One key Spotlight-launches Arc; another types a full address, waiting out the input-method switch between keystrokes.",
    snippet: `Arc = KC.MACRO(
    Press(KC.LGUI), Tap(KC.SPACE),  # Spotlight
    Release(KC.LGUI),
    Tap(KC.A), Tap(KC.R), Tap(KC.C),
    Delay(1000),                    # let results load
    Tap(KC.ENTER),
)`,
  },
];

/**
 * The macropad's firmware topology, in the same diagram language: the 4×3
 * diode matrix and the encoder feed KMK's scan loop, one toggle key flips
 * between the two layers (the board's "states"), and everything leaves as
 * USB HID reports. Layer 0 carries the accent as the resting state.
 */
function KeysDiagram({ accent }: { accent: string }) {
  return (
    <svg
      viewBox="0 0 720 330"
      className={styles.diagram}
      role="img"
      aria-label="Firmware topology: a four-by-three diode matrix and a rotary encoder feed KMK's scan loop; a toggle key switches between layer zero (snap-tap WASD with volume on the encoder) and layer one (launcher macros with RGB hue on the encoder); both layers emit USB HID reports."
    >
      <defs>
        <marker id="cs-arrow2" viewBox="0 0 8 8" refX={7} refY={4} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
          <path d="M0,0.8 L7.2,4 L0,7.2 Z" fill="var(--diagram-stroke)" />
        </marker>
      </defs>

      {/* the whole loop lives on the module */}
      <rect x={12} y={34} width={696} height={284} rx={20} fill="none" stroke="var(--hairline)" strokeDasharray="5 7" />
      <text x={30} y={22} className={styles.diagramNote}>
        Seeed XIAO RP2040 · KMK on CircuitPython
      </text>

      {/* inputs -> layers */}
      <path d="M 172 108 C 220 108, 240 112, 288 118" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow2)" />
      <text x={228} y={96} textAnchor="middle" className={styles.diagramNote}>COL2ROW scan</text>
      <path d="M 172 244 C 216 238, 236 190, 286 142" fill="none" stroke="var(--control-line)" markerEnd="url(#cs-arrow2)" />
      <path d="M 172 258 L 286 258" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow2)" />
      <text x={228} y={186} textAnchor="middle" className={styles.diagramNote}>volume · mute</text>
      <text x={228} y={276} textAnchor="middle" className={styles.diagramNote}>hue · rgb toggle</text>

      {/* layer toggle */}
      <path d="M 344 152 C 336 186, 336 202, 344 236" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow2)" />
      <path d="M 376 236 C 384 202, 384 186, 376 152" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow2)" />
      <text x={360} y={200} textAnchor="middle" className={styles.diagramNote}>TG(1)</text>

      {/* layers -> HID */}
      <path d="M 424 122 C 480 122, 510 148, 546 166" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow2)" />
      <path d="M 424 260 C 480 260, 510 216, 546 190" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow2)" />
      <text x={492} y={112} textAnchor="middle" className={styles.diagramNote}>keys · media</text>
      <text x={492} y={248} textAnchor="middle" className={styles.diagramNote}>macros · rgb</text>

      <DiagramNode x={110} y={108} label="4×3 MATRIX" />
      <DiagramNode x={110} y={252} label="ENCODER" />
      <DiagramNode x={360} y={130} label="LAYER 0 · WASD" accent={accent} />
      <DiagramNode x={360} y={258} label="LAYER 1 · MACROS" />
      <DiagramNode x={610} y={178} label="USB HID" />
    </svg>
  );
}

// ---- Land Rover (landrover) -------------------------------------------------

// No public repository for this one (university group project), so the cards
// carry no code peeks — every claim below is from the team's final report.
const BUGGY_CAPABILITIES: Capability[] = [
  {
    label: "Hybrid sensor array",
    desc: "Two centre analogue TCRT5000s resolve the line continuously to ±17 mm; four digital flanks with trimmer-set thresholds flag hard escapes at ±27 and ±52 mm.",
  },
  {
    label: "Dual-loop control",
    desc: "An outer position PID turns displacement into left/right speed demands; an inner PI loop per wheel holds that speed against disturbances using encoder feedback.",
  },
  {
    label: "Noise-hardened line sensing",
    desc: "Dynamic averaging steadies the displacement signal, and infrared sensors tucked behind the front wheel shrug off ambient light — the buggy runs even in the dark.",
  },
  {
    label: "Bluetooth tuning & race control",
    desc: "An HM10 link streams live variables and retunes PID gains on the fly; the race-day 180° turnaround is triggered over the same link.",
  },
];

/**
 * The buggy's nested control loops, in the same diagram language: the sensor
 * board feeds an outer position PID (the accent — the steering brain), whose
 * differential speed demands are held by per-wheel PI loops closed on the
 * encoders; the buggy's own motion closes the outermost loop by shifting the
 * line under the array.
 */
function BuggyDiagram({ accent }: { accent: string }) {
  return (
    <svg
      viewBox="0 0 720 330"
      className={styles.diagram}
      role="img"
      aria-label="Control topology: the hybrid sensor array measures line displacement, an outer position PID converts it into differential wheel-speed demands, two inner PI loops hold each wheel to its demand using encoder feedback, and the buggy's motion shifts the line under the array, closing the outer loop."
    >
      <defs>
        <marker id="cs-arrow3" viewBox="0 0 8 8" refX={7} refY={4} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
          <path d="M0,0.8 L7.2,4 L0,7.2 Z" fill="var(--diagram-stroke)" />
        </marker>
      </defs>

      <rect x={12} y={34} width={696} height={284} rx={20} fill="none" stroke="var(--hairline)" strokeDasharray="5 7" />
      <text x={30} y={22} className={styles.diagramNote}>
        Nucleo STM32F401RE · Mbed C++
      </text>

      {/* forward path: sensors -> position PID -> wheel PIs -> motors */}
      <path d="M 157 130 L 221 130" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow3)" />
      <text x={189} y={116} textAnchor="middle" className={styles.diagramNote}>±17 mm</text>
      <path d="M 347 130 L 411 130" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow3)" />
      <text x={379} y={116} textAnchor="middle" className={styles.diagramNote}>speed demands</text>
      <path d="M 537 130 L 576 130" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow3)" />
      <text x={557} y={116} textAnchor="middle" className={styles.diagramNote}>PWM</text>

      {/* inner loop: motors -> encoders -> wheel PIs */}
      <path d="M 630 152 C 620 200, 580 240, 539 252" fill="none" stroke="var(--control-line)" markerEnd="url(#cs-arrow3)" />
      <path d="M 413 250 C 450 236, 462 200, 470 154" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow3)" />
      <text x={432} y={210} textAnchor="middle" className={styles.diagramNote}>measured speed</text>

      {/* outer loop: the buggy moves, the line shifts under the array */}
      <path d="M 640 156 C 640 300, 130 300, 96 156" fill="none" stroke="var(--control-line)" strokeDasharray="4 6" markerEnd="url(#cs-arrow3)" />
      <text x={368} y={310} textAnchor="middle" className={styles.diagramNote}>the buggy moves · the line shifts under the array</text>

      <DiagramNode x={95} y={130} label="SENSOR ARRAY" />
      <DiagramNode x={285} y={130} label="POSITION PID" accent={accent} />
      <DiagramNode x={475} y={130} label="WHEEL PI ×2" />
      <DiagramNode x={640} y={130} label="MOTORS" />
      <DiagramNode x={475} y={258} label="ENCODERS" />
    </svg>
  );
}

// ---- shared diagram node ---------------------------------------------------

function DiagramNode({
  x,
  y,
  label,
  accent,
}: {
  x: number;
  y: number;
  label: string;
  accent?: string;
}) {
  return (
    <g>
      <rect
        x={x - 62}
        y={y - 21}
        width={124}
        height={42}
        rx={12}
        fill="var(--reading)"
        stroke={accent ?? "var(--diagram-stroke)"}
        strokeWidth={accent ? 1.5 : 1}
      />
      <text x={x} y={y + 4} textAnchor="middle" className={styles.diagramLabel}>
        {label}
      </text>
    </g>
  );
}

// CoreLink pairs two input streams, Dragon Claw splits one gesture across two outputs.
function NetworkDiagram({ accent, inputPair = false }: { accent: string; inputPair?: boolean }) {
  const arrow = useId();
  const a = inputPair ? 112 : 608;
  const b = 720 - a;
  const sign = inputPair ? 1 : -1;
  const pair = inputPair ? ["AIR NODE", "LIGHT NODE"] : ["DISPLAY", "WRISTBAND"];
  const routes = inputPair ? ["BME680", "TSL2591"] : ["Micro-HDMI", "Wi-Fi"];
  return (
    <svg className={styles.diagram} viewBox="0 0 720 274" role="img" aria-label={inputPair
      ? "Two ESP32-C3 sensor nodes send air and light readings over ESP-NOW to an ESP32-S3, which drives the OLED."
      : "A Raspberry Pi 5 reads hand gestures from a camera and synchronises the monitor and speaker with a four-motor wristband."}>
      <defs>
        <marker id={arrow} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 .8 7.2 4 0 7.2Z" fill="var(--diagram-stroke)" />
        </marker>
      </defs>
      <rect x="12" y="34" width="696" height="225" rx="20" fill="none" stroke="var(--hairline)" strokeDasharray="5 7" />
      <text x="30" y="22" className={styles.diagramNote}>{inputPair ? "ESP32-C3 × 2 · ESP-NOW" : "Raspberry Pi 5 · MediaPipe"}</text>
      {pair.map((label, index) => {
        const y = index === 0 ? 93 : 194;
        const path = "M174 " + y + " C240 " + y + " 226 144 296 144";
        const out = "M422 144 C490 144 476 " + y + " 544 " + y;
        return (
          <g key={label}>
            <path d={inputPair ? path : out} fill="none" stroke="var(--diagram-stroke)" markerEnd={`url(#${arrow})`} />
            <text x={a + sign * 127} y={index ? 211 : 86} className={styles.diagramNote} textAnchor="middle">{routes[index]}</text>
            <DiagramNode x={a} y={y} label={label} />
            <text x={a} y={y + 39} className={styles.diagramNote} textAnchor="middle">
              {inputPair ? (index ? "visible + IR" : "air + pressure") : (index ? "four motors" : "video + audio")}
            </text>
          </g>
        );
      })}
      <DiagramNode x={360} y={144} label={inputPair ? "ESP32-S3" : "SCENE DIRECTOR"} accent={accent} />
      <text x="360" y="184" textAnchor="middle" className={styles.diagramNote}>{inputPair ? "desk console" : "gesture + timing"}</text>
      <path d={inputPair ? "M422 144 H544" : "M174 144 H296"} fill="none" stroke="var(--diagram-stroke)" markerEnd={`url(#${arrow})`} />
      <text x={b - sign * 124} y="131" textAnchor="middle" className={styles.diagramNote}>{inputPair ? "I²C" : "frames"}</text>
      <DiagramNode x={b} y={144} label={inputPair ? "OLED" : "CAMERA"} />
      <text x={b} y="184" textAnchor="middle" className={styles.diagramNote}>{inputPair ? "128 × 64" : "live hand"}</text>
    </svg>
  );
}

function CoreDiagram({ accent }: { accent: string }) {
  return <NetworkDiagram accent={accent} inputPair />;
}

// First 24 hours, read from the 15-minute series in report figures 5 and 8.
// The two runs started at different times. Both axes use elapsed time.
function CoreTests() {
  const [rain, setRain] = useState(true);
  const start = rain ? 600 : 1050;
  const end = rain ? 915 : 1365;
  const x = (minute: number) => 128 + minute * 550 / 1440;
  const y = rain ? 153 : 41;
  const labels = ["Rising", "Stable", "Falling"];
  return (
    <>
      <p className={styles.blockNote}>I put both sensors between the window and the curtain for two 24-hour runs. The air node logged a pressure trend every 15 minutes.</p>
      <div className={styles.sideToggle} role="group" aria-label="Test conditions">
        <button aria-pressed={rain} onClick={() => setRain(true)}>Rainy day</button>
        <button aria-pressed={!rain} onClick={() => setRain(false)}>Dry day</button>
      </div>
      <div className={styles.diagramWell}>
        <svg viewBox="0 0 720 210" role="img" className={styles.traceChart}
          aria-label={rain ? "Pressure trend was falling from hour 10 until hour 15 and 15 minutes. Otherwise stable." : "Pressure trend was rising from hour 17 and 30 minutes until hour 22 and 45 minutes. Otherwise stable."}>
          {labels.map((label, i) => (
            <g key={label} transform={`translate(0 ${41 + i * 56})`}>
              <text x="110" y="5" textAnchor="end" className={styles.diagramNote}>{label}</text>
              <path d={`M${x(0)} 0H${x(1440)}`} stroke="var(--hairline)" strokeDasharray="5 5" />
            </g>
          ))}
          {[0, 6, 12, 18, 24].map(hour => (
            <text key={hour} x={x(hour * 60)} y="191" textAnchor="middle" className={styles.diagramNote}>{hour}h</text>
          ))}
          <rect x={x(start)} width={x(end) - x(start)} y={Math.min(y, 97)} height="56" fill="var(--accent)" opacity=".09" />
          <path d={`M${x(0)} 97H${x(start)}V${y}H${x(end)}V97H${x(1440)}`} stroke="var(--accent)" strokeWidth="3" strokeLinejoin="round" fill="none" />
          {[start, end].map(min => <circle key={min} cx={x(min)} cy={y} r="4" fill="var(--accent)" />)}
        </svg>
      </div>
      <p aria-live="polite" className={styles.blockNote}>{rain
        ? "Rain began 9 hours and 40 minutes into the run. At hour 10, the console showed falling pressure. It returned to stable at 15 hours and 15 minutes."
        : "Pressure rose 17½ hours into the dry run. The window sensor picked up daylight clearly, but the curtain screened out my desk lamp. I’d move the light sensor to the work surface for the next test."}</p>
    </>
  );
}

function DragonTests() {
  return (
    <>
      <p className={styles.blockNote}>In our six-person test, the weather gestures had a 100% success rate. Recall of the cultural details was just 50%. People watched their hands and the dragon while the captions went unread. We added spoken narration so they could keep looking at the porcelain.</p>
      <p className={styles.blockNote}>Rain was harder to feel than thunder. We lengthened each rain pulse from 110 to 180 ms and raised the motor duty cycle from 40% to 45%.</p>
    </>
  );
}

// ---- the registry ----------------------------------------------------------

const CASE_STUDIES: Record<string, CaseStudyConfig> = {
  auraeyez: {
    repo: "https://github.com/hx-ever/AuraEyez",
    inspection: {
      sides: [
        { id: "top", label: "Top", src: "/auraeyez-pcb-top.svg" },
        { id: "bottom", label: "Bottom", src: "/auraeyez-pcb-bottom.svg" },
      ],
      caption: "Custom PCB — 2-layer, KiCad · 74 × 74 mm",
      width: 740,
      height: 855,
    },
    firmwareNote:
      "One loop, five screens: a small state machine moves between them, gated by a PIR presence check.",
    Diagram: AuraDiagram,
    mobileFlow: [
      { label: "PIR wake gate", detail: "Motion wakes the display. It sleeps after 10 seconds without motion." },
      { label: "Main · RoboEyes", detail: "The navigation button switches between the face and the menu or last page." },
      { label: "Menu", detail: "Turn the encoder to highlight a page and press to open it." },
      { label: "Temperature · Humidity · About", detail: "Press the encoder on any page to return to the menu." },
    ],
    capabilities: AURA_CAPABILITIES,
  },
  landrover: {
    // university group project — no public repository, so no footer link
    // and no code peeks on the cards
    inspection: {
      sides: [
        { id: "top", label: "Top", src: "/buggy-pcb-top.svg" },
        { id: "bottom", label: "Bottom", src: "/buggy-pcb-bottom.svg" },
      ],
      caption: "Sensor board — 2-layer, Altium Designer · 125 × 75 mm",
      width: 740,
      height: 443,
    },
    firmwareNote:
      "Two nested loops in Mbed C++ on a Nucleo STM32F401RE: an outer position PID reads the line, and two inner PI loops hold each wheel to the speed it demands.",
    Diagram: BuggyDiagram,
    mobileFlow: [
      { label: "Hybrid sensor array", detail: "Measures line displacement across ±17 mm." },
      { label: "Position PID", detail: "Converts line displacement into a speed target for each wheel." },
      { label: "Wheel PI ×2", detail: "Each controller uses encoder feedback to hold its target speed." },
      { label: "Motors", detail: "PWM drives both motors. The rover’s motion shifts the line under the array, closing the outer loop." },
    ],
    capabilities: BUGGY_CAPABILITIES,
  },
  hxkeysair: {
    repo: "https://github.com/hx-ever/KMK-macropad",
    inspection: {
      sides: [
        { id: "top", label: "Top", src: "/hxkeysair-pcb-top.svg" },
        { id: "bottom", label: "Bottom", src: "/hxkeysair-pcb-bottom.svg" },
      ],
      caption: "Custom PCB — 2-layer, KiCad · 76 × 94 mm",
      width: 740,
      height: 935,
    },
    firmwareNote:
      "One keymap, two personalities: a 4×3 diode matrix feeds KMK's scan loop, and a single toggle key flips every binding.",
    Diagram: KeysDiagram,
    mobileFlow: [
      { label: "4×3 diode matrix and rotary encoder", detail: "KMK scans the keys and reads the encoder on the RP2040." },
      {
        label: "Active keymap",
        detail: "One key, TG(1), switches between the two layers.",
        alternatives: [
          { label: "Layer 0 · Gaming", detail: "Snap-tap WASD and volume or mute on the encoder." },
          { label: "Layer 1 · Launcher", detail: "App and typing macros, plus RGB hue or toggle on the encoder." },
        ],
      },
      { label: "USB HID", detail: "Both layers send input reports to the host." },
    ],
    capabilities: KEYS_CAPABILITIES,
  },
corelink: {
    repo: "https://github.com/hx-ever/IndividualProject",
    firmwareNote: "Each sensor does its own calculations. The console receives the results over ESP-NOW, so the room readings still arrive when the router is offline.",
    Diagram: CoreDiagram,
    mobileFlow: [
      { label: "ESP32-C3 sensor nodes", detail: "Two modules measure different parts of the same room.",
        alternatives: [
          { label: "Air · BME680", detail: "Temperature, pressure, humidity and gas resistance." },
          { label: "Light · TSL2591", detail: "Full-spectrum and infrared light." },
        ] },
      { label: "ESP-NOW", detail: "Each module sends its own packet directly to the desk console." },
      { label: "ESP32-S3 · OLED", detail: "The console keeps the latest readings and refreshes the selected page." },
    ],
    capabilities: [
      {
        label: "Reading the room",
        desc: "I weighted gas resistance at 75% and humidity at 25% to estimate ventilation. The baseline adapts as the room changes.",
        snippet: `if (gas_resistance > baseline) {
  baseline = gas_resistance;
}

// 3. Decay: Slowly decrease baseline to allow for recalibration
baseline *= 0.999f;`,
      },
      {
        label: "Daylight or desk lamp?",
        desc: "Two rooms can be equally bright under different light sources. I compared infrared light with the full spectrum to estimate which source was dominant.",
        snippet: `src.ratio = (float)ir_raw / (float)full_raw;

// Classification logic
if (src.ratio > 0.45f) {
  src.label = "IR Source";
  src.iconType = 4;
} else if (src.ratio >= 0.22f && src.ratio <= 0.40f) {
  src.label = "Natural";`,
      },
      {
        label: "A trend at a glance",
        desc: "The air node compares pressure readings over a rolling three-hour window. The display translates the hourly change into a direction.",
        snippet: `if (tendency > 1.5f)
  return 4; // Rising Rapidly
if (tendency > 0.5f)
  return 1; // Rising
if (tendency < -1.5f)
  return 3; // Falling Rapidly
if (tendency < -0.5f)
  return 2; // Falling`,
      },
      {
        label: "Two controls, four views",
        desc: "Turn the right dial to cycle through the clock, air, light and summary screens. Press the left dial to return to the clock from anywhere.",
        snippet: `if (steps > 0) {
  currentPage = (currentPage + 1) % PAGE_COUNT; // right
} else {
  currentPage = (currentPage + PAGE_COUNT - 1) % PAGE_COUNT; // left
}`,
      },
    ],
    results: { label: "Field tests", Content: CoreTests },
  },
  "dragon-claw": {
    inspection: {
      title: "Prototype",
      src: "/dragon-claw/prototype.webp",
      alt: "A hand wearing the haptic wristband in front of the Raspberry Pi camera.",
      width: 2120,
      height: 1416,
    },
    systemLabel: "Interaction",
    firmwareNote: "A camera tracks the visitor’s hand. MediaPipe finds the finger positions, then the Pi decides which gestures count in the current scene.",
    Diagram: NetworkDiagram,
    mobileFlow: [
      { label: "Camera", detail: "MediaPipe tracks the visitor’s hand on a Raspberry Pi 5." },
      { label: "Scene director", detail: "The Pi checks finger count, motion and timing before advancing the game." },
      { label: "Feedback", detail: "One gesture controls two outputs.",
        alternatives: [
          { label: "Screen and speaker", detail: "Animation, narration and sound via Micro-HDMI." },
          { label: "Wristband", detail: "A Wi-Fi signal tells the XLOT Hermes board which pattern to play on four motors." },
        ] },
    ],
    capabilities: [
      {
        label: "Count the claws",
        desc: "Visitors hold up three, four or five fingers to match the dragon. Each count opens a story about what the claws could tell us about rank in different periods of Chinese history.",
        snippet: `target = self.hold_target(count, scenes)
if (target is not None and not self.hold_used and not moving
        and now - self.hold_since >= s["hold_ms"] / 1000):
    out += self.go(target, f"{count} {'finger' if count == 1 else 'fingers'}", count)`,
      },
      {
        label: "Build a storm",
        desc: "Why is the dragon surrounded by clouds? In Chinese tradition, dragons bring rain. A fist gathers clouds, a sweeping palm brings rain and a raised finger calls up thunder.",
        snippet: `WEATHER = {
    8: ("Clouds", "fist", 1000),     # 08 Gather Clouds
    9: ("Rain", "sweep", 1000),      # 09 Make It Rain
    10: ("Thunder", "point", 1000),  # 10 Rumble the Sky
}`,
      },
      {
        label: "Keep the rhythm",
        desc: "The camera can briefly lose a hand when a sweep changes direction. A quarter-second grace period keeps the vibration from cutting out mid-gesture.",
        snippet: `p = self.weather.get(self.scene, 0.0)
recent = bool(w) and self.seen[0] == self.scene and now - self.seen[1] <= WEATHER_GRACE
if p < 1 and doing:
    self.weather[self.scene] = min(1.0, p + dt / s["weather_seconds"])`,
      },
      {
        label: "Feel the weather",
        desc: "The Pi sends a cue over Wi-Fi to an XLOT Hermes board. Four motors around the wrist give wind, rain and thunder distinct patterns.",
        snippet: `XLOT_ACTIONS = {
    "weather 8 on": "wind",
    "weather 9 on": "rain",
    "weather 10 on": "thunder",
    **{f"weather {n} off": "stop" for n in (8, 9, 10)},
    **{f"scene {n}": "stop" for n in range(1, 12)},
}`,
      },
    ],
    results: { label: "Testing", Content: DragonTests },
  },
  arx: {
    repo: "https://github.com/hx-ever/ESP32-Drone",
  },
};

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

export function CaseStudyGlyph() {
  return (
    <svg width="38" height="22" viewBox="0 0 38 22" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="14" height="14" rx="2.5" />
      <path d="M6 8h6M6 11h6m-6 3h3" />
      <path d="M23 11h11m-4-4 4 4-4 4" />
    </svg>
  );
}

export default function CaseStudyCta({ section }: { section: ShowcaseSection }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const study = CASE_STUDIES[section.id];

  if (!study) return null;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={ctaStyles.cta}
        aria-haspopup="dialog"
        aria-label={`View case study for ${section.name}`}
        onClick={() => setOpen(true)}
      >
        <CaseStudyGlyph />
        Case study
      </button>
      {open && createPortal(
        <CaseStudyModal
          section={section}
          study={study}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus({ preventScroll: true });
          }}
        />,
        document.body
      )}
    </>
  );
}

function jumpToSection(event: MouseEvent<HTMLAnchorElement>, heading: RefObject<HTMLHeadingElement | null>) {
  if (!heading.current) return;
  event.preventDefault();
  heading.current.focus({ preventScroll: true });
  heading.current.scrollIntoView({ block: "start" });
}

function CaseStudyModal({
  section,
  study,
  onClose,
}: {
  section: ShowcaseSection;
  study: CaseStudyConfig;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const boardHeading = useRef<HTMLHeadingElement>(null);
  const firmwareHeading = useRef<HTMLHeadingElement>(null);
  const boardId = `${titleId}-board`;
  const firmwareId = `${titleId}-firmware`;
  const { Diagram, capabilities, mobileFlow } = study;
  const hasFirmware = Boolean(Diagram && capabilities);
  const viewerLabel = study.inspection && "title" in study.inspection ? study.inspection.title : "Board";
  const systemLabel = study.systemLabel ?? "Firmware";
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const resultId = titleId + "-results";
  const Results = study.results?.Content;
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    dialog.current?.showModal();
    title.current?.focus({ preventScroll: true });
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.overlay}
      aria-labelledby={titleId}
      style={{ "--accent": section.accent } as React.CSSProperties}
      onClose={onClose}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedBackdrop.current && event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      <div className={styles.panel}>
        <div className={styles.toolbar}>
          {(study.inspection || hasFirmware) && (
            <nav className={styles.jumpBar} aria-label="Case study sections">
              {study.inspection && <a href={`#${boardId}`} onClick={(event) => jumpToSection(event, boardHeading)}>{viewerLabel}</a>}
              {study.inspection && hasFirmware && <span aria-hidden="true">·</span>}
              {hasFirmware && <a href={`#${firmwareId}`} onClick={(event) => jumpToSection(event, firmwareHeading)}>{systemLabel}</a>}
              {study.results && <>
                <span aria-hidden="true">·</span>
                <a href={`#${resultId}`} onClick={(event) => jumpToSection(event, resultHeading)}>{study.results.label}</a>
              </>}
            </nav>
          )}
          <button
            className={styles.close}
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close case study"
          >
            ✕
          </button>
        </div>

        <header className={styles.header}>
          <span className={styles.eyebrow}>
            <span style={{ color: section.accent }}>{section.index}</span> · {section.tag}
          </span>
          <h2 ref={title} id={titleId} className={styles.title} tabIndex={-1}>{section.name}</h2>
          <p className={styles.lede}>{section.description}</p>
        </header>

        {study.inspection && (
          <section className={styles.block} aria-labelledby={boardId}>
            <h3 ref={boardHeading} id={boardId} className={`${styles.blockTitle} ${styles.boardTitle}`} tabIndex={-1}>{viewerLabel}</h3>
            {"sides" in study.inspection ? (
              <InspectionViewer name={section.name} inspection={study.inspection} />
            ) : (
              <Image
                className={styles.prototypePhoto}
                src={study.inspection.src}
                alt={study.inspection.alt}
                width={study.inspection.width}
                height={study.inspection.height}
                sizes="(max-width: 800px) 92vw, 720px"
              />
            )}
          </section>
        )}

        {Diagram && capabilities && (
          <section className={styles.block} aria-labelledby={firmwareId}>
            <h3 ref={firmwareHeading} id={firmwareId} className={styles.blockTitle} tabIndex={-1}>{systemLabel}</h3>
            {study.firmwareNote && <p className={styles.blockNote}>{study.firmwareNote}</p>}
            <div className={styles.diagramWell} role="region" aria-label={systemLabel + " diagram"} data-mobile-flow={Boolean(mobileFlow)}>
              <Diagram accent={section.accent} />
              {mobileFlow && (
                <ol className={styles.mobileFlow} role="list">
                  {mobileFlow.map((step) => (
                    <li key={step.label} className={styles.flowStep}>
                      <strong>{step.label}</strong>
                      <p>{step.detail}</p>
                      {step.alternatives && (
                        <ul className={styles.flowAlternatives} role="list">
                          {step.alternatives.map((alternative) => (
                            <li key={alternative.label}>
                              <strong>{alternative.label}</strong>
                              <p>{alternative.detail}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div className={styles.cards}>
              {capabilities.map((cap) => (
                <article key={cap.label} className={styles.card}>
                  <h4 className={styles.cardLabel}>{cap.label}</h4>
                  <p className={styles.cardDesc}>{cap.desc}</p>
                  {cap.snippet && (
                    <details className={styles.peek}>
                      <summary aria-label="Code snippet">
                        <svg width="22" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                          strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 5l-4 14" />
                        </svg>
                        <svg className={styles.peekChevron} width="12" height="12" viewBox="0 0 12 12"
                          fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
                          strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 4.5L6 7.5" />
                          <path d="M6 7.5L9 4.5" />
                        </svg>
                      </summary>
                      <pre>
                        <code>{cap.snippet}</code>
                      </pre>
                    </details>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}

        {Results && (
          <section className={styles.block} aria-labelledby={resultId}>
            <h3 ref={resultHeading} id={resultId} className={styles.blockTitle} tabIndex={-1}>{study.results?.label}</h3>
            <Results />
          </section>
        )}

        {study.repo && (
          <footer className={styles.footer}>
            <a
              href={study.repo}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.repoLink}
              aria-label="Full repository on GitHub"
            >
              <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
              </svg>
              <svg className={styles.repoArrow} width="15" height="15" viewBox="0 0 16 16" fill="none"
                stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8 3h5v5m0-5L6 10m-2-5H3v8h8v-1" />
              </svg>
            </a>
          </footer>
        )}
      </div>
    </dialog>
  );
}

const INITIAL_BRACKET_PATH = bracketPath(0);

/**
 * Top/bottom board viewer over the KiCad layout exports (kicad-cli, editor
 * theme — red front copper, blue back copper; the bottom side is mirrored as
 * if the board were flipped over). Explicit controls zoom from 1–6x.
 * Alt-wheel zooms around the pointer, and drag or arrow keys pan a zoomed view.
 */
function InspectionViewer({
  name,
  inspection,
}: {
  name: string;
  inspection: BoardInspection;
}) {
  const [side, setSide] = useState(inspection.sides[0].id);
  const [scale, setScale] = useState(1);
  const [inspected, setInspected] = useState(false);
  const instructionsId = useId();
  const frameRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const sideGroupRef = useRef<HTMLDivElement | null>(null);
  const sideChipRef = useRef<HTMLSpanElement | null>(null);
  const sideHighlightRef = useRef<ReturnType<typeof sideHighlight> | null>(null);
  const bracketPathRef = useRef<SVGPathElement | null>(null);
  const bracketChannelRef = useRef<ReturnType<typeof channel> | null>(null);
  const view = useRef({ s: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  const apply = () => {
    const el = innerRef.current;
    const { s, x, y } = view.current;
    if (el) el.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  };
  const clampPan = () => {
    const frame = frameRef.current;
    if (!frame) return;
    const v = view.current;
    const maxX = (frame.clientWidth * (v.s - 1)) / 2;
    const maxY = (frame.clientHeight * (v.s - 1)) / 2;
    v.x = Math.max(-maxX, Math.min(maxX, v.x));
    v.y = Math.max(-maxY, Math.min(maxY, v.y));
  };
  const reset = () => {
    view.current = { s: 1, x: 0, y: 0 };
    setScale(1);
    apply();
    bracketChannelRef.current?.to(0, 200);
  };

  const zoomTo = (requested: number, cx = 0, cy = 0, durationMs = 200) => {
    const v = view.current;
    const next = Math.min(6, Math.max(1, requested));
    if (next === v.s) return;
    setInspected(true);
    v.x = cx - ((cx - v.x) * next) / v.s;
    v.y = cy - ((cy - v.y) * next) / v.s;
    v.s = next;
    setScale(next);
    clampPan();
    apply();
    bracketChannelRef.current?.to(zoomProgress(next, 6), durationMs);
  };

  const onWheel = useEffectEvent((e: WheelEvent) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.preventDefault();
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomTo(
      view.current.s * Math.exp(-delta * 0.0016),
      e.clientX - rect.left - rect.width / 2,
      e.clientY - rect.top - rect.height / 2,
      0,
    );
  });

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const handleWheel = (e: WheelEvent) => onWheel(e);
    const observer = new ResizeObserver(() => {
      clampPan();
      apply();
    });
    observer.observe(frame);
    frame.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      observer.disconnect();
      frame.removeEventListener("wheel", handleWheel);
    };
  }, []);

  useEffect(() => {
    const bracketChannel = channel(
      zoomProgress(view.current.s, 6),
      (p) => bracketPathRef.current?.setAttribute("d", bracketPath(p)),
    );
    bracketChannelRef.current = bracketChannel;
    return () => {
      bracketChannel.dispose();
      bracketChannelRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const group = sideGroupRef.current;
    const chip = sideChipRef.current;
    if (!group || !chip) return;
    const highlight = sideHighlight(group, chip);
    sideHighlightRef.current = highlight;
    return () => {
      highlight.dispose();
      sideHighlightRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    sideHighlightRef.current?.update();
  }, [side]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0 || view.current.s <= 1) return;
    drag.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const point = drag.current;
    if (point?.pointerId !== e.pointerId) return;
    view.current.x += e.clientX - point.x;
    view.current.y += e.clientY - point.y;
    point.x = e.clientX;
    point.y = e.clientY;
    clampPan();
    apply();
  };
  const endDrag = (e: React.PointerEvent) => {
    if (drag.current?.pointerId === e.pointerId) drag.current = null;
  };

  const onFrameKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (view.current.s === 1 && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      zoomTo(1.5);
      return;
    }
    if (view.current.s <= 1 || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    if (e.key === "ArrowUp") view.current.y += 40;
    if (e.key === "ArrowDown") view.current.y -= 40;
    if (e.key === "ArrowLeft") view.current.x += 40;
    if (e.key === "ArrowRight") view.current.x -= 40;
    clampPan();
    apply();
  };

  const active = inspection.sides.find((s) => s.id === side)!;

  return (
    <div>
      <div className={styles.viewerBar}>
        <div ref={sideGroupRef} className={styles.sideToggle} role="group" aria-label="Board side">
          <span ref={sideChipRef} className={styles.sideChip} hidden aria-hidden="true" />
          {inspection.sides.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={side === s.id}
              onClick={() => {
                setSide(s.id);
                reset(); // fresh side, fresh framing
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className={styles.zoomControls} role="group" aria-label="Board zoom">
          <button type="button" aria-label="Zoom out" aria-disabled={scale === 1} onClick={() => zoomTo(scale / 1.5)}>−</button>
          <button type="button" aria-label="Zoom in" aria-disabled={scale === 6} onClick={() => zoomTo(scale * 1.5)}>+</button>
          <button type="button" aria-label="Reset zoom" aria-disabled={scale === 1} onClick={reset}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path ref={bracketPathRef} d={INITIAL_BRACKET_PATH} />
              <circle cx="12" cy="12" r="2.5" />
            </svg>
          </button>
        </div>
      </div>
      <p id={instructionsId} className="sr-only">
        Zoom in, then drag or use the arrow keys to pan. Press Enter or Space to zoom from the board preview.
      </p>

      <div
        ref={frameRef}
        className={styles.viewerFrame}
        data-zoomed={scale > 1}
        role="group"
        aria-label="Board preview"
        aria-describedby={instructionsId}
        tabIndex={0}
        onKeyDown={onFrameKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onClick={(event) => {
          if (view.current.s !== 1) return;
          const rect = event.currentTarget.getBoundingClientRect();
          zoomTo(1.5, event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2);
        }}
        onDoubleClick={reset}
      >
        <div ref={innerRef} className={styles.viewerInner}>
          <Image
            src={active.src}
            alt={`${name} PCB layout, ${active.label.toLowerCase()} side — routing view exported from the KiCad board`}
            width={inspection.width}
            height={inspection.height}
            draggable={false}
            sizes="(max-width: 560px) 90vw, 520px"
            // inline so next/image's own sizing styles can't override the
            // letterboxed fill of the square frame
            style={{ width: "100%", height: "100%", objectFit: "contain" }}
          />
        </div>
        <span className={styles.viewerCorners} aria-hidden="true" />
        <svg className={styles.viewerCue} data-inspected={inspected} width="19" height="19" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="5.5" />
          <path d="m15 15 5 5M8 10.5h5M10.5 8v5" />
        </svg>
        <span className={styles.viewerScale} aria-label={`Zoom: ${scale.toFixed(1)} times`}>{scale.toFixed(1)}×</span>
      </div>

      <p className={styles.viewerCaption}>{inspection.caption}</p>
    </div>
  );
}
