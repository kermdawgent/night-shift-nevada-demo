// Classified continental theater map (Mario-style region nodes, ops-console look).
// Playable maps (Nevada, New Mexico) carry their own night lists; other nodes
// are locked teasers named for their assigned anchor cities.

import { openTech } from './techScreen.js';
import { sim, prefs, savePrefs, getRegionProgress, getBankroll, refreshBankroll, fmtDollars , resetCampaign, CAMPAIGN_REGIONS } from './state.js';
import {
  REGIONS, THEATER, START_REGION, regionById, regionMissions, nextRegionInChain, UNLOCK_CHAIN, ROUTE_VIA, ROUTE_SPURS
} from './campaign.js';
import { MAPS } from './maps/runtime.js';
import { hideBanner, closeFeedDrawer } from './hud.js';
import { resetTips } from './tips.js';

let selectedId = START_REGION;
let onEnterMission = null;
let onAbandonNight = null;
let missionSession = false;

const CONUS_LL = [
  [48.4, -124.7], [47.2, -124.2], [46.0, -124.0], [43.8, -124.2], [42.0, -124.4],
  [40.0, -124.1], [38.9, -123.7], [37.8, -123.0], [36.6, -122.0], [34.5, -120.5],
  [34.0, -118.5], [32.6, -117.1], [32.5, -114.8], [31.3, -111.1], [31.3, -108.2],
  [31.8, -106.5], [29.3, -104.0], [26.0, -97.2], [27.8, -97.4], [29.7, -93.9],
  [29.2, -89.4], [30.3, -88.1], [30.4, -86.6], [29.8, -85.3], [29.9, -84.0],
  [27.9, -82.7], [25.2, -81.1], [25.1, -80.5], [26.6, -80.0], [30.4, -81.3],
  [32.0, -80.8], [33.9, -78.5], [35.2, -75.5], [36.6, -75.9], [38.0, -75.3],
  [38.9, -75.5], [39.3, -74.5], [40.5, -74.0], [41.3, -72.0], [42.0, -70.0],
  [42.7, -70.7], [43.1, -70.6], [44.4, -68.2], [44.8, -66.9], [47.1, -67.8],
  [47.3, -69.2], [46.7, -70.0], [45.0, -71.3], [45.0, -74.7], [43.6, -76.7],
  [43.3, -79.0], [42.5, -80.0], [41.7, -82.6], [43.0, -82.4], [45.4, -83.9],
  [46.5, -84.6], [46.9, -88.0], [48.0, -89.6], [49.0, -93.2], [49.0, -95.2],
  [49.0, -110.0], [49.0, -122.8], [48.4, -124.7]
];

function projectConus(lat, lon) {
  const x = ((lon + 125.8) / 59.5) * 940 + 30;
  const y = ((50.4 - lat) / 26.0) * 560 + 24;
  return [x, y];
}

const CONUS_PATH = CONUS_LL.map((ll, i) => {
  const [x, y] = projectConus(ll[0], ll[1]);
  return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
}).join(' ') + ' Z';

function isUnlocked(id) {
  return CAMPAIGN_REGIONS.includes(id) && (prefs.regionsUnlocked || []).includes(id);
}

function $ (id) { return document.getElementById(id); }
function closeBriefingSafe() {
  document.getElementById('briefingModal')?.classList.remove('is-open');
  document.querySelector('.ops-shell')?.classList.remove('is-briefing');
}

function missionState(region, night, index) {
  if (!region.playable || !isUnlocked(region.id)) return 'locked';
  const prog = getRegionProgress(region.id);
  const cleared = Number.isInteger(prog.cleared) ? prog.cleared : prog.unlocked - 1;
  if (index <= cleared) return 'cleared';
  if (index <= prog.unlocked) return 'available';
  return 'locked';
}

// fully cleared migrated save (level 0) opens Night 1, not the finale. All nights stay clickable.
function defaultMission(region, missions) {
  for (let i = 0; i < missions.length; i++) if (missionState(region, missions[i], i) === 'available') return i;
  const last = Math.max(0, missions.length - 1);
  const prog = getRegionProgress(region.id);
  const cap = Math.min(last, Math.max(0, prog.unlocked | 0));
  return Math.min(cap, Math.max(0, prog.level | 0));
}

