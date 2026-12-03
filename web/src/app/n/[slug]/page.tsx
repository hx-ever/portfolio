import type { Metadata } from "next";
import DesignsView from "@/components/DesignsView";

const TITLE = "Guestbook Note — Hsu Hsin-Wei";
const DESCRIPTION =
  "A shared guestbook note on Hsu Hsin-Wei's design engineering portfolio.";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    // Keep raw segment if malformed percent-encoding.
  }
  const url = `/n/${encodeURIComponent(decoded)}`;

  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: url },
    openGraph: {
      title: TITLE,
      description: DESCRIPTION,
      url,
      siteName: "Hsu Hsin-Wei",
      type: "website",
      images: [
        {
          url: "/og.png",
          width: 1200,
          height: 630,
          alt: "Hsu Hsin-Wei — Design Engineer",
        },
      ],
    },
  };
}

export default function SharedNotePage() {
  return <DesignsView />;
}
