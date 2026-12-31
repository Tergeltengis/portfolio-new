import {
  type BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  LineCurve3,
  Path,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createLamp, LAMP_COOL, material, place, solid } from '../kit.ts';
import type { Detail, SculptureFactory } from '../types.ts';

const TAU = Math.PI * 2;

const SIDES = [-1, 1] as const;

type Point = readonly [x: number, y: number];

const RAFT_RADIUS = 0.96;
const LOGS = 9;
const LOG_RADIUS = RAFT_RADIUS / LOGS;
const LOG_Y = 0.02;
const DECK_Y = LOG_Y + LOG_RADIUS;

const BODY_Y = 0.36;
const BODY_HEIGHT = 1.08;
const BODY_TOP = BODY_Y + BODY_HEIGHT;
const BODY_FOOT = 0.5;
const BODY_SHOULDER = 0.36;
const BODY_DEPTH = 0.3;
/** Front face of the soundboard. */
const FACE_Z = 0.19;

const NECK_TOP = 2.42;
const NECK_FRONT = 0.08;
const BRIDGE_Y = BODY_Y + 0.3;
const NUT_Y = 2.05;
/** The strings spread from the nut to the bridge. */
const STRING_NUT = 0.028;
const STRING_BRIDGE = 0.045;
const STRING_RADIUS = 0.011;
const PEGS = [{ y: 2.16, side: 1 }, { y: 2.29, side: -1 }] as const;

/** Turned brass, as [radius, height] from the bottom up. */
const SPIKE: readonly Point[] = [[0, 0], [0.13, 0], [0.13, 0.025], [0.115, 0.04], [0.06, 0.06], [0.036, 0.1], [0.03, 0.16], [0.03, 0.3], [0, 0.3]];
const PEG: readonly Point[] = [
  [0, -0.1], [0.03, -0.1], [0.026, 0.1], [0.022, 0.14], [0.034, 0.17], [0.026, 0.2], [0.044, 0.38], [0.04, 0.45], [0.024, 0.475], [0, 0.48],
];
const COLLAR: readonly Point[] = [
  [0.07, -0.05], [0.1, -0.05], [0.108, -0.03], [0.1, -0.015], [0.125, -0.005], [0.135, 0.015], [0.125, 0.035], [0.07, 0.04],
];
const TAILPIECE: readonly Point[] = [[-0.05, BODY_Y + 0.02], [0.05, BODY_Y + 0.02], [0.075, BODY_Y + 0.19], [-0.075, BODY_Y + 0.19]];

/** How far the horse looks away from the visitor, so that the front view shows its profile. */
const HEAD_TURN = 0.87;
const HEAD_SCALE = 1.1;

/**
 * One cross-section of a carved form, drawn in its side view: a point on the upper outline, the
 * matching point on the lower outline, half the thickness, and how much thicker the upper side is.
 */
type Rib = readonly [topX: number, topY: number, underX: number, underY: number, half: number, lean: number];

/** Neck and head as one piece: ribs climb the neck, fan around the throat and run out to the lips. */
const HORSE: readonly Rib[] = [
  [-0.1, -0.02, 0.1, -0.02, 0.085, -0.1],
  [-0.15, 0.12, 0.12, 0.09, 0.087, -0.2],
  [-0.185, 0.28, 0.105, 0.2, 0.084, -0.3],
  [-0.17, 0.45, 0.07, 0.31, 0.08, -0.35],
  [-0.09, 0.59, 0.06, 0.385, 0.08, -0.25],
  [0.01, 0.665, 0.075, 0.375, 0.09, -0.05],
  [0.11, 0.675, 0.115, 0.29, 0.102, 0.05],
  [0.205, 0.625, 0.185, 0.235, 0.1, 0.12],
  [0.29, 0.535, 0.265, 0.235, 0.08, 0.05],
  [0.36, 0.445, 0.325, 0.215, 0.066, -0.05],
  [0.43, 0.37, 0.375, 0.17, 0.064, 0],
  [0.495, 0.305, 0.42, 0.13, 0.069, 0.12],
  [0.545, 0.235, 0.46, 0.095, 0.061, 0.08],
  [0.56, 0.175, 0.5, 0.09, 0.044, 0],
  [0.547, 0.135, 0.525, 0.108, 0.018, 0],
];

