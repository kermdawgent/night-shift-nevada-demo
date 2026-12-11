// Central mutable game state — the single source of truth both renderers read
// every frame. Pure data: no Three.js, no DOM (localStorage prefs aside).
// Positions use the shared world space from config.WORLD (half=300): x/z horizontal,
// y elevation. Anything that needs resetting between shifts lives in resetSim().

import { makeRng, newMissionSeed } from './rng.js';
import { REAPER, ALTITUDES, DEFAULT_ALT_IDX, POLARITIES, ZOOMS, LEVEL, EXPOSURE, SHIFT, WORLD } from './config.js';
import { MONEY } from './config.js';
import { REGION_IDS, migrateRegionsUnlocked, START_REGION, NIGHTS } from './campaign.js';
import { clockHHMM, isClockWarped as warpActive, getClockWarp } from './shiftClock.js';

const PREFS_KEY = 'nightshift.prefs.v1';
export const BANK_KEY = 'nightShift.bankroll.v1';
export const CAMPAIGN_REGIONS = ['nevada'];

// Operator preferences that persist across sessions.
export const prefs = {
  polarity: 'WHOT',
  zoomIdx: 0,
  audioEnabled: true,
  musicEnabled: true,
  campaignLevel: 0,
  campaignUnlocked: 0,
  campaignCleared: -1,
  regionId: 'nevada',
  regionsUnlocked: ['nevada'],
  regionProgress: { nevada: { level: 0, unlocked: 0, cleared: -1 } },
  alertMode: 'all',         // 'all' | 'important' | 'off'
  waveVer: 11
};
const WAVE_VER = 11;

export const sim = {
  phase: 'PRE_SHIFT', // PRE_SHIFT | LIVE | DEBRIEF | GAME_OVER
  view: 'COMMAND',    // COMMAND | POD
  elapsedReal: 0,
  score: 0,
  captures: [],
  radarAngle: 0,
  gameOverReason: '',

  banner: { text: '', danger: false, timer: 0 },

  reaper: {
    x: REAPER.start.x,
    y: ALTITUDES[DEFAULT_ALT_IDX].y,
    z: REAPER.start.z,
    heading: 0,               // radians in the x/z plane: atan2(dz, dx)
    bank: 0,
    altIdx: DEFAULT_ALT_IDX,
    orbitCenter: { ...REAPER.start },   // { x, z }
    orbitRadius: REAPER.orbitRadius,
    orbitAngle: 0,
    waypoints: [],                      // [{ x, z }]
    dragging: false,
    hull: 100,
    down: false,
    respawnAt: 0,
    losses: 0
  },
  reaperWrecks: [],
  wreckSeq: 1,

  // Active map tool: ORBIT | LURE | CANNON | TEAM (UI mode, read by renderers)
  tool: 'ORBIT',

  // UAP: { id, cls, tierKey, tier, x, y, z, vx, vy, vz, lane, burstTimer, phase,
  //        mode: 'flight' | 'lured' | 'hover' | 'falling', hoverTime }
  // uaps.js steers 'flight'; assets.js owns lured / hover / falling contacts.
  uaps: [],
  uapSeq: 1,
  spawnTimer: 1.5,

  // Belly FLIR gimbal. yaw/pitch = actual boresight (radians); cursorX/Y =
  // operator offset in -1..1 screen units; error = boresight-to-target angle.
  pod: {
    yaw: 0,
    pitch: 0,
    cursorX: 0,
    cursorY: 0,
    error: 0,
    focus: 0.92,
    shutterFlash: 0,
    recording: false,
    recordHoldTime: 0,
    lockedUapId: null,
    lockedSiteId: null,
    stillLog: [],
    chainId: null,
    chainTime: -999,
    chainCount: 0
  },

  // Phase 3: deployable assets (null until placed in pre-shift)
  //   lure:   { x, z, active, capturedId }
  //   cannon: { x, z, azimuth, targetAzimuth, armed, cooldown, dwell, trackId,
  //             prediction, flash, lastShot, shots, kills }
  //   team:   { x, z, stageX, stageZ, state, path, siteId, progress, carrying, suppressed }
  assets: { lure: null, cannon: null, team: null, teams: [], jammers: [], flares: [], roadblocks: [], cannons: [], lures: [], sams: [], radars: [], disinfo: [], arvs: [] },
  supplySpent: 0,
  helo: null,
  selectedAsset: null,
  scoreEvents: [],
  supplySettled: false,
  supplySettling: false,
  whistleblower: null,
  frugality: null,
  abductions: 0,
  waveState: { fired: [] },

  // Retrieval sites: { id, kind: 'intact'|'wreck', cls, tierKey, uapId, x, y, z,
  //                    age, secured, progress }
  sites: [],
  siteSeq: 1,
  caseProgress: {},
  caseFiles: [],
  highlights: [],
  podStills: {},
  retrievals: [],   // completed: { kind, className, pts }
  shootdowns: 0,

  // Phase 2: public exposure & heat
  exposure: {
    heat: 0,
    peakHeat: 0,
    clearTime: 0,       // seconds since the Reaper was last inside any sighting radius
    activity: 1,        // civilian activity 0..1 from ACTIVITY_CURVE
    zones: {},          // zoneId -> { exposure, posts, lastPostAt, inside, radius }
    vehicles: [],
    vehicleSeq: 1,
    vehicleSpawnTimer: 0,
    posts: [],          // full log of social posts this shift
    penalties: 0,
    exposedZoneId: null, // zone currently being exposed (for HUD)
    hoveredPostId: null  // feed card currently hovered (map pin highlight)
  }
};

