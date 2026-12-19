import type { Metadata } from "next";
import DesignsView from "@/components/DesignsView";
import { pageMetadata } from "@/lib/identity";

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
    ...pageMetadata("guestbook", url),
    robots: { index: false, follow: true },
  };
}

export default function SharedNotePage() {
  return <DesignsView />;
}
