"use client";

import { useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import StudioLighting from "./StudioLighting";

// The November base, lid and strap exports, posed as a closed loop.
// Each gallery slot needs its own Object3D, even during a cancelled swipe.
export default function SmartTagModel({ progress }: { progress: number }) {
  const { scene } = useGLTF("/smarttag-strap.glb");
  const tag = useMemo(() => scene.clone(), [scene]);
  const root = useRef<Group>(null);

  useFrame(({ clock, viewport }) => {
    if (!root.current) return;
    const still = prefersReducedMotion();
    const t = still ? 0 : clock.elapsedTime;
    const yaw = still ? 0 : (progress - 0.5) * 0.42;
    root.current.scale.setScalar(Math.min(0.022, viewport.width / 108, viewport.height / 114));
    root.current.position.y = 0.04;
    root.current.rotation.set(
      0.17 + 0.045 * Math.sin(t * 0.5),
      -0.83 + 0.13 * Math.sin(t * 0.64) + yaw,
      -0.68,
      "ZXY",
    );
  });

  return (
    <>
      <StudioLighting project="corelink" />
      <group ref={root} dispose={null}>
        <primitive object={tag} position={[0, 0, -4]} />
      </group>
    </>
  );
}