export function currentAltitude() {
  return ALTITUDES[sim.reaper.altIdx];
}

export function sensorRadius() {
  let r = currentAltitude().sensorRadius;
  const zones = LEVEL.specialZones || [];
  const x = sim.reaper.x, z = sim.reaper.z;
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    if (!zone.jam) continue;
    const dx = x - zone.x, dz = z - zone.z;
    if (dx * dx + dz * dz <= zone.radius * zone.radius) {
      r *= (1 - (zone.jamStrength ?? 0.65));
      break;
    }
  }
  return r;
}

export const toFeet = y => Math.round(y * WORLD.ftPerUnit);

export function formatShiftClock(elapsedSec) {
  return `${clockHHMM(elapsedSec)} Z`;
}

export function isClockWarped(elapsedSec = sim.elapsedReal) { return warpActive(elapsedSec); }
// HUD tag for the clock while warped ('MISSING TIME'), else ''.
export function clockWarpTag(elapsedSec = sim.elapsedReal) {
  if (!warpActive(elapsedSec)) return '';
  const w = getClockWarp();
  return (w && w.tag) || 'MISSING TIME';
}

function freshZoneState() {
  const zones = {};
  for (const z of LEVEL.populatedZones) {
    zones[z.id] = { exposure: 0, posts: 0, lastPostAt: -Infinity, inside: false, radius: z.radius };
  }
  for (const road of LEVEL.roads) {
    if (road.traffic) {
      zones[road.id] = { exposure: 0, posts: 0, lastPostAt: -Infinity, inside: false, radius: EXPOSURE.vehicle.radius };
    }
  }
  return zones;
}

