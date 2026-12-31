import {
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Path,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createLamp, material, place, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

const TAU = Math.PI * 2;

const HALF_BEAM = 0.86;
const HALF_LENGTH = 1.55;
const KEEL_Y = -0.42;
/** Above the waves, so the sea never shows inside the boat. */
const FLOOR_Y = 0.14;
const SEAT_Y = 0.37;
const FIGURE_Z = -0.28;

const LOCK = { x: 0.87, y: 0.53, z: 0.22 } as const;
/** Oar angles in radians: swept aft from square, and tipped down to the water. */
const OAR = { sweep: 0.82, stroke: 0.22, dip: 0.55, lift: 0.12 } as const;
/** Off to one side, so the post never hides the lantern from the front. */
const HOOK = new Vector3(-0.46, 2.18, 1.14);

/** Height of the gunwale: level amidships, rising to the bow and a little to the stern. */
function sheer(angle: number): number {
  const along = Math.cos(angle);
  return 0.43 + (along > 0 ? 0.32 : 0.18) * Math.abs(along) ** 3;
}

/** Hull surface at a plan angle (0 = bow) and a height, pushed outward by `offset`. */
function hull(angle: number, y: number, offset: number): Vector3 {
  const h = (y - KEEL_Y) / (sheer(angle) - KEEL_Y);
  const girth = (1 - (1 - Math.min(1, h)) ** 2.2) ** 0.59 * (0.86 + 0.14 * h);
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const x = Math.sign(s) * Math.abs(s) ** 0.84;
  const z = Math.sign(c) * Math.abs(c) ** 0.84;
  return new Vector3(x * (HALF_BEAM * girth + offset), y, z * (HALF_LENGTH * girth + offset));
}

/** Skins rings of points into a smooth surface. Rings that climb face outward, rings that descend face inward. */
function skin(rings: number, columns: number, at: (ring: number, angle: number) => Vector3): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  for (let ring = 0; ring < rings; ring += 1) {
    for (let column = 0; column < columns; column += 1) positions.push(...at(ring, (column / columns) * TAU).toArray());
  }
  for (let ring = 0; ring < rings - 1; ring += 1) {
    for (let column = 0; column < columns; column += 1) {
      const a = ring * columns + column;
      const b = ring * columns + ((column + 1) % columns);
      index.push(a, b, a + columns, b + columns, a + columns, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Overlapping planks: each one stands proud of the plank below it. */
function strakes(columns: number): BufferGeometry[] {
  const edges = [0.02, 0.2, 0.36, 0.52, 0.68, 0.84, 1];
  return edges.slice(1).map((top, i) => {
    const low = edges[i] ?? 0;
    const rows: [height: number, offset: number][] = [
      [low, 0], [low, 0.02], [low + 0.015, 0.027], [(low + top) / 2, 0.014], [top, 0],
    ];
    return skin(rows.length, columns, (ring, angle) => {
      const [height, offset] = rows[ring] ?? [0, 0];
      return hull(angle, KEEL_Y + (sheer(angle) - KEEL_Y) * height, offset);
    });
  });
}

function interior(columns: number): BufferGeometry[] {
  const wall = skin(5, columns, (ring, angle) => {
    const top = sheer(angle);
    return hull(angle, top + (FLOOR_Y - top) * (ring / 4), -0.05);
  });
  const floor = skin(2, columns, (ring, angle) => (ring === 0 ? hull(angle, FLOOR_Y, -0.04) : new Vector3(0, FLOOR_Y, 0)));
  return [wall, floor];
}

/** Curved timber that closes the planking at the bow or the stern. */
function stem(end: 1 | -1, rise: number, detail: number): BufferGeometry {
  const angle = end === 1 ? 0 : Math.PI;
  const steps = detail ? 10 : 5;
  const top = sheer(angle);
  const front: [number, number][] = [];
  const back: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const y = -0.3 + ((top + 0.3) * i) / steps;
    const z = Math.abs(hull(angle, y, 0).z);
    front.push([z + 0.05, y]);
    back.unshift([z - 0.03, y]);
  }
  const outline = new Shape().moveTo(...(front[0] ?? [0, 0]));
  for (const point of front.slice(1)) outline.lineTo(...point);
  const tip = HALF_LENGTH + 0.05;
  outline.lineTo(tip + 0.005, top + rise - 0.03).quadraticCurveTo(tip, top + rise, tip - 0.035, top + rise);
  outline.quadraticCurveTo(tip - 0.085, top + rise, tip - 0.09, top + rise - 0.05);
  for (const point of back) outline.lineTo(...point);
  const timber = new ExtrudeGeometry(outline, {
    depth: 0.05, bevelSize: 0.014, bevelThickness: 0.014, bevelSegments: detail ? 2 : 1, curveSegments: detail ? 5 : 2,
  });
  return place(place(timber, { z: -0.025 }), { ry: (-end * Math.PI) / 2 });
}

function figure(x: number, height: number, lean: number, detail: number): { body: BufferGeometry[]; collar: BufferGeometry } {
  const neck = 0.78 * height;
  const profile = new Path().moveTo(0, 0).lineTo(0.2, 0).quadraticCurveTo(0.26, 0, 0.265, 0.07);
  profile.bezierCurveTo(0.275, 0.3 * height, 0.13, 0.42 * height, 0.085, neck).lineTo(0, neck);
  const spot = { x, y: SEAT_Y, z: FIGURE_Z, rz: lean };
  const round = detail ? 32 : 16;
  return {
    body: [
      place(new LatheGeometry(profile.getPoints(detail ? 12 : 6), round), spot),
      place(place(new SphereGeometry(0.2, round, detail ? 22 : 11), { y: neck + 0.205 }), spot),
    ],
    collar: place(place(new TorusGeometry(0.088, 0.024, detail ? 10 : 6, round), { rx: Math.PI / 2, y: neck + 0.008 }), spot),
  };
}

/** Lantern hung below its own origin, so that it can swing from the hook. */
function lantern(detail: number): { frame: BufferGeometry[]; flame: BufferGeometry } {
  const round = detail ? 28 : 12;
  const curve = detail ? 5 : 2;
  const roof = new Path().moveTo(0.1, -0.15).lineTo(0.15, -0.155).quadraticCurveTo(0.165, -0.15, 0.15, -0.135);
  roof.quadraticCurveTo(0.06, -0.105, 0.045, -0.06).quadraticCurveTo(0.03, -0.045, 0, -0.045);
  const base = new Path().moveTo(0, -0.46).lineTo(0.09, -0.46).quadraticCurveTo(0.14, -0.455, 0.14, -0.43);
  base.quadraticCurveTo(0.14, -0.41, 0.115, -0.41).lineTo(0, -0.41);
  const glow = new Path().moveTo(0, -0.41).lineTo(0.07, -0.41).bezierCurveTo(0.125, -0.36, 0.115, -0.2, 0.07, -0.15).lineTo(0, -0.15);
  const bars = Array.from({ length: 6 }, (_, i) => {
    const angle = (i / 6) * TAU;
    return place(new CylinderGeometry(0.008, 0.008, 0.28, 6), { x: Math.sin(angle) * 0.118, y: -0.28, z: Math.cos(angle) * 0.118 });
  });
  return {
    frame: [
      new LatheGeometry(roof.getPoints(curve), round),
      new LatheGeometry(base.getPoints(curve), round),
      place(new TorusGeometry(0.035, 0.009, detail ? 8 : 5, detail ? 18 : 10), { y: -0.02 }),
      ...bars,
    ],
    flame: new LatheGeometry(glow.getPoints(detail ? 10 : 5), round),
  };
}

/** Oar laid along x with the lock at its origin and the blade outboard. */
function oar(detail: number): { wood: BufferGeometry[]; fittings: BufferGeometry[] } {
  const sides = detail ? 12 : 7;
  const shaft = new Path().moveTo(0, -0.44).quadraticCurveTo(0.03, -0.44, 0.03, -0.41).lineTo(0.028, -0.28).lineTo(0.021, -0.25);
  shaft.lineTo(0.026, 0).lineTo(0.017, 0.86).lineTo(0, 0.9);
  const blade = new Shape().moveTo(0.74, -0.018).bezierCurveTo(0.84, -0.03, 0.84, -0.088, 0.95, -0.088);
  blade.lineTo(1.06, -0.08).quadraticCurveTo(1.12, -0.07, 1.12, 0).quadraticCurveTo(1.12, 0.07, 1.06, 0.08);
  blade.lineTo(0.95, 0.088).bezierCurveTo(0.84, 0.088, 0.84, 0.03, 0.74, 0.018);
  const flat = new ExtrudeGeometry(blade, {
    depth: 0.006, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: detail ? 2 : 1, curveSegments: detail ? 8 : 4,
  });
  return {
    wood: [
      place(new LatheGeometry(shaft.getPoints(detail ? 5 : 2), sides), { rz: -Math.PI / 2 }),
      place(flat, { z: -0.003 }),
    ],
    fittings: [-0.035, 0.035].map((x) => place(new TorusGeometry(0.027, 0.01, detail ? 8 : 5, detail ? 18 : 9), { x, ry: Math.PI / 2 })),
  };
}

const rideshare: SculptureFactory = (detail) => {
  const object = new Group();
  const columns = detail ? 64 : 32;
  const flame = createLamp();

  const rail = new CatmullRomCurve3(
    Array.from({ length: 32 }, (_, i) => {
      const angle = (i / 32) * TAU;
      return hull(angle, sheer(angle), -0.018).setY(sheer(angle) + 0.012);
    }),
    true,
  );
  const post = new CatmullRomCurve3([
    new Vector3(0, 0.72, 1.555), new Vector3(0.03, 1.2, 1.58), new Vector3(0.02, 1.74, 1.53), new Vector3(-0.1, 2.14, 1.41),
    new Vector3(-0.29, 2.34, 1.26), new Vector3(-0.43, 2.3, 1.16), HOOK,
  ]);
  const driver = figure(-0.33, 1, -0.05, detail);
  const rider = figure(0.33, 0.93, 0.05, detail);
  const lamp = lantern(detail);
  const seat = (width: number, z: number): BufferGeometry =>
    place(new RoundedBoxGeometry(width, 0.06, 0.36, detail ? 3 : 1, 0.024), { y: SEAT_Y - 0.03, z });

  const locks = [-1, 1].flatMap((side) => [
    place(new CylinderGeometry(0.016, 0.03, 0.09, detail ? 12 : 7), { x: side * LOCK.x * 0.985, y: LOCK.y - 0.07, z: LOCK.z }),
    place(new TorusGeometry(0.05, 0.012, detail ? 8 : 5, detail ? 20 : 10, Math.PI), { x: side * LOCK.x * 0.985, y: LOCK.y + 0.012, z: LOCK.z, ry: Math.PI / 2, rx: Math.PI }),
  ]);

  object.add(
    solid(material.moon, [...strakes(columns), seat(1.56, FIGURE_Z), seat(1.36, 0.7)]),
    solid(material.ink, [
      ...interior(columns),
      new TubeGeometry(rail, detail ? 96 : 40, 0.038, detail ? 10 : 6, true),
      stem(1, 0.14, detail),
      stem(-1, 0.08, detail),
      ...driver.body,
    ]),
    solid(material.coral, rider.body),
    solid(material.brass, [
      driver.collar,
      rider.collar,
      ...locks,
      new TubeGeometry(post, detail ? 48 : 20, 0.024, detail ? 9 : 6),
      place(new SphereGeometry(0.034, detail ? 14 : 8, detail ? 10 : 6), HOOK),
      place(new TorusGeometry(0.045, 0.016, detail ? 8 : 5, detail ? 20 : 10), { y: 0.9, z: 1.555, rx: Math.PI / 2 }),
    ]),
  );

  const swing = new Group();
  swing.position.copy(HOOK);
  swing.add(solid(material.brass, lamp.frame), solid(flame.material, [lamp.flame]));
  object.add(swing);

  const parts = oar(detail);
  const wood = solid(material.moon, parts.wood);
  const fittings = solid(material.brass, parts.fittings);
  const oars = [-1, 1].map((side) => {
    const pivot = new Group();
    pivot.position.set(side * LOCK.x * 0.985, LOCK.y, LOCK.z);
    pivot.rotation.order = 'YZX';
    pivot.add(wood.clone(), fittings.clone());
    object.add(pivot);
    return { pivot, side };
  });

  const update = (time: number, focus: number): void => {
    const phase = time * 1.15;
    const sweep = OAR.sweep + focus * OAR.stroke * Math.sin(phase);
    // The blade is deepest while it travels aft and clears the water on the way back.
    const dip = OAR.dip + focus * OAR.lift * Math.cos(phase) + (1 - focus) * 0.012 * Math.sin(time * 0.6);
    for (let i = 0; i < oars.length; i += 1) {
      const item = oars[i];
      if (!item) continue;
      item.pivot.rotation.y = item.side > 0 ? sweep : Math.PI - sweep;
      item.pivot.rotation.z = -dip;
    }
    swing.rotation.z = 0.05 * Math.sin(time * 0.9);
    swing.rotation.x = 0.03 * Math.sin(time * 0.7 + 1) + focus * 0.04 * Math.sin(phase);
    flame.set(0.42 + 0.03 * Math.sin(time * 1.1) + 0.2 * focus);
  };
  update(0, 0);
  return { object, update };
};

export default rideshare;
