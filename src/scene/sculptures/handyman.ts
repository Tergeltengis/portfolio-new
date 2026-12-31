import {
  type BufferGeometry, CylinderGeometry, DynamicDrawUsage, Euler, ExtrudeGeometry, Group, InstancedMesh,
  LatheGeometry, MathUtils, Matrix4, Path, Quaternion, QuadraticBezierCurve, Shape, Sphere, Vector2, Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { material, merge, place, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

/**
 * The head has its own axes: u runs along the shoulder that the jaw slides on, v points out of the mouth.
 * Its origin is the floor of the mouth, and it leans away from the handle like a real wrench.
 */
const HEAD = new Vector2(0, 2.2);
const HEAD_LEAN = 0.35;
const THICK = 0.4;
const FIXED_JAW = -0.37;
const NUT = 0.37;
/** Distance between two opposite flats of the nut, so also the mouth when it grips. */
const NUT_FLATS = NUT * Math.sqrt(3);
const MOUTH_OPEN = NUT * 2 + 0.08;
const WORM = { u: 0.42, v: -0.31, width: 0.46, height: 0.4 } as const;

/** `yaw` is where the head points: 0 is away from the plinth, a quarter turn is along its edge. */
const FLOATERS = [
  { screw: false, angle: 0.62, radius: 1.28, lean: 0.55, yaw: 1.5, size: 1.05, rise: 0.02 },
  { screw: false, angle: 2.5, radius: 1.26, lean: 1.2, yaw: -1.6, size: 0.95, rise: 0.02 },
  { screw: false, angle: 4.55, radius: 1.32, lean: 0.8, yaw: 1.8, size: 0.9, rise: 0.04 },
  { screw: true, angle: 5.6, radius: 1.26, lean: 0.5, yaw: -1.7, size: 1.1, rise: 0.04 },
  { screw: true, angle: 1.5, radius: 1.3, lean: 1.15, yaw: 1.7, size: 0.95, rise: 0.03 },
  { screw: true, angle: 3.5, radius: 1.28, lean: 0.4, yaw: -1.4, size: 0.95, rise: 0.05 },
] as const;

const headToWorld = (u: number, v: number): Vector2 => new Vector2(
  HEAD.x + u * Math.cos(HEAD_LEAN) + v * Math.sin(HEAD_LEAN),
  HEAD.y - u * Math.sin(HEAD_LEAN) + v * Math.cos(HEAD_LEAN),
);

type Corner = readonly [radius: number, y: number, bevel?: number];

/** Lathe whose corners are rounded. Extra points beside each bevel keep the flats evenly lit. */
function turned(corners: readonly Corner[], around: number, steps: number): LatheGeometry {
  const points: Vector2[] = [];
  corners.forEach(([radius, y, bevel = 0], i) => {
    const corner = new Vector2(radius, y);
    const before = corners[i - 1];
    const after = corners[i + 1];
    if (!before || !after || bevel === 0) {
      points.push(corner);
      return;
    }
    const back = new Vector2(before[0], before[1]).sub(corner).normalize();
    const ahead = new Vector2(after[0], after[1]).sub(corner).normalize();
    const along = (way: Vector2, distance: number): Vector2 => corner.clone().addScaledVector(way, distance);
    points.push(
      along(back, bevel * 1.1),
      ...new QuadraticBezierCurve(along(back, bevel), corner, along(ahead, bevel)).getPoints(steps),
      along(ahead, bevel * 1.1),
    );
  });
  return new LatheGeometry(points, around);
}

/** A bevelled plate centred on z = 0. Curves are smoothed, but the bevels stay crisp facets. */
function plate(shape: Shape, thickness: number, bevel: number, curveSegments: number, bevelSegments: number): BufferGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments, curveSegments,
  });
  geometry.translate(0, 0, bevel - thickness / 2);
  return toCreasedNormals(geometry, 0.24);
}

function polygon(sides: number, radius: number, startAngle: number): Shape {
  const points: Vector2[] = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = startAngle + (i / sides) * Math.PI * 2;
    points.push(new Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
  }
  return new Shape(points);
}

/** Traces a rounded slot, given its centre, size and the function that places it. */
function slot(cx: number, cy: number, width: number, height: number, r: number, map: (x: number, y: number) => Vector2): Path {
  const path = new Path();
  const left = cx - width / 2;
  const right = cx + width / 2;
  const low = cy - height / 2;
  const high = cy + height / 2;
  const line = (x: number, y: number): void => { const p = map(x, y); path.lineTo(p.x, p.y); };
  const bend = (x: number, y: number, ex: number, ey: number): void => {
    const c = map(x, y);
    const e = map(ex, ey);
    path.quadraticCurveTo(c.x, c.y, e.x, e.y);
  };
  const first = map(left + r, low);
  path.moveTo(first.x, first.y);
  line(right - r, low); bend(right, low, right, low + r);
  line(right, high - r); bend(right, high, right - r, high);
  line(left + r, high); bend(left, high, left, high - r);
  line(left, low + r); bend(left, low, left + r, low);
  return path;
}