const spline = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** Reads the ribs as a smooth form. `t` counts ribs, so 2.5 lies halfway between the third and fourth. */
function ribAt(ribs: readonly Rib[], t: number): Rib {
  const last = ribs.length - 1;
  const i = Math.min(last - 1, Math.max(0, Math.floor(t)));
  const pick = (k: number): Rib => ribs[Math.min(last, Math.max(0, k))] as Rib;
  const [a, b, c, d] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
  const mix = (k: 0 | 1 | 2 | 3 | 4 | 5): number => spline(a[k], b[k], c[k], d[k], t - i);
  return [mix(0), mix(1), mix(2), mix(3), mix(4), mix(5)];
}

/** The flat of the cheek: a swelling that fades towards the muzzle and stops short at the jaw. */
function cheek(t: number, angle: number): number {
  const along = (t - 6.5) / (t < 6.5 ? 0.75 : 1.15);
  const around = (Math.abs(angle) / Math.PI - 0.62) / 0.17;
  return 0.024 * Math.exp(-along * along - around * around);
}

/** A point on the skin of a carved form. `angle` runs from 0 on the upper outline to PI on the lower one. */
function onSkin(ribs: readonly Rib[], t: number, angle: number, grow = 0): Vector3 {
  const [tx, ty, ux, uy, half, lean] = ribAt(ribs, t);
  const reach = 0.5 + grow / Math.max(0.001, Math.hypot(tx - ux, ty - uy));
  const along = Math.cos(angle) * reach;
  const swell = ribs === HORSE ? cheek(t, angle > Math.PI ? TAU - angle : angle) : 0;
  const z = Math.sin(angle) * (half * (1 + lean * Math.cos(angle)) + grow + swell);
  return new Vector3((tx + ux) / 2 + (tx - ux) * along, (ty + uy) / 2 + (ty - uy) * along, z);
}

/** Skins a run of ribs and closes both ends. `grow` lifts the skin, which turns a short run into a strap. */
function carve(ribs: readonly Rib[], steps: number, sides: number, grow = 0, from = 0, to = ribs.length - 1): BufferGeometry {
  const points: number[] = [];
  const faces: number[] = [];
  const ring = (t: number): number => {
    const start = points.length / 3;
    for (let j = 0; j < sides; j += 1) points.push(...onSkin(ribs, t, (j / sides) * TAU, grow).toArray());
    return start;
  };
  for (let i = 0; i <= steps; i += 1) ring(from + ((to - from) * i) / steps);
  for (let i = 0; i < steps; i += 1) {
    const a = i * sides;
    const b = a + sides;
    for (let j = 0; j < sides; j += 1) {
      const k = (j + 1) % sides;
      faces.push(a + j, a + k, b + j, a + k, b + k, b + j);
    }
  }
  // The caps get their own vertices, so their edges stay crisp.
  const [first, last] = [ring(from), ring(to)];
  for (let j = 1; j < sides - 1; j += 1) faces.push(first, first + j + 1, first + j, last, last + j, last + j + 1);
  const skin = new BufferGeometry();
  skin.setAttribute('position', new Float32BufferAttribute(points, 3));
  skin.setIndex(faces);
  skin.computeVertexNormals();
  return skin;
}

/** Bakes the turn and the seat of the horse into a part modelled in its side view. */
const seat = (part: BufferGeometry): BufferGeometry =>
  place(part, { y: NECK_TOP + 0.03, ry: -Math.PI / 2 - HEAD_TURN, sx: HEAD_SCALE, sy: HEAD_SCALE, sz: HEAD_SCALE });

/**
 * One carved lock of hair. It leaves its root at `angle`, then bends through `turns`, one per stretch.
 * `side` leans it out of the plane of the crest.
 */
function lock(root: Point, angle: number, turns: readonly number[], length: number, side: number, detail: Detail): BufferGeometry {
  const widths = [0.034, 0.066, 0.06, 0.036, 0.004];
  const stretch = length / (widths.length - 1);
  let [x, y, way] = [0, 0, angle];
  const ribs = widths.map((w, i): Rib => {
    const [across, up] = [Math.sin(way) * w, Math.cos(way) * w];
    const rib: Rib = [x - across, y + up, x + across, y - up, w * 0.6, 0];
    x += Math.cos(way) * stretch;
    y += Math.sin(way) * stretch;
    way += turns[i] ?? 0;
    return rib;
  });
  const hair = place(carve(ribs, detail ? 10 : 5, detail ? 10 : 6), { ry: side * 0.35 });
  return place(hair, { x: root[0], y: root[1], z: side * 0.022 });
}