function renderBrief(region, opening = false) {
  const el = $('overworldBrief');
  if (!el || !region) return;
  const unlocked = isUnlocked(region.id);
  const missions = regionMissions(region);
  const status = region.final
    ? (unlocked ? 'FINAL CONTACT — PENDING ASSETS' : 'SEALED')
    : region.playable
      ? (unlocked ? 'OPERATIONAL' : 'LOCKED')
      : (unlocked ? 'COMING SOON' : 'COMING SOON');
  let missionsHtml = '';
  const pickIdx = region.playable && missions.length ? defaultMission(region, missions) : 0;
  if (region.playable && missions.length) {
    const camp = MAPS[region.map || region.id]?.campaign;
    const campLabel = camp && camp.name
      ? `<div class="ow-campaign mono">${String(camp.name).toUpperCase()}${camp.days ? ` · ${camp.days} NIGHTS` : ''}</div>`
      : '';
    missionsHtml = `${campLabel}<ol class="ow-missions">${missions.map((n, i) => {
      const st = missionState(region, n, i);
      const disabled = st === 'locked' ? 'disabled' : '';
      const pickCls = i === pickIdx && st !== 'locked' ? ' is-selected' : '';
      const label = n.mission
        ? `<span class="ow-mission-id ow-mission-full">${n.mission.code || `NIGHT ${i + 1}`} — ${n.mission.name || ''}</span>`
        : `<span class="ow-mission-id">${`NIGHT ${i + 1}`}</span>
        <span class="ow-mission-title">${String(n.title || '').replace(/^\s*(?:MISSION|NIGHT)\s+\d+\s*[—–:-]\s*/i, '')}</span>`;
      return `<li><button type="button" class="ow-mission is-${st}${pickCls}${n.mission ? ' has-mission' : ''}" data-mission="${i}" ${disabled}${pickCls ? ' aria-current="true"' : ''}>
        ${label}
        <span class="ow-mission-state">${st === 'cleared' ? 'CLEARED' : st === 'available' ? 'READY' : 'LOCKED'}</span>
        ${newAssetsLine(missions, i)}
      </button></li>`;
    }).join('')}</ol>`;
  } else {
    missionsHtml = `<div class="ow-soon">${unlocked && !region.playable ? 'Region dossier is open. No sortie package has been released.' : 'No sortie package has been released for this sector.'}</div>`;
  }
  const enterDisabled = !(region.playable && unlocked);
  const pickNight = region.playable && missions[pickIdx];
  const enterSub = enterDisabled || !pickNight
    ? ''
    : pickNight.mission
      ? `${pickNight.mission.code || `NIGHT ${pickIdx + 1}`} · ${pickNight.mission.name || ''}`
      : `NIGHT ${pickIdx + 1}`;
  el.innerHTML = `
    <div class="ow-brief-kicker mono">${THEATER.classification}</div>
    <h3>${region.title}</h3>
    <div class="ow-status is-${status.toLowerCase().split(' ')[0]}">${status}</div>
    <p class="ow-teaser">${region.briefing || region.teaser}</p>
    <div class="ow-bank mono${getBankroll() < 0 ? ' is-negative' : ''}" id="owBank">CAMPAIGN BANK ${fmtDollars(getBankroll())}</div>
    ${missionsHtml}
    <div class="btn-group ow-actions">
      <button type="button" class="btn btn-accent ow-enter" id="owEnterBtn" ${enterDisabled ? 'disabled' : ''}>
        <span class="ow-enter-main">${enterDisabled ? 'AWAITING RELEASE' : 'ENTER AO →'}</span>${enterSub ? `<span class="ow-enter-sub" id="owEnterSub">${enterSub}</span>` : ''}
      </button>
      <div class="ow-secondary">
        <button type="button" class="btn btn-tech" id="owTechBtn" title="Spend the campaign bank on research between shifts">R&amp;D / Tech</button>
        <button type="button" class="btn" id="owCloseBtn">Close Theater</button>
      </div>
    </div>
  `;
  el.querySelectorAll('.ow-mission').forEach(btn => {
    btn.addEventListener('click', () => enterMission(Number(btn.dataset.mission)));
  });
  $('owEnterBtn')?.addEventListener('click', () => {
    if (enterDisabled) return;
    enterMission(pickIdx);
  });
  $('owCloseBtn')?.addEventListener('click', closeOverworld);
  $('owTechBtn')?.addEventListener('click', () => openTech({
    onChange: () => { const b = $('owBank'); if (b) b.textContent = `CAMPAIGN BANK ${fmtDollars(getBankroll())}`; }
  }));
  requestAnimationFrame(opening ? revealOnOpen : revealSelectedMission);
}

