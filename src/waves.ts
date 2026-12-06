import { createPointer, runCanvas } from './motion.ts';

interface Waves {
  selector: string;
  /** One colour per band, in drawing order. */
  colours: string[];
  /** Which edge of the canvas the bands are filled to. */
  edge: 'top' | 'bottom';
  /** Resting height of a band's wavy edge. */
  base: (band: number, height: number, small: boolean) => number;
  /** Wave height on small and large screens, how much more it gets near the pointer, and the
   *  height of a second, shorter ripple on top. */
  amplitude: { small: number; large: number; swell: number; ripple: number };
  idle: (t: number, width: number, height: number) => [number, number];
  idleStrength: number;
}

const initWaves = (options: Waves) => {
  const canvas = document.querySelector<HTMLCanvasElement>(options.selector);
  const section = canvas?.closest<HTMLElement>('.slide');
  if (!canvas || !section) return;

  const pointer = createPointer(section, {
    idle: options.idle,
    strength: { idle: options.idleStrength, mouse: 1, touch: 1.3 },
    follow: { mouse: 0.08, touch: 0.12 },
    rise: { mouse: 0.05, touch: 0.08 },
  });

  runCanvas(section, canvas, (el) => {
    const ctx = el.getContext('2d');
    if (!ctx) return null;
    return {
      resize: (_w, _h, dpr) => ctx.setTransform(dpr, 0, 0, dpr, 0, 0),
      draw: (t, w, h) => {
        const p = pointer.step(t, w, h);
        const small = w < 700;
        const { amplitude } = options;
        const edge = options.edge === 'top' ? 0 : h;
        ctx.clearRect(0, 0, w, h);
        options.colours.forEach((colour, b) => {
          const base = options.base(b, h, small);
          ctx.fillStyle = colour;
          ctx.beginPath();
          ctx.moveTo(0, edge);
          for (let x = 0; x <= w + 8; x += 8) {
            const near = p.pull * Math.exp(-((x - p.x) ** 2) / (2 * 160 * 160));
            const amp =
              (small ? amplitude.small : amplitude.large) +
              amplitude.swell * near;
            ctx.lineTo(
              x,
              base +
                amp * Math.sin(x * 0.006 + t * 0.0011 + b * 0.75) +
                amplitude.ripple * Math.sin(x * 0.017 - t * 0.0016 + b),
            );
          }
          ctx.lineTo(w, edge);
          ctx.closePath();
          ctx.fill();
        });
      },
    };
  });
};

/**
 * Wavy dusk stripes: behind the intro, and again as a horizon along the bottom of the last
 * card, so the page closes the way it opened. The waves swell where the pointer is.
 */
export const initBands = () => {
  // filled up to the top, lightest at the bottom; the lightest of all is the card itself
  const hero = ['#b5532a', '#9a4422', '#7d3a1c', '#5e2c17', '#3b2418'];
  initWaves({
    selector: 'canvas[data-bands]',
    colours: hero,
    edge: 'top',
    base: (b, h, small) =>
      h * (1 - (b + 1) / (hero.length + 1)) + (small ? 0 : h * 0.04),
    amplitude: { small: 10, large: 16, swell: 26, ripple: 6 },
    idle: (t, w, h) => [
      w * (0.62 + 0.18 * Math.sin(t * 0.00023)),
      h * (0.4 + 0.15 * Math.cos(t * 0.00031)),
    ],
    idleStrength: 0.45,
  });

  // filled down to the bottom, darkest at the top; the canvas only covers the strip they fill
  const horizon = ['#5e2c17', '#7d3a1c', '#9a4422', '#b5532a', '#c9662f'];
  initWaves({
    selector: 'canvas[data-horizon]',
    colours: horizon,
    edge: 'bottom',
    // the top band's crests stay inside the canvas even at full swell
    base: (b, h) => 34 + ((h - 34) * b) / horizon.length,
    amplitude: { small: 6, large: 10, swell: 18, ripple: 5 },
    idle: (t, w, h) => [w * (0.5 + 0.3 * Math.sin(t * 0.0002)), h],
    idleStrength: 0.4,
  });
};
