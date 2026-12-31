import { BackSide, Group, Mesh, MeshBasicNodeMaterial, type Node, SphereGeometry } from 'three/webgpu';
import {
  cameraPosition, dot, float, floor, fract, hash, max, mix, mx_fractal_noise_float, mx_noise_float, normalLocal,
  normalView, normalize, positionWorld, positionViewDirection, pow, sin, smoothstep, vec3,
} from 'three/tsl';
import { type Atmosphere, rgb } from './atmosphere.ts';

const RADIUS = 900;
const MOON_DISTANCE = 620;
const MOON_RADIUS = 34;

/** Sky gradient and moon glow for a direction. Shared by the dome and the sea's horizon haze. */
export function skyGradient(air: Atmosphere, direction: Node<'vec3'>): Node<'vec3'> {
  const up = max(direction.y, 0);
  const base = mix(rgb(air.horizon), rgb(air.zenith), smoothstep(0.02, 0.56, pow(up, 0.62)));
  const toMoon = max(dot(direction, air.moonDirection), 0);
  const glow = pow(toMoon, 14).mul(0.16).add(pow(toMoon, 220).mul(0.55)).mul(air.halo);
  return base.add(rgb(air.moonColor).mul(glow));
}

function starField(direction: Node<'vec3'>, time: Node<'float'>): Node<'float'> {
  const cellSpace = direction.mul(150);
  const cell = floor(cellSpace);
  const seed = hash(dot(cell, vec3(1, 157, 113)).add(20000));
  const offset = fract(cellSpace).sub(0.5);
  const point = smoothstep(0.32, 0.0, offset.length());
  const twinkle = sin(time.mul(seed.mul(2).add(0.6)).add(seed.mul(90))).mul(0.3).add(0.7);
  return point.mul(smoothstep(0.986, 1, seed)).mul(twinkle);
}

export interface Sky { readonly object: Group; readonly moon: Mesh; follow(x: number, y: number, z: number): void }

export function createSky(air: Atmosphere): Sky {
  const object = new Group();

  const domeMaterial = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, fog: false });
  const direction = normalize(positionWorld.sub(cameraPosition));
  const drift = vec3(air.time.mul(0.006), 0, 0);
  const cloud = smoothstep(0.08, 0.75, mx_fractal_noise_float(direction.mul(vec3(2.2, 13, 2.2)).add(drift), 4, 2.1, 0.52, 1));
  const lowBand = smoothstep(0.0, 0.05, direction.y).mul(smoothstep(0.42, 0.08, direction.y));
  const clear = skyGradient(air, direction);
  const cloudLight = mix(rgb(air.horizon), rgb(air.moonColor), pow(max(dot(direction, air.moonDirection), 0), 10).mul(0.65));
  const stars = starField(direction, air.time).mul(air.stars).mul(smoothstep(0.02, 0.3, direction.y)).mul(float(1).sub(cloud.mul(lowBand)));
  domeMaterial.colorNode = mix(clear, cloudLight.mul(0.9), cloud.mul(lowBand).mul(0.4)).add(stars.mul(1.6));
  const dome = new Mesh(new SphereGeometry(RADIUS, 48, 32), domeMaterial);
  dome.frustumCulled = false;
  // Drawn after everything solid, so the sea hides most of this costly shader before it runs.
  dome.renderOrder = 2;

  const moonMaterial = new MeshBasicNodeMaterial({ fog: false });
  const surface = normalLocal;
  const seas = smoothstep(-0.12, 0.42, mx_fractal_noise_float(surface.mul(1.55).add(vec3(4.2, 1.7, 0.4)), 5, 2.05, 0.55, 1));
  const craters = mx_noise_float(surface.mul(17)).mul(0.05).add(mx_noise_float(surface.mul(38)).mul(0.035));
  const limb = pow(max(dot(normalView, positionViewDirection), 0), 0.35);
  moonMaterial.colorNode = rgb(air.moonColor).mul(mix(float(1), float(0.62), seas).add(craters)).mul(limb.mul(0.55).add(0.6)).mul(1.45);
  const moon = new Mesh(new SphereGeometry(MOON_RADIUS, 96, 64), moonMaterial);
  moon.frustumCulled = false;
  moon.renderOrder = 1;

  object.add(dome, moon);
  return {
    object, moon,
    follow(x, y, z) {
      dome.position.set(x, y, z);
      moon.position.copy(air.moonDirection.value).multiplyScalar(MOON_DISTANCE);
      moon.position.x += x; moon.position.z += z;
      moon.scale.setScalar(air.moonSize);
    },
  };
}
