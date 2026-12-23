"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import styles from "./CaseStudy.module.css";
import { useToggleChip } from "./useToggleChip";
import {
  CapabilityCards,
  DiagramWell,
  type Capability,
  type ExtraSection,
  type FlowStep,
} from "./CaseStudyParts";
import { FIELD_TEST, GLCD_FONT_ASCII } from "@/lib/corelinkData";
import { prefersReducedMotion } from "@/lib/reducedMotion";

// ---------------------------------------------------------------------------
// CoreLink case study. Every claim is from the final-year report
// ("Lightweight AI Framework for Context-Aware Smart Home IoT Networks Using
// ESP32 Edge Devices", 2026) or the final firmware (all.c, air.c, light.c in
// hx-ever/IndividualProject). Where the two disagree, the firmware wins: the
// nodes compute the indices before sending, and the console only displays.
// ---------------------------------------------------------------------------

// ---- System -----------------------------------------------------------------

const SYSTEM_FLOW: FlowStep[] = [
  { label: "Air node · ESP32-C3 + BME680", detail: "Temperature, humidity, pressure and VOC gas, on a 2000 mAh LiPo." },
  { label: "Light node · ESP32-C3 + TSL2591", detail: "Full-spectrum and infrared light, on its own LiPo." },
  { label: "ESP-NOW, peer to peer", detail: "Each node sends a packed struct straight to the console. No router in the path." },
  { label: "Console · ESP32-S3", detail: "Shows the indices on an SSD1309 OLED, driven by two rotary encoders." },
];

// Snippets are verbatim-trimmed from the final firmware.
const SYSTEM_CAPABILITIES: Capability[] = [
  {
    label: "Peer-to-peer link",
    desc: "Nodes send to the console's MAC address directly. If a send fails, the node steps to the next Wi-Fi channel and tries again until it finds the console.",
    snippet: `// air.c — runs before every report
if (!lastPacketSuccess) {
  currentChannel++;
  if (currentChannel > 13)
    currentChannel = 1;
  esp_wifi_set_channel(currentChannel, WIFI_SECOND_CHAN_NONE);
}`,
  },
  {
    label: "Wi-Fi only for the clock",
    desc: "The console joins Wi-Fi once at boot to set its clock over NTP, then turns the radio back to ESP-NOW. Sensor data never passes through a router.",
    snippet: `// all.c — initTime()
configTime(GMT_OFFSET_SEC, DAYLIGHT_OFFSET_SEC, NTP_SERVER);
// ...wait up to 10 s for a time fix

// disconnect after NTP sync so ESP-NOW has the radio
WiFi.disconnect(true);
WiFi.mode(WIFI_OFF);`,
  },
  {
    label: "Three days per charge",
    desc: "Each node runs on a 2000 mAh LiPo, sized from its duty cycle to last about three days. The C3's 3.3 V pin is output-only, so a boost board lifts the cell's 3.7 V to the 5 V input.",
  },
  {
    label: "Custom boards, weatherproof shells",
    desc: "Each module has its own compact PCB, mounted on posts inside a 3D-printed PLA shell. A clear resin cap keeps rain out and lets daylight reach the light sensor.",
  },
];

function SystemNode({ x, y, w, label, sub, accent }: {
  x: number; y: number; w: number; label: string; sub?: string; accent?: string;
}) {
  const h = sub ? 58 : 40;
  return (
    <g>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={sub ? 12 : 10} fill="var(--reading)"
        stroke={accent ?? "var(--diagram-stroke)"} strokeWidth={accent ? 1.5 : 1} />
      <text x={x} y={sub ? y - 5 : y + 4} textAnchor="middle" className={styles.diagramLabel}>{label}</text>
      {sub && <text x={x} y={y + 15} textAnchor="middle" className={styles.diagramNote}>{sub}</text>}
    </g>
  );
}

