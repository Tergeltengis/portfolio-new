import { Color, type Node, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { featured } from './journey.ts';

/** The sky at one moment of the night. */
interface Hour {
  zenith: number; horizon: number; moon: number; deep: number; shallow: number;
  stars: number; halo: number; moonSize: number; fill: number; key: number;
  /** Light from behind the visitor. A full moon rises as the sun sets opposite it, and sets as the sun rises. */
  front: number; frontPower: number;
}

const HOURS = {
  moonrise: { zenith: 0x232a63, horizon: 0xea7f62, moon: 0xffb98a, deep: 0x0c1a33, shallow: 0x3a4a78, stars: 0.25, halo: 1.0, moonSize: 1.7, fill: 0.42, key: 3.2, front: 0xff8f6a, frontPower: 1.25 },
  evening: { zenith: 0x10204a, horizon: 0x6a679f, moon: 0xffe3bd, deep: 0x081a30, shallow: 0x2b4f78, stars: 0.5, halo: 0.75, moonSize: 1.05, fill: 0.7, key: 2.5, front: 0xffc9a0, frontPower: 1.15 },
  midnight: { zenith: 0x06172e, horizon: 0x2a6b85, moon: 0xf6f1e2, deep: 0x04141f, shallow: 0x14566a, stars: 0.9, halo: 0.6, moonSize: 0.9, fill: 0.7, key: 2.6, front: 0xa9dcff, frontPower: 1.0 },
  deep: { zenith: 0x0b1034, horizon: 0x4a55a6, moon: 0xe9ecff, deep: 0x070d28, shallow: 0x28357a, stars: 1.0, halo: 0.6, moonSize: 0.9, fill: 0.75, key: 2.4, front: 0xb9c4ff, frontPower: 1.0 },
  late: { zenith: 0x1b2352, horizon: 0x8069b0, moon: 0xf6ecff, deep: 0x0d1434, shallow: 0x3f4792, stars: 0.75, halo: 0.6, moonSize: 1.0, fill: 0.78, key: 2.3, front: 0xd9c4ff, frontPower: 1.0 },
  predawn: { zenith: 0x2c3570, horizon: 0xc98aa6, moon: 0xffe9dc, deep: 0x141c44, shallow: 0x5a5a96, stars: 0.35, halo: 0.6, moonSize: 1.2, fill: 0.8, key: 2.0, front: 0xffc2b0, frontPower: 0.9 },
  dawn: { zenith: 0x86b4d6, horizon: 0xffdcbd, moon: 0xfffaf0, deep: 0x2f6f88, shallow: 0x8fc4c9, stars: 0, halo: 0.25, moonSize: 1.35, fill: 1.5, key: 2, front: 0xffd3a0, frontPower: 2.6 },
} as const satisfies Record<string, Hour>;

/** One entry per stop: hero, the featured projects spread over the dark hours, the fleet, the side projects, about, contact. */
const DARK = [HOURS.evening, HOURS.midnight, HOURS.deep] as const;
const NIGHT: readonly Hour[] = [
  HOURS.moonrise,
  ...featured.map((_, i) => DARK[Math.floor((i / featured.length) * DARK.length)]!),
  HOURS.deep, HOURS.late, HOURS.predawn, HOURS.dawn,
];

const toLinear = (hour: Hour) => ({
  ...hour,
  zenith: new Color(hour.zenith), horizon: new Color(hour.horizon), moon: new Color(hour.moon),
  deep: new Color(hour.deep), shallow: new Color(hour.shallow), front: new Color(hour.front),
});
const night = NIGHT.map(toLinear);

export function createAtmosphere() {
  return {
    time: uniform(0),
    zenith: uniform(new Color()),
    horizon: uniform(new Color()),
    moonColor: uniform(new Color()),
    moonDirection: uniform(new Vector3(0, 0.1, -1).normalize()),
    deep: uniform(new Color()),
    shallow: uniform(new Color()),
    stars: uniform(0),
    halo: uniform(1),
    /** Read by the CPU side only. */
    moonSize: 1, fill: 1, key: 1, frontPower: 1, front: new Color(),
  };
}
export type Atmosphere = ReturnType<typeof createAtmosphere>;

/** Colour uniforms carry their own node type. The shaders do vector maths on them. */
export const rgb = (value: Node<'color'>): Node<'vec3'> => value as unknown as Node<'vec3'>;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export function setHour(air: Atmosphere, progress: number): void {
  const last = night.length - 1;
  const at = Math.min(Math.max(progress, 0), last);
  const index = Math.min(Math.floor(at), last - 1);
  const from = night[index]!;
  const to = night[index + 1]!;
  const t = at - index;
  air.zenith.value.lerpColors(from.zenith, to.zenith, t);
  air.horizon.value.lerpColors(from.horizon, to.horizon, t);
  air.moonColor.value.lerpColors(from.moon, to.moon, t);
  air.deep.value.lerpColors(from.deep, to.deep, t);
  air.shallow.value.lerpColors(from.shallow, to.shallow, t);
  air.stars.value = mix(from.stars, to.stars, t);
  air.halo.value = mix(from.halo, to.halo, t);
  air.moonSize = mix(from.moonSize, to.moonSize, t);
  air.fill = mix(from.fill, to.fill, t);
  air.key = mix(from.key, to.key, t);
  air.frontPower = mix(from.frontPower, to.frontPower, t);
  air.front.lerpColors(from.front, to.front, t);
}
