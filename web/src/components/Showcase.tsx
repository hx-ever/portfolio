"use client";

import { useCallback, useRef, useState, type RefObject } from "react";
import Image from "next/image";
import CaseStudyCta, { CaseStudyGlyph } from "./CaseStudy";
import ModelCanvas, { type ModelLoader } from "./three/ModelCanvas";
import { useSectionProgress } from "@/lib/useSectionProgress";
import {
  useSectionPointer,
  type SectionPointer,
} from "@/lib/useSectionPointer";
import type { ShowcaseSection } from "@/lib/sections";
import styles from "./Showcase.module.css";

type ModelProps = { progress: number; pointer?: RefObject<SectionPointer> };

const MODELS: Record<string, ModelLoader<ModelProps>> = {
  auraeyez: () => import("./three/AuraEyezModel"),
  landrover: () => import("./three/BuggyModel"),
  hxkeysair: () => import("./three/KeycapModel"),
  corelink: () => import("./three/PulseModel"),
  arx: () => import("./three/EchoModel"),
};

export default function Showcase({
  section,
  enabled = true,
}: {
  section: ShowcaseSection;
  enabled?: boolean;
}) {
  const { ref, progress } = useSectionProgress<HTMLElement>();
  const isAuraEyez = section.id === "auraeyez";
  const [showModel, setShowModel] = useState(false);
  const [modelUnavailable, setModelUnavailable] = useState(false);
  const pointer = useSectionPointer(ref, isAuraEyez && showModel);
  const returnToStudio = useCallback(() => {
    setModelUnavailable(true);
    setShowModel(false);
  }, []);
  const still = (
    <div className={isAuraEyez ? styles.studioStill : styles.still}>
      <Image
        src={`/showcase-stills/${section.id}.webp`}
        alt={isAuraEyez
          ? "AuraEyez with a satin silver enclosure, amber knobs, and illuminated OLED eyes"
          : `Static view of ${section.name}`}
        {...(isAuraEyez ? { width: 1536, height: 1024 } : { fill: true })}
        unoptimized
      />
    </div>
  );

  return (
    <section
      id={section.id}
      tabIndex={-1}
      ref={ref}
      className={styles.section}
      data-layout={section.layout}
      style={{ "--accent": section.accent } as React.CSSProperties}
    >
      <span className={styles.ghostNumeral} aria-hidden="true">
        {section.index}
      </span>

      <div className={styles.layout}>
        <div className={styles.stage} id={isAuraEyez ? "auraeyez-media" : undefined}>
          {/* the drone (arx) flies in from above: its canvas bleeds upward so
              the entry happens at the section's top edge, never mid-stage —
              EchoModel compensates the composition for the extra headroom */}
          {isAuraEyez && !showModel ? still : (
            <ModelCanvas
              enabled={enabled}
              loadModel={MODELS[section.id]}
              modelProps={{ progress, pointer }}
              cameraPosition={[0, 0, 4]}
              fov={34}
              className={section.id === "arx" ? styles.bleedTop : undefined}
              fallback={still}
              onUnavailable={isAuraEyez ? returnToStudio : undefined}
            />
          )}
        </div>

        <div className={styles.copy}>
          <span className={styles.tag}>
            <span style={{ color: section.accent }}>{section.index}</span> ·{" "}
            {section.tag}
          </span>
          <h2 className={styles.title}>{section.name}</h2>
          <p className={styles.description}>{section.summary}</p>
          <div className={isAuraEyez ? styles.mediaActions : undefined}>
            {section.caseStudy ? (
              <CaseStudyCta section={section} />
            ) : (
              <CtaLink section={section} />
            )}
            {isAuraEyez && (
              <button
                type="button"
                className={styles.mediaToggle}
                aria-controls="auraeyez-media"
                aria-disabled={modelUnavailable || undefined}
                onClick={() => {
                  if (!modelUnavailable) setShowModel(!showModel);
                }}
              >
                {showModel ? "View studio render" : "Explore in 3D"}
              </button>
            )}
          </div>
          {modelUnavailable && (
            <p className={styles.mediaStatus} role="status">Interactive 3D is unavailable here.</p>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * The case-study link. Sections that carry a `preview` asset (currently only
 * Hxkeys Air's KiCad PCB export) get a hover/focus glass preview panel in
 * the Contact-dock tooltip language: same frosted material, same 200ms
 * fade-and-6px-slide. The panel is position:fixed and placed from the link's
 * rect on each show — above the link, flipping below when the fixed nav
 * leaves no room, clamped to the viewport on every edge — so the section's
 * overflow:hidden can never clip it. It's a child of the hover wrapper, so
 * moving the cursor from the link onto the panel keeps it open; leaving both
 * fades it out.
 */
function CtaLink({ section }: { section: ShowcaseSection }) {
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, below: false });

  const anchorProps = {
    href: section.href ?? (section.id === "arx" ? "/contact" : "#"),
    className: styles.cta,
    "aria-label": `View case study for ${section.name}`,
    ...(section.href?.startsWith("http")
      ? { target: "_blank", rel: "noopener noreferrer" }
      : {}),
  };
  const preview = section.preview;
  if (!preview) return <a {...anchorProps}><CaseStudyGlyph />Case study</a>;

  const show = () => {
    const wrap = wrapRef.current;
    const panel = panelRef.current;
    if (wrap && panel) {
      const link = wrap.getBoundingClientRect();
      const GAP = 12;
      const MARGIN = 16; // minimum clearance from the viewport edges
      const NAV_CLEAR = 96; // fixed nav bottom + breathing room
      const fitsAbove = link.top - GAP - panel.offsetHeight >= NAV_CLEAR;
      const top = Math.min(
        fitsAbove ? link.top - GAP - panel.offsetHeight : link.bottom + GAP,
        window.innerHeight - panel.offsetHeight - MARGIN
      );
      const left = Math.max(
        MARGIN,
        Math.min(link.left, window.innerWidth - panel.offsetWidth - MARGIN)
      );
      setPos({ top, left, below: !fitsAbove });
    }
    setVisible(true);
  };
  const hide = () => setVisible(false);

  return (
    <span
      ref={wrapRef}
      className={styles.previewWrap}
      onMouseEnter={show}
      onMouseLeave={hide}
    >
      <a {...anchorProps} onFocus={show} onBlur={hide}>
        <CaseStudyGlyph />
        Case study
      </a>
      <div
        ref={panelRef}
        className={styles.previewPanel}
        data-visible={visible}
        data-placement={pos.below ? "below" : "above"}
        style={{ top: pos.top, left: pos.left }}
      >
        <Image
          src={preview.src}
          alt={preview.alt}
          width={preview.width}
          height={preview.height}
          className={styles.previewImage}
        />
        <span className={styles.previewCaption}>{preview.caption}</span>
      </div>
    </span>
  );
}
