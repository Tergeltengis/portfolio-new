import {
  type BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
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
import { createLamp, LAMP_COOL, material, place, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

const TAU = Math.PI * 2;

const DECK_Y = 0.15;
const DECK_RADIUS = 1.47;
const WALL_RADIUS = 1.2;
const EAVE_Y = 0.86;
const CROWN_Y = 1.36;
const CROWN_RADIUS = 0.32;
/** Half the angle the door frame takes out of the wall bands. */
const DOOR_ANGLE = 0.26;

const SIGNAL_Y = 1.68;
const SIGNAL_RADII = [0.3, 0.55, 0.8] as const;
const SIGNAL_SPREAD = 0.82;

/** Deck boards run toward the visitor and are sawn to a circle. */
function deck(detail: number): BufferGeometry[] {
  const count = 11;
  const width = (DECK_RADIUS * 2) / count;
  const steps = detail ? 6 : 3;
  return Array.from({ length: count }, (_, i) => {
    const from = -DECK_RADIUS + i * width + 0.02;
    const to = from + width - 0.04;
    const edge = (step: number): [number, number] => {
      const x = from + ((to - from) * step) / steps;
      return [x, Math.sqrt(Math.max(0.01, (DECK_RADIUS - 0.015) ** 2 - x * x))];
    };
    const outline = new Shape();
    for (let s = 0; s <= steps; s += 1) {
      const [x, z] = edge(s);
      if (s === 0) outline.moveTo(x, -z);
      else outline.lineTo(x, -z);
    }
    for (let s = steps; s >= 0; s -= 1) outline.lineTo(...edge(s));
    const board = new ExtrudeGeometry(outline, { depth: 0.05, bevelSize: 0.013, bevelThickness: 0.013, bevelSegments: 1 });
    return place(board, { rx: -Math.PI / 2, y: DECK_Y - 0.063 });
  });
}

/** Upright round timbers that close the raft and carry it below the waterline. */
function staves(detail: number): BufferGeometry[] {
  const count = 42;
  const radius = 0.115;
  const profile = new Path().moveTo(radius - 0.03, -0.44).lineTo(radius, -0.41).lineTo(radius, 0.125);
  profile.quadraticCurveTo(radius, 0.17, radius - 0.045, 0.175).lineTo(0, 0.18);
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * TAU;
    const stave = new LatheGeometry(profile.getPoints(detail ? 3 : 1), detail ? 9 : 6);
    return place(stave, { x: Math.sin(angle) * 1.52, z: Math.cos(angle) * 1.52 });
  });
}

/** Point on the roof felt: 0 at the eave, 1 at the crown. */
function roof(t: number): [radius: number, y: number] {
  const a = (1 - t) ** 2;
  const b = 2 * t * (1 - t);
  const c = t * t;
  return [a * (WALL_RADIUS + 0.03) + b * 0.78 + c * CROWN_RADIUS, a * (EAVE_Y + 0.05) + b * 1.21 + c * CROWN_Y];
}

function felt(detail: number): BufferGeometry {
  const profile = new Path().moveTo(WALL_RADIUS, DECK_Y - 0.02).lineTo(WALL_RADIUS, EAVE_Y - 0.02);
  // The roof felt overlaps the wall, which leaves a fine shadow line under the eave.
  profile.lineTo(WALL_RADIUS + 0.035, EAVE_Y - 0.015).quadraticCurveTo(WALL_RADIUS + 0.055, EAVE_Y + 0.015, ...roof(0));
  const steps = detail ? 12 : 5;
  for (let s = 1; s <= steps; s += 1) profile.lineTo(...roof(s / steps));
  profile.lineTo(CROWN_RADIUS - 0.04, CROWN_Y).lineTo(CROWN_RADIUS - 0.04, CROWN_Y - 0.1);
  return new LatheGeometry(profile.getPoints(detail ? 5 : 2), detail ? 72 : 32);
}

/** Stitched joins between felt panels: over the roof, then down the wall. */
function seams(detail: number): BufferGeometry[] {
  const count = 12;
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = ((i + 0.5) / count) * TAU;
    const at = ([r, y]: [number, number]): Vector3 => new Vector3(Math.sin(angle) * r, y + 0.004, Math.cos(angle) * r);
    const over = new CatmullRomCurve3([0.02, 0.25, 0.5, 0.75, 1].map((t) => at(roof(t))));
    const down = new CatmullRomCurve3([at([WALL_RADIUS, EAVE_Y - 0.03]), at([WALL_RADIUS, DECK_Y + 0.05])]);
    parts.push(new TubeGeometry(over, detail ? 10 : 4, 0.014, detail ? 6 : 4), new TubeGeometry(down, 1, 0.011, detail ? 6 : 4));
  }
  return parts;
}

/** A strap around the wall that stops at the door frame. `turns` gives it the profile of laid rope. */
function band(y: number, height: number, turns: number, bulge: number, detail: number): BufferGeometry {
  const inside = WALL_RADIUS - 0.02;
  const profile = new Path().moveTo(inside, y);
  const pitch = height / turns;
  for (let i = 0; i < turns; i += 1) {
    const base = y + i * pitch;
    const crease = i === turns - 1 ? inside : WALL_RADIUS + bulge * 0.35;
    profile.bezierCurveTo(WALL_RADIUS + bulge * 1.3, base, WALL_RADIUS + bulge * 1.3, base + pitch, crease, base + pitch);
  }
  const divisions = turns === 1 ? 6 : detail ? 4 : 3;
  return new LatheGeometry(profile.getPoints(divisions), detail ? 60 : 32, DOOR_ANGLE, TAU - DOOR_ANGLE * 2);
}

