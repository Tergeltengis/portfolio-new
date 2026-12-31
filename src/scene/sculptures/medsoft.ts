import {
  type BufferGeometry, CapsuleGeometry, Curve, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, LatheGeometry, MathUtils,
  Matrix4, Mesh, QuadraticBezierCurve, Sphere, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three/webgpu';
import { createLamp, LAMP_COOL, material, place, seeded, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

/** Capsule coordinates: y = 0 is the seam between the two halves. */
const SEAM_HEIGHT = 1.08;
const LEAN = -0.16;
const SHELL = 0.68;
const GLASS = 0.655;
const LOWER = 0.8;
const UPPER = 0.82;
const FLOOR = 0.07;
const TRACE = 1.5;
const RING_TILT = 0.42;
const BEATS = 3;
/** Beads of each colour. OUTER of all of them rest in a wide ring, the others closer in. */
const BEADS = 10;
const OUTER = 14;
const BEAD = 0.076;

/** One heartbeat: how far the trace rises at an offset (in radians) from the main spike. */
function heartbeat(offset: number): number {
  const bump = (centre: number, width: number, height: number): number =>
    height * Math.exp(-(((offset - centre) / width) ** 2));
  return bump(-0.34, 0.08, 0.07) + bump(-0.108, 0.042, -0.09) + bump(0, 0.052, 0.54) + bump(0.115, 0.045, -0.15) + bump(0.4, 0.1, 0.11);
}

/** A closed loop around the capsule with evenly spaced heartbeats, the first facing the visitor. */
class Trace extends Curve<Vector3> {
  override getPoint(t: number, target = new Vector3()): Vector3 {
    const spacing = (Math.PI * 2) / BEATS;
    const angle = t * Math.PI * 2;
    const offset = MathUtils.euclideanModulo(angle + spacing / 2, spacing) - spacing / 2;
    return target.set(Math.sin(angle) * TRACE, heartbeat(offset), Math.cos(angle) * TRACE);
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

/** Half a capsule: a straight wall from the seam that closes in a dome. `side` is 1 for up, -1 for down. */
function halfCapsule(radius: number, wall: number, side: 1 | -1, around: number, arcs: number): LatheGeometry {
  const points = [new Vector2(radius, 0), new Vector2(radius, side * wall * 0.96)];
  for (let i = 0; i <= arcs; i += 1) {
    const angle = (i / arcs) * (Math.PI / 2);
    points.push(new Vector2(radius * Math.cos(angle), side * (wall + radius * Math.sin(angle))));
  }
  return new LatheGeometry(side === 1 ? points : points.reverse(), around);
}

interface Bead {
  readonly angle: number;
  readonly restRadius: number;

  readonly radius: number;
  readonly y: number;
  readonly twist: number;
  readonly phase: number;
}

const matrix = new Matrix4();

const medsoft: SculptureFactory = (detail) => {
  const fine = detail === 1;
  const around = fine ? 64 : 36;
  const steps = fine ? 3 : 1;
  const thin = fine ? 16 : 10;

  const capsule = new Group();
  capsule.position.y = SEAM_HEIGHT;
  capsule.rotation.z = LEAN;

  const rib = (y: number): BufferGeometry =>
    place(new TorusGeometry(SHELL, 0.02, fine ? 7 : 5, around), { y, rx: Math.PI / 2 });

  const pivots = [-1, 1].flatMap((side) => [
    place(new CylinderGeometry(0.026, 0.026, TRACE - SHELL - 0.04, thin, 1, true), { x: side * (SHELL + TRACE) / 2, rz: Math.PI / 2 }),
    place(turned([[0.085, 0], [0.085, 0.07, 0.02], [0.04, 0.13, 0.02], [0, 0.13]], thin, steps), {
      x: side * SHELL, rz: -side * Math.PI / 2,
    }),
    place(turned([[0, 0], [0.062, 0, 0.018], [0.062, 0.12, 0.018], [0, 0.12]], thin, steps), {
      x: side * (TRACE - 0.09), rz: -side * Math.PI / 2,
    }),
  ]);

  const core = createLamp();
  capsule.add(
    solid(material.ink, [halfCapsule(SHELL, LOWER, -1, around, fine ? 14 : 10)]),
    solid(material.moon, [
      rib(-0.3),
      rib(-0.4),
      turned([[GLASS - 0.02, FLOOR], [0, FLOOR]], around, steps),
    ]),
    solid(material.brass, [
      turned([
        [SHELL, -0.075], [SHELL + 0.05, -0.075, 0.02], [SHELL + 0.05, 0.03, 0.02], [SHELL + 0.01, 0.085, 0.02], [GLASS - 0.02, 0.085], [GLASS - 0.02, 0.04],
      ], around, steps),
      turned([[0.17, FLOOR - 0.01], [0.17, FLOOR + 0.05, 0.02], [0.05, FLOOR + 0.1, 0.03], [0.05, FLOOR + 0.22, 0.03], [0.135, FLOOR + 0.3, 0.02], [0.135, FLOOR + 0.36, 0.015], [0, FLOOR + 0.36]], thin, steps),
      ...pivots,
    ]),
    new Mesh(place(new CapsuleGeometry(0.115, 0.36, fine ? 7 : 4, thin), { y: FLOOR + 0.58 }), core.material),
  );

  capsule.add(new Mesh(halfCapsule(GLASS, UPPER, 1, around, fine ? 14 : 10), material.glass));

  // This seed keeps the beads clear of each other both at rest and while they swirl.
  const random = seeded(3148);
  const beads: Bead[] = [];
  // The beads move, so culling must use everywhere they can be, not where they start.
  const reach = new Sphere(new Vector3(0, 0.7, 0), 1);
  const beadMeshes = [material.moon, material.tide].map((shared, kind) => {
    const mesh = new InstancedMesh(new SphereGeometry(BEAD, fine ? 12 : 8, fine ? 8 : 6), shared, BEADS);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.boundingSphere = reach;
    for (let index = 0; index < BEADS; index += 1) {
      const order = index * 2 + kind;
      const outer = order < OUTER;
      const share = ((order * 7) % (BEADS * 2)) / (BEADS * 2 - 1);
      beads.push({
        angle: (outer ? order / OUTER : (order - OUTER) / (BEADS * 2 - OUTER)) * Math.PI * 2 + random() * 0.12,
        restRadius: outer ? 0.53 : 0.32,
        radius: 0.31 + random() * 0.14,
        y: 0.27 + share * 0.86,
        twist: 0.8 + share * 1.4,
        phase: random() * Math.PI * 2,
      });
    }
    return mesh;
  });
  capsule.add(...beadMeshes);

  const trace = new Trace();
  trace.arcLengthDivisions = 720;

  const samples = trace.getSpacedPoints(480);
  const pulse = createLamp(LAMP_COOL, 0.2);
  const spark = new Mesh(new SphereGeometry(0.068, thin, thin / 2), pulse.material);
  const ring = new Group();
  ring.add(
    new Mesh(place(new TorusGeometry(TRACE - 0.055, 0.045, fine ? 8 : 6, fine ? 96 : 48), { rx: Math.PI / 2, sz: 0.45 }), material.brass),
    new Mesh(new TubeGeometry(trace, fine ? 340 : 200, 0.03, fine ? 8 : 5, true), material.moon),
    spark,
  );
  capsule.add(ring);

  const object = new Group();
  object.add(capsule);

  const update = (time: number, focus: number): void => {
    const rise = MathUtils.smootherstep(focus, 0, 1);
    capsule.rotation.z = LEAN + Math.sin(time * 0.5) * 0.02;
    capsule.rotation.x = Math.sin(time * 0.37 + 1) * 0.02;
    // The ring hangs on the two side pivots, so it can only rock about the x axis.
    ring.rotation.x = RING_TILT + Math.sin(time * 0.33) * 0.05;

    for (let i = 0; i < beads.length; i += 1) {
      const bead = beads[i]!;
      const angle = bead.angle + time * 0.16 + rise * bead.twist;
      const radius = MathUtils.lerp(bead.restRadius, bead.radius, rise);
      const y = MathUtils.lerp(FLOOR + BEAD, bead.y + Math.sin(time * 0.6 + bead.phase) * 0.05, rise);
      matrix.makeTranslation(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
      beadMeshes[i < BEADS ? 0 : 1]!.setMatrixAt(i % BEADS, matrix);
    }
    beadMeshes[0]!.instanceMatrix.needsUpdate = true;
    beadMeshes[1]!.instanceMatrix.needsUpdate = true;

    const travel = ((time * 0.13) % 1) * (samples.length - 1);
    const step = Math.min(Math.floor(travel), samples.length - 2);
    spark.position.lerpVectors(samples[step]!, samples[step + 1]!, travel - step);
    spark.scale.setScalar(MathUtils.lerp(0.62, 1.15, rise));
    pulse.set(MathUtils.lerp(0.12, 1, rise));
    core.set(0.4 + rise * 0.22 + Math.sin(time * 0.9) * 0.05);
  };
  update(0, 0);

  return { object, update };
};

export default medsoft;
