import { DynamicDrawUsage, Group, InstancedMesh, LatheGeometry, MeshStandardNodeMaterial, Object3D, Vector2 } from 'three/webgpu';
import { color, mix, positionGeometry, smoothstep, uniform } from 'three/tsl';
import { STOP, anchorage } from './journey.ts';
import { material, seeded } from './kit.ts';
import type { Detail } from './types.ts';
import { type SurfaceSample, sampleSurface } from './waves.ts';

/** Floating lanterns for the "about" stop: one flame passing its light on to many. */
export function createLanterns(detail: Detail) {
  const count = detail === 1 ? 46 : 24;
  const random = seeded(12);
  const at = anchorage(STOP.about);
  const segments = detail === 1 ? 28 : 14;
  const profile = (points: readonly (readonly [number, number])[]) =>
    new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), segments);

  const glow = uniform(1);
  const paper = new MeshStandardNodeMaterial({ color: 0x2a1a10, roughness: 0.9 });
  // The flame sits low, so the paper is brightest near the base and falls to ember orange at the rim.
  paper.emissiveNode = mix(color(0xffc27a), color(0xf0562a), smoothstep(0.16, 0.58, positionGeometry.y)).mul(glow);
  const shade = new InstancedMesh(profile([[0.001, 0.08], [0.2, 0.08], [0.27, 0.2], [0.27, 0.42], [0.2, 0.55], [0.12, 0.56]]), paper, count);
  const base = new InstancedMesh(profile([[0.001, -0.1], [0.24, -0.1], [0.37, -0.02], [0.39, 0.05], [0.33, 0.09], [0.001, 0.09]]), material.ink, count);
  for (const mesh of [shade, base]) {
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
  }

  const spots: { x: number; z: number; size: number; turn: number }[] = [];
  for (let i = 0; spots.length < count; i += 1) {
    const ring = Math.sqrt(i / (count * 1.7));
    const angle = i * 2.39996;
    const dx = Math.cos(angle) * ring * 12 + (random() - 0.5) * 0.9;
    const dz = Math.sin(angle) * ring * 10 - 1.5 + (random() - 0.5) * 0.9;
    const size = i === 0 ? 2.1 : 0.75 + random() * 0.55;
    const turn = random() * 6.28;
    // Keep the water behind the paragraph clear, as seen from this stop's camera heading.
    const across = dx * Math.cos(0.3) - dz * Math.sin(0.3);
    const depth = 13 - (dx * Math.sin(0.3) + dz * Math.cos(0.3));
    if (depth < 4.5 || across < -0.2 - depth * 0.15) continue;
    spots.push({ x: at.x + dx, z: at.z + dz, size, turn });
  }

  const object = new Group();
  object.add(shade, base);
  const dummy = new Object3D();
  const surface: SurfaceSample = { height: 0, slopeX: 0, slopeZ: 0 };
  return {
    object,
    update(time: number, progress: number) {
      const away = Math.abs(progress - STOP.about);
      object.visible = away < 1.35;
      if (!object.visible) return;
      glow.value = 1.05 - Math.min(away, 1) * 0.35 + Math.sin(time * 1.7) * 0.05;
      spots.forEach((spot, i) => {
        sampleSurface(spot.x, spot.z, time, surface);
        dummy.position.set(spot.x, surface.height, spot.z);
        dummy.rotation.set(surface.slopeZ, spot.turn, -surface.slopeX);
        dummy.scale.setScalar(spot.size);
        dummy.updateMatrix();
        shade.setMatrixAt(i, dummy.matrix);
        base.setMatrixAt(i, dummy.matrix);
      });
      shade.instanceMatrix.needsUpdate = true;
      base.instanceMatrix.needsUpdate = true;
    },
  };
}
