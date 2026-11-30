"use client";

import { useEffect, useState } from "react";
import { preload } from "react-dom";
import Link from "next/link";
import { MASCOT_MODEL_URL } from "@/m7/config";
import HeroChat from "./HeroChat";
import ModelCanvas from "./three/ModelCanvas";
import canvasStyles from "./three/ModelCanvas.module.css";
import styles from "./Hero.module.css";

const loadHeroCharacter = () => import("./three/HeroCharacter");

export default function Hero() {
  const [canMountModel, setCanMountModel] = useState(false);

  useEffect(() => {
    // Give the landing content a paint before fetching hxever and loading Three.js.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        preload(MASCOT_MODEL_URL, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });
        setCanMountModel(true);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <section id="top" className={styles.hero}>
      <div className={styles.glow} aria-hidden="true" />
      {/* Full-width character layer: sits above the background and text so the
          walk-in path is never clipped by a container edge or covered.
          Maintains hero layout while Three.js and the model load. */}
      <div className={styles.characterLayer} aria-hidden="true">
        {canMountModel ? (
          <ModelCanvas
            loadModel={loadHeroCharacter}
            modelProps={{}}
            cameraPosition={[0, 0.15, 4.6]}
            fov={30}
          />
        ) : (
          <div className={canvasStyles.loading} data-visible="true" />
        )}
      </div>

      <div className={styles.content}>
        <div className={styles.copy}>
          <h1 className={styles.headline}>
            Hi, I am
            <br />
            Hsu Hsin-Wei<span className={styles.dot}>.</span>
          </h1>
          <p className={styles.tagline}>
            <span className={styles.taglineBar} />
            <span className={styles.taglineText}>Design Engineer</span>
          </p>
        </div>
      </div>
      <HeroChat />
      <Link href="/designs" prefetch={false} className={styles.viewWork}>
        View work <span aria-hidden="true" className={styles.arrow}>→</span>
      </Link>
    </section>
  );
}
