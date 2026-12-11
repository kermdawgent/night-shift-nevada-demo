// Still frames for captures and the after-action montage.
//
// REFERENCE between the capture (thumbUrl + stillUrl), sim.podStills[uapId] and highlights (stillUrl). A shot
// is a JPEG Blob behind an object URL (data URL only if toBlob is missing / fails). The URL is filled in
// asynchronously (toBlob); until then the bound fields read '' and whenShotReady() / onShotReady() report
// when it lands. pruneShots() revokes every shot no capture / pod still / highlight references any more
// (capture dropped past POD.maxCaptures, podStills trimmed past HUD.podStillMax, new shift). Nothing here is
// ever written to localStorage.
import { sim } from './state.js';
import { HUD } from './config.js';
import { canvas } from './world3d.js';
import { renderCaptureCanvas, captureInfo } from './renderFlir.js';

const JPEG_Q = 0.88;
const live = new Set(); // every shot not yet revoked
let shotSeq = 0;
let podSeq = 0;
let readyHook = null;
const stats = { made: 0, revoked: 0, bytes: 0 };

export function onShotReady(fn) { readyHook = typeof fn === 'function' ? fn : null; }

export function whenShotReady(shot, fn) {
  if (!shot || shot.dead) return;
  if (shot.ready) fn(shot.url);
  else shot.waiters.push(fn);
}

function finish(shot, url) {
  if (shot.dead) {
    if (url && url.startsWith('blob:')) { try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ } }
    return;
  }
  shot.url = url || '';
  shot.failed = !url;
  shot.ready = true;
  const ws = shot.waiters;
  shot.waiters = [];
  for (const fn of ws) { try { fn(shot.url); } catch (_) { /* ignore */ } }
  if (readyHook) { try { readyHook(shot); } catch (_) { /* ignore */ } }
}

function encode(shot, c) {
  const release = () => { c.width = 0; c.height = 0; }; // drop the 2D backing store right away
  const viaDataUrl = () => {
    let url = '';
    try { url = c.toDataURL('image/jpeg', JPEG_Q); } catch (_) { url = ''; }
    release();
    if (url === 'data:,') url = '';
    shot.bytes = Math.round(url.length * 0.75);
    stats.bytes += shot.bytes;
    finish(shot, url);
  };
  if (typeof c.toBlob !== 'function' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    viaDataUrl();
    return;
  }
  try {
    c.toBlob(blob => {
      if (!blob) { viaDataUrl(); return; }
      release();
      shot.bytes = blob.size;
      stats.bytes += blob.size;
      finish(shot, URL.createObjectURL(blob));
    }, 'image/jpeg', JPEG_Q);
  } catch (_) {
    viaDataUrl();
  }
}

// One hi-res still of the pod view right now (POD view only). Returns the shot or null.
export function takeShot() {
  if (sim.view !== 'POD' || !canvas || !canvas.width) return null;
  pruneShots();
  let r = null;
  try { r = renderCaptureCanvas(); } catch (e) { captureInfo.error = String((e && e.message) || e); }
  if (!r || !r.canvas) return null;
  const shot = {
    id: ++shotSeq, url: '', ready: false, failed: false, dead: false,
    w: r.canvas.width, h: r.canvas.height, path: r.path, bytes: 0, waiters: []
  };
  live.add(shot);
  stats.made++;
  encode(shot, r.canvas);
  return shot;
}

// Bind obj[key] (for each key) to the shot's URL ('' until encoded). Assigning the field later replaces the
// binding with a plain value.
export function shareShot(obj, shot, ...keys) {
  if (!obj || !shot) return obj;
  obj.shot = shot;
  for (const key of keys) {
    Object.defineProperty(obj, key, {
      configurable: true,
      enumerable: true,
      get() { return shot.dead ? '' : shot.url; },
      set(v) { Object.defineProperty(obj, key, { value: v, writable: true, configurable: true, enumerable: true }); }
    });
  }
  return obj;
}

function referencedShots() {
  const s = new Set();
  for (const c of (sim.captures || [])) if (c && c.shot) s.add(c.shot);
  for (const h of (sim.highlights || [])) if (h && h.shot) s.add(h.shot);
  const ps = sim.podStills || {};
  for (const k of Object.keys(ps)) if (ps[k] && typeof ps[k] === 'object') s.add(ps[k]);
  return s;
}

// Revoke every shot nobody references any more (shared shots stay until their last holder is gone).
export function pruneShots() {
  const keep = referencedShots();
  for (const shot of live) {
    if (keep.has(shot)) continue;
    live.delete(shot);
    shot.dead = true;
    shot.waiters = [];
    if (shot.url && shot.url.startsWith('blob:')) { try { URL.revokeObjectURL(shot.url); } catch (_) { /* ignore */ } }
    shot.url = '';
    stats.revoked++;
  }
}

export function shotStats() {
  let liveBytes = 0;
  for (const s of live) liveBytes += s.bytes || 0;
  return { live: live.size, liveBytes, made: stats.made, revoked: stats.revoked, bytesEncoded: stats.bytes, podStills: Object.keys(sim.podStills || {}).length };
}

