/* CD-MARTA Campaign Link Manager v1.1. No analytics or storage here. */
(() => {
  'use strict';
  const link = document.querySelector('a[href]');
  if (!link) return;
  const target = new URL(link.href);
  if (target.origin !== location.origin || target.pathname !== '/') return;
  let original = 'unavailable';
  try {
    const ref = new URL(document.referrer);
    if (['https:', 'http:'].includes(ref.protocol) && ref.hostname !== location.hostname &&
        /^(?=.{1,253}$)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(ref.hostname)) {
      original = ref.protocol + '//' + ref.hostname;
    }
  } catch (_) { /* no referrer supplied */ }
  // Fragment is not sent in HTTP requests. No path, query or personal identifier.
  target.hash = new URLSearchParams({ cdm_ref: original }).toString();
  location.replace(target.href);
})();
