"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { prefersReducedMotion } from "@/lib/reducedMotion";
import StudioLighting from "./StudioLighting";

// The print is the team's original plate illustration. Project only the face
// onto the shallow bowl, leaving the foot, rolled lip and back unprinted.
function Porcelain() {
  const print = useTexture("/dragon-claw/porcelain.webp");
  const surface = useMemo(() => {
    const profile = [[0, 0], [.47, .004], [.57, .014], [.66, .038], [.76, .083],
      [.88, .145], [.95, .19], [.986, .206], [1, .209]];
    const geometry = new THREE.LatheGeometry(profile.reverse().map(([r, z]) => new THREE.Vector2(r, z)), 160);
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, .498 + position.getX(i) * .451, .513 - position.getZ(i) * .455);
    }
    return geometry;
  }, []);
  const back = useMemo(() => new THREE.LatheGeometry([
    [1, .209], [1.009, .205], [1.012, .197], [1.005, .186], [.94, .15],
    [.79, .062], [.64, -.011], [.55, -.046], [.51, -.05], [.503, -.098],
    [.472, -.098], [.468, -.052], [0, -.049],
  ].reverse().map(([r, z]) => new THREE.Vector2(r, z)), 160), []);
  return (
    <group rotation={[Math.PI / 2, 0, 0]}>
      <mesh geometry={surface}>
        <meshPhysicalMaterial map={print} color="#fdf9f6" roughness={.56} clearcoat={.16} clearcoatRoughness={.26} />
      </mesh>
      <mesh geometry={back}>
        <meshPhysicalMaterial color="#ede3d2" roughness={.3} clearcoat={.32} />
      </mesh>
      <mesh position={[0, .202, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.005, .0038, 8, 160]} />
        <meshStandardMaterial color="#b79055" metalness={.6} roughness={.33} />
      </mesh>
    </group>
  );
}

type V = [number, number, number];
function Part({ at, size, radius, color, metal = .15 }: {
  at: V; size: V; radius: number; color: string; metal?: number;
}) {
  return (
    <RoundedBox args={size} position={at} radius={radius} smoothness={3}>
      <meshStandardMaterial color={color} roughness={.44} metalness={metal} />
    </RoundedBox>
  );
}

function Motor({ angle, side }: { angle: number; side: number }) {
  // The wires leave the four sockets in pairs, then follow the strap.
  const cable = useMemo(() => {
    const low = angle > Math.PI / 2;
    const points: V[] = [
      [side * .105, low ? .361 : .433, .201],
      [side * .105, low ? .358 : .429, .245],
      [side * .172, low ? .317 : .374, .241],
      [side * .225, .294, low ? .168 : .141],
    ];
    for (let a = .76; a < angle; a += .14) {
      points.push([side * .372 * Math.sin(a), .372 * Math.cos(a), .115]);
    }
    points.push([side * .331 * Math.sin(angle), .331 * Math.cos(angle), .09]);
    return new THREE.CatmullRomCurve3(points.map(v => new THREE.Vector3(...v)));
  }, [angle, side]);
  return (
    <>
      <Part at={[side * .105, angle > Math.PI / 2 ? .361 : .433, .191]} size={[.074, .046, .038]} radius={.009} color="#10151f" />
      <mesh>
        <tubeGeometry args={[cable, 48, .009, 8, false]} />
        <meshStandardMaterial color="#1c2230" roughness={.4} />
      </mesh>
      <group rotation={[0, 0, -angle * side]}>
        <Part at={[0, .34, 0]} size={[.163, .052, .2]} radius={.017} color="#212838" />
        <Part at={[0, .338, .098]} size={[.086, .03, .029]} radius={.008} color="#10151f" />
        <mesh position={[0, .306, 0]}>
          <cylinderGeometry args={[.068, .068, .02, 40]} />
          <meshStandardMaterial color="#454c5b" metalness={.62} roughness={.38} />
        </mesh>
        <mesh position={[0, .294, 0]}>
          <cylinderGeometry args={[.06, .06, .008, 40]} />
          <meshStandardMaterial color="#151b27" roughness={.72} />
        </mesh>
      </group>
    </>
  );
}

// Presentation reconstruction of the graphite enclosure from the project deck.
function Wristband() {
  const strap = useMemo(() => new THREE.LatheGeometry([
    [.36, -.1], [.365, -.1], [.37, -.096], [.37, .096], [.365, .1],
    [.35, .1], [.346, .096], [.346, -.096], [.351, -.1], [.36, -.1],
  ].map(([r, y]) => new THREE.Vector2(r, y)), 120), []);
  return (
    <group>
      <mesh geometry={strap} rotation={[Math.PI / 2, 0, 0]}>
        <meshStandardMaterial color="#222a39" roughness={.8} />
      </mesh>
      {[-1, 1].map(side => (
        <group key={side}>
          <mesh position={[0, 0, side * .088]}>
            <torusGeometry args={[.369, .003, 6, 132]} />
            <meshStandardMaterial color="#586076" roughness={.79} />
          </mesh>
          <Motor angle={1.13} side={side} />
          <Motor angle={2.47} side={side} />
          <group rotation={[0, 0, side * .78]}>
            <Part at={[0, .356, 0]} size={[.036, .047, .225]} radius={.009} color="#394256" metal={.6} />
          </group>
        </group>
      ))}
      <Part at={[0, .399, -.04]} size={[.48, .19, .382]} radius={.032} color="#303645" />
      <Part at={[0, .399, .139]} size={[.473, .182, .046]} radius={.016} color="#0c111c" />
      <Part at={[0, .399, .154]} size={[.48, .19, .048]} radius={.017} color="#353c4a" />
      <Part at={[0, .399, .179]} size={[.454, .164, .006]} radius={.003} color="#252a35" />
      <Part at={[0, .398, .183]} size={[.084, .035, .009]} radius={.004} color="#aca795" metal={.8} />
      <Part at={[0, .398, .188]} size={[.074, .024, .008]} radius={.004} color="#070810" />
      <Part at={[0, .398, .192]} size={[.046, .006, .006]} radius={.002} color="#676567" />
      <Part at={[0, .469, .186]} size={[.094, .017, .019]} radius={.004} color="#141925" />
      <Part at={[-.018, .469, .197]} size={[.045, .014, .008]} radius={.003} color="#848b9b" metal={.8} />
    </group>
  );
}

export default function DragonClawModel({ progress }: { progress: number }) {
  const root = useRef<THREE.Group>(null);
  const dish = useRef<THREE.Group>(null);
  const band = useRef<THREE.Group>(null);
  useFrame(({ clock, viewport }) => {
    if (!root.current || !dish.current || !band.current) return;
    const still = prefersReducedMotion();
    const t = still ? 0 : clock.elapsedTime;
    const yaw = still ? 0 : (progress - .5) * .38;
    root.current.scale.setScalar(Math.min(1, viewport.width / 2.46, viewport.height / 2.18));
    dish.current.rotation.set(.19 + .035 * Math.sin(t * .58), .48 + Math.sin(t * .62) * .095 + yaw, -.11);
    band.current.rotation.set(.31, -.55 + Math.sin(t * .62) * .13 + yaw, -.14);
    band.current.position.y = -.38 + .019 * Math.sin(t * .85);
  });
  return (
    <>
      <StudioLighting project="corelink" />
      <group ref={root}>
        <group ref={dish} position={[-.22, .11, -.25]} scale={.94}>
          <Porcelain />
        </group>
        <group ref={band} position={[.50, -.38, .40]} scale={1.15}>
          <Wristband />
        </group>
      </group>
    </>
  );
}
