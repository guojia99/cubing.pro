// The first frame after returning to the page has zero elapsed time.
export function observeFrames(node: HTMLCanvasElement, advance: (delta: number, reduced: boolean) => boolean,
  { prerender = false, minInterval = 0 } = {}) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false, last = 0, raf = 0;
  const tick = (now: number) => {
    const delta = last ? now - last : 0;
    if (!last || delta >= minInterval) {
      last = now;
      if (!advance(delta / 1000, query.matches)) return;
    }
    raf = requestAnimationFrame(tick);
  };
  const resume = () => {
    cancelAnimationFrame(raf); last = 0;
    if ((visible || (query.matches && prerender)) && !document.hidden) raf = requestAnimationFrame(tick);
  };
  const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); });
  observer.observe(node);
  document.addEventListener("visibilitychange", resume);
  query.addEventListener("change", resume);
  const dispose = () => {
    observer.disconnect(); cancelAnimationFrame(raf);
    document.removeEventListener("visibilitychange", resume);
    query.removeEventListener("change", resume);
  };
  return { resume, dispose };
}
