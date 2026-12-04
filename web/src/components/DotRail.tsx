"use client";

import { useId, useRef } from "react";
import { SHOWCASES } from "@/lib/sections";
import { useActiveSection } from "@/lib/useActiveSection";
import styles from "./DotRail.module.css";

const IDS = SHOWCASES.map((s) => s.id);
const TOTAL = String(IDS.length).padStart(2, "0");

export default function DotRail() {
  const active = useActiveSection(IDS);
  const activeIndex = IDS.indexOf(active);
  const visible = activeIndex !== -1;
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);

  return (
    <nav className={styles.rail} aria-label="Projects" data-visible={visible} inert={!visible}>
      {SHOWCASES.map((section, i) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          aria-label={`Jump to ${section.name}`}
          className={styles.dot}
          data-active={i === activeIndex}
          aria-current={i === activeIndex ? "location" : undefined}
          style={
            i === activeIndex
              ? ({ "--dot-color": section.accent } as React.CSSProperties)
              : undefined
          }
        >
          <span className={styles.dotLabel} aria-hidden="true">{section.name}</span>
        </a>
      ))}
      <button
        type="button"
        className={styles.index}
        popoverTarget={menuId}
        aria-label={`Browse projects, ${activeIndex + 1} of ${IDS.length}`}
      >
        {SHOWCASES[activeIndex]?.index ?? "01"}/{TOTAL}
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path d="m2 6 3-3 3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div ref={menu} id={menuId} popover="auto" className={styles.projectMenu}>
        <ul aria-label="Jump to a project">
          {SHOWCASES.map((section, i) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                aria-current={i === activeIndex ? "location" : undefined}
                onClick={() => menu.current?.hidePopover()}
              >
                <span aria-hidden="true">{section.index}</span>
                {section.name}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
