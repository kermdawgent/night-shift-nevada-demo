// Transient CIVNET alert pop-ups (Cities: Skylines-style chirps, not a second feed).
// The right-hand SIGINT drawer is unchanged; this is a short-lived toast that
// can jump the camera to the post or scroll the existing thread into view.

import { on } from './events.js';
import { sim, prefs, savePrefs } from './state.js';
import { focusMap } from './renderMap.js';
import { buildPostCard, focusFeedPost } from './hud.js';
import { uiNow, pausableTimeout } from './uiPause.js';

const IMPORTANT_KINDS = new Set([
  'crash', 'landing', 'hover', 'ground', 'reaper_crash', 'coverup', 'cannon', 'sighting'
]);
const FLAVOR_KINDS = new Set(['morning', 'chatter', 'hourly']);

const MAX_QUEUE = 4;
const GAP_NORMAL = 7;
const GAP_IMPORTANT = 4;
const HOLD_NORMAL = 5.5;
const HOLD_IMPORTANT = 7.5;
const FLAVOR_GAP = 30;
const FLAVOR_GRACE = 12;

const queue = [];
let visible = null;       // { post, el, until, important }
let lastShownAt = -999;
let lastFlavorAt = -999;
let lastTick = 0;

function isImportant(post) {
  if (!post) return false;
  if (post.viralNote || (post.reach || 0) >= 10000) return true;
  if (post.platform === 'IG' || (post.heatGain || 0) >= 8) return true;
  if (IMPORTANT_KINDS.has(post.kind) || IMPORTANT_KINDS.has(post.source)) return true;
  if (post.quote && IMPORTANT_KINDS.has(post.quote.kind)) return true;
  return false;
}

function isFlavor(post) {
  return Boolean(post.flavor) || FLAVOR_KINDS.has(post.kind) || (post.heatGain === 0 && post.penalty === 0 && !post.quote);
}

function shouldEnqueue(post) {
  if (!post || prefs.alertMode === 'off') return false;
  if (sim.phase !== 'LIVE') return false;
  const important = isImportant(post);
  if (prefs.alertMode === 'important') return important;
  if (isFlavor(post)) {
    if (sim.elapsedReal < FLAVOR_GRACE) return false;
    if (sim.elapsedReal - lastFlavorAt < FLAVOR_GAP) return false;
  }
  return true;
}

function enqueue(post) {
  return;
  if (!shouldEnqueue(post)) return;
  if (queue.some(p => p.id === post.id) || (visible && visible.post.id === post.id)) return;
  const important = isImportant(post);
  if (isFlavor(post)) lastFlavorAt = sim.elapsedReal;
  if (queue.length >= MAX_QUEUE) {
    const drop = queue.findIndex(p => !isImportant(p));
    if (drop >= 0) queue.splice(drop, 1);
    else if (!important) return;
    else queue.shift();
  }
  if (important) queue.unshift(post);
  else queue.push(post);
}

function host() {
  return document.getElementById('civAlertHost');
}

function dismiss() {
  if (!visible) return;
  const el = visible.el;
  visible = null;
  if (el) {
    el.classList.add('is-out');
    pausableTimeout(() => el.remove(), 180);
  }
}

function jumpTo(post) {
  const x = post.x;
  const z = post.z;
  if (x != null && z != null) focusMap(x, z, 160);
  focusFeedPost(post.id);
  dismiss();
}

function show(post) {
  const root = host();
  if (!root) return;
  const important = isImportant(post);
  const card = buildPostCard(post, { compact: true, maxReplies: 2 });
  const wrap = document.createElement('button');
  wrap.type = 'button';
  wrap.className = 'civ-alert' + (important ? ' is-important' : '');
  wrap.setAttribute('aria-label', 'CIVNET alert — jump to location');
  const kicker = document.createElement('div');
  kicker.className = 'civ-alert-kicker mono';
  kicker.textContent = important
    ? `PRIORITY INTERCEPT  ·  ${(post.place || 'THE BASIN').toUpperCase()}`
    : `CIVNET INTERCEPT  ·  ${(post.place || 'THE BASIN').toUpperCase()}`;
  wrap.append(kicker, card);
  wrap.addEventListener('click', ev => {
    ev.preventDefault();
    jumpTo(post);
  });
  wrap.addEventListener('mouseenter', () => {
    if (visible) visible.hold = true;
  });
  wrap.addEventListener('mouseleave', () => {
    if (visible) {
      visible.hold = false;
      visible.until = uiNow() / 1000 + 1.2;
    }
  });
  root.replaceChildren(wrap);
  const hold = important ? HOLD_IMPORTANT : HOLD_NORMAL;
  visible = { post, el: wrap, until: uiNow() / 1000 + hold, important, hold: false };
  lastShownAt = sim.elapsedReal;
}

export function tickAlerts() {
  const now = uiNow() / 1000;
  lastTick = now;
  if (sim.phase !== 'LIVE' && visible) dismiss();
  if (visible && !visible.hold && now >= visible.until) dismiss();
  if (visible || !queue.length || prefs.alertMode === 'off' || sim.phase !== 'LIVE') return;
  const next = queue[0];
  const gap = isImportant(next) ? GAP_IMPORTANT : GAP_NORMAL;
  if (sim.elapsedReal - lastShownAt < gap && lastShownAt > -900) return;
  queue.shift();
  show(next);
}

export function clearAlerts() {
  queue.length = 0;
  lastShownAt = -999;
  lastFlavorAt = -999;
  if (visible) {
    visible.el?.remove();
    visible = null;
  }
  const root = host();
  if (root) root.replaceChildren();
}

export function cycleAlertMode() {
  const order = ['all', 'important', 'off'];
  const i = order.indexOf(prefs.alertMode);
  prefs.alertMode = order[(i + 1) % order.length];
  savePrefs();
  if (prefs.alertMode === 'off') clearAlerts();
  return prefs.alertMode;
}

export function alertModeLabel(mode = prefs.alertMode) {
  if (mode === 'off') return 'Alerts Off';
  if (mode === 'important') return 'Alerts: Priority';
  return 'Alerts On';
}

export function enqueueAlert(post) {
  enqueue(post);
}

on('X_POST', enqueue);
on('IG_POST', enqueue);