/** A place on the crest of the neck, from the withers (0) to the poll (1), and the way down the neck from there. */
function crestAt(s: number): { x: number; y: number; down: number } {
  const [x, y] = ribAt(HORSE, 0.75 + s * 4.5);
  const [bx, by] = ribAt(HORSE, 0.35 + s * 4.5);
  return { x, y, down: Math.atan2(by - y, bx - x) };
}

/** The body of the mane, a ridge along the crest. It closes the gaps between the locks. */
function ridge(detail: Detail): BufferGeometry {
  const ribs = Array.from({ length: 8 }, (_, i): Rib => {
    const s = i / 7;
    const { x, y, down } = crestAt(s);
    const out = 0.012 + 0.06 * Math.sin((0.12 + s * 0.8) * Math.PI);
    return [x + Math.sin(down) * out, y - Math.cos(down) * out, x - Math.sin(down) * 0.03, y + Math.cos(down) * 0.03, 0.036, -0.3];
  });
  return carve(ribs, detail ? 18 : 8, detail ? 10 : 6);
}

/** Locks rooted along the crest, plus a forelock between the ears. */
function mane(detail: Detail): BufferGeometry[] {
  const count = 9;
  const crest = Array.from({ length: count }, (_, i) => {
    const s = i / (count - 1);
    const { x, y, down } = crestAt(s);
    const root: Point = [x - Math.sin(down) * 0.03, y + Math.cos(down) * 0.03];
    return lock(root, down - 0.72, [0.35, 0.45, 0, -0.45], 0.32 + 0.05 * Math.sin(s * Math.PI), i % 2 ? 1 : -1, detail);
  });
  return [ridge(detail), ...crest, lock([0.03, 0.65], 0.5, [-0.55, -0.5, -0.25, 0.35], 0.26, 0, detail)];
}

const turned = (corners: readonly Point[], segments: number): BufferGeometry =>
  new LatheGeometry(corners.map(([r, y]) => new Vector2(r, y)), segments);

function ear(side: number, detail: Detail): { shell: BufferGeometry; hollow: BufferGeometry } {
  const pose = (part: BufferGeometry): BufferGeometry => place(part, { x: 0.055, y: 0.64, z: side * 0.052, rx: side * 0.2, rz: -0.12 });
  const leaf = new Path().moveTo(0, -0.02).lineTo(0.03, -0.02).bezierCurveTo(0.055, 0.06, 0.045, 0.13, 0, 0.2);
  const shell = new LatheGeometry(leaf.getPoints(detail ? 9 : 5), detail ? 14 : 8);
  const hollow = new SphereGeometry(0.03, detail ? 12 : 7, detail ? 10 : 6);
  return { shell: pose(place(shell, { sx: 0.62 })), hollow: pose(place(hollow, { x: 0.0165, y: 0.075, sx: 0.5, sy: 2.1 })) };
}

/** A cord laid on the skin of the head through [rib, angle in turns of PI] stops. */
function cord(side: number, stops: readonly Point[], radius: number, detail: Detail): BufferGeometry {
  const path = new CatmullRomCurve3(stops.map(([t, turn]) => {
    const point = onSkin(HORSE, t, turn * Math.PI);
    return point.setZ(point.z * side);
  }));
  return new TubeGeometry(path, stops.length * (detail ? 4 : 2), radius, detail ? 7 : 4);
}

/** Dark inlays that give the head its expression: eyes, nostrils and the line of the mouth. */
function features(detail: Detail): BufferGeometry[] {
  return SIDES.flatMap((side) => {
    const eye = onSkin(HORSE, 7, 0.335 * Math.PI, -0.005);
    const nostril = onSkin(HORSE, 11.45, 0.3 * Math.PI, -0.005);
    return [
      place(new SphereGeometry(0.028, detail ? 14 : 8, detail ? 10 : 6), { x: eye.x, y: eye.y, z: eye.z * side, rz: -0.55, sx: 1.45, sy: 0.85, sz: 0.75 }),
      place(new SphereGeometry(0.018, detail ? 10 : 6, detail ? 8 : 5), { x: nostril.x, y: nostril.y, z: nostril.z * side, rz: 1.1, sx: 1.7, sy: 0.85, sz: 0.6 }),
      cord(side, [[12.8, 0.6], [12.2, 0.61], [11.5, 0.635], [11, 0.665]], 0.006, detail),
    ];
  });
}

