import type { Metadata } from "next";
import type { ShowcaseSection } from "./sections";

export const SITE_URL = "https://hankhsu.com";
export const SITE_NAME = "Hsu Hsin-Wei";

export const pages = {
  home: {
    title: "Hsu Hsin-Wei · Portfolio",
    description: "I’m Hsu Hsin-Wei, a design engineer building physical products, from the enclosure and circuit board to the firmware.",
    alt: "Hsu Hsin-Wei, Design Engineer, beside Hxever in a blue jacket.",
  },
  experience: {
    title: "Experience · Hsu Hsin-Wei",
    description: "Explore my work, education and engineering projects by year.",
    alt: "Where I’ve been. Hsu Hsin-Wei’s timeline with 2025 selected.",
  },
  contact: {
    title: "Contact · Hsu Hsin-Wei",
    description: "Get in touch with me by email, or find me on GitHub and LinkedIn.",
    alt: "Let’s build. A letter with the HX mark peeks out of a blue envelope.",
  },
  guestbook: {
    title: "Guestbook · Hsu Hsin-Wei",
    description: "Open a shared note in my portfolio guestbook.",
    alt: "A shared guestbook note on Hsu Hsin-Wei’s portfolio. Hxever stands beside a sample greeting.",
  },
};

interface Preview {
  title: string;
  description: string;
  alt: string;
}

// Build both cards together. Nested metadata is replaced at each route boundary.
function preview(id: string, url: string, { title, description, alt }: Preview): Metadata {
  const base = `/identity/v1/${id}`;
  // Refresh cached Contact previews while keeping the original image paths valid.
  const revision = id === "contact" ? "?v=2" : "";
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title, description, url,
      images: [{ url: `${base}-og.png${revision}`, alt, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title, description,
      images: [{ url: `${base}-wide.png${revision}`, alt, width: 1200, height: 600 }],
    },
  };
}

export function pageMetadata(id: keyof typeof pages, path: string) {
  return preview(id, path, pages[id]);
}

const descriptions: Record<string, string> = {
  auraeyez: "A motion-activated desk assistant with expressive OLED eyes and two physical controls.",
  landrover: "A line-following rover with a custom sensor array and closed-loop steering.",
  hxkeysair: "A ten-key macropad with a custom circuit board, printed shell and programmable firmware.",
  corelink: "An ESP-NOW desk console that brings air and light readings together on one display.",
  arx: "A phone-controlled quadcopter with a custom 3D-printed frame.",
};

export function projectMetadata(section: ShowcaseSection) {
  return preview(section.id, `/designs/${section.id}`, {
    title: `${section.name} · ${SITE_NAME}`,
    description: descriptions[section.id] ?? section.summary,
    alt: section.studioRenderAlt,
  });
}
