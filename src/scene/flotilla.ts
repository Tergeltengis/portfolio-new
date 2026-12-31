import { Group } from 'three/webgpu';
import type { ProjectId } from '../content/projects.ts';
import { FLEET_SCALE, FUN_SCALE, STOP, anchorage, featured, fleet, formation, fun, pair } from './journey.ts';
import type { Detail, Sculpture, SculptureFactory } from './types.ts';
import { type SurfaceSample, sampleSurface } from './waves.ts';

const loaders = import.meta.glob<{ default: SculptureFactory }>('./sculptures/[a-z]*.ts');

/** Objects that read better off-axis. The rowing boat is all bow when it points at the visitor. */
const HEADING: Partial<Record<ProjectId, number>> = { rideshare: 0.6 };

interface Moored {
  readonly id: ProjectId;
  readonly stop: number;
  readonly x: number; readonly z: number;
  readonly scale: number;
  readonly root: Group;
  readonly turntable: Group;
  readonly heading: number;
  /** Focus while nothing is pointed at. Below 1 it shares its stop, and pointing at one dims the others. */
  readonly idle: number;
  sculpture: Sculpture | null;
  focus: number;
  spin: number;
  spinSpeed: number;
}

export interface Flotilla {
  readonly object: Group;
  /** Builds every sculpture, nearest to the given stop first, yielding between them. Stops early when aborted. */
  load(from: number, signal: AbortSignal, onEach: (root: Group) => Promise<void>): Promise<void>;
  highlight(id: string | null): void;
  /** Turns whatever the visitor is looking at. */
  spin(amount: number, progress: number): void;
  update(time: number, dt: number, progress: number): void;
}

export function createFlotilla(detail: Detail): Flotilla {
  const object = new Group();
  const surface: SurfaceSample = { height: 0, slopeX: 0, slopeZ: 0 };
  let highlighted: string | null = null;
  /** Where the highlighted one is moored. Only its neighbours step back. */
  let pointedStop: number | null = null;

  const moor = (id: ProjectId, stop: number, x: number, z: number, scale: number, heading: number, idle: number): Moored => {
    const root = new Group();
    const turntable = new Group();
    root.add(turntable);
    root.scale.setScalar(scale);
    root.visible = false;
    object.add(root);
    return { id, stop, x, z, scale, root, turntable, heading, idle, sculpture: null, focus: 0, spin: 0, spinSpeed: 0 };
  };

  const moored: Moored[] = [
    ...featured.map((project, i) => {
      const at = anchorage(i + 1);
      return moor(project.id, i + 1, at.x, at.z, 1, 0.12 * (i % 2 === 0 ? 1 : -1), 1);
    }),
    ...fleet.map((project, i) => {
      const at = anchorage(STOP.fleet);
      const [dx, dz] = formation[i % formation.length]!;
      return moor(project.id, STOP.fleet, at.x + dx, at.z + dz, FLEET_SCALE, (HEADING[project.id] ?? 0) - dx * 0.045 - 0.1, 0.25);
    }),
    ...fun.map((project, i) => {
      const at = anchorage(STOP.fun);
      const [dx, dz] = pair[i % pair.length]!;
      return moor(project.id, STOP.fun, at.x + dx, at.z + dz, FUN_SCALE, 0.1, 0.6);
    }),
  ];

  return {
    object,
    async load(from, signal, onEach) {
      const byDistance = [...moored].sort((a, b) => Math.abs(a.stop - from) - Math.abs(b.stop - from));
      for (const boat of byDistance) {
        const load = loaders[`./sculptures/${boat.id}.ts`];
        if (!load) continue;
        try {
          const { default: build } = await load();
          if (signal.aborted) return;
          const sculpture = build(detail);
          boat.turntable.add(sculpture.object);
          await onEach(boat.root);
          // Set last: from here on update() shows it.
          boat.sculpture = sculpture;
        } catch (error) {
          if (signal.aborted) return;
          // One broken sculpture must not sink the page. Its text is still there.
          console.error(`Sculpture "${boat.id}" failed to load`, error);
        }
      }
    },
    highlight(id) {
      highlighted = id;
      pointedStop = moored.find((boat) => boat.id === id)?.stop ?? null;
    },
    spin(amount, progress) {
      const stop = Math.round(progress);
      for (const boat of moored) {
        if (boat.stop !== stop) continue;
        if (stop === pointedStop && boat.id !== highlighted) continue;
        boat.spinSpeed += amount;
      }
    },
    update(time, dt, progress) {
      for (const boat of moored) {
        const away = Math.abs(progress - boat.stop);
        boat.root.visible = boat.sculpture !== null && away < 1.35;
        if (!boat.root.visible) continue;

        const here = Math.min(Math.max(1.25 - away * 2.2, 0), 1);
        const wanted = here * (boat.stop !== pointedStop ? boat.idle : boat.id === highlighted ? 1 : 0);
        boat.focus += (wanted - boat.focus) * Math.min(dt * 2.4, 1);
        boat.spinSpeed *= Math.exp(-dt * 2.2);
        boat.spin += boat.spinSpeed * dt;

        sampleSurface(boat.x, boat.z, time, surface);
        // Among neighbours, the one being pointed at rises and grows a little so it is easy to find.
        const raised = Math.max(boat.focus - boat.idle, 0);
        boat.root.scale.setScalar(boat.scale * (1 + raised * 0.22));
        boat.root.position.set(boat.x, surface.height + raised * 0.3, boat.z);
        boat.root.rotation.set(surface.slopeZ * 0.8, 0, -surface.slopeX * 0.8);
        boat.turntable.rotation.y = boat.heading + boat.spin + Math.sin(time * 0.22 + boat.stop) * 0.1;
        boat.sculpture!.update?.(time, boat.focus);
      }
    },
  };
}