/** The brow is a slightly larger bead that covers the top of each eye, so the lid seems to close over it. */
const brows = (detail: Detail): BufferGeometry[] => SIDES.map((side) => {
  const brow = onSkin(HORSE, 7, 0.28 * Math.PI, -0.011);
  return place(new SphereGeometry(1, detail ? 16 : 8, detail ? 10 : 5), { x: brow.x, y: brow.y, z: brow.z * side, rz: -0.62, sx: 0.05, sy: 0.018, sz: 0.021 });
});

/** Halter: a noseband, and a cheek strap that runs up behind the ears. */
const halter = (detail: Detail): BufferGeometry[] => [
  carve(HORSE, 2, detail ? 28 : 14, 0.008, 9.35, 9.65),
  ...SIDES.map((side) => cord(side, [[9.5, 0.55], [8.6, 0.52], [7.6, 0.49], [6.4, 0.42], [5.5, 0.3], [5.1, 0.12]], 0.009, detail)),
];

/** Traces a polygon with every corner rounded. */
function trace<T extends Path>(outline: T, corners: readonly Point[], radius: number): T {
  const points = corners.map(([x, y]) => new Vector2(x, y));
  points.forEach((corner, i) => {
    const before = points[(i + points.length - 1) % points.length] as Vector2;
    const after = points[(i + 1) % points.length] as Vector2;
    const enter = before.clone().sub(corner).setLength(radius).add(corner);
    const leave = after.clone().sub(corner).setLength(radius).add(corner);
    if (i === 0) outline.moveTo(enter.x, enter.y);
    else outline.lineTo(enter.x, enter.y);
    outline.quadraticCurveTo(corner.x, corner.y, leave.x, leave.y);
  });
  outline.closePath();
  return outline;
}

/** Corners of the sound box, `inset` inside the full size. */
const boxCorners = (inset: number): Point[] => [
  [-BODY_FOOT + inset, BODY_Y + inset],
  [BODY_FOOT - inset, BODY_Y + inset],
  [BODY_SHOULDER - inset, BODY_TOP - inset],
  [-BODY_SHOULDER + inset, BODY_TOP - inset],
];

/** A bevelled board with its back at `z`. */
function board(outline: Shape, z: number, depth: number, bevel: number, detail: Detail): BufferGeometry {
  const cut = new ExtrudeGeometry(outline, {
    depth: depth - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel,
    bevelSegments: detail ? 3 : 1, curveSegments: detail ? 6 : 3,
  });
  return place(cut, { z: z + bevel });
}

/** A fine line let into the soundboard, parallel to its edge. */
function inlay(detail: Detail): BufferGeometry {
  const line = trace(new Shape(), boxCorners(0.068), 0.05);
  line.holes.push(trace(new Path(), boxCorners(0.081), 0.043));
  return place(new ExtrudeGeometry(line, { depth: 0.008, bevelEnabled: false, curveSegments: detail ? 6 : 3 }), { z: FACE_Z - 0.004 });
}

/** A band round the sides of the box. Without it the dark lacquer has no edge against dark water. */
const girdle = (detail: Detail): BufferGeometry =>
  place(new ExtrudeGeometry(trace(new Shape(), boxCorners(-0.003), 0.08), { depth: 0.03, bevelEnabled: false, curveSegments: detail ? 6 : 3 }), { z: -0.015 });

/** Two round bars that meet at a point. `side` -1 draws <, 1 draws >. */
function bracket(side: number, radius: number, flat: number, z: number, detail: Detail): BufferGeometry[] {
  const [width, height] = [0.135, 0.165];
  return SIDES.map((up) => place(new CapsuleGeometry(radius, Math.hypot(width, height), detail ? 5 : 2, detail ? 12 : 8), {
    x: side * (0.262 - width / 2), y: BODY_Y + 0.62 + (up * height) / 2, z, rz: side * up * Math.atan2(width, height), sz: flat,
  }));
}