function SystemDiagram({ accent }: { accent: string }) {
  return (
    <svg
      viewBox="0 0 720 340"
      className={styles.diagram}
      role="img"
      aria-label="Two ESP32-C3 sensor nodes at the window, one with a BME680 air sensor and one with a TSL2591 light sensor, each powered by a LiPo battery through a 5 V boost board, send packed data structs over ESP-NOW to an ESP32-S3 console on the desk, which drives an SSD1309 OLED and reads two rotary encoders."
    >
      <defs>
        <marker id="cs-arrow-cl" viewBox="0 0 8 8" refX={7} refY={4} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
          <path d="M0,0.8 L7.2,4 L0,7.2 Z" fill="var(--diagram-stroke)" />
        </marker>
      </defs>

      <rect x={12} y={34} width={262} height={294} rx={20} fill="none" stroke="var(--hairline)" strokeDasharray="5 7" />
      <text x={30} y={22} className={styles.diagramNote}>Window · battery nodes</text>
      <rect x={430} y={34} width={278} height={294} rx={20} fill="none" stroke="var(--hairline)" strokeDasharray="5 7" />
      <text x={448} y={22} className={styles.diagramNote}>Desk · USB 5 V</text>

      <SystemNode x={143} y={101} w={206} label="AIR NODE" sub="ESP32-C3 · BME680" />
      <SystemNode x={143} y={241} w={206} label="LIGHT NODE" sub="ESP32-C3 · TSL2591" />
      <text x={143} y={152} textAnchor="middle" className={styles.diagramNote}>2000 mAh LiPo → 5 V boost</text>
      <text x={143} y={292} textAnchor="middle" className={styles.diagramNote}>2000 mAh LiPo → 5 V boost</text>

      <SystemNode x={570} y={169} w={200} label="CONSOLE" sub="ESP32-S3" accent={accent} />
      <SystemNode x={510} y={282} w={104} label="OLED" />
      <SystemNode x={630} y={282} w={104} label="2× KNOB" />
      <text x={630} y={96} textAnchor="middle" className={styles.diagramNote}>NTP once at boot,</text>
      <text x={630} y={112} textAnchor="middle" className={styles.diagramNote}>then Wi-Fi off</text>
      <path d="M 600 120 L 588 136" fill="none" stroke="var(--control-line)" strokeDasharray="3 4" />

      <path d="M 246 101 C 340 101, 380 150, 468 160" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow-cl)" />
      <path d="M 246 241 C 340 241, 380 192, 468 180" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow-cl)" />
      <text x={352} y={110} textAnchor="middle" className={styles.diagramNote}>AirPayload_t</text>
      <text x={352} y={240} textAnchor="middle" className={styles.diagramNote}>LightPayload_t</text>
      <text x={352} y={175} textAnchor="middle" className={styles.diagramLabel}>ESP-NOW</text>
      <path d="M 535 200 L 515 260" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow-cl)" />
      <text x={505} y={232} textAnchor="end" className={styles.diagramNote}>I²C</text>
      <path d="M 630 260 L 610 200" fill="none" stroke="var(--diagram-stroke)" markerEnd="url(#cs-arrow-cl)" />
      <text x={636} y={232} className={styles.diagramNote}>GPIO</text>
    </svg>
  );
}

function CoreLinkSystem({ accent }: { accent: string }) {
  return (
    <>
      <DiagramWell label="System diagram" mobileFlow={SYSTEM_FLOW}>
        <SystemDiagram accent={accent} />
      </DiagramWell>
      <CapabilityCards capabilities={SYSTEM_CAPABILITIES} />
    </>
  );
}

// ---- Console (the SSD1309 pages, drawn like all.c draws them) ---------------

const FONT = GLCD_FONT_ASCII.match(/../g)!.map((h) => parseInt(h, 16));
const PIXEL = "#eaf2ff";
const GLASS = "#02040b";

type Ctx = CanvasRenderingContext2D;

function clear(ctx: Ctx) {
  ctx.fillStyle = GLASS;
  ctx.fillRect(0, 0, 128, 64);
}

function drawText(ctx: Ctx, x: number, y: number, str: string, size: number) {
  ctx.fillStyle = PIXEL;
  for (const ch of str) {
    const c = ch.charCodeAt(0);
    if (c >= 32 && c <= 126) {
      const o = (c - 32) * 5;
      for (let i = 0; i < 5; i++) {
        let line = FONT[o + i];
        for (let j = 0; j < 8; j++, line >>= 1) {
          if (line & 1) ctx.fillRect(x + i * size, y + j * size, size, size);
        }
      }
    }
    x += 6 * size;
  }
}

// drawLargePage(): size-2 centred title on row 0, size-1 lines at y 22/34/46
function drawLargePage(ctx: Ctx, title: string, lines: string[]) {
  clear(ctx);
  const centred = (s: string, size: number, y: number) =>
    drawText(ctx, Math.max(0, Math.floor((128 - 6 * s.length * size) / 2)), y, s, size);
  centred(title, 2, 0);
  lines.forEach((line, i) => centred(line, 1, 22 + 12 * i));
}

