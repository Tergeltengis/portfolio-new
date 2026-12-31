import {
  type BufferGeometry, CatmullRomCurve3, DynamicDrawUsage, EllipseCurve, ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, MathUtils, Matrix4,
  QuadraticBezierCurve, Quaternion, Shape, TubeGeometry, Vector2, Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLamp, material, place, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

/** Radius, height and an optional rounding for that corner. */
type Corner = readonly [radius: number, height: number, round?: number];

interface Gauge {
  /** Centre on the console face, and dial radius. */
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly ticks: number;
  /** Needle readings from 0 to 1, idle and when the project is being read. */
  readonly idle: number;
  readonly reading: number;
}

const GAUGES: readonly Gauge[] = [
  { x: -0.6, y: 0, r: 0.42, ticks: 13, idle: 0.3, reading: 0.8 },
  { x: 0.27, y: 0.2, r: 0.27, ticks: 9, idle: 0.42, reading: 0.66 },
  { x: 0.87, y: 0.27, r: 0.18, ticks: 7, idle: 0.24, reading: 0.9 },
];
/** Idle and focused heights of the lamp bars. */
const BARS: readonly (readonly [idle: number, reading: number])[] = [
  [0.09, 0.12], [0.14, 0.18], [0.1, 0.15], [0.15, 0.23], [0.12, 0.26], [0.18, 0.32],
];
const SWEEP = MathUtils.degToRad(125);
const FACE = 0.17;
const BAR_HEIGHT = 0.16;
/** The hood turns about a line along the console; `back` and `lip` are angles above straight ahead. */
const HOOD = { y: 0.5, z: 0.03, half: 0.94, radius: 0.38, back: 2.9, lip: 0.4 };

/** Revolves a profile listed from the bottom of the axis outward and up, so normals face out. */
function turned(profile: readonly Corner[], segments: number, steps: number): BufferGeometry {
  const points = profile.flatMap(([x, y, round = 0], i) => {
    const here = new Vector2(x, y);
    const before = profile[i - 1];
    const after = profile[i + 1];
    if (round === 0 || steps === 0 || !before || !after) return [here];
    const from = new Vector2(before[0] - x, before[1] - y).setLength(round).add(here);
    const to = new Vector2(after[0] - x, after[1] - y).setLength(round).add(here);
    return new QuadraticBezierCurve(from, here, to).getPoints(steps);
  });
  return new LatheGeometry(points, segments);
}

/** Extrudes along z from `back` to `front`, bevels included, with smooth bevels. Arcs get twice `curveSegments`. */
function extruded(shape: Shape, back: number, front: number, bevel: number, steps: number, curveSegments: number): BufferGeometry {
  const body = new ExtrudeGeometry(shape, {
    depth: front - back - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: steps, curveSegments,
  });
  return toCreasedNormals(place(body, { z: back + bevel }), 0.7);
}

function roundedRect(halfWidth: number, halfHeight: number, r: number): Shape {
  const shape = new Shape();
  const x = halfWidth - r;
  const y = halfHeight - r;
  shape.absarc(x, y, r, 0, Math.PI / 2);
  shape.absarc(-x, y, r, Math.PI / 2, Math.PI);
  shape.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
  shape.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
  return shape;
}

/** A band between two radii, from one angle to another. */
function sector(inner: number, outer: number, from: number, to: number): Shape {
  const shape = new Shape();
  shape.absarc(0, 0, outer, from, to);
  shape.absarc(0, 0, inner, to, from, true);
  shape.closePath();
  return shape;
}

const needleAngle = (value: number): number => MathUtils.lerp(SWEEP, -SWEEP, value);

const mymot: SculptureFactory = (detail) => {
  const object = new Group();
  const desk = new Group();
  desk.position.set(0, 1.84, 0.02);
  desk.rotation.x = -0.3;
  desk.updateMatrix();

  const wide = detail ? 56 : 26;
  const mid = detail ? 36 : 16;
  const small = detail ? 12 : 7;
  const steps = detail ? 3 : 1;

  // Parts on the console are modelled flat, facing +z, then carried up to the tilted console.
  const onConsole = (geometry: BufferGeometry): BufferGeometry => geometry.applyMatrix4(desk.matrix);
  /** Turned parts on the console point out of its face instead of up. */
  const onFace = (geometry: BufferGeometry, x: number, y: number, z = FACE): BufferGeometry =>
    onConsole(place(geometry, { x, y, z, rx: Math.PI / 2 }));

  const moon: BufferGeometry[] = [];
  const ink: BufferGeometry[] = [];
  const brass: BufferGeometry[] = [];
  const tide: BufferGeometry[] = [];
  const halo: BufferGeometry[] = [];
  const domes: BufferGeometry[] = [];

  // Float
  ink.push(turned([
    [0, -0.44], [1.08, -0.44, 0.12], [1.42, -0.1, 0.16], [1.42, 0.14, 0.05], [0, 0.14],
  ], wide, steps));
  brass.push(turned([[1.4, 0.05], [1.455, 0.05, 0.014], [1.455, 0.1, 0.014], [1.4, 0.1]], wide, 1));
  const planks = 16;
  const step = (Math.PI * 2) / planks;
  for (let i = 0; i < planks; i += 1) {
    const plank = extruded(sector(0.66, 1.33, i * step + 0.012, (i + 1) * step - 0.012), 0.1, 0.19, 0.012, 1, detail ? 2 : 1);
    moon.push(place(plank, { rx: -Math.PI / 2 }));
  }
  brass.push(turned([[0, 0.12], [0.64, 0.12], [0.64, 0.205, 0.015], [0.56, 0.205], [0, 0.205]], mid, 1));
  for (let i = 0; i < 4; i += 1) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const at = { x: Math.sin(angle) * 1.16, z: Math.cos(angle) * 1.16 };
    brass.push(
      place(turned([[0, 0], [0.06, 0], [0.06, 0.018, 0.01], [0.024, 0.034, 0.01], [0.022, 0.09]], small, 1), { ...at, y: 0.185 }),
      place(turned([[0, -0.13], [0.014, -0.125], [0.026, -0.03, 0.02], [0.026, 0.03, 0.02], [0.014, 0.125], [0, 0.13]], small, 1), { ...at, y: 0.29, rz: Math.PI / 2, ry: angle }),
    );
  }

  // Pedestal
  moon.push(turned([
    [0, 0.19], [0.54, 0.19], [0.54, 0.29, 0.035], [0.45, 0.33, 0.04], [0.23, 0.46, 0.13], [0.16, 0.74, 0.12], [0.27, 0.93, 0.06], [0.27, 1.02, 0.03], [0, 1.02],
  ], mid, detail ? 4 : 2));
  brass.push(
    turned([[0.4, 0.33], [0.43, 0.335, 0.01], [0.43, 0.365, 0.012], [0.33, 0.375]], mid, 1),
    turned([[0.15, 0.665], [0.215, 0.672, 0.012], [0.215, 0.712, 0.012], [0.15, 0.72]], mid, 1),
    turned([[0, 1.0], [0.31, 1.0, 0.012], [0.31, 1.05, 0.02], [0.15, 1.085, 0.03], [0.1, 1.17, 0.02], [0, 1.18]], mid, detail ? 2 : 1),
  );

  // The two compass-correcting spheres every binnacle carries
  brass.push(place(turned([[0, -0.5], [0.028, -0.5], [0.028, 0.5], [0, 0.5]], small, 0), { y: 0.692, rz: Math.PI / 2 }));
  for (const side of [-1, 1]) {
    const ball: Corner[] = [];
    const rings = detail ? 12 : 8;
    for (let i = 0; i <= rings; i += 1) {
      const angle = (i / rings) * Math.PI;
      ball.push([Math.sin(angle) * 0.17, -Math.cos(angle) * 0.17]);
    }
    tide.push(place(turned(ball, detail ? 22 : 12, 0), { x: side * 0.56, y: 0.692 }));
    brass.push(place(turned([[0, 0], [0.05, 0], [0.05, 0.025, 0.01], [0, 0.045]], small, 1), { x: side * 0.72, y: 0.692, rz: -side * Math.PI / 2 }));
  }

  // Yoke: one brass sweep from the pedestal head to a trunnion on each side, following the console's corners
  const sweep = [
    new Vector2(-1.27, 1.84),
    ...new EllipseCurve(-0.91, 1.48, 0.36, 0.36, Math.PI, Math.PI * 1.5).getPoints(8),
    new Vector2(0, 1.12),
    ...new EllipseCurve(0.91, 1.48, 0.36, 0.36, Math.PI * 1.5, Math.PI * 2).getPoints(8),
    new Vector2(1.27, 1.84),
  ].map(({ x, y }) => new Vector3(x, y, 0.02));
  brass.push(new TubeGeometry(new CatmullRomCurve3(sweep), detail ? 44 : 24, 0.044, detail ? 8 : 5));
  for (const side of [-1, 1]) {
    brass.push(place(turned([
      [0, -0.14], [0.045, -0.14], [0.045, -0.055], [0.095, -0.05, 0.01], [0.095, 0.035, 0.02], [0.06, 0.06, 0.015], [0.055, 0.085, 0.01], [0, 0.095],
    ], small + 4, 1), { x: side * 1.27, y: 1.84, z: 0.02, rz: -side * Math.PI / 2 }));
  }

  // Console body with a brass belt
  const corner = detail ? 6 : 3;
  ink.push(onConsole(extruded(roundedRect(1.18, 0.62, 0.27), -0.2, FACE, 0.05, steps, corner)));
  brass.push(onConsole(extruded(roundedRect(1.2, 0.64, 0.29), -0.03, 0.03, 0.012, 1, corner)));
  for (const x of [-1.05, 1.05]) {
    for (const y of [-0.49, 0.49]) brass.push(onFace(turned([[0.022, -0.004], [0.022, 0.008, 0.005], [0, 0.012]], small, 1), x, y));
  }

  for (const { x, y, r, ticks } of GAUGES) {
    const around = r > 0.3 ? wide : mid;
    moon.push(onFace(turned([[r, 0], [r, 0.02], [0, 0.02]], around, 0), x, y));
    brass.push(
      onFace(turned([
        [r + 0.075, -0.004], [r + 0.072, 0.05, 0.02], [r + 0.035, 0.082, 0.02], [r, 0.06, 0.015], [r - 0.004, 0.015],
      ], around, detail ? 2 : 1), x, y),
      onFace(turned([[0.12 * r, 0.016], [0.12 * r, 0.05, 0.01], [0, 0.056]], small, 1), x, y),
    );
    halo.push(onFace(turned([[r, 0.018], [r - 0.002, 0.032], [r - 0.03, 0.032], [r - 0.034, 0.018]], around, 0), x, y));
    for (let i = 0; i < ticks; i += 1) {
      const major = i % 3 === 0;
      const angle = needleAngle(i / (ticks - 1));
      const length = r * (major ? 0.17 : 0.1);
      const reach = r * 0.86 - length / 2;
      const thick = major ? 0.009 : 0.0055;
      const tick = turned([[0, -length / 2], [thick, thick - length / 2], [thick, length / 2 - thick], [0, length / 2]], detail ? 6 : 4, 0);
      ink.push(onConsole(place(tick, { x: x - Math.sin(angle) * reach, y: y + Math.cos(angle) * reach, z: FACE + 0.022, rz: angle })));
    }
    // The working range, from two thirds round to full scale
    const range = sector(r * 0.56, r * 0.63, Math.PI / 2 + needleAngle(1), Math.PI / 2 + needleAngle(0.62));
    tide.push(onConsole(place(extruded(range, 0.016, 0.026, 0.002, 1, detail ? 7 : 3), { x, y, z: FACE })));

    const crown: Corner[] = [];
    const rings = detail ? 4 : 3;
    for (let i = 0; i <= rings; i += 1) {
      const angle = (i / rings) * (Math.PI / 2);
      crown.push([Math.cos(angle) * (r - 0.001), 0.055 + Math.sin(angle) * r * 0.16]);
    }
    domes.push(onFace(turned(crown, around, 0), x, y));
  }
  brass.push(onConsole(place(new RoundedBoxGeometry(0.92, 0.018, 0.03, 1, 0.006), { x: 0.475, y: -0.515, z: FACE + 0.01 })));

  // Hood: a cowl turned about the console's long axis, open towards the visitor
  const cowl = (t: number, inset: number): Vector2 => {
    const along = Math.cos(t);
    const bulge = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(along), 3)), 1 / 2.4);
    return new Vector2(Math.max(0, bulge * HOOD.radius - inset), -along * (HOOD.half - inset));
  };
  const ribs = detail ? 20 : 10;
  const outer = Array.from({ length: ribs + 1 }, (_, i) => cowl((i / ribs) * Math.PI, 0));
  const inner = Array.from({ length: ribs + 1 }, (_, i) => cowl((1 - i / ribs) * Math.PI, 0.016));
  for (const shell of [outer, inner]) {
    // Once the lathe axis lies along x, a lathe angle of -a sits a radians above straight ahead.
    const plate = new LatheGeometry(shell, detail ? 14 : 7, -HOOD.back, HOOD.back - HOOD.lip);
    brass.push(onConsole(place(plate, { y: HOOD.y, z: HOOD.z, rz: -Math.PI / 2 })));
  }
  const lip = outer.map(({ x: radius, y: along }) => new Vector3(
    along, HOOD.y + Math.sin(HOOD.lip) * (radius - 0.008), HOOD.z + Math.cos(HOOD.lip) * (radius - 0.008),
  ));
  brass.push(onConsole(new TubeGeometry(new CatmullRomCurve3(lip), ribs * 2, 0.019, detail ? 7 : 5)));
  brass.push(onConsole(place(turned([
    [0, 0], [0.08, 0], [0.074, 0.026, 0.015], [0.026, 0.046, 0.012], [0.026, 0.075, 0.01], [0.052, 0.115, 0.025], [0.03, 0.155, 0.02], [0, 0.165],
  ], small, detail ? 2 : 1), { y: HOOD.y + HOOD.radius - 0.012, z: HOOD.z })));

  object.add(solid(material.moon, moon), solid(material.ink, ink), solid(material.brass, brass), solid(material.tide, tide));

  const haloLamp = createLamp();
  object.add(solid(haloLamp.material, halo));

  // Needle for a dial of radius 1, pointing up from its pivot
  const outline = new Shape([
    new Vector2(-0.05, -0.24), new Vector2(0.05, -0.24), new Vector2(0.045, 0), new Vector2(0.012, 0.8), new Vector2(-0.012, 0.8), new Vector2(-0.045, 0),
  ]);
  const needles = new InstancedMesh(extruded(outline, 0.03, 0.044, 0.004, 1, 1), material.ink, GAUGES.length);
  const barLamp = createLamp();
  const bars = new InstancedMesh(
    place(new RoundedBoxGeometry(0.1, BAR_HEIGHT, 0.05, detail ? 2 : 1, 0.018), { y: BAR_HEIGHT / 2 }), barLamp.material, BARS.length,
  );
  // Bars and needles move after the first frame, which would leave cached bounding spheres stale.
  for (const moving of [needles, bars]) {
    moving.frustumCulled = false;
    moving.instanceMatrix.setUsage(DynamicDrawUsage);
  }
  desk.add(needles, bars);
  object.add(desk, solid(material.glass, domes));

  const matrix = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  const out = new Vector3(0, 0, 1);
  const update = (time: number, focus: number): void => {
    for (let i = 0; i < GAUGES.length; i += 1) {
      const gauge = GAUGES[i];
      if (!gauge) continue;
      const drive = MathUtils.smootherstep(focus, i * 0.14, 0.72 + i * 0.14);
      const wander = Math.sin(time * 0.43 + i * 2.1) * 0.07 + Math.sin(time * 0.71 + i * 4.3) * 0.035;
      const value = MathUtils.lerp(gauge.idle, gauge.reading, drive) + wander * (1 - 0.8 * drive);
      position.set(gauge.x, gauge.y, FACE);
      rotation.setFromAxisAngle(out, needleAngle(value));
      needles.setMatrixAt(i, matrix.compose(position, rotation, scale.set(gauge.r, gauge.r, 1)));
    }
    needles.instanceMatrix.needsUpdate = true;

    rotation.identity();
    for (let i = 0; i < BARS.length; i += 1) {
      const bar = BARS[i];
      if (!bar) continue;
      const drive = MathUtils.smootherstep(focus, i * 0.08, 0.6 + i * 0.08);
      const height = MathUtils.lerp(bar[0], bar[1], drive) + 0.012 * Math.sin(time * 0.6 + i * 1.1) * (1 - 0.6 * drive);
      position.set(0.1 + i * 0.15, -0.51, FACE + 0.01);
      bars.setMatrixAt(i, matrix.compose(position, rotation, scale.set(1, height / BAR_HEIGHT, 1)));
    }
    bars.instanceMatrix.needsUpdate = true;

    const breath = Math.sin(time * 0.7);
    barLamp.set(0.24 + 0.02 * breath + 0.52 * focus);
    haloLamp.set(0.12 + 0.02 * breath + 0.4 * focus);
  };
  update(0, 0);

  return { object, update };
};

export default mymot;
