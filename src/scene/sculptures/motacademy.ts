import {
  BoxGeometry,
  type BufferGeometry,
  CatmullRomCurve3,
  CubicBezierCurve3,
  Euler,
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
import { createLamp, material, place, seeded, solid } from '../kit.ts';
import type { Detail, SculptureFactory } from '../types.ts';

interface Book {
  tone: 'ink' | 'tide' | 'coral';
  /** Underside, thickness, length along x and depth along z. */
  y: number; h: number; w: number; d: number;
  yaw: number;
  /** Which side faces the visitor: 1 shows the pages, -1 shows the spine. */
  front: 1 | -1;
}

const BOOKS: readonly Book[] = [
  { tone: 'tide', y: -0.42, h: 0.6, w: 2.86, d: 2.02, yaw: 0.05, front: 1 },
  { tone: 'ink', y: 0.18, h: 0.5, w: 2.62, d: 1.86, yaw: -0.11, front: -1 },
  { tone: 'coral', y: 0.68, h: 0.46, w: 2.5, d: 1.74, yaw: 0.13, front: 1 },
  { tone: 'tide', y: 1.14, h: 0.44, w: 2.26, d: 1.6, yaw: -0.05, front: 1 },
];
const TOP = 1.58;
const BOARD = 0.06;

/** The cap leans towards the visitor so its top, button and cord can be seen from the water. */
const CAP = { y: 2.02, tilt: 0.2, yaw: -0.36 } as const;
const BAND = 0.44;
const HALF = 0.98;
const CORD = 0.34;

/** RoundedBoxGeometry ignores its size when it has no rounding segments, so phones get a plain box for trim. */
function trim(width: number, height: number, depth: number, detail: Detail): BufferGeometry {
  const radius = Math.min(width, height, depth) * 0.3;
  return detail ? new RoundedBoxGeometry(width, height, depth, 1, radius) : new BoxGeometry(width, height, depth);
}

/** Lathe work. Profiles run bottom to top so that the outside faces out. */
function turn(profile: readonly (readonly [radius: number, height: number])[], segments: number): BufferGeometry {
  return new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), segments);
}

/** Case binding seen end on: two boards joined by a rounded spine, with a hinge groove in each board. */
function cover({ h, w, d }: Book, detail: Detail): BufferGeometry {
  const open = d / 2;
  const hinge = -d / 2 + 0.2;
  const half = h / 2;
  const inner = half - BOARD;
  const nose = BOARD / 2;
  const c = new Shape();
  c.moveTo(open - nose, -half);
  c.lineTo(hinge + 0.05, -half);
  c.quadraticCurveTo(hinge, -half + 0.05, hinge - 0.05, -half);
  c.bezierCurveTo(-d / 2 - 0.05, -half, -d / 2 - 0.05, half, hinge - 0.05, half);
  c.quadraticCurveTo(hinge, half - 0.05, hinge + 0.05, half);
  c.lineTo(open - nose, half);
  c.quadraticCurveTo(open, half, open, half - nose);
  c.quadraticCurveTo(open, inner, open - nose, inner);
  c.lineTo(hinge, inner);
  c.bezierCurveTo(-d / 2 + 0.03, inner, -d / 2 + 0.03, -inner, hinge, -inner);
  c.lineTo(open - nose, -inner);
  c.quadraticCurveTo(open, -inner, open, -half + nose);
  c.quadraticCurveTo(open, -half, open - nose, -half);
  const bevel = 0.014;
  const depth = w - bevel * 2;
  const shell = new ExtrudeGeometry(c, {
    depth, curveSegments: detail ? 10 : 5, bevelEnabled: true,
    bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: detail ? 2 : 1,
  });
  return toCreasedNormals(place(shell, { z: -depth / 2 }), detail ? 0.7 : 0.9);
}

/** Page block as a pile of gatherings that never line up perfectly. */
function pages({ h, w, d }: Book, detail: Detail, random: () => number): BufferGeometry[] {
  const count = detail ? 11 : 6;
  const thick = (h - BOARD * 2) / count;
  return Array.from({ length: count }, (_, i) => {
    const back = -d / 2 + 0.13;
    const front = d / 2 - 0.075 - random() * 0.022;
    return place(new RoundedBoxGeometry(front - back, thick * 0.98, w - 0.15 - random() * 0.03, 1, thick * 0.28), {
      x: (front + back) / 2, y: (i + 0.5 - count / 2) * thick,
    });
  });
}

