import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LatheGeometry,
  Object3D,
  Path,
  Shape,
  Sphere,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createLamp, material, place, seeded, solid } from '../kit.ts';
import type { Detail, SculptureFactory } from '../types.ts';

const TAU = Math.PI * 2;

const PLINTH_RADIUS = 1.55;
const TURF_RADIUS = 1.47;
const FLOOR_Y = 0.2;

/** The lattice wall: its radius, and the height where the top laths cross and carry the roof poles. */
const WALL_RADIUS = 1.14;
const EAVE_Y = 1.02;
const POLES = 32;
/** One roof pole stands on every top crossing, so poles and laths share a pitch. */
const PITCH = TAU / POLES;
/** How many pole pitches a lath leans from the floor to its top crossing. */
const LATH_LEAN = 2.5;
const LATH_WIDTH = 0.036;
const LATH_THICKNESS = 0.02;

const CROWN_RADIUS = 0.42;
/** A Mongolian roof is low and its crown shallow. Taller, it would read as a Kazakh yurt. */
const CROWN_Y = 1.56;
const DOME_RISE = 0.14;
/** The rim stands above the poles, so that it still shows over the edge of the roof felt. */
const RIM_TOP = CROWN_Y + 0.085;

const DOOR_WIDTH = 0.42;
const DOOR_TOP = 0.94;
const JAMB = 0.065;
const DOOR_Z = WALL_RADIUS + 0.01;
/** Half the angle the door frame takes out of the lattice. The cut ends of the laths tuck into the jambs. */
const DOOR_ANGLE = 0.232;
/** Swung well past square, so that the leaf shows its face and stays over the plinth. */
const DOOR_SWING = 2.5;

const FELT = 0.035;
/** Radius of the soft roll where the felt turns back on itself. */
const FOLD = 0.038;
const WALL_FELT_RADIUS = WALL_RADIUS + 0.035;
const ROPE = 0.013;
const ROPE_HEIGHTS = [0.4, 0.74] as const;
/** Where the roof ropes are tied down, from the middle of the cover, and how far round they travel to the crown. */
const ROPE_ANGLES = [-0.8, 0, 0.8] as const;
const ROPE_SLANT = 0.52;
/** The felt is drawn further forward on the left, like the cut in a section drawing. */
const WALL_FELT = [1.85, TAU - 0.88] as const;
/**
 * The roof cover stops short of the wall cover, which leaves both folded edges in view.
 * It ends between two poles, so that no pole runs through the fold.
 */
const ROOF_FELT = [10.45 * PITCH, 26.55 * PITCH] as const;

const STOVE = {
  width: 0.38, height: 0.32, depth: 0.5, y: FLOOR_Y + 0.08,
  mouthWidth: 0.27, mouthHeight: 0.22, recess: 0.1,
} as const;
const BED = { x: 0.76, z: -0.06, width: 0.3, length: 0.74 } as const;
const CHEST_Z = -0.86;
const PILLAR_X = 0.38;

const PIPE_Z = -0.2;
const PIPE_RADIUS = 0.05;
const PIPE_TOP = 2.32;

/** Enough puffs that neighbours overlap: the smoke is one lumpy plume, not a string of beads. */
const PUFFS = 8;
const PUFF_RISE = 0.6;

const FLAMES = [
  { x: -0.075, size: 0.75, pace: 7.1, phase: 0.3 },
  { x: 0.005, size: 1, pace: 5.3, phase: 2.1 },
  { x: 0.08, size: 0.68, pace: 8.3, phase: 4.2 },
] as const;

/** A point on a line from the wall to the crown, with the direction that faces away from the frame. */
interface Station { readonly r: number; readonly y: number; readonly outR: number; readonly outY: number }

const around = (angle: number, r: number, y: number): Vector3 => new Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);

