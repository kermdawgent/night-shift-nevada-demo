//
// Game logic announces events on the bus (src/events.js); this module alone decides whether a tip is
// shown: tips on? already seen? right phase? no modal (briefing / Theater / R&D / debrief) open?
// Logic modules must never import this file. It touches the DOM and its own localStorage key only.
//
//   anchor  optional CSS selector of the control the tip explains (ring drawn while it is visible)
//   when    optional phase filter 'PRE_SHIFT' | 'LIVE' (omit = any phase)
// Triggers: bus event -> tip ids, or (payload) => ids (optional payload filter). A tip is shown at most once ever (until the
// player resets tips), one at a time from a queue, never stacked.
//
// tipPausesGame() is DERIVED from live state on every call (never a stored flag): LIVE phase + a current
// tip + the card element actually visible + no modal holding it. Anything that hides the card or leaves
// LIVE therefore un-pauses by construction. main.js frame() skips its fixed-step loop while it is true;
// #tipShield swallows map / HUD taps outside the card meanwhile. PAUSE_LIVE_TIPS = false turns it off.
//
// Storage: localStorage 'nightShift.tips.v1' = { v:1, off:boolean, seen:{ [id]: true } }, never inside
// the campaign save. Missing / unparsable / wrong shape / wrong version => { off:false, seen:{} }.
//
// (rAF while the card is visible, a 250 ms poll while a modal holds it); a LIVE tip queued during
// PRE_SHIFT no longer blocks other tips and does not keep an idle loop alive. Layout is recomputed only
// when the tip, viewport, phase or the anchor / objective card / deck rects change, so the card's own
// scroll position survives.

import { on, emit } from './events.js';
import { sim, fmtMoney, prefs } from './state.js';
import { ASSET, AIRSPACE } from './config.js';

const STORE_KEY = 'nightShift.tips.v1';
const VERSION = 1;

const slot = tool => `.deploy-slot[data-tool="${tool}"]`;

