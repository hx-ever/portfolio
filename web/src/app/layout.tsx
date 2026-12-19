import type { Metadata, Viewport } from "next";
import { SITE_URL, SITE_NAME } from "@/lib/identity";
import { PAPER } from "@/lib/palette";
import { Bricolage_Grotesque, IBM_Plex_Mono, Instrument_Sans } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";
import Nav from "@/components/Nav";
import AnalyticsTracker from "@/components/AnalyticsTracker";
import { LandingMaskProvider } from "@/components/LandingMaskContext";
import EasterEggs from "@/easter-eggs/EasterEggs";
import "./globals.css";

const display = Bricolage_Grotesque({
  variable: "--font-display",
  subsets: ["latin"],
});

const mono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const body = Instrument_Sans({
  variable: "--font-body",
  subsets: ["latin"],
});

// Keep home-specific cards out of the layout so missing pages cannot inherit them.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
};

// Split out of `metadata` per Next 16: theme-color tints the mobile browser
// chrome to the site's warm paper; the viewport line is the framework
// default, restated so it's explicit.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: PAPER,
};

// Person schema for richer search results; rendered once in the root layout.
const PERSON_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: SITE_NAME,
  alternateName: "Hank Hsu",
  jobTitle: "Design Engineer",
  url: SITE_URL,
  sameAs: [
    "https://github.com/hx-ever",
    "https://www.linkedin.com/in/hsinweihsu",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${display.variable} ${mono.variable} ${body.variable}`}
    >
      <head>
        {/* Setting metadata.icons would suppress Next's file-based app icons. */}
        <link rel="mask-icon" href="/icons/pinned.svg" color="#283FF4" />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(PERSON_JSONLD) }}
        />
        <LandingMaskProvider>
          <Nav />
          <AnalyticsTracker />
          <EasterEggs />
          {children}
        </LandingMaskProvider>
        {process.env.VERCEL === "1" && (
          <>
            <SpeedInsights />
            <Analytics />
          </>
        )}
      </body>
    </html>
  );
}
