"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { CapabilityCards, type ExtraSection } from "./CaseStudyParts";
import { useToggleChip } from "./useToggleChip";
import styles from "./CaseStudy.module.css";
import tag from "./SmartTagStudy.module.css";

function Concept() {
  return (
    <>
      <figure>
        <Image className={styles.prototypePhoto} src="/smarttag-concept.webp"
          width={1800} height={1005} sizes="(max-width: 800px) 92vw, 720px"
          alt="Early concept render of a suitcase with a tag attached to its front and a wristband beside it." />
        <figcaption className={styles.viewerCaption}>Early concept · a tag on the case and a vibrating band on the wrist.</figcaption>
      </figure>
      <p className={styles.blockNote}>
        One of the six travellers we interviewed had to leave her suitcase by the carriage doors
        because the rack was full. Our first idea, a dock that locked the wheels to the rack,
        would have been useless to her. A lock on the handle still left the case easy to pick up.
        We decided to put the sensor on the suitcase and the alert on the traveller’s wrist.
      </p>
    </>
  );
}

// 16 November 2026 bench recordings, from motion_test_results.csv.
// Pairs are total seconds moving and maximum tilt from the resting position.
// Keep the actual overlapping points. The readout can inspect each repeat.
const RECORDINGS = [
  { name: "Still", group: 0, points: [[0, 1.7], [0, 0.9], [0, 0.2]] },
  { name: "Vibration", group: 0, points: [[8.8, 0.9], [12.3, 7.2], [14.7, 12], [11.9, 1.7], [12.3, 2.3]] },
  { name: "Slide", group: 0, points: [[5.9, 0.8], [8.5, 0.7], [6, 0.8], [7.2, 1.8], [6, 138]] },
  { name: "Lift and return", group: 1, points: [[8.4, 53.9], [8, 155.4], [7.4, 149.9], [6.2, 87.9], [6.9, 70.9]] },
  { name: "Carried away", group: 2, points: [[15, 74.3], [16.2, 64.2], [13.4, 74.2], [11.7, 44.5], [12.9, 151.2]] },
].flatMap(({ name, group, points }) => points.map(([seconds, tilt], i) => ({
  name, group, seconds, tilt, repeat: i + 1,
})));

const SCENARIOS = [
  {
    label: "Routine",
    note: "When we slid the suitcase along the shelf, the watch flipped on its strap. That single slide registered 138° of tilt. Four of the five times we carried the case away, the watch tilted less.",
  },
  {
    label: "Lift",
    note: "All five lifts passed 30°. When we put the suitcase back, motion stopped within ten seconds. A passenger making room for another bag could easily do this.",
  },
  {
    label: "Carry",
    note: "All five carry trials passed both thresholds. Simulated train vibration sometimes lasted longer than ten seconds too, so duration alone would have woken the passenger.",
  },
];