/** Brass: capped corners on the open side and raised bands around the spine. */
function fittings({ h, w, d }: Book, detail: Detail): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    for (const face of [-1, 1]) {
      parts.push(place(trim(0.15, BOARD + 0.014, 0.15, detail), { x: d / 2 - 0.067, y: face * (h / 2 - BOARD / 2), z: side * (w / 2 - 0.067) }));
    }
    for (const step of [0.16, 0.36]) {
      const rib = new CubicBezierCurve3(
        new Vector3(-d / 2 + 0.16, -h / 2 + 0.005, 0), new Vector3(-d / 2 - 0.05, -h / 2, 0),
        new Vector3(-d / 2 - 0.05, h / 2, 0), new Vector3(-d / 2 + 0.16, h / 2 - 0.005, 0),
      );
      parts.push(place(new TubeGeometry(rib, detail ? 14 : 8, 0.017, detail ? 6 : 4), { z: side * w * step }));
    }
  }
  return parts;
}

/** Books are modelled with pages towards +x and their length along z, then turned to face the visitor. */
function shelve(part: BufferGeometry, book: Book): BufferGeometry {
  return place(part, { y: book.y + book.h / 2, ry: book.yaw - (book.front * Math.PI) / 2 });
}

/** The skirt hangs from the origin: a ring of threads around a plain core, tied near the top. */
function tassel(detail: Detail): BufferGeometry[] {
  const threads = 13;
  const parts = [
    turn([[0, -0.44], [0.066, -0.44], [0.062, -0.3], [0.045, -0.14], [0.034, -0.03]], detail ? 16 : 8),
    place(new TorusGeometry(0.046, 0.014, detail ? 6 : 4, detail ? 20 : 12), { y: -0.1, rx: Math.PI / 2 }),
  ];
  for (let i = 0; i < threads; i += 1) {
    const angle = (i / threads) * Math.PI * 2;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const tail = i % 2 === 0 ? -0.48 : -0.465;
    const path = new CubicBezierCurve3(
      new Vector3(x * 0.03, -0.03, z * 0.03), new Vector3(x * 0.04, -0.16, z * 0.04),
      new Vector3(x * 0.078, -0.28, z * 0.078), new Vector3(x * 0.082, tail, z * 0.082),
    );
    parts.push(new TubeGeometry(path, detail ? 6 : 4, 0.016, detail ? 6 : 4));
  }
  return parts;
}

