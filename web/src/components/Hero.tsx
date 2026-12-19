"use client";

import ButtonGlass from "@/components/ButtonGlass";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { preload } from "react-dom";
import Link from "next/link";
import { DESIGN_ENTRY } from "@/lib/designEntry";
import { MASCOT_MODEL_URL } from "@/m7/config";
import Guestbook from "./Guestbook";
import ModelCanvas from "./three/ModelCanvas";
import type { CharacterPlacement } from "./three/HeroCharacter";
import styles from "./Hero.module.css";

const loadHeroCharacter = () => import("./three/HeroCharacter");
const cameraPosition: [number, number, number] = [0, 0.15, 4.6];

function supportsWebGL() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

class MascotBoundary extends Component<{
  children: ReactNode;
  onUnavailable: () => void;
}, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onUnavailable();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function Hero() {
  const heroRef = useRef<HTMLElement>(null);
  const characterLayer = useRef<HTMLDivElement>(null);
  const [canMountModel, setCanMountModel] = useState(false);
  const [placement, setPlacement] = useState<CharacterPlacement | null>(null);
  const updatePlacement = useCallback((next: CharacterPlacement) => setPlacement(next), []);
  const clearPlacement = useCallback(() => setPlacement(null), []);
  const characterBounds = placement?.bounds ?? null;
  const characterSettled = placement?.settled ?? true;

  useEffect(() => {
    // Give the landing content a paint before fetching hxever and loading Three.js.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (!supportsWebGL()) return;
        preload(MASCOT_MODEL_URL, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "low" });
        setCanMountModel(true);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const layer = characterLayer.current;
    if (!layer) return;
    const handleContextLoss = () => {
      setCanMountModel(false);
      clearPlacement();
    };
    layer.addEventListener("webglcontextlost", handleContextLoss, true);
    return () => layer.removeEventListener("webglcontextlost", handleContextLoss, true);
  }, [clearPlacement]);

  return (
    <section ref={heroRef} id="top" className={styles.hero}>
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.content}>
        <div className={styles.copy} data-guestbook-obstacle data-hero-copy>
          <h1 className={styles.headline}>
            Hi, I am<br />{" "}
            Hsu Hsin-Wei<span className={styles.dot}>.</span>
          </h1>
          <p className={styles.tagline}>
            <span className={styles.taglineBar} />
            <span className={styles.taglineText}>Design Engineer</span>
          </p>
          <Link data-glass-host="" href={DESIGN_ENTRY} prefetch={false} className={styles.viewWork} aria-label="View work">
            <ButtonGlass />
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none"
              stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 7 6 5 6-5" opacity=".55" />
              <path d="m6 12 6 5 6-5" />
            </svg>
          </Link>
        </div>
      </div>
      <Guestbook
        stageRef={heroRef}
        characterBounds={characterBounds}
        characterSettled={characterSettled}
      />
      <div ref={characterLayer} className={styles.characterLayer} aria-hidden="true">
        {canMountModel && (
          <MascotBoundary onUnavailable={clearPlacement}>
            <ModelCanvas
              loadModel={loadHeroCharacter}
              modelProps={{ stageRef: heroRef, onPlacementChange: updatePlacement, onUnavailable: clearPlacement }}
              cameraPosition={cameraPosition}
              fov={30}
            />
          </MascotBoundary>
        )}
      </div>
    </section>
  );
}
