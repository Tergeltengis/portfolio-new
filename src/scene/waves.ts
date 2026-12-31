import type { Node } from 'three/webgpu';
import { cos, sin, vec3 } from 'three/tsl';

/**
 * One wave table drives both the GPU surface and the CPU buoyancy, so anything
 * floating sits exactly on the water that is drawn.
 */
interface Wave { readonly kx: number; readonly kz: number; readonly amp: number; readonly omega: number }

function wave(degrees: number, length: number, amp: number): Wave {
  const k = (Math.PI * 2) / length;
  const angle = (degrees * Math.PI) / 180;
  return { kx: Math.cos(angle) * k, kz: Math.sin(angle) * k, amp, omega: Math.sqrt(9.81 * k) * 0.5 };
}

const SWELL: readonly Wave[] = [
  wave(64, 13, 0.085),
  wave(112, 7.7, 0.055),
  wave(23, 4.6, 0.03),
  wave(158, 3.1, 0.018),
];

export interface SurfaceSample { height: number; slopeX: number; slopeZ: number }

export function sampleSurface(x: number, z: number, time: number, out: SurfaceSample): SurfaceSample {
  out.height = 0; out.slopeX = 0; out.slopeZ = 0;
  for (const w of SWELL) {
    const phase = x * w.kx + z * w.kz + time * w.omega;
    const slope = Math.cos(phase) * w.amp;
    out.height += Math.sin(phase) * w.amp;
    out.slopeX += slope * w.kx;
    out.slopeZ += slope * w.kz;
  }
  return out;
}

/** vec3(height, d/dx, d/dz), the GPU twin of `sampleSurface`. */
export function surfaceNode(xz: Node<'vec2'>, time: Node<'float'>): Node<'vec3'> {
  let sum: Node<'vec3'> = vec3(0);
  for (const w of SWELL) {
    const phase = xz.x.mul(w.kx).add(xz.y.mul(w.kz)).add(time.mul(w.omega));
    const slope = cos(phase).mul(w.amp);
    sum = sum.add(vec3(sin(phase).mul(w.amp), slope.mul(w.kx), slope.mul(w.kz)));
  }
  return sum;
}
