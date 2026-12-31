import { CylinderGeometry, Group, LatheGeometry, Mesh, MeshPhysicalNodeMaterial, TorusGeometry, TubeGeometry, Vector2, Vector3, CatmullRomCurve3 } from 'three/webgpu';
import { STOP, anchorage } from './journey.ts';
import { material, place, solid } from './kit.ts';
import type { Detail } from './types.ts';
import { type SurfaceSample, sampleSurface } from './waves.ts';

/** The contact stop: a message in a bottle. */
export function createBottle(detail: Detail) {
  const segments = detail === 1 ? 72 : 32;
  const outline = [
    [0.001, -1.42], [0.2, -1.4], [0.46, -1.46], [0.58, -1.42], [0.63, -1.32], [0.64, -1.1], [0.64, 0.3],
    [0.62, 0.5], [0.53, 0.72], [0.37, 0.94], [0.27, 1.12], [0.235, 1.32], [0.23, 1.62], [0.27, 1.65], [0.285, 1.72], [0.27, 1.79], [0.2, 1.8],
  ] as const;
  const seaGlass = new MeshPhysicalNodeMaterial({ color: 0x5fb3a1, roughness: 0.06, transparent: true, opacity: 0.4, depthWrite: false, clearcoat: 1 });
  const glass = new Mesh(new LatheGeometry(outline.map(([x, y]) => new Vector2(x, y)), segments), seaGlass);
  glass.renderOrder = 2;

  // A loosely rolled letter: a spiral wall rather than a solid cylinder, so the ends show the turns.
  const spiral: Vector3[] = [];
  for (let i = 0; i <= 40; i += 1) {
    const turn = (i / 40) * Math.PI * 5.2;
    const radius = 0.12 + (i / 40) * 0.17;
    spiral.push(new Vector3(Math.cos(turn) * radius, 0, Math.sin(turn) * radius));
  }
  const edge = new CatmullRomCurve3(spiral);
  const curl = (y: number) => place(new TubeGeometry(edge, detail === 1 ? 160 : 70, 0.014, 5), { y });
  const letter = solid(material.moon, [
    place(new CylinderGeometry(0.29, 0.29, 1.72, segments, 1, true), {}), curl(0.86), curl(-0.86),
  ]);
  const ribbon = solid(material.coral, [place(new CylinderGeometry(0.302, 0.302, 0.13, segments, 1, true), {}), place(new TorusGeometry(0.075, 0.02, 8, 20), { x: 0.07, z: 0.31, rz: 0.4 }), place(new TorusGeometry(0.075, 0.02, 8, 20), { x: -0.07, z: 0.31, rz: -0.4 })]);
  const message = new Group();
  message.add(letter, ribbon);
  message.position.set(0.06, -0.3, 0);
  message.rotation.z = -0.16;

  const cork = solid(material.coral, [place(new CylinderGeometry(0.22, 0.185, 0.46, segments), { y: 1.84 })]);
  const collar = solid(material.ink, [place(new TorusGeometry(0.255, 0.035, 10, segments), { y: 1.5, rx: Math.PI / 2 })]);

  const vessel = new Group();
  vessel.add(message, glass, cork, collar);
  const object = new Group();
  object.add(vessel);
  object.scale.setScalar(1.12);

  const at = anchorage(STOP.contact);
  const surface: SurfaceSample = { height: 0, slopeX: 0, slopeZ: 0 };
  return {
    object,
    update(time: number, progress: number) {
      object.visible = Math.abs(progress - STOP.contact) < 0.95;
      if (!object.visible) return;
      sampleSurface(at.x, at.z, time, surface);
      object.position.set(at.x, surface.height * 1.4 + 0.78, at.z);
      object.rotation.set(surface.slopeZ * 1.4 + 0.12, 0.25 + Math.sin(time * 0.16) * 0.3, -0.62 - surface.slopeX * 1.8 + Math.sin(time * 0.7) * 0.05);
      vessel.rotation.y = Math.sin(time * 0.23) * 0.7;
    },
  };
}
