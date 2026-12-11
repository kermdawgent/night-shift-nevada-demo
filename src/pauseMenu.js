//
// isNightFrozen() (= a live tip pauses OR the player paused) each frame, skips sim steps, silences the audio
// loops and toggles body.is-tip-paused, so uiPause.js freezes toasts / banners / CIVNET exactly as for a tip.
//
// Rules:
//   - The user pause can only be ON while sim.phase === 'LIVE'. isUserPaused() is derived against the phase,
//     and syncPauseMenu() (every frame) drops the flag the moment the phase leaves LIVE.
//   - Opened from the PAUSE button (fixed, right edge, z 48: above the tip shield 43 so it works while a tip
//     is up) or Escape in COMMAND view (main.js keydown). Closed only by RESUME, the close button or Escape:
//     tapping the dimmed shield does nothing (no accidental resume).
//   - #pauseShield (z 46) swallows pointer / touch / wheel / drag outside the panel (47): no placement,
//     targeting, deck drags or tool buttons while paused. While paused, roundU.css lifts the tip ring / card
//     to 48 / 49 so GOT IT / SKIP / TURN OFF TIPS always stay on top.
//   - The controls list is generated from keybinds.js (the same table main.js matches keys against).
//
// Import graph: pauseMenu -> state, tips, keybinds. tips.js must never import this module.

import { sim } from './state.js';
import { tipPausesGame } from './tips.js';
import { KEYBINDS, MOUSE_TOUCH, keysLabel } from './keybinds.js';

let userPaused = false;
let hooks = { isBlocked: () => false, onPause: null };
let inited = false;
let btnEl = null, shieldEl = null, panelEl = null, listEl = null, resumeEl = null, closeEl = null;
let moreEl = null;
let placedAt = 0;
let btnShown = false;   // last showBtn (live, not paused, nothing blocking)
let tipUp = false;      // #tipCard visible at the last sync (a change forces a re-placement)
let tipCovered = false;
let btnW = 84, btnH = 36; // last measured button size (the button may be hidden while it is placed)

export function isUserPaused() {
  return userPaused && sim.phase === 'LIVE';
}
// Combined freeze: a live tip OR the player's pause.
export function isNightFrozen() {
  return tipPausesGame() || isUserPaused();
}
export function isPauseMenuOpen() {
  return isUserPaused() && Boolean(panelEl) && !panelEl.hidden;
}
// The pause can start only mid-shift with no Theater / briefing / R&D / lightbox up (main.js isBlocked hook).
export function canUserPause() {
  return sim.phase === 'LIVE' && !hooks.isBlocked();
}

export function setUserPaused(on) {
  const want = Boolean(on) && canUserPause();
  if (want === userPaused) { syncPauseMenu(); return isUserPaused(); }
  userPaused = want;
  if (want && typeof hooks.onPause === 'function') {
    try { hooks.onPause(); } catch (err) { console.error('pause hook', err); }
  }
  syncPauseMenu();
  if (want) takeFocus();
  return isUserPaused();
}
export function toggleUserPause() {
  return setUserPaused(!isUserPaused());
}

// Keyboard focus follows the menu. A live tip card keeps focus if it has it (tips.js owns the keyboard then).
function takeFocus() {
  if (!resumeEl) return;
  const tip = document.getElementById('tipCard');
  const a = document.activeElement;
  if (tip && a && tip.contains(a)) return;
  if (a && a !== document.body && !panelEl.contains(a) && typeof a.blur === 'function') a.blur();
  if (!tipPausesGame()) resumeEl.focus({ preventScroll: true });
}
function releaseFocus(hadFocus) {
  if (!hadFocus) return;
  const tip = tipPausesGame() ? document.getElementById('tipCard') : null;
  const c = tip || document.getElementById('simCanvas');
  if (c) c.focus({ preventScroll: true });
}

// overflows and is not scrolled to the bottom; same rule as tips.js updateCue for .tip-more.
function updateListCue() {
  if (!listEl || !moreEl) return;
  const over = listEl.scrollHeight - listEl.clientHeight > 2;
  const atEnd = listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 2;
  const hide = !over || atEnd;
  if (moreEl.hidden !== hide) moreEl.hidden = hide;
}

