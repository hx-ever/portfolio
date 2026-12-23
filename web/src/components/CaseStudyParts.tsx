import type { ComponentType, ReactNode } from "react";
import styles from "./CaseStudy.module.css";

// Building blocks shared by every case study: the diagram node, the diagram
// well (desktop SVG + stacked mobile flow), and the capability cards with
// their optional code peeks.

export interface Capability {
  label: string;
  desc: string;
  /** short verbatim code peek — omitted when the project has no public source */
  snippet?: string;
}

export interface FlowStep {
  label: string;
  detail: string;
  alternatives?: { label: string; detail: string }[];
}

/** A study-specific block rendered after the standard Board/Firmware blocks. */
export interface ExtraSection {
  key: string;
  /** heading and jump-bar label */
  title: string;
  note?: string;
  Body: ComponentType<{ accent: string }>;
}

export function DiagramNode({
  x,
  y,
  label,
  accent,
  width = 124,
}: {
  x: number;
  y: number;
  label: string;
  accent?: string;
  width?: number;
}) {
  return (
    <g>
      <rect
        x={x - width / 2}
        y={y - 21}
        width={width}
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

export function DiagramWell({
  label,
  mobileFlow,
  children,
}: {
  label: string;
  mobileFlow?: FlowStep[];
  children: ReactNode;
}) {
  return (
    <div className={styles.diagramWell} role="region" aria-label={label} data-mobile-flow={Boolean(mobileFlow)}>
      {children}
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
  );
}

export function CapabilityCards({ capabilities }: { capabilities: Capability[] }) {
  return (
    <div className={styles.cards}>
      {capabilities.map((cap) => (
        <article key={cap.label} className={styles.card}>
          <h4 className={styles.cardLabel}>{cap.label}</h4>
          <p className={styles.cardDesc}>{cap.desc}</p>
          {cap.snippet && (
            <details className={styles.peek}>
              <summary aria-label={`Code snippet for ${cap.label}`}>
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
  );
}
