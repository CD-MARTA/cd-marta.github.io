/* CD-MARTA 2027 - optional, consent-based Umami analytics v1.1. */
(() => {
  'use strict';
  const HOST = 'cd-marta.github.io';
  const WEBSITE_ID = '4b9c8f8c-3c3c-4a96-b59f-f7db561afd99';
  const STORAGE_KEY = 'cd_marta_analytics_choice_v1';
  const MAX_AGE = 180 * 24 * 60 * 60 * 1000;
  const banner = document.getElementById('analytics-preferences');
  const settings = document.getElementById('analytics-settings');
  const status = document.getElementById('analytics-status');
  if (!banner || !settings || !status) return;
  const sections = {
    about: 'about', topics: 'topics', contributions: 'contributions',
    dates: 'dates', submission: 'submission', organizers: 'organizers',
    'program-committee': 'committee', 'looking-forward': 'looking_forward'
  };
  const sectionState = Object.entries(sections).map(([id, name]) => ({
    el: document.getElementById(id), name, streak: 0, total: 0
  })).filter(item => item.el);
  const sent = new Set();
  const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id'];
  const original = new URL(location.href);
  const campaign = new URLSearchParams();
  for (const key of campaignKeys) {
    const value = original.searchParams.get(key);
    if (value && /^[a-zA-Z0-9_.-]{1,80}$/.test(value)) campaign.set(key, value);
  }
  // Only the canonical page path and non-personal campaign labels are submitted.
  const pageUrl = '/' + (campaign.size ? '?' + campaign.toString() : '');
  // Preserve the external referrer captured before the short-link redirect.
  // Never send the fragment or the full referring URL to Umami.
  function externalOrigin(value) {
    try {
      const ref = new URL(value);
      if (['https:', 'http:'].includes(ref.protocol) && ref.hostname !== HOST &&
          /^(?=.{1,253}$)[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(ref.hostname)) {
        return ref.protocol + '//' + ref.hostname;
      }
    } catch (_) { /* unavailable */ }
    return '';
  }
  const fragment = new URLSearchParams(original.hash.slice(1));
  const redirected = fragment.has('cdm_ref') && campaign.size > 0;
  let referrer = externalOrigin(document.referrer);
  if (redirected) {
    const captured = fragment.get('cdm_ref');
    // Explicit unavailable must not turn the internal redirect into a referrer.
    referrer = captured === 'unavailable' ? '' : externalOrigin(captured);
    try {
      const cleaned = new URL(location.href);
      cleaned.hash = '';
      history.replaceState(history.state, '', cleaned.href);
    } catch (_) { /* tracking URL is still sanitized */ }
  }
  const arrivalData = {
    ...Object.fromEntries(campaign),
    original_referrer: referrer ? new URL(referrer).hostname : 'unavailable',
    referrer_status: referrer ? 'observed' : 'unavailable',
    arrival_method: redirected ? 'short_link' : 'direct_url'
  };
  let choice = null, loading = false, ready = false, timer = null;
  let pageSent = false, elapsed = 0, lastTick = null;
  const observed = new Set();
  let observer = null;
  const eligible = () => choice === 'allow' && location.hostname === HOST;
  const enabled = () => eligible() && ready && typeof window.umami?.track === 'function';

  function readChoice() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && ['allow', 'decline'].includes(saved.value) &&
          Number.isFinite(saved.time) && Date.now() >= saved.time &&
          Date.now() - saved.time < MAX_AGE) return saved.value;
    } catch (_) { /* storage disabled */ }
    return null;
  }
  function saveChoice(value) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ value, time: Date.now() })); }
    catch (_) { /* current-page choice still works */ }
  }
  function track(name, data) {
    if (!enabled()) return false;
    try {
      const request = window.umami.track(props => {
        const payload = { ...props, url: pageUrl, referrer };
        if (name) payload.name = name;
        if (name && data) payload.data = data;
        return payload;
      });
      if (request && typeof request.catch === 'function') request.catch(() => {});
      return true;
    } catch (_) { return false; }
  }
  function once(name, data) {
    if (!sent.has(name) && track(name, data)) sent.add(name);
  }
  function resetStreaks() { sectionState.forEach(s => { s.streak = 0; }); }
  function sample() {
    const now = performance.now();
    if (!enabled() || document.visibilityState !== 'visible') {
      lastTick = null; resetStreaks(); return;
    }
    const delta = lastTick === null ? 0 : Math.min(now - lastTick, 1000);
    lastTick = now;
    elapsed += delta;
    for (const seconds of [30, 60, 120, 300]) {
      if (elapsed >= seconds * 1000) once(`engagement_${seconds}s`);
    }
    const header = document.querySelector('header');
    const top = Math.max(0, header ? header.getBoundingClientRect().bottom : 0);
    const bottom = Math.max(top, Math.min(window.innerHeight, banner.hidden ? window.innerHeight : banner.getBoundingClientRect().top));
    const available = bottom - top;
    for (const s of sectionState) {
      const rect = s.el.getBoundingClientRect();
      const height = Math.max(0, Math.min(rect.bottom, bottom) - Math.max(rect.top, top));
      const visible = (!observer || observed.has(s.el)) && available > 0 && rect.height > 0 &&
        height >= 0.30 * Math.min(rect.height, available) && rect.right > 0 && rect.left < innerWidth;
      if (!visible) { s.streak = 0; continue; }
      s.streak += delta;
      s.total += delta;
      if (s.streak >= 2000) once(`section_view_${s.name}`);
      for (const seconds of [15, 30, 60]) {
        if (s.total >= seconds * 1000) once(`section_time_${s.name}_${seconds}s`);
      }
    }
  }
  function startSampling() {
    if (timer !== null) return;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) observed.add(entry.target);
          else observed.delete(entry.target);
        }
      });
      sectionState.forEach(s => observer.observe(s.el));
    }
    lastTick = null;
    timer = setInterval(sample, 500);
  }
  function stopSampling() {
    if (timer !== null) clearInterval(timer);
    timer = null; lastTick = null; resetStreaks();
    if (observer) observer.disconnect();
    observer = null; observed.clear();
  }
  function start() {
    if (!eligible()) return;
    if (ready) {
      if (!pageSent) pageSent = track();
      if (pageSent && campaign.size) once('campaign_arrival', arrivalData);
      startSampling();
      status.textContent = 'Optional analytics: enabled.';
      return;
    }
    if (loading) return;
    loading = true;
    const script = document.createElement('script');
    script.src = 'https://cloud.umami.is/script.js';
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.dataset.websiteId = WEBSITE_ID;
    script.dataset.domains = HOST;
    script.dataset.autoTrack = 'false';
    script.onload = () => {
      loading = false;
      ready = typeof window.umami?.track === 'function';
      if (eligible() && ready) start();
      else if (eligible()) status.textContent = 'Optional analytics: unavailable.';
    };
    script.onerror = () => {
      loading = false; ready = false; script.remove();
      if (eligible()) status.textContent = 'Optional analytics: unavailable.';
    };
    document.head.appendChild(script);
  }
  function setChoice(value, persist = true) {
    choice = value;
    if (persist) saveChoice(value);
    banner.hidden = value !== null;
    if (eligible()) {
      status.textContent = 'Optional analytics: enabled by preference.';
      start();
    } else {
      stopSampling();
      status.textContent = value === 'allow' ? 'Optional analytics: unavailable on this domain.' : 'Optional analytics: disabled.';
    }
  }
  banner.querySelector('[data-analytics-choice="allow"]').addEventListener('click', () => {
    setChoice('allow'); settings.focus({ preventScroll: true });
  });
  banner.querySelector('[data-analytics-choice="decline"]').addEventListener('click', () => {
    setChoice('decline'); settings.focus({ preventScroll: true });
  });
  settings.hidden = false;
  settings.addEventListener('click', () => {
    banner.hidden = false;
    banner.querySelector('[data-analytics-choice="decline"]').focus({ preventScroll: true });
  });
  document.addEventListener('visibilitychange', () => { lastTick = null; resetStreaks(); });
  window.addEventListener('storage', e => {
    if (e.key === STORAGE_KEY || e.key === null) setChoice(readChoice(), false);
  });
  window.addEventListener('pagehide', stopSampling);
  window.addEventListener('pageshow', () => { if (eligible()) start(); });

  function eventFor(link) {
    if (link.protocol === 'mailto:') return 'contact_click';
    if (link.hostname === 'cmt3.research.microsoft.com' && /^\/FG2027\/?$/i.test(link.pathname)) return 'cmt_click';
    if (link.hostname === 'cmt3.research.microsoft.com' && link.pathname.includes('account-creation')) return 'cmt_account_guide_click';
    if (link.hostname === 'www.overleaf.com' || link.hostname === 'overleaf.com') return 'template_overleaf_click';
    if (/FG2027_LaTeX_template\.zip$/i.test(link.pathname)) return 'template_latex_click';
    if (link.hostname === 'docs.google.com' && link.pathname.startsWith('/document/')) return 'template_word_click';
    if (/Ethical-Impact-Guidelines-for-Submissions\.pdf$/i.test(link.pathname)) return 'ethics_guidelines_click';
    if (link.hostname === 'fg2027.ieee-biometrics.org') return 'fg_website_click';
    return null;
  }
  function handleLink(event) {
    if (!enabled() || (event.type === 'auxclick' && event.button !== 1)) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link) return;
    const name = eventFor(link);
    if (name) track(name);
  }
  document.addEventListener('click', handleLink, true);
  document.addEventListener('auxclick', handleLink, true);
  setChoice(readChoice(), false);
})();
