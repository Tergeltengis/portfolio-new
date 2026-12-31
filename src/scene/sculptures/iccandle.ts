import {
  type BufferGeometry, DynamicDrawUsage, ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, MathUtils, Matrix4,
  Mesh, QuadraticBezierCurve, Shape, Vector2,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLamp, LAMP_COOL, type Lamp, material, merge, place, seeded, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

/** Radius, height and an optional rounding for that corner. */
type Corner = readonly [radius: number, height: number, round?: number];

interface Candle {
  readonly body: 'moon' | 'ink' | 'coral' | 'glass';
  /** Body bottom, body top and wick tip, in world height. */
  readonly low: number;
  readonly high: number;
  readonly tip: number;
}

const CANDLES: readonly Candle[] = [
  { body: 'moon', low: 0.5, high: 0.86, tip: 1.02 },
  { body: 'moon', low: 0.68, high: 1.18, tip: 1.3 },
  { body: 'ink', low: 0.92, high: 1.16, tip: 1.44 },
  { body: 'ink', low: 0.62, high: 0.98, tip: 1.14 },
  { body: 'coral', low: 0.82, high: 1.42, tip: 1.56 },
  { body: 'moon', low: 1.14, high: 1.7, tip: 1.98 },
  { body: 'ink', low: 1.34, high: 1.64, tip: 1.8 },
  { body: 'glass', low: 1.44, high: 2.0, tip: 2.14 },
  { body: 'glass', low: 1.76, high: 2.5, tip: 2.68 },
];
const FIRST_GLASS = 7;
const PITCH = 0.335;
const RADIUS = 0.118;
const DECK = 0.2;
/** Modelled height of the shared glass shell, between the two heights it is stretched to. */
const GLASS_HEIGHT = 0.64;

const columnX = (index: number): number => (index - (CANDLES.length - 1) / 2) * PITCH;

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

/** A flat stadium-like slab with rounded corners, `width` by `depth` outside the bevel. */
function slab(width: number, depth: number, corner: number, bottom: number, top: number, bevel: number, steps: number): BufferGeometry {
  const x = width / 2 - bevel;
  const y = depth / 2 - bevel;
  const r = corner - bevel;
  const shape = new Shape();
  shape.absarc(x - r, y - r, r, 0, Math.PI / 2);
  shape.absarc(r - x, y - r, r, Math.PI / 2, Math.PI);
  shape.absarc(r - x, r - y, r, Math.PI, Math.PI * 1.5);
  shape.absarc(x - r, r - y, r, Math.PI * 1.5, Math.PI * 2);
  const body = new ExtrudeGeometry(shape, {
    depth: top - bottom - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: steps, curveSegments: steps * 2 + 1,
  });
  return toCreasedNormals(place(body, { y: bottom + bevel, rx: -Math.PI / 2 }), 0.7);
}

/** Foot and lower wick. */
function stem(low: number, segments: number, steps: number): BufferGeometry {
  return turned([
    [0, DECK - 0.01], [0.078, DECK - 0.01], [0.078, DECK + 0.02, 0.012], [0.034, DECK + 0.036, 0.014], [0.03, DECK + 0.075, 0.01],
    [0.016, DECK + 0.09, 0.008], [0.016, low - 0.07, 0.012], [0.05, low - 0.045],
  ], segments, steps);
}

/** Drip pan. The candle stands in it at y = 0. */
function pan(segments: number, steps: number): BufferGeometry {
  const rim = RADIUS + 0.03;
  return turned([
    [0, -0.052], [0.05, -0.048, 0.01], [rim, -0.02, 0.012], [rim, 0.012, 0.006], [rim - 0.014, 0.012, 0.005], [rim - 0.02, 0.002], [0, 0.002],
  ], segments, steps);
}

function waxBody(height: number, segments: number, steps: number): BufferGeometry {
  return turned([
    [0, 0], [RADIUS, 0, 0.02], [RADIUS - 0.004, height, 0.018], [RADIUS * 0.62, height - 0.028, 0.022], [0, height - 0.03],
  ], segments, steps);
}

function drip(length: number, segments: number): BufferGeometry {
  return turned([[0, 0], [0.013, 0.004], [0.019, 0.02], [0.013, 0.045], [0.01, length - 0.01], [0, length]], segments, 1);
}

function flame(segments: number, steps: number): BufferGeometry {
  return turned([
    [0, -0.012], [0.03, 0, 0.012], [0.058, 0.055, 0.03], [0.036, 0.125, 0.04], [0.01, 0.19, 0.02], [0, 0.215],
  ], segments, steps);
}

/** Rises past 1 by a few percent, then comes back to rest. */
function settle(t: number): number {
  const back = t - 1;
  return 1 + 2.1 * back * back * back + 1.1 * back * back;
}

const iccandle: SculptureFactory = (detail) => {
  const object = new Group();
  const round = detail ? 28 : 14;
  const thin = detail ? 14 : 7;
  const tiny = detail ? 8 : 5;
  const steps = detail ? 2 : 1;
  /** Corner rounding for the small brass fittings. */
  const chamfer = detail;
  const random = seeded(9);

  const moon: BufferGeometry[] = [];
  const ink: BufferGeometry[] = [slab(3.26, 1.16, 0.44, -0.44, 0.14, 0.07, detail ? 3 : 1)];
  const coral: BufferGeometry[] = [];
  const brass: BufferGeometry[] = [slab(3.3, 1.2, 0.46, 0.055, 0.092, 0.012, detail ? 3 : 1)];
  const bodies = { moon, ink, coral };

  for (let row = -2; row <= 2; row += 1) {
    const length = Math.abs(row) === 2 ? 2.74 : 3.02;
    moon.push(place(new RoundedBoxGeometry(length, 0.09, 0.182, 1, 0.014), { y: DECK - 0.045, z: row * 0.194 }));
  }

  CANDLES.forEach(({ body, low, high, tip }, i) => {
    const x = columnX(i);
    brass.push(place(stem(low, thin, chamfer), { x }), place(pan(detail ? 24 : 14, chamfer), { x, y: low }));
    // The scale along the front of the deck marks every candle.
    brass.push(place(turned([[0, 0], [0.022, 0], [0.022, 0.014, 0.008], [0, 0.018]], tiny, chamfer), { x, y: DECK - 0.002, z: 0.4 }));
    if (body === 'glass') return;
    const height = high - low;
    bodies[body].push(place(waxBody(height, round, steps), { x, y: low }));
    brass.push(place(turned([
      [0, -0.05], [0.012, -0.05], [0.012, tip - high - 0.03, 0.006], [0.032, tip - high - 0.012, 0.008], [0.032, tip - high + 0.004, 0.005], [0, tip - high + 0.006],
    ], tiny, chamfer), { x, y: high }));
    for (let k = 0; k < 3; k += 1) {
      const angle = (k - 1) * 1.9 + random() * 1.1;
      const length = height * (0.2 + random() * 0.38);
      bodies[body].push(place(drip(length, tiny), {
        x: x + Math.sin(angle) * (RADIUS - 0.005), y: high - 0.012 - length, z: Math.cos(angle) * (RADIUS - 0.005),
      }));
    }
  });

  brass.push(place(new RoundedBoxGeometry(2.72, 0.014, 0.012, 1, 0.005), { y: DECK + 0.002, z: 0.4 }));
  // A rail across the deck separates what happened from what is predicted.
  const now = (columnX(FIRST_GLASS - 1) + columnX(FIRST_GLASS)) / 2;
  brass.push(place(new RoundedBoxGeometry(0.022, 0.03, 0.9, 1, 0.008), { x: now, y: DECK + 0.006 }));
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      brass.push(place(turned([
        [0, 0], [0.056, 0], [0.056, 0.016, 0.01], [0.03, 0.03, 0.01], [0.028, 0.085, 0.01], [0.05, 0.1, 0.01], [0.05, 0.122, 0.012], [0, 0.13],
      ], thin, chamfer), { x: end * 1.43, y: DECK - 0.004, z: side * 0.2 }));
    }
  }

  object.add(solid(material.moon, moon), solid(material.ink, ink), solid(material.coral, coral), solid(material.brass, brass));

  const flameGeometry = merge([flame(thin, steps)]);
  const warm: { lamp: Lamp; mesh: Mesh }[] = CANDLES.slice(0, FIRST_GLASS).map(({ tip }, i) => {
    const lamp = createLamp();
    const mesh = new Mesh(flameGeometry, lamp.material);
    mesh.position.set(columnX(i), tip, 0);
    return { lamp, mesh };
  });

  const predicted = CANDLES.slice(FIRST_GLASS);
  const glass = new InstancedMesh(waxBody(GLASS_HEIGHT, round, steps), material.glass, predicted.length);
  // The shells grow after the first frame, which would leave a cached bounding sphere too small.
  glass.frustumCulled = false;
  glass.instanceMatrix.setUsage(DynamicDrawUsage);
  const cool: { lamp: Lamp; mesh: Mesh }[] = predicted.map(({ low, high, tip }, k) => {
    const lamp = createLamp(LAMP_COOL);
    const top = high - low;
    const core = turned([
      [0, 0.002], [0.03, 0.002], [0.03, 0.03, 0.012], [0.02, 0.06, 0.012], [0.016, top - 0.07, 0.02], [0.007, top - 0.03, 0.01], [0.007, tip - low], [0, tip - low],
    ], tiny, chamfer);
    const mesh = new Mesh(merge([core, place(flame(thin, steps), { y: tip - low })]), lamp.material);
    mesh.position.set(columnX(FIRST_GLASS + k), low, 0);
    return { lamp, mesh };
  });
  object.add(glass, ...warm.map(({ mesh }) => mesh), ...cool.map(({ mesh }) => mesh));

  const shell = new Matrix4();
  const update = (time: number, focus: number): void => {
    for (let i = 0; i < warm.length; i += 1) {
      const entry = warm[i];
      if (!entry) continue;
      const start = i * 0.075;
      const lit = MathUtils.smoothstep(focus, start, start + 0.3);
      const breath = Math.sin(time * 1.3 + i * 1.7) * 0.6 + Math.sin(time * 2.1 + i * 2.9) * 0.4;
      entry.lamp.set(0.13 + 0.025 * breath + lit * (0.72 + 0.06 * breath));
      const size = 0.82 + 0.18 * lit;
      entry.mesh.scale.set(size, size * (1 + 0.05 * breath), size);
      entry.mesh.rotation.z = 0.06 * Math.sin(time * 0.8 + i * 0.6);
    }
    for (let k = 0; k < cool.length; k += 1) {
      const entry = cool[k];
      const candle = predicted[k];
      if (!entry || !candle) continue;
      const start = 0.42 + k * 0.14;
      const lit = MathUtils.clamp((focus - start) / (1 - start), 0, 1);
      const breath = Math.sin(time * 0.7 + k * 1.4);
      const grown = 0.6 + 0.4 * settle(lit) + 0.012 * breath;
      entry.mesh.scale.y = grown;
      entry.lamp.set(0.16 + 0.03 * breath + 0.5 * lit);
      shell.makeScale(1, ((candle.high - candle.low) / GLASS_HEIGHT) * grown, 1);
      shell.setPosition(columnX(FIRST_GLASS + k), candle.low, 0);
      glass.setMatrixAt(k, shell);
    }
    glass.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);

  return { object, update };
};

export default iccandle;
