// banner timers).
//
// main.js toggles body.is-tip-paused every frame from tips.js tipPausesGame(); this module only READS that
// class (no tips / hud imports, no game state). It keeps a "UI clock" that stops while the class is on:
//   uiNow()                    ms, like performance.now() but frozen while a live tip pauses the night
//   isUiPaused()               true while the class is on
//   pausableTimeout(fn, ms)    like setTimeout, but only counts down while not paused; returns a handle
//                              with cancel(). Never paused => it fires after `ms` exactly like setTimeout.
// Pause edges are caught by a MutationObserver on <body class>, so a pause that starts and ends between two
// checks is still subtracted. (Without MutationObserver it falls back to sampling the class at each check.)

const PAUSE_CLASS = 'is-tip-paused';
const POLL_MS = 100; // re-check interval while paused

let pausedTotal = 0;     // ms spent paused so far (closed pauses)
let pausedSince = null;  // performance.now() at the start of the current pause, or null
let observing = false;

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

export function isUiPaused() {
  return typeof document !== 'undefined' && Boolean(document.body) && document.body.classList.contains(PAUSE_CLASS);
}

// Bring the pause bookkeeping up to date with the class (idempotent; safe to call any time).
function sync() {
  const p = isUiPaused();
  const t = now();
  if (p && pausedSince == null) pausedSince = t;
  else if (!p && pausedSince != null) { pausedTotal += t - pausedSince; pausedSince = null; }
}

function ensureObserver() {
  if (observing || typeof document === 'undefined' || !document.body || typeof MutationObserver === 'undefined') return;
  observing = true;
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  sync();
}

// UI clock in ms: wall clock minus every paused stretch (frozen while paused).
export function uiNow() {
  ensureObserver();
  sync();
  const t = now();
  return t - pausedTotal - (pausedSince != null ? t - pausedSince : 0);
}

export function pausableTimeout(fn, ms) {
  const deadline = uiNow() + Math.max(0, Number(ms) || 0);
  let id = 0;
  let done = false;
  const check = () => {
    id = 0;
    if (done) return;
    if (isUiPaused()) { sync(); id = setTimeout(check, POLL_MS); return; }
    const left = deadline - uiNow();
    if (left > 0.5) { id = setTimeout(check, left); return; }
    done = true;
    fn();
  };
  id = setTimeout(check, Math.max(0, Number(ms) || 0));
  return {
    cancel() { done = true; if (id) { clearTimeout(id); id = 0; } }
  };
}
