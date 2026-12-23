"use client";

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

  return (
    <nav
      aria-label="Primary"
      className={`${styles.nav} ${status === "active" ? styles.masked : ""}`}
      inert={isVisible || undefined}
    >
      <Link href="/" className={styles.brand} aria-label="Hsu Hsin-Wei — home">
        <Image src="/hankhsu_logo_icon.svg" alt="" width={29} height={32} priority />
      </Link>
      <div className={styles.links}>
        {sections.map(({ label, href }) => (
          <Link key={href} href={href} aria-current={active === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
