/** Fades `.r` elements in the first time they scroll into view. */
export const initReveals = () => {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in');
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.2 },
  );
  document.querySelectorAll('.r').forEach((el) => observer.observe(el));
};