export function resetSim() {
  sim.phase = 'PRE_SHIFT';
  sim.view = 'COMMAND';
  sim.elapsedReal = 0;
  sim.score = 0;
  sim.captures = [];
  sim.captureSeq = 0;
  sim.gameOverReason = '';
  sim.banner.text = '';
  sim.banner.danger = false;
  sim.banner.timer = 0;

  const r = sim.reaper;
  r.x = REAPER.start.x;
  r.z = REAPER.start.z;
  r.y = ALTITUDES[r.altIdx].y;
  r.orbitCenter = { ...REAPER.start };
  r.waypoints = [];
  r.dragging = false;
  r.hull = 100;
  r.down = false;
  r.respawnAt = 0;
  r.losses = 0;
  sim.reaperWrecks = [];
  sim.wreckSeq = 1;

  sim.uaps = [];
  sim.uapSeq = 1;
  sim.stalkerSpawned = false;
  sim.spawnTimer = 1.5;

  sim.pod.recording = false;
  sim.pod.recordHoldTime = 0;
  sim.pod.lockedUapId = null;
  sim.pod.lockedSiteId = null;
  sim.pod.stillLog = [];
  sim.pod.chainId = null;
  sim.pod.chainTime = -999;
  sim.pod.chainCount = 0;

  sim.tool = 'ORBIT';
  sim.assets.lure = null;
  sim.assets.cannon = null;
  sim.assets.team = null;
  sim.assets.teams = [];
  sim.heloQueue = [];
  sim.assets.jammers = [];
  sim.assets.flares = [];
  sim.assets.roadblocks = [];
  sim.assets.cannons = [];
  sim.assets.lures = [];
  sim.assets.sams = [];
  sim.assets.radars = [];
  sim.assets.disinfo = [];
  sim.assets.arvs = [];
  sim.helo = null;
  sim.threat = null;
  sim.selectedAsset = null;
  sim.scoreEvents = [];
  sim.supplyBonus = 0;
  sim.supplyBought = 0;
  sim.missionSeed = newMissionSeed();
  sim.rng = makeRng(sim.missionSeed);
  sim.renderAlpha = 0;

  sim.supplySettled = false;
  sim.supplySettling = false;
  sim.whistleblower = null;
  sim.frugality = null;
  sim.supplySpent = 0;
  sim.abductions = 0;
  sim.waveState = { fired: [] };
  sim.sites = [];
  sim.siteSeq = 1;
  sim.caseProgress = {};
  sim.caseFiles = [];
  sim.highlights = [];
  sim.podStills = {};
  sim.retrievals = [];
  sim.bankDraws = [];
  sim.bankSnapshot = null; sim.bankRefunded = 0; sim.bankPaid = null; sim.bankBest = null; sim.bankReplayCut = 0;
  sim.lostGear = [];
  sim.lostGearSeen = new WeakSet();
  sim.noFlyFines = { n: 0, total: 0, ev: null, drawEv: null, draw: null };
  sim.shootdowns = 0;
  sim.lastAutoJam = null;
  sim.cannonLockBannerAt = null;
  sim.windowSeatBags = null;

  const e = sim.exposure;
  e.heat = 0;
  e.peakHeat = 0;
  e.clearTime = 0;
  e.activity = 1;
  e.zones = freshZoneState();
  e.vehicles = [];
  e.vehicleSeq = 1;
  e.vehicleSpawnTimer = 0;
  e.airliners = [];
  e.airlinerTimer = 0;
  e.posts = [];
  e.penalties = 0;
  e.exposedZoneId = null;
  e.hoveredPostId = null;
}


export function getRegionProgress(id) {
  const key = id || prefs.regionId;
  const p = prefs.regionProgress && prefs.regionProgress[key];
  if (p) return p;
  if (key === prefs.regionId) {
    return { level: prefs.campaignLevel | 0, unlocked: prefs.campaignUnlocked | 0, cleared: clearedOf(prefs.campaignCleared, prefs.campaignUnlocked) };
  }
  return { level: 0, unlocked: 0, cleared: -1 };
}

function clearedOf(c, unlocked) {
  return Number.isInteger(c) ? Math.max(-1, c) : Math.max(-1, (unlocked | 0) - 1);
}

export function setRegionProgress(id, level, unlocked, cleared) {
  if (!prefs.regionProgress) prefs.regionProgress = {};
  const prev = prefs.regionProgress[id];
  const c = cleared != null ? cleared : clearedOf(prev && prev.cleared, unlocked);
  prefs.regionProgress[id] = { level: level | 0, unlocked: unlocked | 0, cleared: c | 0 };
  if (id === prefs.regionId) {
    prefs.campaignLevel = level | 0;
    prefs.campaignUnlocked = unlocked | 0;
    prefs.campaignCleared = c | 0;
  }
}

export function applyRegionProgress(id) {
  const p = getRegionProgress(id);
  prefs.regionId = id;
  prefs.campaignLevel = p.level | 0;
  prefs.campaignUnlocked = p.unlocked | 0;
  prefs.campaignCleared = clearedOf(p.cleared, p.unlocked);
  if (!prefs.regionProgress) prefs.regionProgress = {};
  prefs.regionProgress[id] = { level: p.level | 0, unlocked: p.unlocked | 0, cleared: prefs.campaignCleared };
}

