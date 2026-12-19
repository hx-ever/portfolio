import DesignsView from "@/components/DesignsView";
import { SITE_NAME, SITE_URL, pageMetadata } from "@/lib/identity";

export const metadata = pageMetadata("home", "/");

export default function Home() {
  const site = { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url: SITE_URL };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(site) }} />
      <DesignsView />
    </>
  );
}
