"use client";

import ButtonGlass from "@/components/ButtonGlass";
import Image from "next/image";
import Link from "next/link";
import { DESIGN_ENTRY } from "@/lib/designEntry";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import { useLandingMask } from "./LandingMaskContext";
import styles from "./Nav.module.css";

const REST_DISPLACE = 3;

export default function Nav() {
  const pathname = usePathname();
  const { status, isVisible } = useLandingMask();
  const designsActive = pathname === "/" || pathname.startsWith("/designs/") || pathname.startsWith("/n/");
  const [scrolled, setScrolled] = useState(false);

  const navRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useRef(false);

  useEffect(() => {
    reducedMotion.current = prefersReducedMotion();
    const onScroll = () => {
      setScrolled(window.scrollY > 40);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  // Cursor-tracked specular highlight: writes a CSS var directly on the
  // nav (no React re-render per mousemove); the ::before layer translates
  // a few px toward the cursor.
  const onNavMouseMove = (event: React.MouseEvent) => {
    if (reducedMotion.current) return;
    const nav = navRef.current;
    if (!nav) return;
    const rect = nav.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    nav.style.setProperty("--spec-shift", `${(px * 16).toFixed(1)}px`);
  };

  return (
    <nav
      ref={navRef}
      aria-label="Primary"
      className={`${styles.nav} ${scrolled ? styles.scrolled : ""} ${status === "active" ? styles.masked : ""}`}
      inert={isVisible || undefined}
      onMouseMove={onNavMouseMove}
    >
      {/* Backdrop refraction: subtle noise-driven displacement layered into
          the backdrop-filter (browsers without url() support in
          backdrop-filter fall back to plain blur via the CSS cascade). */}
      <svg className={styles.defs} aria-hidden="true" focusable="false">
        <filter id="lg-distortion" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.008 0.014"
            numOctaves="2"
            seed="7"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale={REST_DISPLACE}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      <Link href="/" className={styles.brand} aria-label="Hsu Hsin-Wei — home">
        <Image
          src="/hankhsu_logo_icon.svg"
          alt=""
          width={29}
          height={32}
          priority
        />
      </Link>
      <div className={styles.links}>
        <Link
          data-glass-host=""
          href={DESIGN_ENTRY}
          aria-current={designsActive ? "page" : undefined}
        >
          <ButtonGlass compact />
          Designs
        </Link>
        <Link
          data-glass-host=""
          href="/experience"
          aria-current={pathname === "/experience" ? "page" : undefined}
        >
          <ButtonGlass compact />
          Experience
        </Link>
        <Link
          data-glass-host=""
          href="/contact"
          aria-current={pathname === "/contact" ? "page" : undefined}
        >
          <ButtonGlass compact />
          Contact
        </Link>
      </div>
    </nav>
  );
}
