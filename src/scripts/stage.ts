import type { Sea } from '../scene/engine.ts';

/** How much of the scene to run: 0 is everything, LIGHT leaves the costly parts out, and past that comes the plain page. */
const LIGHT = 1;
/** Seconds a visible page waits for the first picture. */
const PATIENCE = 20;
const RESTARTS = 4;
const RETRIES = 3;
/** iOS closes the page at the third lost GPU within 30 seconds, so the scene stops asking after the second. */
const LOSSES = 2;
const LOSS_WINDOW = 31_000;

export interface Stage {
  readonly sea: Sea | null;
  /** What happened so far, for the `?debug` report. */
  readonly notes: readonly string[];
  start(): Promise<void>;
  /** Stops the scene and frees its memory. `start` brings it back. */
  leave(): void;
  rename(name: string): void;
  pause(on: boolean): void;
}

interface Options {
  readonly reducedMotion: boolean;
  /** Where the page is along the route, in stops. */
  progress(): number;
  /** The scene appeared or went away. */
  changed(): void;
  noted(): void;
}

/** Storage can be blocked. Then every visit simply starts fresh. */
export const remember = (key: string, value: string | null): void => {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch { /* blocked */ }
};
export const recall = (key: string): string | null => {
  try { return sessionStorage.getItem(key); } catch { return null; }
};

/**
 * Keeps the scene on the page. Phones take the GPU away from pages in the background, and sometimes from
 * ones in view, so losing it is normal: the scene starts again, lighter. That version runs on WebGL 2, which
 * matters on iOS, where a page that lost WebGPU does not get it back before it is loaded again.
 */
export function createStage(options: Options): Stage {
  const root = document.documentElement;
  const renderer = new URLSearchParams(location.search).get('renderer');
  const notes: string[] = [];
  const note = (text: string): void => {
    notes.push(`${(performance.now() / 1000).toFixed(1)}s ${text}`);
    options.noted();
  };

  let canvas = document.querySelector<HTMLCanvasElement>('#sea')!;
  let sea: Sea | null = null;
  /** Ends the scene that is running or starting. */
  let visit = new AbortController();
  let up = false;
  let paused = false;
  let restarts = 0;
  let retries = 0;
  let startedAt = 0;
  let lostAt = -Infinity;
  /** When the GPU was lost lately. Kept across reloads, because iOS keeps counting too. */
  let losses = (recall('sea-losses') ?? '').split(' ').map(Number);
  const recentLosses = (): number[] => losses.filter((at) => Date.now() - at < LOSS_WINDOW);
  let wokeAt = -Infinity;

  let effort = Number(recall('sea-effort') ?? 0);
  // Still set only when the browser closed the page while the scene was in view.
  if (recall('sea-up') !== null) {
    effort += 1;
    remember('sea-effort', String(effort));
    note('The browser closed this page last time.');
  }
  if (renderer === 'light') effort = LIGHT;

  const mark = (): void => remember('sea-up', up && !document.hidden ? '1' : null);

  const clear = (): void => {
    visit.abort();
    visit = new AbortController();
    up = false;
    sea = null;
    mark();
    root.classList.remove('sea-on');
    // A canvas stays tied to its old context, so the next scene needs a new one.
    const fresh = canvas.cloneNode() as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    canvas = fresh;
    options.changed();
  };

  /** The page is complete without the scene, and closes the gaps the objects leave. */
  const showPlainPage = (): void => {
    note('Showing the plain page.');
    effort = LIGHT + 1;
    canvas.remove();
    root.classList.add('plain');
    options.changed();
  };

  /** Once the page is in view, and unless something else has started or ended the scene by then. */
  const startAgain = async (delay: number): Promise<void> => {
    clear();
    const { signal } = visit;
    if (document.hidden) await new Promise((resolve) => { document.addEventListener('visibilitychange', resolve, { once: true }); });
    await new Promise((resolve) => { setTimeout(resolve, delay); });
    if (!signal.aborted) void start();
  };

  const stepDown = (why: string): void => {
    note(why);
    effort += 1;
    remember('sea-effort', String(effort));
    void startAgain(0);
  };

  const onLost = (why: string): void => {
    const now = performance.now();
    lostAt = now;
    const wasAway = document.hidden || now - wokeAt < 5000;
    restarts += 1;
    losses = [...recentLosses(), Date.now()];
    remember('sea-losses', losses.join(' '));
    note(`Lost the GPU${wasAway ? ' while away' : ''}: ${why}`);
    if (losses.length >= LOSSES || restarts > RESTARTS) { clear(); showPlainPage(); return; }
    // Lost soon after it started, in full view: too much for this device, so the next visit starts lighter as well.
    if (!wasAway && now - startedAt < 60_000) remember('sea-effort', String(LIGHT));
    effort = LIGHT;
    void startAgain(800);
  };

  async function start(): Promise<void> {
    if (effort > LIGHT || recentLosses().length >= LOSSES) { showPlainPage(); return; }
    const { signal } = visit;
    up = true;
    mark();
    let patience = 0;
    try {
      const { startSea } = await import('../scene/engine.ts');
      if (signal.aborted) return;
      let waited = 0;
      patience = window.setInterval(() => {
        if (!document.hidden) waited += 1;
        if (waited > PATIENCE) stepDown('It took too long to start.');
      }, 1000);
      signal.addEventListener('abort', () => clearInterval(patience));
      startedAt = performance.now();
      const name = canvas.dataset['name']!;
      note(effort === LIGHT ? 'Starting, light.' : 'Starting.');
      const started = await startSea(canvas, {
        name,
        reducedMotion: options.reducedMotion,
        light: effort === LIGHT,
        forceWebGL: renderer === 'webgl',
        start: options.progress(),
        signal,
        onLost,
      });
      if (signal.aborted) return;
      sea = started;
      retries = 0;
      sea.pause(paused);
      // The language may have changed while the scene was being built.
      if (canvas.dataset['name'] !== name) sea.rename(canvas.dataset['name']!);
      note(`Running on ${sea.backend}.`);
      root.classList.add('sea-on');
      if (import.meta.env.DEV) Object.assign(window, { sea });
      options.changed();
    } catch (error) {
      if (signal.aborted) return;
      console.warn('The 3D sea could not start.', error);
      // Browsers can refuse a new context for a moment after one was lost.
      if (performance.now() - lostAt < 20_000 && retries < RETRIES) {
        retries += 1;
        note(`Not ready yet: ${String(error)}`);
        void startAgain(1500 * retries);
        return;
      }
      stepDown(`Could not start: ${String(error)}`);
    } finally {
      clearInterval(patience);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wokeAt = performance.now();
    mark();
  });

  return {
    get sea() { return sea; },
    notes,
    start,
    leave: clear,
    rename(name) {
      canvas.dataset['name'] = name;
      sea?.rename(name);
    },
    pause(on) {
      paused = on;
      sea?.pause(on);
    },
  };
}
