"use client";

import Image from "next/image";
import { useId } from "react";
import styles from "./CaseStudy.module.css";
import {
  CapabilityCards,
  DiagramNode,
  DiagramWell,
  type Capability,
  type ExtraSection,
  type FlowStep,
} from "./CaseStudyParts";

function Prototype() {
  return (
    <Image
      className={styles.prototypePhoto}
      src="/dragon-claw/prototype.webp"
      alt="A hand wearing the haptic wristband in front of the Raspberry Pi camera."
      width={2120}
      height={1416}
      sizes="(max-width: 800px) 92vw, 720px"
    />
  );
}

const FLOW: FlowStep[] = [
  { label: "Camera", detail: "MediaPipe tracks the visitor’s hand on a Raspberry Pi 5." },
  { label: "Scene director", detail: "The Pi checks finger count, motion and timing before advancing the game." },
  { label: "Feedback", detail: "One gesture controls two outputs.",
    alternatives: [
      { label: "Screen and speaker", detail: "Animation, narration and sound via Micro-HDMI." },
      { label: "Wristband", detail: "A Wi-Fi signal tells the XLOT Hermes board which pattern to play on four motors." },
    ] },
];

const CAPABILITIES: Capability[] = [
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
];

function Interaction({ accent }: { accent: string }) {
  const arrow = useId();
  return (
    <>
      <DiagramWell label="Interaction diagram" mobileFlow={FLOW}>
        <svg className={styles.diagram} viewBox="0 0 720 274" role="img"
          aria-label="A Raspberry Pi 5 reads hand gestures from a camera and synchronises the monitor and speaker with a four-motor wristband.">
          <defs>
            <marker id={arrow} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 .8 7.2 4 0 7.2Z" fill="var(--diagram-stroke)" />
            </marker>
          </defs>
          <rect x="12" y="34" width="696" height="225" rx="20" fill="none" stroke="var(--hairline)" strokeDasharray="5 7" />
          <text x="30" y="22" className={styles.diagramNote}>Raspberry Pi 5 · MediaPipe</text>
          <g textAnchor="middle" className={styles.diagramNote}>
            <DiagramNode x={112} y={144} label="CAMERA" />
            <text x="112" y="184">live hand</text>
            <text x="236" y="131">frames</text>
            <DiagramNode x={360} y={144} label="SCENE DIRECTOR" accent={accent} />
            <text x="360" y="184">gesture + timing</text>
            <text x="481" y="86">Micro-HDMI</text>
            <DiagramNode x={608} y={93} label="DISPLAY" />
            <text x="608" y="132">video + audio</text>
            <text x="481" y="211">Wi-Fi</text>
            <DiagramNode x={608} y={194} label="WRISTBAND" />
            <text x="608" y="233">four motors</text>
          </g>
          <g fill="none" stroke="var(--diagram-stroke)" markerEnd={`url(#${arrow})`}>
            <path d="M174 144 H296" />
            <path d="M422 144 C490 144 476 93 544 93" />
            <path d="M422 144 C490 144 476 194 544 194" />
          </g>
        </svg>
      </DiagramWell>
      <CapabilityCards capabilities={CAPABILITIES} />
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

export const DRAGON_CLAW_SECTIONS: ExtraSection[] = [
  { key: "prototype", title: "Prototype", Body: Prototype },
  {
    key: "interaction",
    title: "Interaction",
    note: "A camera tracks the visitor’s hand. MediaPipe finds the finger positions, then the Pi decides which gestures count in the current scene.",
    Body: Interaction,
  },
  { key: "testing", title: "Testing", Body: DragonTests },
];
