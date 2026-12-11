import { sim, fmtMoney } from './state.js';
import { saveLink, captureFileName, whenShotReady } from './highlightShot.js';


const $ = id => document.getElementById(id);
let timers = [];
let running = false;
let index = 0;
let frames = [];
let wired = false;
let noIntel = false;

function later(fn, ms) {
  timers.push(setTimeout(fn, ms));
}

function shotsFromShift() {
  const out = [];
  const seen = new Set();
  const pending = s => Boolean(s && !s.dead && !s.failed && !s.ready);
  const shown = new Set(); // one reel frame per image (a highlight that shares a capture's shot is not repeated)
  for (const c of (sim.captures || [])) {
    const url = c.stillUrl || c.thumbUrl;
    if (!url && !pending(c.shot)) continue;
    out.push({
      url,
      shot: c.shot || null,
      file: captureFileName(c.n || out.length + 1),
      type: c.type || 'IMG',
      className: c.className || 'UNKNOWN',
      pts: Number(c.pts) || 0
    });
    if (c.shot) shown.add(c.shot);
    if (c.uapId != null) seen.add(c.uapId);
  }
  let hn = 0;
  for (const h of (sim.highlights || [])) {
    if (!h.stillUrl && !pending(h.shot)) continue;
    if (h.uapId != null && seen.has(h.uapId)) continue;
    if (h.shot && shown.has(h.shot)) continue;
    if (h.shot) shown.add(h.shot);
    hn++;
    out.push({
      url: h.stillUrl,
      shot: h.shot || null,
      file: captureFileName(`h${hn}`),
      type: h.type || 'STILL',
      className: h.className || h.cls || 'UNKNOWN',
      pts: Number((h.points ?? h.pts) || 0)
    });
  }
  return out;
}

// it shows a capture; hud.js closeStill / Escape / backdrop tap close it as for CIVNET stills).
function enlarge(url, alt) {
  const box = $('stillLightbox');
  const img = $('stillLightboxImg');
  if (!box || !img || !url) return;
  stopMontage(); // hold the reel on this frame (the arrows resume it)
  box.classList.add('is-capture');
  // (.hud-right toggles, .hud-hero); this body class lifts the viewport / hides them (roundU.css).
  // hud.js closeStill / openStill remove it.
  document.body.classList.add('is-capture-view');
  img.src = url;
  img.alt = alt || 'FLIR capture, enlarged';
  box.hidden = false;
}

function caption(f) {
  if (!f) return 'NO CAPTURES LOGGED';
  if (f.kind === 'intel') {
    const n = (f.cards || []).length;
    return n ? `INTEL GATHERED  ·  ${n} FILE${n === 1 ? '' : 'S'}` : 'NO INTEL RECOVERED THIS SHIFT';
  }
  const typ = String(f.type || 'IMG').toUpperCase();
  return `${typ}  ·  ${f.className || 'UNKNOWN'}  ·  ${fmtMoney(f.pts || 0, true)}` + (noIntel ? '  ·  NO INTEL RECOVERED THIS SHIFT' : '');
}

function buildIntelSlide(f) {
  const fig = document.createElement('figure');
  fig.className = 'reel-frame is-intel';
  const card = document.createElement('div');
  card.className = 'intel-title-card';
  const kicker = document.createElement('div');
  kicker.className = 'intel-title-kicker mono';
  kicker.textContent = 'CLASSIFIED // CEDAR EYES ONLY';
  const h = document.createElement('h3');
  h.textContent = 'INTEL GATHERED';
  card.append(kicker, h);
  const cards = f.cards || [];
  if (!cards.length) {
    const empty = document.createElement('div');
    empty.className = 'intel-title-empty';
    empty.textContent = 'NO INTEL RECOVERED THIS SHIFT';
    card.append(empty);
  } else {
    for (const c of cards) {
      const row = document.createElement('div');
      row.className = 'intel-title-row';
      const b = document.createElement('b');
      b.textContent = c.title || String(c.kind || 'INTEL').toUpperCase();
      const t = document.createElement('div');
      t.textContent = c.text || '';
      row.append(b, t);
      card.append(row);
    }
  }
  fig.append(card);
  return fig;
}

function paintCard(text, on = true) {
  const card = $('montageCard');
  if (!card) return;
  card.textContent = text;
  card.classList.toggle('is-on', on);
}