function Motion() {
  const [scenario, setScenario] = useState(0);
  const { group, chip } = useToggleChip(scenario);
  const [point, setPoint] = useState<number | null>(null);
  const [width, setWidth] = useState(720);
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(236, Math.round(entry.contentRect.width))));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  const height = width < 470 ? 245 : 288;
  const floor = height - 38;
  const left = 42;
  const right = width - 19;
  const x = (s: number) => left + (s / 18) * (right - left);
  const y = (a: number) => floor - (a / 170) * (floor - 30);
  const active = point === null ? null : RECORDINGS[point];
  const nearest = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - box.left) * width / box.width;
    const py = (event.clientY - box.top) * height / box.height;
    let best = 24;
    let index: number | null = null;
    RECORDINGS.forEach((p, i) => {
      const dist = Math.hypot(px - x(p.seconds), py - y(p.tilt));
      if (dist < best) { index = i; best = dist; }
    });
    setPoint(index);
  };

  return (
    <>
      <div className={styles.viewerBar}>
        <div ref={group} className={styles.sideToggle} role="group" aria-label="Highlight motion">
          <span ref={chip} className={styles.sideChip} hidden aria-hidden="true" />
          {SCENARIOS.map(({ label }, i) => (
            <button key={label} type="button" aria-pressed={scenario === i}
              onClick={() => { setScenario(i); setPoint(null); }}>{label}</button>
          ))}
        </div>
      </div>
      <div ref={frame} className={`${styles.diagramWell} ${styles.chartWell}`}>
        <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`}
          onPointerMove={nearest} onPointerDown={nearest}
          onPointerLeave={e => { if (e.pointerType === "mouse") setPoint(null); }}
          onPointerCancel={() => setPoint(null)}
          role="img" aria-label="Maximum tilt against time moving in 23 bench trials. One slide and all lifts exceeded 30 degrees. Only the five carry trials also exceeded ten seconds.">
          <text className={styles.chartTitle} x={left} y={18}>MAX TILT</text>
          <text className={styles.chartTitle} x={right} y={18} textAnchor="end">TIME MOVING</text>
          {[0, 30, 60, 90, 120, 150].map(a => (
            <g key={a}>
              <line x1={left} x2={right} y1={y(a)} y2={y(a)} className={a === 30 ? styles.chartEvent : styles.chartGrid} />
              <text x={left - 8} y={y(a) + 4} className={a === 30 ? styles.chartEventLabel : styles.chartAxis} textAnchor="end">{a}°</text>
            </g>
          ))}
          <line x1={x(10)} x2={x(10)} y1={y(170)} y2={floor} className={styles.chartEvent} />
          {[0, 5, 10, 15].map(t => (
            <text key={t} x={x(t)} y={floor + 23} textAnchor="middle"
              className={t === 10 ? styles.chartEventLabel : styles.chartAxis}>{t} s</text>
          ))}
          {RECORDINGS.map(({group, seconds, tilt}, i) => (
            <circle key={i} className={tag.sample} cx={x(seconds)} cy={y(tilt)}
              r={group === scenario ? 5 : 3.5} fill={group === scenario ? "var(--accent)" : "var(--diagram-stroke)"}
              opacity={group === scenario ? 1 : 0.45} />
          ))}
          {scenario === 0 && (
            <g aria-hidden="true">
              <path d={`M${x(6)} ${y(138) + 7}L${x(6) - 10} ${y(105) - 8}h-12`} fill="none" stroke="var(--accent)" />
              <text className={styles.chartEventLabel} x={Math.max(left + 88, x(6) - 4)} y={y(105) + 4} textAnchor="end">
                Strap flipped
              </text>
            </g>
          )}
          {active && <circle cx={x(active.seconds)} cy={y(active.tilt)} r={8} stroke="var(--fg)" fill="none" />}
        </svg>
      </div>
      <p className={styles.chartReadout}>
        {active ? <><b>{active.name} {active.repeat}</b> · {active.seconds.toFixed(1)} s · {active.tilt.toFixed(1)}°</> :
          "Apple Watch · 100 Hz · 16 Nov 2026"}
      </p>
      <p className={`${styles.blockNote} ${styles.dayNote}`} aria-live="polite">{SCENARIOS[scenario].note}</p>
      <details className={tag.trials}>
        <summary>All 23 recordings</summary>
        <table>
          <thead><tr><th>Trial</th><th>Moving</th><th>Max tilt</th></tr></thead>
          <tbody>
            {RECORDINGS.map(({name, repeat, seconds, tilt}) => (
              <tr key={name + repeat}><th scope="row">{name} {repeat}</th><td>{seconds.toFixed(1)} s</td><td>{tilt.toFixed(1)}°</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

function Decisions() {
  return (
    <>
      <CapabilityCards capabilities={[
        {
          label: "Let the passenger sleep",
          desc: "A passing jolt should stay quiet. For a lift, we’re exploring a light buzz on the wrist. If the bag keeps moving, the buzz gets stronger. That gives someone making space a chance to put it back.",
        },
        {
          label: "Keep the sensor still",
          desc: "The 138° reading came from a loose strap. I want to compare a rigid mount with the strap by repeating the same slide and lift with each one.",
        },
      ]} />
      <p className={`${styles.blockNote} ${styles.dayNote}`}>
        This is an ongoing master’s project. We chose 30° and 10 seconds using the same 23 trials
        shown here. A suitcase can roll straight out of the carriage without tipping.
        That’s the next movement we need to recognise, alongside braking and turns on a real train.
      </p>
    </>
  );
}

export const SMARTTAG_SECTIONS: ExtraSection[] = [
  {
    key: "concept", title: "Concept", Body: Concept,
    note: "We wanted a solo traveller to have time to react while the suitcase was still on the train. A map showing where it ended up would come too late.",
  },
  {
    key: "motion", title: "Motion", Body: Motion,
    note: "We strapped an Apple Watch to one suitcase and recorded 23 trials. We shook the case to simulate train vibration, slid it along a shelf, lifted it and put it back, then carried it away. We also recorded it at rest.",
  },
  {
    key: "decisions", title: "Decisions", Body: Decisions,
    note: "A 30° tilt alarm would have mistaken the slide for a lift. A ten-second timer would have flagged four of the five vibration trials. In these trials, only the five carries crossed both thresholds.",
  },
];
