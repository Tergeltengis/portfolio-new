import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  LineCurve3,
  MathUtils,
  Shape,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLamp, material, place, solid } from '../kit.ts';
import type { Detail, SculptureFactory } from '../types.ts';

type Point = readonly [x: number, y: number, z: number];
type Tone = 'moon' | 'tide' | 'ink' | 'coral';

interface Crate {
  x: number; y: number; z: number;
  w: number; h: number; d: number;
  yaw: number;
}

const DECK = 0.2;
/** `y` is the underside of each crate; upper ones sit on the tops of those below. */
const STACK: readonly (Crate & { tone: Tone })[] = [
  { tone: 'tide', x: -0.93, y: DECK, z: 0.36, w: 0.86, h: 0.56, d: 0.82, yaw: 0 },
  { tone: 'moon', x: -0.02, y: DECK, z: 0.4, w: 0.84, h: 0.62, d: 0.76, yaw: 0.02 },
  { tone: 'ink', x: 0.75, y: DECK, z: 0.46, w: 0.58, h: 0.48, d: 0.6, yaw: -0.05 },
  { tone: 'moon', x: -0.88, y: DECK, z: -0.45, w: 0.94, h: 0.84, d: 0.66, yaw: -0.02 },
  { tone: 'ink', x: 0.08, y: DECK, z: -0.43, w: 0.82, h: 0.96, d: 0.7, yaw: 0.01 },
  { tone: 'coral', x: 0.03, y: 0.82, z: 0.41, w: 0.6, h: 0.5, d: 0.56, yaw: 0.12 },
  { tone: 'ink', x: -0.84, y: 1.04, z: -0.45, w: 0.72, h: 0.58, d: 0.56, yaw: 0.05 },
  { tone: 'tide', x: 0.08, y: 1.16, z: -0.44, w: 0.62, h: 0.46, d: 0.54, yaw: -0.06 },
  { tone: 'moon', x: 0.77, y: 0.68, z: 0.47, w: 0.4, h: 0.32, d: 0.4, yaw: 0.16 },
  { tone: 'moon', x: -0.38, y: 1.62, z: -0.44, w: 0.52, h: 0.36, d: 0.44, yaw: -0.08 },
];

/** Where the crane sets its crate down: on the tide crate, beside the coral one. */
const SPOT: Crate = { x: -0.93, y: 0.76, z: 0.36, w: 0.64, h: 0.5, d: 0.6, yaw: 0 };
const MAST = { x: 1.1, y: 2.36, z: -0.42 } as const;
const REACH = Math.hypot(SPOT.x - MAST.x, SPOT.z - MAST.z);
/** Turns the arm's local +x towards the empty spot. */
const BEARING = Math.atan2(MAST.z - SPOT.z, SPOT.x - MAST.x);
/** Height of the sheave above the arm's pivot. */
const SHEAVE = 0.4;
const SLING = 0.24;
const CABLE_UP = 0.28;
const CABLE_DOWN = MAST.y + SHEAVE - SPOT.y - SPOT.h - SLING;

/** RoundedBoxGeometry ignores its size when it has no rounding segments, so phones get a plain box for trim. */
function trim(width: number, height: number, depth: number, detail: Detail, soft = 0.35): BufferGeometry {
  const radius = Math.min(width, height, depth) * soft;
  return detail ? new RoundedBoxGeometry(width, height, depth, 1, radius) : new BoxGeometry(width, height, depth);
}

function strut(from: Point, to: Point, radius: number, sides: number): BufferGeometry {
  return new TubeGeometry(new LineCurve3(new Vector3(...from), new Vector3(...to)), 1, radius, sides);
}

/** Lathe work. Profiles run bottom to top so that the outside faces out. */
function turn(profile: readonly (readonly [radius: number, height: number])[], segments: number): BufferGeometry {
  return new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), segments);
}

/** Body and overhanging lid, around the origin of the crate's underside. */
function crateBody({ w, h, d }: Crate, detail: Detail): BufferGeometry[] {
  const lid = h * 0.24;
  return [
    place(new RoundedBoxGeometry(w - 0.03, h - lid + 0.03, d - 0.03, 1, 0.04), { y: (h - lid + 0.03) / 2 }),
    place(new RoundedBoxGeometry(w, lid - 0.012, d, detail + 1, 0.035), { y: h - (lid - 0.012) / 2 }),
  ];
}

/** Corner fittings and the two strapping bands, standing slightly proud of the body. */
function crateBrass({ w, h, d }: Crate, detail: Detail): BufferGeometry[] {
  const size = Math.min(0.12, h * 0.25);
  const inset = size / 2 - 0.012;
  const parts: BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (const y of [inset, h - inset]) {
        parts.push(place(trim(size, size, size, detail, 0.2), { x: sx * (w / 2 - inset), y, z: sz * (d / 2 - inset) }));
      }
    }
    parts.push(place(trim(0.045, h + 0.016, d + 0.022, detail), { x: sx * w * 0.19, y: h / 2 }));
  }
  return parts;
}

