import { MeshPhysicalMaterial, type MeshPhysicalMaterialParameters } from "three";

/** Material values from the Blender studio scene for the matching CAD part. */
export function studioFinish(
  color: string,
  roughness: number,
  metalness: number,
  options?: MeshPhysicalMaterialParameters,
) {
  return new MeshPhysicalMaterial({ color, roughness, metalness, ...options });
}