function showIndex(i, { snap } = {}) {
  if (!frames.length) return;
  index = ((i % frames.length) + frames.length) % frames.length;
  const track = $('reelTrack');
  if (track) {
    const nodes = track.children;
    for (let n = 0; n < nodes.length; n++) nodes[n].classList.toggle('is-active', n === index);
    const node = nodes[index];
    // scroll when it does, so the auto-advance never drags the (phone, scrolling) debrief to the taller reel.
    if (node && track.scrollWidth > track.clientWidth + 1) node.scrollIntoView({ inline: 'center', block: 'nearest', behavior: snap ? 'auto' : 'smooth' });
  }
  paintCard(caption(frames[index]), true);
}

function clearEls() {
  paintCard('', false);
  const track = $('reelTrack');
  if (track) track.replaceChildren();
}

// a blob URL that newShift() -> pruneShots() revokes.
export function clearMontage() {
  stopMontage();
  clearEls();
  frames = [];
  index = 0;
}

export function stopMontage() {
  running = false;
  for (const t of timers) clearTimeout(t);
  timers = [];
}

function tick() {
  if (!running || frames.length < 2) return;
  showIndex(index + 1);
  later(tick, 2500);
}

function wireArrows() {
  if (wired) return;
  wired = true;
  const prev = $('reelPrev');
  const next = $('reelNext');
  if (prev) prev.addEventListener('click', () => {
    if (!frames.length) return;
    stopMontage();
    running = true;
    showIndex(index - 1);
    later(tick, 4000);
  });
  if (next) next.addEventListener('click', () => {
    if (!frames.length) return;
    stopMontage();
    running = true;
    showIndex(index + 1);
    later(tick, 4000);
  });
}

export function showMontageIndex(i, opts) {
  if (!frames.length) return 0;
  showIndex(i, opts || { snap: true });
  return index;
}

export function startMontage() {
  stopMontage();
  wireArrows();
  frames = shotsFromShift();
  // dropped; with no captures either the whole reel collapses and the bar says so exactly once.
  const intel = (sim.intel || []).slice();
  noIntel = !intel.length;
  if (!noIntel) frames.push({ kind: 'intel', cards: intel });
  const reel = $('captureReel');
  if (reel) {
    reel.classList.toggle('is-empty', !frames.length);
    reel.classList.toggle('is-single', frames.length < 2);
  }
  const col = reel && reel.closest('.montage-col');
  if (col) col.classList.toggle('is-reel-empty', !frames.length);
  const track = $('reelTrack');
  if (track) {
    track.replaceChildren();
    for (const f of frames) {
      if (f.kind === 'intel') { track.append(buildIntelSlide(f)); continue; }
      const fig = document.createElement('figure');
      fig.className = 'reel-frame';
      const img = document.createElement('img');
      img.alt = caption(f);
      img.decoding = 'async';
      img.title = 'Click to enlarge';
      if (f.url) img.src = f.url;
      else if (f.shot) whenShotReady(f.shot, u => { if (u) img.src = u; });
      img.addEventListener('click', ev => {
        ev.stopPropagation();
        enlarge(img.getAttribute('src') || '', img.alt);
      });
      const cap = document.createElement('figcaption');
      cap.className = 'mono';
      const txt = document.createElement('span');
      txt.textContent = `${f.className}  ${fmtMoney(f.pts || 0, true)}`;
      const save = saveLink(f.url || f.shot, f.file, 'reel-save', 'SAVE');
      save.setAttribute('aria-label', `Save ${f.file}`);
      save.addEventListener('click', () => stopMontage()); // keep this frame up while the download starts
      cap.append(txt, save);
      fig.append(img, cap);
      track.append(fig);
    }
  }
  running = true;
  if (frames.length) showIndex(0, { snap: true });
  else paintCard('NO INTEL RECOVERED THIS SHIFT', true);
  if (frames.length > 1) later(tick, 2500);
  if (typeof window !== 'undefined' && window.nightShift) {
    window.nightShift.showMontageIndex = (i, opts) => {
      stopMontage();
      running = true;
      showIndex(i, opts || { snap: true });
      return index;
    };
    window.nightShift.montageLength = () => frames.length;
  }
}

