"use client";

import { useEffect, useState } from "react";
import ButtonGlass from "./ButtonGlass";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import Image from "next/image";
import Link from "next/link";
import { DESIGN_ENTRY } from "@/lib/designEntry";
import { usePathname } from "next/navigation";
import { useLandingMask } from "./LandingMaskContext";
import styles from "./Nav.module.css";

const sections = [
  { label: "Designs", href: DESIGN_ENTRY },
  { label: "Experience", href: "/experience" },
  { label: "Contact", href: "/contact" },
];

export default function Nav() {
  const pathname = usePathname();
  const { status, isVisible } = useLandingMask();
  const active = pathname.startsWith("/designs/") || pathname === "/" || pathname.startsWith("/n/")
    ? DESIGN_ENTRY : pathname;

  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const syncShadow = () => setScrolled(window.scrollY > 40);
    syncShadow();
    window.addEventListener("scroll", syncShadow, { passive: true });
    window.addEventListener("resize", syncShadow);
    return () => {
      window.removeEventListener("scroll", syncShadow);
      window.removeEventListener("resize", syncShadow);
    };
  }, []);

  return (
    <nav
      aria-label="Primary"
      className={`${styles.nav} ${scrolled ? styles.scrolled : ""} ${status === "active" ? styles.masked : ""}`}
      inert={isVisible || undefined}
      onMouseMove={({ currentTarget, clientX }) => {
        if (prefersReducedMotion()) return;
        const rect = currentTarget.getBoundingClientRect();
        const shift = ((clientX - rect.left) / rect.width - 0.5) * 16;
        currentTarget.style.setProperty("--spec-shift", `${shift.toFixed(1)}px`);
      }}
    >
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
            scale={3}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      <Link href="/" className={styles.brand} aria-label="Hsu Hsin-Wei — home">
        <Image src="/hankhsu_logo_icon.svg" alt="" width={29} height={32} priority />
      </Link>
      {/* Separate hosts keep the hovered lens from merging into hidden neighbours. */}
      <ul className={styles.links}>
        {sections.map(({ label, href }) => (
          <li key={href}>
            <Link data-glass-host="" href={href} aria-current={active === href ? "page" : undefined}>
              {!isVisible && <ButtonGlass compact />}
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
