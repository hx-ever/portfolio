"use client";

import { useState } from "react";
import { RangeSlider } from "./liquid-glass/controls/RangeSlider";
import GlassCounter from "./liquid-glass/glass-counter";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { EXPERIENCE } from "@/lib/experience";
import styles from "./Experience.module.css";

const FIRST_YEAR = Math.min(...EXPERIENCE.map((entry) => entry.startYear));
const LAST_YEAR = Math.max(...EXPERIENCE.map((entry) => entry.endYear ?? entry.startYear));
const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, index) => FIRST_YEAR + index);
const INITIAL_YEAR = Math.max(FIRST_YEAR, Math.min(LAST_YEAR, 2025));

function entriesForYear(targetYear: number) {
  return EXPERIENCE.filter(
    ({ startYear, endYear }) => targetYear >= startYear && (endYear === undefined || targetYear <= endYear),
  );
}

export default function Experience() {
  const [year, setYear] = useState(INITIAL_YEAR);
  const reducedMotion = Boolean(useReducedMotion());
  const entries = entriesForYear(year);

  return (
    <section id="experience" className={styles.section}>
      <header className={styles.header}>
        <h1>
          Where I&rsquo;ve been<span>.</span>
        </h1>
      </header>

      <div className={styles.scrubber}>
        <div className={styles.scrubberHeader}>
          <label htmlFor="experience-year" className="sr-only">Year</label>
          <GlassCounter
            value={year}
            follow
            locales="en-US"
            format={{ useGrouping: false }}
            className={styles.readout}
          />
        </div>
        <RangeSlider
          id="experience-year"
          value={year}
          onChange={setYear}
          min={FIRST_YEAR}
          max={LAST_YEAR}
          color="#283ff4"
        />
        <div className={styles.ticks} role="group" aria-label="Choose a year">
          {YEARS.map((value, index) => (
            <button
              type="button"
              key={value}
              onClick={() => setYear(value)}
              aria-pressed={value === year}
              data-selected={value === year}
              style={{ left: `clamp(24px, ${100 * index / Math.max(YEARS.length - 1, 1)}%, 100% - 24px)` }}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {entries.length} {entries.length === 1 ? "entry" : "entries"} in {year}
      </p>
      <div className={styles.entries}>
        <AnimatePresence initial={false} mode="popLayout">
          {entries.map((entry) => (
            <motion.article
              key={entry.id}
              className={styles.entry}
              layout={reducedMotion ? false : "position"}
              layoutDependency={year}
              initial={reducedMotion ? false : { opacity: 0, y: 7 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -5 }}
              transition={{ duration: reducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className={styles.dates}>
                {entry.startYear} — {entry.endYear ?? "Present"}
                {entry.qualifier && <span>{entry.qualifier}</span>}
              </div>
              <h2>{entry.title}</h2>
              <p className={styles.org}>{entry.org}</p>
              <p className={styles.description}>{entry.description}</p>
            </motion.article>
          ))}
        </AnimatePresence>
      </div>
    </section>
  );
}
