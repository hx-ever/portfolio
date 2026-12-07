"use client";

import { useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import {
  AgXToneMapping, Color, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene,
  type WebGLRenderTarget,
} from "three";

type Softbox = [
  position: [number, number, number],
  size: [number, number],
  color: string,
  radiance: number,
  directIntensity: number,
];

type Studio = { ambient: string; exposure: number; softboxes: Softbox[] };

// Blender softbox directions and apparent sizes in camera space. Colors are
// shared with the studio references. Intensities are tuned for the live renderer.
const STUDIOS = {
  auraeyez: {
    ambient: "#A1B0C4",
    exposure: 1.9,
    softboxes: [
      [[-0.24, 0.37, 0.90], [0.52, 0.43], "#FFF6EE", 4.7, 0.70],
      [[0.88, 0.15, 0.45], [0.53, 0.78], "#E1EDFF", 1.6, 0.25],
      [[0.56, 0.73, -0.39], [0.21, 0.90], "#AFCFFF", 4.4, 0.48],
      [[-0.87, 0.49, -0.06], [0.32, 0.89], "#FFD5B2", 1.9, 0.24],
    ],
  },
  landrover: {
    ambient: "#ACBEC4",
    exposure: 2.5,
    softboxes: [
      [[-0.04, 0.59, 0.81], [0.67, 0.58], "#FFF7ED", 4.5, 0.86],
      [[0.28, -0.11, 0.96], [0.63, 0.46], "#EAF4FF", 2.6, 0.26],
      [[-0.11, 0.89, -0.43], [0.78, 0.22], "#B3DFC9", 4.0, 0.50],
      [[0.71, 0.70, -0.10], [0.29, 0.82], "#A6C9E8", 2.5, 0.32],
    ],
  },
  hxkeysair: {
    ambient: "#A6B5CA",
    exposure: 2.8,
    softboxes: [
      [[-0.65, 0.45, 0.61], [0.55, 0.39], "#FFF7EF", 4.2, 0.67],
      [[0.30, -0.13, 0.94], [0.57, 0.42], "#D8E7FF", 2.2, 0.25],
      [[0.69, 0.70, 0.20], [0.71, 0.18], "#ADCFFF", 4.5, 0.43],
      [[-0.34, 0.92, -0.21], [0.23, 0.70], "#FFE2C7", 2.9, 0.24],
    ],
  },
  corelink: {
    ambient: "#B4B9D0",
    exposure: 1.8,
    softboxes: [
      [[-0.66, 0.45, 0.60], [0.59, 0.53], "#FFF6EE", 3.9, 0.65],
      [[0.42, 0.11, 0.90], [0.58, 0.55], "#E3E9FF", 2.1, 0.25],
      [[0.63, 0.77, -0.07], [0.68, 0.18], "#B7B4FF", 4.5, 0.45],
      [[-0.53, 0.73, -0.43], [0.24, 0.68], "#EAE6FF", 2.5, 0.20],
    ],
  },
  arx: {
    ambient: "#B4ADBB",
    exposure: 2.65,
    softboxes: [
      [[-0.59, 0.48, 0.64], [0.61, 0.46], "#FFF7F1", 4.8, 0.83],
      [[0.61, 0.06, 0.79], [0.49, 0.62], "#E4EEFF", 2.5, 0.30],
      [[0.61, 0.79, -0.03], [0.60, 0.18], "#F1A5C4", 4.6, 0.51],
      [[-0.54, 0.76, -0.35], [0.27, 0.72], "#C2CEF5", 3.0, 0.34],
    ],
  },
} satisfies Record<string, Studio>;

export default function StudioLighting({ project }: { project: keyof typeof STUDIOS }) {
  const getState = useThree((state) => state.get);
  const studio = STUDIOS[project];
  const [key, ...supportingLights] = studio.softboxes;
  const [[keyX, keyY, keyZ], , keyColor, , keyIntensity] = key;
  const keyDistance = 2.8;

  useLayoutEffect(() => {
    // Capture only the lights. The actual canvas remains transparent so the
    // existing page background and the model's animation stay in place.
    const probe = new Scene();
    probe.background = new Color(studio.ambient).multiplyScalar(0.19);
    const plane = new PlaneGeometry();
    const radius = 6;
    const materials = studio.softboxes.map(([position, size, color, radiance]) => {
      const material = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(radiance) });
      const panel = new Mesh(plane, material);
      panel.position.set(...position).normalize().multiplyScalar(radius);
      panel.scale.set(size[0] * radius, size[1] * radius, 1);
      panel.lookAt(0, 0, 0);
      probe.add(panel);
      return material;
    });

    const { gl, scene } = getState();
    const generator = new PMREMGenerator(gl);
    let environment: WebGLRenderTarget;
    try {
      environment = generator.fromScene(probe, 0.021, 0.1, 16, { size: 128 });
    } finally {
      generator.dispose();
      plane.dispose();
      materials.forEach((material) => material.dispose());
    }

    const previous = scene.environment;
    const previousToneMapping = gl.toneMapping;
    const previousExposure = gl.toneMappingExposure;
    scene.environment = environment.texture;
    gl.toneMapping = AgXToneMapping;
    gl.toneMappingExposure = studio.exposure;
    return () => {
      if (scene.environment === environment.texture) scene.environment = previous;
      gl.toneMapping = previousToneMapping;
      gl.toneMappingExposure = previousExposure;
      environment.dispose();
    };
  }, [getState, studio]);

  return (
    <>
      <ambientLight color={studio.ambient} intensity={0.16} />
      <pointLight
        position={[keyX * keyDistance, keyY * keyDistance, keyZ * keyDistance]}
        color={keyColor}
        intensity={keyIntensity * keyDistance ** 2}
        decay={2}
      />
      {supportingLights.map(([position, , color, , directIntensity]) => (
        <directionalLight key={color} position={position} color={color} intensity={directIntensity} />
      ))}
    </>
  );
}
