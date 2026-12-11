// Nevada mission that fields the factory-stock asset. Persistence + config effects.
import { getBankroll, setBankroll, fmtDollars, campaignCleared, prefs } from './state.js';
import { CANNON, ASSET, GH, PRED, PAYOFF, AIRSPACE, RETRIEVAL, LURE, TEAM, RADAR, ARV, DISINFO, viralRatio, SPIN_STEP } from './config.js';
import { NIGHTS } from './campaign.js';

export const TECH_KEY = 'nightShift.tech.v2';
const TECH_KEY_V1 = 'nightShift.tech.v1';
const REFUND_KEY = 'nightShift.tech.v2.refund'; // one-time migration note (dollars refunded)
export const MAX_LEVEL = 3;

// Level price steps: II ~2.2x, III ~4.5x of level I.
const STEP = [1, 2.2, 4.5];
const ROMAN = ['I', 'II', 'III'];
export const roman = (n) => ROMAN[n - 1] || '';

const pct = (m) => Math.round(Math.abs(1 - m) * 100) + '%';
function spinViralFactor(l) {
  const b = base ? base.viralOfPayoff : PAYOFF.viralOfPayoff;
  return viralRatio(b * Math.pow(SPIN_STEP, l)) / viralRatio(b);
}

// asset: key in the Nevada mission `unlock` lists (null = Global Hawk / Ops, gated on Mission 1).
export const TECH_GROUPS = [
  { id: 'gh', name: 'GLOBAL HAWK', asset: null, blurb: 'Unarmed RQ-4 at ~60,000 ft: recorder and Ku-band downlink.' },
  { id: 'pred', name: 'MQ-1 PREDATOR', asset: 'pred', blurb: 'Two Hellfires at ~25,000 ft: rearm, designator, missile.' },
  { id: 'team', name: 'GROUND TEAM', asset: 'team', blurb: 'Recovery crews, trucks and paperwork.' },
  { id: 'ops', name: 'OPS', asset: null, blurb: 'Payoffs, media blackouts and damage control.' },
  { id: 'cannon', name: 'CANNON', asset: 'cannon', blurb: 'Perimeter guns: traverse, reload, accuracy.' },
  { id: 'lure', name: 'P3 BEACON', asset: 'lure', blurb: 'Pull range, hold time and lock-on.' },
  { id: 'roadblock', name: 'ROADBLOCK', asset: 'roadblock', blurb: 'Cordons and cheaper permits.' },
  { id: 'jammer', name: 'EW JAMMER', asset: 'jammer', blurb: 'Faster recharge, fewer airline incidents.' },
  { id: 'radar', name: 'RADAR', asset: 'radar', blurb: 'Faster ident cycle, sturdier shelters.' },
  { id: 'sam', name: 'SAM', asset: 'sam', blurb: 'Reload and missile flight time.' },
  { id: 'disinfo', name: 'DISINFO', asset: 'disinfo', blurb: 'Cheaper squads with a wider reach.' },
  { id: 'arv', name: 'ARV', asset: 'arv', blurb: 'Sensor reach and beam calibration.' },
];

