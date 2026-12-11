import { sim, prefs, sensorRadius, awardScore, fmtMoney, toFeet } from './state.js';
import { SCAN, PAINT, FAIL, EXPOSURE, TIERS, GH } from './config.js';
import { getActiveMapId } from './maps/runtime.js';
import { audio } from './audio.js';
import { emit } from './events.js';
const banner = (text, warn, dur) => emit('BANNER', { text, warn, dur });
import { nightAt } from './campaign.js';
import { triggerCatastrophicBreach } from './exposure.js';
import { clockMinutesOfDay } from './shiftClock.js';

export function isNightClock() {
  const m = clockMinutesOfDay(sim.elapsedReal || 0);
  return m >= SCAN.nightFromMin || m < SCAN.nightToMin;
}
export function irNightMult() {
  return prefs.polarity !== 'TV' && isNightClock() ? (SCAN.irNightMult || 1) : 1;
}

export function isNevadaAO() {
  return getActiveMapId() === 'nevada';
}

// (LOW ~FL557, HIGH ~FL650), blending to the shared scale near the pad. Gameplay y unchanged.
export function droneAltFeet(y) {
  const raw = toFeet(y);
  if (!isNevadaAO()) return raw;
  const hi = 60000 + (y - 42) * 360;
  const k = Math.max(0, Math.min(1, (y - 12) / 18));
  return Math.round((raw + (hi - raw) * k) / 100) * 100;
}
export const MQ1_FL = 250;

function nightIndex() {
  const n = nightAt(prefs.campaignLevel);
  return n && typeof n.index === 'number' ? n.index : (prefs.campaignLevel || 0);
}

// Called from makeUap after the object exists.
export function initContact(u) {
  if (!isNevadaAO() || u.decoy) {
    u.identified = true;
    u.latentHostile = false;
    u.scanProgress = 1;
    u.hostileAt = null;
    u.paintedHostile = false;
    return;
  }
  u.identified = false;
  u.scanProgress = 0;
  u.hostileAt = null;
  u.paintedHostile = false;
  const chance = SCAN.paintChance[nightIndex()] || 0;
  u.latentHostile = !u.gift && u.tierKey !== 'crimson' && Math.random() < chance;
}

export function isIdentified(u) {
  return !isNevadaAO() || u.identified !== false;
}

export function isSiteIdentified(s) {
  return !isNevadaAO() || !s || s.identified !== false;
}

export const UNKNOWN_HEX = '#8b939c';
export const UNKNOWN_NUM = 0x8b939c;

export function isHostile(u) {
  if (!u) return false;
  if (!isNevadaAO()) return u.tierKey === 'crimson';
  if (isGrace(u)) return false;
  return !!u.paintedHostile;
}

export function contactHex(u) {
  if (!u || !isIdentified(u)) return UNKNOWN_HEX;
  return (u.tier && u.tier.hex) || UNKNOWN_HEX;
}

export function siteHex(s) {
  if (!s || !isSiteIdentified(s)) return UNKNOWN_HEX;
  const tier = s.tier || (s.tierKey && (typeof TIERS !== 'undefined' ? TIERS[s.tierKey] : null));
  return (tier && tier.hex) || UNKNOWN_HEX;
}

export function showsAbductee(u) {
  return !!(u && u.abductee && isIdentified(u));
}

export function showsSiteAbductee(s) {
  return !!(s && s.abductee && isSiteIdentified(s));
}

export function displayName(u) {
  return isIdentified(u) ? u.cls.name : 'UNKNOWN';
}

export function displaySiteName(s) {
  if (!s) return 'UNKNOWN';
  return isSiteIdentified(s) ? (s.cls && s.cls.name) || 'UNKNOWN' : 'UNKNOWN';
}

export function displayTier(u) {
  return isIdentified(u) ? u.tier.label : '????';
}

export function unscannedScoreMult(u) {
  return isNevadaAO() && !isIdentified(u) ? SCAN.unscannedMult : 1;
}

export function scanRange() {
  return sensorRadius() * SCAN.rangeMult;
}

export function inheritIdentity(site, u) {
  if (!site) return site;
  if (!isNevadaAO() || !u) {
    site.identified = true;
    site.scanProgress = 1;
    return site;
  }
  site.identified = u.identified !== false;
  site.scanProgress = typeof u.scanProgress === 'number' ? u.scanProgress : (site.identified ? 1 : 0);
  return site;
}

let active = null; // { u, site, progress }

export function activeScan() {
  return active;
}