// Readings from the report's indoor tests (Table 1 and the rainy-day run);
// the circadian score is the firmware's daytime rule applied to 33 lux.
const CONSOLE_PAGES = [
  { id: "time", label: "Time" },
  { id: "air", label: "Air", title: "AIR", lines: ["Temp: 20.9C", "Mold: 0.0%", "Ventil: 90%"],
    alt: "Air page: temperature 20.9 °C, mould risk 0%, ventilation 90%" },
  { id: "light", label: "Light", title: "LIGHT", lines: ["Lux: 33.0", "Source: Natural"],
    alt: "Light page: 33 lux, source natural" },
  { id: "summary", label: "Summary", title: "SUMMARY", lines: ["Circadian: 13%", "Trend: Steady"],
    alt: "Summary page: circadian score 13%, weather trend steady" },
] as const;

const clockString = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function CoreLinkConsole() {
  const [page, setPage] = useState(0);
  // client-only: the study renders in a portal after the visitor opens it
  const [clock, setClock] = useState(clockString);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const firstDraw = useRef(true);
  const { group, chip } = useToggleChip(page);
  const go = (n: number) => setPage((n + CONSOLE_PAGES.length) % CONSOLE_PAGES.length);

  // re-read the clock every second; state (and the canvas) only changes when the minute does
  useEffect(() => {
    const timer = window.setInterval(() => setClock(clockString()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const current = CONSOLE_PAGES[page];
    if (current.id !== "time") {
      drawLargePage(ctx, current.title, [...current.lines]);
      return;
    }
    // animateTimeChangeTime(): the time slides down from above, 8 px a step
    const x = Math.floor((128 - clock.length * 18) / 2);
    const target = 20;
    if (firstDraw.current || prefersReducedMotion()) {
      firstDraw.current = false;
      clear(ctx);
      drawText(ctx, x, target, clock, 3);
      return;
    }
    let y = -24;
    let last = 0;
    let frame = 0;
    const step = (ts: number) => {
      if (ts - last >= 15) {
        last = ts;
        clear(ctx);
        drawText(ctx, x, Math.min(y, target), clock, 3);
        y += 8;
      }
      if (y <= target + 8) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [page, clock]);

  const current = CONSOLE_PAGES[page];
  const alt = current.id === "time" ? `Clock page showing ${clock}` : current.alt;

  return (
    <div className={styles.instrument}>
      <div className={styles.viewerBar}>
        <div ref={group} className={styles.sideToggle} role="group" aria-label="Console page">
          <span ref={chip} className={styles.sideChip} hidden aria-hidden="true" />
          {CONSOLE_PAGES.map((p, i) => (
            <button key={p.id} type="button" aria-pressed={page === i} onClick={() => go(i)}>
              {p.label}
            </button>
          ))}
        </div>
        <div className={styles.zoomControls} role="group" aria-label="Knobs">
          <button type="button" aria-label="Turn right knob back" onClick={() => go(page - 1)}>‹</button>
          <button type="button" aria-label="Turn right knob forward" onClick={() => go(page + 1)}>›</button>
          <button type="button" aria-label="Press left knob, back to the clock" onClick={() => go(0)}>
            <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
              strokeLinecap="round" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" />
              <path d="M8 5v3.2l2 1.3" />
            </svg>
          </button>
        </div>
      </div>
      <div
        className={styles.consoleFrame}
        role="group"
        aria-label="OLED console. Left and right arrow keys turn the knob; Enter returns to the clock."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(page + 1);
          else if (e.key === "ArrowLeft") go(page - 1);
          else if (e.key === "Enter" || e.key === " ") go(0);
          else return;
          e.preventDefault();
        }}
      >
        <div className={styles.consoleGlass}>
          <canvas ref={canvas} width={128} height={64} role="img" aria-label={alt} />
        </div>
        <span className={styles.viewerCorners} aria-hidden="true" />
      </div>
      <p className={styles.viewerCaption}>SSD1309 · 128 × 64 · sample readings from the indoor tests</p>
    </div>
  );
}

// ---- Firmware ---------------------------------------------------------------

// Snippets are verbatim-trimmed from air.c, light.c and all.c.
const FIRMWARE_CAPABILITIES: Capability[] = [
  {
    label: "Mould risk",
    desc: "A 0–100% accumulator. Warm, saturated air (30–35 °C, over 95% humidity) fills it in 24 hours; once the air dries out it drains over 48.",
    snippet: `if (temp >= 30.0f && temp <= 35.0f && hum > 95.0f) {
  // 100% risk after 24 h of growth conditions
  moldRiskAccumulator += (dt_hours / 24.0f) * 100.0f;
} else if (hum < 70.0f) {
  // decays back to 0 over 48 h
  moldRiskAccumulator -= (dt_hours / 48.0f) * 100.0f;
}`,
  },
  {
    label: "Reading the room",
    desc: "I weighted gas resistance at 75% and humidity at 25% to estimate ventilation. The baseline adapts as the room changes. A score below 60 prompts me to open a window.",
    snippet: `// baseline = cleanest air seen, slowly recalibrating
if (gas_resistance > baseline) baseline = gas_resistance;
baseline *= 0.999f;

float gasRatio = gas_resistance / baseline;
if (gasRatio > 1.0f) gasRatio = 1.0f;
float gasScore = gasRatio * 75.0f;
float humScore = 25.0f - abs(humidity - 40.0f);`,
  },
  {
    label: "A trend at a glance",
    desc: "The air node compares sea-level pressure readings over a rolling three-hour window. The display translates the hourly change into five states, from rising rapidly to falling rapidly.",
    snippet: `float tendency = (slp_hpa - p_old) / dt_hours; // hPa/h

if (tendency > 1.5f)  return 4; // rising rapidly
if (tendency > 0.5f)  return 1; // rising
if (tendency < -1.5f) return 3; // falling rapidly
if (tendency < -0.5f) return 2; // falling
return 0;                       // steady`,
  },
  {
    label: "Daylight or desk lamp?",
    desc: "Two rooms can be equally bright under different light sources. I compared the TSL2591’s infrared reading with its full-spectrum reading to estimate which source was dominant.",
    snippet: `src.ratio = (float)ir_raw / (float)full_raw;

if (src.ratio > 0.45f)       src.label = "IR Source";
else if (src.ratio >= 0.22f && src.ratio <= 0.40f)
                              src.label = "Natural";
else if (src.ratio < 0.12f)  src.label = "Artificial";
else                          src.label = "Mixed";`,
  },
  {
    label: "Circadian score",
    desc: "By day it rewards bright light for focus. Overnight, until 10 am, it rewards darkness, and anything above 10 lux raises a light-pollution flag.",
    snippet: `// night mode: darker is better
int reduction = (int)(currentLux * 10.0f);
status.score = (reduction >= 100) ? 0 : (100 - reduction);

if (currentLux > 10.0f)
  status.message = "Light Pollution!";`,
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
];

function CoreLinkFirmware() {
  return <CapabilityCards capabilities={FIRMWARE_CAPABILITIES} />;
}

// ---- Field test -------------------------------------------------------------

const TREND_LABELS = ["Steady", "Rising", "Falling"] as const;

const DAYS = {
  sunny: {
    label: "Dry day",
    start: "Logged from 3:00 pm",
    markers: [[213, "sunset"], [880, "sunrise"]] as [number, string][],
    event: [1050, "rising · 8:30 am"] as [number, string],
    note: "Pressure began rising at 8:30 am, 17½ hours into the dry run, and steadied at 1:45 pm. The window sensor picked up daylight clearly, but the curtain screened out my desk lamp. I’d move the light sensor to the work surface for the next test.",
    aria: "Dry day, logged from 3 pm. Light falls at sunset and rises again at sunrise. The weather trend stays steady until 17.5 hours in, when it switches to rising, then returns to steady.",
  },
  rainy: {
    label: "Rainy day",
    start: "Logged from midnight",
    markers: [[297, "sunrise"], [1041, "sunset"]] as [number, string][],
    event: [580, "rain began · 9:40 am"] as [number, string],
    note: "Rain began at 9:40 am. At 10 am the console showed falling pressure. It returned to steady at 3:15 pm. The flat 250 lux after sunset came from the room light.",
    aria: "Rainy day, logged from midnight. Light rises after sunrise and falls at sunset. Rain began at 9:40 am, and the weather trend switched to falling within 20 minutes, then returned to steady in the afternoon.",
  },
};

type DayId = keyof typeof DAYS;

const FIELD_CAPABILITIES: Capability[] = [
  {
    label: "What held up",
    desc: "The trend index told the two days apart from pressure alone. Indoor temperature followed the outdoor forecast's shape with about a two-hour lag, and the light log picked out sunset, sunrise and the room lights going on and off.",
  },
  {
    label: "What's next",
    desc: "The BME680 needs at least five minutes after power-up before its gas readings settle, and with both nodes at the window the circadian score missed the desk lamp. Next is a second set of nodes, one indoors and one outdoors, and an on-device forecasting model trained in Edge Impulse.",
  },
];

function hoursLabel(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `+${h}h${m ? ` ${String(m).padStart(2, "0")}m` : ""}`;
}

function FieldChart({ day }: { day: DayId }) {
  const wrap = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(720);
  const [hoverState, setHover] = useState<{ day: DayId; i: number } | null>(null);
  const hover = hoverState?.day === day ? hoverState.i : null;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    // fires once on observe, then on every resize
    const observer = new ResizeObserver(() => setWidth(Math.round(Math.max(320, Math.min(720, el.clientWidth - 16)))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const data = FIELD_TEST[day];
  const meta = DAYS[day];
  // The view box tracks the drawn width so the type stays at its real size.
  const narrow = width < 560;
  const L = narrow ? 58 : 70;
  const R = width - (narrow ? 12 : 20);
  const LT = 32;
  const LB = narrow ? 190 : 170;
  const TT = narrow ? 246 : 214;
  const TB = narrow ? 284 : 262;
  const AX = TB + 26;
  const H = AX + 38;
  const n = data.lux.length;
  const sample = hover ?? 0;
  const reading = (i: number) =>
    `${hoursLabel(i * 15)} · ${Math.round(data.lux[i]).toLocaleString("en-GB")} lux · ${TREND_LABELS[data.trend[i]]}`;
  const maxMin = (n - 1) * 15;
  const X = (m: number) => L + (m / maxMin) * (R - L);
  const luxY = (v: number) => LB - (Math.log10(Math.max(v, 1)) / 5) * (LB - LT);
  const trendY = (v: number) => TB - (v * (TB - TT)) / 2;
  const ticks: number[] = [];
  for (let h = 0; h * 60 <= maxMin; h += narrow ? 6 : 4) ticks.push(h);
  const luxPath = data.lux.map((v, i) => `${i ? "L" : "M"}${X(i * 15).toFixed(1)} ${luxY(v).toFixed(1)}`).join("");
  const trendPath = data.trend
    .map((v, i) => (i ? `H${X(i * 15).toFixed(1)}V${trendY(v).toFixed(1)}` : `M${X(0).toFixed(1)} ${trendY(v).toFixed(1)}`))
    .join("");
  const [eventMin, eventLabel] = meta.event;
  // keep the event label inside the plot: to the right of its line if it fits
  const eventRight = X(eventMin) + 6 + eventLabel.length * 6.7 > R;

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * width;
    if (vx < L - 6 || vx > R + 6) return setHover(null);
    setHover({ day, i: Math.max(0, Math.min(n - 1, Math.round(((vx - L) / (R - L)) * (n - 1)))) });
  };

  return (
    <>
      <div ref={wrap} className={`${styles.diagramWell} ${styles.chartWell}`}>
        <svg
          className={styles.chart}
          viewBox={`0 0 ${width} ${H}`}
          role="slider"
          tabIndex={0}
          aria-label={meta.aria}
          aria-valuemin={0}
          aria-valuemax={n - 1}
          aria-valuenow={sample}
          aria-valuetext={reading(sample)}
          onFocus={(e) => {
            if (e.currentTarget.matches(":focus-visible")) setHover({ day, i: sample });
          }}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            let i = sample;
            switch (e.key) {
              case "ArrowLeft": case "ArrowDown": i--; break;
              case "ArrowRight": case "ArrowUp": i++; break;
              case "Home": i = 0; break;
              case "End": i = n - 1; break;
              default: return;
            }
            e.preventDefault();
            setHover({ day, i: Math.max(0, Math.min(n - 1, i)) });
          }}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerCancel={() => setHover(null)}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse" && !e.currentTarget.matches(":focus-visible")) setHover(null);
          }}
        >
          <text x={L} y={18} className={styles.chartTitle}>LIGHT · LUX, LOG SCALE</text>
          {[1, 10, 100, 1000, 10000, 100000].map((v) => (
            <g key={v}>
              <line x1={L} x2={R} y1={luxY(v)} y2={luxY(v)} className={styles.chartGrid} />
              <text x={L - 8} y={luxY(v) + 4} textAnchor="end" className={styles.chartAxis}>
                {v >= 1000 ? `${v / 1000}k` : v}
              </text>
            </g>
          ))}
          <text x={L} y={TT - (narrow ? 30 : 14)} className={styles.chartTitle}>WEATHER TREND</text>
          {TREND_LABELS.map((label, v) => (
            <g key={label}>
              <line x1={L} x2={R} y1={trendY(v)} y2={trendY(v)} className={styles.chartGrid} />
              <text x={L - 8} y={trendY(v) + 4} textAnchor="end" className={styles.chartAxis}>{label}</text>
            </g>
          ))}
          {ticks.map((h) => (
            <text key={h} x={X(h * 60)} y={AX + 12} textAnchor="middle" className={styles.chartAxis}>{h}h</text>
          ))}
          <text x={R} y={AX + 28} textAnchor="end" className={styles.chartAxis}>{meta.start} · 15-min samples</text>
          {meta.markers.map(([m, label]) => (
            <g key={label}>
              <line x1={X(m)} x2={X(m)} y1={LT - 4} y2={TB} className={styles.chartMark} />
              <text x={X(m) + 5} y={LT + 8} className={styles.chartAxis}>{label}</text>
            </g>
          ))}
          <line x1={X(eventMin)} x2={X(eventMin)} y1={TT - 6} y2={TB + 6} className={styles.chartEvent} />
          <text x={X(eventMin) + (eventRight ? -6 : 6)} y={TT - 2} textAnchor={eventRight ? "end" : "start"}
            className={styles.chartEventLabel}>
            {eventLabel}
          </text>
          <path key={day} d={luxPath} pathLength={1} className={styles.chartSeries} />
          <path d={trendPath} className={styles.chartStep} />
          {hover !== null && (
            <>
              <line x1={X(hover * 15)} x2={X(hover * 15)} y1={LT - 4} y2={TB} className={styles.chartGuide} />
              <circle cx={X(hover * 15)} cy={luxY(data.lux[hover])} r={3.5} className={styles.chartDot} />
            </>
          )}
        </svg>
      </div>
      <p className={styles.chartReadout}>
        {hover === null ? (
          "Drag across the chart to read a sample"
        ) : (
          <>
            <b>{hoursLabel(hover * 15)}</b> · {Math.round(data.lux[hover]).toLocaleString("en-GB")} lux ·{" "}
            {TREND_LABELS[data.trend[hover]]}
          </>
        )}
      </p>
    </>
  );
}