/** Logs lie across the view: end on, their round heads would look like roof tiles and draw the eye off the fiddle. */
function raft(detail: Detail): BufferGeometry[] {
  return Array.from({ length: LOGS }, (_, i) => {
    const z = (i - (LOGS - 1) / 2) * LOG_RADIUS * 2;
    // Sawn by hand: no two logs are quite the same length.
    const half = Math.sqrt(RAFT_RADIUS ** 2 - z * z * 0.9) + Math.sin(i * 2.4) * 0.02;
    const r = LOG_RADIUS - 0.004;
    const profile = new Path().moveTo(0, -half).lineTo(r - 0.03, -half).quadraticCurveTo(r, -half, r, -half + 0.03);
    profile.lineTo(r, half - 0.03).quadraticCurveTo(r, half, r - 0.03, half).lineTo(0, half);
    return place(new LatheGeometry(profile.getPoints(detail ? 3 : 1), detail ? 14 : 10), { y: LOG_Y, z, rz: Math.PI / 2 });
  });
}

/** Rope laid over the logs, dipping into every gap between them. */
function lashing(x: number, detail: Detail): BufferGeometry {
  const steps = LOGS * (detail ? 6 : 4);
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const across = (i / steps) * LOGS;
    const offset = ((across % 1) - 0.5) * 2;
    const dip = i === 0 || i === steps ? 1 : Math.min(0.75, offset * offset);
    return new Vector3(x, LOG_Y + LOG_RADIUS * Math.sqrt(1 - dip) + 0.004, (across - LOGS / 2) * LOG_RADIUS * 2);
  });
  return new TubeGeometry(new CatmullRomCurve3(points), steps, 0.018, detail ? 6 : 4);
}

const box = (w: number, h: number, d: number, radius: number, detail: Detail): BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, detail ? 2 : 1, radius);

const BOW_FOOT = new Vector3(0.7, DECK_Y + 0.002, 0.43);
const BOW_TIP = new Vector3(0.075, 1.98, 0.115);
const BOW_LENGTH = BOW_FOOT.distanceTo(BOW_TIP);
/** Where the hair is clamped. The stick runs on below it as the grip. */
const FROG_Y = 0.24;
/** The stick as [distance from the hair, share of the length]: nearly straight, so it cannot pass for an archer's bow. */
const BOW_STICK: readonly Point[] = [[0.06, 0], [0.066, 0.12], [0.08, 0.4], [0.078, 0.68], [0.058, 0.9], [0.03, 0.985], [-0.008, 1.012]];

/** Bow parts stand on their foot with the hair along y. This leans them from the raft against the neck. */
function lean(part: BufferGeometry): BufferGeometry {
  const way = BOW_TIP.clone().sub(BOW_FOOT).normalize();
  return place(part, { x: BOW_FOOT.x, y: BOW_FOOT.y, z: BOW_FOOT.z, rx: Math.atan2(way.z, way.y), rz: Math.asin(-way.x) });
}

/** Playing length of both strings, from the bridge to the nut. */
function strings(detail: Detail): BufferGeometry[] {
  return SIDES.map((side) => {
    const line = new LineCurve3(
      new Vector3(side * STRING_BRIDGE, BRIDGE_Y, FACE_Z + 0.1),
      new Vector3(side * STRING_NUT, NUT_Y, NECK_FRONT + 0.025),
    );
    return new TubeGeometry(line, detail ? 18 : 12, STRING_RADIUS, detail ? 6 : 5);
  });
}