// Every frame (main.js frame): phase guard, body classes, element visibility, button placement.
export function syncPauseMenu() {
  if (!inited) return;
  if (userPaused && sim.phase !== 'LIVE') userPaused = false;
  const live = sim.phase === 'LIVE';
  const paused = isUserPaused();
  const body = document.body;
  if (body.classList.contains('is-live') !== live) body.classList.toggle('is-live', live);
  if (body.classList.contains('is-user-paused') !== paused) body.classList.toggle('is-user-paused', paused);
  if (panelEl.hidden === paused) {
    const hadFocus = panelEl.contains(document.activeElement);
    panelEl.hidden = !paused;
    shieldEl.hidden = !paused;
    if (!paused) releaseFocus(hadFocus);
    else updateListCue();
  }
  // A tip dismissed on top of the open menu hands focus to the canvas (tips.js hideCard); bring it back here.
  if (paused && !tipPausesGame()) {
    const a = document.activeElement;
    if (!a || a === document.body || a.id === 'simCanvas') resumeEl.focus({ preventScroll: true });
  }
  const showBtn = live && !paused && !hooks.isBlocked();
  if (showBtn !== btnShown) { btnShown = showBtn; placedAt = 0; }
  const tip = document.getElementById('tipCard');
  const tipNow = Boolean(tip && !tip.hidden);
  if (tipNow !== tipUp) { tipUp = tipNow; placedAt = 0; if (!tipNow) tipCovered = false; }
  if (showBtn) placeButton();
  else tipCovered = false;
  // Hidden while the night is not live / paused / blocked, or while it would sit on top of a tip card
  // (portrait phones: a full-width tip leaves no free spot). It comes back once the tip is dismissed.
  const wantBtn = showBtn && !tipCovered;
  if (btnEl.hidden === wantBtn) btnEl.hidden = !wantBtn;
}

// ---------------------------------------------------------------------------
// Button placement: right edge of the map, vertically centred between the right-hand top stack (toggles,
// capture count, score, objective card) and the deck. Steps left of / around anything sitting there at that
// height (desktop toast column, landscape pinned PAY OFF strip, a tip card). Re-measured at most 4x / s.
// ---------------------------------------------------------------------------
function vis(el) {
  if (!el || el.hidden) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
}
function placeButton() {
  const t = performance.now();
  if (placedAt && t - placedAt < 250) return;
  placedAt = t;
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  if (btnEl.offsetWidth > 0 && btnEl.offsetHeight > 0) { btnW = btnEl.offsetWidth; btnH = btnEl.offsetHeight; }
  const bw = btnW;
  const bh = btnH;
  const vz = vis(document.getElementById('viewport-zone'));
  const mapLeft = vz ? Math.max(0, vz.left) : 0;
  const mapRight = vz ? Math.min(vw, vz.right) : vw;
  let right = Math.max(8, vw - mapRight + 8);
  const deck = vis(document.querySelector('.deck'));
  const bottomY = deck ? Math.min(vh, deck.top) : vh;
  let topY = 0;
  for (const sel of ['.hud-tr .mute-row', '.hud-tr .gallery', '.hud-hero', '#missionHud', '.topbar .telemetry']) {
    const r = vis(document.querySelector(sel));
    if (r && r.right > vw - right - bw - 8 && r.bottom < bottomY) topY = Math.max(topY, r.bottom);
  }
  const lo = topY + 6, hi = bottomY - bh - 6;
  let y = Math.round((topY + bottomY - bh) / 2);
  y = hi >= lo ? Math.max(lo, Math.min(hi, y)) : Math.max(4, Math.min(vh - bh - 4, hi));
  const obstacles = ['.hud-right', '#toastFeed', '#tipCard'];
  for (let pass = 0; pass < 2; pass++) {
    for (const sel of obstacles) {
      const r = vis(document.querySelector(sel));
      if (!r) continue;
      const x1 = vw - right, x0 = x1 - bw;
      if (!(r.top < y + bh && r.bottom > y && r.left < x1 && r.right > x0)) continue;
      if (r.left - bw - 8 >= mapLeft + 8) right = vw - r.left + 8;            // left of it, still over the map
      else if (r.bottom + 6 + bh <= bottomY - 6) y = Math.round(r.bottom + 6); // below it, above the deck
      else if (r.top - 6 - bh >= lo) y = Math.round(r.top - 6 - bh);          // above it, below the top stack
      // else: nowhere free at this size (another obstacle: the button stays put; the tip card: see below)
    }
  }
  const top = Math.max(4, y);
  btnEl.style.top = `${top}px`;
  btnEl.style.right = `${Math.round(right)}px`;
  // so it never covers the card's text / actions row. Re-checked on every placement pass.
  const tr = vis(document.getElementById('tipCard'));
  const x1 = vw - right, x0 = x1 - bw;
  tipCovered = Boolean(tr && tr.top < top + bh && tr.bottom > top && tr.left < x1 && tr.right > x0);
}

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function buildList() {
  const frag = document.createDocumentFragment();
  frag.append(el('div', 'pm-kicker mono', 'CONTROLS'));
  const group = (title, rows) => {
    frag.append(el('h3', 'pm-group mono', title));
    const dl = el('dl', 'pm-rows');
    for (const [k, v] of rows) {
      const row = el('div', 'pm-row');
      row.append(el('dt', 'pm-key mono', k), el('dd', 'pm-what', v));
      dl.append(row);
    }
    frag.append(dl);
  };
  group('MOUSE / TOUCH', MOUSE_TOUCH.map(m => [m.input, m.label]));
  group('KEYBOARD', KEYBINDS.map(b => [keysLabel(b), b.label]));
  return frag;
}