const upright = (x: number, y: number): Vector2 => new Vector2(x, y);

/** Handle, head and fixed jaw in one outline. */
function wrenchShape(): Shape {
  const shape = new Shape();
  const line = (p: Vector2): void => { shape.lineTo(p.x, p.y); };
  const curve = (a: Vector2, b: Vector2, end: Vector2): void => { shape.bezierCurveTo(a.x, a.y, b.x, b.y, end.x, end.y); };
  shape.moveTo(0.25, -0.5);
  line(upright(0.195, 1.0));
  curve(upright(0.19, 1.34), headToWorld(0.86, -0.72), headToWorld(0.92, -0.3));
  line(headToWorld(0.92, -0.05));
  curve(headToWorld(0.92, -0.015), headToWorld(0.905, 0), headToWorld(0.87, 0));
  line(headToWorld(FIXED_JAW + 0.07, 0));
  curve(headToWorld(FIXED_JAW + 0.02, 0), headToWorld(FIXED_JAW, 0.02), headToWorld(FIXED_JAW, 0.07));
  line(headToWorld(FIXED_JAW, 0.68));
  line(headToWorld(FIXED_JAW - 0.13, 0.8));
  curve(headToWorld(FIXED_JAW - 0.34, 0.78), headToWorld(FIXED_JAW - 0.46, 0.42), headToWorld(FIXED_JAW - 0.46, 0.08));
  curve(headToWorld(FIXED_JAW - 0.46, -0.52), upright(-0.2, 1.62), upright(-0.195, 1.0));
  line(upright(-0.25, -0.5));
  shape.closePath();
  shape.holes.push(
    slot(WORM.u, WORM.v, WORM.width, WORM.height, 0.05, headToWorld),
    slot(0, 0.8, 0.19, 0.86, 0.09, upright),
  );
  return shape;
}

/** The sliding jaw. Its gripping face is the line u = 0. */
function jawShape(): Shape {
  const shape = new Shape();
  shape.moveTo(0, 0.01);
  shape.lineTo(0.46, 0.01);
  shape.lineTo(0.46, 0.12);
  shape.bezierCurveTo(0.46, 0.4, 0.34, 0.66, 0.13, 0.72);
  shape.lineTo(0, 0.62);
  shape.closePath();
  return shape;
}

const thread = (from: number, to: number, ridges: number, radius: (share: number) => number): Corner[] => {
  const points: Corner[] = [];
  for (let i = 0; i < ridges * 2; i += 1) {
    const share = i / (ridges * 2 - 1);
    points.push([radius(share) * (i % 2 === 0 ? 1 : 0.76), MathUtils.lerp(from, to, share)]);
  }
  return points;
};

/** Hexagonal bolt along y, head up, centred near its balance point. */
function bolt(fine: boolean): BufferGeometry {
  const around = fine ? 14 : 8;
  return merge([
    place(plate(polygon(6, 0.215, 0), 0.15, 0.022, 1, fine ? 2 : 1), { y: 0.3, rx: -Math.PI / 2 }),
    turned([[0.16, 0.36], [0.16, 0.392, 0.012], [0, 0.392]], around, 1),
    turned([[0, -0.44], [0.075, -0.44], ...thread(-0.41, 0.08, fine ? 7 : 5, () => 0.112), [0.1, 0.11], [0.1, 0.24]], around, 1),
  ]);
}

/** Slotted wood screw along y, head up. The slot is the gap between two half-round lands. */
function screw(fine: boolean): BufferGeometry {
  const around = fine ? 14 : 8;
  const land = (): BufferGeometry => {
    const gap = Math.asin(0.03 / 0.2);
    const shape = new Shape();
    shape.absarc(0, 0, 0.2, gap, Math.PI - gap, false);
    shape.closePath();
    return plate(shape, 0.08, 0.02, fine ? 10 : 6, fine ? 2 : 1);
  };
  return merge([
    place(land(), { y: 0.35, rx: -Math.PI / 2 }),
    place(land(), { y: 0.35, rx: -Math.PI / 2, rz: Math.PI }),
    turned([
      [0, -0.5], ...thread(-0.46, 0.1, fine ? 7 : 5, (share) => 0.03 + 0.08 * Math.min(1, share * 1.6)),
      [0.085, 0.13], [0.085, 0.17], [0.2, 0.3, 0.01], [0.2, 0.33, 0.01], [0, 0.33],
    ], around, 1),
  ]);
}