/** RoundedBoxGeometry ignores its size when it has no rounding segments, so phones get a plain box. */
function block(w: number, h: number, d: number, detail: Detail, radius = Math.min(w, h, d) * 0.3): BufferGeometry {
  return detail ? new RoundedBoxGeometry(w, h, d, 1, radius) : new BoxGeometry(w, h, d);
}

/** Bends a flat part onto the wall: x runs along the circumference, z points out of it. */
function wrap(geometry: BufferGeometry, radius: number): BufferGeometry {
  const points = geometry.getAttribute('position');
  for (let i = 0; i < points.count; i += 1) {
    const angle = points.getX(i) / radius;
    const r = radius + points.getZ(i);
    points.setXYZ(i, Math.sin(angle) * r, points.getY(i), Math.cos(angle) * r);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Skin over rows of points. Rows run upward and each row is a closed loop, clockwise from above. */
function skin(rows: readonly (readonly Vector3[])[]): BufferGeometry {
  const width = rows[0]?.length ?? 0;
  const index: number[] = [];
  for (let j = 0; j + 1 < rows.length; j += 1) {
    for (let i = 0; i < width; i += 1) {
      const a = j * width + i;
      const b = j * width + ((i + 1) % width);
      index.push(a, a + width, b, b, a + width, b + width);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(rows.flat().flatMap((p) => p.toArray()), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** The crossed laths, two layers deep, each lath cut off where it would run into the door. */
function lattice(detail: Detail): BufferGeometry[] {
  const height = EAVE_Y - FLOOR_Y;
  const lean = (LATH_LEAN * PITCH) / height;
  const first = DOOR_ANGLE;
  const last = TAU - first;
  const parts: BufferGeometry[] = [];
  for (const side of [1, -1]) {
    for (let i = -2; i <= POLES + 2; i += 1) {
      const top = i * PITCH;
      const angleAt = (h: number): number => top - side * lean * (height - h);
      const heightAt = (angle: number): number => height + (side * (angle - top)) / lean;
      const limits = [heightAt(first), heightAt(last)].sort((a, b) => a - b);
      const from = Math.max(0.01, limits[0] ?? 0);
      const to = Math.min(height + 0.055, limits[1] ?? 0);
      if (to - from < 0.08) continue;
      const run = (angleAt(to) - angleAt(from)) * WALL_RADIUS;
      const lath = new BoxGeometry(LATH_WIDTH, Math.hypot(run, to - from), LATH_THICKNESS, 1, detail ? 6 : 3, 1);
      parts.push(wrap(place(lath, {
        x: ((angleAt(from) + angleAt(to)) / 2) * WALL_RADIUS,
        y: FLOOR_Y + (from + to) / 2,
        z: side * LATH_THICKNESS * 0.55,
        rz: -Math.atan2(run, to - from),
      }), WALL_RADIUS));
    }
  }
  return parts;
}

/** Straight poles from the wall to the crown wheel. */
function poles(detail: Detail): BufferGeometry[] {
  const run = WALL_RADIUS - CROWN_RADIUS;
  const rise = CROWN_Y - EAVE_Y;
  const tilt = Math.atan2(run, rise);
  const length = Math.hypot(run, rise) + 0.05;
  return Array.from({ length: POLES }, (_, i) => {
    const pole = new CylinderGeometry(0.015, 0.021, length, detail ? 8 : 5);
    place(pole, { rx: -tilt, y: (EAVE_Y + CROWN_Y) / 2 + 0.01, z: (WALL_RADIUS + CROWN_RADIUS) / 2 + 0.018 });
    return place(pole, { ry: i * PITCH });
  });
}

/** The crown wheel: a stout rim and domed spokes that meet at a hub. */
function toono(detail: Detail): BufferGeometry[] {
  const rim = new Path().moveTo(CROWN_RADIUS - 0.04, CROWN_Y - 0.045).lineTo(CROWN_RADIUS + 0.03, CROWN_Y - 0.045)
    .quadraticCurveTo(CROWN_RADIUS + 0.05, CROWN_Y + 0.02, CROWN_RADIUS + 0.03, RIM_TOP)
    .lineTo(CROWN_RADIUS - 0.04, RIM_TOP).lineTo(CROWN_RADIUS - 0.04, CROWN_Y - 0.045);
  // Half a step round, so that the stovepipe rises between two spokes.
  const spokes = Array.from({ length: 8 }, (_, i) => {
    const angle = ((i + 0.5) / 8) * TAU;
    const arch = new CatmullRomCurve3([[1, 0], [0.82, 0.55], [0.5, 0.87], [0.12, 1]].map(([r = 0, h = 0]) =>
      around(angle, CROWN_RADIUS * r, RIM_TOP - 0.02 + DOME_RISE * h)));
    return new TubeGeometry(arch, detail ? 8 : 4, 0.02, detail ? 7 : 4);
  });
  return [
    new LatheGeometry(rim.getPoints(detail ? 5 : 2), detail ? 48 : 24),
    ...spokes,
    place(new CylinderGeometry(0.075, 0.085, 0.05, detail ? 20 : 10), { y: RIM_TOP - 0.02 + DOME_RISE }),
  ];
}

/** One felt cover between two angles, both side edges folded back over the outside. */
function felt(stations: readonly Station[], [from, to]: readonly [number, number], detail: Detail): BufferGeometry[] {
  const arc = detail ? 6 : 3;
  const steps = detail ? 26 : 14;
  // Distance in from the edge, and height above the inner face.
  const hem = (width: number): [number, number][] => [
    ...Array.from({ length: arc + 1 }, (_, k): [number, number] => {
      const a = (k / arc) * Math.PI;
      return [FOLD * (1 - Math.sin(a)), FOLD * (1 - Math.cos(a))];
    }),
    [width * 0.6, FELT * 2.3],
    [width - 0.015, FELT * 2],
    [width, FELT * 1.6],
    [width, FELT],
  ];
  const loop = (s: Station, flat: boolean): Vector3[] => {
    // Felt never hangs quite straight: the free edge of the fold wanders a little.
    const width = 0.05 + 0.13 * s.r + 0.012 * Math.sin(s.y * 11);
    // The felt is pulled tight at the crown, so the fold thins out there and stays below the rim.
    const pull = Math.min(1, 0.4 + 0.65 * s.r);
    const at = (angle: number, height: number): Vector3 => {
      const h = flat ? 0 : height * pull;
      return around(angle, s.r + s.outR * h, s.y + s.outY * h);
    };
    // A flat loop closes the end of the cover: everything collapses onto the inner face, short of the roll.
    const edge = hem(width).map(([d, h]): [number, number] => [(flat ? Math.max(d, FOLD) : d) / s.r, h]);
    const right = edge.map(([d, h]) => at(from + d, h));
    const left = edge.map(([d, h]) => at(to - d, h));
    const inset = (width + 0.02) / s.r;
    const across = Array.from({ length: steps + 1 }, (_, k) => from + inset + ((to - from - inset * 2) * k) / steps);
    return [
      ...right,
      ...across.map((angle) => at(angle, FELT)),
      ...left.reverse(),
      ...across.reverse().map((angle) => at(angle, 0)),
    ].reverse();
  };
  const lower = stations[0];
  const upper = stations[stations.length - 1];
  if (!lower || !upper) return [];
  return [
    skin(stations.map((s) => loop(s, false))),
    skin([loop(lower, true), loop(lower, false)]),
    skin([loop(upper, false), loop(upper, true)]),
  ];
}

const wallFelt = (detail: Detail): Station[] => {
  const rows = detail ? 6 : 2;
  return Array.from({ length: rows + 1 }, (_, j) => ({
    r: WALL_FELT_RADIUS, y: FLOOR_Y - 0.035 + ((EAVE_Y + 0.025 - FLOOR_Y) * j) / rows, outR: 1, outY: 0,
  }));
};

/** The roof cover hangs a short skirt over the wall, turns at the eave and lies on the poles up to the crown. */
const roofFelt = (detail: Detail): Station[] => {
  const line = new Path().moveTo(WALL_RADIUS + 0.08, EAVE_Y - 0.09).lineTo(WALL_RADIUS + 0.08, EAVE_Y - 0.02);
  line.quadraticCurveTo(WALL_RADIUS + 0.075, EAVE_Y + 0.035, WALL_RADIUS + 0.02, EAVE_Y + 0.07);
  line.quadraticCurveTo(0.8, EAVE_Y + (CROWN_Y - EAVE_Y) * 0.54, CROWN_RADIUS + 0.035, CROWN_Y + 0.015);
  const points = line.getPoints(detail ? 5 : 3);
  return points.map((p, i) => {
    const before = points[Math.max(0, i - 1)] ?? p;
    const after = points[Math.min(points.length - 1, i + 1)] ?? p;
    const length = after.distanceTo(before);
    return { r: p.x, y: p.y, outR: (after.y - before.y) / length, outY: (before.x - after.x) / length };
  });
};

/** Floorboards run toward the visitor and are sawn to the circle of the wall. */
function floor(detail: Detail): BufferGeometry[] {
  const radius = WALL_RADIUS + 0.06;
  const count = 11;
  const width = (radius * 2) / count;
  const steps = detail ? 5 : 2;
  return Array.from({ length: count }, (_, i) => {
    const from = -radius + i * width + 0.01;
    const to = from + width - 0.02;
    const rim = Array.from({ length: steps + 1 }, (_unused, s): [number, number] => {
      const x = from + ((to - from) * s) / steps;
      return [x, Math.sqrt(Math.max(0.01, radius * radius - x * x))];
    });
    const outline = new Shape();
    rim.forEach(([x, z], s) => (s === 0 ? outline.moveTo(x, -z) : outline.lineTo(x, -z)));
    for (const [x, z] of rim.reverse()) outline.lineTo(x, z);
    return place(new ExtrudeGeometry(outline, { depth: 0.05, bevelEnabled: false }), { rx: -Math.PI / 2, y: FLOOR_Y - 0.05 });
  });
}

/** Two ropes run round the wall felt. Pairs of ropes cross over the roof and are tied down to the upper one. */
function ropes(roof: readonly Station[], detail: Detail): BufferGeometry[] {
  const lift = FELT + ROPE * 0.6;
  const sides = detail ? 6 : 4;
  const cord = (points: Vector3[], steps: number): BufferGeometry =>
    new TubeGeometry(new CatmullRomCurve3(points), steps, ROPE, sides);
  const [from, to] = WALL_FELT;
  const wall = ROPE_HEIGHTS.map((y) => cord(Array.from({ length: 13 }, (_, k) =>
    around(from + 0.12 + ((to - from - 0.24) * k) / 12, WALL_FELT_RADIUS + lift, y)), detail ? 36 : 16));

  const middle = (ROOF_FELT[0] + ROOF_FELT[1]) / 2;
  const eave = WALL_RADIUS + 0.02;
  const crown = roof[roof.length - 1]?.r ?? CROWN_RADIUS;
  // Seen from above a taut rope is a straight line, which passes the centre at this distance.
  const chord = Math.hypot(crown * Math.sin(ROPE_SLANT), eave - crown * Math.cos(ROPE_SLANT));
  const miss = (eave * crown * Math.sin(ROPE_SLANT)) / chord;
  const over = ROPE_ANGLES.flatMap((low) => [-1, 1].map((side) => cord(roof.map((s) => {
    // The rope drops straight down the skirt and only slants once it is on the roof.
    const turn = Math.acos(miss / eave) - Math.acos(miss / Math.min(s.r, eave));
    return around(middle + low + side * turn, s.r + s.outR * lift, s.y + s.outY * lift);
  }), detail ? 18 : 8)));
  const ties = ROPE_ANGLES.map((angle) => cord([
    around(middle + angle, WALL_FELT_RADIUS + lift, ROPE_HEIGHTS[1]),
    around(middle + angle, WALL_RADIUS + 0.085 + lift, EAVE_Y - 0.08),
  ], 1));
  return [...wall, ...over, ...ties];
}

/** Turf ring with a few tufts of steppe grass, kept clear of the way in. */
function turf(detail: Detail, round: number): BufferGeometry[] {
  const line = new Path().moveTo(TURF_RADIUS, 0.1).lineTo(TURF_RADIUS, 0.125);
  line.quadraticCurveTo(TURF_RADIUS - 0.03, 0.155, TURF_RADIUS - 0.1, 0.16).lineTo(WALL_RADIUS, 0.175);
  const random = seeded(7);
  const tufts: BufferGeometry[] = [];
  const count = 13;
  for (let i = 0; i < count; i += 1) {
    const angle = 0.62 + ((TAU - 1.5) * (i + random() * 0.7)) / count;
    const r = 1.31 + random() * 0.07;
    for (let blade = 0; blade < 3; blade += 1) {
      const height = 0.09 + random() * 0.06;
      const stem = place(new ConeGeometry(0.02, height, detail ? 5 : 3), { y: height / 2 });
      place(stem, { rz: (1 - blade) * 0.42, rx: (random() - 0.5) * 0.5, x: (blade - 1) * 0.018 });
      tufts.push(place(place(stem, { y: 0.15, z: r }), { ry: angle }));
    }
  }
  return [new LatheGeometry(line.getPoints(detail ? 4 : 2), round), ...tufts];
}

/** Firebox with a deep mouth toward the door. The body stops short, so the fire sits in the recess. */
function stove(detail: Detail): BufferGeometry[] {
  const { width, height, depth, y } = STOVE;
  const mouth = depth / 2 - STOVE.recess / 2;
  const cheek = (width - STOVE.mouthWidth) / 2;
  const bar = (height - STOVE.mouthHeight) / 2;
  const middle = y + height / 2;
  return [
    place(block(width, height, depth - STOVE.recess, detail, 0.02), { y: middle, z: -STOVE.recess / 2 }),
    place(block(width + 0.05, 0.035, depth + 0.05, detail, 0.012), { y: y + height + 0.008 }),
    ...[-1, 1].flatMap((side) => [
      place(block(cheek, height, STOVE.recess, detail, 0.015), { x: (side * (width - cheek)) / 2, y: middle, z: mouth }),
      place(block(width, bar, STOVE.recess, detail, 0.015), { y: middle + (side * (height - bar)) / 2, z: mouth }),
      ...[-1, 1].map((end) => place(new CylinderGeometry(0.018, 0.013, y - FLOOR_Y + 0.02, detail ? 8 : 5), {
        x: side * (width / 2 - 0.04), y: (y + FLOOR_Y) / 2, z: end * (depth / 2 - 0.05),
      })),
    ]),
  ];
}

/** Tea is always on: a small kettle at the front of the stove. */
function kettle(detail: Detail): BufferGeometry[] {
  const body = new Path().moveTo(0, 0).lineTo(0.06, 0).bezierCurveTo(0.095, 0.02, 0.085, 0.075, 0.035, 0.09);
  body.lineTo(0.012, 0.095).lineTo(0.012, 0.115).lineTo(0, 0.118);
  const spout = new CatmullRomCurve3([new Vector3(0.06, 0.03, 0), new Vector3(0.1, 0.05, 0), new Vector3(0.12, 0.095, 0)]);
  return [
    new LatheGeometry(body.getPoints(detail ? 6 : 3), detail ? 18 : 9),
    new TubeGeometry(spout, detail ? 5 : 2, 0.012, detail ? 6 : 4),
    place(new TorusGeometry(0.062, 0.007, detail ? 6 : 3, detail ? 14 : 7, Math.PI), { y: 0.075 }),
  ].map((part) => place(part, { y: STOVE.y + STOVE.height + 0.025, z: 0.09, ry: 0.5 }));
}

/** Beds to the left and right and a chest of honour opposite the door, split by material. */
function furniture(detail: Detail): Record<'ink' | 'brass' | 'moon', BufferGeometry[]> {
  const height = 0.2;
  const y = FLOOR_Y + height / 2;
  const chestY = FLOOR_Y + 0.15;
  return {
    ink: [
      ...[-1, 1].map((side) => place(block(BED.width, height, BED.length, detail, 0.02), { x: side * BED.x, y, z: BED.z })),
      place(block(0.6, 0.3, 0.22, detail, 0.02), { y: chestY, z: CHEST_Z }),
    ],
    brass: [-1, 1].flatMap((side) => [
      ...[-1, 0, 1].map((panel) => place(block(0.012, 0.1, BED.length * 0.24, 0), {
        x: side * (BED.x - BED.width / 2 - 0.002), y, z: BED.z + panel * BED.length * 0.3,
      })),
      place(block(0.22, 0.17, 0.012, 0), { x: side * 0.14, y: chestY, z: CHEST_Z + 0.111 }),
    ]),
    moon: [-1, 1].flatMap((side) => [
      place(block(BED.width - 0.02, 0.05, BED.length - 0.03, detail, 0.018), { x: side * BED.x, y: FLOOR_Y + height + 0.02, z: BED.z }),
      place(new CylinderGeometry(0.045, 0.045, BED.width - 0.06, detail ? 12 : 7), {
        x: side * BED.x, y: FLOOR_Y + height + 0.075, z: BED.z - BED.length / 2 + 0.07, rz: Math.PI / 2,
      }),
    ]),
  };
}

const ger: SculptureFactory = (detail) => {
  const object = new Group();
  const round = detail ? 56 : 36;
  const small = detail ? 14 : 8;
  const roof = roofFelt(detail);
  const inside = furniture(detail);

  const rim = new Path().moveTo(PLINTH_RADIUS, 0.03).lineTo(PLINTH_RADIUS, 0.1);
  rim.quadraticCurveTo(PLINTH_RADIUS, 0.15, PLINTH_RADIUS - 0.05, 0.15);
  rim.lineTo(TURF_RADIUS - 0.01, 0.15).lineTo(TURF_RADIUS - 0.01, 0.1);
  const hull = new Path().moveTo(0, -0.42).lineTo(1.25, -0.42);
  hull.quadraticCurveTo(1.44, -0.4, 1.46, -0.2).lineTo(PLINTH_RADIUS - 0.02, 0.04);

  const frameHeight = DOOR_TOP - FLOOR_Y;
  /** Modelled around the middle of the leaf, then hung on the left jamb and swung open. */
  const leaf = (part: BufferGeometry): BufferGeometry => place(place(part, { x: DOOR_WIDTH / 2 }), {
    x: -DOOR_WIDTH / 2, y: FLOOR_Y + frameHeight / 2 + 0.02, z: DOOR_Z + 0.055, ry: -DOOR_SWING,
  });

  object.add(
    solid(material.moon, [
      ...floor(detail),
      ...felt(wallFelt(detail), WALL_FELT, detail),
      ...felt(roof, ROOF_FELT, detail),
      ...inside.moon,
      new LatheGeometry(rim.getPoints(detail ? 5 : 2), round),
      place(block(0.46, 0.05, 0.17, detail, 0.015), { y: 0.17, z: 1.35 }),
      place(new CylinderGeometry(PIPE_RADIUS, PIPE_RADIUS, PIPE_TOP - 0.55, small), { y: (PIPE_TOP + 0.55) / 2, z: PIPE_Z }),
    ]),
    solid(material.coral, poles(detail)),
    solid(material.brass, [
      ...lattice(detail),
      ...toono(detail),
      ...kettle(detail),
      ...inside.brass,
      place(new TorusGeometry(PLINTH_RADIUS - 0.012, 0.018, detail ? 6 : 4, round), { rx: Math.PI / 2, y: 0.02 }),
      leaf(place(new CylinderGeometry(0.05, 0.05, 0.07, detail ? 18 : 10), { y: 0.13, rx: Math.PI / 2 })),
      // Hinge pins on the left jamb.
      ...[-0.22, 0.24].map((y) => leaf(place(new CylinderGeometry(0.016, 0.016, 0.08, detail ? 10 : 6), { x: -DOOR_WIDTH / 2, y }))),
      ...[-1, 1].map((face) =>
        leaf(place(new TorusGeometry(0.028, 0.008, detail ? 6 : 4, detail ? 14 : 8), { x: 0.175, y: -0.02, z: face * 0.026 }))),
    ]),
    solid(material.tide, [
      ...turf(detail, round),
      ...[-1, 1].map((side) => place(block(JAMB, frameHeight, 0.11, detail, 0.015), {
        x: (side * (DOOR_WIDTH + JAMB)) / 2, y: FLOOR_Y + frameHeight / 2, z: DOOR_Z,
      })),
      place(block(DOOR_WIDTH + JAMB * 2 + 0.08, 0.075, 0.14, detail, 0.02), { y: DOOR_TOP + 0.03, z: DOOR_Z }),
      leaf(block(DOOR_WIDTH, frameHeight - 0.05, 0.036, detail, 0.012)),
      leaf(place(block(DOOR_WIDTH - 0.13, 0.24, 0.06, detail, 0.012), { y: 0.14 })),
      leaf(place(block(DOOR_WIDTH - 0.13, 0.2, 0.06, detail, 0.012), { y: -0.18 })),
      place(new CylinderGeometry(0.5, 0.5, 0.02, detail ? 40 : 20), { y: FLOOR_Y + 0.008 }),
    ]),
    solid(material.ink, [
      ...stove(detail),
      ...inside.ink,
      ...ropes(roof, detail),
      new LatheGeometry(hull.getPoints(detail ? 6 : 3), round),
      // Closes the hull, so that the gaps between the boards show lacquer and not the sea.
      place(new CylinderGeometry(WALL_RADIUS + 0.04, WALL_RADIUS + 0.04, 0.02, round), { y: FLOOR_Y - 0.07 }),
      place(block(DOOR_WIDTH + JAMB * 2 + 0.03, 0.06, 0.16, detail, 0.015), { y: FLOOR_Y + 0.025, z: DOOR_Z }),
      ...[-1, 1].flatMap((side) => [
        place(new CylinderGeometry(0.026, 0.032, CROWN_Y - FLOOR_Y - 0.04, small), { x: side * PILLAR_X, y: (CROWN_Y + FLOOR_Y - 0.04) / 2 }),
        place(block(0.075, 0.06, 0.2, detail, 0.015), { x: side * PILLAR_X, y: CROWN_Y - 0.075 }),
        place(block(0.1, 0.06, 0.1, detail, 0.015), { x: side * PILLAR_X, y: FLOOR_Y + 0.03 }),
      ]),
      ...[PIPE_TOP - 0.01, 0.62].map((y) =>
        place(new CylinderGeometry(PIPE_RADIUS + 0.014, PIPE_RADIUS + 0.014, 0.05, small), { y, z: PIPE_Z })),
    ]),
  );

  const embers = createLamp();
  const fireBack = STOVE.depth / 2 - STOVE.recess;
  const fireBase = STOVE.y + (STOVE.height - STOVE.mouthHeight) / 2;
  const fireMiddle = STOVE.y + STOVE.height / 2;
  object.add(solid(embers.material, [
    place(new BoxGeometry(STOVE.mouthWidth, STOVE.mouthHeight, 0.01), { y: fireMiddle, z: fireBack + 0.002 }),
    // Draught slots, so that the fire also shows from the sides.
    ...[-1, 1].flatMap((side) => [-1, 0, 1].map((slot) => place(new BoxGeometry(0.01, 0.13, 0.03), {
      x: side * (STOVE.width / 2 + 0.001), y: fireMiddle, z: slot * 0.08 - 0.05,
    }))),
  ]));

  const blaze = createLamp(undefined, 0.5);
  const tongue = new Path().moveTo(0, 0).bezierCurveTo(0.6, 0.02, 0.62, 0.4, 0.25, 0.68).quadraticCurveTo(0.08, 0.82, 0, 1);
  const flames = new InstancedMesh(new LatheGeometry(tongue.getPoints(detail ? 7 : 4), detail ? 12 : 7), blaze.material, FLAMES.length);
  const smoke = new InstancedMesh(new SphereGeometry(1, detail ? 14 : 9, detail ? 10 : 6), material.moon, PUFFS);
  flames.instanceMatrix.setUsage(DynamicDrawUsage);
  smoke.instanceMatrix.setUsage(DynamicDrawUsage);
  // Three caches instance bounds on first use; these spheres hold every pose.
  flames.boundingSphere = new Sphere(new Vector3(0, fireMiddle, fireBack), 0.4);
  smoke.boundingSphere = new Sphere(new Vector3(0, PIPE_TOP + PUFF_RISE / 2, PIPE_Z), 0.7);
  object.add(flames, smoke);

  const pose = new Object3D();
  const update = (time: number, focus: number): void => {
    const flicker = Math.sin(time * 6.3) * 0.5 + Math.sin(time * 10.7 + 1.1) * 0.3 + Math.sin(time * 2.3) * 0.2;
    // The embers stay well below the flames, or the flames drown in their own background.
    embers.set(0.12 + 0.08 * focus + (0.02 + 0.03 * focus) * flicker);
    blaze.set(0.42 + 0.2 * focus + (0.03 + 0.07 * focus) * flicker);

    for (let i = 0; i < FLAMES.length; i += 1) {
      const flame = FLAMES[i];
      if (!flame) continue;
      const lick = Math.sin(time * flame.pace + flame.phase);
      const reach = 0.62 + 0.26 * focus + (0.05 + 0.06 * focus) * lick;
      pose.position.set(flame.x, fireBase, fireBack + 0.05);
      pose.rotation.z = 0.1 * focus * lick;
      pose.scale.set(0.085, STOVE.mouthHeight * flame.size * reach, 0.05);
      pose.updateMatrix();
      flames.setMatrixAt(i, pose.matrix);
    }
    flames.instanceMatrix.needsUpdate = true;

    pose.rotation.z = 0;
    for (let i = 0; i < PUFFS; i += 1) {
      const life = (time * 0.09 + i / PUFFS) % 1;
      // Each puff swells as it climbs and thins to nothing before it starts again.
      const size = Math.sqrt(life) * (1 - life ** 3) * (0.1 + 0.02 * focus) * (1 + 0.18 * Math.sin(i * 2.6));
      const sway = (0.03 * Math.sin(time * 0.6 + i * 2.1) + (i % 2 === 0 ? 0.02 : -0.02)) * life;
      pose.position.set(0.24 * life * life + sway, PIPE_TOP - 0.02 + PUFF_RISE * life, PIPE_Z - sway * 0.6);
      pose.scale.setScalar(Math.max(0.0001, size));
      pose.updateMatrix();
      smoke.setMatrixAt(i, pose.matrix);
    }
    smoke.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);
  return { object, update };
};

export default ger;