// "near a town", "over a road", "beside", "away from" ...). Say what a tool does and how to use it.
// Keep each text to one or two short sentences (<= 190 characters) and each title <= 30 characters;
// window.nightShift.tips.lint() checks lengths and the obvious placement words.
// Texts that quote a price or timing are getters so R&D upgrades are reflected.
export const TIPS = {
  // ---- first-time / general
  'fly-drone': {
    title: 'FLYING THE GLOBAL HAWK',
    text: 'Click the map to send the Global Hawk to orbit there, or drag to draw its path. During the shift, click a moving contact to follow it; click empty map to stop following.',
    when: 'PRE_SHIFT'
  },
  commence: {
    title: 'COMMENCE SHIFT',
    text: 'When you are ready, press COMMENCE SHIFT. The clock starts and the live tools appear.',
    anchor: '#shiftActionBtn',
    when: 'PRE_SHIFT'
  },
  'place-assets': {
    title: 'PLACING AND REMOVING ASSETS',
    text: 'Pick a tool in the pre-shift bar (or press its number), then click the map to place it. Right-click an asset, or select it and press Delete, to pick it up for a full supply refund.',
    when: 'PRE_SHIFT'
  },
  'cannon-aim': {
    title: 'AIMING A CANNON',
    text: 'With the cannon tool, click and drag from a cannon to turn its firing arc. Once the shift starts it is locked in place and fires on its own at identified hostiles in its arc.',
    when: 'PRE_SHIFT'
  },
  supplies: {
    title: 'SUPPLY BUDGET',
    text: "SUP is tonight's no-questions-asked supply budget. Placing past it risks a whistleblower; BUY +2 SUP raises the budget from the campaign bank instead.",
    anchor: '#supplyReadout',
    when: 'PRE_SHIFT'
  },
  unknowns: {
    title: 'UNKNOWN CONTACTS',
    text: 'Contacts begin as UNKNOWNs. Identify one with the Global Hawk camera before you act on it.',
    when: 'LIVE'
  },
  target: {
    title: 'TARGET',
    text: 'Press [ TARGET ] (or T) to open the camera on a contact. Esc or RETURN TO COMMAND goes back to the map.',
    anchor: '#podToggleBtn',
    when: 'LIVE'
  },
  'lock-unknown': {
    title: 'LOCKED ONTO AN UNKNOWN',
    text: 'Hold the camera on it until the ID completes. NEXT UNKNOWN (N) jumps to the next unidentified contact in view.',
    anchor: '#nextUnknownBtn',
    when: 'LIVE'
  },
  'camera-modes': {
    title: 'CAMERA VIEWS',
    text: 'C cycles the camera view (WHOT, BHOT, NVG, CCTV) and Z changes magnification. Use whichever shows the contact clearest.',
    anchor: '#polarityBtn',
    when: 'LIVE'
  },
  landing: {
    title: 'A CRAFT HAS LANDED',
    text: 'Open the camera on it and press Space to capture it before it lifts off; a capture can pay a bonus and give up intel.',
    when: 'LIVE'
  },
  'mq1-summon': {
    title: 'MQ-1 TASKED',
    text: 'The MQ-1 is on its way. A Hellfire only fires at a contact that has already been identified.',
    when: 'LIVE'
  },
  hellfire: {
    title: 'HELLFIRE',
    text: "The MQ-1 carries a limited number of Hellfires and rearms when it returns to base. H fires at the camera lock or the MQ-1's track.",
    anchor: '#hellfireBtn',
    when: 'LIVE'
  },
  'heat-high': {
    title: 'HEAT OVER 90%',
    get text() {
      return `Heat is over 90%: one more spike ends the night. Media Blackout (M, ${fmtMoney(AIRSPACE.blackoutCost)}) holds civilian posts for ${Math.round(AIRSPACE.blackoutDuration)} seconds so they add no Heat.`;
    },
    anchor: '#blackoutBtn',
    when: 'LIVE'
  },

  // ---- night-start unlock tips (queued from NIGHT_READY.newUnlocks; id = 'unlock-<kind>')
  'unlock-pred': {
    title: 'MQ-1 PREDATOR',
    text: 'The MQ-1 launches when the shift starts and carries Hellfires. Press P, then click the ground to send it, or an identified contact to call a strike.',
    when: 'PRE_SHIFT'
  },
  'unlock-team': {
    title: 'GROUND TEAM',
    text: 'The ground team recovers wrecks that come down inside its ring. During the shift, painting a crash with the camera sends it out further.',
    anchor: slot('TEAM'),
    when: 'PRE_SHIFT'
  },
  'unlock-blackout': {
    title: 'MEDIA BLACKOUT',
    get text() {
      return `Media Blackout (M) holds civilian posts for ${Math.round(AIRSPACE.blackoutDuration)} seconds, so they add no Heat, then needs ${Math.round(AIRSPACE.blackoutCooldown)} seconds to cool down.`;
    },
    when: 'PRE_SHIFT'
  },
  'unlock-cannon': {
    title: 'CANNON',
    text: 'The cannon is a fixed gun: it fires on its own at identified hostiles in its firing arc once the shift starts.',
    anchor: slot('CANNON'),
    when: 'PRE_SHIFT'
  },
  'unlock-lure': {
    title: 'P3 BEACON',
    text: 'The P3 beacon draws one non-hostile craft at a time down to land. Film a landing with the camera for intel; L switches the beacon on and off.',
    anchor: slot('LURE'),
    when: 'PRE_SHIFT'
  },
  'unlock-roadblock': {
    title: 'ROADBLOCKS',
    get text() {
      return `Roadblocks (${fmtMoney(ASSET.roadblock.cash)}) close a road to civilian traffic. Press 8 or use the live bar to call one during the shift.`;
    },
    when: 'PRE_SHIFT'
  },
  'unlock-jammer': {
    title: 'EW JAMMER',
    text: 'The EW jammer drops every craft in its ring at once, airliners included, then recharges. It bursts on its own only at identified hostiles; J fires it by hand.',
    anchor: slot('JAMMER'),
    when: 'PRE_SHIFT'
  },
  'unlock-radar': {
    title: 'RADAR',
    text: 'The radar identifies unknown craft in its ring so the guns can fire on them.',
    anchor: slot('RADAR'),
    when: 'PRE_SHIFT'
  },
  'unlock-sam': {
    title: 'SAM',
    text: 'The SAM fires on its own at hostiles and at unidentified craft in range. While engaging, it has a small chance of mistaking a nearby airliner for its target.',
    anchor: slot('SAM'),
    when: 'PRE_SHIFT'
  },
  'unlock-disinfo': {
    title: 'TOWN DISINFO',
    get text() {
      return `Town disinfo squads (${fmtMoney(ASSET.disinfo.cash)}) bury civilian posts about the town they cover. Press 9 or use the live bar to deploy one during the shift.`;
    },
    when: 'PRE_SHIFT'
  },
  'unlock-arv': {
    title: 'ARV',
    text: 'An ARV works on its own: it patrols a work area, identifies unknown craft and fights hostile ones. Press 0 or use the live bar to deploy one mid-shift.',
    when: 'PRE_SHIFT'
  }
};