function settle(parts: BufferGeometry[], c: Crate): BufferGeometry[] {
  return parts.map((part) => place(part, { x: c.x, y: c.y, z: c.z, ry: c.yaw }));
}

function hull(detail: Detail): BufferGeometry {
  const side = new Shape();
  side.moveTo(-1.12, -0.42);
  side.lineTo(1.12, -0.42);
  side.quadraticCurveTo(1.26, -0.42, 1.34, -0.3);
  side.lineTo(1.53, 0);
  side.quadraticCurveTo(1.56, 0.05, 1.56, 0.1);
  side.lineTo(1.56, 0.165);
  side.lineTo(-1.56, 0.165);
  side.lineTo(-1.56, 0.1);
  side.quadraticCurveTo(-1.56, 0.05, -1.53, 0);
  side.lineTo(-1.34, -0.3);
  side.quadraticCurveTo(-1.26, -0.42, -1.12, -0.42);
  const bevel = 0.05;
  const depth = 1.96 - bevel * 2;
  const solidHull = new ExtrudeGeometry(side, {
    depth, curveSegments: detail ? 6 : 3, bevelEnabled: true,
    bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: detail ? 4 : 2,
  });
  return toCreasedNormals(place(solidHull, { z: -depth / 2 }), detail ? 0.6 : 0.9);
}

/** Triangular lattice arm along local +x, with its king post, back stays and short counter jib. */
function arm(detail: Detail): BufferGeometry[] {
  const sides = detail ? 8 : 5;
  const thin = detail ? 6 : 3;
  const bays = 7;
  const lower = (t: number, side: number): Point => [REACH * t, MathUtils.lerp(0.1, SHEAVE, t), side * MathUtils.lerp(0.1, 0.045, t)];
  const upper = (t: number): Point => [REACH * t, MathUtils.lerp(0.36, SHEAVE + 0.08, t), 0];
  const parts = [strut(upper(0), upper(1), 0.021, sides)];
  for (const side of [-1, 1]) {
    parts.push(strut(lower(0, side), lower(1, side), 0.021, sides));
    parts.push(strut([0, 0.1, side * 0.1], [-0.4, 0.14, side * 0.1], 0.021, sides));
    for (let bay = 0; bay < bays; bay += 1) {
      parts.push(strut(lower(bay / bays, side), upper((bay + 0.5) / bays), 0.011, thin));
      parts.push(strut(upper((bay + 0.5) / bays), lower((bay + 1) / bays, side), 0.011, thin));
    }
  }
  for (let bay = 1; bay <= bays; bay += 1) parts.push(strut(lower(bay / bays, -1), lower(bay / bays, 1), 0.011, thin));
  parts.push(
    strut([0, 0.6, 0], upper(0.62), 0.01, thin),
    strut([0, 0.6, 0], [-0.36, 0.2, 0], 0.01, thin),
    turn([[0, -0.06], [0.1, -0.06], [0.12, -0.04], [0.12, 0.04], [0.1, 0.06], [0.07, 0.08], [0.06, 0.4], [0.04, 0.58], [0.075, 0.6], [0.085, 0.615], [0.075, 0.63], [0, 0.63]], detail ? 20 : 12),
    // Lantern cap, carried on three thin posts around the light.
    turn([[0, 0.745], [0.085, 0.745], [0.09, 0.755], [0.05, 0.79], [0.015, 0.8], [0.012, 0.83], [0, 0.835]], detail ? 20 : 12),
    ...[0, 1, 2].map((i) => {
      const a = (i / 3) * Math.PI * 2;
      return strut([Math.cos(a) * 0.07, 0.62, Math.sin(a) * 0.07], [Math.cos(a) * 0.07, 0.75, Math.sin(a) * 0.07], 0.007, thin);
    }),
    place(turn([[0, -0.034], [0.09, -0.034], [0.095, -0.024], [0.07, -0.008], [0.07, 0.008], [0.095, 0.024], [0.09, 0.034], [0, 0.034]], detail ? 24 : 12), { x: REACH, y: SHEAVE, rx: Math.PI / 2 }),
  );
  return parts;
}

