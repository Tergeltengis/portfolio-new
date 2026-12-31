import {
  type Camera, type RenderTarget,
  BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial, type Node, type Object3D, Vector2, Vector4,
} from 'three/webgpu';
import {
  cameraPosition, cameraViewMatrix, cos, dot, exp, float, length, max, mix, mx_noise_float, normalize, positionLocal,
  positionWorld, pow, reflect, reflector, sin, smoothstep, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { type Atmosphere, rgb } from './atmosphere.ts';
import { skyGradient } from './sky.ts';
import type { Detail } from './types.ts';
import { surfaceNode } from './waves.ts';

const RIPPLES = 6;
const RIPPLE_LIFE = 4.5;

/** Rings that widen with distance: dense water near the camera, cheap water at the horizon. */
function discGeometry(rings: number, sectors: number, inner: number, outer: number): BufferGeometry {
  const positions = new Float32Array((rings + 1) * sectors * 3 + 3);
  const index: number[] = [];
  for (let r = 0; r <= rings; r += 1) {
    const radius = inner * (outer / inner) ** (r / rings);
    for (let s = 0; s < sectors; s += 1) {
      const angle = (s / sectors) * Math.PI * 2;
      const at = (r * sectors + s + 1) * 3;
      positions[at] = Math.cos(angle) * radius;
      positions[at + 2] = Math.sin(angle) * radius;
      const next = (s + 1) % sectors;
      const a = r * sectors + s + 1;
      const b = r * sectors + next + 1;
      if (r === 0) index.push(0, b, a);
      if (r < rings) index.push(a, b, a + sectors, b, b + sectors, a + sectors);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

/** Slope of the small wind ripples: many short sines at irrational angles, bent by slow noise. */
function chopSlope(xz: Node<'vec2'>, time: Node<'float'>, count: number): Node<'vec2'> {
  const bend = mx_noise_float(vec3(xz.mul(0.21), time.mul(0.05))).mul(2.6);
  let slope: Node<'vec2'> = vec2(0);
  for (let i = 0; i < count; i += 1) {
    const angle = i * 2.39996 + 0.4;
    const k = 3.1 * 1.34 ** i;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const phase = xz.x.mul(dx * k).add(xz.y.mul(dz * k)).add(time.mul(Math.sqrt(9.81 * k) * 0.42)).add(bend.mul(1 + i * 0.35));
    slope = slope.add(vec2(dx, dz).mul(cos(phase)).mul(0.085 * 0.93 ** i));
  }
  return slope;
}

export interface Ocean {
  readonly mesh: Mesh;
  /** Orients the mirror plane. Must be in the scene. */
  readonly mirror: Object3D;
  /** The mirror's own camera and target, for preparing what it will draw. */
  reflection(camera: Camera): { readonly camera: Camera; readonly target: RenderTarget };
  follow(x: number, z: number): void;
  ripple(x: number, z: number, strength: number, time: number): void;
}

export function createOcean(air: Atmosphere, detail: Detail): Ocean {
  const centre = uniform(new Vector2());
  const rippleData = Array.from({ length: RIPPLES }, () => new Vector4(0, 0, -100, 0));
  const ripples = uniformArray<'vec4'>(rippleData, 'vec4');
  let nextRipple = 0;

  const material = new MeshBasicNodeMaterial({ fog: false });
  const gridXZ = positionLocal.xz.add(centre);
  const calm = smoothstep(190, 30, length(positionLocal.xz));
  material.positionNode = vec3(gridXZ.x, surfaceNode(gridXZ, air.time).x.mul(calm), gridXZ.y);

  const xz = positionWorld.xz;
  const toEye = cameraPosition.sub(positionWorld);
  const distance = length(toEye);
  const view = toEye.div(distance);

  const swell = surfaceNode(xz, air.time);
  const gust = mx_noise_float(vec3(xz.mul(0.045), air.time.mul(0.03))).mul(0.5).add(0.75);
  const chop = chopSlope(xz, air.time, detail === 1 ? 11 : 6).mul(gust).mul(exp(distance.mul(-0.022)).mul(0.92).add(0.08));

  let ringSlope: Node<'vec2'> = vec2(0);
  for (let i = 0; i < RIPPLES; i += 1) {
    const source = ripples.element(i);
    const age = air.time.sub(source.z);
    const away = xz.sub(source.xy);
    const reach = max(length(away), 0.001);
    const front = reach.sub(age.mul(1.7));
    const envelope = exp(front.mul(front).mul(-2.6)).mul(smoothstep(RIPPLE_LIFE, 0, age)).mul(source.w);
    ringSlope = ringSlope.add(away.div(reach).mul(sin(front.mul(9))).mul(envelope));
  }

  const slope = swell.yz.add(chop).add(ringSlope.mul(0.42));
  const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));

  const mirror = reflector({ resolutionScale: detail === 1 ? 0.6 : 0.35, bounces: false });
  mirror.target.rotateX(-Math.PI / 2);
  // The mirror image follows the swell but only part of the chop, or nearby reflections shatter into islands.
  const mirrorSlope = swell.yz.add(chop.mul(0.42)).add(ringSlope.mul(0.42));
  const tilt = cameraViewMatrix.mul(vec4(mirrorSlope.x.negate(), 0, mirrorSlope.y.negate(), 0)).xy;
  const bendAmount = float(0.3).div(distance.mul(0.16).add(1));
  mirror.uvNode = mirror.uvNode!.add(vec2(tilt.x.negate(), tilt.y.add(tilt.x.abs().mul(0.15))).mul(bendAmount));

  const facing = max(dot(normal, view), 0);
  const fresnel = pow(float(1).sub(facing), 5).mul(0.94).add(0.045);
  const crest = smoothstep(-0.12, 0.2, swell.x).mul(0.6).add(normal.y.oneMinus().mul(2.2));
  const throughMoon = pow(max(dot(view.negate(), air.moonDirection), 0), 5).mul(0.55);
  const body = mix(rgb(air.deep), rgb(air.shallow), crest.mul(0.55).add(throughMoon.mul(crest)));

  const bounced = reflect(view.negate(), normal);
  const alignment = max(dot(bounced, air.moonDirection), 0);
  const glitter = pow(alignment, 1400).mul(6).add(pow(alignment, 190).mul(0.38));
  const lit = mix(body, mirror.rgb, fresnel).add(rgb(air.moonColor).mul(glitter).mul(air.halo.mul(0.7).add(0.35)));

  const flat = normalize(vec3(view.x.negate(), 0.012, view.z.negate()));
  const haze = float(1).sub(exp(pow(distance.mul(0.0085), 1.7).negate()));
  material.colorNode = mix(lit, skyGradient(air, flat), haze);

  const mesh = new Mesh(detail === 1 ? discGeometry(170, 220, 0.25, 700) : discGeometry(80, 110, 0.35, 700), material);
  mesh.frustumCulled = false;

  return {
    mesh, mirror: mirror.target,
    reflection(camera) {
      const view = mirror.reflector.getVirtualCamera(camera);
      return { camera: view, target: mirror.reflector.getRenderTarget(view) };
    },
    follow(x, z) { centre.value.set(x, z); },
    ripple(x, z, strength, time) {
      rippleData[nextRipple]!.set(x, z, time, strength);
      nextRipple = (nextRipple + 1) % RIPPLES;
    },
  };
}
