import { type BufferGeometry, ExtrudeGeometry, Group, type Material, Mesh } from 'three/webgpu';
import { Font, type FontData } from 'three/addons/loaders/FontLoader.js';
import typeface from './letters.json';
import { type SurfaceSample, sampleSurface } from './waves.ts';
import type { Detail } from './types.ts';

const SIZE = 3.1;
const TRACKING = 0.36;
/** Share of each letter under water. Small, or the feet of E and L vanish and the name misreads. */
const DRAFT = 0.012;

interface Letter { mesh: Mesh; x: number; z: number; aloft: number; width: number; sink: number; speed: number; lean: number }

export interface Letters {
  readonly object: Group;
  readonly meshes: readonly Mesh[];
  /** Half the width of the widest row, for framing. */
  readonly halfWidth: number;
  /** On narrow screens the name splits by meaning: "full moon" hangs above, "sea" floats below. */
  arrange(stacked: boolean): void;
  push(mesh: Mesh, strength: number): void;
  update(time: number, dt: number): void;
}

/** The name as twelve standing stones, afloat. Each letter rides the swell on its own. */
export function createLetters(name: string, face: Material, detail: Detail): Letters {
  const font = new Font(typeface as unknown as FontData);
  const object = new Group();
  const cache = new Map<string, BufferGeometry>();
  const surface: SurfaceSample = { height: 0, slopeX: 0, slopeZ: 0 };

  const letters: Letter[] = [...name].map((char, index) => {
    let geometry = cache.get(char);
    if (!geometry) {
      geometry = new ExtrudeGeometry(font.generateShapes(char, SIZE), {
        depth: 0.42, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelOffset: -0.02,
        bevelSegments: detail === 1 ? 4 : 2, curveSegments: detail === 1 ? 10 : 5,
      });
      geometry.computeBoundingBox();
      const box = geometry.boundingBox!;
      geometry.translate(-(box.min.x + box.max.x) / 2, -SIZE * DRAFT, -0.21);
      cache.set(char, geometry);
    }
    const mesh = new Mesh(geometry, face);
    object.add(mesh);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    return { mesh, x: 0, z: 0, aloft: 0, width: box.max.x - box.min.x, sink: 0, speed: 0, lean: (((index * 37) % 11) / 11 - 0.5) * 0.06 };
  });

  let halfWidth = 1;
  const layRow = (row: readonly Letter[], aloft: number): number => {
    const total = row.reduce((sum, l) => sum + l.width, 0) + TRACKING * (row.length - 1);
    let cursor = -total / 2;
    for (const letter of row) {
      letter.x = cursor + letter.width / 2;
      letter.z = Math.sin(letter.x * 1.7) * 0.1;
      letter.aloft = aloft;
      cursor += letter.width + TRACKING;
    }
    return total / 2;
  };

  const byMesh = new Map(letters.map((letter) => [letter.mesh, letter]));
  return {
    object,
    meshes: letters.map((l) => l.mesh),
    get halfWidth() { return halfWidth; },
    arrange(stacked) {
      if (stacked) {
        const half = Math.ceil(letters.length / 2);
        halfWidth = Math.max(layRow(letters.slice(0, half), SIZE * 0.86), layRow(letters.slice(half), 0));
      } else {
        halfWidth = layRow(letters, 0);
      }
    },
    push(mesh, strength) {
      const letter = byMesh.get(mesh);
      if (letter) letter.speed -= strength;
    },
    update(time, dt) {
      for (const letter of letters) {
        letter.speed += (-letter.sink * 22 - letter.speed * 2.6) * dt;
        letter.sink += letter.speed * dt;
        sampleSurface(letter.x, letter.z, time, surface);
        const calm = letter.aloft > 0 ? 0.4 : 1;
        letter.mesh.position.set(letter.x, letter.aloft + surface.height * 1.5 * calm + letter.sink, letter.z);
        letter.mesh.rotation.set(surface.slopeZ * 0.9 + letter.sink * 0.12, letter.lean * 1.5, letter.lean * 0.35 - surface.slopeX * 1.1 * calm);
      }
    },
  };
}
