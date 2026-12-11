// DOM-side HUD: telemetry, console buttons, alert banner, capture gallery,
// persistent CIVNET intercept sidebar, and the debrief / game-over modal.

import { ZOOMS, UAP_CLASSES, POD, EXPOSURE, LEVEL, LURE, CASE, SUPPLY, ASSET, ARV, GH, PRED, LOGI } from './config.js';
import { emit } from './events.js';
import { sim, prefs, currentAltitude, formatShiftClock, fmtMoney, getBankroll, fmtDollars, clockWarpTag, coverBankDraw } from './state.js';
import { viralCostOf } from './feed.js';
import { nightAt, currentMissions, assetUnlockNight } from './campaign.js';
import { missionState, missionDef } from './missions.js';
import { newAssetNames } from './overworld.js';
import { startMontage, stopMontage, clearMontage } from './montage.js';
import { isNevadaAO, irNightMult } from './scan.js';
import { isFireWindow, isStraitsFog, inJamZone, getActiveMap, inBloom, inStorm } from './maps/runtime.js';
import { pausableTimeout } from './uiPause.js';
import { saveLink, captureFileName } from './highlightShot.js';

const $ = id => document.getElementById(id);
const MAX_CARDS = 50;

// ---------------------------------------------------------------------------
// Banner
// ---------------------------------------------------------------------------
let bannerBatch = null;
export function beginBannerBatch() { bannerBatch = []; }
export function endBannerBatch() { const b = bannerBatch || []; bannerBatch = null; return b; }

export function showBanner(text, danger = false, duration = 2.4) {
  if (bannerBatch) { bannerBatch.push({ text: String(text || ''), danger, duration }); return; }
  sim.banner.text = text;
  sim.banner.danger = danger;
  sim.banner.timer = duration;
  const el = $('alertBanner');
  el.textContent = text;
  el.classList.toggle('is-danger', danger);
  const s = String(text || '');
  el.classList.toggle('is-big-alert', s.startsWith('PACK EMP'));
  el.classList.toggle('site-ident', s.startsWith('SITE IDENTIFIED'));
  el.classList.toggle('is-theater-ok', s.startsWith('SUPPLY REFUNDED') || s.startsWith('TIPS RESET'));
  el.classList.add('is-visible');
}

export function hideBanner() {
  sim.banner.timer = 0;
  sim.banner.danger = false;
  $('alertBanner').classList.remove('is-visible', 'is-danger', 'is-theater-ok');
}

export function updateBanner(dt) {
  if (sim.banner.timer <= 0) return;
  sim.banner.timer -= dt;
  if (sim.banner.timer <= 0) hideBanner();
}

// ---------------------------------------------------------------------------
// Capture gallery
// ---------------------------------------------------------------------------
export function renderGallery() {
  const container = $('captureGallery');
  $('captureCountLabel').textContent = `${sim.captures.length} / ${POD.maxCaptures}`;

  if (sim.captures.length === 0) {
    const hint = document.createElement('span');
    hint.className = 'hint';
    hint.textContent = 'No captures logged — slew FLIR pod onto a UAP and click to capture';
    container.replaceChildren(hint);
    return;
  }

  // encoding (main.js re-renders the gallery when it lands). Small SAVE (⤓) per thumb, not tab-focusable.
  container.replaceChildren(...sim.captures.map(cap => {
    const item = document.createElement('div');
    item.className = 'thumb';
    item.title = `${cap.className} (${cap.tierLabel}) · ${cap.polarity} · ${cap.altitude} · ${fmtMoney(cap.pts, true)}`;
    const url = cap.thumbUrl;
    if (url) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = `${cap.className} FLIR capture`;
      img.decoding = 'async';
      item.appendChild(img);
      const save = saveLink(url, captureFileName(cap.n || 1), 'thumb-save', '⤓');
      save.tabIndex = -1;
      save.setAttribute('aria-label', `Save capture ${cap.n || 1}`);
      save.addEventListener('click', () => setTimeout(() => save.blur(), 0));
      item.appendChild(save);
    } else if (cap.shot && !cap.shot.dead && !cap.shot.failed) {
      item.classList.add('is-pending');
    } else {
      item.classList.add('is-noimg');
    }
    const tag = document.createElement('span');
    tag.className = 'thumb-tag';
    tag.textContent = `${cap.type} ${fmtMoney(cap.pts, true)}`;
    item.appendChild(tag);
    return item;
  }));
}

// ---------------------------------------------------------------------------
// CIVNET intercept cards
// ---------------------------------------------------------------------------
function formatReach(n) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n);
}

function highlightPlaces(text, post) {
  const body = document.createElement('p');
  body.className = 'civ-body';
  const needles = [post.place, post.road].filter(Boolean);
  if (!needles.length) {
    body.textContent = text;
    return body;
  }
  const escaped = needles.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  let last = 0;
  const src = String(text);
  let m;
  while ((m = re.exec(src))) {
    if (m.index > last) body.append(src.slice(last, m.index));
    const em = document.createElement('span');
    em.className = 'civ-place';
    em.textContent = m[0];
    body.append(em);
    last = m.index + m[0].length;
  }
  if (last < src.length) body.append(src.slice(last));
  return body;
}

function openStill(src, alt) {
  const box = $('stillLightbox');
  const img = $('stillLightboxImg');
  if (!box || !img) return;
  box.classList.remove('is-capture');
  document.body.classList.remove('is-capture-view');
  img.src = src;
  img.alt = alt || 'Civilian phone still';
  box.hidden = false;
}

function closeStill() {
  const box = $('stillLightbox');
  if (box) {
    const wasCapture = box.classList.contains('is-capture');
    box.hidden = true;
    box.classList.remove('is-capture');
    const img = $('stillLightboxImg');
    if (wasCapture && img) img.removeAttribute('src');
  }
  document.body.classList.remove('is-capture-view');
}

const atHandle = h => (h ? '@' + String(h).replace(/^@+/, '') : '');

export function buildPostCard(post, opts = {}) {
  const isIg = post.platform === 'IG';
  const viral = Boolean(post.viralNote) || post.reach >= 10000;
  const card = document.createElement('article');
  const compact = Boolean(opts.compact);
  const maxReplies = opts.maxReplies != null ? opts.maxReplies : Infinity;
  card.className = `civ-card ${isIg ? 'is-ig' : 'is-x'}${viral ? ' is-viral' : ''}${compact ? ' is-compact' : ' is-unread'}`;
  card.dataset.postId = String(post.id);
  card.setAttribute('role', 'article');

  const head = document.createElement('div');
  head.className = 'civ-card-head';
  const badge = document.createElement('span');
  badge.className = 'civ-badge';
  badge.textContent = viral
    ? 'CRITICAL LEAK'
    : (post.quote ? 'SIGINT / QUOTE'
      : (isIg ? 'SIGINT / MEDIA FRAME' : 'SIGINT / TEXT'));
  const meta = document.createElement('span');
  meta.className = 'civ-meta';
  meta.textContent = `#${post.packet || post.id}  ${post.clock}`;
  head.append(badge, meta);

  const actor = document.createElement('div');
  actor.className = 'civ-actor';
  const handle = document.createElement('span');
  handle.className = 'civ-handle';
  handle.textContent = atHandle(post.handle);
  actor.append(handle);
  if (post.flair) {
    const flair = document.createElement('span');
    flair.className = 'civ-flair';
    flair.textContent = post.flair;
    actor.append(flair);
  }

  const body = highlightPlaces(post.text, post);

  let still = null;
  if (post.still) {
    still = document.createElement('button');
    still.type = 'button';
    still.className = 'civ-still';
    still.title = 'Enlarge civilian still';
    const img = document.createElement('img');
    img.src = post.still;
    img.alt = `Phone still from ${post.place || 'the basin'}`;
    still.append(img);
    still.addEventListener('click', ev => {
      ev.stopPropagation();
      openStill(post.still, img.alt);
    });
  }
  if (still && !compact) card.append(head, actor, still, body);
  else card.append(head, actor, body);

  if (post.quote && post.quote.text) {
    const qwrap = document.createElement('div');
    qwrap.className = 'civ-quote';
    const qactor = document.createElement('div');
    qactor.className = 'civ-quote-actor';
    const qh = document.createElement('span');
    qh.className = 'civ-handle';
    qh.textContent = atHandle(post.quote.handle);
    qactor.append(qh);
    if (post.quote.flair) {
      const qf = document.createElement('span');
      qf.className = 'civ-flair';
      qf.textContent = post.quote.flair;
      qactor.append(qf);
    }
    const qbody = highlightPlaces(post.quote.text, post.quote);
    qbody.className = 'civ-quote-body';
    qwrap.append(qactor, qbody);
    card.append(qwrap);
  }

  if ((post.replies && post.replies.length) || post.viralNote) {
    const thread = document.createElement('div');
    thread.className = 'civ-thread';
    for (const reply of (post.replies || []).slice(0, maxReplies)) {
      const row = document.createElement('div');
      row.className = 'civ-reply';
      const rh = document.createElement('span');
      rh.className = 'civ-reply-handle';
      rh.textContent = atHandle(reply.handle);
      row.append(rh, document.createTextNode(' ' + reply.text));
      thread.append(row);
    }
    if (post.viralNote) {
      const note = document.createElement('div');
      note.className = 'civ-viral-note';
      note.textContent = post.viralNote;
      thread.append(note);
    }
    card.append(thread);
  }

  const foot = document.createElement('div');
  foot.className = 'civ-foot';
  const reach = document.createElement('span');
  reach.textContent = isIg
    ? `▶ ${formatReach(post.reach)} VIEWS`
    : `IMP ${formatReach(post.reach)} · ⟲ ${formatReach(Math.round(post.reach / 6))}`;
  const payBox = document.createElement('span');
  payBox.className = 'civ-payoff';
  const payBtn = document.createElement('button');
  payBtn.type = 'button';
  payBtn.className = 'btn-payoff';
  payBtn.textContent = post.unpayable ? "CAN'T BE BOUGHT" : (post.payLabel || 'PAY OFF') + ' ' + fmtMoney(post.payoffCost);
  if (post.unpayable) { payBtn.disabled = true; card.classList.add('is-unpayable'); }
  payBtn.addEventListener('click', ev => {
    ev.stopPropagation();
    emit('PAYOFF_REQUEST', post.id);
  });
  const payStatus = document.createElement('span');
  payStatus.className = 'civ-payoff-status';
  payBox.append(payBtn, payStatus);
  const noPay = post.payState === 'none' && !post.unpayable;
  foot.append(reach);
  if (!noPay) foot.append(payBox);
  card.append(foot);
  if (!noPay) card.dataset.payoffId = String(post.id);

  card.addEventListener('mouseenter', () => {
    card.classList.remove('is-unread');
    sim.exposure.hoveredPostId = post.id;
    card.classList.add('is-focus');
  });
  card.addEventListener('mouseleave', () => {
    sim.exposure.hoveredPostId = null;
    card.classList.remove('is-focus');
  });

  pausableTimeout(() => card.classList.remove('is-unread'), 5000);
  return card;
}

function updateToastOverflow() {
  const stack = $('toastFeed');
  if (!stack) return;
  const toasts = Array.from(stack.querySelectorAll('.toast:not(.is-out)'));
  const over = toasts.length - 3;
  // Desktop: `phone` is false and this is the original rule.
  const phone = Boolean(PHONE_FEED && PHONE_FEED.matches);
  toasts.forEach((t, i) => t.classList.toggle('is-over', !t.dataset.expanded && i < over && !(phone && t.classList.contains('is-pinned'))));
  const hidden = toasts.filter(t => t.classList.contains('is-over')).length;
  let more = $('toastMore');
  if (hidden > 0) {
    if (!more) {
      more = document.createElement('button');
      more.type = 'button';
      more.id = 'toastMore';
      more.className = 'toast-more';
      more.addEventListener('click', () => {
        stack.querySelectorAll('.toast').forEach(t => {
          t.dataset.expanded = '1';
          t.classList.remove('is-over');
        });
        more.hidden = true;
      });
      stack.append(more);
    }
    more.hidden = false;
    more.textContent = `+${hidden} more`;
  } else if (more) {
    more.hidden = true;
  }
  markFeedNewest();
}