// price = level I dollars. fx(level) -> short effect text for that level (0 = factory stock).
// req (capstones only): [[upgradeId, level], ...]; capstones have max 1.
export const TECH_UPGRADES = [
  // GLOBAL HAWK
  { id: 'gh_bank', group: 'gh', code: 'DR-01', name: 'Solid-State Recorder', price: 400000,
    desc: 'A bigger onboard recorder for full-rate EO/IR and SAR. Same classification stamp.',
    fx: (l) => l ? `Recorder capacity +${Math.round((Math.pow(1.25, l) - 1) * 100)}%` : 'Factory recorder' },
  { id: 'gh_off', group: 'gh', code: 'DR-02', name: 'Wideband Ku-Band Downlink', price: 400000,
    desc: 'A wider SATCOM channel plus a line-of-sight dish at the DUMB, so the recorder dumps faster.',
    fx: (l) => l ? `DUMB offload time -${pct(Math.pow(0.75, l))}` : 'Factory offload time' },
  { id: 'gh_overwatch', group: 'gh', code: 'DR-09', name: 'Persistent Overwatch', price: 3500000, max: 1,
    req: [['gh_bank', 3], ['gh_off', 3]],
    desc: 'Capstone. Extra crews and a second ground station keep the orbit up around the clock, billed hourly.',
    fx: (l) => l ? 'Capacity +25% more, offload x0.6, MQ-1 rearm x0.6' : 'Not fielded' },
  { id: 'pr_rearm', group: 'pred', code: 'DR-03', name: 'Hot-Pit Rearm', price: 350000,
    desc: 'Ground crews practice on a mock airframe behind the motor pool.',
    fx: (l) => l ? `Rearm time -${pct(Math.pow(0.75, l))}` : 'Factory rearm time' },
  { id: 'pr_rail', group: 'pred', code: 'DR-08', name: 'Laser Designator Upgrade', price: 650000,
    desc: 'A stronger, steadier laser in the targeting turret. The wings still only hold two Hellfires.',
    fx: (l) => l ? `Strike range +${15 * l}%, Hellfire hit +${3 * l} pts` : 'Factory designator (2 Hellfires per sortie)' },
  { id: 'pr_hf', group: 'pred', code: 'DR-06', name: 'Multi-Purpose Hellfire', price: 500000,
    desc: 'The newer multi-purpose variant: selectable blast effects, better against crossing targets. Air use still needs a signed waiver.',
    fx: (l) => l ? `AG strikes on crash / landing sites; air-to-air hit +${5 * l} pts (+${7 * l} vs crimson)` : 'Air-to-air only, factory missile' },
  // GROUND TEAM
  { id: 'tm_kits', group: 'team', code: 'OP-02', name: 'Rapid Recovery Kits', price: 350000,
    desc: 'Tarps, straps and a stack of pre-signed non-disclosure forms.',
    fx: (l) => l ? `Secure time -${pct(Math.pow(0.8, l))}` : 'Factory secure time' },
  { id: 'tm_trucks', group: 'team', code: 'OP-05', name: 'Heavy-Lift Trucks', price: 300000,
    desc: 'Painted to look like agricultural equipment. Faster than agricultural equipment.',
    fx: (l) => l ? `Road and off-road speed +${15 * l}%` : 'Factory speed' },
  // OPS
  { id: 'op_pay', group: 'ops', code: 'OP-01', name: 'Licensing Shell Company', price: 400000,
    desc: 'Pays witnesses through a firm that sells novelty mugs.',
    fx: (l) => l ? `Payoff costs -${pct(Math.pow(0.88, l))}` : 'Full payoff price' },
  { id: 'op_black', group: 'ops', code: 'OP-03', name: 'Friendly Carrier', price: 400000,
    unlockNight: 10,
    desc: 'A telecom executive who owes the program a favor.',
    fx: (l) => l ? `Media blackout cost -${pct(Math.pow(0.75, l))}, cooldown -${pct(Math.pow(0.85, l))}` : 'Factory blackout terms' },
  { id: 'op_spin', group: 'ops', code: 'OP-04', name: 'Media Retainers', price: 450000,
    desc: 'Three editors on monthly stipends and no questions.',
    fx: (l) => l ? `Viral penalties -${pct(spinViralFactor(l))}` : 'Full viral penalty' },
  { id: 'op_liaison', group: 'ops', code: 'OP-06', name: 'Deep State Liaison', price: 3500000, max: 1,
    req: [['op_pay', 3], ['op_spin', 3]],
    desc: 'Capstone. A single phone number that fixes most problems.',
    fx: (l) => l ? 'Payoff costs -20% more, viral penalties x0.8' : 'Not on speed dial' },
  // CANNON
  { id: 'cn_servo', group: 'cannon', code: 'CN-01', name: 'Servo Upgrade', price: 400000,
    desc: 'Heavier actuators, ordered under a line item labelled lawn equipment.',
    fx: (l) => l ? `Traverse +${Math.round((Math.pow(1.35, l) - 1) * 100)}%, lock-on dwell -${pct(Math.pow(0.85, l))}` : 'Factory traverse and dwell' },
  { id: 'cn_load', group: 'cannon', code: 'CN-02', name: 'Autoloader', price: 450000,
    desc: 'Replaces the crew member who used to hand-feed the breech.',
    fx: (l) => l ? `Reload -${pct(Math.pow(0.8, l))}, +${2 * l} rounds per cannon` : 'Factory reload and magazine' },
  { id: 'cn_fcs', group: 'cannon', code: 'CN-04', name: 'Fire-Control Computer', price: 650000,
    desc: 'Runs on a 1987 ballistics table and a very patient intern.',
    fx: (l) => l ? `Hit chance +${6 * l} pts (all tiers)` : 'Factory accuracy' },
  { id: 'cn_laser', group: 'cannon', code: 'CN-07', name: 'Directed-Energy Lance', price: 4500000, max: 1,
    req: [['cn_fcs', 3], ['cn_load', 3]],
    desc: 'Capstone. Silent, and expensive to explain on a budget form.',
    fx: (l) => l ? 'Every shot hits, dwell 0.35 s, reload x0.6' : 'Not fielded' },
  // P3 BEACON
  { id: 'lu_pull', group: 'lure', code: 'P3-01', name: 'Wideband Emitter', price: 300000,
    desc: 'Broadcasts on frequencies the regulators forgot to name.',
    fx: (l) => l ? `Pull radius +${12 * l}%` : 'Factory pull radius' },
  { id: 'lu_cell', group: 'lure', code: 'P3-02', name: 'Extended Cell', price: 300000,
    desc: 'A bigger battery and a sticker that says do not lick.',
    fx: (l) => l ? `Beacon drains ${pct(Math.pow(0.8, l))} slower (longer hold)` : 'Factory drain' },
  { id: 'lu_hook', group: 'lure', code: 'P3-03', name: 'Harmonic Hook', price: 300000,
    desc: 'Plays the one note every saucer finds irresistible.',
    fx: (l) => l ? `Capture chance +${20 * l}% (crimson still immune)` : 'Factory capture chance' },
  // ROADBLOCK
  { id: 'rb_cordon', group: 'roadblock', code: 'RB-01', name: 'Wider Cordon', price: 300000,
    desc: 'More cones. Much more cones.',
    fx: (l) => l ? `Traffic cut radius +${25 * l}%, incident cover radius +${15 * l}%` : 'Factory cordon' },
  { id: 'rb_permit', group: 'roadblock', code: 'RB-02', name: 'Pre-Signed Permits', price: 300000,
    desc: 'Road work orders, signed in advance, dated later.',
    fx: (l) => l ? `Mid-shift roadblock price -${pct(Math.pow(0.8, l))}` : 'Factory price' },
  // EW JAMMER
  { id: 'ew_cap', group: 'jammer', code: 'EW-01', name: 'Supercapacitor Bank', price: 450000,
    desc: 'Stores enough charge to dim the lights in two counties.',
    fx: (l) => l ? `Burst cooldown -${pct(Math.pow(0.85, l))}` : 'Factory cooldown' },
  { id: 'ew_notch', group: 'jammer', code: 'EW-02', name: 'Notch Filter', price: 350000,
    desc: 'Skips the frequencies airliners are fond of. Mostly.',
    fx: (l) => l ? `Airliner hit chance in a burst -${pct(Math.pow(0.7, l))}` : 'Factory filter' },
  // RADAR
  { id: 'rd_proc', group: 'radar', code: 'RD-01', name: 'Track Processor', price: 350000,
    desc: 'A second computer that argues with the first one, faster.',
    fx: (l) => l ? `Single-track ident cycle -${pct(Math.pow(0.8, l))}` : 'Factory ident cycle' },
  { id: 'rd_hard', group: 'radar', code: 'RD-02', name: 'Hardened Shelter', price: 300000,
    desc: 'Sandbags, rebar and a laminated sign that says please no.',
    fx: (l) => `${RADAR_BASE_HP() + l} HP per station` },
  // SAM
  { id: 'sm_reload', group: 'sam', code: 'SM-01', name: 'Rapid Reload Rails', price: 450000,
    desc: 'The crew finally found the manual.',
    fx: (l) => l ? `Reload -${pct(Math.pow(0.82, l))}` : 'Factory reload' },
  { id: 'sm_motor', group: 'sam', code: 'SM-02', name: 'Boost Motor', price: 350000,
    desc: 'More rocket per rocket.',
    fx: (l) => l ? `Missile flight time -${pct(Math.pow(0.8, l))}` : 'Factory flight time' },
  // DISINFO
  { id: 'di_bots', group: 'disinfo', code: 'DI-01', name: 'Bot Farm Discount', price: 300000,
    desc: 'Bulk pricing on accounts that all love the same weather balloon.',
    fx: (l) => l ? `Squad price -${pct(Math.pow(0.8, l))}` : 'Factory price' },
  { id: 'di_reach', group: 'disinfo', code: 'DI-02', name: 'Regional Reach', price: 350000,
    desc: 'Same talking points, more zip codes.',
    fx: (l) => l ? `Town cover +${8 * l} radius` : 'Factory cover radius' },
  // ARV
  { id: 'arv_scan', group: 'arv', code: 'AR-01', name: 'Wide-Aperture Sensor', price: 600000,
    desc: 'Reverse-engineered from something that was very rude about it.',
    fx: (l) => l ? `Scan radius +${15 * l}%` : 'Factory scan radius' },
  { id: 'arv_beam', group: 'arv', code: 'AR-02', name: 'Beam Calibration', price: 600000,
    desc: 'Pointing the beam at the target, now on purpose.',
    fx: (l) => l ? `Hit chance +${6 * l} pts, fires ${pct(Math.pow(0.9, l))} faster` : 'Factory beam' },
];