function dist2d(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function identPoints(cls) {
  return Math.round(SCAN.identBase * ((cls && cls.mult) || 1));
}

const SOURCE_MULT = {
  intel: 0.5, drone: 1, radar: 0.5, arv: 0.75 };
const SOURCE_TAG = {
  intel: ' (INTEL)', drone: '', radar: ' (RADAR)', arv: ' (ARV)' };

function completeContact(u, source = 'drone') {
  if (u.identified === true) return;
  u.identified = true;
  u.scanProgress = 1;
  u.identSource = source;
  const pts = Math.round(identPoints(u.cls) * (SOURCE_MULT[source] || 1));
  awardScore(pts, { kind: 'ident', label: 'IDENTIFICATION' + (SOURCE_TAG[source] || ''), className: u.cls.name });
  if (source === 'drone' || sim.banner.timer <= 0) banner(`IDENTIFIED${SOURCE_TAG[source] || ''} — ${u.cls.name}  ${fmtMoney(pts, true)}`, false, 2.5);
  emit('CONTACT_IDENTIFIED', u);
  if (!u.gift && (u.latentHostile || u.tierKey === 'crimson')) beginPaint(u, source);
}

export function identifyContact(u, source = 'radar') {
  if (!u || u.identified !== false) return false;
  if (sim.phase !== 'LIVE') return false;
  completeContact(u, source);
  return true;
}

function completeSite(s) {
  if (s.identified === true) return;
  s.identified = true;
  s.scanProgress = 1;
  const pts = identPoints(s.cls);
  awardScore(pts, { kind: 'ident', label: 'IDENTIFICATION', className: s.cls && s.cls.name });
  banner(`IDENTIFIED — ${s.cls.name}  ${fmtMoney(pts, true)}`, false, 2.5);
  emit('SITE_IDENTIFIED', s);
}

export function updateScan(dt) {
  if (!isNevadaAO()) { active = null; return; }
  if (sim.phase !== 'PRE_SHIFT' && sim.phase !== 'LIVE') { active = null; return; }
  const r = sim.reaper;
  const live = sim.phase === 'LIVE';
  const ghOff = Boolean(sim.gh && sim.gh.state !== 'field');
  const range = (r.down || ghOff) ? 0 : scanRange();
  const podView = sim.view === 'POD';

  // Collect scannable candidates (contacts + wrecks).
  const cands = [];
  for (const u of sim.uaps) {
    if (u.identified !== false) continue;
    if (u.mode === 'falling') continue;
    cands.push({ obj: u, isSite: false });
  }
  for (const s of sim.sites || []) {
    if (s.identified !== false) continue;
    if (s.secured) continue;
    cands.push({ obj: s, isSite: true });
  }

  let best = null;
  let bestD = Infinity;
  const inRange = [];
  for (const c of cands) {
    const d = range > 0 ? dist2d(c.obj, r) : Infinity;
    c.d = d;
    if (d <= range) {
      inRange.push(c);
      if (d < bestD) { best = c; bestD = d; }
    } else if (c.obj.scanProgress > 0) {
      c.obj.scanProgress = Math.max(0, c.obj.scanProgress - dt * 1.5);
    }
  }

  active = null;
  for (const c of inRange) {
    const o = c.obj;
    const targeted = c === best;
    const hold = podView ? (targeted ? SCAN.hold : SCAN.passiveHold) / irNightMult() : GH.passiveHold;
    o.scanProgress = Math.min(1, (o.scanProgress || 0) + dt / hold);
    if (targeted) {
      const pos = c.isSite ? { x: o.x, y: o.y || 0, z: o.z } : o;
      active = { u: pos, site: c.isSite ? o : null, progress: o.scanProgress };
    }
    if (o.scanProgress >= 1) {
      if (!live) { o.scanProgress = 0.99; continue; } // tutorial feel only
      if (c.isSite) completeSite(o); else completeContact(o, 'drone');
      if (active && (active.u === o || active.site === o)) active = null;
    }
  }
}

export function beginPaint(u, source = 'drone') {
  if (!u) return;
  if (u.gift) { u.latentHostile = false; return; }
  u.paintSource = source;
  u.identified = true;
  u.scanProgress = 1;
  u.tierKey = 'crimson';
  u.tier = TIERS.crimson;
  u.paintedHostile = true;
  u.latentHostile = false;
  if (sim.phase !== 'LIVE') {
    u.hostileAt = null; // armed state only; no hunting or alarms pre-shift
    return;
  }
  u.hostileAt = sim.elapsedReal + PAINT.grace;
  banner('CONTACT PAINTED — HOSTILE', true, 3.5);
  if (audio && typeof audio.playPaintSting === 'function') audio.playPaintSting();
  else if (audio && typeof audio.playAlert === 'function') audio.playAlert(true);
  emit('CONTACT_PAINTED', u);
}

export function forcePaint(u) {
  beginPaint(u);
}

export function isGrace(u) {
  return !!u.paintedHostile && u.hostileAt != null && sim.elapsedReal < u.hostileAt;
}

export function wantsPursueDrone(u) {
  if (!isNevadaAO()) return false;
  if (sim.reaper.down) return false;
  if (!isHostile(u)) return false;
  return dist2d(u, sim.reaper) < PAINT.pursueRange;
}

export function noteAbduction() {
  sim.abductions = (sim.abductions || 0) + 1;
  if (!isNevadaAO()) return;
  const cap = FAIL.abductionCap[nightIndex()];
  if (cap != null && sim.abductions >= cap) triggerCatastrophicBreach(FAIL.reasonAbduct);
}

export function failReasonForHeat() {
  return isNevadaAO() ? FAIL.reasonHeat : null;
}

export function checkHeatFail() {
  if (!isNevadaAO()) return;
  if (sim.exposure.heat >= EXPOSURE.heatMax) triggerCatastrophicBreach(FAIL.reasonHeat);
}
