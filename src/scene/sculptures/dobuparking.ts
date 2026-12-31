import {
  type BufferGeometry, CapsuleGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry,
  MathUtils, Mesh, QuadraticBezierCurve, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLamp, LAMP_COOL, material, merge, place, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

const DECK = 0.17;
/** Turns the whole scene a little, so the visitor sees the side of the car as well as its face. */
const YAW = -0.3;

const POST = { x: -1.08, z: 0.6, width: 0.46, top: 1.46 } as const;
const PIVOT = { x: POST.x, y: 1.1, z: POST.z + POST.width / 2 + 0.07 } as const;
/** Low enough that the raised arm and its counterweight never cover it. */
const PANEL_Y = 0.63;
const CRADLE_X = 1.02;
const ARM_START = 0.13;
const STRIPES = 8;
const STRIPE = 0.26;
const LIFT = 1.44;

const CAR = { x: 0.2, z: -0.42, roll: 0.5 } as const;
const WHEEL = 0.18;
const AXLES = [-0.44, 0.44] as const;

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

/** A bevelled plate centred on the origin and facing +z. Curves are smoothed, bevels stay crisp facets. */
function plate(shape: Shape, thickness: number, bevel: number, curveSegments: number, bevelSegments: number): BufferGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments, curveSegments,
  });
  geometry.translate(0, 0, bevel - thickness / 2);
  return toCreasedNormals(geometry, 0.24);
}

function roundedRect(width: number, height: number, radius: number): Shape {
  const x = width / 2 - radius;
  const y = height / 2 - radius;
  const quarter = Math.PI / 2;
  return new Shape()
    .absarc(x, -y, radius, -quarter, 0, false)
    .absarc(x, y, radius, 0, quarter, false)
    .absarc(-x, y, radius, quarter, quarter * 2, false)
    .absarc(-x, -y, radius, quarter * 2, quarter * 3, false);
}

/** Narrows a geometry towards the top, keeping its normals exact. */
function taper(geometry: BufferGeometry, base: number, kx: number, kz: number): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const n = new Vector3();
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const height = position.getY(i) - base;
    const sx = 1 - kx * height;
    const sz = 1 - kz * height;
    n.fromBufferAttribute(normal, i);
    n.set(n.x / sx, n.y + (kx * x * n.x) / sx + (kz * z * n.z) / sz, n.z / sz).normalize();
    position.setXYZ(i, x * sx, position.getY(i), z * sz);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

const flat = -Math.PI / 2;