export function initPauseMenu(opts = {}) {
  if (inited) return;
  if (typeof opts.isBlocked === 'function') hooks.isBlocked = opts.isBlocked;
  if (typeof opts.onPause === 'function') hooks.onPause = opts.onPause;

  shieldEl = el('div', 'pause-shield');
  shieldEl.id = 'pauseShield';
  shieldEl.hidden = true;
  shieldEl.setAttribute('aria-hidden', 'true');
  // Swallow everything outside the panel. Tapping here never resumes (only RESUME / close / Escape do).
  // pointerup / pointercancel are not stopped, so a drag that began before the pause still ends cleanly in
  // renderMap (main.js's pod pointerup guard cancels a recording instead of capturing while paused).
  const swallow = ev => { ev.preventDefault(); ev.stopPropagation(); };
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'wheel', 'dragenter', 'dragover', 'drop']) {
    shieldEl.addEventListener(type, swallow, { passive: false });
  }
  for (const type of ['pointerup', 'pointercancel']) shieldEl.addEventListener(type, ev => ev.preventDefault());

  panelEl = el('div', 'pause-menu');
  panelEl.id = 'pauseMenu';
  panelEl.hidden = true;
  panelEl.setAttribute('role', 'dialog');
  panelEl.setAttribute('aria-modal', 'true');
  panelEl.setAttribute('aria-labelledby', 'pauseTitle');
  const head = el('div', 'pm-head');
  const titles = el('div', 'pm-titles');
  const title = el('h2', 'pm-title mono', 'PAUSED');
  title.id = 'pauseTitle';
  titles.append(title, el('p', 'pm-sub mono', 'The night is frozen.'));
  closeEl = el('button', 'btn pm-close', '✕');
  closeEl.type = 'button';
  closeEl.setAttribute('aria-label', 'Resume');
  closeEl.title = 'Resume (Esc)';
  head.append(titles, closeEl);
  listEl = el('div', 'pm-list');
  listEl.tabIndex = 0;
  listEl.setAttribute('aria-label', 'Controls');
  listEl.append(buildList());
  listEl.addEventListener('scroll', updateListCue, { passive: true });
  moreEl = el('div', 'pm-more mono');
  moreEl.hidden = true;
  moreEl.setAttribute('aria-hidden', 'true');
  moreEl.append(el('span', 'pm-more-cue', 'MORE ▾'));
  const actions = el('div', 'pm-actions');
  resumeEl = el('button', 'btn btn-accent pm-resume', 'RESUME');
  resumeEl.type = 'button';
  actions.append(resumeEl);
  panelEl.append(head, listEl, moreEl, actions);
  window.addEventListener('resize', () => { if (!panelEl.hidden) updateListCue(); });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => updateListCue()).observe(listEl);

  btnEl = el('button', 'btn pause-btn mono');
  btnEl.id = 'pauseBtn';
  btnEl.type = 'button';
  btnEl.hidden = true;
  btnEl.setAttribute('aria-label', 'Pause');
  btnEl.title = 'Pause the night (Esc in command view)';
  btnEl.append(el('span', 'pause-glyph', '❚❚'), el('span', 'pause-label', 'PAUSE'));

  const resume = ev => { ev.stopPropagation(); setUserPaused(false); };
  resumeEl.addEventListener('click', resume);
  closeEl.addEventListener('click', resume);
  btnEl.addEventListener('click', ev => { ev.stopPropagation(); setUserPaused(true); });
  // The panel's own taps never reach the game behind it.
  for (const type of ['pointerdown', 'mousedown', 'contextmenu', 'dblclick']) {
    panelEl.addEventListener(type, ev => ev.stopPropagation());
  }
  panelEl.addEventListener('contextmenu', ev => ev.preventDefault());

  // Keyboard while the menu is open (capture phase). A live tip on top owns the keyboard (tips.js capture
  // listener), so do nothing while it pauses or once it has handled the key. Escape = Resume is in main.js.
  window.addEventListener('keydown', ev => {
    if (!isPauseMenuOpen() || ev.defaultPrevented || tipPausesGame()) return;
    const inPanel = panelEl.contains(ev.target);
    if (ev.key === 'Tab') {
      // Focus trap: Resume -> close -> controls list -> Resume (Shift+Tab reverses).
      const ring = [resumeEl, closeEl, listEl];
      const i = ring.indexOf(document.activeElement);
      const next = i < 0 ? 0 : (i + (ev.shiftKey ? ring.length - 1 : 1)) % ring.length;
      ev.preventDefault();
      ring[next].focus({ preventScroll: true });
      return;
    }
    // Space / Enter outside the panel must not click a HUD button that kept focus.
    if (!inPanel && (ev.key === 'Enter' || ev.key === ' ' || ev.code === 'Space')) ev.preventDefault();
  }, true);

  document.body.append(shieldEl, panelEl, btnEl);
  inited = true;
  syncPauseMenu();
}

export const pauseQa = {
  paused: () => isUserPaused(),
  frozen: () => isNightFrozen(),
  open: () => setUserPaused(true),
  resume: () => setUserPaused(false),
  toggle: () => toggleUserPause()
};