const npm: SculptureFactory = (detail) => {
  const object = new Group();
  const round = detail ? 20 : 10;
  const stacked = (tone: Tone): BufferGeometry[] =>
    STACK.filter((c) => c.tone === tone).flatMap((c) => settle(crateBody(c, detail), c));

  const planks = Array.from({ length: 6 }, (_, i) =>
    place(trim(2.96, 0.05, 0.285, detail), { y: DECK - 0.025, z: (i - 2.5) * 0.3 }));
  const berths = [-1, 1].flatMap((side) => [-0.98, 0, 0.98].map((x) => ({ x, side })));
  const fenders = berths.map(({ x, side }) => place(turn([
    [0, -0.3], [0.045, -0.285], [0.075, -0.24], [0.08, -0.18], [0.08, -0.03], [0.075, 0.03], [0.045, 0.075], [0, 0.09],
  ], detail ? 14 : 8), { x, z: side * 1.055 }));

  object.add(solid(material.ink, [
    hull(detail),
    ...stacked('ink'),
    place(turn([[0, 0], [0.27, 0], [0.29, 0.02], [0.29, 0.1], [0.26, 0.14], [0.17, 0.2], [0.15, 0.24], [0.15, 0.3], [0.13, 0.32], [0, 0.32]], round + 8), { x: MAST.x, y: DECK, z: MAST.z }),
  ]));
  object.add(solid(material.moon, [...planks, ...stacked('moon'), ...fenders]));
  object.add(solid(material.tide, stacked('tide')));
  object.add(solid(material.coral, stacked('coral')));
  object.add(solid(material.brass, [
    ...STACK.flatMap((c) => settle(crateBrass(c, detail), c)),
    ...[-1, 1].map((side) => place(trim(3.0, 0.05, 0.05, detail), { y: 0.1, z: side * 0.98 })),
    ...berths.map(({ x, side }) => strut([x, DECK - 0.03, side * 0.93], [x, 0.07, side * 1.055], 0.013, detail ? 6 : 4)),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => place(turn([
      [0.055, 0], [0.04, 0.03], [0.035, 0.09], [0.055, 0.11], [0.06, 0.125], [0.05, 0.145], [0, 0.15],
    ], round - 2), { x: sx * 1.43, y: DECK - 0.03, z: sz * 0.85 }))),
    // Mast, slewing ring and the winch drum that the cable would run back to.
    place(turn([
      [0.18, 0.18], [0.2, 0.19], [0.2, 0.23], [0.18, 0.25], [0.12, 0.31], [0.085, 0.36], [0.085, 1.0], [0.105, 1.02], [0.105, 1.08],
      [0.08, 1.1], [0.07, 2.08], [0.1, 2.12], [0.115, 2.15], [0.115, MAST.y - DECK - 0.05], [0, MAST.y - DECK - 0.05],
    ], round), { x: MAST.x, y: DECK, z: MAST.z }),
    place(turn([[0, -0.13], [0.12, -0.13], [0.125, -0.12], [0.12, -0.1], [0.075, -0.09], [0.075, 0.09], [0.12, 0.1], [0.125, 0.12], [0.12, 0.13], [0, 0.13]], round), { x: MAST.x, y: 0.82, z: MAST.z + 0.14, rz: Math.PI / 2 }),
  ]));

  const crane = new Group();
  const lamp = createLamp(undefined, 0.2);
  crane.position.set(MAST.x, MAST.y, MAST.z);
  crane.add(solid(material.brass, arm(detail)));
  crane.add(solid(material.ink, [place(new RoundedBoxGeometry(0.2, 0.28, 0.32, detail + 1, 0.04), { x: -0.36, y: 0.1 })]));
  crane.add(solid(lamp.material, [place(turn([[0, 0], [0.03, 0], [0.05, 0.03], [0.055, 0.06], [0.045, 0.095], [0.02, 0.115], [0, 0.118]], round), { y: 0.625 })]));

  // The load hangs from the sheave: `cable` is one unit long and is scaled to length.
  const load = new Group();
  load.position.set(REACH, SHEAVE, 0);
  const cable = solid(material.brass, [place(new CylinderGeometry(0.011, 0.011, 1, detail ? 8 : 5, 1, true), { y: -0.5 })]);
  const held = new Group();
  held.rotation.y = -BEARING;
  const under = -SLING - SPOT.h;
  const lift = (part: BufferGeometry): BufferGeometry => place(part, { y: under });
  held.add(solid(material.moon, crateBody(SPOT, detail).map(lift)));
  held.add(solid(material.brass, [
    ...crateBrass(SPOT, detail).map(lift),
    turn([[0, -0.03], [0.03, -0.025], [0.035, 0.0], [0.035, 0.05], [0.02, 0.075], [0, 0.08]], detail ? 12 : 8),
    place(new TorusGeometry(0.035, 0.01, detail ? 6 : 4, detail ? 16 : 10), { y: -0.055 }),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) =>
      strut([0, -0.07, 0], [sx * (SPOT.w / 2 - 0.06), -SLING + 0.005, sz * (SPOT.d / 2 - 0.06)], 0.008, detail ? 6 : 3))),
  ]));
  load.add(cable, held);
  crane.add(load);
  object.add(crane);

  const update = (time: number, focus: number): void => {
    const lowered = MathUtils.smootherstep(focus, 0, 1);
    const free = 1 - lowered;
    const length = MathUtils.lerp(CABLE_UP, CABLE_DOWN, lowered);
    crane.rotation.y = BEARING + Math.sin(time * 0.31) * 0.07 * free;
    load.rotation.x = Math.sin(time * 0.83) * 0.035 * free;
    load.rotation.z = Math.sin(time * 0.67 + 1.1) * 0.03 * free;
    cable.scale.y = length;
    held.position.y = -length;
    lamp.set(0.2 + Math.sin(time * 0.6) * 0.02 + lowered * 0.45);
  };
  update(0, 0);
  return { object, update };
};

export default npm;