// The pod still for a contact = the capture's shot (no second encode). Keeps the newest HUD.podStillMax.
export function rememberPodStill(uapId, shot) {
  if (uapId == null || !shot) return null;
  if (!sim.podStills) sim.podStills = {};
  const ps = sim.podStills;
  ps[uapId] = shot;
  shot.podAt = ++podSeq;
  const keys = Object.keys(ps);
  const max = HUD.podStillMax || 8;
  if (keys.length > max) {
    keys.sort((a, b) => ((ps[a] && ps[a].podAt) || 0) - ((ps[b] && ps[b].podAt) || 0));
    for (const k of keys.slice(0, keys.length - max)) delete ps[k];
    pruneShots();
  }
  return shot;
}

export function captureFileName(n) {
  return `night-shift-capture-${n}.jpg`;
}

// <a download> SAVE control for a shot (filled in when encoded) or a URL string. Works for blob: and data:.
export function saveLink(src, name, className = 'capture-save', label = 'SAVE') {
  const a = document.createElement('a');
  a.className = className;
  a.textContent = label;
  a.download = name;
  a.title = `Save ${name}`;
  const set = url => {
    a.classList.remove('is-pending');
    if (!url) {
      a.removeAttribute('href');
      a.hidden = true;
      return;
    }
    a.hidden = false;
    a.href = url;
  };
  if (typeof src === 'string') set(src);
  else if (src && !src.dead) {
    a.classList.add('is-pending');
    whenShotReady(src, set);
  } else set('');
  a.addEventListener('click', ev => {
    ev.stopPropagation();
    if (!a.getAttribute('href')) ev.preventDefault();
  });
  return a;
}

function storedCount() {
  return (sim.highlights || []).filter(h => h.shot || h.stillUrl).length;
}

function usable(shot) { return Boolean(shot && !shot.dead && !shot.failed); }

function shotFromCaptures(h, uapId) {
  const caps = sim.captures || [];
  let hit = uapId != null ? caps.find(c => c.uapId === uapId && usable(c.shot)) : null;
  if (!hit && h.className) hit = caps.find(c => c.className === h.className && usable(c.shot));
  return hit ? hit.shot : null;
}

function fallbackStill(h) {
  const srcW = canvas?.width || 1600;
  const srcH = canvas?.height || 900;
  const w = HUD.highlightStillWidth || 480;
  const ht = Math.max(1, Math.round(w * srcH / Math.max(1, srcW)));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = ht;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#070d0c';
  ctx.fillRect(0, 0, w, ht);
  // scanlines
  ctx.fillStyle = 'rgba(52, 211, 153, 0.06)';
  for (let y = 0; y < ht; y += 3) ctx.fillRect(0, y, w, 1);
  const cx = w / 2;
  const cy = ht / 2;
  ctx.strokeStyle = '#34D399';
  ctx.lineWidth = 1.5;
  const g = Math.min(w, ht) * 0.12;
  ctx.beginPath();
  ctx.moveTo(cx - g, cy - g + 10); ctx.lineTo(cx - g, cy - g); ctx.lineTo(cx - g + 10, cy - g);
  ctx.moveTo(cx + g - 10, cy - g); ctx.lineTo(cx + g, cy - g); ctx.lineTo(cx + g, cy - g + 10);
  ctx.moveTo(cx + g, cy + g - 10); ctx.lineTo(cx + g, cy + g); ctx.lineTo(cx + g - 10, cy + g);
  ctx.moveTo(cx - g + 10, cy + g); ctx.lineTo(cx - g, cy + g); ctx.lineTo(cx - g, cy + g - 10);
  ctx.moveTo(cx - 12, cy); ctx.lineTo(cx - 4, cy);
  ctx.moveTo(cx + 4, cy); ctx.lineTo(cx + 12, cy);
  ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy - 4);
  ctx.moveTo(cx, cy + 4); ctx.lineTo(cx, cy + 12);
  ctx.stroke();
  ctx.font = 'bold 14px "Space Mono", monospace';
  ctx.fillStyle = '#34D399';
  ctx.textAlign = 'center';
  const cls = h.className || 'UNKNOWN';
  ctx.fillText(`FLIR // ${cls}`, cx, 28);
  ctx.font = '11px "Space Mono", monospace';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.7)';
  ctx.fillText('NO STORED POD FRAME', cx, ht - 18);
  ctx.fillText(cls, cx, cy + g + 22);
  try {
    return c.toDataURL('image/jpeg', 0.72);
  } catch (_) {
    return '';
  }
}

// Highlight stills reuse the contact's pod still / capture shot; only when there is none (and the pod is
// up) is a new hi-res shot taken. Last resort: a small drawn title card (data URL, no pod frame).
export function attachHighlightStill(h, uapId) {
  if (!h || h.shot || h.stillUrl) return h;
  if (storedCount() >= (HUD.highlightStillMax || 12)) return h;
  let shot = null;
  if (uapId != null && sim.podStills && usable(sim.podStills[uapId])) shot = sim.podStills[uapId];
  if (!shot && uapId != null) shot = shotFromCaptures({}, uapId);
  if (!shot && sim.view === 'POD') {
    shot = takeShot();
    if (shot && uapId != null) rememberPodStill(uapId, shot);
  }
  if (!shot) shot = shotFromCaptures(h, null);
  if (usable(shot)) {
    shareShot(h, shot, 'stillUrl');
    return h;
  }
  const url = fallbackStill(h);
  if (url) h.stillUrl = url;
  return h;
}
