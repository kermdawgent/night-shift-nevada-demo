// Lanes = asset groups, columns = GATE | I | II | III | CAPSTONE. Data, prices and gates come from tech.js untouched.
import { getBankroll, fmtDollars, campaignCleared } from './state.js';
import { showBanner } from './hud.js';
import { NIGHTS } from './campaign.js';
import {
  TECH_GROUPS, TECH_UPGRADES, techLevel, maxLevelOf, upgradeStatus, upgradeReason, buyUpgrade, upgradeNightLocked,
  nextPrice, priceFor, groupUnlocked, groupLockText, groupGateIndex, upgradeById, roman, takeMigrationNote,
} from './tech.js';

// LBL sticky lane-label column (wide only), LH lane-label strip on top of each lane (tight only).
const WIDE = { NW: 150, NH: 68, GW: 118, GH: 54, GAP: 28, ROWH: 76, LANEPAD: 12, LANEGAP: 14, LBL: 124, LEFT: 14, TOP: 28, LH: 0 };
const TIGHT = { NW: 128, NH: 62, GW: 100, GH: 50, GAP: 22, ROWH: 68, LANEPAD: 8, LANEGAP: 10, LBL: 0, LEFT: 10, TOP: 22, LH: 22 };
const TIGHT_MQ = '(max-width: 760px), (max-height: 520px)';
const HINT = 'Field-test each asset in its factory-stock form first: its upgrades unlock when you complete the night that introduces it. Three levels each, bought one at a time.';

let modal = null;
let opts = {};
let keyHandler = null;
let resizeHandler = null;
let focusGuard = null;
let prevFocus = null;
let note = '';
let sel = null; // selected card key
let C = WIDE;
let lay = null;

export const isTechOpen = () => !!modal;

export function openTech(o) {
  opts = o || {};
  if (modal) return;
  const refund = takeMigrationNote();
  note = refund > 0
    ? `R&D WAS REORGANIZED INTO TIERED UPGRADES. YOUR OLD PURCHASES WERE REFUNDED: ${fmtDollars(refund)} RETURNED TO THE CAMPAIGN BANK.`
    : '';
  sel = null;
  prevFocus = document.activeElement;
  modal = document.createElement('div');
  modal.id = 'techModal';
  modal.className = 'tech-modal tech-r3';
  let downOnBackdrop = false;
  modal.addEventListener('mousedown', (e) => { downOnBackdrop = e.button === 0 && e.target === modal; });
  modal.addEventListener('click', (e) => {
    const ok = downOnBackdrop && e.button === 0 && e.target === modal;
    downOnBackdrop = false;
    if (ok) closeTech();
  });
  document.body.appendChild(modal);
  keyHandler = (e) => {
    if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey) { trapTab(e); return; }
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeTech();
  };
  window.addEventListener('keydown', keyHandler, true);
  focusGuard = (e) => {
    if (!modal || !e.target || modal.contains(e.target)) return;
    const t = modal.querySelector('.tech-close') || focusables()[0];
    if (t) t.focus({ preventScroll: true });
  };
  document.addEventListener('focusin', focusGuard);
  resizeHandler = () => { if ((isTight() ? TIGHT : WIDE) !== C) render(); };
  window.addEventListener('resize', resizeHandler);
  render();
  const x = modal.querySelector('.tech-close');
  if (x) x.focus({ preventScroll: true });
}

export function closeTech() {
  if (!modal) return;
  window.removeEventListener('keydown', keyHandler, true);
  window.removeEventListener('resize', resizeHandler);
  document.removeEventListener('focusin', focusGuard);
  keyHandler = null;
  resizeHandler = null;
  focusGuard = null;
  modal.remove();
  modal = null;
  const back = prevFocus;
  prevFocus = null;
  if (back && back !== document.body && back.isConnected && back.focus) back.focus({ preventScroll: true });
}

// (tabindex="-1" containers such as .tech-window / #techPanel are excluded).
const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]';
function focusables() {
  if (!modal) return [];
  return [...modal.querySelectorAll(FOCUSABLE)].filter((el) =>
    el.tabIndex >= 0 && !el.disabled && !el.closest('[hidden]') && el.getClientRects().length > 0);
}