// box (#overworldBrief) starts at the top so the map title card is fully visible. A returning player on a
// (.ow-body) keeps the reveal scroll too.
function revealOnOpen() {
  const brief = $('overworldBrief');
  const card = brief && brief.querySelector('.ow-mission.is-selected');
  const box = owScrollBox(card);
  if (box && box === brief && card.dataset.mission === '0') { box.scrollTop = 0; return; }
  revealSelectedMission();
}

// Manual "nearest" scroll (never the page / modal) that also keeps the card clear of the sticky
// ENTER AO footer, which a plain scrollIntoView would leave it under.
// so find it from the card. When there is room it also keeps a neighbour card above and below in
// view, so a phone shows about three nights above the footer, not one half-hidden card.
function owScrollBox(el) {
  for (let p = el && el.parentElement; p && p.id !== 'overworldModal'; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
}
function owVisibleBand(box) {
  const brief = $('overworldBrief');
  const foot = brief && brief.querySelector('.ow-actions');
  const footH = foot && getComputedStyle(foot).position === 'sticky' ? foot.offsetHeight : 0;
  const b = box.getBoundingClientRect();
  return { top: b.top + 6, bottom: b.bottom - footH - 6 };
}
function revealSelectedMission() {
  const brief = $('overworldBrief');
  const card = brief && brief.querySelector('.ow-mission.is-selected');
  const box = owScrollBox(card);
  if (!card || !box) return;
  const band = owVisibleBand(box);
  const li = card.closest('li');
  const prev = li && li.previousElementSibling;
  const next = li && li.nextElementSibling;
  const c = card.getBoundingClientRect();
  let top = prev ? prev.getBoundingClientRect().top : c.top;
  let bottom = next ? next.getBoundingClientRect().bottom : c.bottom;
  if (bottom - top > band.bottom - band.top) { top = c.top; bottom = c.bottom; } // no room: the card alone
  if (top < band.top) box.scrollTop -= Math.ceil(band.top - top);
  else if (bottom > band.bottom) box.scrollTop += Math.ceil(bottom - band.bottom);
}
// the selected night is still clear of the footer.
function revealMissionList() {
  const brief = $('overworldBrief');
  const head = brief && (brief.querySelector('.ow-campaign') || brief.querySelector('.ow-missions'));
  const box = owScrollBox(head);
  if (box) {
    const band = owVisibleBand(box);
    const h = head.getBoundingClientRect();
    if (h.top > band.top) box.scrollTop += Math.floor(h.top - band.top);
  }
  revealSelectedMission();
}

function nodeClass(region) {
  const bits = ['ow-node'];
  if (region.final) bits.push('is-final');
  if (isCampaignNode(region)) bits.push('is-campaign');
  if (region.id === selectedId) bits.push('is-selected');
  if (region.id === (prefs.regionId || START_REGION) && region.playable) bits.push('is-current');
  if (isUnlocked(region.id) && region.playable) bits.push('is-open');
  else if (isUnlocked(region.id)) bits.push('is-teaser');
  else bits.push('is-locked');
  return bits.join(' ');
}

function renderMap() {
  const mount = $('overworldMap');
  if (!mount) return;
  const links = [];
  for (let i = 1; i < UNLOCK_CHAIN.length; i++) {
    const a = regionById(UNLOCK_CHAIN[i - 1]);
    const b = regionById(UNLOCK_CHAIN[i]);
    if (!a || !b) continue;
    const lit = isUnlocked(a.id) && isUnlocked(b.id);
    const cls = `ow-link${lit ? ' is-lit' : ''}`;
    const via = ROUTE_VIA[a.id] || [];
    if (via.length) {
      const d = [`M ${a.x} ${a.y}`, ...via.map(p => `L ${p.x} ${p.y}`), `L ${b.x} ${b.y}`].join(' ');
      links.push(`<path class="${cls}" d="${d}" />`);
    } else {
      links.push(`<line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" />`);
    }
  }
  // Visual-only spurs (California, Utah teaser). Not on the unlock chain.
  for (const spur of (ROUTE_SPURS || [])) {
    const a = regionById(spur.from);
    const b = regionById(spur.to);
    if (!a || !b) continue;
    const lit = isUnlocked(a.id) && isUnlocked(b.id);
    links.unshift(`<line class="ow-link ow-link-spur${lit ? ' is-lit' : ''}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" />`);
  }

  // labelled pill; it is keyboard focusable and does exactly what clicking the node always did.
  const nodes = REGIONS.map(r => isCampaignNode(r) ? `
    <g class="${nodeClass(r)}" data-region="${r.id}" transform="translate(${r.x},${r.y})" tabindex="0" role="button" aria-label="${String(r.name || r.short).toUpperCase()} CAMPAIGN">
      <circle class="ow-node-hit" r="34" />
      <circle class="ow-node-pulse" r="30" />
      <circle class="ow-node-ring" r="22" /><circle class="ow-node-dot" r="9" />
      <text class="ow-node-label" x="0" y="44">${r.short}</text>
      <line class="ow-camp-stem" x1="0" y1="-24" x2="0" y2="-40" />
      <g class="ow-camp-pill" transform="translate(0,-60)">
        <rect x="-122" y="-20" width="244" height="40" rx="4" />
        <text class="ow-camp-text" x="0" y="6">${String(r.name || r.short).toUpperCase()} CAMPAIGN →</text>
      </g>
    </g>
  ` : `
    <g class="${nodeClass(r)}" data-region="${r.id}" transform="translate(${r.x},${r.y})">
      ${r.final
        ? `<circle class="ow-node-ring" r="16" /><circle class="ow-node-ring ow-node-ring-2" r="22" /><rect x="-6" y="-6" width="12" height="12" transform="rotate(45)" />`
        : `<circle class="ow-node-ring" r="14" /><circle class="ow-node-dot" r="5" />`}
      <text class="ow-node-label" x="0" y="28">${r.short}</text>
    </g>
  `).join('');

  // sits under the map there (roundN.css shows it only at max-width 599px).
  const campBtns = REGIONS.filter(isCampaignNode).map((r, i) =>
    `<button type="button" class="btn ow-camp-btn"${i === 0 ? ' id="owCampaignBtn"' : ''} data-region="${r.id}">${String(r.name || r.short).toUpperCase()} CAMPAIGN →</button>`
  ).join('');

  mount.innerHTML = `
    <svg class="ow-svg" viewBox="0 0 1000 620" role="group" aria-label="Continental theater map">
      <defs>
        <pattern id="owGrid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(136,192,208,0.08)" stroke-width="1"/>
        </pattern>
      </defs>
      <rect width="1000" height="620" fill="url(#owGrid)" />
      <path class="ow-land" d="${CONUS_PATH}" />
      <g class="ow-links">${links.join('')}</g>
      ${nodes}
    </svg>
    ${campBtns}
  `;
  mount.querySelectorAll('.ow-node').forEach(g => {
    g.addEventListener('click', () => selectRegion(g.dataset.region));
    if (g.hasAttribute('tabindex')) {
      g.addEventListener('keydown', ev => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault();
        ev.stopPropagation();
        selectRegion(g.dataset.region);
      });
    }
  });
  mount.querySelectorAll('.ow-camp-btn').forEach(btn => {
    btn.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') ev.stopPropagation(); });
    btn.addEventListener('click', () => {
      selectRegion(btn.dataset.region);
      requestAnimationFrame(() => requestAnimationFrame(revealMissionList));
    });
  });
}