const hucode: SculptureFactory = (detail) => {
  const object = new Group();
  const round = detail ? 32 : 16;
  const small = detail ? 14 : 8;
  const ears = [ear(-1, detail), ear(1, detail)];
  const neckFoot = BODY_TOP - 0.1;

  const stick = new CatmullRomCurve3(BOW_STICK.map(([x, share]) => new Vector3(x, share * BOW_LENGTH, 0)));

  object.add(
    solid(material.moon, [
      board(trace(new Shape(), boxCorners(0.035), 0.06), FACE_Z - 0.06, 0.06, 0.018, detail),
      board(trace(new Shape(), boxCorners(0.035), 0.06), -FACE_Z, 0.06, 0.018, detail),
      place(box(0.125, NECK_TOP - neckFoot, 0.13, 0.035, detail), { y: (NECK_TOP + neckFoot) / 2, z: NECK_FRONT - 0.065 }),
      seat(carve(HORSE, detail ? 56 : 28, detail ? 28 : 14)),
      ...[...brows(detail), ...ears.map(({ shell }) => shell)].map(seat),
      lean(place(box(0.036, BOW_LENGTH - FROG_Y, 0.016, 0.006, 0), { y: (BOW_LENGTH + FROG_Y) / 2 })),
    ]),
    solid(material.ink, [
      place(new CylinderGeometry(RAFT_RADIUS - 0.14, RAFT_RADIUS - 0.3, 0.42, round), { y: -0.24 }),
      board(trace(new Shape(), boxCorners(0), 0.08), -BODY_DEPTH / 2, BODY_DEPTH, 0.03, detail),
      // Dark beds under the lit brackets, because pale blue on ivory would hardly show.
      ...SIDES.flatMap((side) => bracket(side, 0.05, 0.3, FACE_Z, detail)),
      // Tailpiece, bridge, nut and the slot that swallows the strings.
      board(trace(new Shape(), TAILPIECE, 0.02), FACE_Z - 0.01, 0.05, 0.012, detail),
      place(box(0.24, 0.035, 0.05, 0.012, detail), { y: BRIDGE_Y, z: FACE_Z + 0.02 }),
      place(box(0.15, 0.03, 0.06, 0.012, detail), { y: BRIDGE_Y, z: FACE_Z + 0.065 }),
      place(box(0.14, 0.03, 0.045, 0.012, detail), { y: NUT_Y, z: NECK_FRONT }),
      place(box(0.06, 0.26, 0.02, 0.008, detail), { y: NUT_Y + 0.175, z: NECK_FRONT - 0.005 }),
      ...SIDES.map((side) => new TubeGeometry(new LineCurve3(
        new Vector3(side * STRING_BRIDGE, BODY_Y + 0.17, FACE_Z + 0.04), new Vector3(side * STRING_BRIDGE, BRIDGE_Y, FACE_Z + 0.1),
      ), 1, STRING_RADIUS, 6)),
      ...features(detail).map(seat),
      ...ears.map(({ hollow }) => seat(hollow)),
      ...[-0.45, -0.4, 0.4, 0.45].map((x) => lashing(x, detail)),
    ]),
    solid(material.brass, [
      inlay(detail),
      place(inlay(detail), { ry: Math.PI }),
      girdle(detail),
      place(box(0.19, 0.045, 0.19, 0.015, detail), { y: BODY_TOP + 0.01, z: NECK_FRONT - 0.065 }),
      place(turned(SPIKE, round), { y: DECK_Y - 0.02 }),
      ...PEGS.map(({ y, side }) => place(turned(PEG, small), { x: side * 0.05, y, z: 0.01, rz: (-side * Math.PI) / 2 })),
      place(turned(COLLAR, round), { y: NECK_TOP }),
      ...halter(detail).map(seat),
      lean(new TubeGeometry(stick, detail ? 28 : 14, 0.02, detail ? 8 : 6)),
      lean(place(box(0.11, 0.13, 0.04, 0.014, detail), { x: 0.032, y: FROG_Y })),
      lean(place(new SphereGeometry(0.03, small, detail ? 10 : 6), { x: 0.06 })),
    ]),
    solid(material.tide, raft(detail)),
    solid(material.coral, mane(detail).map(seat)),
  );

  const glow = createLamp(LAMP_COOL, 0.3);
  object.add(solid(glow.material, SIDES.flatMap((side) => bracket(side, 0.026, 0.6, FACE_Z + 0.012, detail))));

  const pair = solid(material.ink, strings(detail));
  const shape = pair.geometry.getAttribute('position') as BufferAttribute;
  shape.setUsage(DynamicDrawUsage);
  const rest = Float32Array.from(shape.array);
  object.add(pair);

  const update = (time: number, focus: number): void => {
    glow.set(0.28 + 0.03 * Math.sin(time * 0.8) + focus * (0.16 + 0.12 * Math.sin(time * 2.1)));

    // Both strings swing as one long wave that is still at the bridge and at the nut.
    // The slow part swells and fades, the way a bow stroke does.
    const swing = 0.001 + focus * (0.005 + 0.003 * Math.sin(time * 1.7));
    const low = Math.sin(time * 58) * swing;
    const high = Math.sin(time * 77 + 1) * swing;
    for (let i = 0; i < shape.count; i += 1) {
      const x = rest[i * 3] as number;
      const along = ((rest[i * 3 + 1] as number) - BRIDGE_Y) / (NUT_Y - BRIDGE_Y);
      shape.setX(i, x + Math.sin(Math.min(1, Math.max(0, along)) * Math.PI) * (x < 0 ? low : high));
    }
    shape.needsUpdate = true;
  };
  update(0, 0);
  return { object, update };
};

export default hucode;
