/** Months since year 0, from "YYYY-MM"; a missing date means the current month. */
const monthIndex = (ym: string | undefined, now: number) =>
  ym ? Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 : now;

const formatDuration = (months: number) => {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [
    years && `${years} yr${years > 1 ? 's' : ''}`,
    rest && `${rest} mo${rest > 1 ? 's' : ''}`,
  ]
    .filter(Boolean)
    .join(' ');
};

interface Entry {
  el: HTMLElement;
  org: string;
  orgName: string;
  start: number;
  end: number;
}

/**
 * Draws the CV to scale: the top of the rail is today and time runs downward. Each entry's
 * card is as tall as the time it covers; employers get a coloured band beside the axis.
 * As the rail scrolls through the screen a line fills it and lights up what it passes.
 */
export const initCv = () => {
  const rail = document.querySelector<HTMLElement>('[data-rail]');
  if (!rail) return;

  const today = new Date();
  const now = today.getFullYear() * 12 + today.getMonth();
  const entries: Entry[] = [...rail.querySelectorAll<HTMLElement>('.rc')].map(
    (el) => ({
      el,
      org: el.dataset.org ?? '',
      orgName: el.querySelector('p')?.textContent?.trim() ?? '',
      start: monthIndex(el.dataset.start, now),
      end: monthIndex(el.dataset.end, now),
    }),
  );
  if (!entries.length) return;

  // durations for jobs (education keeps its plain year range)
  for (const entry of entries) {
    const slot = entry.el.querySelector('[data-duration]');
    if (!slot) continue;
    const bold = document.createElement('b');
    bold.textContent = formatDuration(entry.end - entry.start + 1);
    slot.replaceChildren(' · ', bold);
  }

  const orgs = new Map<string, { name: string; start: number; end: number }>();
  for (const entry of entries) {
    const org = orgs.get(entry.org);
    if (org) {
      org.start = Math.min(org.start, entry.start);
      org.end = Math.max(org.end, entry.end);
    } else {
      orgs.set(entry.org, {
        name: entry.orgName,
        start: entry.start,
        end: entry.end,
      });
    }
  }

  const firstYear = Math.floor(Math.min(...entries.map((e) => e.start)) / 12);
  const decor = document.createElement('div');
  decor.setAttribute('aria-hidden', 'true');
  rail.prepend(decor);

  const layout = () => {
    // multiples of 12, so every month is a whole number of pixels (fractional positions make
    // thin lines flicker in Firefox while the card shrinks); the same as the ruler's --year
    const yearHeight = window.innerWidth < 600 ? 84 : 72;
    const monthHeight = yearHeight / 12;
    const topOf = (month: number) => (now - month) * monthHeight;
    const height = (now - firstYear * 12 + 1) * monthHeight;

    const parts = ['<div class="track"><div class="fill"></div></div>'];
    for (let year = today.getFullYear(); year >= firstYear; year--) {
      const top = year === today.getFullYear() ? 0 : topOf(year * 12 + 11);
      parts.push(
        `<div class="tick" style="top:${top}px"></div>`,
        `<span class="yr" data-node style="top:${Math.max(top, 8)}px">${year}</span>`,
      );
    }
    for (const [key, org] of orgs) {
      const top = topOf(org.end);
      const h = (org.end - org.start + 1) * monthHeight;
      const label = h > 120 ? org.name : '';
      parts.push(
        `<div class="band" data-node data-org="${key}" style="top:${top + 3}px;height:${h - 6}px;--length:${Math.round(h - 6)}">${label}</div>`,
      );
    }
    decor.innerHTML = parts.join('');
    fill = decor.querySelector<HTMLElement>('.fill');
    lastFill = -1;

    for (const entry of entries) {
      entry.el.style.top = `${topOf(entry.end)}px`;
      entry.el.style.height = `${(entry.end - entry.start + 1) * monthHeight}px`;
      entry.el.dataset.node = '';
    }
    rail.style.height = `${height}px`;
    rail.classList.add('is-ready');
    measure();
  };

  // The line is filled down to a reading line on the screen, and whatever passes that line
  // lights up.
  const card = rail.closest<HTMLElement>('.slide');
  let observer: IntersectionObserver | undefined;
  let read = 0;
  let fill: HTMLElement | null = null;
  let lastFill = -1;
  let frame = 0;

  // Measured on every frame rather than with a sticky element: Safari on iOS only partly
  // repainted the sticky cover (inside the sticky, scaled card) while its toolbars collapsed
  // or expanded. The rect is the scaled one, so it also stays right while the card recedes.
  const paint = () => {
    frame = 0;
    if (!fill) return;
    const rect = rail.getBoundingClientRect();
    const ratio = rect.height
      ? Math.min(1, Math.max(0, (read - rect.top) / rect.height))
      : 0;
    if (ratio === lastFill) return;
    lastFill = ratio;
    fill.style.scale = `1 ${ratio}`;
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };

  const measure = () => {
    const viewport = window.innerHeight;
    // the reading line sits a little below the middle of the screen, unless the card sticks (see deck.ts) before
    // the end of the rail gets that high: then it goes just below where the rail ends up, so
    // the line can always fill completely
    let line = viewport * 0.58;
    if (card) {
      const gap = parseFloat(getComputedStyle(card).marginBottom) || 0;
      const stick = Math.min(gap, viewport - card.offsetHeight - gap);
      let offset = 0; // layout offsets, which the card's scaling doesn't affect
      for (
        let el: HTMLElement | null = rail;
        el && el !== card;
        el = el.offsetParent as HTMLElement | null
      ) {
        offset += el.offsetTop;
      }
      line = Math.max(line, stick + offset + rail.offsetHeight + 4);
    }
    line = Math.round(Math.min(line, viewport - 2));
    schedule();
    if (line === read && observer) return;
    read = line;

    // anything above the reading line is lit (the huge top margin catches nodes that were
    // scrolled past in one go)
    observer?.disconnect();
    observer = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          if (!record.isIntersecting) continue;
          record.target.classList.add('lit');
          observer?.unobserve(record.target);
        }
      },
      { rootMargin: `100000px 0px ${read - viewport}px 0px` },
    );
    for (const node of rail.querySelectorAll('[data-node]:not(.lit)')) {
      observer.observe(node);
    }
  };

  // heights change as web fonts arrive
  if (card) new ResizeObserver(measure).observe(card);

  window.addEventListener('scroll', schedule, { passive: true });

  let wasNarrow = window.innerWidth < 600;
  window.addEventListener('resize', () => {
    const narrow = window.innerWidth < 600;
    if (narrow !== wasNarrow) {
      observer?.disconnect();
      observer = undefined;
      layout();
    } else {
      measure();
    }
    wasNarrow = narrow;
  });
  layout();
};
