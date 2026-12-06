import { prefersReducedMotion } from './motion.ts';

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

/**
 * Stacks the slides like a deck of cards. Every slide sticks once its bottom reaches the
 * screen (`--stick`), then shrinks, darkens and finally fades out as the next slide covers it.
 *
 * Only `scale` and `opacity` change while scrolling: both can be animated by the
 * compositor, so the cards don't have to be repainted on every frame. Only the card that's
 * being covered right now gets `will-change`: the cards are several screens tall together, and
 * Firefox ignores `will-change` once it would cover more than a few screens' worth of area.
 *
 * A card that's completely covered gets the `covered` class and a `coveredchange` event, so
 * its animations can pause.
 */
export const initDeck = () => {
  const slides = [...document.querySelectorAll<HTMLElement>('.deck .slide')];
  if (!slides.length) return;

  const still = prefersReducedMotion();
  const narrow = window.matchMedia('(max-width: 760px)');
  const shades = slides.map((slide) => {
    const shade = document.createElement('div');
    shade.className = 'shade';
    shade.setAttribute('aria-hidden', 'true');
    slide.append(shade);
    return shade;
  });
  const last = slides.map(() => -1);
  const hidden = slides.map(() => false);

  let starts: number[] = [];
  let gaps: number[] = [];
  let frame = 0;

  const measure = () => {
    let y = 0;
    gaps = [];
    starts = slides.map((slide) => {
      const gap = parseFloat(getComputedStyle(slide).marginBottom) || 0;
      gaps.push(gap);
      const stick = Math.min(
        gap,
        window.innerHeight - slide.offsetHeight - gap,
      );
      slide.style.setProperty('--stick', `${stick}px`);
      const start = y;
      y += slide.offsetHeight + gap;
      return start;
    });
  };

  const update = () => {
    frame = 0;
    if (still) return;
    const viewport = window.innerHeight;
    const shrink = narrow.matches ? 0.05 : 0.07;
    slides.forEach((slide, i) => {
      const next = starts[i + 1];
      // 0 when the next card's top is at the bottom of the screen, 1 when it has come to rest
      // at the top (one gap below it), where it hides this card completely
      const covered =
        next === undefined
          ? 0
          : clamp(
              (window.scrollY - (next - viewport)) / (viewport - gaps[i + 1]),
              0,
              1,
            );
      if (covered === last[i]) return;
      last[i] = covered;
      const moving = covered > 0 && covered < 1;
      slide.style.willChange = moving ? 'scale, opacity' : '';
      shades[i].style.willChange = moving ? 'opacity' : '';
      slide.style.scale = covered ? String(1 - covered * shrink) : '';
      shades[i].style.opacity = String(covered * 0.35);
      // barely fades at first, then drops away steeply, so nothing of it is left peeking out
      // above the next card once that one is at rest
      slide.style.opacity = covered ? String(1 - covered ** 6) : '';
      const isHidden = covered === 1;
      if (isHidden !== hidden[i]) {
        hidden[i] = isHidden;
        slide.classList.toggle('covered', isHidden);
        slide.dispatchEvent(
          new CustomEvent('coveredchange', { detail: isHidden }),
        );
      }
    });
  };

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };

  // slides change height as web fonts arrive and the layout reflows
  const observer = new ResizeObserver(() => {
    measure();
    schedule();
  });
  slides.forEach((slide) => observer.observe(slide));
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', () => {
    measure();
    last.fill(-1);
    schedule();
  });
};