export function writeCurrentRegionProgress() {
  if (!prefs.regionId) return;
  if (!prefs.regionProgress) prefs.regionProgress = {};
  prefs.regionProgress[prefs.regionId] = {
    level: prefs.campaignLevel | 0,
    unlocked: prefs.campaignUnlocked | 0,
    cleared: clearedOf(prefs.campaignCleared, prefs.campaignUnlocked)
  };
}

export function campaignCleared() {
  return clearedOf(prefs.campaignCleared, prefs.campaignUnlocked);
}
export function markMissionCleared(idx) {
  const c = Math.max(campaignCleared(), idx | 0);
  prefs.campaignCleared = c;
  writeCurrentRegionProgress();
  return c;
}

// ---------------------------------------------------------------------------
// Preference persistence (localStorage replaces the prototype's host vault)
// ---------------------------------------------------------------------------
export function loadPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return;
    if (POLARITIES.includes(raw.polarity)) prefs.polarity = raw.polarity;
    if (Number.isInteger(raw.zoomIdx) && raw.zoomIdx >= 0 && raw.zoomIdx < ZOOMS.length) prefs.zoomIdx = raw.zoomIdx;
    if (typeof raw.audioEnabled === 'boolean') prefs.audioEnabled = raw.audioEnabled;
    if (typeof raw.musicEnabled === 'boolean') prefs.musicEnabled = raw.musicEnabled;
    const maxMission = Math.max(0, NIGHTS.length - 1);
    if (Number.isInteger(raw.campaignLevel) && raw.campaignLevel >= 0 && raw.campaignLevel <= maxMission) prefs.campaignLevel = raw.campaignLevel;
    if (Number.isInteger(raw.campaignUnlocked) && raw.campaignUnlocked >= 0 && raw.campaignUnlocked <= maxMission) prefs.campaignUnlocked = raw.campaignUnlocked;
    if (prefs.campaignLevel > prefs.campaignUnlocked) prefs.campaignLevel = prefs.campaignUnlocked;
    if (typeof raw.regionId === 'string' && REGION_IDS.has(raw.regionId)) prefs.regionId = raw.regionId;
    else if (prefs.regionId && !REGION_IDS.has(prefs.regionId)) prefs.regionId = START_REGION;
    if (Array.isArray(raw.regionsUnlocked) && raw.regionsUnlocked.length) {
      prefs.regionsUnlocked = migrateRegionsUnlocked(raw.regionsUnlocked);
    } else {
      prefs.regionsUnlocked = migrateRegionsUnlocked(prefs.regionsUnlocked);
    }
    prefs.regionsUnlocked = CAMPAIGN_REGIONS.slice();
    if (!CAMPAIGN_REGIONS.includes(prefs.regionId)) prefs.regionId = START_REGION;
    prefs.regionProgress = {};
    if (raw.regionProgress && typeof raw.regionProgress === 'object') {
      for (const [id, rec] of Object.entries(raw.regionProgress)) {
        if (!REGION_IDS.has(id) || !rec || typeof rec !== 'object') continue;
        const level = Number.isInteger(rec.level) ? Math.max(0, rec.level) : 0;
        const unlocked = Number.isInteger(rec.unlocked) ? Math.max(0, rec.unlocked) : 0;
        const un = Math.max(level, unlocked);
        const cleared = Math.min(maxMission, clearedOf(rec.cleared, un));
        prefs.regionProgress[id] = { level, unlocked: un, cleared };
      }
    }
    // Pre-regionProgress saves stored one global campaign cursor (Nevada).
    if (!prefs.regionProgress.nevada) {
      prefs.regionProgress.nevada = {
        level: prefs.campaignLevel | 0,
        unlocked: prefs.campaignUnlocked | 0,
        cleared: Math.min(maxMission, clearedOf(raw.campaignCleared, prefs.campaignUnlocked))
      };
    }
    if (!prefs.regionProgress[prefs.regionId]) {
      prefs.regionProgress[prefs.regionId] = { level: 0, unlocked: 0, cleared: -1 };
    }
    const cur = prefs.regionProgress[prefs.regionId];
    prefs.campaignLevel = cur.level;
    prefs.campaignUnlocked = cur.unlocked;
    prefs.campaignCleared = cur.cleared;
    if (!['all', 'important', 'off'].includes(raw.alertMode)) { /* keep default */ }
    else prefs.alertMode = raw.alertMode;
    if (raw.waveVer !== WAVE_VER) migrateToElevenNights();
  } catch (_) { /* storage unavailable: keep defaults */ }
}

