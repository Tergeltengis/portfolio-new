import {
  type BufferGeometry,
  Euler,
  Matrix4,
  type Material,
  Mesh,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Every sculpture is cut from the same small set of materials, so fourteen
 * unrelated projects read as one collection. Instances are shared: never mutate them.
 */
export const material = {
  /** Unglazed ivory, the colour of the moon. The default body material. */
  moon: new MeshStandardNodeMaterial({ color: 0xe6ddca, roughness: 0.72, metalness: 0 }),
  /** Deep blue-black lacquer. */
  ink: new MeshPhysicalNodeMaterial({ color: 0x14243a, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.18 }),
  /** Warm brushed brass for fittings and edges. */
  brass: new MeshStandardNodeMaterial({ color: 0xd3a24c, roughness: 0.3, metalness: 1 }),
  /** Coral enamel. The accent: one element per sculpture at most. */
  coral: new MeshPhysicalNodeMaterial({ color: 0xe8593a, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
  /** Sea-glass green, matte. */
  tide: new MeshStandardNodeMaterial({ color: 0x4f9c98, roughness: 0.6, metalness: 0 }),
  /** Clear glass. Alpha-blended because true transmission costs an extra scene pass. */
  glass: new MeshPhysicalNodeMaterial({
    color: 0xbfe3e6, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.28, depthWrite: false,
    clearcoat: 1, clearcoatRoughness: 0.05,
  }),
} satisfies Record<string, Material>;

export const LAMP_WARM = 0xffb65c;
export const LAMP_COOL = 0x8fe6ff;

export interface Lamp {
  readonly material: MeshStandardNodeMaterial;
  /** 0 = off, 1 = fully lit. Values above ~0.5 pick up the bloom pass. */
  set(level: number): void;
}

/** A light source you can animate. Each call returns its own material. */
export function createLamp(color: number = LAMP_WARM, level = 0.4): Lamp {
  const lit = new MeshStandardNodeMaterial({ color: 0x1a1712, emissive: color, roughness: 0.6 });
  const set = (value: number): void => {
    lit.emissiveIntensity = Math.max(0, value) * 4;
  };
  set(level);
  return { material: lit, set };
}

export interface Placement {
  x?: number; y?: number; z?: number;
  rx?: number; ry?: number; rz?: number;
  sx?: number; sy?: number; sz?: number;
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const euler = new Euler();
const scale = new Vector3();

/** Bakes a transform into a geometry and returns it, for use with `merge`. */
export function place(geometry: BufferGeometry, p: Placement): BufferGeometry {
  position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
  rotation.setFromEuler(euler.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0));
  scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
  return geometry.applyMatrix4(matrix.compose(position, rotation, scale));
}

/** Joins static parts that share a material into one draw call. Consumes its inputs. */
export function merge(parts: readonly BufferGeometry[]): BufferGeometry {
  const clean = parts.map((part) => {
    const flat = part.index ? part.toNonIndexed() : part.clone();
    for (const name of Object.keys(flat.attributes)) {
      if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
    }
    part.dispose();
    return flat;
  });
  const joined = mergeGeometries(clean, false);
  if (!joined) throw new Error('merge: parts have incompatible attributes');
  for (const part of clean) part.dispose();
  return joined;
}

/** Shorthand for a mesh built from parts that share one material. */
export function solid(shared: Material, parts: readonly BufferGeometry[]): Mesh {
  return new Mesh(merge(parts), shared);
}

/** Small seeded generator, so the scene is identical on every visit. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