// event -> tips to queue (in order). `tips` is an array of ids or a function (payload) => array of ids;
// `if` filters on the payload. Unknown ids are ignored (enqueue checks tipDef).
const unlockTips = p => (p && Array.isArray(p.newUnlocks) ? p.newUnlocks.map(k => `unlock-${k}`) : []);
export const TRIGGERS = [
  // Night start (briefing closed / skipped): first-time flight tip, then this night's new tools, then
  // the Night 3 supply tip, then Commence. Seen-once keeps each to a single showing.
  { event: 'NIGHT_READY', tips: ['fly-drone'] },
  { event: 'NIGHT_READY', tips: unlockTips },
  { event: 'NIGHT_READY', tips: ['supplies'], if: p => Boolean(p) && p.night === 2 }, // Night 3
  { event: 'NIGHT_READY', tips: ['commence'] },
  { event: 'ASSET_PLACED', tips: ['place-assets'] },
  { event: 'ASSET_PLACED', tips: ['cannon-aim'], if: p => Boolean(p) && p.kind === 'cannon' },
  { event: 'ASSET_PLACED', tips: ['commence'] },
  { event: 'SHIFT_COMMENCED', tips: ['unknowns', 'target'] },
  { event: 'UNKNOWN_LOCKED', tips: ['lock-unknown'] },
  { event: 'POD_OPENED', tips: ['camera-modes'] },
  { event: 'LANDING_SEEN', tips: ['landing'] },
  { event: 'MQ1_SUMMONED', tips: ['mq1-summon'], if: p => Boolean(p) && (p.mode === 'orbit' || p.outcome === 'fired' || p.outcome === 'vectoring') },
  { event: 'HELLFIRE_FIRED', tips: ['hellfire'] },
  // screen (Nevada only; the M key and button are Nevada-only).
  { event: 'HEAT_HIGH', tips: ['heat-high'], if: () => (Number(prefs.campaignLevel) || 0) >= 9 && heatTipButtonShown() }
];
function heatTipButtonShown() {
  const b = typeof document !== 'undefined' ? document.getElementById('blackoutBtn') : null;
  return Boolean(b && !b.hidden && !b.classList.contains('is-locked'));
}