/** Domed spokes of the toono, meeting at a small hub. */
function spokes(detail: number): BufferGeometry[] {
  return Array.from({ length: 8 }, (_, i) => {
    const angle = (i / 8) * TAU;
    const at = (r: number, y: number): Vector3 => new Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);
    const arch = new CatmullRomCurve3([at(CROWN_RADIUS, 1.41), at(0.23, 1.475), at(0.13, 1.51), at(0.05, 1.52)]);
    return new TubeGeometry(arch, detail ? 8 : 4, 0.017, detail ? 7 : 4);
  });
}

/** One signal arc, centred on its own origin so that it can swell in place. */
function arc(radius: number, detail: number): BufferGeometry[] {
  const thickness = 0.024;
  const sides = detail ? 8 : 6;
  const caps = [-SIGNAL_SPREAD, SIGNAL_SPREAD].map((a) =>
    place(new SphereGeometry(thickness, sides, sides), { x: Math.sin(a) * radius, y: Math.cos(a) * radius }));
  const bow = new TorusGeometry(radius, thickness, sides, detail ? 32 : 18, SIGNAL_SPREAD * 2);
  return [place(bow, { rz: Math.PI / 2 - SIGNAL_SPREAD }), ...caps];
}

const box = (w: number, h: number, d: number, radius: number, detail: number): BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, detail ? 2 : 1, radius);

const gertu: SculptureFactory = (detail) => {
  const object = new Group();
  const hearth = createLamp();
  const round = detail ? 40 : 20;

  object.add(
    solid(material.moon, [
      ...deck(detail),
      felt(detail),
      ...seams(detail),
      place(box(0.62, 0.05, 0.16, 0.02, detail), { y: DECK_Y + 0.02, z: 1.34 }),
    ]),
    solid(material.tide, [band(DECK_Y, 0.11, 1, 0.03, detail)]),
    solid(material.ink, [
      ...staves(detail),
      place(new CylinderGeometry(1.5, 1.5, 0.3, round), { y: -0.1 }),
      band(0.4, 0.09, 3, 0.03, detail),
      band(0.65, 0.09, 3, 0.03, detail),
      place(box(0.08, 0.68, 0.2, 0.022, detail), { x: -0.305, y: 0.49, z: 1.18 }),
      place(box(0.08, 0.68, 0.2, 0.022, detail), { x: 0.305, y: 0.49, z: 1.18 }),
      place(box(0.74, 0.085, 0.25, 0.026, detail), { y: 0.835, z: 1.18 }),
      place(new TorusGeometry(CROWN_RADIUS, 0.045, detail ? 10 : 6, round), { rx: Math.PI / 2, y: CROWN_Y + 0.02 }),
    ]),
    solid(material.brass, [
      ...spokes(detail),
      place(new TorusGeometry(CROWN_RADIUS, 0.018, detail ? 8 : 5, round), { rx: Math.PI / 2, y: CROWN_Y + 0.066 }),
      place(new TorusGeometry(0.055, 0.02, detail ? 8 : 5, detail ? 20 : 10), { rx: Math.PI / 2, y: 1.52 }),
      place(new CylinderGeometry(0.009, 0.014, 0.17, 8), { y: 1.595 }),
      place(new TorusGeometry(1.635, 0.016, detail ? 6 : 5, detail ? 72 : 42), { rx: Math.PI / 2, y: 0.06 }),
      place(new TorusGeometry(0.034, 0.009, detail ? 8 : 5, detail ? 18 : 10), { x: 0.155, y: 0.47, z: 1.258 }),
      place(box(0.09, 0.09, 0.02, 0.008, detail), { y: 0.63, z: 1.25, rz: Math.PI / 4 }),
    ]),
    solid(material.coral, [
      place(box(0.45, 0.58, 0.06, 0.018, detail), { y: 0.48, z: 1.2 }),
      place(box(0.35, 0.24, 0.03, 0.013, detail), { y: 0.63, z: 1.232 }),
      place(box(0.35, 0.19, 0.03, 0.013, detail), { y: 0.33, z: 1.232 }),
    ]),
    solid(hearth.material, [
      place(new SphereGeometry(CROWN_RADIUS, detail ? 28 : 14, detail ? 8 : 4, 0, TAU, 0, Math.PI / 2), { y: CROWN_Y + 0.01, sy: 0.26 }),
      place(box(0.03, 0.6, 0.05, 0.01, detail), { x: -0.247, y: 0.49, z: 1.225 }),
      place(box(0.03, 0.6, 0.05, 0.01, detail), { x: 0.247, y: 0.49, z: 1.225 }),
      place(box(0.51, 0.03, 0.05, 0.01, detail), { y: 0.783, z: 1.225 }),
    ]),
  );

  const signal = [
    [new SphereGeometry(0.05, detail ? 16 : 10, detail ? 12 : 8)],
    ...SIGNAL_RADII.map((radius) => arc(radius, detail)),
  ].map((parts) => {
    const lamp = createLamp(LAMP_COOL, 0.12);
    const mesh = solid(lamp.material, parts);
    mesh.position.y = SIGNAL_Y;
    object.add(mesh);
    return { lamp, mesh };
  });

  const update = (time: number, focus: number): void => {
    hearth.set(0.34 + 0.03 * Math.sin(time * 0.9) + 0.14 * focus);
    for (let i = 0; i < signal.length; i += 1) {
      const ring = signal[i];
      if (!ring) continue;
      const wave = (0.5 + 0.5 * Math.cos(time * 2.4 - i * 1.15)) ** 3;
      ring.lamp.set(0.12 + 0.02 * Math.sin(time * 0.7 - i) + focus * (0.08 + 0.55 * wave));
      ring.mesh.scale.setScalar(1 + 0.045 * focus * wave);
    }
  };
  update(0, 0);
  return { object, update };
};

export default gertu;
