import {
  type Camera, type Object3D, type RenderTarget,
  ACESFilmicToneMapping, BackSide, DirectionalLight, HemisphereLight, Mesh, MeshBasicNodeMaterial, PMREMGenerator,
  PerspectiveCamera, Plane, Raycaster, RenderPipeline, Scene, SphereGeometry, Vector2, Vector3, WebGPURenderer,
} from 'three/webgpu';
import { densityFogFactor, fog, mix, normalLocal, pass, smoothstep, uniform, vec3 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { createAtmosphere, rgb, setHour } from './atmosphere.ts';
import { createFlotilla } from './flotilla.ts';
import { STOP, createJourney, isPortrait } from './journey.ts';
import { material } from './kit.ts';
import { createBottle } from './bottle.ts';
import { createLanterns } from './lanterns.ts';
import { createLetters } from './letters.ts';
import { createOcean } from './ocean.ts';
import { createPlankton } from './plankton.ts';
import { createSky } from './sky.ts';
import type { Detail } from './types.ts';

export interface SeaOptions {
  readonly name: string;
  readonly reducedMotion: boolean;
  /** For devices the full scene is too much for: WebGL 2, without glow, plankton or smoothed edges. */
  readonly light: boolean;
  /** Testing aid: run the WebGL 2 backend even where WebGPU exists. */
  readonly forceWebGL: boolean;
  /** Stop the page is at when the scene starts. */
  readonly start: number;
  /** Aborting it stops the scene and frees its GPU memory at once. */
  readonly signal: AbortSignal;
  /** The GPU went away: a driver reset, or a phone reclaiming it. The scene has already stopped. */
  onLost(why: string): void;
}

export interface Sea {
  readonly backend: 'WebGPU' | 'WebGL 2';
  /** Where the page is along the route, in stops. */
  setProgress(progress: number): void;
  highlight(id: string | null): void;
  /** Sets the big letters to another spelling of the name. */
  rename(name: string): void;
  /** Freezes the water and everything on it. Scrolling and turning objects still work. */
  pause(on: boolean): void;
  /** Resolves once every sculpture has been built. */
  readonly ready: Promise<void>;
  /** Runs frames back to back without waiting for the display. Returns the mean cost of one in ms. For tests. */
  settle(frames: number): Promise<number>;
}

const isPhone = (): boolean => matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 820;
/** Safari, and every browser on iOS. Chrome there calls itself CriOS. */
const isWebKit = (): boolean => /AppleWebKit\//.test(navigator.userAgent) && !/Chrom(e|ium)\//.test(navigator.userAgent);

/** Soft studio light for the metals and lacquers: cool sky above, warm glow at the horizon, one bright panel. */
function studio(renderer: WebGPURenderer) {
  const scene = new Scene();
  const dome = new MeshBasicNodeMaterial({ side: BackSide });
  const up = normalLocal.y;
  const sky = mix(vec3(0.62, 0.5, 0.52), vec3(0.16, 0.24, 0.46), smoothstep(0, 0.7, up));
  const sea = vec3(0.03, 0.06, 0.11);
  const panel = smoothstep(0.86, 0.95, normalLocal.dot(vec3(-0.5, 0.62, 0.6).normalize())).mul(4.5);
  const moonlight = smoothstep(0.93, 0.98, normalLocal.dot(vec3(0.35, 0.28, -0.9).normalize())).mul(7);
  dome.colorNode = mix(sea, sky, smoothstep(-0.05, 0.05, up)).add(vec3(1, 0.93, 0.84).mul(panel.add(moonlight)));
  const mesh = new Mesh(new SphereGeometry(20, 48, 32), dome);
  scene.add(mesh);
  const generator = new PMREMGenerator(renderer);
  const { texture } = generator.fromScene(scene, 0.02);
  generator.dispose();
  mesh.geometry.dispose();
  dome.dispose();
  return texture;
}

export async function startSea(canvas: HTMLCanvasElement, options: SeaOptions): Promise<Sea> {
  // iOS ends a page's graphics at about 300 MB, and every pass counts. Most of them are the glow.
  const lean = options.light || (isWebKit() && isPhone());
  const renderer = new WebGPURenderer({ canvas, antialias: !lean, forceWebGL: options.light || options.forceWebGL });
  await renderer.init();
  const webgpu = 'isWebGPUBackend' in renderer.backend;
  /** Dropping the device frees everything on it now. Left to the garbage collector it outlives the page. */
  const release = (): void => {
    void renderer.dispose();
    if (webgpu) (renderer.backend as unknown as { device: GPUDevice }).device.destroy();
    else (renderer.getContext() as unknown as WebGL2RenderingContext).getExtension('WEBGL_lose_context')?.loseContext();
  };
  if (options.signal.aborted) { release(); options.signal.throwIfAborted(); }
  const detail: Detail = webgpu && !isPhone() ? 1 : 0;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 2000);
  const air = createAtmosphere();
  scene.environment = studio(renderer);
  scene.fogNode = fog(rgb(air.horizon).mul(0.72), densityFogFactor(uniform(0.0135)));

  const moonlight = new DirectionalLight(0xffffff, 3);
  const softbox = new DirectionalLight(0xbcd0ff, 0.8);
  const fill = new HemisphereLight(0xffffff, 0x0a1a30, 1);
  scene.add(moonlight, moonlight.target, softbox, softbox.target, fill);

  const sky = createSky(air);
  const ocean = createOcean(air, detail);
  let letters = createLetters(options.name, material.ink, detail);
  /** Kept, so that going back and forth between languages builds nothing twice. */
  const spellings = new Map([[options.name, letters]]);
  const flotilla = createFlotilla(detail);
  const lanterns = createLanterns(detail);
  const bottle = createBottle(detail);
  const plankton = options.light ? null : createPlankton(air, detail);
  scene.add(sky.object, ocean.mesh, ocean.mirror, letters.object, flotilla.object, lanterns.object, bottle.object);
  if (plankton) scene.add(plankton.object);

  const pipeline = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // Only the resolved picture is read afterwards. Keeping the raw samples would cost memory bandwidth, so battery.
  // WebKit has to keep them: Safari 27.2 loses the GPU when another pass, here the mirror, is submitted
  // while one with discarded samples is open (https://bugs.webkit.org/show_bug.cgi?id=329089).
  if (!isWebKit()) {
    scenePass.renderTarget.storeMultisampledColorBuffer = false;
    scenePass.renderTarget.storeMultisampledDepthBuffer = false;
  }
  const beauty = scenePass.getTextureNode('output');
  pipeline.outputNode = lean ? beauty : beauty.add(bloom(beauty, 0.2, 0.5, 1));

  const journey = createJourney();
  let ratio = Math.min(devicePixelRatio, detail === 1 ? 1.75 : 1.4);
  const size = { width: 1, height: 1 };
  const resize = (): void => {
    size.width = canvas.clientWidth || innerWidth;
    size.height = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.width, size.height, false);
    letters.arrange(isPortrait(size.width, size.height));
    journey.resize(size.width, size.height, letters.halfWidth);
  };
  resize();
  // Resizing clears the canvas, so it waits for the next frame, which draws straight after.
  let resized = false;
  const observer = new ResizeObserver(() => { resized = true; });
  observer.observe(canvas);

  // Pointer: stirs the water everywhere, nudges letters in the hero, turns objects when dragged.
  const pointer = new Vector2(0, 0);
  const sway = { x: 0, y: 0 };
  const raycaster = new Raycaster();
  const water = new Plane(new Vector3(0, 1, 0), 0);
  const touch = new Vector3();
  const previousTouch = new Vector3();
  let pointerSeen = false;
  let pointerMoved = false;
  let stirring = 0;
  let dragging = false;
  let hovered: Mesh | null = null;

  /** With reduced motion the camera cuts from stop to stop instead of flying. */
  const route = (value: number): number => {
    const stop = Math.min(Math.max(value, 0), STOP.contact);
    return options.reducedMotion ? Math.round(stop) : stop;
  };
  let wanted = route(options.start);
  let progress = wanted;

  const drag = (on: boolean): void => {
    dragging = on;
    // Otherwise the browser selects the text beside the object being turned.
    document.documentElement.classList.toggle('dragging', on);
  };
  const onMove = (event: PointerEvent): void => {
    // The canvas is taller than the window while a phone shows its address bar.
    const x = (event.clientX / size.width) * 2 - 1;
    const y = 1 - (event.clientY / size.height) * 2;
    // Some systems swallow the release when a menu opens.
    if (dragging && event.buttons === 0) drag(false);
    if (dragging) flotilla.spin((x - pointer.x) * 9, progress);
    pointer.set(x, y);
    pointerSeen = true;
    pointerMoved = true;
  };
  const onDown = (event: PointerEvent): void => {
    if (event.button !== 0 || (event.target as Element | null)?.closest('a, button, [data-text]')) return;
    onMove(event);
    drag(true);
    raycaster.setFromCamera(pointer, camera);
    if (progress < 0.6) {
      const hit = raycaster.intersectObjects([...letters.meshes], false)[0];
      if (hit) letters.push(hit.object as Mesh, 3.4);
    }
    if (raycaster.ray.intersectPlane(water, touch) && touch.distanceTo(camera.position) < 60) ocean.ripple(touch.x, touch.z, 1, air.time.value);
  };
  const onUp = (): void => drag(false);
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerdown', onDown, { passive: true });
  addEventListener('pointerup', onUp, { passive: true });
  addEventListener('pointercancel', onUp, { passive: true });

  let before = performance.now();
  let warmup = 90;
  /** Off until every object is built: building them makes frames late, whatever the resolution. */
  let adapting = false;
  let samples: number[] = [];
  let sharper: { ratio: number; cost: number } | null = null;
  /**
   * Lowers the resolution when the GPU cannot keep up. If that does not help, the GPU was not the limit
   * (phones and laptops cap pages at 30 fps to save battery), so the sharp picture comes back and stays.
   */
  const keepSmooth = (elapsed: number): void => {
    if (!adapting || elapsed > 1000) return;
    if (warmup > 0) { warmup -= 1; return; }
    if (samples.push(elapsed) < 45) return;
    const cost = samples.sort((a, b) => a - b)[22]!;
    samples = [];
    if (sharper && cost > sharper.cost * 0.9) {
      ratio = sharper.ratio;
      adapting = false;
      resize();
    } else if (cost > 24 && ratio > 0.8) {
      sharper = { ratio, cost };
      ratio = Math.max(ratio * 0.7, 0.8);
      warmup = 30;
      resize();
    } else {
      sharper = null;
    }
  };

  let flow = options.reducedMotion ? 0.12 : 1;
  const advance = (dt: number): void => {
    air.time.value += dt * flow;
    const time = air.time.value;

    progress += (wanted - progress) * (options.reducedMotion ? 1 : 1 - Math.exp(-dt * 5.5));
    const follow = 1 - Math.exp(-dt * 2.5);
    sway.x += ((options.reducedMotion ? 0 : pointer.x) - sway.x) * follow;
    sway.y += ((options.reducedMotion ? 0 : pointer.y) - sway.y) * follow;

    setHour(air, progress);
    journey.travel(progress, sway, camera, air.moonDirection.value);
    const { x, y, z } = camera.position;
    sky.follow(x, y, z);
    ocean.follow(x, z);

    moonlight.target.position.copy(journey.target);
    moonlight.position.copy(air.moonDirection.value).multiplyScalar(40).add(journey.target);
    moonlight.position.y += 9;
    moonlight.color.copy(air.moonColor.value);
    moonlight.intensity = air.key;
    softbox.target.position.copy(journey.target);
    // Over the visitor's left shoulder and low, so faces and bevels are modelled rather than flattened.
    softbox.position.set(x + (journey.target.z - z) * 0.85, y + 4.5, z - (journey.target.x - x) * 0.85);
    softbox.color.copy(air.front);
    softbox.intensity = air.frontPower;
    fill.color.copy(air.zenith.value).lerp(air.horizon.value, 0.45);
    fill.intensity = air.fill * 1.5;
    scene.environmentIntensity = air.fill * 0.75;

    letters.object.visible = progress < 1.1;
    if (letters.object.visible) letters.update(time, dt);
    flotilla.update(time, dt, progress);
    lanterns.update(time, progress);
    bottle.update(time, progress);

    if (plankton) plankton.object.visible = !options.reducedMotion;
    if (pointerSeen && !options.reducedMotion) {
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.ray.intersectPlane(water, touch);
      const near = hit !== null && touch.distanceTo(camera.position) < 40;
      const vx = near ? (touch.x - previousTouch.x) / Math.max(dt, 0.001) : 0;
      const vz = near ? (touch.z - previousTouch.z) / Math.max(dt, 0.001) : 0;
      const speed = Math.min(Math.hypot(vx, vz), 14);
      stirring += ((near ? Math.min(speed / 5, 1) : 0) - stirring) * Math.min(dt * 9, 1);
      previousTouch.copy(touch);
      plankton?.follow(journey.target.x, journey.target.z + 3);
      const limit = speed > 0 ? speed / Math.max(Math.hypot(vx, vz), 0.001) : 0;
      plankton?.update(renderer, dt * flow, touch.x, touch.z, vx * limit * 0.35, vz * limit * 0.35, stirring);

      // Only when it moves: a letter bobbing under a resting pointer would be pushed for ever.
      if (progress < 0.6 && pointerMoved) {
        const over = (raycaster.intersectObjects([...letters.meshes], false)[0]?.object as Mesh | undefined) ?? null;
        if (over && over !== hovered) letters.push(over, 1.1);
        hovered = over;
      }
      pointerMoved = false;
    }
  };

  const frame = (now: number): void => {
    const elapsed = now - before;
    before = now;
    if (resized) { resized = false; resize(); }
    keepSmooth(elapsed);
    try {
      advance(Math.min(elapsed / 1000, 0.05));
      pipeline.render();
    } catch (error) {
      lost(String(error));
    }
  };

  const stop = (): void => {
    void renderer.setAnimationLoop(null);
    observer.disconnect();
    drag(false);
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerdown', onDown);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onUp);
  };
  let over = false;
  function lost(why: string): void {
    if (over || options.signal.aborted) return;
    over = true;
    stop();
    options.onLost(why);
  }
  const markLost = renderer.onDeviceLost;
  renderer.onDeviceLost = (info) => {
    if (options.signal.aborted) return;
    markLost.call(renderer, info);
    lost(info.message);
  };
  // Safari says 'destroyed' when iOS takes the GPU away, and three leaves that reason out.
  if (webgpu) void (renderer.backend as unknown as { device: GPUDevice }).device.lost.then((info) => lost(`${info.reason} ${info.message}`));
  options.signal.addEventListener('abort', () => { stop(); release(); }, { once: true });

  /** A browser can refuse part of the work and carry on. Sky and sea are never black, so black means refused. */
  const draws = async (): Promise<boolean> => {
    pipeline.render();
    const { width, height } = scenePass.renderTarget;
    const strips = [0.1, 0.9].map((y) => renderer.readRenderTargetPixelsAsync(scenePass.renderTarget, width >> 1, Math.floor(height * y), 8, 1));
    return (await Promise.all(strips)).every((strip) => strip.some((value, i) => i % 4 !== 3 && value !== 0));
  };

  // Settle one frame before the canvas is revealed, then bring sculptures in without stalling it.
  advance(0);
  await scenePass.compileAsync(renderer);
  options.signal.throwIfAborted();
  if (!options.light && !(await draws())) throw new Error('The first picture came out empty.');
  options.signal.throwIfAborted();
  before = performance.now();
  await renderer.setAnimationLoop(frame);
  const ready = flotilla.load(progress, options.signal, async (root) => {
    // Not moored yet, so it may be out of view, and then it would be skipped.
    const culled: Object3D[] = [];
    root.traverse((node) => { if (node.frustumCulled) culled.push(node); });
    // Once for the picture and once for its reflection. The list of work is gathered before the first await.
    const compile = (view: Camera, target: RenderTarget): Promise<void> => {
      for (const node of culled) node.frustumCulled = false;
      root.visible = true;
      const current = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      const done = renderer.compileAsync(root, view, scene);
      renderer.setRenderTarget(current);
      for (const node of culled) node.frustumCulled = true;
      return done;
    };
    await compile(camera, scenePass.renderTarget);
    const reflection = ocean.reflection(camera);
    await compile(reflection.camera, reflection.target);
  });
  void ready.then(() => { adapting = true; });

  return {
    backend: webgpu ? 'WebGPU' : 'WebGL 2',
    setProgress(value) { wanted = route(value); },
    highlight: flotilla.highlight,
    rename(name) {
      scene.remove(letters.object);
      letters = spellings.get(name) ?? createLetters(name, material.ink, detail);
      spellings.set(name, letters);
      scene.add(letters.object);
      hovered = null;
      // The next frame lays the row out and fits the camera to its width.
      resized = true;
    },
    pause(on) { flow = on ? 0 : options.reducedMotion ? 0.12 : 1; },
    ready,
    async settle(frames) {
      progress = wanted;
      const start = performance.now();
      for (let i = 0; i < frames; i += 1) {
        frame(before + 16.7);
        if (webgpu) await (renderer.backend as unknown as { device: GPUDevice }).device.queue.onSubmittedWorkDone();
      }
      const mean = (performance.now() - start) / frames;
      before = performance.now();
      return mean;
    },
  };
}
