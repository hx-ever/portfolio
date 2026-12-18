import * as THREE from "three";

// hxever has a single skinned mesh. Cache a small subset of each sole in
// model space once, then project those same vertices after each pose update.
export function createShoeContact(scene: THREE.Object3D, stage: HTMLElement, centerX: number) {
  const mesh = scene.getObjectByProperty("isSkinnedMesh", true) as THREE.SkinnedMesh | undefined;
  const shadows = stage.querySelectorAll<HTMLElement>("[data-shoe-contact]");
  if (!mesh || shadows.length !== 2) return null;

  const v = new THREE.Vector3();
  const count = mesh.geometry.attributes.position.count;
  const heights = new Float32Array(count);
  let lowest = Infinity, highest = -Infinity;
  for (let i = 0; i < count; i++) {
    heights[i] = mesh.getVertexPosition(i, v).y;
    highest = Math.max(highest, heights[i]);
    lowest = Math.min(lowest, heights[i]);
  }
  const threshold = lowest + (highest - lowest) * 0.011;
  const indices: number[][] = [[], []];
  for (let i = 0; i < count; i++) {
    if (heights[i] > threshold) continue;
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
    indices[Number(v.x > centerX)].push(i);
  }
  const soles = indices.map(ids => ids.filter((_, i) => i % Math.max(1, Math.ceil(ids.length / 80)) === 0));
  return (camera: THREE.Camera, width: number, height: number) => {
    soles.forEach((ids, index) => {
      if (!ids.length) return;
      let left = Infinity, right = -Infinity, bottom = Infinity;
      for (const id of ids) {
        mesh.getVertexPosition(id, v).applyMatrix4(mesh.matrixWorld).project(camera);
        left = Math.min(left, v.x);
        right = Math.max(right, v.x);
        bottom = Math.min(bottom, v.y);
      }
      const x = (left + right + 2) * width / 4;
      const y = (1 - bottom) * height / 2;
      const span = (right - left) * width * 0.68;
      const style = shadows[index].style;
      style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-57%)`;
      style.width = span.toFixed(1) + "px";
    });
  };
}