const tipDef = id => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(TIPS, id) ? TIPS[id] : null);

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------
const emptySeen = () => Object.create(null);
const blank = () => ({ v: VERSION, off: false, seen: emptySeen() });
function load() {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return blank();
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object' || Array.isArray(o) || o.v !== VERSION || typeof o.off !== 'boolean') return blank();
    if (!o.seen || typeof o.seen !== 'object' || Array.isArray(o.seen)) return blank();
    const seen = emptySeen();
    for (const k of Object.keys(o.seen)) if (o.seen[k] === true) seen[k] = true;
    return { v: VERSION, off: o.off, seen };
  } catch (_) {
    return blank();
  }
}
function save() {
  try { window.localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (_) { /* private mode: ignore */ }
}
const isSeen = id => store.seen[id] === true;

let store = blank();
let queue = [];          // tip ids waiting
let current = null;      // id on the card (shown, or held hidden while a modal is open)
let skipNight = false;   // SKIP pressed: no more tips until the next night
let qaForce = null;
let inited = false;
let raf = 0;             // rAF id (card visible / something showable)
let pollT = 0;           // timeout id (waiting for a modal to close)
let geoKey = '';         // last layout inputs (tip, viewport, phase, rects)
let cardEl = null, ringEl = null, titleEl = null, textEl = null;
let bodyEl = null, moreEl = null;
let shieldEl = null, pausedEl = null;

export const PAUSE_LIVE_TIPS = true;
// hides the card (dismiss, skip, setOff, resetTips, NIGHT_RESET, tick's phase / modal hold) or moves the
// phase off LIVE (shift end, debrief, game over) ends the pause on the very next frame.
const PHONE_MQ = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(max-width: 599px), (min-width: 600px) and (max-height: 450px)') : null;
export function tipPausesGame() {
  return PAUSE_LIVE_TIPS && sim.phase === 'LIVE' && Boolean(current) &&
    Boolean(cardEl) && !cardEl.hidden && cardEl.isConnected && !modalOpen();
}
function syncPauseUi() {
  if (!cardEl) return;
  const p = tipPausesGame();
  if (shieldEl && shieldEl.hidden === p) shieldEl.hidden = !p;
  if (pausedEl && pausedEl.hidden === p) pausedEl.hidden = !p;
}

// ---------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------
function modalOpen() {
  const isOpen = id => { const el = document.getElementById(id); return Boolean(el && el.classList.contains('is-open')); };
  const lb = document.getElementById('stillLightbox');
  return isOpen('briefingModal') || isOpen('overworldModal') || isOpen('debriefModal') ||
    Boolean(document.getElementById('techModal')) || Boolean(lb && !lb.hidden) ||
    sim.phase === 'DEBRIEF' || sim.phase === 'GAME_OVER';
}
// 'show' | 'wait' (right phase not reached yet) | 'drop' (its phase has passed)
function phaseFit(def) {
  if (!def.when || def.when === sim.phase) return 'show';
  if (def.when === 'LIVE' && sim.phase === 'PRE_SHIFT') return 'wait';
  return 'drop';
}
// Something in the queue could go on the card in the current phase (ignoring modals).
function showableQueued() {
  if (store.off || skipNight) return false;
  return queue.some(id => {
    const def = tipDef(id);
    return Boolean(def) && (!isSeen(id) || id === qaForce) && phaseFit(def) === 'show';
  });
}

function enqueue(id) {
  if (store.off || skipNight || !tipDef(id) || isSeen(id)) return;
  if (current === id || queue.includes(id)) return;
  queue.push(id);
  kick();
}

// blocks PRE_SHIFT / any-phase tips behind it). Queue order is kept for the rest.
function pump() {
  if (current || store.off || skipNight || modalOpen()) return;
  for (let i = 0; i < queue.length;) {
    const id = queue[i];
    const def = tipDef(id);
    if (!def || (isSeen(id) && id !== qaForce)) { queue.splice(i, 1); continue; }
    const fit = phaseFit(def);
    if (fit === 'drop') { queue.splice(i, 1); continue; } // not marked seen: it can still show on a later night
    if (fit === 'wait') { i++; continue; }
    queue.splice(i, 1);
    show(id);
    return;
  }
}

function show(id) {
  const def = tipDef(id);
  if (!def) return;
  ensureDom();
  if (qaForce === id) qaForce = null;
  current = id;
  store.seen[id] = true;
  save();
  titleEl.textContent = def.title || 'TIP';
  textEl.textContent = def.text || '';
  cardEl.dataset.tip = id;
  cardEl.hidden = false;
  bodyEl.scrollTop = 0;
  cardEl.classList.remove('is-in');
  void cardEl.offsetWidth; // restart the entry animation
  cardEl.classList.add('is-in');
  geoKey = '';
  syncPauseUi();
  layout();
  // End Shift, TARGET) would otherwise react to Space / Enter while the game is frozen behind the shield.
  if (tipPausesGame() && !cardEl.contains(document.activeElement)) {
    const a = document.activeElement;
    if (a && a !== document.body && typeof a.blur === 'function') a.blur();
    cardEl.focus({ preventScroll: true });
  }
  kick();
}

function hideCard() {
  const hadFocus = Boolean(cardEl && cardEl.contains(document.activeElement));
  current = null;
  geoKey = '';
  if (cardEl) { cardEl.hidden = true; delete cardEl.dataset.tip; }
  if (ringEl) ringEl.hidden = true;
  syncPauseUi();
  // Hand the keyboard back to the game if the player had tabbed into the card.
  if (hadFocus) {
    const c = document.getElementById('simCanvas');
    if (c) c.focus({ preventScroll: true });
  }
}

function dismiss() {
  hideCard();
  kick();
}
function skip() {
  hideCard();
  queue = [];
  qaForce = null;
  skipNight = true;
  kick();
}
function setOff(off) {
  store.off = Boolean(off);
  save();
  if (store.off) { queue = []; qaForce = null; hideCard(); }
  syncToggle();
  kick();
}
// can come back unmarked or twice.
export function resetTips() {
  store = blank();
  save();
  queue = [];
  qaForce = null;
  skipNight = false;
  hideCard();
  syncToggle();
  kick();
}

// ---------------------------------------------------------------------------
// Loop: rAF while the card is visible (or a showable tip is ready), a slow poll while a modal holds it,
// and nothing at all when no tip can show in this phase (restarted by kick() on new events).
// ---------------------------------------------------------------------------
function nextMode() {
  if (current) return modalOpen() ? 'poll' : 'frame';
  if (!showableQueued()) return null;
  return modalOpen() ? 'poll' : 'frame';
}
function kick() {
  if (raf || pollT) return;
  const mode = nextMode();
  if (mode === 'frame') raf = requestAnimationFrame(tick);
  else if (mode === 'poll') pollT = setTimeout(tick, 250);
}
function tick() {
  raf = 0;
  if (pollT) { clearTimeout(pollT); pollT = 0; }
  if (current) {
    const def = tipDef(current);
    if (!def || phaseFit(def) !== 'show') hideCard(); // e.g. a PRE_SHIFT tip when the shift goes LIVE
    else if (modalOpen()) { // held until the modal closes
      if (!cardEl.hidden) { cardEl.hidden = true; ringEl.hidden = true; geoKey = ''; }
    } else {
      if (cardEl.hidden) { cardEl.hidden = false; geoKey = ''; }
      syncPauseUi();
      layout();
    }
  }
  syncPauseUi();
  if (!current) pump();
  kick();
}

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
function ensureDom() {
  if (cardEl) return;
  cardEl = document.createElement('div');
  cardEl.id = 'tipCard';
  cardEl.className = 'tip-card';
  cardEl.hidden = true;
  cardEl.tabIndex = -1; // focusable for Enter / Escape, but never focused automatically
  cardEl.setAttribute('role', 'region');
  cardEl.setAttribute('aria-label', 'Tip');
  const head = document.createElement('div');
  head.className = 'tip-head mono';
  const tag = document.createElement('span');
  tag.className = 'tip-tag';
  tag.textContent = 'TIP';
  titleEl = document.createElement('span');
  titleEl.className = 'tip-title';
  head.append(tag, titleEl);
  pausedEl = document.createElement('div');
  pausedEl.className = 'tip-paused mono';
  pausedEl.textContent = 'NIGHT PAUSED';
  pausedEl.hidden = true;
  textEl = document.createElement('p');
  textEl.className = 'tip-text';
  textEl.setAttribute('aria-live', 'polite');
  const actions = document.createElement('div');
  actions.className = 'tip-actions';
  const mk = (cls, label, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + cls;
    b.textContent = label;
    b.addEventListener('click', ev => { ev.stopPropagation(); fn(); });
    return b;
  };
  actions.append(
    mk('tip-ok', 'GOT IT', dismiss),
    mk('tip-skip', 'SKIP', skip),
    mk('tip-off', 'TURN OFF TIPS', () => {
      setOff(true);
      emit('BANNER', { text: 'TIPS OFF — THE TIPS BUTTON (TOP RIGHT) TURNS THEM BACK ON', warn: false, dur: 3 });
    })
  );
  // scrolls; the kicker, title and .tip-actions keep their height, so GOT IT / SKIP / TURN OFF TIPS stay
  // pinned at the bottom of the card. .tip-more is a zero-height overlay at the body's bottom edge (fade +
  // "MORE" chevron) shown only while the body has unread text below.
  bodyEl = document.createElement('div');
  bodyEl.className = 'tip-body';
  bodyEl.append(textEl);
  bodyEl.addEventListener('scroll', updateCue, { passive: true });
  moreEl = document.createElement('div');
  moreEl.className = 'tip-more mono';
  moreEl.hidden = true;
  moreEl.setAttribute('aria-hidden', 'true');
  const moreBtn = document.createElement('span');
  moreBtn.className = 'tip-more-cue';
  const moreLab = document.createElement('span');
  moreLab.className = 'tip-more-label';
  moreLab.textContent = 'MORE ▾';
  moreLab.addEventListener('click', ev => {
    ev.stopPropagation();
    bodyEl.scrollBy({ top: Math.max(16, bodyEl.clientHeight - 16), behavior: 'smooth' });
  });
  moreBtn.append(moreLab);
  moreEl.append(moreBtn);
  cardEl.append(pausedEl, head, bodyEl, moreEl, actions);
  // Enter / Escape dismiss while the card (or one of its buttons) has focus; the game never sees them.
  // Enter on a button keeps its own action (native click), so only Enter on the card itself dismisses.
  cardEl.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' || (ev.key === 'Enter' && ev.target === cardEl)) {
      ev.preventDefault();
      ev.stopPropagation();
      dismiss();
    } else if (ev.key === 'Enter') {
      ev.stopPropagation();
    }
  });
  // it (capture phase; Enter on a focused card button keeps its native click). A keyboard player is never
  // button that still has focus) and Tab (which could walk focus behind the shield) are swallowed unless the
  // event is already inside the card.
  window.addEventListener('keydown', ev => {
    if (!tipPausesGame()) return;
    const inCard = Boolean(ev.target && ev.target.closest && ev.target.closest('#tipCard'));
    if (ev.key === 'Tab') {
      if (!inCard) { ev.preventDefault(); ev.stopPropagation(); if (cardEl) cardEl.focus({ preventScroll: true }); }
      return;
    }
    if (ev.key === ' ' || ev.code === 'Space') {
      if (!inCard) { ev.preventDefault(); ev.stopPropagation(); }
      return;
    }
    if (ev.key !== 'Enter' && ev.key !== 'Escape') return;
    if (ev.key === 'Enter' && ev.target && ev.target.closest && ev.target.closest('#tipCard button')) return;
    ev.preventDefault();
    ev.stopPropagation();
    dismiss();
  }, true);
  ringEl = document.createElement('div');
  ringEl.id = 'tipRing';
  ringEl.className = 'tip-ring';
  ringEl.hidden = true;
  ringEl.setAttribute('aria-hidden', 'true');
  // Shown only while tipPausesGame(); swallows taps / clicks / wheel outside the card.
  shieldEl = document.createElement('div');
  shieldEl.id = 'tipShield';
  shieldEl.className = 'tip-shield';
  shieldEl.hidden = true;
  shieldEl.setAttribute('aria-hidden', 'true');
  const swallow = ev => { ev.preventDefault(); ev.stopPropagation(); };
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'touchstart', 'touchend', 'wheel']) {
    shieldEl.addEventListener(type, swallow, { passive: false });
  }
  document.body.append(shieldEl, ringEl, cardEl);
}

