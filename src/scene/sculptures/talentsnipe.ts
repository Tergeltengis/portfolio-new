import {
  BoxGeometry,
  type BufferGeometry,
  CubicBezierCurve3,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  Object3D,
  Sphere,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createLamp, material, merge, place, solid } from '../kit.ts';
import type { Detail, SculptureFactory } from '../types.ts';

/** Radius, height and an optional rounding for one corner of a lathe profile. */
type Corner = readonly [radius: number, height: number, round?: number];

/** Bend radius of the elbow: the lens axis sits this far above the head collar. */
const BEND = 0.47;
const ELBOW = 0.41;
/** Lens axis of the tall periscope, above the water. */
const EYE = 2.3;
/** How far a sister's tube runs down from her lens axis, before scaling. */
const SISTER_TUBE = 3.15;

const SISTERS = [
  { x: -1.1, z: 0.22, eye: 0.98, scale: 0.48, facing: -0.35, pace: 0.31, phase: 0.4 },
  { x: 1.1, z: -0.42, eye: 1.22, scale: 0.48, facing: 0.4, pace: 0.23, phase: 2.6 },
  { x: 0.74, z: 0.82, eye: 0.64, scale: 0.42, facing: 0.05, pace: 0.37, phase: 4.4 },
] as const;

/** Turns a profile around the y axis. Corners must run bottom to top for the outside to face out. */
function turn(corners: readonly Corner[], segments: number, steps: number): BufferGeometry {
  const points: Vector2[] = [];
  corners.forEach(([r, y, round = 0], i) => {
    const before = corners[i - 1];
    const after = corners[i + 1];
    const here = new Vector2(r, y);
    if (round === 0 || !before || !after) {
      points.push(here);
      return;
    }
    const back = new Vector2(before[0], before[1]).sub(here);
    const ahead = new Vector2(after[0], after[1]).sub(here);
    const start = here.clone().addScaledVector(back, Math.min(0.5, round / back.length()));
    const end = here.clone().addScaledVector(ahead, Math.min(0.5, round / ahead.length()));
    for (let k = 0; k <= steps; k += 1) {
      const t = k / steps;
      points.push(start.clone().lerp(here, t).lerp(here.clone().lerp(end, t), t));
    }
  });
  return new LatheGeometry(points, segments);
}

/** RoundedBoxGeometry ignores its size when it has no rounding segments, so phones get a plain box. */
function block(width: number, height: number, depth: number, detail: Detail): BufferGeometry {
  const radius = Math.min(width, height, depth) * 0.35;
  return detail ? new RoundedBoxGeometry(width, height, depth, 1, radius) : new BoxGeometry(width, height, depth);
}

/** Lathe work modelled along +y, turned to look along +z from the end of the elbow. */
function facing(geometry: BufferGeometry): BufferGeometry {
  return place(geometry, { rx: Math.PI / 2, z: BEND });
}

/** A ring of domed bolts standing on a flange. */
function bolts(count: number, radius: number, y: number, size: number, detail: Detail): BufferGeometry[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = ((i + 0.5) / count) * Math.PI * 2;
    const bolt = turn([[size, 0], [size, size * 0.7, size * 0.5], [0, size * 1.1]], detail ? 8 : 5, 1);
    return place(bolt, { x: Math.sin(angle) * radius, y, z: Math.cos(angle) * radius });
  });
}

/** Rounded elbow and flared lens barrel. The origin is on the lens axis, above the tube. */
function elbow(detail: Detail, segments: number): BufferGeometry[] {
  const k = BEND * 0.5523;
  const bend = new CubicBezierCurve3(
    new Vector3(0, -BEND, 0),
    new Vector3(0, -BEND + k, 0),
    new Vector3(0, 0, BEND - k),
    new Vector3(0, 0, BEND),
  );
  const barrel: Corner[] = [
    [ELBOW - 0.03, -0.02], [ELBOW + 0.05, -0.02, 0.02], [ELBOW + 0.05, 0.05, 0.02], [ELBOW + 0.01, 0.07, 0.02],
    [0.57, 0.2, 0.1], [0.6, 0.4, 0.03], [0.5, 0.4, 0.02], [0.5, 0.13, 0.02], [0.4, 0.13],
  ];
  return [new TubeGeometry(bend, detail ? 12 : 7, ELBOW, segments), facing(turn(barrel, segments, detail ? 2 : 1))];
}