// v1 node -> [new upgrade, level] for hasTech() callers and the v1 refund table (dollars).
const V1_MAP = {
  can_trav1: ['cn_servo', 1], can_trav2: ['cn_servo', 2], can_reload1: ['cn_load', 1], can_reload2: ['cn_load', 2],
  can_acc1: ['cn_fcs', 1], can_acc2: ['cn_fcs', 2], can_laser: ['cn_laser', 1],
  dr_bank1: ['gh_bank', 1], dr_bank2: ['gh_bank', 2], dr_off1: ['gh_off', 1], dr_off2: ['gh_off', 2],
  dr_rearm1: ['pr_rearm', 1], dr_hfaa: ['pr_hf', 1], dr_hfag: ['pr_hf', 1], dr_rail: ['pr_rail', 1],
  dr_overwatch: ['gh_overwatch', 1],
  ops_pay1: ['op_pay', 1], ops_pay2: ['op_pay', 2], ops_team1: ['tm_kits', 1], ops_team2: ['tm_kits', 2],
  ops_black1: ['op_black', 1], ops_liaison: ['op_liaison', 1],
};
const V1_COST = {
  can_trav1: 600000, can_reload1: 750000, can_trav2: 1200000, can_acc1: 1400000, can_reload2: 1500000,
  can_acc2: 2600000, can_laser: 5200000, dr_bank1: 500000, dr_off1: 650000, dr_rearm1: 700000,
  dr_bank2: 1300000, dr_off2: 1400000, dr_hfaa: 1600000, dr_hfag: 1800000, dr_rail: 2800000,
  dr_overwatch: 4500000, ops_pay1: 600000, ops_team1: 700000, ops_black1: 1100000, ops_pay2: 1500000,
  ops_team2: 1600000, ops_liaison: 4800000,
};

