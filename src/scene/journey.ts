import { type PerspectiveCamera, Vector3 } from 'three/webgpu';
import { projects } from '../content/projects.ts';

export const featured = projects.filter((p) => p.berth === 'own');
export const fleet = projects.filter((p) => p.berth === 'fleet');
export const fun = projects.filter((p) => p.berth === 'fun');

/** Stops in page order. The DOM sections carry the same numbers in `data-stop`. */
export const STOP = { hero: 0, firstProject: 1, fleet: featured.length + 1, fun: featured.length + 2, about: featured.length + 3, contact: featured.length + 4 } as const;

interface View {
  /** Where the visitor's eye rests. */
  readonly target: Vector3;
  /** Heading of the camera around the target, radians. */
  readonly yaw: number;
  readonly distance: number;
  readonly height: number;
  /** Moon relative to the view axis, degrees: right, up. */
  readonly moon: readonly [number, number];
  /** Subject offset from the middle of the screen, as a fraction of its width and height. */
  readonly shift: readonly [number, number];
}

const YAWS = [0.34, -0.3, 0.26, -0.36, 0.3, -0.24];
const MOONS: readonly (readonly [number, number])[] = [[7, 5.6], [-7, 6.4], [8, 6.2], [-8, 6.6], [7.5, 6.4], [-7, 5.8]];

/** World position of each anchorage. */
export const anchorage = (stop: number): Vector3 => new Vector3(stop * 38, 0, Math.sin(stop * 1.35) * -9);

/** Fleet formation, relative to its anchorage. */
export const FLEET_SCALE = 0.64;
export const formation: readonly (readonly [number, number])[] = [
  [-2.5, 3.2], [0, 3.7], [2.5, 3.2],
  [-1.45, -0.7], [1.45, -0.7],
  [-3.2, -5], [0, -5.4], [3.2, -5],
];

/** The side projects sit side by side, relative to their anchorage. */
export const FUN_SCALE = 0.9;
export const pair: readonly (readonly [number, number])[] = [[-1.55, 0.4], [0.95, -0.2]];

function buildViews(portrait: boolean, heroHalfWidth: number, aspect: number, fov: number): View[] {
  const half = Math.tan((fov * Math.PI) / 360);
  const heroDistance = Math.min(Math.max((heroHalfWidth * (portrait ? 1.12 : 1.16)) / (half * aspect), 9), 34);
  const views: View[] = [{
    target: anchorage(0).add(new Vector3(0, portrait ? 2.6 : 1.35, 0)), yaw: 0, distance: heroDistance, height: portrait ? 0.4 : 0.55,
    moon: portrait ? [1.5, 10.5] : [heroDistance > 14 ? 5 : 6, 7.2], shift: portrait ? [0, 0.1] : [0, 0.05],
  }];
  featured.forEach((_, i) => {
    views.push({
      target: anchorage(i + 1).add(new Vector3(0, 1.2, 0)), yaw: YAWS[i % YAWS.length]!, distance: portrait ? 11.5 : 8.6, height: portrait ? 1.1 : 0.55,
      moon: MOONS[i % MOONS.length]!, shift: portrait ? [0, 0.2] : [0.19, 0],
    });
  });
  views.push(
    { target: anchorage(STOP.fleet).add(new Vector3(0, 0.9, 0)), yaw: -0.1, distance: portrait ? 23 : 19.5, height: portrait ? 5 : 3.3, moon: portrait ? [-3, 9] : [-4.5, 3.4], shift: portrait ? [0, 0.22] : [0.25, -0.04] },
    // Wide for one stop, so the narrower the screen, the further back the camera stands.
    { target: anchorage(STOP.fun).add(new Vector3(0, 1.25, 0)), yaw: 0.12, distance: portrait ? Math.max(7.4 / aspect, 13) : Math.max(17.6 / aspect, 9.8), height: portrait ? 1.6 : 0.8, moon: portrait ? [3, 7] : [6.5, 5.6], shift: portrait ? [0, 0.22] : [0.245, 0] },
    { target: anchorage(STOP.about).add(new Vector3(0, 1.4, 0)), yaw: 0.3, distance: 13, height: 1.5, moon: portrait ? [0, 6] : [5, 3.9], shift: portrait ? [0, 0.22] : [0.2, 0] },
    { target: anchorage(STOP.contact).add(new Vector3(0, 1.5, 0)), yaw: -0.08, distance: portrait ? 13 : 9.5, height: 0.7, moon: portrait ? [3, 7] : [-6, 5.4], shift: portrait ? [0.04, -0.12] : [0.2, -0.02] },
  );
  return views;
}

const smoother = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface Journey {
  resize(width: number, height: number, heroHalfWidth: number): void;
  /** Moves the camera to a point along the route and writes the moon's direction. */
  travel(progress: number, sway: { x: number; y: number }, camera: PerspectiveCamera, moonDirection: Vector3): void;
  readonly target: Vector3;
}

export const isPortrait = (width: number, height: number): boolean => width / height < 0.95;

export function createJourney(): Journey {
  let views: View[] = [];
  let width = 1;
  let height = 1;
  const target = new Vector3();

  return {
    target,
    resize(w, h, heroHalfWidth) {
      width = w; height = h;
      const fov = isPortrait(w, h) ? 40 : 34;
      views = buildViews(isPortrait(w, h), heroHalfWidth, w / h, fov);
    },
    travel(progress, sway, camera, moonDirection) {
      const last = views.length - 1;
      const at = Math.min(Math.max(progress, 0), last);
      const index = Math.min(Math.floor(at), last - 1);
      const a = views[index]!;
      const b = views[index + 1]!;
      const t = smoother(at - index);
      const arc = Math.sin(t * Math.PI);

      target.lerpVectors(a.target, b.target, t);
      const yaw = lerp(a.yaw, b.yaw, t) + sway.x * 0.09;
      const distance = lerp(a.distance, b.distance, t) + arc * 5;
      const lift = lerp(a.height, b.height, t) + arc * 1.6 - sway.y * 0.45;
      camera.fov = isPortrait(width, height) ? 40 : 34;
      camera.aspect = width / height;
      camera.position.set(target.x + Math.sin(yaw) * distance, Math.max(target.y + lift, 0.7), target.z + Math.cos(yaw) * distance);
      camera.lookAt(target);
      camera.setViewOffset(width, height, -lerp(a.shift[0], b.shift[0], t) * width, lerp(a.shift[1], b.shift[1], t) * height, width, height);
      camera.updateMatrixWorld();

      // The moon is placed relative to the resting view, so it frames every stop the same way.
      const heading = lerp(a.yaw, b.yaw, t) - (lerp(a.moon[0], b.moon[0], t) * Math.PI) / 180;
      const elevation = (lerp(a.moon[1], b.moon[1], t) * Math.PI) / 180;
      moonDirection.set(-Math.sin(heading) * Math.cos(elevation), Math.sin(elevation), -Math.cos(heading) * Math.cos(elevation));
    },
  };
}
