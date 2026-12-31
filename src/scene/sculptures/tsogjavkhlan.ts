import {
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Path,
  Quaternion,
  Sphere,
  TorusGeometry,
  Vector3,
} from 'three/webgpu';
import { createLamp, LAMP_COOL, material, merge, place, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

const PHONE = { width: 1.4, height: 3.02, depth: 0.2, y: 1.41 } as const;
/** Front face of the lit screen. Everything on it is measured from here. */
const SCREEN_Z = 0.112;
const CARD = { width: 1.08, height: 0.25, depth: 0.045 } as const;
const ROWS = 5;
const ROW_TOP = 1.76;
const ROW_PITCH = 0.295;
const PANE = { width: 1.42, height: 1.02 } as const;

const rowY = (row: number): number => ROW_TOP - row * ROW_PITCH;

/**
 * Rounded slab facing +z with exact normals. ExtrudeGeometry shades its curved
 * edges in facets, which shows on lacquer this large. Small parts get fewer segments.
 */
function slab(width: number, height: number, depth: number, corner: number, bevel: number, detail: number): BufferGeometry {
  const small = Math.max(width, height) < 1.2;
  const arc = detail ? (small ? 4 : 8) : 3;
  const round = detail ? (small ? 2 : 4) : 1;
  const outline: { x: number; y: number; nx: number; ny: number }[] = [];
  for (let quarter = 0; quarter < 4; quarter += 1) {
    const cx = (width / 2 - corner) * (quarter === 0 || quarter === 3 ? 1 : -1);
    const cy = (height / 2 - corner) * (quarter < 2 ? 1 : -1);
    for (let i = 0; i <= arc; i += 1) {
      const angle = ((quarter + i / arc) * Math.PI) / 2;
      const nx = Math.cos(angle);
      const ny = Math.sin(angle);
      outline.push({ x: cx + nx * corner, y: cy + ny * corner, nx, ny });
    }
  }
  const count = outline.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  // Rings run from the back face, over the edge, to the front face.
  const rings = (round + 1) * 2;
  for (let ring = 0; ring < rings; ring += 1) {
    const front = ring > round;
    const turn = ((ring - (front ? round + 1 : 0)) / round) * (Math.PI / 2);
    const side = front ? Math.cos(turn) : Math.sin(turn);
    const face = front ? Math.sin(turn) : -Math.cos(turn);
    const z = (front ? 1 : -1) * (depth / 2 - bevel) + face * bevel;
    const inset = bevel * (1 - side);
    for (const p of outline) {
      positions.push(p.x - p.nx * inset, p.y - p.ny * inset, z);
      normals.push(p.nx * side, p.ny * side, face);
    }
  }
  for (let ring = 0; ring < rings - 1; ring += 1) {
    for (let i = 0; i < count; i += 1) {
      const a = ring * count + i;
      const b = ring * count + ((i + 1) % count);
      index.push(a, b, a + count, b, b + count, a + count);
    }
  }
  for (const [ring, z] of [[0, -1], [rings - 1, 1]] as const) {
    const centre = positions.length / 3;
    positions.push(0, 0, (z * depth) / 2);
    normals.push(0, 0, z);
    for (let i = 0; i < count; i += 1) {
      const a = ring * count + i;
      const b = ring * count + ((i + 1) % count);
      if (z > 0) index.push(centre, a, b);
      else index.push(centre, b, a);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  return geometry;
}

/** A shape standing `lift` proud of the screen. x and y are its centre, `base` stacks it on another shape. */
function raised(x: number, y: number, width: number, height: number, lift: number, detail: number, base = 0): BufferGeometry {
  const corner = Math.min(0.07, width / 2, height / 2);
  return place(slab(width, height, lift * 2, corner, Math.min(lift * 0.7, corner * 0.6), detail), { x, y, z: SCREEN_Z + base });
}

/** Ring float with a lacquered well in the middle that holds the phone. */
function float(detail: number): { ring: BufferGeometry; bands: BufferGeometry[]; well: BufferGeometry; cords: BufferGeometry[] } {
  const centre = 1.17;
  const thickness = 0.36;
  const y = -0.03;
  const width = 0.34;
  const round = detail ? 72 : 36;
  const sides = detail ? 20 : 12;
  const well = new Path().moveTo(0.86, -0.3).lineTo(0.9, 0.06).quadraticCurveTo(0.9, 0.1, 0.84, 0.1).lineTo(0.8, 0.1);
  well.quadraticCurveTo(0.77, 0.1, 0.76, 0.075).lineTo(0, 0.06);
  const middles = [0, 1, 2, 3].map((quarter) => Math.PI / 4 + (quarter * Math.PI) / 2);
  return {
    ring: place(new TorusGeometry(centre, thickness, sides, round), { rx: Math.PI / 2, y }),
    bands: middles.map((middle) => {
      const strap = new TorusGeometry(centre, thickness + 0.014, sides, detail ? 10 : 5, width);
      return place(place(strap, { rz: middle - width / 2 }), { rx: Math.PI / 2, y });
    }),
    well: new LatheGeometry(well.getPoints(detail ? 5 : 2), round),
    cords: middles.flatMap((middle) =>
      [-1, 1].map((edge) => {
        const angle = middle + edge * (width / 2);
        const hoop = new TorusGeometry(thickness + 0.017, 0.013, detail ? 6 : 4, detail ? 24 : 14);
        return place(hoop, { x: Math.cos(angle) * centre, y, z: Math.sin(angle) * centre, ry: -angle });
      })),
  };
}

/** The web admin: a glass pane in a thin brass frame, with a header, a sidebar and a small chart. */
function adminPane(detail: number): Group {
  const sides = detail ? 10 : 6;
  const reach = 0.08;
  const tile = (x: number, y: number, width: number, height: number): BufferGeometry =>
    place(slab(width, height, 0.03, Math.min(0.03, height / 2), 0.008, detail), { x, y, z: 0.03 });
  const frame = [-1, 1].flatMap((side) => [
    place(new CylinderGeometry(0.012, 0.012, PANE.width - reach * 2, sides), { y: (side * PANE.height) / 2, rz: Math.PI / 2 }),
    place(new CylinderGeometry(0.012, 0.012, PANE.height - reach * 2, sides), { x: (side * PANE.width) / 2 }),
  ]);
  for (let quarter = 0; quarter < 4; quarter += 1) {
    frame.push(place(new TorusGeometry(reach, 0.012, sides, detail ? 8 : 4, Math.PI / 2), {
      x: (quarter === 0 || quarter === 3 ? 1 : -1) * (PANE.width / 2 - reach),
      y: (quarter < 2 ? 1 : -1) * (PANE.height / 2 - reach),
      rz: (quarter * Math.PI) / 2,
    }));
  }
  const group = new Group();
  group.add(
    solid(material.brass, frame),
    solid(material.moon, [
      tile(-0.53, 0, 0.2, 0.84),
      tile(0.13, 0.33, 0.92, 0.16),
      ...[0.2, 0.34, 0.27, 0.42].map((height, i) => tile(-0.23 + i * 0.24, -0.42 + height / 2, 0.16, height)),
    ]),
    solid(material.glass, [slab(PANE.width, PANE.height, 0.03, reach, 0.01, detail)]),
  );
  return group;
}

const matrix = new Matrix4();
const position = new Vector3();
const upright = new Quaternion();
const scale = new Vector3();

const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

const tsogjavkhlan: SculptureFactory = (detail) => {
  const object = new Group();
  const screen = createLamp(LAMP_COOL, 0.1);
  const accent = createLamp();
  const buoy = float(detail);
  const lenses = [2.53, 2.24];

  object.add(
    solid(material.brass, [
      place(slab(PHONE.width, PHONE.height, PHONE.depth - 0.03, 0.23, 0.035, detail), { y: PHONE.y }),
      place(slab(0.05, 0.36, 0.07, 0.02, 0.015, detail), { x: 0.7, y: 2.05 }),
      place(slab(0.05, 0.2, 0.07, 0.02, 0.015, detail), { x: -0.7, y: 2.2 }),
      place(slab(0.05, 0.2, 0.07, 0.02, 0.015, detail), { x: -0.7, y: 1.93 }),
      ...lenses.map((y) => place(new TorusGeometry(0.1, 0.014, detail ? 8 : 5, detail ? 28 : 14), { x: 0.4, y, z: -0.168 })),
      ...buoy.cords,
    ]),
    solid(material.ink, [
      place(slab(PHONE.width - 0.055, PHONE.height - 0.055, PHONE.depth + 0.01, 0.205, 0.02, detail), { y: PHONE.y }),
      place(slab(0.34, 0.66, 0.06, 0.12, 0.02, detail), { x: 0.4, y: 2.385, z: -0.115 }),
      ...lenses.map((y) => place(new CylinderGeometry(0.1, 0.1, 0.05, detail ? 28 : 14), { x: 0.4, y, z: -0.145, rx: Math.PI / 2 })),
      buoy.well,
      raised(0, 0.34, 1.12, 0.21, 0.03, detail),
    ]),
    solid(material.moon, [
      buoy.ring,
      raised(-0.3, 2.62, 0.48, 0.11, 0.022, detail),
      raised(0, 2.21, CARD.width, 0.46, 0.034, detail),
      ...[-0.13, 0.13, 0.39].map((x) => raised(x, 0.34, 0.1, 0.1, 0.02, detail, 0.025)),
    ]),
    solid(material.tide, [
      ...buoy.bands,
      raised(0.46, 2.62, 0.14, 0.14, 0.022, detail),
      // Placeholders that the rows land on, like a list that is still loading.
      ...Array.from({ length: ROWS }, (_, row) => raised(0, rowY(row), CARD.width - 0.04, CARD.height - 0.04, 0.008, detail)),
      raised(-0.14, 2.3, 0.6, 0.07, 0.02, detail, 0.024),
      raised(-0.24, 2.17, 0.4, 0.05, 0.02, detail, 0.024),
    ]),
    solid(screen.material, [place(slab(1.26, 2.86, 0.02, 0.15, 0.006, detail), { y: PHONE.y, z: SCREEN_Z - 0.01 })]),
    solid(accent.material, [
      raised(0.36, 2.21, 0.2, 0.2, 0.024, detail, 0.028),
      raised(-0.39, 0.34, 0.16, 0.1, 0.022, detail, 0.025),
    ]),
  );

  // Rows are modelled with their right edge at the origin, so that scaling x slides them out of the bezel.
  const chip = (x: number, y: number, width: number, height: number): BufferGeometry =>
    place(slab(width, height, 0.03, height / 2, 0.008, detail), { x: x - CARD.width / 2, y, z: CARD.depth / 2 });
  const card = new InstancedMesh(
    merge([place(slab(CARD.width, CARD.height, CARD.depth, 0.075, 0.016, detail), { x: -CARD.width / 2 })]), material.moon, ROWS);
  const chips = new InstancedMesh(
    merge([chip(-0.41, 0, 0.13, 0.13), chip(-0.03, 0.042, 0.5, 0.045), chip(-0.11, -0.042, 0.34, 0.038)]), material.ink, ROWS);
  // Three.js measures instances once, so hand it a sphere that covers every pose.
  const reach = new Sphere(new Vector3(0, rowY((ROWS - 1) / 2), SCREEN_Z), 1.1);
  card.boundingSphere = reach;
  chips.boundingSphere = reach;

  const admin = adminPane(detail);
  object.add(card, chips, admin);

  const update = (time: number, focus: number): void => {
    for (let row = 0; row < ROWS; row += 1) {
      const slide = easeOutCubic(MathUtils.clamp((focus - row * 0.14) / 0.44, 0, 1));
      // A true zero would make the normal matrix singular.
      scale.set(Math.max(0.001, slide), MathUtils.clamp(slide * 1.6, 0.001, 1), Math.max(0.001, slide));
      position.set(CARD.width / 2, rowY(row), SCREEN_Z + 0.006 + 0.02 * slide);
      matrix.compose(position, upright, scale);
      card.setMatrixAt(row, matrix);
      chips.setMatrixAt(row, matrix);
    }
    card.instanceMatrix.needsUpdate = true;
    chips.instanceMatrix.needsUpdate = true;
    admin.position.set(0.86, 2.2 + 0.035 * Math.sin(time * 0.6), -0.72);
    admin.rotation.set(-0.12 + 0.02 * Math.sin(time * 0.5), -0.3, -0.1 + 0.025 * Math.sin(time * 0.45 + 1));
    screen.set(0.1 + 0.01 * Math.sin(time * 0.8) + 0.07 * focus);
    accent.set(0.3 + 0.25 * focus);
  };
  update(0, 0);
  return { object, update };
};

export default tsogjavkhlan;
