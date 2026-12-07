// "Start when first looked at, then keep going." Each animation on the home page waits for the first time
// its section is on screen, begins from its first frame, and from then on never pauses or restarts: it keeps
// running while it is out of sight, so scrolling back finds it where it would be, not jumping.

/** Resolves the first time `el` is on screen (`threshold` of it showing), and never again. */
export function firstView(el, { threshold = 0.25 } = {}) {
  return new Promise((resolve) => {
    if (!el || !('IntersectionObserver' in window)) { resolve(); return; }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      resolve();
    }, { threshold });
    observer.observe(el);
  });
}

/**
 * CSS animations inside [data-start-on-view] wait on their first frame (site.css) until the section is
 * first looked at; this adds the `running` class that lets them run, for good.
 */
export function startSectionsOnView(root = document) {
  for (const section of root.querySelectorAll('[data-start-on-view]')) {
    firstView(section, { threshold: 0.15 }).then(() => section.classList.add('running'));
  }
}