// Intervene only when focus has escaped, or at the two wrap points (or from a container with no
// tabbable neighbour in that direction). Everything else, including the .tech-panel Shift+Tab ->
// selected card hand-off, keeps the browser's natural order.
function trapTab(e) {
  const list = focusables();
  if (!list.length) return;
  const first = list[0], last = list[list.length - 1];
  const a = document.activeElement;
  let to = null;
  if (!a || a === document.body || !modal.contains(a)) to = e.shiftKey ? last : first;
  else if (e.shiftKey && a === first) to = last;
  else if (!e.shiftKey && a === last) to = first;
  else if (!list.includes(a)) {
    // Focus sits on a non-tabbable container (e.g. the empty / no-BUY panel): wrap only if no tabbable
    // element lies beyond it in that direction (descendants count as FOLLOWING, which matches Tab order).
    const dir = e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    if (!list.some((el) => a.compareDocumentPosition(el) & dir)) to = e.shiftKey ? last : first;
  }
  if (!to) return;
  e.preventDefault();
  to.focus({ preventScroll: true });
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mq = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
const isTight = () => mq(TIGHT_MQ);
const isCap = (u) => maxLevelOf(u) === 1;
const keyOf = (id, level) => id + ':' + level; // 'gh_bank:2', 'gh_overwatch:cap'
const gateKey = (gid) => 'gate:' + gid;
const groupOf = (gid) => TECH_GROUPS.find((g) => g.id === gid);
const upsOf = (gid) => TECH_UPGRADES.filter((u) => u.group === gid);
const LEVELS = Math.max(1, ...TECH_UPGRADES.filter((u) => !isCap(u)).map(maxLevelOf));

// re-cleared yet. One line, only when that applies.
const OWNED_NOTE = 'Owned gear returns as you re-clear nights.';
const ownedButLocked = () => TECH_GROUPS.some((g) => !groupUnlocked(g.id) && upsOf(g.id).some((u) => techLevel(u.id) > 0));

function pips(u) {
  const max = maxLevelOf(u);
  const l = techLevel(u.id);
  let s = '';
  for (let i = 1; i <= max; i++) s += i <= l ? '●' : '○';
  return s;
}

function buttonLabel(u, st) {
  if (st === 'maxed') return 'MAXED';
  const l = techLevel(u.id);
  if (isCap(u)) return 'BUY';
  return l ? `UPGRADE → ${roman(l + 1)}` : 'BUY I';
}

// Lanes by group, columns by level, rows stacked inside a lane -> pos[key] = {x, y, w, h}.
function layout() {
  const pos = {};
  const lanes = [];
  const x0 = C.LBL + C.LEFT;
  const lx = (k) => x0 + C.GW + C.GAP + (k - 1) * (C.NW + C.GAP); // k = LEVELS + 1 is the capstone column
  let y = C.TOP + Math.round(C.LANEGAP / 2);
  for (const g of TECH_GROUPS) {
    const ups = upsOf(g.id);
    const rows = ups.filter((u) => !isCap(u));
    const inner = Math.max(1, rows.length) * C.ROWH - (C.ROWH - C.NH);
    const top = y + C.LH + C.LANEPAD;
    rows.forEach((u, i) => {
      for (let k = 1; k <= maxLevelOf(u); k++) pos[keyOf(u.id, k)] = { x: lx(k), y: top + i * C.ROWH, w: C.NW, h: C.NH };
    });
    pos[gateKey(g.id)] = { x: x0, y: top + Math.round((inner - C.GH) / 2), w: C.GW, h: C.GH };
    for (const u of ups.filter(isCap)) {
      // Capstone sits level with the middle of its requirement rows.
      const ys = (u.req || []).map(([r, l]) => pos[keyOf(r, l)]).filter(Boolean).map((p) => p.y);
      const cy = ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : top + (inner - C.NH) / 2;
      pos[keyOf(u.id, 'cap')] = { x: lx(LEVELS + 1), y: Math.round(cy), w: C.NW, h: C.NH };
    }
    const h = C.LH + 2 * C.LANEPAD + inner;
    lanes.push({ g, ups, y, h });
    y += h + C.LANEGAP;
  }
  return { pos, lanes, x0, lx, W: lx(LEVELS + 1) + C.NW + C.LEFT, H: y };
}

// 'owned' | 'available' | 'poor' | 'locked' | 'req' for one level card (capstones: k = 1).
function levelState(u, k) {
  const l = techLevel(u.id);
  if (k <= l) return 'owned';
  if (k > l + 1) return 'locked';
  const st = upgradeStatus(u.id);
  return st === 'available' || st === 'poor' || st === 'req' ? st : 'locked';
}
const GLYPH = { owned: '✔', available: '◆', poor: '◆', locked: '🔒', req: '🔒' };

function linkList() {
  const out = [];
  for (const { g, ups } of lay.lanes) {
    const gOpen = groupUnlocked(g.id);
    for (const u of ups) {
      const l = techLevel(u.id);
      const open = gOpen && !upgradeNightLocked(u.id);
      if (isCap(u)) {
        const req = u.req || [];
        for (const [r, lv] of req) out.push([keyOf(r, lv), keyOf(u.id, 'cap'), l ? 'owned' : (open && techLevel(r) >= lv ? 'avail' : 'locked')]);
        if (!req.length) out.push([gateKey(g.id), keyOf(u.id, 'cap'), l ? 'owned' : (open ? 'avail' : 'locked')]);
        continue;
      }
      out.push([gateKey(g.id), keyOf(u.id, 1), l >= 1 ? 'owned' : (open ? 'avail' : 'locked')]);
      for (let k = 2; k <= maxLevelOf(u); k++) {
        out.push([keyOf(u.id, k - 1), keyOf(u.id, k), l >= k ? 'owned' : (open && l === k - 1 ? 'avail' : 'locked')]);
      }
    }
  }
  return out;
}

function linkSvg() {
  let s = '';
  for (const [ka, kb, cls] of linkList()) {
    const a = lay.pos[ka], b = lay.pos[kb];
    if (!a || !b) continue;
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, mx = x2 - C.GAP / 2;
    const d = y1 === y2 ? `M${x1},${y1} H${x2}` : `M${x1},${y1} H${mx} V${y2} H${x2}`;
    s += `<path class="tlink ${cls}" data-a="${ka}" data-b="${kb}" d="${d}"/>`;
  }
  return s;
}

// Every card on the way back to the gate (capstones: both parent lines; gate: its whole lane).
function chainOf(key) {
  const set = new Set();
  if (!key) return set;
  const [a, b] = key.split(':');
  if (a === 'gate') {
    set.add(key);
    for (const u of upsOf(b)) {
      if (isCap(u)) set.add(keyOf(u.id, 'cap'));
      else for (let k = 1; k <= maxLevelOf(u); k++) set.add(keyOf(u.id, k));
    }
    return set;
  }
  const u = upgradeById(a);
  if (!u) return set;
  set.add(gateKey(u.group));
  if (isCap(u)) {
    set.add(key);
    for (const [r, lv] of u.req || []) {
      const ru = upgradeById(r);
      if (ru) set.add(gateKey(ru.group));
      for (let k = 1; k <= lv; k++) set.add(keyOf(r, k));
    }
  } else {
    for (let k = 1; k <= Number(b); k++) set.add(keyOf(a, k));
  }
  return set;
}

// Toggles chain classes in place (no re-render).
function applyChain(key) {
  if (!modal) return;
  const set = chainOf(key);
  modal.classList.toggle('has-chain', set.size > 0);
  modal.querySelectorAll('.tech-node').forEach((n) => n.classList.toggle('is-chain', set.has(n.dataset.key)));
  modal.querySelectorAll('.tlink').forEach((p) => p.classList.toggle('hot', set.has(p.dataset.a) && set.has(p.dataset.b)));
}

function nodeHtml(key, o) {
  const p = lay.pos[key];
  const cls = (o.st === 'req' ? 'locked req' : o.st) + (o.extra ? ' ' + o.extra : '') + (key === sel ? ' sel' : '');
  return `<button type="button" class="tech-node ${cls}" data-key="${key}" data-id="${o.id}" data-level="${o.level}" data-status="${o.st}" data-group="${o.group}"
    aria-pressed="${key === sel}" aria-controls="techPanel" aria-label="${esc(o.aria)}" title="${esc(o.title || o.aria)}"
    style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px">
    <span class="tn-code">${esc(o.code)}</span><span class="tn-glyph">${GLYPH[o.st]}</span>
    <span class="tn-name">${esc(o.name)}</span>
    ${o.cost ? `<span class="tn-cost">${o.cost}</span>` : ''}${o.tag ? `<span class="tn-tag">${o.tag}</span>` : ''}
  </button>`;
}

function nodesHtml() {
  let s = '';
  for (const { g, ups } of lay.lanes) {
    const open = groupUnlocked(g.id);
    const n = groupGateIndex(g.id) + 1;
    s += nodeHtml(gateKey(g.id), {
      id: g.id, level: 'gate', group: g.id, st: open ? 'owned' : 'locked', extra: 'tech-gate',
      code: 'GATE', name: `NIGHT ${n} FIELD TEST`,
      aria: `${g.name} gate: Night ${n} field test, ${open ? 'cleared' : 'locked'}`,
      title: open ? `Night ${n} field test cleared` : groupLockText(g.id),
    });
    for (const u of ups) {
      if (isCap(u)) {
        const st = levelState(u, 1);
        const price = fmtDollars(priceFor(u.id, 1));
        s += nodeHtml(keyOf(u.id, 'cap'), {
          id: u.id, level: 'cap', group: g.id, st, extra: 'tech-cap', code: u.code, name: u.name, cost: price, tag: 'CAPSTONE',
          aria: `${u.name}, capstone, ${price}, ${st === 'req' ? 'locked' : st}`,
          title: `${u.name} (${price})${st === 'owned' ? '' : upgradeReason(u.id) ? ': ' + upgradeReason(u.id) : ''}`,
        });
        continue;
      }
      const l = techLevel(u.id);
      for (let k = 1; k <= maxLevelOf(u); k++) {
        const st = levelState(u, k);
        const price = fmtDollars(priceFor(u.id, k));
        const why = k > l + 1 ? `Needs ${u.name} ${roman(k - 1)}` : (k === l + 1 ? upgradeReason(u.id) : '');
        s += nodeHtml(keyOf(u.id, k), {
          id: u.id, level: k, group: g.id, st, code: `${u.code}-${roman(k)}`, name: u.name, cost: price,
          aria: `${u.name} ${roman(k)}, ${price}, ${st}`,
          title: `${u.name} ${roman(k)} (${price})${why ? ': ' + why : ''}`,
        });
      }
    }
  }
  return s;
}

function graphHtml() {
  const heads = [['GATE', lay.x0, C.GW]];
  for (let k = 1; k <= LEVELS; k++) heads.push([roman(k), lay.lx(k), C.NW]);
  heads.push(['CAPSTONE', lay.lx(LEVELS + 1), C.NW]);
  const lanes = lay.lanes.map(({ g, ups, y, h }) => {
    const open = groupUnlocked(g.id);
    const done = ups.reduce((n, u) => n + techLevel(u.id), 0);
    const total = ups.reduce((n, u) => n + maxLevelOf(u), 0);
    return `<div class="tech-lane${open ? '' : ' is-locked'}" data-group="${g.id}" style="top:${y}px;width:${lay.W}px;height:${h}px">
      <div class="tech-lanelabel"${C.LBL ? ` style="width:${C.LBL}px"` : ` style="height:${C.LH}px"`}>
        <b>${esc(g.name)}</b><span class="tl-blurb">${esc(g.blurb)}</span>
        <span class="tl-count">${open ? `${done}/${total}` : `🔒 NIGHT ${groupGateIndex(g.id) + 1}`}</span>
      </div></div>`;
  }).join('');
  return `<div class="tech-canvas" style="width:${lay.W}px;height:${lay.H}px">
    <div class="tech-colheads" style="height:${C.TOP}px;line-height:${C.TOP}px">${heads.map(([t, x, w]) => `<span class="tech-colhead" style="left:${x}px;width:${w}px">${t}</span>`).join('')}</div>
    ${lanes}
    <svg class="tech-links" width="${lay.W}" height="${lay.H}" viewBox="0 0 ${lay.W} ${lay.H}" aria-hidden="true">${linkSvg()}</svg>
    ${nodesHtml()}
  </div>`;
}

const reqList = (items) => `<ul class="tp-req">${items.map((r) => `<li class="${r.ok ? 'ok' : ''}">${r.ok ? '✔' : '○'} ${esc(r.text)}</li>`).join('')}</ul>`;
const X_BTN = '<button type="button" class="tp-x" aria-label="Deselect card">✕</button>';

function gatePanelHtml(gid) {
  const g = groupOf(gid);
  const open = groupUnlocked(gid);
  const n = groupGateIndex(gid) + 1;
  const ups = upsOf(gid).map((u) => ({
    ok: techLevel(u.id) >= maxLevelOf(u),
    text: `${u.name}: ${isCap(u) ? (techLevel(u.id) ? 'FIELDED' : 'CAPSTONE') : `LV ${techLevel(u.id) ? roman(techLevel(u.id)) : '0'}/${roman(maxLevelOf(u))}`}`,
  }));
  return `<div class="tp-scroll">${X_BTN}
      <div class="tp-code">GATE</div>
      <h2>Night ${n} Field Test</h2>
      <div class="tp-meta">${esc(g.name)} // GATE</div>
      <p class="tp-desc">${esc(g.blurb)}</p>
      <div class="tp-effect">${open ? 'Factory-stock field test complete. Upgrades for this asset are open.' : esc(groupLockText(gid)) + '.'}</div>
      <div class="tp-sub">UPGRADES</div>${reqList(ups)}
    </div>
    <div class="tp-foot">
      <div class="tp-reason ${open ? 'owned' : ''}">${open ? 'Gate cleared.' : esc(groupLockText(gid))}</div>
      <button type="button" class="tp-buy" disabled>${open ? 'CLEARED' : 'LOCKED'}</button>
    </div>`;
}

function panelHtml() {
  if (!sel) {
    return `<div class="tp-scroll"><div class="tp-code">R&amp;D</div><h2>Select a card</h2>
      <p class="tp-desc">${esc(HINT)}</p>
      <div class="tp-effect">Click a card to see its effect, price and prerequisites, then BUY or UPGRADE it here. Its line back to the field-test gate lights up gold.</div></div>`;
  }
  const [a, b] = sel.split(':');
  if (a === 'gate') return gatePanelHtml(b);
  const u = upgradeById(a);
  const g = groupOf(u.group);
  const cap = isCap(u);
  const st = upgradeStatus(u.id);
  const l = techLevel(u.id);
  const max = maxLevelOf(u);
  const next = l < max ? l + 1 : 0;
  const view = cap ? 1 : Number(b);
  const meta = cap ? (l ? 'FIELDED' : 'CAPSTONE') : `LV ${l ? roman(l) : '0'}/${roman(max)}`;
  const price = next ? fmtDollars(nextPrice(u.id)) : '—';
  const n = groupGateIndex(u.group) + 1;
  const reqs = [{ ok: groupUnlocked(u.group), text: `Night ${n} field test (${g.name})` }];
  if (typeof u.unlockNight === 'number') reqs.push({ ok: !upgradeNightLocked(u.id), text: `Unlocks Night ${u.unlockNight}` });
  if (cap) {
    for (const [r, lv] of u.req || []) reqs.push({ ok: techLevel(r) >= lv, text: `${upgradeById(r).name} ${roman(lv)}` });
  } else {
    const upto = Math.max(next || max, view);
    for (let k = 1; k < upto; k++) reqs.push({ ok: l >= k, text: `${u.name} ${roman(k)}` });
  }
  const reason = st === 'available' ? (cap || !l ? 'Ready to buy.' : 'Ready to upgrade.') : upgradeReason(u.id);
  const rcls = st === 'poor' ? 'poor' : (st === 'maxed' || st === 'available' ? 'owned' : '');
  const ahead = !cap && next && view > next
    ? `<div class="tp-view">Level ${roman(view)} costs ${fmtDollars(priceFor(u.id, view))}. Levels are bought in order: next is ${roman(next)}.</div>` : '';
  const label = buttonLabel(u, st);
  const spoken = label.replace('→', 'to'); // "UPGRADE to II" for screen readers / tooltip
  return `<div class="tp-scroll${cap ? ' is-cap' : ''}">${X_BTN}
      <div class="tp-code">${u.code}</div>
      <h2>${esc(u.name)}</h2>
      <div class="tp-meta">${esc(g.name)} // ${meta} <span class="tp-pips" aria-hidden="true">${pips(u)}</span></div>
      <p class="tp-desc">${esc(u.desc)}</p>
      <div class="tp-effect">
        <div><span class="tp-k">NOW</span>${esc(u.fx(l))}</div>
        ${next ? `<div class="tp-next"><span class="tp-k">NEXT</span>${esc(u.fx(l + 1))}</div>` : ''}
      </div>
      <div class="tp-cost${st === 'poor' ? ' poor' : ''}">${price}</div>
      <div class="tp-sub">PREREQUISITES</div>${reqList(reqs)}
      ${ahead}
    </div>
    <div class="tp-foot">
      <div class="tp-reason ${rcls}">${esc(reason)}</div>
      ${next ? `<span class="tp-foot-price${st === 'poor' ? ' poor' : ''}">${price}</span>` : ''}
      <button type="button" class="tp-buy" data-id="${u.id}" ${st === 'available' ? '' : 'disabled'}
        aria-label="${esc(u.name)}: ${spoken}${next ? ' ' + price : ''}" title="${spoken}${next ? ' ' + price : ''}">${label}</button>
    </div>`;
}

function buy(id) {
  const res = buyUpgrade(id);
  const u = upgradeById(id);
  if (res.ok) {
    const lv = isCap(u) ? '' : ' ' + roman(res.level);
    showBanner('R&D COMPLETE — ' + u.name.toUpperCase() + lv, false, 2.5);
    // Selection follows the upgrade to its new next level (or stays on the last one).
    sel = isCap(u) ? keyOf(id, 'cap') : keyOf(id, Math.min(res.level + 1, maxLevelOf(u)));
    if (opts.onChange) opts.onChange();
  } else if (res.reason) {
    showBanner(res.reason.toUpperCase(), true, 2);
  }
  render();
  if (res.ok) reveal(sel);
}

function drawPanel() {
  const p = modal.querySelector('.tech-panel');
  if (!p) return;
  p.innerHTML = panelHtml();
  p.classList.toggle('is-empty', !sel);
  const b = p.querySelector('.tp-buy');
  if (b && b.dataset.id) b.onclick = () => buy(b.dataset.id);
  const x = p.querySelector('.tp-x');
  if (x) x.onclick = () => {
    const card = modal.querySelector('.tech-node.sel');
    select(null);
    (card || modal.querySelector('.tech-close'))?.focus({ preventScroll: true });
  };
}

// panel container). preventScroll + restoring the canvas scroll keeps the graph where it was.
function focusPanel() {
  if (!modal) return;
  const p = modal.querySelector('.tech-panel');
  if (!p || p.classList.contains('is-empty')) return;
  const sc = modal.querySelector('.tech-scroll');
  const x = sc ? sc.scrollLeft : 0, y = sc ? sc.scrollTop : 0;
  const target = p.querySelector('.tp-buy:not(:disabled)') || p;
  target.focus({ preventScroll: true });
  if (sc) { sc.scrollLeft = x; sc.scrollTop = y; }
}

// Keep the selected card on screen once the phone sheet has taken its share.
function reveal(key) {
  const sc = modal.querySelector('.tech-scroll');
  const el = key && modal.querySelector(`.tech-node[data-key="${key}"]`);
  if (!sc || !el) return;
  const a = sc.getBoundingClientRect(), b = el.getBoundingClientRect();
  const padT = C.TOP + 6, padL = C.LBL + 6;
  if (b.bottom > a.bottom - 6) sc.scrollTop += b.bottom - a.bottom + 6;
  else if (b.top < a.top + padT) sc.scrollTop -= a.top + padT - b.top;
  if (b.left < a.left + padL) sc.scrollLeft -= a.left + padL - b.left;
  else if (b.right > a.right - 6) sc.scrollLeft += b.right - a.right + 6;
}

// Selection redraws only the panel and flips classes; the graph (and its scroll) stays put.
function select(key) {
  if (!modal) return;
  sel = key && lay.pos[key] ? key : null;
  modal.querySelectorAll('.tech-node').forEach((n) => {
    const on = n.dataset.key === sel;
    n.classList.toggle('sel', on);
    n.setAttribute('aria-pressed', String(on));
  });
  drawPanel();
  applyChain(sel);
  reveal(sel);
}

function render() {
  if (!modal) return;
  const prev = modal.querySelector('.tech-scroll');
  const keepX = prev ? prev.scrollLeft : 0;
  const keepY = prev ? prev.scrollTop : 0;
  const hadFocus = modal.contains(document.activeElement);
  C = isTight() ? TIGHT : WIDE;
  lay = layout();
  if (sel && !lay.pos[sel]) sel = null;
  const cleared = Math.max(0, Math.min(NIGHTS.length, campaignCleared() + 1));
  modal.classList.toggle('is-tight', C === TIGHT);
  modal.innerHTML = `<div class="tech-window" role="dialog" aria-modal="true" tabindex="-1" aria-label="R&D upgrades">
    <header class="tech-head"><h1>R&amp;D<span class="tr-h1x"> // UPGRADES</span></h1>
      <div class="tech-stats"><span>BANK <b${getBankroll() < 0 ? ' class="is-negative"' : ''}>${fmtDollars(getBankroll())}</b></span><span>CLEARED <b>${cleared}/${NIGHTS.length}</b></span></div>
      <button type="button" class="tech-close">Close</button></header>
    ${note ? `<div class="tq-note" role="status">${esc(note)} <button type="button" class="tq-note-x" aria-label="Dismiss">✕</button></div>` : ''}
    <p class="tr-hint">${esc(HINT)}</p>
    ${ownedButLocked() ? `<p class="tr-hint tr-owned-note" role="note">${esc(OWNED_NOTE)}</p>` : ''}
    <div class="tech-body">
      <div class="tech-scroll">${graphHtml()}</div>
      <aside class="tech-panel" id="techPanel" tabindex="-1" aria-label="Upgrade detail"></aside>
    </div>
    <footer class="tech-legend">
      <span><i class="lg owned"></i>Owned</span><span><i class="lg available"></i>Available</span>
      <span><i class="lg poor"></i>Need funds</span><span><i class="lg locked"></i>Locked</span>
      <span><i class="lg chain"></i>Selected chain</span>
    </footer>
  </div>`;
  drawPanel();
  const sc = modal.querySelector('.tech-scroll');
  sc.scrollLeft = keepX;
  sc.scrollTop = keepY;
  applyChain(sel);
  modal.querySelector('.tech-close').onclick = closeTech;
  const nx = modal.querySelector('.tq-note-x');
  if (nx) nx.onclick = () => { note = ''; render(); };
  // Tap / click selects a card; a click on empty canvas clears the selection.
  sc.addEventListener('click', (e) => {
    const n = e.target.closest ? e.target.closest('.tech-node') : null;
    select(n ? n.dataset.key : null);
    // so the action is one Tab away instead of ~99. Mouse / touch clicks (detail >= 1) keep focus.
    if (n && e.detail === 0) focusPanel();
  });
  const panel = modal.querySelector('.tech-panel');
  if (panel) {
    panel.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || !e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      const card = modal.querySelector('.tech-node.sel');
      if (!card) return;
      const first = panel.querySelector('button:not(:disabled)');
      if (document.activeElement !== panel && document.activeElement !== first) return;
      e.preventDefault();
      card.focus({ preventScroll: true });
    });
  }
  // Hover preview of a chain (mouse only); leaving falls back to the selected card's chain.
  if (mq('(hover: hover)')) {
    sc.querySelectorAll('.tech-node').forEach((n) => {
      n.addEventListener('mouseenter', () => applyChain(n.dataset.key));
      n.addEventListener('mouseleave', () => applyChain(sel));
    });
  }
  if (hadFocus) {
    const f = modal.querySelector('.tp-buy:not(:disabled)') || modal.querySelector('.tech-node.sel') || modal.querySelector('.tech-close');
    if (f) f.focus({ preventScroll: true });
  }
}
