import {
  Group,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Path,
  Quaternion,
  Sphere,
  Vector3,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { material, seeded, solid } from '../kit.ts';
import type { SculptureFactory } from '../types.ts';

const CUBE = 0.45;
/** The plus is 6 cubes tall and wide with arms 2 cubes across, 3 layers deep: 60 cubes. */
const REACH = 3;
const LAYERS = 3;
const CENTRE_Y = 1.48;

/** Cells are [column, row, layer]. Everything not listed is moon. */
const CORAL_CELLS = ['4,3,2'];
const TIDE_CELLS = ['2,5,2', '0,2,2', '3,1,2', '1,3,1', '5,3,0', '3,0,1', '3,5,0', '5,2,2', '2,1,0'];

interface Cube {
  readonly mesh: InstancedMesh;
  readonly index: number;
  /** Centre of the cube in the assembled plus, relative to the middle of the plus. */
  readonly home: Vector3;
  readonly distance: number;
  /** Where in the shared timeline this cube starts to move, 0..1. */
  readonly delay: number;
  readonly axis: Vector3;
  readonly tilt: number;
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const one = new Vector3(1, 1, 1);

const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** Low round plinth that carries the plus and gives it a waterline. */
function plinth(detail: number): Group {
  const body = new Path().moveTo(0, -0.44).lineTo(0.9, -0.44).quadraticCurveTo(1.02, -0.44, 1.06, -0.32).lineTo(1.13, 0.02);
  body.quadraticCurveTo(1.14, 0.08, 1.08, 0.09).lineTo(0.98, 0.1).quadraticCurveTo(0.95, 0.1, 0.94, 0.13);
  body.quadraticCurveTo(0.93, 0.16, 0.89, 0.165).lineTo(0, 0.17);
  const trim = new Path().moveTo(1.115, 0).quadraticCurveTo(1.165, 0, 1.165, 0.035).quadraticCurveTo(1.165, 0.075, 1.11, 0.075);
  const group = new Group();
  group.add(
    solid(material.ink, [new LatheGeometry(body.getPoints(detail ? 5 : 3), detail ? 72 : 36)]),
    solid(material.brass, [new LatheGeometry(trim.getPoints(detail ? 5 : 3), detail ? 72 : 36)]),
  );
  return group;
}

const plusmongolia: SculptureFactory = (detail) => {
  const object = new Group();
  object.add(plinth(detail));

  const cells = { moon: [] as Vector3[], tide: [] as Vector3[], coral: [] as Vector3[] };
  for (let column = 0; column < REACH * 2; column += 1) {
    for (let row = 0; row < REACH * 2; row += 1) {
      const inColumn = column === REACH - 1 || column === REACH;
      const inRow = row === REACH - 1 || row === REACH;
      if (!inColumn && !inRow) continue;
      for (let layer = 0; layer < LAYERS; layer += 1) {
        const key = `${column},${row},${layer}`;
        const kind = CORAL_CELLS.includes(key) ? 'coral' : TIDE_CELLS.includes(key) ? 'tide' : 'moon';
        const home = new Vector3(column - REACH + 0.5, row - REACH + 0.5, layer - (LAYERS - 1) / 2);
        cells[kind].push(home.multiplyScalar(CUBE));
      }
    }
  }

  const random = seeded(17);
  const geometry = new RoundedBoxGeometry(CUBE, CUBE, CUBE, detail ? 2 : 1, 0.05);
  const meshes: InstancedMesh[] = [];
  const cubes: Cube[] = [];
  for (const kind of ['moon', 'tide', 'coral'] as const) {
    const mesh = new InstancedMesh(geometry, material[kind], cells[kind].length);
    // Three.js measures instances once, so hand it a sphere that covers every pose.
    mesh.boundingSphere = new Sphere(new Vector3(0, CENTRE_Y, 0), 2.2);
    cells[kind].forEach((home, index) => {
      const distance = home.length();
      const axis = new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      cubes.push({
        mesh, index, home, distance, axis,
        delay: MathUtils.clamp(distance / 1.6 * 0.75 + random() * 0.25, 0, 1),
        tilt: 0.03 + random() * 0.05,
      });
    });
    meshes.push(mesh);
    object.add(mesh);
  }

  const update = (time: number, focus: number): void => {
    for (let i = 0; i < cubes.length; i += 1) {
      const cube = cubes[i];
      if (!cube) continue;
      // Each cube plays its own 40% slice of the focus timeline, the core first and the tips last.
      const apart = 1 - easeInOutCubic(MathUtils.clamp((focus - cube.delay * 0.6) / 0.4, 0, 1));
      const spread = 0.15 + 0.025 * Math.sin(time * 0.8 - cube.distance * 1.2);
      position.copy(cube.home).multiplyScalar(1 + spread * apart);
      position.y += CENTRE_Y;
      rotation.setFromAxisAngle(cube.axis, cube.tilt * apart * Math.sin(time * 0.5 + cube.delay * 9));
      cube.mesh.setMatrixAt(cube.index, matrix.compose(position, rotation, one));
    }
    for (let i = 0; i < meshes.length; i += 1) {
      const mesh = meshes[i];
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  };
  update(0, 0);
  return { object, update };
};

export default plusmongolia;