function rectOf(sel) {
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
  if (!el || el.hidden) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  const cs = window.getComputedStyle(el);
  if (cs.visibility === 'hidden' || cs.display === 'none') return null;
  return r;
}
// to the strip's own scroll box. [] on desktop or when nothing is pinned / visible.
// covered the strip). Now: if ANY pinned row is on screen inside the strip, return ONE rect = the strip's
// (#toastFeed) bounding rect clipped to the viewport. `pinnedIds` (the pinned set) feeds the layout key.
let pinnedIds = '';
function pinnedRects() {
  pinnedIds = '';
  if (!PHONE_MQ || !PHONE_MQ.matches) return [];
  const feed = document.getElementById('toastFeed');
  const f = feed ? rectOf(feed) : null;
  if (!f) return [];
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const left = Math.max(f.left, 0), right = Math.min(f.right, vw);
  const top = Math.max(f.top, 0), bottom = Math.min(f.bottom, vh);
  if (right - left < 1 || bottom - top < 1) return [];
  let visible = false;
  const ids = [];
  for (const el of feed.querySelectorAll('.is-pinned:not(.is-out)')) {
    const card = el.querySelector('[data-post-id]');
    ids.push(card ? card.dataset.postId : '?');
    if (visible) continue;
    const r = rectOf(el);
    if (r && Math.min(r.right, right) - Math.max(r.left, left) >= 1 && Math.min(r.bottom, bottom) - Math.max(r.top, top) >= 1) visible = true;
  }
  pinnedIds = ids.join(',');
  // with no pins (min ~84 px for the newest card), so the card avoids the strip rect whenever it shows
  // anything. Landscape without pins and the open CIVNET drawer keep the T3c rule (pins only).
  if (!visible && PORTRAIT_MQ && PORTRAIT_MQ.matches && !document.querySelector('.ops-shell.is-feed-open') &&
      feed.querySelector('.is-newest:not(.is-out)')) visible = true;
  return visible ? [{ left, right, top, bottom, width: right - left, height: bottom - top }] : [];
}
const PORTRAIT_MQ = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 599px)') : null;
const hits = (a, b, pad = 4) => Boolean(a && b) &&
  a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;
