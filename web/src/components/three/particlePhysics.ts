export interface ParticleStepStats {
  displacedCount: number;
  maxOffset: number;
}

export interface ParticlePhysicsInput {
  dt: number;
  cursorActive: boolean;
  cursorX: number;
  cursorY: number;
  cursorZ: number;
  cursorVx: number;
  cursorVy: number;
}

const CUTOFF_RADIUS = 0.5;
const CUTOFF_RADIUS_SQ = CUTOFF_RADIUS * CUTOFF_RADIUS;
const REPULSION_K = 1.25;
const SOFTENING_EPS_SQ = 0.13 * 0.13;
const SPRING_K = 42;
const DAMPING_C = 11.2;
const MAX_OFFSET = 1;
const MAX_OFFSET_SQ = MAX_OFFSET * MAX_OFFSET;
const DISPLACED_THRESHOLD_SQ = 0.015 * 0.015;
const MAX_FRAME_DT = 0.14;
const MAX_SUBSTEP_DT = 0.0167;
const WAKE_STRENGTH = 0.12;
const Z_BOW = 0.3;
const MAX_CURSOR_SPEED = 10.0;

/**
 * Zero-allocation symplectic Euler physics engine for 3D like-pole magnetic
 * cursor repulsion and damped harmonic spring restoration across all particles.
 */
export class ParticlePhysicsEngine {
  readonly count: number;
  readonly offsets: Float32Array;
  private readonly restPositions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly invMasses: Float32Array;
  private readonly stiffnesses: Float32Array;
  private readonly breakAngles: Float32Array;
  private readonly stats: ParticleStepStats = { displacedCount: 0, maxOffset: 0 };

  constructor(restPositions: Float32Array, aRand: Float32Array) {
    this.count = aRand.length;
    this.restPositions = restPositions;
    this.offsets = new Float32Array(this.count * 3);
    this.velocities = new Float32Array(this.count * 3);
    this.invMasses = new Float32Array(this.count);
    this.stiffnesses = new Float32Array(this.count);
    this.breakAngles = new Float32Array(this.count);

    for (let i = 0; i < this.count; i++) {
      const r1 = aRand[i];
      const r2 = (Math.sin(r1 * 91.7) * 43758.5453) % 1;
      const frac = r2 < 0 ? r2 + 1 : r2;
      this.invMasses[i] = 0.82 + 0.36 * r1;
      this.stiffnesses[i] = SPRING_K * (0.85 + 0.3 * frac);
      this.breakAngles[i] = r1 * Math.PI * 2;
    }
  }

  step(input: ParticlePhysicsInput): ParticleStepStats {
    const clampedDt = Math.min(Math.max(input.dt, 0), MAX_FRAME_DT);
    if (clampedDt <= 0) {
      return this.stats;
    }

    const substeps = Math.min(8, Math.max(1, Math.ceil(clampedDt / MAX_SUBSTEP_DT)));
    const h = clampedDt / substeps;

    const { cursorActive, cursorX, cursorY, cursorZ } = input;
    let cvx = input.cursorVx;
    let cvy = input.cursorVy;
    const cursorSpeed = Math.hypot(cvx, cvy);
    if (cursorSpeed > MAX_CURSOR_SPEED) {
      const s = MAX_CURSOR_SPEED / cursorSpeed;
      cvx *= s;
      cvy *= s;
    }

    const count = this.count;
    const rest = this.restPositions;
    const offsets = this.offsets;
    const velocities = this.velocities;
    const invMasses = this.invMasses;
    const stiffnesses = this.stiffnesses;
    const breakAngles = this.breakAngles;

    let displacedCount = 0;
    let maxOffsetSq = 0;

    for (let stepIdx = 0; stepIdx < substeps; stepIdx++) {
      const isFinalSubstep = stepIdx === substeps - 1;

      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        let ox = offsets[i3];
        let oy = offsets[i3 + 1];
        let oz = offsets[i3 + 2];

        let vx = velocities[i3];
        let vy = velocities[i3 + 1];
        let vz = velocities[i3 + 2];

        const stiffness = stiffnesses[i];
        let fx = -stiffness * ox - DAMPING_C * vx;
        let fy = -stiffness * oy - DAMPING_C * vy;
        let fz = -stiffness * oz - DAMPING_C * vz;

        if (cursorActive) {
          let dx = rest[i3] + ox - cursorX;
          let dy = rest[i3 + 1] + oy - cursorY;
          const dz = rest[i3 + 2] + oz - cursorZ;

          let xySq = dx * dx + dy * dy;
          if (xySq < 0.0001) {
            const angle = breakAngles[i];
            dx = Math.cos(angle) * 0.01;
            dy = Math.sin(angle) * 0.01;
            xySq = 0.0001;
          }

          const distSq = xySq + dz * dz;
          if (distSq < CUTOFF_RADIUS_SQ) {
            const dist = Math.sqrt(distSq);
            const rXY = Math.sqrt(xySq);
            const falloff = 1.0 - dist / CUTOFF_RADIUS;
            const falloffSq = falloff * falloff;
            const mag = (REPULSION_K * falloffSq) / (distSq + SOFTENING_EPS_SQ);
            const invXY = 1.0 / rXY;
            const invDist = 1.0 / Math.max(dist, 1e-4);
            const dirScale = 0.75 * invXY + 0.25 * invDist;

            fx += dx * dirScale * mag + cvx * WAKE_STRENGTH * falloffSq;
            fy += dy * dirScale * mag + cvy * WAKE_STRENGTH * falloffSq;
            // Subtle 3D Z-bow forward toward the camera
            fz += (dz * invDist * 0.45 + Z_BOW * falloff) * mag;
          }
        }

        const invMass = invMasses[i];
        vx += fx * invMass * h;
        vy += fy * invMass * h;
        vz += fz * invMass * h;

        ox += vx * h;
        oy += vy * h;
        oz += vz * h;

        let offSq = ox * ox + oy * oy + oz * oz;
        if (offSq > MAX_OFFSET_SQ) {
          const scale = MAX_OFFSET / Math.sqrt(offSq);
          ox *= scale;
          oy *= scale;
          oz *= scale;
          vx *= 0.5;
          vy *= 0.5;
          vz *= 0.5;
          offSq = MAX_OFFSET_SQ;
        }

        offsets[i3] = ox;
        offsets[i3 + 1] = oy;
        offsets[i3 + 2] = oz;

        velocities[i3] = vx;
        velocities[i3 + 1] = vy;
        velocities[i3 + 2] = vz;

        if (isFinalSubstep) {
          if (offSq > DISPLACED_THRESHOLD_SQ) {
            displacedCount++;
          }
          if (offSq > maxOffsetSq) {
            maxOffsetSq = offSq;
          }
        }
      }
    }

    this.stats.displacedCount = displacedCount;
    this.stats.maxOffset = Math.sqrt(maxOffsetSq);
    return this.stats;
  }
}