// (toast, intel strip, oversight mail) gets a decreasing --feed-seq used as its flex `order`, and the
// newest live item gets .is-newest (portrait shows only that one until the CIVNET drawer is opened).
// Desktop ignores both, so its order and layout are unchanged.
let feedSeq = 0;
const PORTRAIT_PHONE = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 599px)') : null;
const PHONE_FEED = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(max-width: 599px), (min-width: 600px) and (max-height: 450px)') : null;
function stampFeedItem(el) {
  if (el) el.style.setProperty('--feed-seq', String(-(++feedSeq)));
}
function markFeedNewest() {
  const stack = $('toastFeed');
  if (!stack) return;
  let best = null; let bestSeq = Infinity; let live = 0; let pinned = 0;
  for (const el of stack.children) {
    if (el.id === 'toastMore' || el.classList.contains('is-out')) continue;
    if (el.id === 'intelStrip' && !el.children.length) continue;
    live++;
    if (el.classList.contains('is-pinned')) pinned++;
    const s = Number(el.style.getPropertyValue('--feed-seq')) || 0;
    if (s < bestSeq) { bestSeq = s; best = el; }
  }
  for (const el of stack.children) el.classList.toggle('is-newest', el === best);
  // right). Desktop CSS never reads .has-pinned. Written only on change.
  if (stack.classList.contains('has-pinned') !== pinned > 0) stack.classList.toggle('has-pinned', pinned > 0);
  const toggle = $('civnetToggleBtn');
  const shell = document.querySelector('.ops-shell');
  if (toggle) {
    const open = Boolean(shell && shell.classList.contains('is-feed-open'));
    const hiddenN = live - 1 - (best && best.classList.contains('is-pinned') ? pinned - 1 : pinned);
    const label = PORTRAIT_PHONE && PORTRAIT_PHONE.matches && !open && hiddenN > 0 ? `CIVNET +${hiddenN}` : 'CIVNET';
    if (toggle.textContent !== label) toggle.textContent = label;
  }
}
// Newest-first scroll box on phones: show the top (the newest item). Desktop's feed is overflow:hidden.
function revealFeedNewest(stack) {
  requestAnimationFrame(() => {
    if (stack.scrollHeight > stack.clientHeight && getComputedStyle(stack).overflowY === 'auto') stack.scrollTop = 0;
  });
}
export function closeFeedDrawer() {
  document.querySelector('.ops-shell')?.classList.remove('is-feed-open');
  $('civnetToggleBtn')?.setAttribute('aria-expanded', 'false');
  markFeedNewest();
}

function pushToast(post) {
  const stack = $('toastFeed');
  if (!stack) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.append(buildPostCard(post, { compact: true, maxReplies: 2 }));
  const first = stack.firstChild;
  stack.insertBefore(toast, null);
  void first;
  stampFeedItem(toast);
  const more = $('toastMore');
  if (more) stack.append(more);
  requestAnimationFrame(() => toast.classList.add('is-in'));
  // view. Desktop keeps overflow:hidden, so this never runs there.
  revealFeedNewest(stack);
  const long = Boolean(post.viralNote) || post.reach >= 10000 ||
    ['crash', 'landing', 'abduction', 'coverup'].includes(post.kind);
  const retire = () => {
    if (!toast.isConnected) return;
    if (post.viralRisk && post.payState === 'open' && sim.phase === 'LIVE') { pausableTimeout(retire, 1000); return; }
    toast.classList.add('is-out');
    pausableTimeout(() => { toast.remove(); updateToastOverflow(); }, 320);
    updateToastOverflow();
  };
  pausableTimeout(retire, long ? 8000 : 6000);
  updateToastOverflow();
}

export function pushOversightEmail(mail) {
  const stackEl = $('toastFeed');
  if (!stackEl || !mail) return;
  const el = document.createElement('div');
  el.className = 'oversight-mail';
  const head = document.createElement('div');
  head.className = 'om-head mono';
  head.textContent = '\u2709 INBOX // OVERSIGHT';
  const meta = document.createElement('div');
  meta.className = 'om-meta mono';
  meta.textContent = `FROM: ${mail.from}\nTO: ${mail.to}\nRE: ${mail.subject}`;
  const body = document.createElement('div');
  body.className = 'om-body';
  for (const para of (mail.body || [])) {
    const p = document.createElement('p');
    p.textContent = para;
    body.append(p);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn om-close';
  close.textContent = 'Noted';
  close.addEventListener('click', () => { el.remove(); markFeedNewest(); });
  el.append(head, meta, body, close);
  stackEl.insertBefore(el, stackEl.firstChild);
  stampFeedItem(el);
  markFeedNewest();
  revealFeedNewest(stackEl);
  pausableTimeout(() => { el.remove(); markFeedNewest(); }, 22000);
}

export function pushIntelCard(c) {
  const stackEl = $('toastFeed');
  if (!stackEl) return;
  // Intel gets its own strip at the top of the notification stack, apart from civilian posts.
  let feed = $('intelStrip');
  if (!feed) {
    feed = document.createElement('div');
    feed.id = 'intelStrip';
    feed.className = 'intel-strip';
  }
  if (stackEl.firstChild !== feed) stackEl.insertBefore(feed, stackEl.firstChild);
  while (feed.children.length >= 2) feed.lastChild.remove();
  const el = document.createElement('div');
  el.className = 'intel-card intel-' + c.kind;
  const head = document.createElement('div');
  head.className = 'intel-head';
  head.textContent = '\u{1F5C2} INTEL // ' + String(c.kind).toUpperCase();
  const title = document.createElement('div');
  title.className = 'intel-title';
  title.textContent = c.title;
  const txt = document.createElement('div');
  txt.className = 'intel-text';
  txt.textContent = c.text;
  el.append(head, title, txt);
  if (c.bonus) {
    const b = document.createElement('div');
    b.className = 'intel-bonus';
    b.textContent = fmtMoney(c.bonus, true);
    el.append(b);
  }
  feed.prepend(el);
  stampFeedItem(feed);
  markFeedNewest();
  revealFeedNewest(stackEl);
  pausableTimeout(() => { el.remove(); markFeedNewest(); }, 14000);
}

export function pushSocialPost(post) {
  const feed = $('socialFeed');
  const empty = feed.querySelector('.civnet-empty');
  if (empty) empty.remove();
  const card = buildPostCard(post);
  feed.prepend(card);
  while (feed.querySelectorAll('.civ-card').length > MAX_CARDS) {
    const last = feed.querySelector('.civ-card:last-of-type');
    if (last) last.remove();
    else break;
  }
  if (sim.phase === 'LIVE') pushToast(post);
}


export function focusFeedPost(id) {
  const feed = $('socialFeed');
  if (!feed) return;
  const card = feed.querySelector(`.civ-card[data-post-id="${id}"]`);
  if (!card) return;
  feed.querySelectorAll('.civ-card.is-focus').forEach(c => c.classList.remove('is-focus'));
  card.classList.add('is-focus');
  card.classList.remove('is-unread');
  card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  sim.exposure.hoveredPostId = id;
}

export function clearSocialFeed() {
  const toasts = $('toastFeed');
  if (toasts) toasts.replaceChildren();
  closeFeedDrawer();
  const feed = $('socialFeed');
  const empty = document.createElement('div');
  empty.className = 'civnet-empty';
  empty.id = 'civnetEmpty';
  empty.textContent = 'NO PACKETS — CHANNEL QUIET';
  feed.replaceChildren(empty);
  closeStill();
  sim.exposure.hoveredPostId = null;
}

// ---------------------------------------------------------------------------
// Per-frame HUD sync
// ---------------------------------------------------------------------------
const SUBTITLES = {
  PRE_SHIFT: 'PRE-SHIFT PLANNING — CLICK OR DRAG MAP TO SET ORBIT · AVOID SIGHTING RADII',
  LIVE: 'LIVE ISR PATROL — SLEW ORBIT & INTERCEPT CONTACTS',
  DEBRIEF: 'SHIFT COMPLETE — 05:00 Z DEBRIEF',
  GAME_OVER: 'NIGHT FAILED'
};

const CAMPAIGN_FAIL_LABEL = 'CAMPAIGN FAILED — OVER BUDGET';
function campaignFailedOverBudget() {
  const ms = missionState();
  return [ms && ms.failReason, sim.gameOverReason].some(w => w && /PROGRAM IS SHUT DOWN/.test(String(w).toUpperCase()));
}
const FAIL_HEADERS = [
  [/PROGRAM IS SHUT DOWN/, () => CAMPAIGN_FAIL_LABEL],
  [/OVER BUDGET/, () => 'OVER BUDGET — NIGHT FAILED'],
  [/EVENT WENT PUBLIC/, f => `EVENT EXPOSED — ${f}`],
  [/THE EVENT — ONLY/, f => `EVENT LOST — ${f}`],
  [/SHIFT ENDED BEFORE|ENDED EARLY/, () => 'SHIFT ENDED EARLY — OBJECTIVE NOT MET'],
  [/GLOBAL HAWK LOST/, f => `GLOBAL HAWK LOST — ${f}`],
  [/NO CONTACT IDENTIFIED/, f => 'NO CAMERA ID — ' + f],
  [/AIRLINER/, f => `CIVILIAN AIRLINER DOWN — ${f}`],
  [/NO INTEL BY\s*(\d{1,2}:\d{2})?/, (f, m) => `NO INTEL BY ${(m && m[1]) || '03:15'} — ${f}`],
  [/NO CASE FILE/, f => `NO CASE FILE — ${f}`],
  [/PACK CRAFT LEFT/, f => `PACK ESCAPED — ${f}`],
  [/PACK CRAFT/, f => `PACK STILL UP — ${f}`],
  [/GIFT LEFT/, f => `GIFT LEFT UNFILMED — ${f}`],
  [/ROAD BESIDE THE GIFT/, f => 'ROAD LEFT OPEN — ' + f],
  [/CRIMSON WAVE/, () => 'CRIMSON WAVE FAILED'],
  [/HARASSER/, f => `HARASSER STILL UP — ${f}`],
  [/PROGRAM EXPOSED|COVER BLOWN/, f => `PROGRAM EXPOSED — ${f}`],
  [/SHOOTDOWN IN VIEW/, f => `SHOOTDOWN IN VIEW OF A TOWN — ${f}`],
  [/POPULATED|IMPACTED|\bCRASH IN\b/, f => `CRASH IN A POPULATED AREA — ${f}`]
];
function failHeader() {
  const ms = missionState();
  const failed = 'NIGHT FAILED';
  // The mission's own fail reason wins; fall back to the generic game-over reason.
  for (const why of [ms && ms.failReason, sim.gameOverReason]) {
    if (!why) continue;
    const up = String(why).toUpperCase();
    for (const [re, fmt] of FAIL_HEADERS) { const m = up.match(re); if (m) return fmt(failed, m); }
  }
  return failed;
}

// other regions return '' and keep their existing copy.
function waveCampaign() {
  return getActiveMap()?.campaign || null;
}
function waveDayTag(n) {
  if (!n || !Number.isFinite(n.day)) return '';
  const c = waveCampaign();
  const days = c?.days || 11;
  return `${c?.name ? `${String(c.name).toUpperCase()} · ` : ''}NIGHT ${n.day}/${days}`;
}
function waveDayPrefix(n) {
  if (!n || !Number.isFinite(n.day)) return '';
  return `NIGHT ${n.day} OF ${waveCampaign()?.days || 11} · `;
}

let briefWired = false;
function briefAtEnd() {
  const sc = $('briefScroll');
  if (!sc) return true;
  return sc.scrollHeight <= sc.clientHeight + 2 || sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 10;
}
function syncBriefAck() {
  const go = $('briefCommenceBtn');
  const cue = $('briefScrollCue');
  const ok = briefPaged || briefAtEnd();
  if (go) go.disabled = !ok;
  if (cue) cue.hidden = ok;
}

// click-through pages (#briefMission .brief-page): 0 = mission text, 1 = objectives,
// 2 = fail-if + new assets + tip. Legacy nights keep the single op card.
let briefPaged = false;
let briefPage = 0;
let briefNight = null;
function briefPages() {
  return [...document.querySelectorAll('#briefMission .brief-page')];
}
function setBriefPage(p) {
  const n = briefNight;
  const pages = briefPages();
  const count = briefPaged ? Math.max(1, pages.length) : 1;
  briefPage = Math.max(0, Math.min(count - 1, p));
  const last = briefPage === count - 1;
  const op = $('briefOpCard');
  if (op) op.hidden = briefPaged;
  const mb = $('briefMission');
  if (mb) mb.hidden = !briefPaged;
  pages.forEach((el, i) => { el.hidden = i !== briefPage; });
  const tag = $('briefCardTag');
  if (tag) {
    tag.hidden = !briefPaged;
    const dayTag = waveDayTag(n);
    tag.textContent = dayTag
      ? `${dayTag} · ${briefPage + 1}/${count}`
      : `PRE-SHIFT BRIEF · ${briefPage + 1} / ${count}`;
  }
  const pager = $('briefPager');
  if (pager) {
    pager.hidden = !briefPaged;
    pager.textContent = Array.from({ length: count }, (_, i) => (i === briefPage ? '●' : '○')).join(' ');
    pager.setAttribute('aria-label', `Page ${briefPage + 1} of ${count}`);
  }
  if (n) {
    $('briefTitle').textContent = n.mission ? missionTitle(n.mission) : n.title;
    $('briefKicker').textContent = briefPaged ? '' : n.kicker;
    $('briefKicker').hidden = briefPaged;
  }
  const next = $('briefNextBtn');
  const back = $('briefBackBtn');
  const go = $('briefCommenceBtn');
  if (next) { next.hidden = !(briefPaged && !last); next.disabled = false; }
  if (back) back.hidden = !(briefPaged && briefPage > 0);
  if (go) { go.hidden = briefPaged && !last; go.disabled = !briefPaged; }
  const sc = $('briefScroll');
  if (sc) sc.scrollTop = 0;
  const cue = $('briefScrollCue');
  if (cue) cue.hidden = briefPaged;
  focusBriefScroll();
  requestAnimationFrame(() => requestAnimationFrame(syncBriefAck));
}
function pageBriefForKey(e) {
  if (!briefPaged || e.altKey || e.ctrlKey || e.metaKey) return false;
  const last = briefPage >= briefPages().length - 1;
  if (e.key === 'ArrowRight') { if (!e.repeat && !last) setBriefPage(briefPage + 1); return true; }
  if (e.key === 'ArrowLeft') { if (!e.repeat && briefPage > 0) setBriefPage(briefPage - 1); return true; }
  if (e.key === 'Enter') {
    if (e.repeat) return true;
    if (!last) setBriefPage(briefPage + 1);
    else { const go = $('briefCommenceBtn'); if (go && !go.disabled) go.click(); }
    return true;
  }
  return false;
}

// #briefScroll is tabindex=0 (index.html, re-asserted here) and takes focus on open / card switch.
export function isBriefingOpen() {
  const m = $('briefingModal');
  return Boolean(m && m.classList.contains('is-open'));
}
function focusBriefScroll() {
  const sc = $('briefScroll');
  if (!sc) return;
  if (sc.getAttribute('tabindex') == null) sc.setAttribute('tabindex', '0');
  const go = () => { if (isBriefingOpen()) sc.focus({ preventScroll: true }); };
  go();
  // Again next frame: the card swap / hidden buttons (e.g. NEXT that was just clicked) can steal or drop focus.
  requestAnimationFrame(go);
}
const BRIEF_SCROLL_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ']);
// Scroll the brief for a key. Returns true if the key is a briefing scroll key (caller preventDefaults).
export function scrollBriefForKey(e) {
  if (pageBriefForKey(e)) return true;
  const sc = $('briefScroll');
  const key = e.code === 'Space' ? ' ' : e.key;
  if (!sc || !BRIEF_SCROLL_KEYS.has(key)) return false;
  const page = Math.max(40, sc.clientHeight * 0.85);
  if (key === 'ArrowDown') sc.scrollTop += 40;
  else if (key === 'ArrowUp') sc.scrollTop -= 40;
  else if (key === 'PageDown') sc.scrollTop += page;
  else if (key === 'PageUp') sc.scrollTop -= page;
  else if (key === 'Home') sc.scrollTop = 0;
  else if (key === 'End') sc.scrollTop = sc.scrollHeight;
  else sc.scrollTop += e.shiftKey ? -page : page; // Space / Shift+Space
  syncBriefAck();
  return true;
}
// Keys whose target is inside the modal. Space/Enter on an (enabled, focusable) briefing button
// keep their native activation; everything else that scrolls is handled here, nothing leaks to the game.
function briefFocusables() {
  const out = [];
  const sc = $('briefScroll');
  if (sc) out.push(sc);
  for (const id of ['briefBackBtn', 'briefNextBtn', 'briefCommenceBtn']) {
    const b = $(id);
    if (b && !b.hidden && !b.disabled && b.getClientRects().length) out.push(b);
  }
  return out;
}
function trapBriefTab(e) {
  const list = briefFocusables();
  if (!list.length) return;
  const i = list.indexOf(document.activeElement);
  let n;
  if (i < 0) n = e.shiftKey ? list.length - 1 : 0;
  else n = (i + (e.shiftKey ? -1 : 1) + list.length) % list.length;
  list[n].focus({ preventScroll: true });
}
function onBriefTabKeydown(e) {
  if (!isBriefingOpen()) return;
  if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    trapBriefTab(e);
  }
}
function onBriefKeydown(e) {
  if (!isBriefingOpen()) return;
  const onBtn = e.target instanceof HTMLButtonElement;
  if (onBtn && (e.code === 'Space' || e.key === 'Enter')) return;
  if (scrollBriefForKey(e)) e.preventDefault();
}
// ---------------------------------------------------------------------------
// Everything here is hidden when the active night has no `mission` block.
// ---------------------------------------------------------------------------
const missionTitle = m => `${m.code || ''} — ${m.name || ''}`;
const OBJ_MARK = { done: '✓', failed: '✕', pending: '·' };
const objState = o => (o.done ? 'done' : o.failed ? 'failed' : 'pending');