const rectKey = r => (r ? `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}` : '-');
function setPx(prop, v) {
  const s = `${Math.round(v)}px`;
  if (cardEl.style[prop] !== s) cardEl.style[prop] = s; // unchanged values are never rewritten
}

// minimum is measured every layout: kicker (when shown) + head + ~2 body lines (BODY_FLOOR, or the whole
// text if shorter) + the full actions row (wrapped or not) + padding / borders. The old 72 / 48 px escape
// hatches are gone: no path may make the card shorter than that minimum.
const MIN_H = 112;
const BODY_FLOOR = 40;
const FALLBACK_H = 140; // cap for the slot under the objective card (never below the measured minimum)

function outerH(el) {
  if (!el || el.hidden) return 0;
  const cs = window.getComputedStyle(el);
  if (cs.display === 'none') return 0;
  return el.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
}
// (padding, borders, kicker, head, cue, actions incl. margins); body natural = its scrollHeight. Measured
// without touching max-height, so the body's scroll position survives a re-layout.
function cardMetrics() {
  const cs = window.getComputedStyle(cardEl);
  const px = v => parseFloat(v) || 0;
  let chrome = px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth);
  for (const el of cardEl.children) if (el !== bodyEl) chrome += outerH(el);
  chrome = Math.ceil(chrome);
  const bodyNat = Math.ceil(bodyEl.scrollHeight);
  const natural = chrome + bodyNat;
  const measured = chrome + Math.min(BODY_FLOOR, bodyNat);
  return { natural, minH: Math.min(natural, Math.max(MIN_H, measured)) };
}
// + a margin. Unset / 0 vars are ignored, so without them this is just the margin.
function pillTop(m) {
  const cs = window.getComputedStyle(document.documentElement);
  let t = m;
  for (const n of ['--right-bottom', '--tele-bottom', '--mute-bottom']) {
    const v = parseFloat(cs.getPropertyValue(n));
    if (Number.isFinite(v) && v > 0) t = Math.max(t, v + m);
  }
  return t;
}
function updateCue() {
  if (!bodyEl || !moreEl) return;
  const over = bodyEl.scrollHeight - bodyEl.clientHeight > 2;
  const atEnd = bodyEl.scrollTop + bodyEl.clientHeight >= bodyEl.scrollHeight - 2;
  const hide = !over || atEnd;
  if (moreEl.hidden !== hide) moreEl.hidden = hide;
}

function layout(force = false) {
  layoutCard(force);
  updateCue();
}