function isCampaignNode(region) {
  return Boolean(region && region.playable && !region.final && isUnlocked(region.id));
}

function selectRegion(id) {
  const region = regionById(id);
  if (!region) return;
  const act = document.activeElement;
  const refocusEl = act && act.closest ? act.closest('#overworldMap .ow-node, #overworldMap .ow-camp-btn') : null;
  const refocusSel = refocusEl
    ? `.${refocusEl.classList.contains('ow-camp-btn') ? 'ow-camp-btn' : 'ow-node'}[data-region="${refocusEl.dataset.region}"]`
    : null;
  selectedId = region.id;
  renderMap();
  renderBrief(region);
  if (refocusSel) $('overworldMap')?.querySelector(refocusSel)?.focus({ preventScroll: true });
}

function enterMission(index) {
  const region = regionById(selectedId);
  if (!region || !region.playable || !isUnlocked(region.id)) return;
  const missions = regionMissions(region);
  const prog = getRegionProgress(region.id);
  if (index < 0 || index > prog.unlocked || index >= missions.length) return;
  missionSession = true;
  closeOverworld(true);
  onEnterMission?.({ region, index });
}

export function isOverworldOpen() {
  return Boolean($('overworldModal')?.classList.contains('is-open'));
}

const ASSET_NAMES = { cannon: 'CANNON', pred: 'MQ-1', lure: 'P3', jammer: 'EW JAMMER', roadblock: 'ROADBLOCK', radar: 'RADAR', team: 'GROUND TEAM', disinfo: 'DISINFO', arv: 'ARV', sam: 'SAM', blackout: 'MEDIA BLACKOUT' };
export function newAssetNames(missions, i) {
  if (!missions || !missions[i]) return [];
  const prev = i > 0 ? (missions[i - 1].unlock || []) : [];
  return (missions[i].unlock || []).filter(k => !prev.includes(k)).map(k => ASSET_NAMES[k] || k.toUpperCase());
}
function newAssetsLine(missions, i) {
  const add = newAssetNames(missions, i);
  if (i === 0) return `<span class="ow-mission-new mono">GLOBAL HAWK${add.length ? ' · ' + add.join(' · ') : ''}</span>`;
  if (!add.length) return '';
  return `<span class="ow-mission-new mono">+ ${add.join(' · ')}</span>`;
}