/** Bezel, cross hair and graduations in front of the lens. */
function reticle(detail: Detail, segments: number, bar: number): BufferGeometry[] {
  const parts = [
    facing(turn([[0.505, 0.43], [0.47, 0.43, 0.012], [0.455, 0.35, 0.02], [0.47, 0.2]], segments, detail ? 2 : 1)),
    facing(place(new TorusGeometry(0.13, bar * 0.6, detail ? 6 : 3, detail ? 28 : 14), { rx: Math.PI / 2, y: 0.33 })),
  ];
  for (let arm = 0; arm < 4; arm += 1) {
    const angle = (arm * Math.PI) / 2;
    const rod = (length: number, thick: number, reach: number, rounded: Detail): BufferGeometry =>
      place(place(block(length, thick, bar, rounded), { x: reach }), { rz: angle, z: BEND + 0.33 });
    parts.push(rod(0.42, bar, 0.27, detail));
    for (const reach of [0.24, 0.33]) parts.push(rod(bar * 0.8, bar * 4, reach, 0));
  }
  return parts;
}

function lens(segments: number, detail: Detail): BufferGeometry {
  return facing(turn([[0.5, 0.14], [0.46, 0.17, 0.02], [0.28, 0.24, 0.1], [0, 0.26]], segments, detail ? 3 : 2));
}

