import { AdditiveBlending, Sprite, SpriteNodeMaterial, Vector2, type WebGPURenderer } from 'three/webgpu';
import {
  Fn, color, exp, hash, instanceIndex, instancedArray, length, max, mix, mod, smoothstep, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import type { Atmosphere } from './atmosphere.ts';
import type { Detail } from './types.ts';
import { surfaceNode } from './waves.ts';

const PATCH = 26;

/**
 * Bioluminescence. A compute pass keeps one glowing speck per invocation: specks light up
 * where the pointer stirs the water, are dragged along with it, then fade and drift home.
 */
export function createPlankton(air: Atmosphere, detail: Detail) {
  const count = detail === 1 ? 22000 : 5000;
  /** xy = drift from home, z = glow */
  const state = instancedArray(count, 'vec3');
  const pointer = uniform(new Vector2(0, 0));
  const velocity = uniform(new Vector2(0, 0));
  const centre = uniform(new Vector2(0, 0));
  const step = uniform(0.016);
  const strength = uniform(0);

  const home = vec2(hash(instanceIndex), hash(instanceIndex.add(917))).mul(PATCH);
  const wrapped = mod(home.sub(centre).add(PATCH / 2), PATCH).sub(PATCH / 2).add(centre);

  const stir = Fn(() => {
    const speck = state.element(instanceIndex);
    const at = wrapped.add(speck.xy);
    const reach = smoothstep(1.5, 0, length(at.sub(pointer))).mul(strength);
    const push = velocity.mul(reach).mul(hash(instanceIndex.add(31)).add(0.35));
    const drift = speck.xy.add(push.mul(step)).mul(exp(step.mul(-0.7)));
    const glow = max(speck.z.mul(exp(step.mul(-0.6))), reach.mul(hash(instanceIndex.add(71)).mul(0.8).add(0.2)));
    speck.assign(vec3(drift, glow));
  })().compute(count);

  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  const speck = state.toAttribute();
  const at = wrapped.add(speck.xy);
  material.positionNode = vec3(at.x, surfaceNode(at, air.time).x.add(0.025), at.y);
  material.scaleNode = speck.z.mul(hash(instanceIndex.add(5)).mul(0.075).add(0.026));
  const disc = smoothstep(0.5, 0.05, length(uv().sub(0.5)));
  material.colorNode = vec4(mix(color(0x2fd6c8), color(0xd8fff4), speck.z).mul(speck.z.mul(2.4)), disc);

  const object = new Sprite(material);
  object.count = count;
  object.frustumCulled = false;

  return {
    object,
    update(renderer: WebGPURenderer, dt: number, x: number, z: number, vx: number, vz: number, power: number) {
      step.value = dt;
      pointer.value.set(x, z);
      velocity.value.set(vx, vz);
      strength.value = power;
      renderer.compute(stir);
    },
    follow(x: number, z: number) { centre.value.set(x, z); },
  };
}
