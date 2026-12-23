import Contact from "@/components/Contact";
import LiveStatusWidget from "@/components/LiveStatusWidget";
import WorldMap from "@/components/WorldMap";
import { pageMetadata } from "@/lib/identity";

import styles from "./contact.module.css";

export const metadata = pageMetadata("contact", "/contact");

export default function ContactPage() {
  return (
    <main id="main-content" tabIndex={-1} className={styles.page}>
      <div className={styles.spread}>
        <Contact />
        <WorldMap />
      </div>
      <LiveStatusWidget />
    </main>
  );
}