function mkEl(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// One objective row: marker, text, optional progress, BONUS tag. Shared by the HUD panel and debrief card.
function objectiveRow(o, withState = true) {
  const st = withState ? objState(o) : 'pending';
  const li = mkEl('li', `mobj is-${st}${o.kind === 'bonus' ? ' is-bonus' : ''}`);
  li.dataset.obj = o.id;
  li.append(mkEl('span', 'mobj-mark mono', withState ? OBJ_MARK[st] : '▸'));
  const txt = mkEl('span', 'mobj-text');
  if (o.kind === 'bonus') txt.append(mkEl('span', 'mobj-tag mono', 'BONUS'));
  txt.append(document.createTextNode(o.text));
  li.append(txt);
  if (withState && o.progress) li.append(mkEl('span', 'mobj-prog mono', (/wave/i.test(o.id) ? 'WAVE ' : '') + o.progress));
  return li;
}

function renderBriefMission(n) {
  const box = $('briefMission');
  if (!box) return;
  const m = n && n.mission;
  if (!m) { box.hidden = true; return; }
  $('briefMissionText').textContent = m.briefing || '';
  const objs = (m.objectives || []).map(o => ({ ...o, kind: o.kind || 'primary' }));
  const ol = $('briefObjectives');
  ol.replaceChildren(
    ...objs.filter(o => o.kind === 'primary').map(o => objectiveRow(o, false)),
    ...objs.filter(o => o.kind !== 'primary').map(o => objectiveRow(o, false))
  );
  $('briefFails').replaceChildren(...(m.fails || []).map(f => mkEl('li', 'mfail', f)));
  const missions = currentMissions();
  const i = missions.indexOf(n);
  const add = i >= 0 ? newAssetNames(missions, i) : [];
  $('briefNewAssets').textContent = i === 0
    ? (add.length ? 'GLOBAL HAWK · ' + add.join(' · ') : 'GLOBAL HAWK')
    : add.length ? '+ ' + add.join(' · ') : 'NONE — SAME KIT AS LAST NIGHT';
  const tip = $('briefTip');
  if (tip) {
    const t = n.tip && n.tip.text;
    tip.hidden = !t;
    $('briefTipText').textContent = t || '';
  }
}

let missionHudKey = '';
function syncMissionHud() {
  const box = $('missionHud');
  if (!box) return;
  const ms = (sim.phase === 'PRE_SHIFT' || sim.phase === 'LIVE') ? missionState() : null;
  if (!ms) {
    if (!box.hidden) { box.hidden = true; missionHudKey = ''; }
    const ct = $('clockWarpTag');
    if (ct && !ct.hidden) ct.hidden = true;
    return;
  }
  const tag = sim.phase === 'LIVE' ? (clockWarpTag(sim.elapsedReal) || (ms.warped ? 'MISSING TIME' : '')) : '';
  const key = missionTitle(ms) + '|' + tag + '|' + ms.status + '|' +
    ms.objectives.map(o => `${o.id}:${objState(o)}:${o.progress || ''}`).join(',');
  box.hidden = sim.view === 'POD';
  if (key === missionHudKey) return;
  missionHudKey = key;
  $('missionHudTitle').textContent = missionTitle(ms);
  const warp = $('missionHudWarp');
  warp.textContent = tag;
  warp.hidden = !tag;
  const clockTag = $('clockWarpTag');
  if (clockTag) { clockTag.textContent = tag; clockTag.hidden = !tag; }
  box.classList.toggle('is-complete', ms.primaryDone);
  box.classList.toggle('is-failed', ms.status === 'failed');
  const prim = ms.objectives.filter(o => o.kind === 'primary');
  const bonus = ms.objectives.filter(o => o.kind !== 'primary');
  $('missionHudList').replaceChildren(...prim.map(o => objectiveRow(o)), ...bonus.map(o => objectiveRow(o)));
}

// Debrief: green MISSION COMPLETE card on pass; retitle the red fail card on a mission fail.
const FAIL_HINT_NIGHT = 'Retry Night restarts this night with the bank you had when the shift began. Any bank draws from this night, and any supply bought before Commence, are refunded.';
const FAIL_HINT_MISSION = 'Retry Night restarts this night with the bank you had when the shift began. Any bank draws from this night, and any supply bought before Commence, are refunded.';
const isReplayWin = () => sim.phase !== 'GAME_OVER' && sim.bankBest != null && sim.bankPaid != null;
function replayLine() {
  if (!isReplayWin()) return '';
  return sim.bankPaid > 0
    ? `REPLAY — PRIOR BEST ${fmtDollars(sim.bankBest)} · BANKED ${fmtDollars(sim.bankPaid)}`
    : `REPLAY — PRIOR BEST ${fmtDollars(sim.bankBest)} · NO NEW RECORD — NOTHING BANKED`;
}
// (a first win's bank move is still the net, since its draws were already taken at purchase).
const bankedPts = () => (isReplayWin() ? sim.bankPaid / 100 : (sim.score || 0));
function syncMissionDebrief(gameOver) {
  const ms = missionState();
  const card = $('missionCard');
  const kicker = document.querySelector('#failCard .fail-kicker');
  const hint = document.querySelector('#failCard .fail-hint');
  if (kicker) kicker.textContent = (gameOver && campaignFailedOverBudget()) ? CAMPAIGN_FAIL_LABEL : 'NIGHT FAILED';
  if (hint) hint.textContent = ms ? FAIL_HINT_MISSION : FAIL_HINT_NIGHT;
  // The mission's own fail reason (e.g. "NO INTEL BY 03:15 — ...") wins over the generic game-over text.
  const fr = $('failReason');
  if (fr && ms && gameOver) fr.textContent = ms.failReason || sim.gameOverReason || 'The night was compromised.';
  if (!card) return;
  const pass = Boolean(ms) && !gameOver;
  card.hidden = !pass;
  if (!pass) return;
  $('missionCardTitle').textContent = missionTitle(ms);
  const prim = ms.objectives.filter(o => o.kind === 'primary');
  const bonus = ms.objectives.filter(o => o.kind !== 'primary');
  // Bonus objectives left open at shift end count as missed.
  const shown = [...prim, ...bonus].map(o => (o.kind !== 'primary' && !o.done ? { ...o, failed: true } : o));
  $('missionCardList').replaceChildren(...shown.map(o => objectiveRow(o)));
  const b = $('missionCardBank');
  if (b) {
    const nb = bonus.filter(o => o.done).length;
    const rl = replayLine();
    b.textContent = (bonus.length ? `BONUS ${nb}/${bonus.length} · ` : '') + (rl || 'EARNINGS BANKED');
  }
}

export function openBriefing() {
  if (sim.phase !== 'PRE_SHIFT') return;
  const n = nightAt(prefs.campaignLevel);
  briefNight = n;
  briefPaged = Boolean(n.mission);
  renderBriefMission(n);
  $('briefBody').innerHTML = n.body.map(p => `<p>${p}</p>`).join('');
  $('briefAssets').textContent = n.assetsBlurb;
  $('briefThreat').textContent = n.threatBlurb;
  $('briefBase').textContent = n.airBaseBlurb;
  $('briefingModal').classList.add('is-open');
  $('briefingModal').classList.remove('is-two-card');
  $('briefingModal').classList.toggle('is-paged', briefPaged);
  const shell = document.querySelector('.ops-shell');
  if (shell) shell.classList.add('is-briefing');
  const sc = $('briefScroll');
  if (!briefWired && sc) {
    briefWired = true;
    sc.addEventListener('scroll', syncBriefAck, { passive: true });
    $('briefingModal').addEventListener('keydown', onBriefKeydown);
    document.addEventListener('keydown', onBriefTabKeydown, true);
    $('briefNextBtn')?.addEventListener('click', () => setBriefPage(briefPage + 1));
    $('briefBackBtn')?.addEventListener('click', () => setBriefPage(briefPage - 1));
  }
  const shiftBtn = $('shiftActionBtn');
  if (shiftBtn) shiftBtn.disabled = true;
  setBriefPage(0);
}

export function closeBriefing() {
  $('briefingModal').classList.remove('is-open');
  const shell = document.querySelector('.ops-shell');
  if (shell) shell.classList.remove('is-briefing');
  const shiftBtn = $('shiftActionBtn');
  if (shiftBtn) shiftBtn.disabled = sim.phase !== 'PRE_SHIFT' && sim.phase !== 'LIVE';
}

// Payoff card sync: element refs cached per card, text written only on change.
const payCache = new Map();

export function syncPayoffCards() {
  const posts = sim.exposure && sim.exposure.posts;
  if (!posts) return;
  const els = document.querySelectorAll('[data-payoff-id]');
  const feed = $('toastFeed');
  let pinChanged = false;
  for (const el of els) {
    const id = Number(el.dataset.payoffId);
    let c = payCache.get(el);
    if (!c) {
      const t = el.closest('.toast');
      c = { btn: el.querySelector('.btn-payoff'), st: el.querySelector('.civ-payoff-status'), last: '', toast: t && feed && t.parentElement === feed ? t : null };
      payCache.set(el, c);
    }
    const post = posts.find(p => p.id === id);
    // paid / viral / gone from the feed un-pins it. Class written only on change.
    if (c.toast) {
      const pin = Boolean(post) && post.payState === 'open' && !post.unpayable;
      if (c.toast.classList.contains('is-pinned') !== pin) { c.toast.classList.toggle('is-pinned', pin); pinChanged = true; }
    }
    if (!post || !c.st) continue;
    let text = '';
    let urgent = false;
    let showBtn = false;
    let btnText = '';
    if (post.payState === 'open') {
      showBtn = !post.unpayable;
      if (post.viralRisk) {
        const n = Math.max(0, Math.ceil(post.viralAt - sim.elapsedReal));
        text = (post.unpayable ? 'UNPAYABLE · VIRAL IN ' : 'VIRAL IN ') + n + 's · IF UNPAID ' + fmtMoney(-viralCostOf(post));
        urgent = n <= 8;
      } else text = 'LOW RISK';
      if (showBtn) {
        const bank = isNevadaAO() && coverBankDraw(post.payoffCost) > 0;
        btnText = (post.payLabel || 'PAY OFF') + ' ' + fmtMoney(post.payoffCost) + (bank ? ' (BANK)' : '');
      }
    } else if (post.payState === 'paid') text = (post.paidLabel || 'PAID OFF') + ' ' + fmtMoney(post.payoffCost) + (post.bankDraw > 0 ? ' · BANK ' + fmtDollars(post.bankDraw) : '');
    else if (post.payState === 'viral') text = 'VIRAL ' + fmtMoney(-(post.viralPenalty || 0)) + ' · HEAT +' + post.heatGain;
    else text = 'BLEW OVER';
    const key = text + '|' + urgent + '|' + post.payState + '|' + btnText;
    if (key === c.last) continue;
    c.last = key;
    c.st.textContent = text;
    if (c.btn) c.btn.hidden = !showBtn;
    if (c.btn && btnText && c.btn.textContent !== btnText) {
      c.btn.textContent = btnText;
      c.btn.title = btnText.endsWith('(BANK)') ? 'Tonight\'s funds are short — the rest comes from the campaign bank' : '';
    }
    el.classList.toggle('is-urgent', urgent);
    el.classList.toggle('is-viral', post.payState === 'viral' || el.classList.contains('is-viral') && post.payState !== 'paid' && post.payState !== 'safe' && post.payState !== 'open');
  }
  // phone strip to its top (pinned posts lead it). Desktop: overflow is unchanged, the scroll is a no-op.
  if (pinChanged) {
    updateToastOverflow();
    if (feed && PHONE_FEED && PHONE_FEED.matches) revealFeedNewest(feed);
  }
  if (payCache.size > 400) {
    for (const k of payCache.keys()) if (!k.isConnected) payCache.delete(k);
  }
}

export function syncHud(hasTarget) {
  syncPayoffCards();
  { const st = document.getElementById('intelStrip'); if (st && st.children.length && !(sim.intel || []).length) st.textContent = ''; }
  { const hs = document.getElementById('hintStack'); if (hs && !hs.hidden && (sim.view !== 'COMMAND' || (sim.phase !== 'PRE_SHIFT' && sim.phase !== 'LIVE'))) hs.hidden = true; }
  const e = sim.exposure;
  const alt = currentAltitude();

  $('clockReadout').textContent = formatShiftClock(sim.elapsedReal);
  $('scoreReadout').textContent = fmtMoney(sim.score);
  $('scoreReadout').classList.toggle('is-neg', sim.score < 0);
  const bank = getBankroll();
  const bankEl = $('bankReadout');
  if (bankEl) {
    const drawn = (sim.bankDraws || []).reduce((s, d) => s + (d.amount || 0), 0);
    const bt = `CAMPAIGN BANK ${fmtDollars(bank)}` + (drawn > 0 ? ` · DRAWN ${fmtDollars(drawn)}` : '');
    if (bankEl.textContent !== bt) bankEl.textContent = bt;
    bankEl.classList.toggle('is-drawn', drawn > 0);
    bankEl.classList.toggle('is-negative', bank < 0);
  }
  const buy = $('buySupplyBtn');
  if (buy) {
    const nv = isNevadaAO();
    const bn = nv ? nightAt(prefs.campaignLevel) : null;
    const blvl = bn && typeof bn.index === 'number' ? bn.index : (prefs.campaignLevel || 0);
    const noSupplyNight = nv && !(SUPPLY.budget[blvl] > 0) && !(sim.supplyBonus > 0) && !(sim.supplySpent > 0);
    buy.hidden = !nv || sim.phase !== 'PRE_SHIFT' || noSupplyNight;
    const cost = SUPPLY.buyCost * SUPPLY.buyPack;
    buy.disabled = bank < cost || (sim.supplyBonus || 0) >= SUPPLY.buyMax;
    buy.textContent = (sim.supplyBonus || 0) >= SUPPLY.buyMax ? 'SUP MAXED' : `BUY +${SUPPLY.buyPack} SUP ${fmtDollars(cost)}`;
  }
  const dw = $('droneWarning');
  if (dw) {
    const th = sim.threat;
    const on = Boolean(th) && sim.phase === 'LIVE' && !sim.reaper.down && (sim.elapsedReal - th.at) < 0.8;
    dw.hidden = !on;
    if (on) { const dd = $('droneWarnDist'); if (dd) dd.textContent = `RANGE ${Math.round(th.d * 10)} M · HULL ${Math.round(sim.reaper.hull ?? 100)}%`; }
  }
  const chainEl = $('chainReadout');
  if (chainEl) {
    const n = sim.pod.chainCount;
    if (n >= 2 && (sim.elapsedReal - sim.pod.chainTime) <= 16) {
      chainEl.textContent = `[ x${n} CHAIN ]`;
      chainEl.hidden = false;
    } else {
      chainEl.hidden = true;
    }
  }
  const caseEl = $('caseReadout');
  if (caseEl) caseEl.textContent = `CASE FILES ${sim.caseFiles.length}`;
  const musicBtn = $('musicToggleBtn');
  if (musicBtn) {
    musicBtn.textContent = prefs.musicEnabled ? 'Music On' : 'Music Off';
    musicBtn.setAttribute('aria-pressed', String(Boolean(prefs.musicEnabled)));
    musicBtn.classList.toggle('is-armed', Boolean(prefs.musicEnabled));
  }
  $('contactReadout').textContent = `${sim.uaps.length} TRK`;
  $('postReadout').textContent = String(e.posts.length);

  const heatPct = Math.round((e.heat / EXPOSURE.heatMax) * 100);
  $('heatReadout').textContent = `${heatPct}%`;
  const heatFill = $('heatFill');
  heatFill.style.width = `${heatPct}%`;
  heatFill.dataset.level = heatPct >= 70 ? 'critical' : heatPct >= 35 ? 'elevated' : 'low';

  const hullPct = Math.round(Math.max(0, Math.min(100, sim.reaper.hull ?? 100)));
  const hullReadout = $('hullReadout');
  const hullFill = $('hullFill');
  if (hullReadout && hullFill) {
    hullReadout.textContent = `${hullPct}%`;
    hullFill.style.width = `${hullPct}%`;
    hullFill.dataset.level = hullPct <= 30 ? 'critical' : hullPct <= 70 ? 'elevated' : 'low';
  }

  const dot = $('shiftDot');
  dot.classList.toggle('is-live', sim.phase === 'LIVE');
  dot.classList.toggle('is-alert', sim.banner.danger || Boolean(e.exposedZoneId) || sim.phase === 'GAME_OVER');

  const nt = nightAt(prefs.campaignLevel);
  const civTitle = document.querySelector('.civnet-title');
  if (civTitle) civTitle.textContent = `SIGINT // ${LEVEL.feedChannel || 'CIVNET'}`;
  const fire = isFireWindow(sim.elapsedReal);
  const fog = isStraitsFog(sim.elapsedReal);
  const jam = inJamZone(sim.reaper.x, sim.reaper.z);
  const thin = getActiveMap()?.thinAir;
  const heat = (getActiveMap()?.heatScale || 1) > 1.15;
  let sub = sim.view === 'POD'
    ? `${isNevadaAO() ? 'RQ-4 EO/IR SENSOR' : 'EO/IR AN/AAS-52 FLIR POD'} — ${prefs.polarity === 'TV' ? 'CCTV' : prefs.polarity} · ${ZOOMS[prefs.zoomIdx].toFixed(1)}X · ${alt.id} ALT`
    : sim.reaper.down ? 'REAPER DOWN — AWAITING DIVERT' : SUBTITLES[sim.phase];
  if (sim.phase === 'LIVE' && e.inNoFly) sub += e.inNoFly === 'p56' ? ' · P-56' : (e.inNoFly === 'y12' ? ' · Y-12' : ' · FRZ');
  else if (inBloom(sim.reaper.x, sim.reaper.z, sim.elapsedReal) && sim.phase === 'LIVE')
    sub += ` · TEST STAND HOT — ${(fire && fire.label) || 'ENGINE TEST'}`;
  else if (fire && sim.phase === 'LIVE') sub += ` · RANGE HOT — ${fire.label || 'FIRE WINDOW'}`;
  else if (fog && sim.phase === 'LIVE' && LEVEL.valleyFog) sub += ' · VALLEY FOG';
  else if (fog && sim.phase === 'LIVE') sub += ` · STRAITS FOG — ${fog.label || 'ICE FOG'}`;
  else if (inStorm(sim.reaper.x, sim.reaper.z) && sim.phase === 'LIVE') sub += ' · STORM CELL';

  else if (jam) sub += ' · SENSOR JAM';
  else if (thin && sim.view !== 'POD') sub += ' · THIN AIR';
  else if (heat && sim.view !== 'POD' && sim.phase === 'LIVE') sub += ' · METRO HEAT';
  if (sim.phase === 'GAME_OVER') sub = failHeader();
  $('modeSubtitle').textContent = `${nt.id} · ` + sub;
  // hidden/locked logic below keeps running, so everything is already correct the frame the shift goes LIVE.
  {
    const pre = sim.phase === 'PRE_SHIFT';
    if (document.body.classList.contains('is-preshift') !== pre) {
      document.body.classList.toggle('is-preshift', pre);
      scheduleLayoutMeasure();
    }
    // kept as a fallback so [ RETURN TO COMMAND ] stays reachable if any other path opens it.
    const pod = sim.view === 'POD';
    if (document.body.classList.contains('is-podview') !== pod) document.body.classList.toggle('is-podview', pod);
  }
  $('briefBtn').hidden = sim.phase !== 'PRE_SHIFT';
  if ($('theaterBtn')) $('theaterBtn').hidden = sim.phase === 'LIVE' || sim.view === 'POD';
  $('briefCommenceBtn').textContent = sim.phase === 'PRE_SHIFT' ? 'Acknowledge' : 'Close';

  const shiftBtn = $('shiftActionBtn');
  shiftBtn.textContent = sim.phase === 'PRE_SHIFT' ? 'Commence Shift' : sim.phase === 'LIVE' ? 'End Shift' : 'Shift Over';
  const briefHold = sim.phase === 'PRE_SHIFT' && isBriefingOpen();
  shiftBtn.disabled = (sim.phase !== 'PRE_SHIFT' && sim.phase !== 'LIVE') || briefHold;
  if (briefHold) shiftBtn.title = 'Acknowledge the briefing first';
  else if (shiftBtn.title) shiftBtn.removeAttribute('title');

  const podBtn = $('podToggleBtn');
  podBtn.textContent = sim.view === 'POD' ? '[ RETURN TO COMMAND ]' : '[ TARGET ]';
  podBtn.classList.toggle('is-armed', sim.view === 'POD' || hasTarget);
  podBtn.setAttribute('aria-pressed', String(sim.view === 'POD'));

  const polBtn = $('polarityBtn');
  polBtn.textContent = prefs.polarity === 'TV' ? 'CCTV' : prefs.polarity + (irNightMult() > 1 ? ' ★' : '');
  polBtn.title = 'C — camera mode' + (irNightMult() > 1 ? ' · ★ IR/NVG identifies faster at night' : '');
  const nuBtn = $('nextUnknownBtn');
  if (nuBtn) nuBtn.hidden = sim.view !== 'POD';
  const lure = (sim.assets.lures && sim.assets.lures[0]) || sim.assets.lure;
  const lePct = lure ? Math.round(((lure.energy ?? 0) / LURE.energyMax) * 100) : 0;
  if ($('lureEnergyReadout')) {
    $('lureEnergyReadout').textContent = `${lePct}%`;
    $('lureEnergyFill').style.width = `${lePct}%`;
    $('lureEnergyFill').dataset.level = lePct <= 25 ? 'critical' : lePct <= 55 ? 'elevated' : 'low';
    $('lureEnergyReadout').parentElement.style.display = lure ? '' : 'none';
  }
  $('zoomBtn').textContent = `${ZOOMS[prefs.zoomIdx].toFixed(1)}x`;
  $('altitudeBtn').textContent = `ALT ${alt.id}`;

  const audioBtn = $('audioToggleBtn');
  audioBtn.textContent = prefs.audioEnabled ? 'Audio On' : 'Audio Off';
  audioBtn.classList.toggle('is-armed', prefs.audioEnabled);
  audioBtn.setAttribute('aria-pressed', String(prefs.audioEnabled));
  const alertBtn = $('alertModeBtn');
  if (alertBtn) {
    alertBtn.textContent = prefs.alertMode === 'off' ? 'Alerts Off'
      : prefs.alertMode === 'important' ? 'Alerts: Priority' : 'Alerts On';
    alertBtn.classList.toggle('is-armed', prefs.alertMode !== 'off');
  }

  const clock = $('civnetClock');
  if (clock) {
    clock.textContent = sim.phase === 'PRE_SHIFT'
      ? `${formatShiftClock(sim.elapsedReal)} · STANDBY`
      : `${formatShiftClock(sim.elapsedReal)} · LIVE READ`;
  }
  const count = $('civnetCount');
  if (count) count.textContent = `${e.posts.length} PKT`;

  syncMissionHud();
  syncDeployBar();
}

const TOOL_ASSET = { PRED: 'pred', LURE: 'lure', CANNON: 'cannon', TEAM: 'team', JAMMER: 'jammer', ROADBLOCK: 'roadblock', SAM: 'sam', RADAR: 'radar', DISINFO: 'disinfo', ARV: 'arv' };
const slotTitles = new Map();
function assetPlaced(kind) {
  const a = sim.assets;
  if (kind === 'jammer') return (a.jammers || []).length > 0;
  if (kind === 'flares') return (a.flares || []).some(f => !f.spent);
  if (kind === 'roadblock') return (a.roadblocks || []).some(b => !b.broken);
  if (kind === 'cannon') return (a.cannons || []).length > 0 || Boolean(a.cannon);
  if (kind === 'lure') return (a.lures || []).length > 0 || Boolean(a.lure);
  if (kind === 'sam') return (a.sams || []).length > 0;
  if (kind === 'radar') return (a.radars || []).some(r => !r.destroyed);
  if (kind === 'disinfo') return (a.disinfo || []).length > 0;
  if (kind === 'arv') return (a.arvs || []).some(v => v.state !== 'falling');
  return Boolean(a[kind]);
}

function syncDeployBar() {
  const { lure, cannon, team } = sim.assets;
  for (const btn of document.querySelectorAll('.btn.tool')) {
    const tool = btn.dataset.tool;
    const locked = Boolean(TOOL_ASSET[tool]) && isNevadaAO() && !(nightAt(prefs.campaignLevel).unlock || []).includes(TOOL_ASSET[tool]);
    btn.setAttribute('aria-disabled', String(locked));
    btn.classList.toggle('is-locked', locked);
    if (!slotTitles.has(btn)) slotTitles.set(btn, btn.title || '');
    btn.title = locked ? 'Not released this night' : slotTitles.get(btn);
    btn.setAttribute('aria-pressed', String(sim.tool === tool));
    btn.classList.toggle('is-placed', Boolean(TOOL_ASSET[tool] && assetPlaced(TOOL_ASSET[tool])));
    const kind = TOOL_ASSET[tool];
    const preOnly = isNevadaAO() && sim.phase === 'LIVE' && kind && ASSET[kind] && ASSET[kind].live === false && tool !== 'JAMMER' && tool !== 'TEAM' && tool !== 'CANNON';
    btn.classList.toggle('is-preonly', Boolean(preOnly));
    if (tool === 'JAMMER') {
      const js = (sim.assets.jammers || []);
      const nowT = sim.elapsedReal || 0;
      const left = js.length ? Math.min(...js.map(j => Math.max(0, (j.readyAt || 0) - nowT))) : 0;
      const cooling = isNevadaAO() && sim.phase === 'LIVE' && js.length > 0 && left > 0;
      btn.classList.toggle('is-cooling', cooling);
      btn.style.setProperty('--cd', cooling ? String(left / ((ASSET.jammer && ASSET.jammer.cooldown) || 40)) : '0');
      btn.classList.toggle('is-ready', isNevadaAO() && sim.phase === 'LIVE' && js.length > 0 && left <= 0);
    }
  }
  const fleet = sim.arvFleet || [];
  const readyN = fleet.filter(f => f.state === 'ready').length;
  const badge = $('arvBadge');
  if (badge) { badge.hidden = readyN <= 0; badge.textContent = String(readyN); }
  const hr = $('arvHullReadout');
  if (hr) {
    const per = (ARV && ARV.hullsPerArv) || 3;
    const unlockedArv = isNevadaAO() && nightAt(prefs.campaignLevel).unlock.includes('arv');
    hr.hidden = !unlockedArv;
    const hn = $('hullNums');
    if (hn) hn.textContent = `${Math.min(sim.hulls || 0, per)}/${per}`;
    hr.classList.toggle('is-ready', readyN > 0);
  }
  const mb = $('blackoutBtn');
  if (mb) {
    const nowB = sim.elapsedReal || 0;
    const act = nowB < (sim.blackoutUntil || 0);
    const cd = Math.max(0, (sim.blackoutReadyAt || 0) - nowB);
    mb.hidden = !isNevadaAO();
    const mbLocked = isNevadaAO() && !(nightAt(prefs.campaignLevel).unlock || []).includes('blackout');
    if (!slotTitles.has(mb)) slotTitles.set(mb, mb.title || '');
    mb.title = mbLocked ? `Media Blackout unlocks on Night ${assetUnlockNight('blackout')}` : slotTitles.get(mb);
    mb.classList.toggle('is-locked', mbLocked);
    mb.setAttribute('aria-disabled', String(mbLocked));
    mb.disabled = mbLocked || sim.phase !== 'LIVE' || act || cd > 0;
    mb.textContent = act ? `BLACKOUT ${Math.ceil((sim.blackoutUntil || 0) - nowB)}s` : cd > 0 ? `Blackout ${Math.ceil(cd)}s` : 'Blackout (M)';
    mb.classList.toggle('is-active', act);
    mb.classList.toggle('is-ready', !mbLocked && sim.phase === 'LIVE' && !act && cd <= 0);
  }
  const jb = $('jammerBtn');
  if (jb) {
    const js = (sim.assets.jammers || []);
    const nowT = sim.elapsedReal || 0;
    const left = js.length ? Math.min(...js.map(j => Math.max(0, (j.readyAt || 0) - nowT))) : 0;
    jb.hidden = !isNevadaAO() || !js.length;
    jb.disabled = sim.phase !== 'LIVE' || left > 0;
    jb.textContent = !js.length ? 'EW Burst —' : left > 0 ? `EW ${Math.ceil(left)}s` : 'EW Burst (J)';
    jb.classList.toggle('is-ready', sim.phase === 'LIVE' && left <= 0);
  }
  const nvLog = isNevadaAO() && Boolean(getActiveMap()?.dumb);
  const gh = sim.gh;
  const bp = $('battPill');
  if (bp) {
    bp.hidden = !nvLog || !gh;
    if (gh) {
      const pct = Math.max(0, Math.min(100, Math.round(100 - (gh.battery / GH.battery) * 100))); // data used
      const bf = $('battFill');
      if (bf) { bf.style.width = `${pct}%`; bf.dataset.level = pct < 60 ? 'low' : pct < 85 ? 'mid' : 'high'; }
      const br = $('battReadout');
      if (br) br.textContent = gh.state === 'field' ? `${pct}%` : gh.state === 'resupply' ? `OFF ${Math.ceil(gh.timer)}s` : gh.state === 'rtb' ? 'RTB' : 'RTN';
    }
  }
  const rg = $('rtbGhBtn');
  if (rg) {
    rg.hidden = !nvLog;
    rg.disabled = sim.phase !== 'LIVE' || !gh || gh.state !== 'field';
    rg.textContent = !gh || gh.state === 'field' ? 'GH RTB (B)' : gh.state === 'resupply' ? `GH OFFLOAD ${Math.ceil(gh.timer)}s` : 'GH RTB…';
  }
  const pr = sim.pred;
  const rp = $('rtbPredBtn');
  const hf = $('hellfireBtn');
  if (rp) {
    rp.hidden = !nvLog || !pr;
    rp.disabled = sim.phase !== 'LIVE' || !pr || pr.state !== 'field';
    rp.textContent = !pr ? 'MQ-1 —' : pr.state === 'resupply' ? `MQ-1 REARM ${Math.ceil(pr.timer)}s` : pr.state === 'field' ? 'MQ-1 RTB (⇧B)' : `MQ-1 ${pr.state.toUpperCase()}`;
  }
  if (hf) {
    hf.hidden = !nvLog || !pr;
    hf.disabled = sim.phase !== 'LIVE' || !pr || pr.state !== 'field' || pr.missiles <= 0;
    hf.textContent = pr ? `HELLFIRE ${pr.missiles}/${PRED.missiles} (H)` : 'HELLFIRE —';
    hf.classList.toggle('is-ready', Boolean(pr && pr.state === 'field' && pr.missiles > 0 && pr.trackId != null));
  }
  const fb = $('followBtn');
  if (fb) {
    fb.hidden = !isNevadaAO();
    fb.disabled = !sim.follow;
    fb.textContent = sim.follow ? 'Release (X)' : 'Follow —';
    fb.classList.toggle('is-armed', Boolean(sim.follow));
  }
  const sup = $('supplyReadout');
  if (sup) {
    if (isNevadaAO()) {
      const n = nightAt(prefs.campaignLevel);
      const lvl = n && typeof n.index === 'number' ? n.index : (prefs.campaignLevel || 0);
      const allot = (SUPPLY.budget[lvl] || 0) + (sim.supplyBonus || 0);
      const cap = ((SUPPLY.cap && SUPPLY.cap[lvl]) || allot) + (sim.supplyBonus || 0);
      const spent = sim.supplySpent || 0;
      const od = Math.max(0, spent - allot);
      const inAllot = Math.min(spent, allot);
      const noSupplyNight = allot <= 0 && spent <= 0;
      sup.hidden = noSupplyNight;
      const nums = $('supplyNums');
      if (nums) {
        nums.textContent = od > 0 ? `${spent}/${cap}  +${od} OD` : `${spent}/${allot}`;
      } else {
        sup.textContent = od > 0 ? `SUP ${spent}/${cap}  +${od} OD` : `SUP ${spent}/${allot}`;
      }
      const allotFill = $('supplyAllotFill');
      const odFill = $('supplyOdFill');
      const tick = $('supplyTick');
      if (allotFill && cap) allotFill.style.width = `${(inAllot / cap) * 100}%`;
      if (odFill && cap) {
        odFill.style.left = `${(allot / cap) * 100}%`;
        odFill.style.width = `${(od / cap) * 100}%`;
      }
      if (tick && cap) tick.style.left = `${(allot / cap) * 100}%`;
      sup.classList.toggle('is-overdraft', od > 0);
      sup.classList.toggle('is-low', !noSupplyNight && od === 0 && (allot - spent) <= 2);
      sup.title = od > 0
        ? `Overdraft ${od} of ${cap - allot} — off the books`
        : `Allotment ${spent} of ${allot} (cap ${cap})`;
    } else {
      sup.hidden = true;
    }
  }

  const lures = (sim.assets.lures && sim.assets.lures.length) ? sim.assets.lures : (lure ? [lure] : []);
  const cannons = (sim.assets.cannons && sim.assets.cannons.length) ? sim.assets.cannons : (cannon ? [cannon] : []);
  const lureOn = lures.some(l => l.active);
  const lureBtn = $('lureBtn');
  lureBtn.disabled = !lures.length;
  lureBtn.textContent = !lures.length ? 'Beacon —' : lureOn ? 'Beacon On' : 'Beacon Off';
  lureBtn.classList.toggle('is-armed', lureOn);

  const cannonArmed = cannons.some(c => c.armed);
  const cannonBtn = $('cannonBtn');
  cannonBtn.disabled = !cannons.length;
  cannonBtn.textContent = !cannons.length ? 'Cannon —' : 'AUTO';
  cannonBtn.classList.toggle('is-warn', cannonArmed);

  const dispatchBtn = $('dispatchBtn');
  const teamsH = (sim.assets.teams && sim.assets.teams.length) ? sim.assets.teams : (team ? [team] : []);
  const allHome = teamsH.every(tm => Math.hypot(tm.x - tm.stageX, tm.z - tm.stageZ) < 6);
  dispatchBtn.disabled = !teamsH.length || sim.phase !== 'LIVE' || allHome;
  dispatchBtn.textContent = teamsH.length && teamsH.every(tm => tm.state === 'exfil' && !tm.carrying) ? 'Recalling' : (teamsH.length > 1 ? 'Recall Teams' : 'Recall Team');
  dispatchBtn.classList.toggle('is-armed', !dispatchBtn.disabled);
}

// ---------------------------------------------------------------------------
// Debrief / Game Over modal

const BK_ICON = { payoff: '$', viral: '▲', disinfo: '▾', kickback: '◆', case: '▣', chain: '⚡', imint: '◉', abductee: '✦', retrieval: '▲', other: '·', penalty: '▾', ident: '◎', kill: '✸', frugal: '◇', whistle: '▣', wipe: '▾', contained: '◇', thread: '⚡' };
const BK_LABEL = {
  case: 'CASE FILE',
  chain: 'CHAIN CAPTURE',
  imint: 'IMINT PACKAGE',
  abductee: 'ABDUCTEE RECOVERY',
  retrieval: 'RETRIEVAL',
  other: 'OTHER INTEL',
  penalty: 'COVER-UP PAYOFFS (POST REPLIES)',
  payoff: 'PAYOFFS (YOUR CALL)',
  viral: 'POSTS WENT VIRAL',
  spend: 'MID-SHIFT PURCHASE',
  ident: 'IDENTIFICATION',
  kill: 'CRIMSON KILL',
  frugal: 'FRUGALITY BONUS',
  whistle: 'WHISTLEBLOWER',
  wipe: 'TEAM LOST',
  contained: 'VIRAL POST CONTAINED',
  thread: 'VIRAL THREAD',
  disinfo: 'DISINFO SQUAD',
  kickback: 'ARV KICKBACK',
  lostgear: 'LOST GEAR',
  nofly: 'NO-FLY FINES'
};
BK_ICON.lostgear = '✕'; BK_ICON.nofly = '⊘';

// sim.scoreEvents alone (case files / highlights / retrievals are no longer re-added on top). Anything
// untracked (no-fly zone drain) lands in one OTHER line so net === sim.score exactly.
const STMT_GROUP = {
  payoff: 'PAYOFFS (YOUR CALL)',
  viral: 'UNPAID POSTS WENT VIRAL',
  retrieval: 'GROUND TEAM RETRIEVALS',
  bankdraw: 'CAMPAIGN BANK DRAWN',
  ident: 'IDENTIFICATIONS',
  nofly: 'NO-FLY FINES'
};
const STMT_SPEND = { 'ROADBLOCK PURCHASE': 'ROADBLOCKS', 'DISINFO PURCHASE': 'DISINFO SQUADS' };

function breakdownItems() {
  const items = [];
  let accounted = 0;
  const hideNoFly = isNevadaAO();
  for (const ev of (sim.scoreEvents || [])) {
    const pts = Number(ev.pts) || 0;
    if (!pts || (hideNoFly && ev.kind === 'nofly')) continue;
    items.push({
      kind: ev.kind || 'other',
      label: ev.label || BK_LABEL[ev.kind] || 'EVENT',
      className: ev.className || '',
      pts,
      gold: !!ev.gold || ev.kind === 'frugal' || ev.kind === 'whistle' || ev.kind === 'contained' || ev.kind === 'thread'
    });
    accounted += pts;
  }
  const rest = (sim.score || 0) - accounted;
  if (Math.abs(rest) >= 0.005) {
    items.push({ kind: 'other', label: 'OTHER', className: '', pts: rest });
  }
  // the key carries the sign so a revenue never nets against an expense with the same label.
  const merged = [];
  const byKey = new Map();
  for (const it of items) {
    if (it.kind === 'case') { merged.push({ ...it, n: 1 }); continue; }
    const grouped = STMT_GROUP[it.kind] || (it.kind === 'spend' && STMT_SPEND[it.label]) || (it.kind === 'lostgear' && it.label) || '';
    const group = grouped || it.label;
    const key = it.kind + '|' + group + '|' + (it.pts < 0 ? '-' : '+');
    const m = byKey.get(key);
    if (m) { m.pts += it.pts; m.n += 1; m.label = group; m.className = ''; }
    else {
      const c = grouped ? { ...it, label: group, className: '', n: 1, counted: true } : { ...it, n: 1 };
      byKey.set(key, c); merged.push(c);
    }
  }
  const nfN = (sim.noFlyFines && sim.noFlyFines.n) || 0;
  for (const m of merged) if (m.kind === 'nofly' && nfN > 0) m.n = nfN;
  return merged;
}

function statementOf(items) {
  const isFin = it => it.kind === 'bankdraw';
  const cases = items.filter(it => it.kind === 'case').sort((a, b) => b.pts - a.pts);
  const otherRev = items.filter(it => it.kind !== 'case' && !isFin(it) && it.pts >= 0).sort((a, b) => b.pts - a.pts);
  const expenses = items.filter(it => it.kind !== 'case' && !isFin(it) && it.pts < 0).sort((a, b) => a.pts - b.pts);
  const financing = items.filter(isFin);
  const revenues = cases.concat(otherRev);
  const totalRev = revenues.reduce((s, it) => s + (Number(it.pts) || 0), 0);
  const totalExp = expenses.reduce((s, it) => s - (Number(it.pts) || 0), 0);
  const totalFin = financing.reduce((s, it) => s + (Number(it.pts) || 0), 0);
  return { revenues, expenses, financing, totalRev, totalExp, totalFin, net: totalRev - totalExp + totalFin };
}

function stmtLabel(it) {
  if (it.kind === 'case') return `CASE FILE — ${it.className || 'UNKNOWN'}`;
  if (it.n > 1 || it.counted) return `${it.label} ×${it.n}`;
  return it.className ? `${it.label} — ${it.className}` : it.label;
}

function fmtAcct(pts) {
  const n = Number(pts) || 0;
  return n < 0 ? `(${fmtMoney(-n)})` : fmtMoney(n);
}

function stmtRow(cls, label, amount, extra) {
  const row = document.createElement('div');
  row.className = 'is-row ' + cls;
  const l = document.createElement('span');
  l.className = 'is-label';
  l.textContent = label;
  const a = document.createElement('span');
  a.className = 'is-amt';
  a.textContent = amount;
  row.append(l, a);
  if (extra) row.title = extra;
  return row;
}

let countAnim = 0;
function stopCountUp() {
  if (countAnim) cancelAnimationFrame(countAnim);
  countAnim = 0;
}
function animateCountUp(el, target, ms = 1400) {
  stopCountUp();
  if (!el) return;
  const start = performance.now();
  const to = Number(target) || 0;
  const tick = now => {
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = fmtMoney(to * eased);
    if (t < 1) countAnim = requestAnimationFrame(tick);
    else el.textContent = fmtMoney(to);
  };
  countAnim = requestAnimationFrame(tick);
}

function stagedTally(st, grand) {
  stopCountUp();
  const stage = $('breakdownStage');
  if (grand) {
    grand.textContent = '$0';
    grand.classList.remove('is-slam');
  }
  if (!st || (!st.revenues.length && !st.expenses.length)) {
    if (stage) stage.textContent = '';
    if (grand) {
      grand.textContent = fmtMoney(bankedPts());
      grand.classList.add('is-slam');
    }
    return;
  }
  const steps = [];
  if (st.revenues.length) steps.push({ txt: `REVENUES ${fmtAcct(st.totalRev)}`, to: st.totalRev });
  if (st.expenses.length) steps.push({ txt: `EXPENSES ${fmtAcct(-st.totalExp)}`, to: st.totalRev - st.totalExp });
  if (st.financing && st.financing.length) steps.push({ txt: `CAMPAIGN BANK DRAWN ${fmtAcct(st.totalFin)}`, to: st.net });
  let step = 0;
  const run = () => {
    if (step < steps.length) {
      const s = steps[step++];
      if (stage) stage.textContent = s.txt;
      if (grand) animateCountUp(grand, s.to, 480);
      laterStage = setTimeout(run, 620);
      return;
    }
    if (stage) stage.textContent = '';
    if (grand) {
      stopCountUp();
      grand.textContent = fmtMoney(bankedPts());
      grand.classList.add('is-slam');
    }
  };
  laterStage = setTimeout(run, 180);
}

let laterStage = 0;
const _stopCount = stopCountUp;
stopCountUp = function stopCountUpWrapped() {
  if (laterStage) { clearTimeout(laterStage); laterStage = 0; }
  _stopCount();
};

function renderIntelDigest() { return;

  const list = $('breakdownList');
  if (!list || !list.parentNode) return;
  let box = $('intelDigest');
  if (!box) {
    box = document.createElement('div');
    box.id = 'intelDigest';
    box.className = 'intel-digest';
    list.parentNode.insertBefore(box, list.nextSibling);
  }
  box.replaceChildren();
  const cards = sim.intel || [];
  if (!cards.length) { box.style.display = 'none'; return; }
  box.style.display = '';
  const h = document.createElement('div');
  h.className = 'intel-digest-head';
  h.textContent = 'INTEL DIGEST';
  box.append(h);
  for (const c of cards) {
    const row = document.createElement('div');
    row.className = 'intel-digest-row';
    row.textContent = c.kind === 'whimsy' ? '\u201C' + c.text + '\u201D' : c.title;
    box.append(row);
  }
}

// sticky Net row (--net-h) so Total Expenses is never mistaken for the end. Click scrolls down.
let cueWired = false;
function updateStatementCue() {
  const list = $('breakdownList');
  const box = list && list.parentElement;
  if (!list || !box) return;
  const nw = list.querySelector('.is-net-wrap');
  const sticky = nw && getComputedStyle(nw).position === 'sticky';
  const netH = sticky ? nw.offsetHeight : 0;
  box.style.setProperty('--net-h', netH + 'px');
  // above whatever part of the statement box that footer covers (hide it if no room is left).
  const foot = debriefStickyFooter();
  let lift = 0;
  if (foot) {
    const bb = box.getBoundingClientRect();
    lift = Math.max(0, Math.round(bb.bottom - foot.getBoundingClientRect().top));
  }
  box.style.setProperty('--foot-h', lift + 'px');
  // footer height so the last rows can scroll clear. Latched per render (only grows; renderBreakdown
  // resets it) so the pad can't oscillate with the debrief scroll.
  const lr = list.getBoundingClientRect();
  const curPad = parseFloat(list.style.getPropertyValue('--is-pad')) || 0;
  const content = list.scrollHeight - curPad;
  const footTop = foot ? foot.getBoundingClientRect().top : Infinity;
  let pad = curPad;
  if (foot && lr.bottom - footTop > 4) {
    pad = Math.max(curPad, Math.min(foot.offsetHeight + 4, Math.round(Math.max(list.clientHeight, 60) * 0.85)));
  }
  if (Math.abs(pad - curPad) >= 1) list.style.setProperty('--is-pad', pad + 'px');
  const visBottom = Math.min(lr.top + list.clientTop + list.clientHeight, footTop);
  const contentBottom = lr.top + list.clientTop + content - list.scrollTop;
  const more = contentBottom - visBottom > 4;
  // Cue never hides for lack of room: clamp it inside the box (overlaying rows if it must).
  const cueB = Math.max(0, Math.min(Math.max(netH, lift) + 8, box.clientHeight - 30));
  box.style.setProperty('--cue-b', cueB + 'px');
  box.classList.toggle('has-more', more);
}
// remaining rows clear the footer. One tap reaches the end when only the last rows are hidden.
function statementCueScroll(list) {
  updateStatementCue(); // latch --is-pad before measuring
  const box = list.parentElement;
  const modal = $('debriefModal');
  const foot = debriefStickyFooter();
  const footTop = foot ? foot.getBoundingClientRect().top : Infinity;
  let lift = 0;
  if (box && modal && foot) {
    const cover = Math.round(box.getBoundingClientRect().bottom - footTop);
    const room = modal.scrollHeight - modal.scrollTop - modal.clientHeight;
    if (cover > 4 && room > 2) lift = Math.min(cover + 4, room);
    if (lift > 0) modal.scrollBy({ top: lift, behavior: 'smooth' });
  }
  // After the lift the list moves up by `lift`; measure what is still hidden in list coordinates.
  const lr = list.getBoundingClientRect();
  const pad = parseFloat(list.style.getPropertyValue('--is-pad')) || 0;
  const vpTop = lr.top + list.clientTop;
  const visBottom = Math.min(vpTop + list.clientHeight, footTop + lift);
  const contentBottom = vpTop + (list.scrollHeight - pad) - list.scrollTop;
  const need = contentBottom - visBottom;
  const maxScroll = list.scrollHeight - list.clientHeight - list.scrollTop;
  if (need > 2 && maxScroll > 0) {
    const visH = Math.max(40, visBottom - vpTop);
    const step = need <= visH * 0.9 ? need + 6 : Math.max(40, visH * 0.7);
    list.scrollBy({ top: Math.min(step, maxScroll), behavior: 'smooth' });
  }
  setTimeout(updateStatementCue, 500); // hide the cue once nothing remains (smooth scroll settled)
}
function debriefStickyFooter() {
  const m = $('debriefModal');
  if (!m) return null;
  for (const g of m.querySelectorAll('.btn-group')) {
    if (g.offsetParent && getComputedStyle(g).position === 'sticky') return g;
  }
  return null;
}
function syncStatementCue(list) {
  const box = list && list.parentElement;
  if (!box) return;
  if (!cueWired) {
    cueWired = true;
    list.addEventListener('scroll', updateStatementCue, { passive: true });
    window.addEventListener('resize', updateStatementCue, { passive: true });
    $('debriefModal')?.addEventListener('scroll', updateStatementCue, { passive: true });
    let cue = box.querySelector('.is-more-cue');
    if (!cue) {
      cue = document.createElement('button');
      cue.type = 'button';
      cue.className = 'is-more-cue mono';
      cue.textContent = '▼ MORE';
      cue.setAttribute('aria-label', 'Scroll the statement down');
      cue.tabIndex = -1;
      cue.addEventListener('click', () => statementCueScroll(list));
      box.append(cue);
    }
  }
  updateStatementCue();
  requestAnimationFrame(updateStatementCue);
  setTimeout(updateStatementCue, 1600); // after the row-in animation settles
}

function renderBreakdown() {
  renderIntelDigest();
  const list = $('breakdownList');
  const meta = $('breakdownMeta');
  const grand = $('debriefScoreGrand');
  if (!list) return;
  list.replaceChildren();
  const items = breakdownItems();
  // read $0 banked rather than tonight's raw score; the rows above remain a record of events only.
  const failed = sim.phase === 'GAME_OVER';
  const st = statementOf(items);
  list.classList.toggle('is-failed', failed);
  if (!items.length) {
    const row = document.createElement('div');
    row.className = 'breakdown-row is-empty';
    row.textContent = 'NO SCORED EVENTS THIS SHIFT';
    list.append(row);
  } else {
    let i = 0;
    const line = (it, exp) => {
      const r = stmtRow((exp ? 'is-exp' : 'is-rev') + (it.kind === 'case' ? ' is-case' : '') + (it.kind === 'bankdraw' ? ' is-bankdraw' : ''),
        stmtLabel(it), fmtAcct(it.pts), (BK_ICON[it.kind] || '·') + ' ' + stmtLabel(it));
      r.style.setProperty('--i', String(i++));
      return r;
    };
    list.append(stmtRow('is-head', 'REVENUES', ''));
    if (st.revenues.length) for (const it of st.revenues) list.append(line(it, false));
    else list.append(stmtRow('is-none', 'None this shift', fmtAcct(0)));
    list.append(stmtRow('is-sub is-sub-rev', 'Total Revenues', fmtAcct(st.totalRev)));
    list.append(stmtRow('is-head', 'EXPENSES', ''));
    if (st.expenses.length) for (const it of st.expenses) list.append(line(it, true));
    else list.append(stmtRow('is-none', 'None this shift', fmtAcct(0)));
    list.append(stmtRow('is-sub is-sub-exp', 'Total Expenses', fmtAcct(-st.totalExp)));
    const drawn = st.totalFin || 0;
    if (st.financing.length) {
      list.append(stmtRow('is-head', 'FINANCING', ''));
      for (const it of st.financing) list.append(line(it, false));
    }
    const netWrap = document.createElement('div');
    netWrap.className = 'is-net-wrap';
    netWrap.append(stmtRow('is-net' + (st.net < 0 ? ' is-loss' : ''), drawn ? 'Net for the Shift (after bank draw)' : 'Net Income for the Shift', fmtAcct(st.net)));
    if (failed) {
      const note = document.createElement('div');
      note.className = 'is-note mono';
      note.textContent = 'NIGHT FAILED — NOTHING BANKED. THIS STATEMENT IS A RECORD ONLY.' +
        (drawn ? ` BANK DRAWS (${fmtMoney(drawn)}) REFUNDED.` : '');
      netWrap.append(note);
    } else if (replayLine()) {
      const note = document.createElement('div');
      note.className = 'is-note mono';
      note.textContent = replayLine() + (drawn ? ` · BANK DRAWS (${fmtMoney(drawn)}) REPAID — NOT PROFIT` : '');
      netWrap.append(note);
    }
    list.append(netWrap);
  }
  list.scrollTop = 0;
  list.style.removeProperty('--is-pad');
  syncStatementCue(list);
  const totalBox = grand && grand.closest('.breakdown-total');
  const totalLabel = totalBox && totalBox.querySelector('.stat-label');
  const totalUnit = totalBox && totalBox.querySelector('.score-unit');
  if (totalLabel) totalLabel.textContent = (failed || replayLine()) ? 'BANKED TONIGHT' : 'GRAND TOTAL';
  if (totalUnit) totalUnit.textContent = failed ? 'NOTHING KEPT' : 'FUNDS';
  const scoreEl = $('debriefScore');
  if (failed) {
    stopCountUp();
    const stage = $('breakdownStage');
    if (stage) stage.textContent = items.length ? 'NIGHT FAILED — STATEMENT NOT BANKED' : '';
    if (grand) {
      grand.classList.remove('is-slam');
      grand.textContent = fmtDollars(0);
    }
    if (scoreEl) scoreEl.textContent = fmtDollars(0);
  } else {
    stagedTally(items.length ? st : null, grand);
    if (scoreEl) scoreEl.textContent = fmtMoney(bankedPts());
  }
  const foot = $('debriefFootTotals');
  if (foot) {
    foot.replaceChildren();
    const net = document.createElement('span');
    net.className = 'dft-net' + (st.net < 0 ? ' is-loss' : '');
    net.textContent = `NET ${fmtAcct(items.length ? st.net : (sim.score || 0))}`;
    const tot = document.createElement('span');
    tot.className = 'dft-grand';
    tot.textContent = failed ? `BANKED TONIGHT ${fmtDollars(0)}` : `${replayLine() ? 'BANKED TONIGHT' : 'GRAND TOTAL'} ${fmtMoney(bankedPts())}`;
    foot.append(net, tot);
    foot.hidden = false;
  }
  if (meta) {
    const e = sim.exposure;
    const caps = (sim.captures || []).length;
    const posts = (e && e.posts && e.posts.length) || 0;
    const heat = e ? Math.round((e.peakHeat / EXPOSURE.heatMax) * 100) : 0;
    const cases = (sim.caseFiles || []).length;
    const bankTxt = `  ·  CAMPAIGN BANK ${fmtDollars(getBankroll())}`;
    meta.textContent = `CAPTURES ${caps}  ·  POSTS ${posts}  ·  PEAK HEAT ${heat}%  ·  SHOOTDOWNS ${sim.shootdowns || 0}  ·  CASE FILES ${cases}${bankTxt}`;
  }
}

// ---------------------------------------------------------------------------
function severity(post) {
  if (post.viralNote || post.reach >= 10000) return { label: 'CRITICAL', cls: 'is-crit' };
  if (post.platform === 'IG' || post.heatGain >= 8) return { label: 'ESCALATED', cls: 'is-hot' };
  return { label: 'CONTAINED', cls: 'is-ok' };
}


function buildViralCard(post) {
  const el = document.createElement('article');
  const kind = post.kind || (post.viral ? 'viral' : 'post');
  el.className = 'x-card' + (kind === 'quote' ? ' is-quote' : kind === 'reply' ? ' is-reply' : kind === 'removed' ? ' is-removed' : '') + (post.viral ? ' is-viral' : '');
  const head = document.createElement('div');
  head.className = 'x-head';
  const name = document.createElement('span');
  name.className = 'x-name';
  name.textContent = post.name || 'Account';
  const handle = document.createElement('span');
  handle.className = 'x-handle';
  handle.textContent = atHandle(post.handle);
  const time = document.createElement('span');
  time.className = 'x-time';
  time.textContent = post.time ? ('· ' + post.time) : '';
  head.append(name, handle, time);
  if (post.viral && kind !== 'removed') {
    const badge = document.createElement('span');
    badge.className = 'x-badge';
    badge.textContent = 'VIRAL';
    head.append(badge);
  }
  const text = document.createElement('p');
  text.className = 'x-text';
  text.textContent = post.text || '';
  el.append(head, text);
  if (post.metrics && kind !== 'removed') {
    const met = document.createElement('div');
    met.className = 'x-metrics';
    met.textContent = post.metrics + ' views';
    el.append(met);
  }
  return el;
}

export function openDebrief(opts = {}) {
  const e = sim.exposure;
  $('nextNightBtn').hidden = !(opts.canNext || (opts.success && opts.lastNight));
  $('nextNightBtn').textContent = opts.lastNight ? 'Theater Map' : 'Next Night';
  $('restartShiftBtn').textContent = 'Retry Night';
  const gameOver = sim.phase === 'GAME_OVER';
  const modal = $('debriefModal');
  modal.classList.toggle('is-game-over', gameOver);

  const dayPre = waveDayPrefix(nightAt(prefs.campaignLevel));
  $('debriefTitle').textContent = gameOver
    ? `${dayPre}${formatShiftClock(sim.elapsedReal)} — SHIFT TERMINATED`
    : `${dayPre}05:00 Z — Shift Debrief`;
  $('debriefSummary').textContent = gameOver
    ? sim.gameOverReason
    : 'RQ-4 Global Hawk ISR sortie complete. Review captured EO/IR intelligence packets and public exposure.';

  renderBreakdown();
  const fc = $('failCard');
  if (fc) {
    fc.hidden = !gameOver;
    if (gameOver) {
      const fr = $('failReason');
      if (fr) fr.textContent = sim.gameOverReason || 'The night was compromised.';
      const fb = $('failBank');
      const lost = sim.bankDiscarded || 0;
      const drew = (sim.bankDraws || []).reduce((s, d) => s + (d.amount || 0), 0);
      if (fb) fb.textContent = (lost > 0
        ? `NOTHING BANKED — ${fmtDollars(lost)} OF TONIGHT'S EARNINGS DISCARDED`
        : 'NOTHING BANKED — TONIGHT\'S LOSSES ARE DISCARDED TOO') +
        (drew > 0 ? ` · ${fmtDollars(drew)} DRAWN FROM THE CAMPAIGN BANK REFUNDED` : '');
    }
  }
  syncMissionDebrief(gameOver);
  {
    const mc = $('missionCard');
    let rd = $('missionCardRd');
    const groups = !gameOver && Array.isArray(opts.rdUnlocked) ? opts.rdUnlocked : [];
    if (mc && groups.length) {
      if (!rd) { rd = document.createElement('div'); rd.id = 'missionCardRd'; rd.className = 'mission-card-rd mono'; }
      mc.append(rd);
      const md = missionDef();
      const finalClear = !!opts.lastNight || !!(md && md.final);
      rd.textContent = finalClear
        ? `R&D: ${groups.join(' · ')} UPGRADES UNLOCKED FOR NIGHT REPLAYS — OPEN R&D / TECH`
        : `R&D: ${groups.join(' · ')} UPGRADES NOW AVAILABLE — OPEN R&D / TECH`;
      rd.hidden = false;
    } else if (rd) rd.hidden = true;
  }
  syncFinale(opts, gameOver);

  const clip = $('whistleClip');
  const w = sim.frontPage || sim.whistleblower;
  if (clip) {
    const paper = $('dailyPost');
    const viral = $('viralBeat');
    if (w) {
      clip.hidden = false;
      const showPaper = !!w.newspaper;
      if (paper) paper.hidden = !showPaper;
      if (viral) viral.hidden = showPaper;
      if (showPaper) {
        const hed = $('whistleHed');
        const dek = $('whistleDek');
        const body = $('whistleBody');
        const date = $('whistleDate');
        if (hed) hed.textContent = w.headline || '';
        if (dek) dek.textContent = w.dek || '';
        if (body) body.textContent = w.body || '';
        if (date) date.textContent = w.date || 'NATIONAL EDITION';
      } else {
        const kicker = $('viralKicker');
        if (kicker) kicker.textContent = w.kicker || w.label || 'LEAK';
        const thread = $('viralThread');
        if (thread) {
          thread.replaceChildren();
          for (const post of (w.thread || [])) thread.append(buildViralCard(post));
        }
      }
    } else {
      clip.hidden = true;
      if (paper) paper.hidden = true;
      if (viral) viral.hidden = true;
    }
  }

  const dfeed = $('debriefFeed');
  if (dfeed) {
    dfeed.replaceChildren();
    if (e.posts.length === 0) {
      const hint = document.createElement('div');
      hint.className = 'hint';
      hint.textContent = `No civilian sightings reported.`;
      dfeed.append(hint);
    } else {
      for (const p of e.posts) dfeed.append(buildPostCard(p));
    }
    dfeed.scrollTop = 0;
  }

  modal.classList.add('is-open');
  const shell = document.querySelector('.ops-shell');
  if (shell) shell.classList.add('is-debrief');
  startMontage();
  stopDebriefScroll();
  if (dfeed) {
    debriefScrollTimer = setInterval(() => { dfeed.scrollTop += 0.4; }, 16);
  }
  $('restartShiftBtn').focus({ preventScroll: true });
  modal.scrollTop = 0;
  for (const el of modal.querySelectorAll('.debrief-band, .debrief-head, .debrief-breakdown, .debrief-totals, .debrief-main')) el.scrollTop = 0;
}

function syncFinale(opts, gameOver) {
  const md = missionDef();
  const ms = missionState();
  const win = !gameOver && opts.success === true && md && md.final === true
    && !(ms && ms.status === 'failed');
  const modal = $('debriefModal');
  modal.classList.toggle('is-finale', !!win);
  const card = $('finaleCard');
  if (card) card.hidden = !win;
  if (!win) return;
  $('debriefTitle').textContent = 'NIGHT 11 OF 11 — THE NEVADA WAVE: NEVADA SECURED';
  $('debriefSummary').textContent = '';
  const bank = $('finaleBank');
  if (bank) bank.textContent = `CAMPAIGN BANK ${fmtDollars(getBankroll())}`;
}

let debriefScrollTimer = null;
function stopDebriefScroll() {
  if (debriefScrollTimer) clearInterval(debriefScrollTimer);
  debriefScrollTimer = null;
}

export function closeDebrief() {
  $('debriefModal').classList.remove('is-open', 'is-game-over', 'is-finale');
  // (newShift prunes / revokes the shots right after). A CIVNET still is left as before.
  const lb = $('stillLightbox');
  if (lb && lb.classList.contains('is-capture')) closeStill();
  clearMontage();
  stopDebriefScroll();
  stopCountUp();
  const shell = document.querySelector('.ops-shell');
  if (shell) shell.classList.remove('is-debrief');
  const dfeed = $('debriefFeed');
  if (dfeed) dfeed.replaceChildren();
}

// Lightbox + CIVNET drawer (narrow screens)
function wireChrome() {
  const closeBtn = $('stillLightboxClose');
  const box = $('stillLightbox');
  if (closeBtn) closeBtn.addEventListener('click', closeStill);
  if (box) box.addEventListener('click', ev => { if (ev.target === box) closeStill(); });
  window.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && box && !box.hidden) {
      ev.stopPropagation();
      closeStill();
    }
  });
  const toggle = $('civnetToggleBtn');
  const shell = document.querySelector('.ops-shell');
  if (toggle && shell) {
    toggle.addEventListener('click', () => {
      const open = shell.classList.toggle('is-feed-open');
      toggle.setAttribute('aria-expanded', String(open));
      markFeedNewest();
      if (open) revealFeedNewest($('toastFeed'));
    });
  }
  wirePhoneLayout();
}