const talentsnipe: SculptureFactory = (detail) => {
  const object = new Group();
  const round = detail ? 38 : 18;
  const small = detail ? 18 : 10;
  const steps = detail ? 2 : 1;
  const mainX = -0.14;
  const mainZ = -0.2;
  const neck = EYE - BEND;

  // The tall periscope: everything that stays still while the head searches.
  const rung = (y: number): BufferGeometry => {
    const path = new CubicBezierCurve3(new Vector3(-0.13, 0, 0.36), new Vector3(-0.13, 0, 0.56), new Vector3(0.13, 0, 0.56), new Vector3(0.13, 0, 0.36));
    return place(new TubeGeometry(path, detail ? 12 : 7, 0.018, detail ? 8 : 5), { y, ry: 0.62 });
  };
  const float: Corner[] = [
    [0.36, -0.52], [0.52, -0.52, 0.06], [0.76, -0.2, 0.08], [0.76, 0.1, 0.05], [0.62, 0.1, 0.02],
    [0.62, 0.22, 0.04], [0.36, 0.22],
  ];
  const lower: Corner[] = [[0, -0.62], [0.4, -0.62, 0.03], [0.4, 1.08, 0.04], [0.3, 1.08]];
  const collar: Corner[] = [[0.38, 0.2], [0.53, 0.2, 0.015], [0.53, 0.29, 0.03], [0.455, 0.29, 0.015], [0.455, 0.38, 0.03], [0.38, 0.38]];
  const upper: Corner[] = [
    [0.38, 0.94], [0.44, 0.94, 0.02], [0.44, 1.06, 0.025], [0.36, 1.12, 0.02], [0.33, 1.14, 0.02],
    [0.33, 1.3], [0.312, 1.312], [0.312, 1.328], [0.33, 1.34],
    [0.33, 1.42], [0.312, 1.432], [0.312, 1.448], [0.33, 1.46],
    [0.33, neck, 0.01], [0.2, neck],
  ];
  const strap: Corner[] = [[0.38, 0.62], [0.42, 0.62, 0.012], [0.42, 0.68, 0.012], [0.38, 0.68]];

  const still = new Group();
  still.add(solid(material.moon, [
    turn(float, round, steps),
    ...SISTERS.map((s) => place(turn([
      [0.3, -0.75], [0.56, -0.75, 0.06], [0.7, -0.4, 0.06], [0.7, 0.12, 0.06], [0.52, 0.12, 0.03], [0.52, 0.26, 0.05], [0.3, 0.26],
    ], small, steps), { x: s.x - mainX, z: s.z - mainZ, sx: s.scale, sy: s.scale, sz: s.scale })),
  ]));
  still.add(solid(material.ink, [turn(lower, round, steps)]));
  still.add(solid(material.brass, [
    turn(collar, round, steps),
    turn(upper, round, 1),
    turn(strap, round, steps),
    ...bolts(12, 0.575, 0.215, 0.028, detail),
    ...[0.5, 0.8].map(rung),
  ]));
  still.position.set(mainX, 0, mainZ);

  const head = new Group();
  const lamp = createLamp(undefined, 0.2);
  const knurl = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    return place(block(0.05, 0.1, 0.04, detail), {
      x: Math.sin(angle) * 0.475, y: -BEND + 0.02, z: Math.cos(angle) * 0.475, ry: angle,
    });
  });
  head.add(solid(material.ink, elbow(detail, round)));
  head.add(solid(material.brass, [
    turn([[0.3, -BEND - 0.05], [0.47, -BEND - 0.05, 0.02], [0.47, -BEND + 0.09, 0.03], [0.39, -BEND + 0.09]], round, steps),
    ...knurl,
    ...reticle(detail, round, 0.02),
    // Lifting eye on the crown of the elbow.
    place(new TorusGeometry(0.075, 0.02, detail ? 8 : 5, detail ? 24 : 12), { y: 0.47, z: BEND + 0.02, ry: Math.PI / 2 }),
  ]));
  head.add(solid(material.coral, [facing(turn([
    [0.5, 0.37], [0.59, 0.35], [0.64, 0.36, 0.025], [0.64, 0.41, 0.03], [0.585, 0.475, 0.03], [0.515, 0.475, 0.03], [0.5, 0.37],
  ], round, detail ? 3 : 1))]));
  head.add(solid(lamp.material, [lens(round, detail)]));
  head.add(solid(material.glass, [facing(turn([[0.5, 0.42], [0.42, 0.49, 0.12], [0.2, 0.54, 0.12], [0, 0.55]], round, detail ? 3 : 2))]));
  head.position.set(mainX, EYE, mainZ);

  // A sister's tube turns with her head; it is round, so the turn does not show.
  const sisterTube: Corner[] = [[0, -SISTER_TUBE], [0.36, -SISTER_TUBE], [0.36, -1.2, 0.03], [0.25, -1.2]];
  const sisterBrass: Corner[] = [
    [0.34, -1.32], [0.41, -1.32, 0.02], [0.41, -1.2, 0.03], [0.3, -1.17, 0.02], [0.3, -BEND - 0.05, 0.01],
    [0.47, -BEND - 0.05, 0.02], [0.47, -BEND + 0.09, 0.03], [0.39, -BEND + 0.09],
  ];
  const rim: Corner[] = [[0.49, 0.36], [0.6, 0.34], [0.635, 0.36, 0.02], [0.635, 0.45, 0.03], [0.51, 0.45, 0.03], [0.49, 0.36]];
  const sisterLamp = createLamp(undefined, 0.16);
  const sisters = [
    new InstancedMesh(merge([...elbow(0, small), turn(sisterTube, small, steps)]), material.ink, SISTERS.length),
    new InstancedMesh(merge([turn(sisterBrass, small, steps), facing(turn(rim, small, 1)), ...reticle(0, small, 0.03)]), material.brass, SISTERS.length),
    new InstancedMesh(lens(small, 0), sisterLamp.material, SISTERS.length),
  ];
  for (const mesh of sisters) {
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // Three caches instance bounds on first use; this sphere holds every pose the sisters can take.
    mesh.boundingSphere = new Sphere(new Vector3(0, 0.4, 0.1), 2.4);
  }

  const pose = new Object3D();
  const update = (time: number, focus: number): void => {
    const calm = MathUtils.smoothstep(focus, 0, 1);
    const search = Math.sin(time * 0.27) * 0.62 + Math.sin(time * 0.11 + 1.3) * 0.28;
    head.rotation.y = search * (1 - calm);
    lamp.set(0.2 + Math.sin(time * 0.7) * 0.02 + calm * 0.5);
    sisterLamp.set(0.16 + calm * 0.08);

    for (let i = 0; i < SISTERS.length; i += 1) {
      const s = SISTERS[i];
      if (!s) continue;
      // They duck a little while the tall one holds the visitor's gaze.
      pose.position.set(s.x, s.eye + Math.sin(time * s.pace * 1.4 + s.phase) * 0.035 - calm * 0.06, s.z);
      pose.rotation.y = s.facing + Math.sin(time * s.pace + s.phase) * 0.7;
      pose.scale.setScalar(s.scale);
      pose.updateMatrix();
      for (const mesh of sisters) mesh.setMatrixAt(i, pose.matrix);
    }
    for (const mesh of sisters) mesh.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);

  object.add(still, head, ...sisters);
  return { object, update };
};

export default talentsnipe;
