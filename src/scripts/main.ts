import type { Sea } from '../scene/engine.ts';

let canvas = document.querySelector<HTMLCanvasElement>('#sea')!;
let sections: HTMLElement[] = [];

let marks: { stop: number; from: number; to: number }[] = [];
let sea: Sea | null = null;
/** Ends the scene that is running or starting. */
let visit = new AbortController();
let paused = false;

/** Each section holds its stop while it fills the screen. The camera moves in the gaps between. */
function measure(): void {
  const half = innerHeight / 2;
  sections = [...document.querySelectorAll<HTMLElement>('[data-stop]')];
  marks = sections.map((section) => {
    const top = section.getBoundingClientRect().top + scrollY;
    const inset = Math.min(section.offsetHeight / 2, half);
    return { stop: Number(section.dataset['stop']), from: top + inset, to: top + section.offsetHeight - inset };
  });
}

function progressAt(centre: number): number {
  let previous = marks[0];
  for (const mark of marks) {
    if (centre < mark.from) {
      if (!previous || previous === mark) return mark.stop;
      return previous.stop + (centre - previous.to) / Math.max(mark.from - previous.to, 1);
    }
    if (centre <= mark.to) return mark.stop;
    previous = mark;
  }
  return sections.length - 1;
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** With reduced motion the scene cuts from stop to stop, and the text colour with it. */
const progressNow = (): number => {
  const progress = progressAt(scrollY + innerHeight / 2);
  return reducedMotion ? Math.round(progress) : progress;
};

let queued = false;
function onScroll(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const progress = progressNow();
    // Dawn means dark text, and only the scene paints a bright sky behind it.
    document.body.dataset['tone'] = sea !== null && progress > sections.length - 1.6 ? 'dawn' : 'night';
    sea?.setProgress(progress);
  });
}

function wireFleet(): void {
  for (const item of document.querySelectorAll<HTMLElement>('[data-project]')) {
    const id = item.dataset['project']!;
    const on = (): void => { item.dataset['on'] = ''; sea?.highlight(id); };
    const off = (): void => { delete item.dataset['on']; sea?.highlight(null); };
    item.addEventListener('pointerenter', on);
    item.addEventListener('pointerleave', off);
    item.addEventListener('focusin', on);
    item.addEventListener('focusout', off);
  }
}

/** Moving pictures beside text need an off switch. The camera still follows the scroll. */
function wirePause(): void {
  const button = document.querySelector<HTMLButtonElement>('.pause')!;
  const label = (): void => { button.textContent = button.dataset[paused ? 'goLabel' : 'stopLabel']!; };
  label();
  button.addEventListener('click', () => {
    paused = !paused;
    sea?.pause(paused);
    label();
  });
}

function creditRenderer(): void {
  const drawn = document.querySelector<HTMLElement>('#drawn')!;
  drawn.textContent = sea ? `${drawn.dataset['label']} ${sea.backend}.` : '';
}

/** No usable GPU, or it went away. The page underneath is complete without the scene. */
function showPlainPage(): void {
  sea = null;
  canvas.remove();
  document.documentElement.classList.remove('sea-on');
  creditRenderer();
  onScroll();
}

async function launch(): Promise<void> {
  visit = new AbortController();
  const { signal } = visit;
  try {
    const { startSea } = await import('../scene/engine.ts');
    if (signal.aborted) return;
    const name = canvas.dataset['name']!;
    const started = await startSea(canvas, {
      name,
      reducedMotion,
      forceWebGL: new URLSearchParams(location.search).get('renderer') === 'webgl',
      start: progressNow(),
      signal,
      onLost() { visit.abort(); showPlainPage(); },
    });
    if (signal.aborted) return;
    sea = started;
    sea.pause(paused);
    // The language may have changed while the scene was being built.
    if (canvas.dataset['name'] !== name) sea.rename(canvas.dataset['name']!);
    onScroll();
    document.documentElement.classList.add('sea-on');
    if (import.meta.env.DEV) Object.assign(window, { sea });
    creditRenderer();
  } catch (error) {
    if (signal.aborted) return;
    console.warn('The 3D sea could not start; showing the plain page.', error);
    showPlainPage();
  }
}

let shown = location.pathname;
let asked = shown;

/**
 * The other language is the same page in other words, so only the words are exchanged and the sea stays.
 * Loading it as a page would build a second scene while the browser still holds the first, and phones
 * close pages that use that much memory.
 */
async function speak(path: string, visited: boolean): Promise<void> {
  if (path === asked) return;
  asked = path;
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    const next = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (path !== asked) return;

    const half = innerHeight / 2;
    const reading = Math.max(sections.findLastIndex((section) => section.getBoundingClientRect().top <= half), 0);
    const before = sections[reading]!.getBoundingClientRect();
    const read = (half - before.top) / before.height;
    const refocus = document.activeElement?.matches('.locale') ?? false;

    for (const part of ['title', 'meta[name="description"]', 'link[rel="canonical"]', '.skip', '.bar', 'main']) {
      document.querySelector(part)!.replaceWith(next.querySelector(part)!);
    }
    document.documentElement.lang = next.documentElement.lang;
    if (!visited) history.pushState(null, '', path);
    shown = path;

    measure();
    const after = sections[reading]!.getBoundingClientRect();
    scrollTo({ top: after.top + scrollY + read * after.height - half, behavior: 'instant' });
    if (refocus) document.querySelector<HTMLElement>('.locale')!.focus({ preventScroll: true });
    wireFleet();
    wirePause();
    creditRenderer();
    canvas.dataset['name'] = next.querySelector<HTMLElement>('#sea')!.dataset['name'];
    sea?.highlight(null);
    sea?.rename(canvas.dataset['name']!);
    onScroll();
  } catch {
    location.assign(path);
  }
}

/** Browsers keep the page you leave in memory. Its scene does not have to stay there with it. */
function leave(): void {
  if (!canvas.isConnected) return;
  visit.abort();
  sea = null;
  document.documentElement.classList.remove('sea-on');
  // A canvas stays tied to its old context, so coming back needs a new one.
  const fresh = canvas.cloneNode() as HTMLCanvasElement;
  canvas.replaceWith(fresh);
  canvas = fresh;
}

measure();
onScroll();
wireFleet();
wirePause();
addEventListener('scroll', onScroll, { passive: true });
new ResizeObserver(() => { measure(); onScroll(); }).observe(document.body);
addEventListener('click', (event) => {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a.locale');
  // Anything but a plain click opens the link the browser's own way, such as in a new tab.
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  void speak(link.pathname, false);
});
// Fires for links within the page too. Then the path is the same, and nothing happens.
addEventListener('popstate', () => { asked = shown; void speak(location.pathname, true); });
addEventListener('pagehide', leave);
addEventListener('pageshow', (event) => {
  if (!event.persisted || !canvas.isConnected) return;
  onScroll();
  void launch();
});
void launch();