const motacademy: SculptureFactory = (detail) => {
  const object = new Group();
  const round = detail ? 48 : 24;
  const random = seeded(41);
  const wear = (part: BufferGeometry): BufferGeometry => place(part, { y: CAP.y, rx: CAP.tilt, ry: CAP.yaw });
  const bound = (tone: Book['tone']): BufferGeometry[] =>
    BOOKS.filter((b) => b.tone === tone).map((b) => shelve(cover(b, detail), b));

  // Skullcap: a soft band, hollow underneath so the lamp can glow up into it.
  const skull = turn([
    [0, 0.12], [0.5, 0.12], [0.58, 0.1], [0.61, 0.04], [0.615, 0], [0.63, -0.012], [0.65, -0.012], [0.665, 0], [0.675, 0.06],
    [0.672, 0.16], [0.645, 0.28], [0.6, 0.37], [0.54, BAND], [0, BAND],
  ], round);
  const lid = BAND + 0.045;
  const board = new RoundedBoxGeometry(HALF * 2, 0.09, HALF * 2, detail + 1, 0.035);
  const crown = lid + 0.045;

  const posts = [0.25, 0.75, 1.25, 1.75].map((turnPart) => {
    const angle = turnPart * Math.PI;
    const x = Math.cos(angle) * 0.5;
    const z = Math.sin(angle) * 0.5;
    const roof = CAP.y - z * Math.tan(CAP.tilt) + 0.15;
    return new TubeGeometry(new LineCurve3(new Vector3(x, TOP + 0.02, z), new Vector3(x, roof, z)), 1, 0.02, detail ? 10 : 6);
  });

  // The cord leaves the button, wanders a little and drops over the corner nearest the visitor.
  const corner = HALF + 0.012;
  const cord = new CatmullRomCurve3([
    new Vector3(0.03, crown + 0.045, 0.02), new Vector3(0.16, crown + 0.02, 0.1), new Vector3(0.42, crown + 0.018, 0.46),
    new Vector3(0.74, crown + 0.018, 0.72), new Vector3(corner - 0.05, crown + 0.012, corner - 0.05), new Vector3(corner, crown - 0.03, corner),
  ]);

  object.add(solid(material.tide, bound('tide')));
  object.add(solid(material.coral, bound('coral')));
  object.add(solid(material.moon, BOOKS.flatMap((b) => pages(b, detail, random).map((part) => shelve(part, b)))));
  object.add(solid(material.ink, [...bound('ink'), wear(skull), wear(place(board, { y: lid }))]));
  object.add(solid(material.brass, [
    ...BOOKS.flatMap((b) => fittings(b, detail).map((part) => shelve(part, b))),
    // Lamp foot, posts and the trim on the cap.
    place(turn([[0.3, 0], [0.62, 0], [0.64, 0.012], [0.635, 0.03], [0.58, 0.042], [0.4, 0.05], [0.33, 0.075], [0.3, 0.12], [0.24, 0.13], [0, 0.13]], round), { y: TOP - 0.004 }),
    ...posts,
    wear(place(new TorusGeometry(0.672, 0.016, detail ? 8 : 5, round), { y: 0.045, rx: Math.PI / 2 })),
    wear(place(trim(HALF * 2 + 0.018, 0.022, HALF * 2 + 0.018, detail), { y: lid })),
    wear(place(turn([[0.12, 0], [0.125, 0.012], [0.11, 0.022], [0.085, 0.026], [0.08, 0.045], [0.055, 0.068], [0, 0.076]], detail ? 28 : 14), { y: crown - 0.004 })),
    wear(new TubeGeometry(cord, detail ? 40 : 18, 0.017, detail ? 8 : 5)),
  ]));

  const lamp = createLamp(undefined, 0.3);
  object.add(solid(lamp.material, [place(turn([
    [0.18, 0], [0.24, 0.02], [0.29, 0.09], [0.3, 0.17], [0.27, 0.26], [0.2, 0.33], [0.1, 0.37], [0, 0.38],
  ], detail ? 32 : 18), { y: TOP + 0.12 })]));

  // Two hinged parts, so the skirt lags behind the cord as it swings.
  const swing = new Group();
  swing.position.set(corner, crown - 0.03, corner).applyEuler(new Euler(CAP.tilt, CAP.yaw, 0));
  swing.position.y += CAP.y;
  swing.add(solid(material.brass, [
    new TubeGeometry(new LineCurve3(new Vector3(0, 0.012, 0), new Vector3(0, -CORD, 0)), 1, 0.017, detail ? 8 : 5),
    place(turn([[0, -0.05], [0.03, -0.045], [0.05, -0.02], [0.054, 0], [0.05, 0.02], [0.03, 0.045], [0, 0.05]], detail ? 18 : 10), { y: -CORD }),
  ]));
  const skirt = new Group();
  skirt.position.y = -CORD;
  skirt.add(solid(material.brass, tassel(detail)));
  swing.add(skirt);
  object.add(swing);

  const update = (time: number, focus: number): void => {
    const lit = MathUtils.smoothstep(focus, 0, 1);
    const sway = 0.07 + lit * 0.05;
    lamp.set(0.26 + Math.sin(time * 0.8) * 0.025 + lit * 0.42);
    swing.rotation.z = Math.sin(time * 1.15) * sway;
    swing.rotation.x = Math.sin(time * 0.86 + 0.7) * sway * 0.5;
    skirt.rotation.z = Math.sin(time * 1.15 - 0.8) * sway * 0.9;
    skirt.rotation.x = Math.sin(time * 0.86 - 0.1) * sway * 0.45;
  };
  update(0, 0);
  return { object, update };
};

export default motacademy;
