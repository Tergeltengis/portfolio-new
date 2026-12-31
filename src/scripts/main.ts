import type { Sea } from '../scene/engine.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#sea')!;
const sections = [...document.querySelectorAll<HTMLElement>('[data-stop]')];
const lastStop = sections.length - 1;

let marks: { stop: number; from: number; to: number }[] = [];
let sea: Sea | null = null;

/** Each section holds its stop while it fills the screen. The camera moves in the gaps between. */
function measure(): void {
  const half = innerHeight / 2;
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
  return lastStop;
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
    document.body.dataset['tone'] = sea !== null && progress > lastStop - 0.6 ? 'dawn' : 'night';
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
  let paused = false;
  button.addEventListener('click', () => {
    paused = !paused;
    sea?.pause(paused);
    button.textContent = button.dataset[paused ? 'goLabel' : 'stopLabel']!;
  });
}

/** No usable GPU, or it went away. The page underneath is complete without the scene. */
function showPlainPage(): void {
  sea = null;
  canvas.remove();
  document.documentElement.classList.remove('sea-on');
  document.querySelector('#drawn')!.textContent = '';
  onScroll();
}

async function launch(): Promise<void> {
  let lost = false;
  try {
    const { startSea } = await import('../scene/engine.ts');
    const started = await startSea(canvas, {
      name: canvas.dataset['name']!,
      reducedMotion,
      forceWebGL: new URLSearchParams(location.search).get('renderer') === 'webgl',
      start: progressNow(),
      onLost() { lost = true; showPlainPage(); },
    });
    if (lost) { started.dispose(); return; }
    sea = started;
    onScroll();
    document.documentElement.classList.add('sea-on');
    if (import.meta.env.DEV) Object.assign(window, { sea });
    const drawn = document.querySelector<HTMLElement>('#drawn')!;
    drawn.textContent = `${drawn.dataset['label']} ${sea.backend}.`;
  } catch (error) {
    console.warn('The 3D sea could not start; showing the plain page.', error);
    showPlainPage();
  }
}

measure();
onScroll();
wireFleet();
wirePause();
addEventListener('scroll', onScroll, { passive: true });
new ResizeObserver(() => { measure(); onScroll(); }).observe(document.body);
void launch();
