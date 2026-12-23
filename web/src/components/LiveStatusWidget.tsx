"use client";

import { StaticGlass } from "./ButtonGlass";
import GlassCounter from "./liquid-glass/glass-counter";
import { HERO_ACCENT } from "@/lib/sections";
import { useLiveStats } from "@/lib/useLiveStats";
import styles from "./LiveStatusWidget.module.css";

function StatCounter({ value }: { value: number | null }) {
  if (value == null) return <span className={styles.num}>—</span>;
  return <GlassCounter value={value} follow locales="en-US" className={styles.num} />;
}

export default function LiveStatusWidget() {
  const { online, totalViews, currentPageViews, isError } = useLiveStats();

  return (
    <section
      className={styles.section}
      style={{ "--accent": HERO_ACCENT } as React.CSSProperties}
      aria-label="Live site activity"
    >
      <div className={styles.card} data-glass-host="">
        <StaticGlass />
        {isError ? (
          <p className={styles.unavailable}>Analytics unavailable</p>
        ) : (
          <>
            <div className={styles.online}>
              <span className={styles.dotWrap} aria-hidden="true">
                <span className={styles.halo} />
                <span className={styles.dot} />
              </span>
              <span className={styles.onlineText} data-loading={online == null || undefined}>
                <StatCounter value={online} />
                <span className={styles.label}>online now</span>
              </span>
            </div>

            <span className={styles.divider} aria-hidden="true" />

            <div className={styles.stat} data-loading={currentPageViews == null || undefined}>
              <StatCounter value={currentPageViews} />
              <span className={styles.label}>views here</span>
            </div>

            <span className={styles.divider} aria-hidden="true" />

            <div className={styles.stat} data-loading={totalViews == null || undefined}>
              <StatCounter value={totalViews} />
              <span className={styles.label}>total views</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