const levels = {};
export const upgradeById = (id) => TECH_UPGRADES.find((u) => u.id === id);
export const groupById = (id) => TECH_GROUPS.find((g) => g.id === id);
export const maxLevelOf = (u) => u.max || MAX_LEVEL;
export const techLevel = (id) => levels[id] | 0;

// Gate = index of the first Nevada mission whose unlock list contains the asset (GH / Ops: Mission 1).
export function groupGateIndex(gid) {
  const g = groupById(gid);
  if (!g || !g.asset) return 0;
  const i = NIGHTS.findIndex((n) => (n.unlock || []).includes(g.asset));
  return i < 0 ? 0 : i;
}
export const groupUnlocked = (gid) => campaignCleared() >= groupGateIndex(gid);
export function groupLockText(gid) {
  const g = groupById(gid);
  return `Complete Night ${groupGateIndex(gid) + 1} to field-test the factory-stock ${g ? g.name : 'asset'}`;
}
// Group names whose gate is mission index idx (debrief "NOW AVAILABLE" line).
export function groupsUnlockedBy(idx) {
  return TECH_GROUPS.filter((g) => groupGateIndex(g.id) === idx).map((g) => g.name);
}

export function priceFor(id, level) {
  const u = upgradeById(id);
  if (!u || level < 1 || level > maxLevelOf(u)) return 0;
  return Math.round(u.price * STEP[level - 1] / 10000) * 10000;
}
export const nextPrice = (id) => priceFor(id, techLevel(id) + 1);

