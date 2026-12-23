"use client";

import { useSyncExternalStore } from "react";
import { useLandingMask } from "./LandingMaskContext";
import { GlassLayer } from "./liquid-glass/glass-layer";

const solidQuery = "(forced-colors: active), (prefers-contrast: more), (prefers-reduced-transparency: reduce)";
const prefersSolid = () => window.matchMedia(solidQuery).matches;
const serverSolid = () => true;

function subscribe(onChange: () => void) {
  const media = window.matchMedia(solidQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const optics = {
  outlineColor: "#213c74",
  outlineAlpha: 0.15,
  shadow: 0.65,
  dark: { outlineColor: "#ffe5ba", outlineAlpha: 0.34 },
};

const staticOptics = { ...optics, cursorLight: false };

// Search field optics, with the portfolio's cool rim. The field and the
// action share one lens so the end can split off without scaling the input.
const fieldOptics = {
  outlineColor: "#213c74",
  outlineAlpha: 0.15,
  outlineWidth: 0.85,
  inner: 0.25,
  reflection: 0.25,
  caustic: 0.25,
  rim: 0.75,
  mirror: 0.25,
  saturation: 2,
  shadow: 1.74,
  shadowSoftness: 4.17,
  shadowOffset: 1.82,
  shadowFlush: true,
};

type Props = {
  tinted?: boolean;
  compact?: boolean;
  still?: boolean;
};

// First child of a data-glass-host. Keep the native control in charge of
// focus, activation, and the CSS fallback until the first WebGL frame.
function useGlassEnabled() {
  const solid = useSyncExternalStore(subscribe, prefersSolid, serverSolid);
  // Compiling the glass shader during the particle intro can block its
  // first frame and trip the intro timeout on slower graphics drivers.
  const { introComplete } = useLandingMask();
  return !solid && introComplete;
}

export function ComposerGlass({ apart }: { apart: boolean }) {
  const enabled = useGlassEnabled();
  if (!enabled) return null;
  return (
    <GlassLayer
      tint={0.74}
      blur={3.5}
      optics={fieldOptics}
      swell={false}
      pull={false}
      droplet={apart ? "apart" : "merged"}
    />
  );
}

function SurfaceGlass({ tinted, compact, still }: Props) {
  const enabled = useGlassEnabled();
  if (!enabled) return null;

  return (
    <GlassLayer
      material={tinted ? "tinted" : "clear"}
      backdrop="dialog, [popover], nav"
      tint={0.48}
      blur={3}
      optics={still ? staticOptics : optics}
      swell={!still}
      pull={!still && !compact}
    />
  );
}

export function StaticGlass() {
  return <SurfaceGlass still />;
}

export default function ButtonGlass(props: Omit<Props, "still">) {
  return <SurfaceGlass {...props} />;
}
