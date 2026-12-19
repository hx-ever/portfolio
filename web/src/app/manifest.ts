import type { MetadataRoute } from "next";
import { pages, SITE_NAME } from "@/lib/identity";
import { PAPER } from "@/lib/palette";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: pages.home.title,
    short_name: SITE_NAME,
    description: pages.home.description,
    start_url: "/",
    display: "standalone",
    background_color: PAPER,
    theme_color: PAPER,
    icons: [
      { src: "/icons/app-192.png", type: "image/png", sizes: "192x192", purpose: "any" },
      { src: "/icons/app-512.png", type: "image/png", sizes: "512x512", purpose: "any" },
      { src: "/icons/maskable-512.png", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
  };
}