function reqsMet(u) {
  return !u.req || u.req.every(([r, l]) => techLevel(r) >= l);
}

export function upgradeNightLocked(id) {
  const u = upgradeById(id);
  if (!u || typeof u.unlockNight !== 'number') return false;
  if (techLevel(id) > 0) return false;
  // campaignCleared is the highest cleared mission INDEX (-1 none), so Night 9 cleared is 8.
  const idx = u.unlockNight - 1;
  const cleared = campaignCleared();
  const lvl = (prefs && prefs.campaignLevel) || 0;
  return cleared < idx - 1 && lvl < idx;
}

// 'maxed' | 'locked' (mission gate) | 'req' (capstone lines) | 'poor' | 'available'
export function upgradeStatus(id) {
  const u = upgradeById(id);
  if (!u) return 'locked';
  if (techLevel(id) >= maxLevelOf(u)) return 'maxed';
  if (!groupUnlocked(u.group)) return 'locked';
  if (upgradeNightLocked(id)) return 'locked';
  if (!reqsMet(u)) return 'req';
  if (getBankroll() < nextPrice(id)) return 'poor';
  return 'available';
}

export function upgradeReason(id) {
  const u = upgradeById(id);
  if (!u) return '';
  const st = upgradeStatus(id);
  if (st === 'maxed') return 'MAXED';
  if (st === 'locked') {
    if (upgradeNightLocked(id)) return `Unlocks Night ${u.unlockNight}`;
    return groupLockText(u.group);
  }
  if (st === 'req') return 'Requires ' + u.req.map(([r, l]) => `${upgradeById(r).name} ${roman(l)}`).join(' + ');
  if (st === 'poor') return 'Need ' + fmtDollars(nextPrice(id) - getBankroll()) + ' more';
  return '';
}

export function buyUpgrade(id) {
  const u = upgradeById(id);
  if (!u) return { ok: false, reason: 'Unknown upgrade' };
  if (upgradeStatus(id) !== 'available') return { ok: false, reason: upgradeReason(id) || 'Unavailable' };
  setBankroll(getBankroll() - nextPrice(id));
  levels[id] = techLevel(id) + 1;
  saveTech();
  applyTech();
  return { ok: true, reason: '', level: levels[id] };
}

// Compatibility: old v1 node ids map to the upgrade level that grants the same ability.
export function hasTech(id) {
  const m = V1_MAP[id];
  if (m) return techLevel(m[0]) >= m[1];
  return techLevel(id) >= 1;
}
export const ownedTech = () => Object.keys(levels).filter((k) => levels[k] > 0);

export function loadTech() {
  for (const k of Object.keys(levels)) delete levels[k];
  try {
    const raw = localStorage.getItem(TECH_KEY);
    const obj = raw ? JSON.parse(raw) : null;
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      for (const [k, v] of Object.entries(obj)) {
        const u = upgradeById(k);
        if (u && Number.isFinite(v)) levels[k] = Math.max(0, Math.min(maxLevelOf(u), v | 0));
      }
    }
  } catch (e) { /* storage unavailable or corrupt */ }
  migrateV1();
  return { ...levels };
}