// Bounded card just above the deck. Never over the anchor, the objective card (#missionHud) or the deck
// tool slots. Tries centre / right / left / beside the objective card / beside the anchor at full height;
// otherwise the roomiest of those columns, shrunk (never below the measured minimum, body scrolling inside),
// over the lower objective card (never over the pills, the deck or the pinned PAY OFF strip).
function layoutCard(force = false) {
  if (!cardEl || cardEl.hidden || !current) return;
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const def = tipDef(current);
  const anchor = def && def.anchor ? rectOf(def.anchor) : null;
  const mh = rectOf('#missionHud');
  const deck = rectOf('.deck');
  const slots = rectOf('.deck .deploy-slots');
  const pinned = pinnedRects();
  const paused = Boolean(pausedEl && !pausedEl.hidden);
  const m = 8, pad = 4;
  const topLimit = pillTop(m);
  const phone = Boolean(PHONE_MQ && PHONE_MQ.matches);
  const key = [current, vw, vh, sim.phase, rectKey(anchor), rectKey(mh), rectKey(deck), rectKey(slots),
    pinned.map(rectKey).join(';'), pinnedIds, paused, Math.round(topLimit)].join('|');
  if (!force && key === geoKey) return; // nothing moved: leave the card (and its scroll position) alone
  geoKey = key;

  const w = Math.max(160, Math.min(340, vw - 2 * m));
  setPx('width', w);
  const { natural, minH } = cardMetrics();
  const bottom = Math.max(m + 40, (deck ? deck.top : vh) - m);
  const want = Math.max(1, Math.min(natural, bottom - m));
  const capH = Math.max(minH, Math.min(want, FALLBACK_H));
  const clampX = x0 => Math.max(m, Math.min(vw - w - m, x0));
  const avoid = [anchor, mh, slots].filter(Boolean);
  // the deck) is a floor: the card's bottom edge rises above it in the columns it covers. One in the
  // upper half (landscape right column) is avoided like the objective card. Desktop: pinned is [].
  const floors = [];
  for (const r of pinned) {
    if (r.top + r.height / 2 > (m + bottom) / 2) floors.push(r);
    else avoid.push(r);
  }
  const overlapsX = (x, a) => x < a.right + pad && x + w > a.left - pad;
  const colBottom = x => {
    let b = bottom;
    for (const f of floors) if (overlapsX(x, f)) b = Math.min(b, f.top - m);
    return b;
  };
  const xs = [(vw - w) / 2, vw - w - m, m];
  if (mh) xs.push(mh.right + m, mh.left - w - m);
  if (anchor) xs.push(anchor.left - w - m, anchor.right + m);
  for (const f of floors) xs.push(f.left - w - m, f.right + m);

  let pick = null;
  for (const x0 of xs) {
    const x = clampX(x0);
    const cb = colBottom(x);
    // Highest top this column allows: below every avoided rect that overlaps it horizontally and starts
    // above the card's bottom edge (rects entirely below the bottom edge, e.g. in the deck, don't matter).
    let ceil = phone ? topLimit : m;
    for (const a of avoid) {
      if (!overlapsX(x, a)) continue;
      if (a.top - pad >= cb) continue;
      ceil = Math.max(ceil, a.bottom + m);
    }
    const h = Math.min(want, cb - ceil);
    if (h >= want && h >= minH) { pick = { x, top: cb - h, maxH: h }; break; }
    if (h >= minH && (!pick || h > pick.maxH)) pick = { x, top: cb - h, maxH: h };
  }
  if (!pick && pinned.length) {
    // neither the strip nor the objective card / anchor / slots: under the objective card first, then
    // above it (top band, below the pills; the night is paused while a live tip shows). Desktop never gets here.
    const all = avoid.concat(floors);
    const tops = [Math.max(topLimit, mh ? mh.bottom + m : m)];
    if (mh && mh.top - m - topLimit >= minH) tops.push(topLimit);
    const limitAt = (xx, top) => {
      let b = colBottom(xx);
      for (const a of all) if (overlapsX(xx, a) && a.top - pad >= top) b = Math.min(b, a.top - m);
      return b;
    };
    for (const top of tops) {
      for (const x0 of xs) {
        const xx = clampX(x0);
        const hh = Math.min(capH, limitAt(xx, top) - top);
        if (hh < minH) continue;
        const r = { left: xx, right: xx + w, top, bottom: top + hh };
        if (!all.some(a => hits(r, a, pad))) { pick = { x: xx, top, maxH: hh }; break; }
      }
      if (pick) break;
    }
  }
  // (the deck, or just above a pinned PAY OFF strip) over the lower objective card / anchor ("soft") until
  // the minimum is met, never over the pinned strip or the deck ("hard") and never above the pills
  // (`base`). Prefers the column that covers the least of the soft rects. Replaces the old 48 px fallback.
  const hard = pinned; // floors + upper pinned rects: never covered
  const soft = [anchor, mh, slots].filter(Boolean);
  const ceilOver = (x, B, list, base) => {
    let c = base;
    for (const a of list) {
      if (!overlapsX(x, a) || a.top - pad >= B) continue; // beside the column or wholly below the card
      c = Math.max(c, a.bottom + m);
    }
    return c;
  };
  const grow = base => {
    let best = null;
    for (const x0 of xs) {
      const x = clampX(x0);
      const cb = colBottom(x);
      // does not hide the clear map band *below* it (375x667 short-phone strip).
      const Bs = [cb, bottom];
      for (const a of hard) if (overlapsX(x, a) && a.top - m < cb) Bs.push(a.top - m);
      for (const B of Bs) {
        const hc = ceilOver(x, B, hard, base);
        const avail = B - hc;
        if (avail < minH) continue;
        const clear = B - ceilOver(x, B, soft, hc);
        // covers as little of the clock / funds / toggles as possible.
        const h = Math.min(avail, base > m ? Math.max(minH, Math.min(want, clear)) : minH);
        if (!best || clear > best.clear || (clear === best.clear && h > best.maxH)) best = { x, top: B - h, maxH: h, clear };
      }
    }
    return best;
  };
  if (!pick) pick = grow(topLimit);
  if (!pick) pick = grow(m);
  if (!pick) {
    // on the deck edge, clamped on screen. The actions stay visible; the card may cover other UI here.
    const x = clampX((vw - w) / 2);
    const h = Math.max(1, Math.min(Math.max(minH, Math.min(want, capH)), vh - 2 * m));
    const B = Math.min(vh - m, Math.max(colBottom(x), m + h));
    pick = { x, top: Math.max(m, B - h), maxH: h };
  }
  setPx('left', pick.x);
  setPx('top', pick.top);
  setPx('maxHeight', pick.maxH);
  if (anchor && anchor.bottom > 0 && anchor.top < vh && anchor.right > 0 && anchor.left < vw) {
    ringEl.hidden = false;
    ringEl.style.left = `${Math.round(anchor.left - 4)}px`;
    ringEl.style.top = `${Math.round(anchor.top - 4)}px`;
    ringEl.style.width = `${Math.round(anchor.width + 8)}px`;
    ringEl.style.height = `${Math.round(anchor.height + 8)}px`;
  } else {
    ringEl.hidden = true;
  }
}