/** Half the width of the nut across the mouth when it is turned by `angle` from sitting flat. */
function nutReach(angle: number): number {
  const sixth = Math.PI / 3;
  const folded = Math.abs(MathUtils.euclideanModulo(angle + sixth / 2, sixth) - sixth / 2);
  return NUT * Math.cos(sixth / 2 - folded);
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const euler = new Euler();
const scale = new Vector3();

const handyman: SculptureFactory = (detail) => {
  const fine = detail === 1;
  const around = fine ? 56 : 32;
  const steps = fine ? 3 : 1;
  const bevels = fine ? 3 : 2;

  const ticks: BufferGeometry[] = [];
  for (let i = 0; i < 6; i += 1) {
    const height = i % 2 === 0 ? 0.075 : 0.045;
    const at = headToWorld(-0.24 + i * 0.075, -0.05 - height / 2);
    ticks.push(place(new RoundedBoxGeometry(0.018, height, 0.012, 1, 0.005), { x: at.x, y: at.y, z: THICK / 2, rz: -HEAD_LEAN }));
  }

  const object = new Group();
  object.add(
    solid(material.moon, [plate(wrenchShape(), THICK, 0.045, fine ? 18 : 9, bevels)]),
    solid(material.ink, [
      turned([
        [0, -0.5], [0.8, -0.5, 0.08], [0.8, 0.02, 0.05], [0.62, 0.05, 0.03], [0.6, 0.17, 0.05], [0, 0.17],
      ], around, steps),
      place(new RoundedBoxGeometry(0.26, 0.94, 0.14, 1, 0.02), { y: 0.8 }),
      ...ticks,
    ]),
    solid(material.brass, [
      turned([[0.74, 0.0], [0.825, 0.0, 0.012], [0.825, 0.045, 0.012], [0.74, 0.045]], around, steps),
      turned([[0.4, 0.15], [0.4, 0.21, 0.025], [0.2, 0.21]], around, steps),
    ]),
  );

  const head = new Group();
  head.position.set(HEAD.x, HEAD.y, 0);
  head.rotation.z = -HEAD_LEAN;
  object.add(head);

  const jaw = solid(material.moon, [plate(jawShape(), THICK * 0.9, 0.04, fine ? 14 : 7, bevels)]);

  const teeth = fine ? 20 : 12;
  const knurl: Vector2[] = [];
  for (let i = 0; i < teeth; i += 1) {
    [0.185, 0.185, 0.155, 0.155].forEach((radius, corner) => {
      const angle = ((i + corner * 0.25) / teeth) * Math.PI * 2;
      knurl.push(new Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
    });
  }
  const worm = solid(material.brass, [
    ...[-1, 0, 1].map((k) => place(plate(new Shape(knurl), 0.115, 0.014, 1, 1), { x: k * 0.13, rx: k * 0.1, ry: Math.PI / 2 })),
    place(new CylinderGeometry(0.12, 0.12, 0.44, fine ? 16 : 10, 1, true), { rz: Math.PI / 2 }),
  ]);
  worm.position.set(WORM.u, WORM.v, 0);

  const hexagon = polygon(6, NUT, Math.PI / 2);
  hexagon.holes.push(new Path().absarc(0, 0, 0.19, 0, Math.PI * 2, true));
  const washer = (side: 1 | -1): BufferGeometry => place(
    turned([[0.2, 0], [0.29, 0], [0.29, 0.03, 0.014], [0.2, 0.03, 0.014], [0.2, 0]], fine ? 32 : 18, steps),
    { z: side * 0.235, rx: side * Math.PI / 2 },
  );
  const nut = solid(material.coral, [plate(hexagon, 0.48, 0.035, fine ? 16 : 9, bevels), washer(1), washer(-1)]);
  head.add(jaw, worm, nut);

  const reach = new Sphere(new Vector3(), 2);
  const floating = [false, true].map((isScrew) => {
    const items = FLOATERS.filter((item) => item.screw === isScrew);
    const mesh = new InstancedMesh(isScrew ? screw(fine) : bolt(fine), isScrew ? material.tide : material.brass, items.length);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // The pieces move, so culling must use everywhere they can be, not where they start.
    mesh.boundingSphere = reach;
    return { mesh, items };
  });
  object.add(...floating.map(({ mesh }) => mesh));

  const update = (time: number, focus: number): void => {
    const turn = MathUtils.smootherstep(focus, 0, 0.7) * Math.PI * (2 / 3);
    const mouth = MathUtils.lerp(MOUTH_OPEN, NUT_FLATS, MathUtils.smootherstep(focus, 0.3, 1));
    jaw.position.x = FIXED_JAW + mouth;
    worm.rotation.x = (MOUTH_OPEN - mouth) * 30;
    // The mouth leans towards the sliding jaw, so the nut rests against that jaw and on the floor.
    nut.rotation.z = turn;
    nut.position.set(jaw.position.x - nutReach(turn), nutReach(turn + Math.PI / 6) + 0.005, 0);

    for (let k = 0; k < floating.length; k += 1) {
      const { mesh, items } = floating[k]!;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]!;
        const phase = item.angle * 2.3;
        position.set(
          Math.sin(item.angle) * item.radius,
          item.rise + Math.sin(time * 0.8 + phase) * 0.045,
          Math.cos(item.angle) * item.radius,
        );
        euler.set(0, item.angle + Math.PI / 2 + item.yaw + Math.sin(time * 0.17 + phase) * 0.2, item.lean + Math.sin(time * 0.6 + phase) * 0.07, 'YXZ');
        mesh.setMatrixAt(i, matrix.compose(position, rotation.setFromEuler(euler), scale.setScalar(item.size)));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  update(0, 0);

  return { object, update };
};

export default handyman;
