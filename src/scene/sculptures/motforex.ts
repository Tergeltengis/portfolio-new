import {
  BufferGeometry, CatmullRomCurve3, DynamicDrawUsage, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, LatheGeometry,
  MathUtils, Matrix4, QuadraticBezierCurve, Quaternion, Shape, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLamp, material, place, solid } from '../kit.ts';
import type { Detail, SculptureFactory } from '../types.ts';

/** Radius, height and an optional rounding for that corner. */
type Corner = readonly [radius: number, height: number, round?: number];
/** Writes the point for grid coordinates `u`, `v` into `out`. */
type Surface = (u: number, v: number, out: Vector3) => void;

interface Panel {
  /** Centre and size in sail coordinates, with the origin in the middle of the sail. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly radius: number;
  /** Height of the raised face above the middle of the cloth. */
  readonly lift: number;
}

const MAST_X = 0.74;
const MASTHEAD = 2.98;
const BOOM_Y = 0.74;
const GAFF_Y = 2.52;
const SAIL = { x: -0.9, y: 1.63, w: 1.6, h: 1.64, belly: 0.2, half: 0.011 };
const LENGTH = { stern: -1.5, bow: 1.62 };
const FLAG = { segments: 5, length: 0.125, taper: 0.76 };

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

/** A smooth patch over the given grid lines. It faces u cross v. */
function patch(us: readonly number[], vs: readonly number[], surface: Surface): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  const point = new Vector3();
  for (const v of vs) {
    for (const u of us) {
      surface(u, v, point);
      positions.push(point.x, point.y, point.z);
    }
  }
  for (let j = 0; j < vs.length - 1; j += 1) {
    for (let i = 0; i < us.length - 1; i += 1) {
      const a = j * us.length + i;
      const c = a + us.length;
      // Diagonals point away from the middle, so rounded corners stay convex.
      if (i * 2 < us.length - 1 === j * 2 < vs.length - 1) index.push(a, a + 1, c + 1, a, c + 1, c);
      else index.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const range = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => MathUtils.lerp(from, to, i / count));

/** Grid lines across a rounded panel: close together over the bevel and corner, `step` apart in between. */
function gridLines(size: number, radius: number, bevel: number, arcs: number, step: number): number[] {
  const inset = [0, bevel * 0.3, bevel];
  for (let k = 1; k <= arcs; k += 1) inset.push(bevel + ((radius - bevel) * k) / arcs);
  const span = size / 2 - radius;
  const count = Math.ceil(span / step - 1e-6);
  for (let k = 1; k <= count; k += 1) inset.push(radius + (span * k) / count);
  return [...inset.map((v) => v - size / 2), ...inset.slice(0, -1).reverse().map((v) => size / 2 - v)];
}

const bellyAt = (x: number, y: number): number => {
  const across = (2 * x) / SAIL.w;
  const up = Math.abs((2 * y) / SAIL.h);
  return SAIL.belly * Math.max(0, 1 - across * across) * Math.max(0, 1 - Math.pow(up, 2.6));
};

/** A raised rounded panel that follows the curve of the sail. `side` is -1 for the back of the cloth. */
function panel({ x, y, w, h, radius, lift }: Panel, detail: Detail, side: 1 | -1 = 1): BufferGeometry {
  const bevel = Math.min(0.012, radius * 0.6);
  const arcs = Math.ceil(radius / (detail ? 0.034 : 0.07));
  const step = detail ? 0.13 : 0.3;
  const eps = 0.01;
  const normal = new Vector3();
  const us = gridLines(w, radius, bevel, arcs, step);
  const vs = gridLines(h, radius, bevel, arcs, step);
  return patch(us, vs, (u, v, out) => {
    const nearX = w / 2 - Math.abs(u);
    const nearY = h / 2 - Math.abs(v);
    let px = u;
    let py = v;
    const cornerX = radius - nearX;
    const cornerY = radius - nearY;
    if (cornerX > 0 && cornerY > 0) {
      // Pulls the square corner of the grid in to a quarter circle.
      const pull = Math.max(cornerX, cornerY) / Math.hypot(cornerX, cornerY);
      px = Math.sign(u) * (w / 2 - radius + cornerX * pull);
      py = Math.sign(v) * (h / 2 - radius + cornerY * pull);
    }
    const edge = 1 - MathUtils.clamp(Math.min(nearX, nearY) / bevel, 0, 1);
    const height = lift * Math.sqrt(1 - edge * edge);
    const sx = x + px * side;
    const sy = y + py;
    normal.set(
      (bellyAt(sx - eps, sy) - bellyAt(sx + eps, sy)) / (2 * eps), (bellyAt(sx, sy - eps) - bellyAt(sx, sy + eps)) / (2 * eps), 1,
    ).normalize().multiplyScalar(height * side);
    out.set(SAIL.x + sx, SAIL.y + sy, bellyAt(sx, sy)).add(normal);
  });
}

// Hull lines, for t from 0 at the stern to 1 at the bow
const halfBeam = (t: number): number =>
  t < 0.42 ? 0.34 + 0.14 * Math.sin((Math.PI / 2) * (t / 0.42)) : 0.48 * (1 - Math.pow((t - 0.42) / 0.58, 2.3));
const sheer = (t: number): number =>
  0.3 + 0.24 * Math.pow(Math.max(0, (t - 0.3) / 0.7), 2) + 0.06 * Math.pow(Math.max(0, (0.3 - t) / 0.3), 2);
const keel = (t: number): number => -0.46 + 0.2 * Math.pow(1 - Math.min(1, t / 0.45), 2) + 0.3 * Math.pow(Math.max(0, (t - 0.55) / 0.45), 2.4);

/** `girth` runs from -1 at the port rail, through 0 at the keel, to 1 at the starboard rail (+z). */
const hullPoint = (t: number, girth: number, out: Vector3): Vector3 => {
  const angle = Math.abs(girth) * (Math.PI / 2);
  const rise = 1 - Math.cos(angle);
  const rake = 0.3 * (1 - rise) * Math.pow(t, 7);
  return out.set(
    MathUtils.lerp(LENGTH.stern, LENGTH.bow, t) - rake,
    MathUtils.lerp(keel(t), sheer(t), rise),
    Math.sign(girth) * halfBeam(t) * Math.pow(Math.sin(angle), 0.85),
  );
};
const deckT = (x: number): number => (x - LENGTH.stern) / (LENGTH.bow - LENGTH.stern);

/** A thin brass line along the hull at a fixed girth, round the bow and, when closed, straight across the stern. */
function hullLine(girth: number, count: number, radius: number, segments: number, sides: number, closed: boolean): BufferGeometry {
  const near = range(0, 1, count).map((t) => hullPoint(t, girth, new Vector3()));
  const far = range(1, 0, count).slice(1).map((t) => hullPoint(t, -girth, new Vector3()));
  const across = closed ? [-0.8, 0, 0.8].map((side) => new Vector3(LENGTH.stern, sheer(0), side * girth * halfBeam(0))) : [];
  return new TubeGeometry(new CatmullRomCurve3([...near, ...far, ...across], closed), segments, radius, sides, closed);
}

const line = (from: Vector3, to: Vector3, radius: number, sides: number): BufferGeometry =>
  new TubeGeometry(new CatmullRomCurve3([from, to]), 1, radius, sides);

const motforex: SculptureFactory = (detail) => {
  const object = new Group();
  const round = detail ? 16 : 8;
  const small = detail ? 10 : 6;
  const stations = detail ? 36 : 18;
  const steps = detail ? 2 : 1;

  const moon: BufferGeometry[] = [];
  const ink: BufferGeometry[] = [];
  const brass: BufferGeometry[] = [];
  const lit: BufferGeometry[] = [];

  // Hull, transom and deck
  const girths = range(1, -1, detail ? 20 : 10);
  ink.push(patch(girths, range(0, 1, stations), (g, t, out) => { hullPoint(t, g, out); }));
  ink.push(patch(girths, [0, 1], (g, v, out) => {
    hullPoint(0, g, out);
    if (v === 0) out.set(LENGTH.stern, sheer(0), 0);
  }));
  const onDeck = (side: number, t: number, out: Vector3): Vector3 => out.set(
    MathUtils.lerp(LENGTH.stern, LENGTH.bow, t), sheer(t) - 0.02 + 0.03 * (1 - side * side), side * halfBeam(t) * 0.985,
  );
  moon.push(patch(range(-1, 1, 6), range(0, 1, stations), onDeck));
  for (const side of [-2 / 3, -1 / 3, 0, 1 / 3, 2 / 3]) {
    const seam = new CatmullRomCurve3(range(0.01, 0.97, 9).map((t) => onDeck(side, t, new Vector3())));
    ink.push(new TubeGeometry(seam, detail ? 24 : 12, 0.005, detail ? 4 : 3));
  }
  const hatch = { x: 1.1, y: sheer(deckT(1.1)) + 0.02 };
  ink.push(place(new RoundedBoxGeometry(0.22, 0.07, 0.22, detail ? 2 : 1, 0.02), { ...hatch, rz: 0.1 }));
  brass.push(place(turned([[0, 0.02], [0.03, 0.02], [0.03, 0.042, 0.006], [0.012, 0.05, 0.005], [0.022, 0.07, 0.01], [0, 0.076]], small, steps), hatch));
  brass.push(hullLine(1, 18, 0.024, detail ? 90 : 44, detail ? 8 : 5, true));
  brass.push(hullLine(0.72, 18, 0.01, detail ? 72 : 36, detail ? 6 : 4, false));

  // Coach roof with lit portholes
  const cabinX = -0.3;
  moon.push(place(new RoundedBoxGeometry(1.06, 0.3, 0.5, detail ? 3 : 1, 0.07), { x: cabinX, y: 0.41 }));
  ink.push(place(new RoundedBoxGeometry(1.12, 0.045, 0.56, detail ? 2 : 1, 0.02), { x: cabinX, y: 0.565 }));
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const at = { x: cabinX - 0.36 + i * 0.24, y: 0.445, z: side * 0.245, rx: (side * Math.PI) / 2 };
      brass.push(place(turned([[0.052, 0], [0.05, 0.016, 0.006], [0.036, 0.018, 0.004], [0.034, 0.004]], round, 1), at));
      lit.push(place(turned([[0.036, 0.004], [0.022, 0.012], [0, 0.015]], round, 0), at));
    }
  }

  // Rudder and tiller
  ink.push(place(new RoundedBoxGeometry(0.16, 0.62, 0.045, detail ? 2 : 1, 0.02), { x: LENGTH.stern - 0.075, y: -0.02, rz: -0.06 }));
  brass.push(new TubeGeometry(new CatmullRomCurve3([
    new Vector3(LENGTH.stern - 0.09, 0.24, 0), new Vector3(LENGTH.stern - 0.07, 0.4, 0), new Vector3(LENGTH.stern + 0.08, 0.46, 0), new Vector3(LENGTH.stern + 0.36, 0.5, 0.02),
  ]), detail ? 16 : 8, 0.016, small));

  // Stern lantern
  const lantern = { x: LENGTH.stern + 0.1, z: -0.2 };
  brass.push(
    place(turned([[0, 0.3], [0.045, 0.3], [0.045, 0.36, 0.01], [0.014, 0.38, 0.01], [0.014, 0.66, 0.01], [0.06, 0.69, 0.01], [0.06, 0.705], [0, 0.705]], small, steps), lantern),
    place(turned([[0, 0.835], [0.066, 0.835], [0.066, 0.85, 0.006], [0.024, 0.895, 0.02], [0.01, 0.925, 0.01], [0, 0.93]], small, steps), lantern),
  );
  lit.push(place(turned([[0, 0.7], [0.036, 0.7], [0.05, 0.77, 0.03], [0.036, 0.84], [0, 0.84]], round, steps), lantern));

  // Mast and standing rigging
  const foot = sheer(deckT(MAST_X));
  moon.push(place(turned([[0, foot - 0.03], [0.042, foot - 0.03], [0.04, 1.6], [0.025, MASTHEAD, 0.01], [0, MASTHEAD]], round, steps), { x: MAST_X }));
  brass.push(
    place(turned([[0.03, 0], [0.085, 0], [0.085, 0.025, 0.012], [0.05, 0.045, 0.01], [0.05, 0.075, 0.008], [0.035, 0.08]], round, steps), { x: MAST_X, y: foot - 0.01 }),
    place(turned([[0.02, 2.7], [0.042, 2.705, 0.008], [0.042, 2.75, 0.008], [0.02, 2.755]], round, steps), { x: MAST_X }),
    place(turned([[0.02, MASTHEAD - 0.02], [0.036, MASTHEAD - 0.015, 0.006], [0.036, MASTHEAD + 0.01, 0.006], [0.014, MASTHEAD + 0.03, 0.01], [0.02, MASTHEAD + 0.06, 0.015], [0, MASTHEAD + 0.085]], round, steps), { x: MAST_X }),
  );
  const chain = MAST_X + 0.14;
  for (const side of [-1, 1]) {
    const rail = new Vector3(chain, sheer(deckT(chain)) + 0.01, side * (halfBeam(deckT(chain)) - 0.01));
    brass.push(line(rail, new Vector3(MAST_X, 2.72, side * 0.02), 0.006, 5));
    brass.push(place(turned([[0, -0.03], [0.018, -0.03], [0.018, 0.05, 0.01], [0, 0.07]], small, 1), { x: rail.x, y: rail.y, z: rail.z }));
  }
  const tack = new Vector3(LENGTH.bow - 0.1, sheer(0.97) + 0.02, 0);
  const head = new Vector3(MAST_X + 0.03, 2.72, 0);
  brass.push(line(tack, head, 0.007, 5));

  // Jib, set along the forestay
  const jib = [new Vector3().lerpVectors(tack, head, 0.05), new Vector3(MAST_X + 0.12, 0.68, 0), new Vector3().lerpVectors(tack, head, 0.88)] as const;
  const foreEdge = new Vector3();
  const jibSide = (side: 1 | -1): BufferGeometry => patch(range(0, 1, detail ? 10 : 5), range(0, 1, detail ? 14 : 7), (u, v, out) => {
    const along = side > 0 ? u : 1 - u;
    out.lerpVectors(jib[1], jib[2], v);
    foreEdge.lerpVectors(jib[0], jib[2], v);
    out.lerp(foreEdge, along);
    out.z += 0.36 * along * (1 - along) * (1 - v) * (0.35 + v) + side * 0.006 * Math.min(1, 8 * along * (1 - along)) * (1 - v);
  });

  object.add(
    solid(material.moon, moon), solid(material.ink, ink), solid(material.brass, brass),
    solid(material.tide, [jibSide(1), jibSide(-1)]),
  );
  const cabinLamp = createLamp();
  object.add(solid(cabinLamp.material, lit));

  // Everything that swings with the boom. The origin is the mast, and the sail trails towards -x.
  const rig = new Group();
  rig.position.x = MAST_X;
  const cloth: Panel = { x: 0, y: 0, w: SAIL.w, h: SAIL.h, radius: 0.07, lift: SAIL.half };
  const sail: BufferGeometry[] = [panel(cloth, detail, 1), panel(cloth, detail, -1)];
  const page: BufferGeometry[] = [];
  const sea: BufferGeometry[] = [];
  const spars: BufferGeometry[] = [];

  // Browser header: bar, three dots, address field
  const half = SAIL.half;
  page.push(panel({ x: 0, y: 0.7, w: 1.48, h: 0.14, radius: 0.045, lift: half + 0.022 }, detail));
  for (let i = 0; i < 3; i += 1) spars.push(panel({ x: -0.655 + i * 0.085, y: 0.7, w: 0.052, h: 0.052, radius: 0.026, lift: half + 0.036 }, detail));
  sail.push(panel({ x: 0.13, y: 0.7, w: 0.92, h: 0.058, radius: 0.028, lift: half + 0.03 }, detail));

  // Hero: headline, button and a small moon
  sea.push(panel({ x: 0, y: 0.27, w: 1.48, h: 0.64, radius: 0.05, lift: half + 0.03 }, detail));
  sail.push(
    panel({ x: -0.36, y: 0.42, w: 0.58, h: 0.075, radius: 0.034, lift: half + 0.046 }, detail),
    panel({ x: -0.45, y: 0.3, w: 0.4, h: 0.075, radius: 0.034, lift: half + 0.046 }, detail),
  );
  spars.push(panel({ x: -0.53, y: 0.12, w: 0.24, h: 0.09, radius: 0.044, lift: half + 0.048 }, detail));
  const moonDisc = panel({ x: 0.4, y: 0.27, w: 0.38, h: 0.38, radius: 0.19, lift: half + 0.05 }, detail);

  // Two columns: a picture block over three lines
  for (const [x, widths] of [[-0.38, [0.7, 0.62, 0.44]], [0.38, [0.7, 0.56, 0.64]]] as const) {
    page.push(panel({ x, y: -0.26, w: 0.72, h: 0.28, radius: 0.045, lift: half + 0.026 }, detail));
    widths.forEach((w, i) => {
      page.push(panel({ x: x - 0.36 + w / 2, y: -0.48 - i * 0.092, w, h: 0.042, radius: 0.02, lift: half + 0.018 }, detail));
    });
  }

  // Boom and gaff, each a tapered brass spar with a jaw at the mast
  for (const [y, reach, radius] of [[BOOM_Y, 1.78, 0.03], [GAFF_Y, 1.74, 0.024]] as const) {
    spars.push(place(turned([
      [0, 0.03], [radius, 0.03], [radius, reach * 0.6], [radius * 0.7, reach - 0.03], [radius * 1.25, reach - 0.02, 0.008], [radius * 1.25, reach + 0.015, 0.012], [0, reach + 0.02],
    ], small + 2, steps), { y, rz: Math.PI / 2 }));
    spars.push(place(turned([[0.036, -0.045], [0.062, -0.04, 0.01], [0.062, 0.04, 0.01], [0.036, 0.045]], round, steps), { y }));
  }
  // Lacing: rings that hold the sail to the spars and hoops that hold it to the mast
  const tubular = detail ? 14 : 8;
  const ringSides = detail ? 5 : 3;
  for (let i = 0; i < 6; i += 1) {
    const x = -0.2 - i * 0.28;
    spars.push(place(new TorusGeometry(0.052, 0.007, ringSides, tubular), { x, y: BOOM_Y + 0.03, ry: Math.PI / 2 }));
    spars.push(place(new TorusGeometry(0.05, 0.007, ringSides, tubular), { x, y: GAFF_Y - 0.03, ry: Math.PI / 2 }));
  }
  for (let i = 0; i < 5; i += 1) {
    spars.push(place(new TorusGeometry(0.08, 0.008, ringSides, tubular), { x: -0.035, y: 0.98 + i * 0.32, rx: Math.PI / 2 }));
  }
  spars.push(line(new Vector3(-0.02, 2.74, 0), new Vector3(-1.4, GAFF_Y + 0.02, 0), 0.006, 5));

  const discLamp = createLamp();
  rig.add(solid(material.moon, sail), solid(material.ink, page), solid(material.tide, sea), solid(material.brass, spars), solid(discLamp.material, [moonDisc]));
  object.add(rig);

  // Pennant: every segment is the last one scaled by the taper, so their edges line up at each hinge.
  const cut = new Shape([
    new Vector2(0, -0.1), new Vector2(0, 0.1), new Vector2(-FLAG.length, 0.1 * FLAG.taper), new Vector2(-FLAG.length, -0.1 * FLAG.taper),
  ]);
  const swatch = toCreasedNormals(place(new ExtrudeGeometry(cut, { depth: 0.004, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: steps }), { z: -0.002 }), 0.7);
  const pennant = new InstancedMesh(swatch, material.coral, FLAG.segments);
  // It keeps moving, which would leave a cached bounding sphere stale.
  pennant.frustumCulled = false;
  pennant.instanceMatrix.setUsage(DynamicDrawUsage);
  object.add(pennant);

  const joint = new Matrix4();
  const hinge = new Matrix4();
  const shaped = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  const mastAxis = new Vector3(0, 1, 0);
  const update = (time: number, focus: number): void => {
    // Idle, the boom is eased out; on focus the page is hauled in square to the visitor.
    const trim = MathUtils.lerp(0.2, 0.02, focus);
    rig.rotation.y = trim + (0.045 - 0.02 * focus) * Math.sin(time * 0.55) + 0.012 * Math.sin(time * 0.93 + 1);

    for (let i = 0; i < FLAG.segments; i += 1) {
      const wave = Math.sin(time * 1.9 - i * 0.95) * (0.16 + 0.05 * i) + 0.06 * Math.sin(time * 0.8 - i * 0.4);
      rotation.setFromAxisAngle(mastAxis, i === 0 ? 0.25 + wave * 0.6 : wave);
      if (i === 0) joint.compose(position.set(MAST_X - 0.03, MASTHEAD - 0.12, 0), rotation, scale.setScalar(1));
      else joint.multiply(hinge.compose(position.set(-FLAG.length, 0, 0), rotation, scale.setScalar(1)));
      pennant.setMatrixAt(i, shaped.copy(joint).scale(scale.set(1, Math.pow(FLAG.taper, i), 1)));
    }
    pennant.instanceMatrix.needsUpdate = true;

    const breath = Math.sin(time * 0.6);
    cabinLamp.set(0.3 + 0.03 * breath + 0.35 * focus);
    discLamp.set(0.14 + 0.02 * breath + 0.42 * focus);
  };
  update(0, 0);

  return { object, update };
};

export default motforex;
