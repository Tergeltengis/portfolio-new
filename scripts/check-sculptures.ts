/** Checks that sculptures respect the shared contract: size, budget, finite geometry, clean updates. */
import { Box3, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three/webgpu';
import { material as kit } from '../src/scene/kit.ts';
import type { Detail, SculptureFactory } from '../src/scene/types.ts';
import { projects } from '../src/content/projects.ts';
import { copy } from '../src/content/copy.ts';
import { fleet, formation, fun, pair } from '../src/scene/journey.ts';
import typeface from '../src/scene/letters.json' with { type: 'json' };

const LIMIT = { halfWidth: 1.7, bottom: -0.9, top: 3.5, minHeight: 1.2, drawCalls: 14, triangles: [10_000, 25_000] } as const;
const shared = new Set<Material>(Object.values(kit));
const ids = process.argv.length > 2 ? process.argv.slice(2) : projects.map((p) => p.id);

function bounds(object: Object3D): Box3 {
  object.updateMatrixWorld(true);
  return new Box3().setFromObject(object, true);
}

function boxProblems(box: Box3, when: string): string[] {
  const values = [...box.min.toArray(), ...box.max.toArray()];
  if (values.some((v) => !Number.isFinite(v))) return [`${when}: bounds are not finite`];
  const out: string[] = [];
  const wide = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z);
  if (wide > LIMIT.halfWidth) out.push(`${when}: reaches ${wide.toFixed(2)} from the centre, limit ${LIMIT.halfWidth}`);
  if (box.min.y < LIMIT.bottom) out.push(`${when}: goes down to ${box.min.y.toFixed(2)}, limit ${LIMIT.bottom}`);
  if (box.max.y > LIMIT.top) out.push(`${when}: goes up to ${box.max.y.toFixed(2)}, limit ${LIMIT.top}`);
  if (box.min.y > 0) out.push(`${when}: hovers above the waterline`);
  return out;
}

async function check(id: string, detail: Detail): Promise<string[]> {
  const loaded = (await import(`../src/scene/sculptures/${id}.ts`)) as { default?: SculptureFactory };
  if (typeof loaded.default !== 'function') return ['no default export'];
  const sculpture = loaded.default(detail);
  const problems = boxProblems(bounds(sculpture.object), 'at rest');
  let triangles = 0;
  let drawCalls = 0;
  sculpture.object.traverse((node) => {
    const mesh = node as Mesh & { isInstancedMesh?: boolean; count?: number };
    if ((node as { isLight?: boolean }).isLight) problems.push('contains a light');
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry as BufferGeometry;
    const vertices = geometry.index ? geometry.index.count : (geometry.attributes['position']?.count ?? 0);
    triangles += (vertices / 3) * (mesh.isInstancedMesh ? (mesh.count ?? 1) : 1);
    drawCalls += 1;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const emits = (m as { emissive?: { getHex(): number } }).emissive?.getHex() ?? 0;
      if (!shared.has(m) && emits === 0) problems.push('uses a material outside the kit');
    }
  });
  if (triangles > LIMIT.triangles[detail]) problems.push(`${Math.round(triangles)} triangles, limit ${LIMIT.triangles[detail]}`);
  if (drawCalls > LIMIT.drawCalls) problems.push(`${drawCalls} draw calls, limit ${LIMIT.drawCalls}`);
  const height = bounds(sculpture.object).max.y;
  if (height < LIMIT.minHeight) problems.push(`only ${height.toFixed(2)} tall above water, minimum ${LIMIT.minHeight}`);
  if (sculpture.update) {
    for (let step = 0; step <= 40; step += 1) {
      sculpture.update(step * 0.37, (step % 11) / 10);
      const found = boxProblems(bounds(sculpture.object), `at t=${(step * 0.37).toFixed(1)}`);
      if (found.length > 0) { problems.push(...found); break; }
    }
  }
  if (problems.length === 0) console.log(`ok    ${id} detail ${detail}: ${Math.round(triangles)} triangles, ${drawCalls} draws, ${height.toFixed(2)} tall`);
  return problems;
}

let failed = 0;
const fail = (message: string): void => { console.error(`FAIL  ${message}`); failed += 1; };
if (fleet.length > formation.length) fail(`${fleet.length} fleet projects but ${formation.length} berths in \`formation\` (src/scene/journey.ts)`);
if (fun.length > pair.length) fail(`${fun.length} side projects but ${pair.length} berths in \`pair\` (src/scene/journey.ts)`);
for (const { name } of Object.values(copy)) {
  const missing = [...new Set(name.upper)].filter((char) => !(char in typeface.glyphs));
  if (missing.length > 0) fail(`no 3D letters for ${missing.join(' ')}: run npm run build:letters`);
}
for (const id of ids) {
  for (const detail of [1, 0] as const) {
    const problems = await check(id, detail).catch((error: unknown) => [String(error)]);
    for (const problem of new Set(problems)) console.error(`FAIL  ${id} detail ${detail}: ${problem}`);
    failed += problems.length;
  }
}
if (failed > 0) process.exitCode = 1;
