export const prefersReducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface Pointer {
  /** Smoothed position the effect should centre on, in element pixels. */
  x: number;
  y: number;
  /** 0 when idle, rising while a mouse or finger is on the element. */
  pull: number;
}

interface PointerOptions {
  /** Where the effect drifts to when nothing is touching the element. */
  idle: (t: number, width: number, height: number) => [number, number];
  /** Pull while idle, with a mouse, and with a finger. */
  strength: { idle: number; mouse: number; touch: number };
  /** How quickly position and pull catch up: the share covered per 60 Hz frame (0–1). */
  follow: { mouse: number; touch: number };
  rise: { mouse: number; touch: number };
}

/**
 * Tracks a mouse or finger over an element. Touches have no hover state and end quickly,
 * so they get a stronger, faster response and keep their effect briefly after lifting.
 */
export const createPointer = (el: HTMLElement, options: PointerOptions) => {
  const raw = { x: null as number | null, y: 0, touch: false, until: 0 };
  const state: Pointer = { x: 0, y: 0, pull: 0 };

  const update = (e: PointerEvent | TouchEvent) => {
    const rect = el.getBoundingClientRect();
    const point = 'touches' in e ? e.touches[0] : e;
    if (!point) return;
    raw.x = point.clientX - rect.left;
    raw.y = point.clientY - rect.top;
    raw.touch = 'touches' in e || e.pointerType !== 'mouse';
    if (raw.touch) raw.until = performance.now() + 900;
  };

  el.addEventListener('pointermove', update);
  el.addEventListener('pointerdown', update);
  el.addEventListener('touchstart', update, { passive: true });
  el.addEventListener('touchmove', update, { passive: true });
  el.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') raw.x = null;
  });

  let lastT = 0;

  // converts a "share per 60 Hz frame" into the share for the time that really passed,
  // so the easing feels the same on 60, 90 and 120 Hz screens
  const ease = (rate: number, frames: number) => 1 - Math.pow(1 - rate, frames);

  const step = (t: number, width: number, height: number) => {
    const frames = lastT ? Math.min((t - lastT) / (1000 / 60), 4) : 1;
    lastT = t;
    if (raw.touch && raw.x !== null && performance.now() > raw.until)
      raw.x = null;
    const active = raw.x !== null;
    const [ix, iy] = options.idle(t, width, height);
    const mode = raw.touch ? 'touch' : 'mouse';
    const follow = ease(options.follow[mode], frames);
    state.x += ((raw.x ?? ix) - state.x) * follow;
    state.y += ((active ? raw.y : iy) - state.y) * follow;
    const goal = active ? options.strength[mode] : options.strength.idle;
    const rise = active ? options.rise[mode] : options.rise.mouse;
    state.pull += (goal - state.pull) * ease(rise, frames);
    return state;
  };

  return { step };
};

export interface Renderer {
  /** Called after the canvas got a new size; `dpr` is the pixel ratio it's drawn at. */
  resize: (width: number, height: number, dpr: number) => void;
  /** Draws one frame; sizes are in CSS pixels. */
  draw: (t: number, width: number, height: number) => void;
}

/**
 * Sizes a canvas to its section and runs the renderer every frame while the section is on
 * screen and not covered by the next card (see deck.ts). With reduced motion it draws a
 * single still frame. `create` returns null when the canvas can't be used (no context).
 */
export const runCanvas = (
  section: HTMLElement,
  canvas: HTMLCanvasElement,
  create: (canvas: HTMLCanvasElement) => Renderer | null,
) => {
  const renderer = create(canvas);
  if (!renderer) return;
  const still = prefersReducedMotion();
  let width = 0;
  let height = 0;
  let frame = 0;
  let onScreen = false;
  let covered = false;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    renderer.resize(width, height, dpr);
  };

  const tick = (t: number) => {
    frame = 0;
    if (!onScreen || covered) return;
    renderer.draw(t, width, height);
    if (!still) frame = requestAnimationFrame(tick);
  };

  const start = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  new ResizeObserver(() => {
    resize();
    start();
  }).observe(section);

  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    start();
  }).observe(section);

  section.addEventListener('coveredchange', (e) => {
    covered = (e as CustomEvent<boolean>).detail;
    start();
  });

  canvas.classList.add('on');
};
