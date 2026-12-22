import Experience from "@/components/Experience";
import { pageMetadata } from "@/lib/identity";
import { Stamp, Lettering } from "./Illustrations";
import styles from "./profile.module.css";

export const metadata = pageMetadata("experience", "/experience");

export default function ExperiencePage() {
  return (
    <main id="main-content" tabIndex={-1}>
      <section className={styles.profile} aria-label="About me">
        <Stamp className={styles.stamp} />
        <div className={styles.letter}>
          <p className={styles.intro}>
            I design for people.<br />
            I engineer for reality.
          </p>
          <p className={styles.note}>
            At the University of Manchester, I earned first-class honours in Electronic Engineering and served as a student representative in the Faculty of Science and Engineering.
          </p>
          <p className={styles.note}>
            I’m now pursuing an MSc in Engineering Design and Innovation at NUS. I want to help hardware teams decide what to build, who it’s for and how to make it work.
          </p>
          <p className={styles.byline}>
            <Lettering />
            <span className="sr-only">Hank, </span>Design Engineer
          </p>
        </div>
      </section>
      <Experience />
    </main>
  );
}