export function openOverworld(id) {
  const modal = $('overworldModal');
  if (!modal) return;
  if (onAbandonNight) onAbandonNight();
  selectedId = id || prefs.regionId || START_REGION;
  refreshBankroll();
  modal.classList.add('is-open');
  modal.removeAttribute('hidden');
  document.querySelector('.ops-shell')?.classList.add('is-theater');
  closeFeedDrawer();
  renderMap();
  renderBrief(regionById(selectedId), true);
}

export function closeOverworld(force) {
  const modal = $('overworldModal');
  if (!modal) return;
  if (force !== true && !missionSession) return;
  modal.classList.remove('is-open');
  modal.setAttribute('hidden', '');
  document.querySelector('.ops-shell')?.classList.remove('is-theater');
  if (document.querySelector('#alertBanner.is-theater-ok.is-visible')) hideBanner();
}

export function bindOverworld(opts = {}) {
  onEnterMission = opts.onEnterMission || null;
  onAbandonNight = opts.onAbandonNight || null;
  $('theaterBtn')?.addEventListener('click', () => {
    if (isOverworldOpen()) closeOverworld();
    else {
      closeBriefingSafe();
      openOverworld();
    }
  });
  $('owHeadClose')?.addEventListener('click', () => closeOverworld());
  $('owResetBtn')?.addEventListener('click', () => {
    const ok = window.confirm('RESET CAMPAIGN?\n\nThis clears your campaign bank, all research and all night unlocks and starts a fresh Nevada campaign. Audio and camera settings are kept.');
    if (!ok) return;
    resetCampaign();
    resetTips();
    location.reload();
  });
  $('overworldModal')?.addEventListener('click', ev => {
    if (ev.target.id === 'overworldModal') closeOverworld();
  });
}

export function unlockNextRegion(fromId) {
  if (CAMPAIGN_REGIONS.length < 2) return null;
  const next = nextRegionInChain(fromId || prefs.regionId || START_REGION);
  if (!next) return null;
  if (!prefs.regionsUnlocked.includes(next)) {
    prefs.regionsUnlocked = [...prefs.regionsUnlocked, next];
    savePrefs();
  }
  return next;
}