// One-time v1 migration: refund every v1 purchase to the campaign bank, clear v1, leave a note.
function migrateV1() {
  let arr = null;
  try {
    const raw = localStorage.getItem(TECH_KEY_V1);
    if (raw == null) return;
    arr = JSON.parse(raw);
  } catch (e) { arr = null; }
  let refund = 0;
  if (Array.isArray(arr)) for (const id of new Set(arr)) refund += V1_COST[id] || 0;
  try { localStorage.removeItem(TECH_KEY_V1); } catch (e) { /* ignore */ }
  if (refund > 0) {
    setBankroll(getBankroll() + refund);
    try { localStorage.setItem(REFUND_KEY, String(refund)); } catch (e) { /* ignore */ }
  }
}

// Returns the refunded dollars once (then forgets it), or 0.
export function takeMigrationNote() {
  try {
    const v = Number(localStorage.getItem(REFUND_KEY)) || 0;
    if (v) localStorage.removeItem(REFUND_KEY);
    return v;
  } catch (e) { return 0; }
}

function saveTech() {
  try { localStorage.setItem(TECH_KEY, JSON.stringify(levels)); } catch (e) { /* ignore */ }
}

export function resetTech() {
  for (const k of Object.keys(levels)) delete levels[k];
  try { localStorage.removeItem(TECH_KEY); } catch (e) { /* ignore */ }
  applyTech();
}

// Base values snapshotted once so applyTech() is idempotent.
let base = null;
function snapshot() {
  base = {
    trav: CANNON.traverseDegPerSec,
    dwell: CANNON.dwell,
    cooldown: CANNON.cooldown,
    hit: { ...CANNON.hitChance },
    ammo: ASSET.cannon.ammo,
    photo: GH.photoCost,
    video: GH.videoCost,
    offload: GH.offload === undefined ? 20 : GH.offload,
    rearm: PRED.rearm === undefined ? 20 : PRED.rearm,
    predHit: PRED.hitChance,
    predCrim: PRED.crimsonHitChance,
    predRange: PRED.range,
    missiles: PRED.missiles,
    costMult: PAYOFF.costMult,
    viralOfPayoff: PAYOFF.viralOfPayoff,
    blackCost: AIRSPACE.blackoutCost,
    blackCd: AIRSPACE.blackoutCooldown,
    secure: { ...RETRIEVAL.secureTime },
    roadSpeed: TEAM.roadSpeed,
    offroadSpeed: TEAM.offroadSpeed,
    lurePull: LURE.attractRadius,
    lureDrain: LURE.energyDrainPerSec,
    lureCap: { ...LURE.captureRate },
    rbCut: ASSET.roadblock.cutRadius,
    rbCover: AIRSPACE.roadblockRadius,
    rbCash: ASSET.roadblock.cash,
    jamCd: ASSET.jammer.cooldown,
    jamAir: AIRSPACE.jammerHitChance,
    radarCycle: RADAR.singleCooldown,
    radarHp: ASSET.radar.hp,
    samReload: ASSET.sam.reload,
    samFlight: ASSET.sam.flight,
    diCash: ASSET.disinfo.cash,
    diPad: ASSET.disinfo.pad,
    diField: DISINFO.fieldRadius,
    arvScan: ARV.scanRadius,
    arvScanM: ARV.missionScanRadius,
    arvHit: ARV.hitChance,
    arvFire: ARV.fireEvery,
  };
}
function RADAR_BASE_HP() { if (!base) snapshot(); return base.radarHp; }