function CoreLinkFieldTest() {
  const [day, setDay] = useState<DayId>("rainy");
  const { group, chip } = useToggleChip(day);
  return (
    <>
      <div className={styles.viewerBar}>
        <div ref={group} className={styles.sideToggle} role="group" aria-label="Test day">
          <span ref={chip} className={styles.sideChip} hidden aria-hidden="true" />
          {(["rainy", "sunny"] as const).map((id) => (
            <button key={id} type="button" aria-pressed={day === id} onClick={() => setDay(id)}>
              {DAYS[id].label}
            </button>
          ))}
        </div>
      </div>
      <FieldChart day={day} />
      <p className={`${styles.blockNote} ${styles.dayNote}`}>{DAYS[day].note}</p>
      <CapabilityCards capabilities={FIELD_CAPABILITIES} />
    </>
  );
}

// ---- registry entry ---------------------------------------------------------

export const CORELINK_SECTIONS: ExtraSection[] = [
  {
    key: "system",
    title: "System",
    note: "Each battery-powered sensor does its own calculations. The USB-powered desk console receives the results over ESP-NOW, so the room readings still arrive when the router is offline.",
    Body: CoreLinkSystem,
  },
  {
    key: "console",
    title: "Console",
    note: "Four pages on a 128 × 64 OLED. Turning the right knob steps through them; pressing the left knob jumps back to the clock. Try it here: this is the firmware's own layout, drawn with the same 5 × 7 font.",
    Body: CoreLinkConsole,
  },
  {
    key: "firmware",
    title: "Firmware",
    note: "Raw numbers don't tell you what to do. Each node turns its readings into an index before sending, so the console can say \"open a window\" instead of \"12,036 Ω\".",
    Body: CoreLinkFirmware,
  },
  {
    key: "field",
    title: "Field tests",
    note: "I put both sensors between the window and the curtain for two 24-hour runs. Each saved a reading to flash memory every 15 minutes.",
    Body: CoreLinkFieldTest,
  },
];