function syncToggle() {
  const b = document.getElementById('tipsModeBtn');
  if (!b) return;
  const onNow = !store.off;
  b.textContent = onNow ? 'Tips On' : 'Tips Off';
  b.classList.toggle('is-armed', onNow);
  b.setAttribute('aria-pressed', String(onNow));
}

// ---------------------------------------------------------------------------
// Boot (main.js calls this once)
// ---------------------------------------------------------------------------
export function initTips() {
  if (inited) return;
  inited = true;
  store = load();
  for (const t of TRIGGERS) {
    on(t.event, payload => {
      let ids = null;
      try {
        if (t.if && !t.if(payload)) return;
        ids = typeof t.tips === 'function' ? t.tips(payload) : t.tips;
      } catch (_) {
        return; // a bad payload never breaks the game loop
      }
      if (!Array.isArray(ids)) return;
      for (const id of ids) enqueue(id); // unknown ids are dropped by enqueue (tipDef)
    });
  }
  // A new / retried night drops anything left over from the last one and lifts SKIP.
  on('NIGHT_RESET', () => { queue = []; qaForce = null; skipNight = false; hideCard(); kick(); });
  on('SHIFT_COMMENCED', () => kick());
  on('NIGHT_READY', () => kick()); // briefing closed: a held / queued tip may go on the card
  document.getElementById('tipsModeBtn')?.addEventListener('click', () => setOff(!store.off));
  document.getElementById('owTipsBtn')?.addEventListener('click', () => {
    resetTips();
    emit('BANNER', { text: 'TIPS RESET — THEY WILL SHOW AGAIN', warn: false, dur: 2.6 });
  });
  window.addEventListener('resize', () => { if (current) layout(); });
  syncToggle();
}

export const tipsQa = {
  state: () => ({ v: store.v, off: store.off, seen: { ...store.seen } }),
  reset: () => { resetTips(); return tipsQa.state(); },
  current: () => current,
  queue: () => queue.slice(),
  setOff: off => { setOff(off); return tipsQa.state(); },
  // flashing over the modal; returns true when shown now, 'queued' when held, false for an unknown id.
  show: id => {
    if (!tipDef(id)) return false;
    queue = queue.filter(q => q !== id);
    if (modalOpen()) { queue.unshift(id); qaForce = id; kick(); return 'queued'; }
    if (current) hideCard();
    show(id);
    return true;
  },
  dismiss: () => dismiss(),
  pausing: () => tipPausesGame(),
  registry: () => Object.keys(TIPS),
  ids: () => Object.keys(TIPS),
  lint: () => {
    const where = /\b(open desert|near (a|an|the)|over (a|the) road|beside|away from|next to|close to)\b/i;
    const out = [];
    for (const id of Object.keys(TIPS)) {
      const d = TIPS[id];
      const title = String(d.title || ''), text = String(d.text || '');
      if (title.length > 30) out.push(`${id}: title ${title.length} > 30`);
      if (text.length > 190) out.push(`${id}: text ${text.length} > 190`);
      if (where.test(text)) out.push(`${id}: placement wording`);
    }
    return out;
  },
  storageKey: STORE_KEY
};