export function applyTech() {
  if (!base) snapshot();
  const L = techLevel;
  const CAP = 0.97;

  // Cannons
  const sv = L('cn_servo'), ld = L('cn_load'), fc = L('cn_fcs');
  CANNON.traverseDegPerSec = base.trav * Math.pow(1.35, sv);
  CANNON.dwell = base.dwell * Math.pow(0.85, sv);
  CANNON.cooldown = base.cooldown * Math.pow(0.8, ld);
  for (const k of Object.keys(base.hit)) CANNON.hitChance[k] = Math.min(CAP, base.hit[k] + 0.06 * fc);
  ASSET.cannon.ammo = base.ammo + 2 * ld;
  if (L('cn_laser')) {
    for (const k of Object.keys(base.hit)) CANNON.hitChance[k] = 1.0;
    CANNON.dwell = 0.35;
    CANNON.cooldown *= 0.6;
  }

  // Global Hawk + MQ-1
  const ow = L('gh_overwatch');
  const cap = Math.pow(1.25, L('gh_bank')) * (ow ? 1.25 : 1);
  GH.photoCost = base.photo / cap;
  GH.videoCost = base.video / cap;
  GH.offload = base.offload * Math.pow(0.75, L('gh_off')) * (ow ? 0.6 : 1);
  PRED.rearm = base.rearm * Math.pow(0.75, L('pr_rearm')) * (ow ? 0.6 : 1);
  const hf = L('pr_hf'), des = L('pr_rail');
  PRED.hitChance = Math.min(CAP, base.predHit + 0.05 * hf + 0.03 * des);
  PRED.crimsonHitChance = Math.min(CAP, base.predCrim + 0.07 * hf + 0.03 * des);
  PRED.range = base.predRange * (1 + 0.15 * des);
  PRED.missiles = base.missiles;

  // Ground team
  const tm = Math.pow(0.8, L('tm_kits'));
  RETRIEVAL.secureTime.intact = base.secure.intact * tm;
  RETRIEVAL.secureTime.wreck = base.secure.wreck * tm;
  const spd = 1 + 0.15 * L('tm_trucks');
  TEAM.roadSpeed = base.roadSpeed * spd;
  TEAM.offroadSpeed = base.offroadSpeed * spd;

  // Ops
  const li = L('op_liaison');
  PAYOFF.costMult = base.costMult * Math.pow(0.88, L('op_pay')) * (li ? 0.8 : 1);
  PAYOFF.viralOfPayoff = base.viralOfPayoff * Math.pow(SPIN_STEP, L('op_spin'));
  AIRSPACE.blackoutCost = Math.round(base.blackCost * Math.pow(0.75, L('op_black')));
  AIRSPACE.blackoutCooldown = base.blackCd * Math.pow(0.85, L('op_black'));

  // P3 beacon
  LURE.attractRadius = base.lurePull * (1 + 0.12 * L('lu_pull'));
  LURE.energyDrainPerSec = base.lureDrain * Math.pow(0.8, L('lu_cell'));
  const hook = 1 + 0.2 * L('lu_hook');
  for (const k of Object.keys(base.lureCap)) LURE.captureRate[k] = Math.min(CAP, base.lureCap[k] * hook);

  // Roadblock
  ASSET.roadblock.cutRadius = base.rbCut * (1 + 0.25 * L('rb_cordon'));
  AIRSPACE.roadblockRadius = base.rbCover * (1 + 0.15 * L('rb_cordon'));
  ASSET.roadblock.cash = Math.round(base.rbCash * Math.pow(0.8, L('rb_permit')));

  // EW jammer (cooldown and airliner collateral only; radius / hull / exposure untouched)
  ASSET.jammer.cooldown = base.jamCd * Math.pow(0.85, L('ew_cap'));
  AIRSPACE.jammerHitChance = base.jamAir * Math.pow(0.7, L('ew_notch'));

  // Radar
  RADAR.singleCooldown = base.radarCycle * Math.pow(0.8, L('rd_proc'));
  ASSET.radar.hp = base.radarHp + L('rd_hard');

  // SAM
  ASSET.sam.reload = base.samReload * Math.pow(0.82, L('sm_reload'));
  ASSET.sam.flight = base.samFlight * Math.pow(0.8, L('sm_motor'));

  // Disinfo
  ASSET.disinfo.cash = Math.round(base.diCash * Math.pow(0.8, L('di_bots')));
  ASSET.disinfo.pad = base.diPad + 8 * L('di_reach');
  DISINFO.fieldRadius = base.diField * (1 + 0.15 * L('di_reach'));

  // ARV
  const sc = 1 + 0.15 * L('arv_scan');
  ARV.scanRadius = base.arvScan * sc;
  ARV.missionScanRadius = base.arvScanM * sc;
  ARV.hitChance = Math.min(CAP, base.arvHit + 0.06 * L('arv_beam'));
  ARV.fireEvery = base.arvFire * Math.pow(0.9, L('arv_beam'));
}

// Snapshot before loading (migration touches the bank only), then apply.
snapshot();
loadTech();
applyTech();