const dobuparking: SculptureFactory = (detail) => {
  const fine = detail === 1;
  const arc = fine ? 9 : 4;
  const steps = fine ? 3 : 1;
  const thin = fine ? 14 : 7;
  const round = fine ? 22 : 10;
  const bevels = fine ? 2 : 1;

  const warm = createLamp();
  const panel = createLamp(LAMP_COOL, 0.3);

  // Pontoon, control post and street lamp.
  const slab = (width: number, depth: number, radius: number, from: number, to: number, bevel: number): BufferGeometry =>
    place(plate(roundedRect(width, depth, radius), to - from, bevel, radius > 0.1 ? arc : 3, bevels), { y: (from + to) / 2, rx: flat });
  const front = POST.z + POST.width / 2;
  const lampHead = new Vector3(-0.42, 2.12, 0.12);
  const neck = new CatmullRomCurve3([
    new Vector3(POST.x, POST.top - 0.05, POST.z - 0.06),
    new Vector3(POST.x, 1.88, POST.z - 0.08),
    new Vector3(-0.96, 2.22, 0.45),
    new Vector3(-0.68, 2.33, 0.26),
    new Vector3(-0.45, 2.27, 0.14),
    lampHead,
  ]);

  const scene = new Group();
  scene.rotation.y = YAW;
  scene.add(
    solid(material.ink, [
      slab(2.86, 2.46, 0.52, -0.43, 0.08, 0.1),
      place(new RoundedBoxGeometry(POST.width, POST.top - DECK + 0.04, POST.width, fine ? 3 : 2, 0.1), {
        x: POST.x, y: (POST.top + DECK) / 2, z: POST.z,
      }),
      place(turned([[0.03, -0.03], [0.145, -0.13, 0.004], [0.17, -0.13, 0.008], [0.165, -0.1, 0.012], [0.03, 0]], round, steps), {
        x: lampHead.x, y: lampHead.y + 0.02, z: lampHead.z,
      }),
    ]),
    solid(material.moon, [
      slab(2.8, 2.4, 0.5, 0.05, 0.15, 0.03),
      slab(0.58, 0.58, 0.14, 0.14, 0.23, 0.025).translate(POST.x, 0, POST.z),
      ...[-0.68, 0.68].map((x) => slab(0.055, 1.5, 0.027, DECK - 0.02, DECK + 0.012, 0.006).translate(CAR.x + x, 0, CAR.z + 0.04)),
    ]),
    solid(material.tide, [slab(2.58, 2.18, 0.4, 0.1, DECK, 0.02)]),
    solid(material.brass, [
      slab(2.92, 2.52, 0.55, 0.035, 0.07, 0.012),
      new TubeGeometry(neck, fine ? 30 : 16, 0.034, fine ? 9 : 6, false),
      place(turned([[0.075, -0.02], [0.075, 0.04, 0.02], [0.034, 0.08, 0.015], [0.034, 0.12]], thin, steps), {
        x: POST.x, y: POST.top - 0.01, z: POST.z - 0.06,
      }),
      place(plate(roundedRect(0.31, 0.25, 0.05), 0.03, 0.01, 4, bevels), { x: POST.x, y: PANEL_Y, z: front + 0.002 }),
      place(turned([[0.115, 0.1], [0.115, 0.13, 0.03], [0.05, 0.15, 0.015], [0, 0.155]], round, steps), {
        x: PIVOT.x, y: PIVOT.y, z: front - 0.01, rx: Math.PI / 2,
      }),
      // Cradle that the tip of the arm rests in.
      place(new CylinderGeometry(0.026, 0.026, PIVOT.y - 0.09 - DECK, thin, 1, true), { x: CRADLE_X, y: (PIVOT.y - 0.09 + DECK) / 2, z: PIVOT.z }),
      place(turned([[0.09, 0], [0.09, 0.03, 0.015], [0.026, 0.08, 0.02], [0.026, 0.1]], thin, steps), { x: CRADLE_X, y: DECK - 0.005, z: PIVOT.z }),
      place(new TorusGeometry(0.07, 0.02, fine ? 8 : 6, fine ? 14 : 8, Math.PI), { x: CRADLE_X, y: PIVOT.y - 0.03, z: PIVOT.z, ry: Math.PI / 2, rz: Math.PI }),
      ...[-1, 1].map((side) => place(new SphereGeometry(0.027, thin, fine ? 8 : 5), { x: CRADLE_X, y: PIVOT.y - 0.03, z: PIVOT.z + side * 0.07 })),
    ]),
    new Mesh(place(new SphereGeometry(0.1, thin, fine ? 10 : 6), { x: lampHead.x, y: lampHead.y - 0.09, z: lampHead.z, sy: 0.75 }), warm.material),
    new Mesh(place(plate(roundedRect(0.245, 0.185, 0.03), 0.03, 0.008, 4, bevels), { x: POST.x, y: PANEL_Y, z: front + 0.012 }), panel.material),
  );

  // Barrier arm. Its group sits on the hub, so lifting it is a rotation about z.
  const slant = 0.075;
  const stripe = (index: number): BufferGeometry => {
    const from = ARM_START + index * STRIPE + 0.003;
    const to = from + STRIPE - 0.006;
    const first = index === 0 ? 0 : slant;
    const last = index === STRIPES - 1 ? 0 : slant;
    const h = 0.075;
    return plate(new Shape([
      new Vector2(from - first / 2, -h), new Vector2(to - last / 2, -h), new Vector2(to + last / 2, h), new Vector2(from + first / 2, h),
    ]), 0.075, 0.014, 1, bevels);
  };
  const stripes = Array.from({ length: STRIPES }, (_, index) => stripe(index));
  const arm = new Group();
  arm.position.set(PIVOT.x, PIVOT.y, PIVOT.z);
  arm.add(
    solid(material.moon, [
      ...stripes.filter((_, index) => index % 2 === 0),
      place(turned([[0, -0.045], [0.16, -0.045, 0.015], [0.16, 0.045, 0.015], [0, 0.045]], round, steps), { rx: Math.PI / 2 }),
      place(new RoundedBoxGeometry(0.24, 0.2, 0.085, 2, 0.035), { x: -0.18 }),
    ]),
    solid(material.coral, stripes.filter((_, index) => index % 2 === 1)),
  );
  scene.add(arm);

  // Car. Built around its own centre with y = 0 on the deck; the nose points at +z.
  const cabinBase = 0.44;
  const cabin = (geometry: BufferGeometry): BufferGeometry => taper(geometry, cabinBase, 0.4, 0.62);
  const windowPane = (width: number, height: number, at: Parameters<typeof place>[1]): BufferGeometry =>
    cabin(place(plate(roundedRect(width, height, 0.065), 0.036, 0.008, fine ? 5 : 2, 1), at));
  const axle = (z: number): readonly BufferGeometry[] => [-1, 1].flatMap((side) => [
    place(new TorusGeometry(WHEEL + 0.035, 0.05, fine ? 8 : 5, fine ? 16 : 9, Math.PI), { x: side * 0.44, y: WHEEL, z, ry: Math.PI / 2 }),
    ...[-1, 1].map((end) => place(new SphereGeometry(0.05, fine ? 8 : 5, fine ? 5 : 3), { x: side * 0.44, y: WHEEL, z: z + end * (WHEEL + 0.035) })),
  ]);
  const tyre = (x: number, z: number): BufferGeometry => place(
    turned([[0.12, -0.07], [WHEEL, -0.07, 0.03], [WHEEL, 0.07, 0.03], [0.12, 0.07]], round, fine ? 2 : 1), { x, y: WHEEL, z, rz: Math.PI / 2 },
  );

  const car = new Group();
  car.position.set(CAR.x, DECK, CAR.z);
  car.add(
    solid(material.moon, [
      taper(place(new RoundedBoxGeometry(0.96, 0.38, 1.42, fine ? 4 : 3, 0.17), { y: 0.31 }), 0.31, 0.12, 0.1),
      cabin(place(new RoundedBoxGeometry(0.86, 0.44, 0.92, fine ? 4 : 2, 0.12), { y: 0.62, z: -0.1 })),
      ...AXLES.flatMap(axle),
      ...[-1, 1].map((side) => place(new SphereGeometry(0.05, fine ? 12 : 7, fine ? 8 : 5), { x: side * 0.455, y: 0.56, z: 0.2, sx: 1.3, sz: 0.7 })),
    ]),
    solid(material.ink, [
      windowPane(0.64, 0.24, { y: 0.63, z: 0.352 }),
      windowPane(0.58, 0.2, { y: 0.64, z: -0.552, ry: Math.PI }),
      ...[-1, 1].flatMap((side) => [
        windowPane(0.31, 0.22, { x: side * 0.422, y: 0.635, z: 0.075, ry: side * Math.PI / 2 }),
        windowPane(0.27, 0.22, { x: side * 0.422, y: 0.635, z: -0.265, ry: side * Math.PI / 2 }),
      ]),
      ...AXLES.flatMap((z) => [tyre(-0.44, z), tyre(0.44, z)]),
      place(plate(roundedRect(0.26, 0.06, 0.03), 0.03, 0.008, 4, 1), { y: 0.33, z: 0.705 }),
    ]),
    solid(material.brass, [
      ...[-1, 1].map((end) => place(new CapsuleGeometry(0.032, 0.62, fine ? 4 : 2, fine ? 9 : 6), { y: 0.2, z: end * 0.72, rz: Math.PI / 2 })),
      ...[-1, 1].map((side) => place(
        turned([[0.1, -0.06], [0.112, 0.03, 0.012], [0.085, 0.034]], round, steps), { x: side * 0.29, y: 0.36, z: 0.69, rx: Math.PI / 2 },
      )),
      ...[-1, 1].map((side) => place(new CapsuleGeometry(0.012, 0.07, 2, 6), { x: side * 0.482, y: 0.42, z: -0.06, rx: Math.PI / 2 })),
    ]),
    solid(warm.material, [-1, 1].map((side) => place(
      new SphereGeometry(0.09, thin, fine ? 8 : 5, 0, Math.PI * 2, 0, Math.PI / 2), { x: side * 0.29, y: 0.36, z: 0.7, rx: Math.PI / 2, sy: 0.45 },
    ))),
  );
  scene.add(car);

  const hubcap = (side: 1 | -1): BufferGeometry[] => [
    place(turned([[0.125, 0.04], [0.125, 0.076, 0.01], [0.1, 0.07], [0.085, 0.055], [0.05, 0.058], [0.035, 0.085, 0.012], [0, 0.088]], round, 1), {
      x: side * 0.44, rz: -side * Math.PI / 2,
    }),
    ...Array.from({ length: 5 }, (_, i) => place(new CylinderGeometry(0.014, 0.014, 0.08, fine ? 6 : 4, 1, true).translate(0, 0.07, 0), {
      x: side * 0.5, rx: (i / 5) * Math.PI * 2,
    })),
  ];
  const wheelPair = merge([...hubcap(1), ...hubcap(-1)]);
  const wheels = AXLES.map((z) => {
    const pair = new Mesh(wheelPair, material.brass);
    pair.position.set(0, WHEEL, z);
    car.add(pair);
    return pair;
  });

  const object = new Group();
  object.add(scene);

  const update = (time: number, focus: number): void => {
    const lift = MathUtils.smootherstep(focus, 0, 0.7);
    // The car waits until the arm has cleared it.
    const go = MathUtils.smootherstep(focus, 0.5, 1);
    arm.rotation.z = lift * LIFT + (1 + Math.sin(time * 0.9)) * 0.004;
    car.position.z = CAR.z + go * CAR.roll;
    const spin = (go * CAR.roll) / WHEEL;
    wheels[0]!.rotation.x = spin;
    wheels[1]!.rotation.x = spin;
    warm.set(0.42 + go * 0.4 + Math.sin(time * 0.8) * 0.04);
    panel.set(0.25 + lift * 0.45);
  };
  update(0, 0);

  return { object, update };
};

export default dobuparking;
