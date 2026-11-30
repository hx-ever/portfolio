import type { Metadata } from "next";
import DotRail from "@/components/DotRail";
import Showcase from "@/components/Showcase";
import { SHOWCASES } from "@/lib/sections";

const TITLE = "Designs — Hsu Hsin-Wei";
const DESCRIPTION =
  "Featured design engineering projects by Hsu Hsin-Wei — embedded systems, robotics, and hardware.";

export const metadata: Metadata = {
  title: "Designs",
  description: DESCRIPTION,
  alternates: { canonical: "/designs" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/designs",
    siteName: "Hsu Hsin-Wei",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Hsu Hsin-Wei — Design Engineer" }],
  },
};

export default function DesignsPage() {
  return (
    <>
      <DotRail />
      <main id="main-content" tabIndex={-1}>
        {SHOWCASES.map((section) => (
          <Showcase key={section.id} section={section} />
        ))}
      </main>
    </>
  );
}
