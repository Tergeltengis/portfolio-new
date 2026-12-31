import { type Stage, recall, remember } from './stage.ts';

const KEY = 'sea-report';

/**
 * `?debug` shows what the scene went through on this device, for phones without developer tools.
 * Nothing is sent anywhere. The notes outlive a page the browser had to close.
 */
export function createReport(): { show(stage: Stage): void } {
  const panel = document.createElement('pre');
  panel.className = 'report';
  document.body.append(panel);

  const before = recall(KEY) ?? '';
  const troubles: string[] = [];
  let latest: readonly string[] = [];
  const draw = (): void => {
    const size = `${innerWidth}x${innerHeight} at ${devicePixelRatio}, WebGPU ${'gpu' in navigator ? 'offered' : 'not offered'}`;
    const visit = [...latest, ...troubles].join('\n');
    remember(KEY, `${before}${visit}\n---\n`.slice(-3000));
    panel.textContent = `${navigator.userAgent}\n${size}\n---\n${before}${visit}`;
    panel.scrollTop = panel.scrollHeight;
  };
  const trouble = (text: string): void => { troubles.push(`! ${text.slice(0, 400)}`); draw(); };

  addEventListener('error', (event) => trouble(event.message));
  addEventListener('unhandledrejection', (event) => trouble(String(event.reason)));
  for (const level of ['error', 'warn'] as const) {
    const original = console[level];
    console[level] = (...parts: unknown[]) => { original(...parts); trouble(parts.map(String).join(' ')); };
  }
  return { show(stage) { latest = stage.notes; draw(); } };
}
