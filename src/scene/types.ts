import type { Group } from 'three/webgpu';

/** 1 = desktop geometry, 0 = reduced geometry for phones and the WebGL 2 fallback. */
export type Detail = 0 | 1;

export interface Sculpture {
  /** Origin is the waterline: y = 0 is the sea surface, +z faces the visitor. */
  readonly object: Group;
  /**
   * Runs every frame while the sculpture is on screen. Must not allocate.
   * @param time  seconds since start
   * @param focus 0..1, eased. 1 when this project is the one being read.
   */
  update?(time: number, focus: number): void;
}

export type SculptureFactory = (detail: Detail) => Sculpture;