// story restarts at Night 1. A finished 7-night campaign unlocks all 11 nights (R&D groups that moved
// later stay available); anything else restarts the ladder. Runs once (waveVer is saved).
function migrateToElevenNights() {
  const maxMission = Math.max(0, NIGHTS.length - 1);
  const nv = prefs.regionProgress.nevada || { level: 0, unlocked: 0, cleared: -1 };
  const cleared = clearedOf(nv.cleared, nv.unlocked);
  const finished = cleared >= 6;
  const rec = finished
    ? { level: 0, unlocked: maxMission, cleared: maxMission }
    : { level: 0, unlocked: 0, cleared: -1 };
  prefs.regionProgress.nevada = rec;
  if (prefs.regionId === 'nevada') {
    prefs.campaignLevel = rec.level;
    prefs.campaignUnlocked = rec.unlocked;
    prefs.campaignCleared = rec.cleared;
  }
  try { localStorage.removeItem('nightShift.missionBest.v1'); } catch (_) { /* private mode */ }
  prefs.waveVer = WAVE_VER;
  savePrefs();
}

export function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch (_) { /* ignore */ }
}

resetSim();

export const BANK_SNAP_KEY = 'nightShift.bankSnap.v1';
export const MISSION_BEST_KEY = 'nightShift.missionBest.v1';
const BANK_RESET_FLAG = 'nightShift.bankReset.r1';
try {
  if (localStorage.getItem(BANK_RESET_FLAG) === null) {
    const raw = localStorage.getItem(BANK_KEY);
    if (raw !== null && Number(raw) < 0) localStorage.setItem(BANK_KEY, '0');
    localStorage.setItem(BANK_RESET_FLAG, '1');
  }
} catch (_) { /* private mode */ }
// shift, so the bank goes back to the shift-start value once, and the key is removed.
try {
  const s = localStorage.getItem(BANK_SNAP_KEY);
  if (s !== null) {
    const n = Number(s);
    if (s !== '' && Number.isFinite(n)) localStorage.setItem(BANK_KEY, String(Math.round(n)));
    localStorage.removeItem(BANK_SNAP_KEY);
  }
} catch (_) { /* private mode */ }
export function saveBankSnapshot(v) {
  try { localStorage.setItem(BANK_SNAP_KEY, String(Math.round(Number(v) || 0))); } catch (_) { /* private mode */ }
}
export function clearBankSnapshot() {
  try { localStorage.removeItem(BANK_SNAP_KEY); } catch (_) { /* private mode */ }
}
export function getMissionBest() {
  try {
    const o = JSON.parse(localStorage.getItem(MISSION_BEST_KEY) || '{}');
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch (_) { return {}; }
}
export function setMissionBest(index, dollars) {
  const m = getMissionBest();
  m[String(index)] = Math.round(Number(dollars) || 0);
  try { localStorage.setItem(MISSION_BEST_KEY, JSON.stringify(m)); } catch (_) { /* private mode */ }
  return m;
}

let bankCache = null;
let bankReadAt = -Infinity;
const BANK_REFRESH_MS = 500;
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
// mid-session (incl. a negative bank) is still honoured without per-frame storage hits.
export function refreshBankroll() {
  bankReadAt = nowMs();
  try {
    const raw = localStorage.getItem('nightShift.bankroll.v1');
    if (raw !== null) { const n = Number(raw); bankCache = Number.isFinite(n) ? Math.round(n) : 0; }
    else if (bankCache === null) bankCache = 0;
  } catch (_) { if (bankCache === null) bankCache = 0; }
  return bankCache;
}
export function getBankroll() {
  if (bankCache === null || nowMs() - bankReadAt >= BANK_REFRESH_MS) return refreshBankroll();
  return bankCache;
}
export function setBankroll(v) {
  bankCache = Math.round(Number(v) || 0);
  bankReadAt = nowMs();
  try { localStorage.setItem('nightShift.bankroll.v1', String(bankCache)); } catch (_) { /* private mode */ }
  return bankCache;
}
// a first win pays the whole profit. base = shift-start bank, so every draw is repaid from the cover it bought.
export function replayPay() {
  const net = Math.round((sim.score || 0) * MONEY.perPoint);
  const drawn = Math.round((sim.bankDraws || []).reduce((s, d) => s + (Number(d.amount) || 0), 0));
  const profit = net - drawn;
  const rec = getMissionBest()[String(prefs.campaignLevel)];
  const best = rec == null || !Number.isFinite(Number(rec)) ? null : Math.round(Number(rec));
  const paid = best == null ? profit : Math.max(0, profit - best);
  const base = sim.bankSnapshot != null ? sim.bankSnapshot : getBankroll() + drawn;
  return { net, drawn, profit, best, paid, base, end: base + paid };
}
export function projectedEndBank() {
  return replayPay().end;
}
// $0), then draw the shortfall from the campaign bank right away (bank in dollars, 100 per point).
// The draw is booked as a +pts 'bankdraw' score event, so net (sim.score) and the bank reconcile and
export const COVER_KINDS = new Set(['payoff', 'roadblock', 'disinfo']);
function coverPlan(cost) {
  const c = Math.max(0, Number(cost) || 0);
  const shortfall = Math.max(0, c - Math.max(0, sim.score || 0));
  return { cost: c, draw: Math.ceil(shortfall) };
}
export function coverAffordable(cost, credit = 0) { // eslint-disable-line no-unused-vars
  return true;
}
/** Dollars a cover buy would take from the bank right now (0 when tonight's funds cover it). */
export function coverBankDraw(cost) { return coverPlan(cost).draw * 100; }
/** Charge a cover buy. Returns { ok, draw } with draw in dollars. */
export function spendCover(coverKind, cost, meta, credit = 0) {
  if (!COVER_KINDS.has(coverKind) || !coverAffordable(cost, credit)) return { ok: false, draw: 0 };
  const p = coverPlan(cost);
  awardScore(-p.cost, meta);
  if (p.draw > 0) {
    setBankroll(getBankroll() - p.draw * 100);
    awardScore(p.draw, { kind: 'bankdraw', label: 'CAMPAIGN BANK DRAWN', className: coverKind.toUpperCase() });
    if (!Array.isArray(sim.bankDraws)) sim.bankDraws = [];
    sim.bankDraws.push({ t: sim.elapsedReal, kind: coverKind, amount: p.draw * 100 });
  }
  return { ok: true, draw: p.draw * 100 };
}

export function chargeFunds(kind, cost, meta) {
  if (sim.phase !== 'LIVE') return { ok: false, draw: 0 };
  const p = coverPlan(cost);
  awardScore(-p.cost, meta);
  if (p.draw > 0) {
    setBankroll(getBankroll() - p.draw * 100);
    awardScore(p.draw, { kind: 'bankdraw', label: 'CAMPAIGN BANK DRAWN', className: kind.toUpperCase() });
    if (!Array.isArray(sim.bankDraws)) sim.bankDraws = [];
    sim.bankDraws.push({ t: sim.elapsedReal, kind, amount: p.draw * 100 });
  }
  return { ok: true, draw: p.draw * 100 };
}

// incursion is a single statement line; `entering` counts a new incursion (the ×N on the line).
// useBank false (theaters without a campaign bank): the old rule, the fine stops at $0.
export function chargeNoFly(pts, entering, useBank = true) {
  let c = Math.max(0, Number(pts) || 0);
  if (!useBank) c = Math.min(c, Math.max(0, sim.score || 0));
  if (sim.phase !== 'LIVE' || !c) return;
  if (!sim.noFlyFines) sim.noFlyFines = { n: 0, total: 0, ev: null, drawEv: null, draw: null };
  const f = sim.noFlyFines;
  if (!Array.isArray(sim.scoreEvents)) sim.scoreEvents = [];
  if (entering || !f.n) f.n += 1;
  if (!f.ev) { f.ev = { pts: 0, kind: 'nofly', label: 'NO-FLY FINES', className: '', gold: false }; sim.scoreEvents.push(f.ev); }
  // Part of this fine tonight's funds can't cover; pend < 0 = whole-point draw not yet used up.
  const uncovered = Math.max(0, Math.min(c, c - Math.max(0, sim.score || 0)));
  sim.score -= c;
  f.ev.pts -= c;
  f.total += c;
  if (!uncovered) { f.pend = 0; return; }
  f.pend = (f.pend || 0) + uncovered;
  if (f.pend > 1e-9) { // funds are out: draw whole points from the bank (may go negative)
    const d = Math.ceil(f.pend - 1e-9);
    f.pend -= d;
    setBankroll(getBankroll() - d * 100);
    sim.score += d;
    if (!f.drawEv) { f.drawEv = { pts: 0, kind: 'bankdraw', label: 'CAMPAIGN BANK DRAWN', className: 'NOFLY', gold: false }; sim.scoreEvents.push(f.drawEv); }
    f.drawEv.pts += d;
    if (!Array.isArray(sim.bankDraws)) sim.bankDraws = [];
    if (!f.draw) { f.draw = { t: sim.elapsedReal, kind: 'nofly', amount: 0 }; sim.bankDraws.push(f.draw); }
    f.draw.amount += d * 100;
  }
}

// Dollars (not points) -> "$1,234,000".
export function fmtDollars(d) {
  const n = Math.round(Number(d) || 0);
  return (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US');
}
export function fmtMoney(pts, signed = false) {
  const d = Math.round((Number(pts) || 0) * 100);
  const s = '$' + Math.abs(d).toLocaleString('en-US');
  return d < 0 ? '-' + s : (signed ? '+' + s : s);
}

export function canScore() {
  return sim.phase === 'LIVE';
}

export function awardScore(pts, meta) {
  const settling = Boolean(sim.supplySettling || (meta && meta.settle));
  if (sim.phase !== 'LIVE' && !settling) return 0;
  const n = Number(pts) || 0;
  sim.score += n;
  if (meta && n) {
    if (!Array.isArray(sim.scoreEvents)) sim.scoreEvents = [];
    sim.scoreEvents.push({
      pts: n,
      kind: meta.kind || 'other',
      label: meta.label || '',
      className: meta.className || '',
      gold: !!meta.gold
    });
  }
  return n;
}

export function getRng() {
  if (!sim.rng) sim.rng = makeRng(sim.missionSeed || newMissionSeed());
  return sim.rng;
}

// Extrapolate an object's last sim step toward the render time (renderAlpha = leftover/STEP).
export function renderPos(o) {
  const a = sim.renderAlpha || 0;
  if (!o || o._px == null || a === 0) return { x: o.x, y: o.y, z: o.z };
  return {
    x: o.x + (o.x - o._px) * a,
    y: o.y + (o.y - o._py) * a,
    z: o.z + (o.z - o._pz) * a
  };
}

export function resetCampaign() {
  prefs.campaignLevel = 0;
  prefs.campaignUnlocked = 0;
  prefs.campaignCleared = -1;
  prefs.regionId = START_REGION;
  prefs.regionsUnlocked = CAMPAIGN_REGIONS.slice();
  prefs.regionProgress = { [START_REGION]: { level: 0, unlocked: 0, cleared: -1 } };
  prefs.waveVer = WAVE_VER;
  savePrefs();
  try { localStorage.removeItem(BANK_KEY); localStorage.removeItem('nightShift.tech.v1'); localStorage.removeItem('nightShift.tech.v2'); } catch (_) { /* private mode */ }
  try { localStorage.removeItem(BANK_SNAP_KEY); localStorage.removeItem(MISSION_BEST_KEY); } catch (_) { }
  setBankroll(0);
}
