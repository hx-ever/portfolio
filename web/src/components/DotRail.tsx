"use client";

import { useId, useRef } from "react";
import { SHOWCASES } from "@/lib/sections";
import styles from "./DotRail.module.css";

const TOTAL = String(SHOWCASES.length).padStart(2, "0");

export interface DotRailProps {
  activeIndex: number;
  onSelect: (index: number) => void;
  onStep: (delta: -1 | 1) => void;
  visible?: boolean;
}

export default function DotRail({
  activeIndex,
  onSelect,
  onStep,
  visible = true,
}: DotRailProps) {
  const inBounds = activeIndex >= 0 && activeIndex < SHOWCASES.length;
  const isVisible = visible && inBounds;
  const activeSection = inBounds ? SHOWCASES[activeIndex] : undefined;
  const atStart = activeIndex <= 0;
  const atEnd = activeIndex >= SHOWCASES.length - 1;
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);

  return (
    <nav
      className={styles.rail}
      aria-label="Projects"
      data-visible={isVisible}
      inert={!isVisible || undefined}
      style={
        activeSection
          ? ({ "--accent": activeSection.accent } as React.CSSProperties)
          : undefined
      }
    >
      <button
        type="button"
        className={styles.step}
        data-dir="up"
        aria-label="Previous project"
        aria-disabled={atStart}
        onClick={() => {
          if (!atStart) onStep(-1);
        }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 15 L12 9 L18 15"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {SHOWCASES.map((section, i) => {
        const isActive = i === activeIndex;
        return (
          <a
            key={section.id}
            href={`/designs/${section.id}`}
            aria-label={`Jump to ${section.name}`}
            className={styles.dot}
            data-active={isActive ? "true" : undefined}
            aria-current={isActive ? "location" : undefined}
            style={
              isActive
                ? ({ "--dot-color": section.accent } as React.CSSProperties)
                : undefined
            }
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onSelect(i);
            }}
          >
            <span className={styles.dotLabel} aria-hidden="true">
              {section.name}
            </span>
          </a>
        );
      })}

      <button
        type="button"
        className={styles.step}
        data-dir="down"
        aria-label="Next project"
        aria-disabled={atEnd}
        onClick={() => {
          if (!atEnd) onStep(1);
        }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M6 9 L12 15 L18 9"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <button
        type="button"
        className={styles.index}
        popoverTarget={menuId}
        aria-label={`Browse projects, ${(inBounds ? activeIndex : 0) + 1} of ${SHOWCASES.length}`}
      >
        {activeSection?.index ?? "01"}/{TOTAL}
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path
            d="m2 6 3-3 3 3"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <div ref={menu} id={menuId} popover="auto" className={styles.projectMenu}>
        <ul aria-label="Jump to a project">
          {SHOWCASES.map((section, i) => (
            <li key={section.id}>
              <a
                href={`/designs/${section.id}`}
                aria-current={i === activeIndex ? "location" : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onSelect(i);
                  menu.current?.hidePopover();
                }}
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
