import Link from "next/link";
import styles from "./not-found.module.css";

export const metadata = { title: "Page not found · Hsu Hsin-Wei" };

export default function NotFound() {
  return (
    <main id="main-content" tabIndex={-1} className={styles.page}>
      <span className={styles.eyebrow}>404</span>
      <h1 className={styles.headline}>
        Page not found<span className={styles.dot}>.</span>
      </h1>
      <Link href="/" className={styles.home}>Back to designs →</Link>
    </main>
  );
}
