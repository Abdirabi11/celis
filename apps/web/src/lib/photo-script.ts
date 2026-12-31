import { LOW_DATA_COOKIE } from './preferences';

/**
 * Runs in <head>, before the first photo is drawn, and decides which photos load. globals.css hides
 * the others, and browsers do not load a lazy photo that is not displayed.
 *
 * - `loading="lazy"` alone loads everything up to 2,500 pixels below the screen on slow networks:
 *   20 photos that may never be seen. Here a frame (`data-photo`) gets `data-near` when it is about
 *   to be seen.
 * - Low-data mode: <html> gets `data-low-data`. The server cannot do it, because cached pages are
 *   the same for everybody.
 *
 * Not a part of React, so that photos do not wait for the other scripts. Without scripts nothing is
 * hidden.
 */
function choosePhotos(cookie: string) {
  const { dataset } = document.documentElement;
  dataset.photos = 'near';
  if (document.cookie.split('; ').includes(`${cookie}=1`)) dataset.lowData = '';
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { intersectionRatio, target } of entries) {
        // The next photo of a gallery touches the edge of the first one: that is not near.
        if (intersectionRatio === 0) continue;
        observer.unobserve(target);
        target.setAttribute('data-near', '');
      }
    },
    { rootMargin: '50px', threshold: 0.01 },
  );
  new MutationObserver((changes) => {
    for (const { addedNodes } of changes) {
      for (const node of addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches('[data-photo]')) observer.observe(node);
        for (const frame of node.querySelectorAll('[data-photo]')) observer.observe(frame);
      }
    }
  }).observe(document, { childList: true, subtree: true });
}

/** As text for a <script>. */
export const PHOTO_SCRIPT = `(${choosePhotos.toString()})(${JSON.stringify(LOW_DATA_COOKIE)})`;
