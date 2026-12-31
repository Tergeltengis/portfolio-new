import {
  type BufferGeometry, CylinderGeometry, Curve, Group, LatheGeometry, MathUtils, Mesh, QuadraticBezierCurve,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createLamp, LAMP_COOL, material, place, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

const DECK = 0.14;
const RADIUS = 0.62;
const BASE = 0.24;
const TOP = 3.0;
const TURNS = 1.55;
/** Less than half a turn between the strands gives DNA its wide and narrow groove. */
const GROOVE = Math.PI * 0.86;
const STRAND = 0.088;
const RUNGS = 16;
const CORAL = [9, 10];
const RAIL_X = 1.12;
const RING = 0.92;

/** Right-handed helix, like the real molecule. */
class Strand extends Curve<Vector3> {
  private readonly phase: number;

  constructor(phase: number) {
    super();
    this.phase = phase;
  }

  override getPoint(t: number, target = new Vector3()): Vector3 {
    const angle = this.phase + t * TURNS * Math.PI * 2;
    return target.set(Math.sin(angle) * RADIUS, MathUtils.lerp(BASE, TOP, t), Math.cos(angle) * RADIUS);
  }
}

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

const rungAt = (index: number): number => 0.05 + (index / (RUNGS - 1)) * 0.9;

const detecthcc: SculptureFactory = (detail) => {
  const fine = detail === 1;
  const around = fine ? 64 : 32;
  const steps = fine ? 3 : 1;
  const thin = fine ? 10 : 6;

  const strands = [new Strand(0), new Strand(GROOVE)] as const;
  const tubes = strands.map((strand) => new TubeGeometry(strand, fine ? 144 : 72, STRAND, fine ? 11 : 7, false));

  const start = new Vector3();
  const end = new Vector3();
  const middle = new Vector3();
  const halves: Record<'moon' | 'tide' | 'coral', BufferGeometry[]> = { moon: [], tide: [], coral: [] };
  for (let i = 0; i < RUNGS; i += 1) {
    const t = rungAt(i);
    const isCoral = CORAL.includes(i);
    middle.addVectors(strands[0].getPoint(t, start), strands[1].getPoint(t, end)).multiplyScalar(0.5);
    [start, end].forEach((from, side) => {
      // The coral pair stops short of the centre: a broken bond, which is what the scanner is looking for.
      const length = from.distanceTo(middle) - (isCoral ? 0.075 : 0.004);
      const r = isCoral ? 0.064 : 0.05;
      const half = turned([[0, 0], [r, 0], [r, length, 0.024], [0, length]], fine ? 9 : 6, fine ? 2 : 1);
      place(half, {
        x: from.x, y: from.y, z: from.z, rz: -Math.PI / 2, ry: Math.atan2(from.z - middle.z, middle.x - from.x),
      });
      halves[isCoral ? 'coral' : side === 0 ? 'moon' : 'tide'].push(half);
    });
  }

  const finials = strands.map((strand) => {
    const tip = strand.getPoint(1, end);
    return place(new SphereGeometry(STRAND * 1.28, thin * 2, thin), { x: tip.x, y: tip.y, z: tip.z });
  });
  const sockets = strands.map((strand) => {
    const foot = strand.getPoint(0, end);
    return place(turned([[0, 0], [0.17, 0], [0.17, 0.05, 0.02], [0.12, 0.09, 0.02], [0, 0.09]], thin * 2, steps), { x: foot.x, y: BASE - 0.02, z: foot.z });
  });

  const helix = new Group();
  helix.add(
    solid(material.moon, [
      tubes[0]!,
      ...halves.moon,
      turned([[0, DECK - 0.04], [0.86, DECK - 0.04], [0.86, BASE, 0.03], [0, BASE]], around, steps),
    ]),
    solid(material.ink, [tubes[1]!]),
    solid(material.tide, halves.tide),
    solid(material.coral, halves.coral),
    solid(material.brass, [...finials, ...sockets]),
  );

  const studs: BufferGeometry[] = [];
  for (let i = 0; i < 16; i += 1) {
    const angle = ((i + 0.5) / 16) * Math.PI * 2;
    studs.push(place(new SphereGeometry(0.034, thin, fine ? 3 : 2, 0, Math.PI * 2, 0, Math.PI / 2), {
      x: Math.sin(angle) * 1.27, y: DECK, z: Math.cos(angle) * 1.27, sy: 0.7,
    }));
  }
  const rails = [-RAIL_X, RAIL_X].flatMap((x) => [
    place(new CylinderGeometry(0.02, 0.02, 2.66, thin, 1, true), { x, y: DECK + 1.33 }),
    place(turned([[0, 0], [0.1, 0], [0.1, 0.05, 0.02], [0.035, 0.12, 0.03], [0.02, 0.2]], thin * 2, steps), { x, y: DECK - 0.01 }),
    place(new SphereGeometry(0.045, thin, thin), { x, y: DECK + 2.68 }),
  ]);

  const float = [
    solid(material.ink, [turned([
      [0, -0.44], [1.12, -0.44, 0.14], [1.5, -0.1, 0.12], [1.5, 0.07, 0.03], [1.42, DECK, 0.04], [0, DECK],
    ], around, steps)]),
    solid(material.moon, [turned([
      [0.92, DECK - 0.02], [1.06, DECK - 0.02], [1.06, DECK + 0.05, 0.02], [0.92, DECK + 0.05, 0.02], [0.92, DECK - 0.02],
    ], around, steps)]),
    solid(material.brass, [
      turned([[1.46, 0.01], [1.535, 0.01, 0.012], [1.535, 0.055, 0.012], [1.46, 0.055]], around, steps),
      ...studs,
      ...rails,
    ]),
  ];

  const lamp = createLamp(LAMP_COOL, 0.3);
  const scanner = new Group();
  scanner.add(
    new Mesh(place(new TorusGeometry(RING, 0.024, fine ? 8 : 6, fine ? 80 : 48), { rx: Math.PI / 2 }), lamp.material),
    solid(material.brass, [-1, 1].flatMap((side) => [
      place(new RoundedBoxGeometry(0.11, 0.17, 0.12, fine ? 2 : 1, 0.025), { x: side * RAIL_X }),
      place(new RoundedBoxGeometry(0.16, 0.05, 0.07, fine ? 2 : 1, 0.018), { x: side * (RING + 0.07) }),
    ])),
  );

  const object = new Group();
  object.add(helix, ...float, scanner);

  const target = MathUtils.lerp(BASE, TOP, (rungAt(CORAL[0]!) + rungAt(CORAL[1]!)) / 2);

  const update = (time: number, focus: number): void => {
    helix.rotation.y = time * 0.22;
    const sweep = 1.58 + Math.sin(time * 0.42) * 0.98;
    const arrive = MathUtils.smootherstep(focus, 0, 1);
    const y = MathUtils.lerp(sweep, target, arrive);
    scanner.position.y = y;
    const near = Math.max(0, 1 - Math.abs(y - target) / 0.35);
    lamp.set(0.26 + near * 0.2 + arrive * (0.42 + Math.sin(time * 1.6) * 0.06));
  };
  update(0, 0);

  return { object, update };
};

export default detecthcc;