//   --deck-top / --deck-gap  top of the bottom deck (incl. SUP readout) / space below it
//   --tele-bottom            bottom of the left telemetry pills
//   --right-bottom           bottom of the right column (toggles, score block, capture count)
//   --mh-top / --top-band    top of the objective card / bottom of everything in the top band
// Only the phone media queries read these, so desktop layout is untouched.
let layoutRaf = 0;
const layoutVals = {};
function setLayoutVar(name, px) {
  const v = Math.round(px) + 'px';
  if (layoutVals[name] === v) return;
  layoutVals[name] = v;
  document.documentElement.style.setProperty(name, v);
}
function visibleRect(el) {
  if (!el || el.hidden) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 || r.height > 0 ? r : null;
}
function measurePhoneLayout() {
  layoutRaf = 0;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const deck = visibleRect(document.querySelector('.deck'));
  const deckTop = deck ? Math.min(vh, deck.top) : vh;
  setLayoutVar('--deck-top', deckTop);
  setLayoutVar('--deck-gap', Math.max(0, vh - deckTop));
  const tele = visibleRect(document.querySelector('.topbar .telemetry'));
  const teleBottom = tele ? tele.bottom : 0;
  setLayoutVar('--tele-bottom', teleBottom);
  const mute = visibleRect(document.querySelector('.hud-tr .mute-row'));
  setLayoutVar('--mute-bottom', mute ? mute.bottom : 0);
  let right = 0;
  for (const el of [document.querySelector('.hud-tr .mute-row'), document.querySelector('.hud-tr .gallery'), document.querySelector('.hud-hero')]) {
    const r = visibleRect(el);
    if (r) right = Math.max(right, r.bottom);
  }
  setLayoutVar('--right-bottom', right);
  const mh = visibleRect($('missionHud'));
  setLayoutVar('--mh-top', mh ? mh.top : teleBottom);
  setLayoutVar('--top-band', Math.max(teleBottom, right, mh ? mh.bottom : 0));
}
export function scheduleLayoutMeasure() {
  if (!layoutRaf) layoutRaf = requestAnimationFrame(measurePhoneLayout);
}
function wirePhoneLayout() {
  window.addEventListener('resize', scheduleLayoutMeasure);
  window.addEventListener('orientationchange', scheduleLayoutMeasure);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(scheduleLayoutMeasure);
    for (const sel of ['.deck', '.topbar', '.hud-hero', '.hud-tr', '#missionHud']) {
      const el = document.querySelector(sel);
      if (el) ro.observe(el);
    }
  }
  if (PORTRAIT_PHONE && PORTRAIT_PHONE.addEventListener) PORTRAIT_PHONE.addEventListener('change', markFeedNewest);
  scheduleLayoutMeasure();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wireChrome);
} else {
  wireChrome();
}
