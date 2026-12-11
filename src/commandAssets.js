import { sim, prefs, awardScore, COVER_KINDS, coverAffordable, spendCover, chargeFunds, fmtDollars } from './state.js';
import { SUPPLY, ASSET, WAVE, SHIFT, LEVEL, RADAR, MONEY, PACK, LOST_GEAR_COST } from './config.js';
import { emit } from './events.js';
const banner = (text, warn, dur) => emit('BANNER', { text, warn, dur });
import { publishCivilianPost, publishEventSighting } from './feed.js';
import { zoneAtPoint, addZoneNoise } from './exposure.js';
import { nightAt } from './campaign.js';
import { isNevadaAO, isIdentified, isGrace } from './scan.js';
import { plannedWaveEdge, plannedWaveAt, pushWaveWarning, pushCombinedWaveWarning } from './intel.js';
import { samMisidentifiedAirliner, downAirliner } from './airspace.js';
import { elapsedAtShiftFrac } from './shiftClock.js';
import { missionWaveSchedule, missionCrimsonSchedule } from './missions.js';
import { arvDown } from './arsenal.js';

let spawnWaveFn = null;
export function setWaveSpawner(fn) { spawnWaveFn = fn; }

let splashFn = null;
export function setSplashFn(fn) { splashFn = fn; }
let fireGuard = null;
export function setFireGuard(fn) { fireGuard = fn; }
const guarded = u => Boolean(fireGuard && isNevadaAO() && fireGuard(u));
export function requestSplash(u, cause) {
  if (splashFn) splashFn(u, cause);
}

function night() { return nightAt(prefs.campaignLevel); }
function level() {
  const n = night();
  return n && typeof n.index === 'number' ? n.index : (prefs.campaignLevel || 0);
}
function isLive() { return sim.phase === 'LIVE'; }

function ensure() {
  const a = sim.assets;
  if (!Array.isArray(a.jammers)) a.jammers = [];
  if (!Array.isArray(a.flares)) a.flares = [];
  if (!Array.isArray(a.roadblocks)) a.roadblocks = [];
  if (!Array.isArray(a.cannons)) a.cannons = [];
  if (!Array.isArray(a.lures)) a.lures = [];
  if (!Array.isArray(a.sams)) a.sams = [];
  if (!Array.isArray(a.radars)) a.radars = [];
  if (!Array.isArray(a.disinfo)) a.disinfo = [];
  if (!Array.isArray(a.arvs)) a.arvs = [];
  if (!Array.isArray(a.teams)) a.teams = a.team ? [a.team] : [];
  if (typeof sim.supplySpent !== 'number') sim.supplySpent = 0;
  if (typeof sim.abductions !== 'number') sim.abductions = 0;
  if (!sim.waveState || !Array.isArray(sim.waveState.fired)) sim.waveState = { fired: [] };
}

// ---------------------------------------------------------------------------
// Supply
// ---------------------------------------------------------------------------
export function nightAllotment() {
  if (!isNevadaAO()) return 0;
  return (SUPPLY.budget[level()] || 0) + (sim.supplyBonus || 0);
}
export function nightCap() {
  if (!isNevadaAO()) return Infinity;
  const a = nightAllotment();
  const c = SUPPLY.cap ? SUPPLY.cap[level()] : a;
  return typeof c === 'number' ? c + (sim.supplyBonus || 0) : a;
}
export function nightSupply() { return nightAllotment(); }
export function spentSupply() { ensure(); return sim.supplySpent; }
export function remainingSupply() {
  if (!isNevadaAO()) return Infinity;
  return nightCap() - spentSupply();
}
export function allotmentLeft() {
  if (!isNevadaAO()) return 0;
  return Math.max(0, nightAllotment() - spentSupply());
}
export function overdraftUsed() {
  if (!isNevadaAO()) return 0;
  return Math.max(0, spentSupply() - nightAllotment());
}
// Funds then the campaign bank (chargeFunds). The banner replaces the "... DESTROYED" banner.
export const LOST_GEAR_NAME = { gh: 'GLOBAL HAWK', mq1: 'MQ-1 PREDATOR', cannon: 'CANNON', sam: 'SAM SITE', jammer: 'EW JAMMER', radar: 'RADAR', arv: 'ARV', team: 'GROUND TEAM' };
export function bookLostGear(type, ref, id = null, quiet = false) {
  if (!isNevadaAO() || sim.phase !== 'LIVE' || !ref || typeof ref !== 'object') return 0;
  if (!sim.lostGearSeen) sim.lostGearSeen = new WeakSet();
  if (sim.lostGearSeen.has(ref)) return 0;
  sim.lostGearSeen.add(ref);
  const dollars = Math.max(0, Math.round(Number(LOST_GEAR_COST[type]) || 0));
  const name = LOST_GEAR_NAME[type] || String(type).toUpperCase();
  if (!Array.isArray(sim.lostGear)) sim.lostGear = [];
  sim.lostGear.push({ type, id: id ?? ref.id ?? null, cost: dollars, at: Math.round((sim.elapsedReal || 0) * 10) / 10 });
  if (!dollars) return 0;
  const r = chargeFunds('lostgear', dollars / (MONEY.perPoint || 100), { kind: 'lostgear', label: `LOST GEAR — ${name}`, className: type });
  if (!quiet) banner(`${name} LOST — REPLACEMENT ${fmtDollars(dollars)} CHARGED${r.draw > 0 ? ' (BANK)' : ''}`, true, 3);
  return dollars;
}

export function placementCost(kind, live) {
  const base = ASSET[kind] ? ASSET[kind].cost : 0;
  return base + (live ? SUPPLY.liveSurcharge : 0);
}
export function cashCost(kind, live) { return live && ASSET[kind] && ASSET[kind].cash ? ASSET[kind].cash : 0; }
const creditLine = () => (MONEY && MONEY.creditLine) || 0;
function fundsOk(c, kind) {
  if (COVER_KINDS.has(kind)) return coverAffordable(c, creditLine());
  return (sim.score || 0) - c >= -creditLine();
}
export function canAfford(kind, live) {
  if (!isNevadaAO()) return true;
  if (cashCost(kind, live)) return fundsOk(cashCost(kind, live), kind);
  return remainingSupply() >= placementCost(kind, live);
}
export function chargeSupply(kind, live) {
  if (!isNevadaAO()) return true;
  ensure();
  const cash = cashCost(kind, live);
  if (cash) {
    if (!fundsOk(cash, kind)) { banner('INSUFFICIENT PROGRAM FUNDS', true, 2); return false; }
    const meta = { kind: 'spend', label: `${kind.toUpperCase()} PURCHASE`, className: 'MID-SHIFT' };
    if (COVER_KINDS.has(kind)) {
      const r = spendCover(kind, cash, meta, creditLine());
      if (r.draw > 0) emit('BANK_DRAW', { kind, amount: r.draw });
      return r.ok;
    }
    awardScore(-cash, meta);
    return true;
  }
  const c = placementCost(kind, live);
  if (remainingSupply() < c) return false;
  const before = sim.supplySpent;
  const allot = nightAllotment();
  sim.supplySpent += c;
  if (before <= allot && sim.supplySpent > allot) {
    banner('OVERDRAFT — OFF THE BOOKS', true, 2.2);
  }
  if (sim.phase === 'PRE_SHIFT') {
    if (!supplySpentSent) { supplySpentSent = true; emit('SUPPLY_SPENT', { spent: sim.supplySpent, budget: allot }); }
    if (!supplyLowSent && sim.supplySpent >= allot) { supplyLowSent = true; emit('SUPPLY_LOW', { spent: sim.supplySpent, budget: allot }); }
  }
  return true;
}
let supplySpentSent = false, supplyLowSent = false;
// Convenience for main.js before existing place* calls.
export function tryCharge(kind) {
  return chargeSupply(kind, isLive());
}
export function unlockedKinds() {
  if (!isNevadaAO()) return ['lure', 'cannon', 'team'];
  const n = night();
  return n && Array.isArray(n.unlock) ? n.unlock.slice() : [];
}
function placedCount(kind) {
  ensure();
  const a = sim.assets;
  if (kind === 'jammer') return a.jammers.length;
  if (kind === 'flares') return a.flares.filter(f => !f.spent).length;
  if (kind === 'roadblock') return a.roadblocks.filter(b => !b.broken).length;
  if (kind === 'cannon') return a.cannons.length;
  if (kind === 'lure') return a.lures.length;
  if (kind === 'sam') return a.sams.length;
  if (kind === 'radar') return a.radars.length;
  if (kind === 'disinfo') return a.disinfo.length;
  if (kind === 'arv') return a.arvs.filter(v => v.state !== 'falling').length;
  if (kind === 'team') return a.teams.length;
  return a[kind] ? 1 : 0;
}
export function canPlaceKind(kind) {
  const cfg = ASSET[kind];
  if (!cfg) return false;
  if (!isNevadaAO()) return (kind === 'lure' || kind === 'cannon' || kind === 'team') && (!cfg.max || placedCount(kind) < cfg.max);
  if (!unlockedKinds().includes(kind)) return false;
  if (isLive() && cfg.live === false) return false;
  if (!cfg.unique && placedCount(kind) >= cfg.max) return false;
  // Unique assets may be replaced (re-charged), so only afford is checked.
  return canAfford(kind, isLive());
}

// ---------------------------------------------------------------------------
// Placement
// ---------------------------------------------------------------------------
export function placeJammer(x, z) {
  ensure();
  if (!canPlaceKind('jammer')) return null;
  if (!chargeSupply('jammer', isLive())) return null;
  const j = { x, z, offlineUntil: 0, lastFeedAt: -999, placedAt: sim.elapsedReal, hp: 4, lastHitAt: null };
  sim.assets.jammers.push(j);
  return j;
}

export function placeSam(x, z) {
  ensure();
  if (!canPlaceKind('sam')) return null;
  if (!chargeSupply('sam', isLive())) return null;
  const s = { x, z, cooldown: 0, shots: 0, missile: null, offlineUntil: 0, placedAt: sim.elapsedReal };
  sim.assets.sams.push(s);
  return s;
}

export function placeFlares(x, z) {
  ensure();
  if (!canPlaceKind('flares')) return null;
  if (!chargeSupply('flares', isLive())) return null;
  const f = {
    x, z,
    armed: true,
    active: false,
    spent: false,
    t: ASSET.flares.duration,
    announced: false
  };
  if (isLive()) igniteFlare(f);
  sim.assets.flares.push(f);
  return f;
}

function nearestRoad(x, z, trafficOnly = false) {
  let best = null;
  let bestD = Infinity;
  for (const road of LEVEL.roads || []) {
    if (trafficOnly && !road.traffic) continue;
    const pts = road.points || road.pts || road.path;
    if (!Array.isArray(pts) || pts.length < 2) continue;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const ax = a.x, az = a.z, bx = b.x, bz = b.z;
      const dx = bx - ax, dz = bz - az;
      const len2 = dx * dx + dz * dz || 1;
      let t = ((x - ax) * dx + (z - az) * dz) / len2;
      t = Math.max(0, Math.min(1, t));
      const px = ax + dx * t, pz = az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestD) { bestD = d; best = { road, x: px, z: pz, d }; }
    }
  }
  return best;
}

export function placeRoadblock(x, z) {
  ensure();
  if (!canPlaceKind('roadblock')) return null;
  const th = nearestRoad(x, z, true);
  const hit = (th && th.d <= ASSET.roadblock.snap) ? th : nearestRoad(x, z);
  if (!hit || hit.d > ASSET.roadblock.snap) return null;
  if (!chargeSupply('roadblock', isLive())) return null;
  const block = {
    x: hit.x, z: hit.z,
    roadId: hit.road.id,
    label: hit.road.label || hit.road.id,
    broken: false,
    posted: false
  };
  sim.assets.roadblocks.push(block);
  if (isLive()) { block.posted = true; feedRoadblock(block); }
  return block;
}

// ---------------------------------------------------------------------------
// Flares
// ---------------------------------------------------------------------------
function igniteFlare(f) {
  f.active = true;
  f.armed = false;
  f.t = ASSET.flares.duration;
  if (!f.announced) {
    f.announced = true;
    const zone = zoneAtPoint ? zoneAtPoint(f.x, f.z) : null;
    publishEventSighting({ kind: 'cannon', source: 'flares', x: f.x, z: f.z, force: true });
    if (zone) {
      publishCivilianPost({
        source: 'flares', kind: 'cannon',
        place: zone.place || zone.name || 'the basin',
        zoneId: zone.id, x: f.x, z: f.z,
        text: `Military flares over ${zone.place || zone.name || 'the road'} again. Totally normal. Totally scheduled. Go back to bed.`,
        penaltyMult: 0.2, force: true
      });
    }
  }
}

function updateFlares(dt) {
  const list = sim.assets.flares;
  for (const f of list) {
    if (f.spent) continue;
    if (f.armed && isLive()) igniteFlare(f);
    if (!f.active) continue;
    f.t -= dt;
    if (f.t <= 0) { f.active = false; f.spent = true; continue; }
    for (const u of sim.uaps) {
      if (u.tierKey !== 'crimson') continue;
      if (u.paintedHostile && u.hostileAt != null && sim.elapsedReal < u.hostileAt) continue;
      if (Math.hypot(u.x - f.x, u.z - f.z) <= ASSET.flares.pull) u.flareBait = { x: f.x, z: f.z };
    }
  }
  // Drop stale bait pointers.
  for (const u of sim.uaps) {
    if (!u.flareBait) continue;
    const live = list.some(f => f.active && f.x === u.flareBait.x && f.z === u.flareBait.z);
    if (!live) u.flareBait = null;
  }
  // Prune husks.
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].spent && list.length > ASSET.flares.max * 2) list.splice(i, 1);
  }
}

// ---------------------------------------------------------------------------
// SAMs
// ---------------------------------------------------------------------------
function samReady(s) { return sim.elapsedReal >= (s.offlineUntil || 0); }

// and also fires on UNKNOWN contacts it tracks (which may turn out to be harmless).
function samTargetable(u) {
  if (!u || u.decoy || u.gift) return false;
  if (u.eventFleet) return false;
  if (!(u.mode === 'flight' || u.mode === 'lured' || u.mode === 'hover')) return false;
  if (!isIdentified(u)) return true;
  if (u.tierKey !== 'crimson') return false;
  if (isGrace(u)) return false;
  return true;
}

function samFeed(s) {
  const loc = placeNear(s.x, s.z);
  publishCivilianPost({
    source: 'sam', kind: 'cannon',
    place: (loc && loc.place) || 'the basin',
    zoneId: loc && loc.zoneId, road: loc && loc.road, x: s.x, z: s.z,
    text: `Military flares over ${(loc && loc.place) || 'the desert'}, streaking UP from the ground. Flares do not do that. Nobody will confirm anything.`,
    penaltyMult: 0.3, force: true
  });
}

export function updateSams(dt) {
  if (!isNevadaAO() || !isLive()) return;
  ensure();
  for (const s of sim.assets.sams) {
    s.cooldown = Math.max(0, (s.cooldown || 0) - dt);
    const m = s.missile;
    if (m && m.airlinerId != null) {
      const jet = (sim.exposure.airliners || []).find(a => a.id === m.airlinerId);
      if (jet) { m.tx = jet.x; m.tz = jet.z; m.ty = jet.y || 0; }
      m.t += dt;
      const k = Math.min(1, m.t / m.dur);
      m.x = s.x + (m.tx - s.x) * k;
      m.z = s.z + (m.tz - s.z) * k;
      m.y = (m.ty || 0) * k + Math.sin(k * Math.PI) * 12;
      if (m.t >= m.dur) {
        s.missile = null;
        if (jet) downAirliner(jet, 'sam');
      }
      continue;
    }
    if (m) {
      const tgt = sim.uaps.find(u => u.id === m.targetId);
      if (tgt && tgt.mode !== 'falling') { m.tx = tgt.x; m.tz = tgt.z; m.ty = tgt.y || 0; }
      m.t += dt;
      const k = Math.min(1, m.t / m.dur);
      m.x = s.x + (m.tx - s.x) * k;
      m.z = s.z + (m.tz - s.z) * k;
      const y0 = 0;
      m.y = y0 + ((m.ty || 0) - y0) * k + Math.sin(k * Math.PI) * 12;
      if (m.t >= m.dur) {
        s.missile = null;
        if (tgt && tgt.mode !== 'falling' && guarded(tgt)) {
          banner('SAM ABORTED — IMPACT WOULD HIT A TOWN', false, 2.5);
        } else if (tgt && tgt.mode !== 'falling') {
          banner('SAM SPLASH', false, 2.5);
          samFeed(s);
          requestSplash(tgt, 'sam');
          emit('SAM_SPLASH', { sam: s, target: tgt });
        }
      }
      continue;
    }
    if (!samReady(s) || s.cooldown > 0) continue;
    const r = ASSET.sam.radius * clusterFactor(s.x, s.z, s);
    let target = null;
    let td = Infinity;
    for (const u of sim.uaps) {
      if (!samTargetable(u) || guarded(u)) continue;
      // Identified hostiles take priority over unknown passive-radar tracks.
      const d = Math.hypot(u.x - s.x, u.z - s.z) + (isIdentified(u) ? 0 : 1000);
      if (d - (isIdentified(u) ? 0 : 1000) <= r && d < td) { td = d; target = u; }
    }
    if (!target) continue;
    const jet = samMisidentifiedAirliner(s, r, target);
    if (jet) {
      banner('SAM PASSIVE TRACK — IFF SQUAWK GARBLED, ENGAGING UNKNOWN', true, 3);
      s.shots = (s.shots || 0) + 1;
      s.cooldown = ASSET.sam.reload;
      s.missile = { x: s.x, z: s.z, y: 0, tx: jet.x, tz: jet.z, ty: jet.y || 0, t: 0, dur: ASSET.sam.flight, targetId: null, airlinerId: jet.id, misidOf: target.id };
      emit('SAM_LAUNCH', { sam: s, target: jet, airliner: true });
      continue;
    }
    if (!isIdentified(target)) banner('SAM PASSIVE TRACK — ENGAGING UNKNOWN CONTACT', true, 2.5);
    s.shots = (s.shots || 0) + 1;
    s.cooldown = ASSET.sam.reload * (radarCoversPoint(s.x, s.z) ? RADAR.cueSamReloadMult : 1);
    s.missile = {
      x: s.x, z: s.z, y: 0,
      tx: target.x, tz: target.z, ty: target.y || 0,
      t: 0, dur: ASSET.sam.flight, targetId: target.id
    };
    emit('SAM_LAUNCH', { sam: s, target });
  }
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
export function radarCoversPoint(x, z) {
  for (const r of (sim.assets.radars || [])) {
    if (r.destroyed || sim.elapsedReal < (r.disabledUntil || 0)) continue;
    if (Math.hypot(x - r.x, z - r.z) <= ASSET.radar.radius) return true;
  }
  return false;
}

function jamActive(j) { return sim.elapsedReal >= (j.offlineUntil || 0); }

function placedPoints(exclude) {
  ensure();
  const a = sim.assets;
  const pts = [];
  for (const l of a.lures) pts.push(l);
  for (const c of a.cannons) pts.push(c);
  for (const s of a.sams) pts.push(s);
  for (const r of a.radars) if (!r.destroyed) pts.push(r);
  for (const tm of (a.teams || [])) pts.push(tm);
  for (const j of a.jammers) pts.push(j);
  for (const r of a.roadblocks) if (!r.broken) pts.push(r);
  for (const f of a.flares) if (f.active) pts.push(f);
  return exclude ? pts.filter(p => p !== exclude) : pts;
}

export function clusterFactor(x, z, self) {
  for (const p of placedPoints(self)) {
    if (Math.hypot(p.x - x, p.z - z) <= SUPPLY.clusterRange) return SUPPLY.clusterEff;
  }
  return 1;
}

export function crimsonSlowMult(u) {
  return 1;
  // eslint-disable-next-line no-unreachable
  if (!isNevadaAO() || u.tierKey !== 'crimson') return 1;
  ensure();
  let m = 1;
  for (const j of sim.assets.jammers) {
    if (!jamActive(j)) continue;
    const r = ASSET.jammer.radius * clusterFactor(j.x, j.z, j);
    if (Math.hypot(u.x - j.x, u.z - j.z) <= r) m *= ASSET.jammer.slow;
  }
  return m;
}

export function abductionBlockedAt(x, z) {
  return false;
  // eslint-disable-next-line no-unreachable
  if (!isNevadaAO()) return false;
  ensure();
  for (const j of sim.assets.jammers) {
    if (!jamActive(j)) continue;
    if (Math.hypot(x - j.x, z - j.z) <= ASSET.jammer.radius) return true;
  }
  return false;
}

export function roadIsBlocked(roadId) {
  if (!isNevadaAO() || !roadId) return false;
  ensure();
  return sim.assets.roadblocks.some(b => !b.broken && b.roadId === roadId);
}

export function trafficAllowed(x, z, roadId) {
  if (!isNevadaAO()) return true;
  ensure();
  for (const b of sim.assets.roadblocks) {
    if (b.broken || b.roadId !== roadId) continue;
    if (Math.hypot(x - b.x, z - b.z) <= ASSET.roadblock.cutRadius) return false;
  }
  return true;
}

export function assetsInAoE(x, z, r) {
  ensure();
  const out = [];
  const a = sim.assets;
  const near = p => Math.hypot(p.x - x, p.z - z) <= r;
  for (const l of a.lures) if (near(l)) out.push({ kind: 'lure', ref: l });
  for (const c of a.cannons) if (near(c)) out.push({ kind: 'cannon', ref: c });
  for (const s of a.sams) if (near(s)) out.push({ kind: 'sam', ref: s });
  for (const tm of a.teams) if (near(tm)) out.push({ kind: 'team', ref: tm });
  for (const j of a.jammers) if (near(j) && jamActive(j)) out.push({ kind: 'jammer', ref: j });
  for (const f of a.flares) if (!f.spent && near(f)) out.push({ kind: 'flares', ref: f });
  for (const b of a.roadblocks) if (!b.broken && near(b)) out.push({ kind: 'roadblock', ref: b });
  return out;
}

export function applyCrimsonAoE(x, z) {
  if (!isNevadaAO()) return [];
  const hits = assetsInAoE(x, z, SUPPLY.crimsonAoE);
  for (const h of hits) {
    if (h.kind === 'flares') { h.ref.active = false; h.ref.spent = true; }
    else if (h.kind === 'jammer') h.ref.offlineUntil = sim.elapsedReal + 8;
    else if (h.kind === 'sam') { h.ref.offlineUntil = sim.elapsedReal + 8; h.ref.missile = null; }
    else if (h.kind === 'roadblock') h.ref.broken = true;
    else if (h.kind === 'cannon') { h.ref.cooldown = Math.max(h.ref.cooldown || 0, 8); }
    else if (h.kind === 'team') { h.ref.suppressed = true; }
  }
  if (hits.length) {
    banner(`CRIMSON STRIKE — ${hits.length} ASSET${hits.length > 1 ? 'S' : ''} HIT`, true, 3);
    emit('ASSETS_HIT', { x, z, hits: hits.map(h => h.kind) });
  }
  return hits;
}

// ---------------------------------------------------------------------------
// Placed-asset registry, pickup
// ---------------------------------------------------------------------------
function costOf(kind) {
  return ASSET[kind] ? ASSET[kind].cost : 0;
}

export function allPlacedAssets() {
  ensure();
  const a = sim.assets;
  const out = [];
  for (const l of a.lures) out.push({ kind: 'lure', ref: l, x: l.x, z: l.z, cost: costOf('lure') });
  for (const c of a.cannons) out.push({ kind: 'cannon', ref: c, x: c.x, z: c.z, cost: costOf('cannon') });
  for (const j of a.jammers) out.push({ kind: 'jammer', ref: j, x: j.x, z: j.z, cost: costOf('jammer') });
  for (const f of a.flares) if (!f.spent) out.push({ kind: 'flares', ref: f, x: f.x, z: f.z, cost: costOf('flares') });
  for (const b of a.roadblocks) if (!b.broken) out.push({ kind: 'roadblock', ref: b, x: b.x, z: b.z, cost: costOf('roadblock') });
  for (const s of a.sams) out.push({ kind: 'sam', ref: s, x: s.x, z: s.z, cost: costOf('sam') });
  for (const r of a.radars) out.push({ kind: 'radar', ref: r, x: r.x, z: r.z, cost: r.destroyed ? 0 : costOf('radar') });
  for (const d of a.disinfo) out.push({ kind: 'disinfo', ref: d, x: d.x, z: d.z, cost: costOf('disinfo') });
  for (const tm of a.teams) {
    const tx = typeof tm.stageX === 'number' ? tm.stageX : tm.x;
    const tz = typeof tm.stageZ === 'number' ? tm.stageZ : tm.z;
    out.push({ kind: 'team', ref: tm, x: tx, z: tz, cost: costOf('team') });
  }
  return out;
}

export function assetAt(x, z, maxDist = 12) {
  let best = null;
  let bd = maxDist;
  for (const it of allPlacedAssets()) {
    const d = Math.hypot(it.x - x, it.z - z);
    if (d <= bd) { bd = d; best = it; }
  }
  return best;
}

function removeFrom(arr, ref) {
  const i = arr.indexOf(ref);
  if (i < 0) return false;
  arr.splice(i, 1);
  return true;
}

export function pickupAsset(item) {
  if (!item || !item.ref) return { ok: false, refund: 0, kind: item ? item.kind : null };
  ensure();
  const a = sim.assets;
  const kind = item.kind;
  let removed = false;
  if (kind === 'lure') removed = removeFrom(a.lures, item.ref);
  else if (kind === 'cannon') removed = removeFrom(a.cannons, item.ref);
  else if (kind === 'jammer') removed = removeFrom(a.jammers, item.ref);
  else if (kind === 'flares') removed = removeFrom(a.flares, item.ref);
  else if (kind === 'roadblock') removed = removeFrom(a.roadblocks, item.ref);
  else if (kind === 'sam') removed = removeFrom(a.sams, item.ref);
  else if (kind === 'radar') removed = removeFrom(a.radars, item.ref);
  else if (kind === 'disinfo') removed = removeFrom(a.disinfo, item.ref);
  else if (kind === 'team') {
    removed = removeFrom(a.teams, item.ref);
    a.team = a.teams[0] || null;
  }
  if (!removed) return { ok: false, refund: 0, kind };
  const cost = typeof item.cost === 'number' ? item.cost : costOf(kind);
  let refund = 0;
  if (isNevadaAO()) {
    refund = isLive() ? Math.max(0, Math.floor(cost * SUPPLY.refundLive)) : Math.max(0, cost);
    if (isLive() && ASSET[kind] && ASSET[kind].cash) refund = 0; // cash buys are sunk
    sim.supplySpent = Math.max(0, (sim.supplySpent || 0) - refund);
  }
  if (sim.selectedAsset && sim.selectedAsset.ref === item.ref) sim.selectedAsset = null;
  emit('ASSET_PICKED', item);
  return { ok: true, refund, kind };
}

// ---------------------------------------------------------------------------
// Standing heat
// ---------------------------------------------------------------------------
function nearTownOrRoad(x, z) {
  for (const t of LEVEL.populatedZones || []) {
    if (Math.hypot(x - t.x, z - t.z) <= (t.radius || 0) + SUPPLY.standingNearTown) return true;
  }
  const hit = nearestRoad(x, z);
  if (hit && hit.road.traffic && hit.d <= SUPPLY.standingNearRoad) return true;
  return false;
}

function updateStandingHeat(dt) {
  const e = sim.exposure;
  const pts = placedPoints();
  let acc = 0;
  for (const p of pts) {
    if (!nearTownOrRoad(p.x, p.z)) continue;
    const clustered = clusterFactor(p.x, p.z, p) < 1;
    acc += SUPPLY.standingHeatPerSec * (clustered ? SUPPLY.clusterHeat : 1);
  }
  if (acc <= 0) return;
  acc = Math.min(acc, SUPPLY.standingHeatPerSec * 4); // cap the trickle
  e.heat = Math.min(e.heat + acc * dt * 0.25, 95);
  e.peakHeat = Math.max(e.peakHeat, e.heat);
}

let jamFeedClock = 0;

export function updateCommandAssets(dt) {
  if (!isNevadaAO() || !isLive()) return;
  ensure();
  updateFlares(dt);
  updateSams(dt);
  updateStandingHeat(dt);
}

// ---------------------------------------------------------------------------
// Waves
// ---------------------------------------------------------------------------
export function updateWaves(dt) {
  if (!isNevadaAO() || !isLive()) return;
  if (sim.assets && Array.isArray(sim.assets.sams)) {
    for (const s of sim.assets.sams) if (s.disabledUntil && sim.elapsedReal < s.disabledUntil) s.reloadT = Math.max(s.reloadT || 0, 0.5);
  }
  ensure();
  const sched = missionWaveSchedule() || (missionCrimsonSchedule() ? [] : (WAVE.schedule[level()] || []));
  const fired = sim.waveState.fired;
  if (!Array.isArray(sim.waveState.warned)) sim.waveState.warned = [];
  const warned = sim.waveState.warned;
  // so no shipped night relies on this; kept for same-time schedules.)
  const warnNow = [], fireNow = [];
  for (let i = 0; i < sched.length; i++) {
    if (fired.includes(i)) continue;
    const frac = plannedWaveAt(i);
    const at = elapsedAtShiftFrac((frac != null) ? frac : sched[i].at);
    if (sched[i].mission && !warned.includes(i) && sim.elapsedReal >= at - WAVE_WARN_LEAD && sim.elapsedReal < at) {
      warned.push(i);
      warnNow.push({ i, at });
    }
    if (sim.elapsedReal >= at) {
      fired.push(i);
      fireNow.push(i);
    }
  }
  const names = { N: 'NORTH', E: 'EAST', S: 'SOUTH', W: 'WEST' };
  if (warnNow.length === 1) pushWaveWarning(warnNow[0].i, sched[warnNow[0].i].count, warnNow[0].at);
  else if (warnNow.length > 1) {
    const ws = warnNow.map(w => pushWaveWarning(w.i, sched[w.i].count, w.at, { noBanner: true, noCard: true }));
    pushCombinedWaveWarning(ws);
    const eta = Math.min(...ws.map(w => w.eta));
    const edges = ws.map(w => (w.edge ? names[w.edge] : '?')).join(', ');
    banner(`WAVE WARNING — ${ws.length} PACKS FROM THE ${edges} · ETA ~${eta} MIN`, true, 5);
  }
  if (fireNow.length === 1) {
    const i = fireNow[0];
    fireWave(sched[i].count, i, { mission: Boolean(sched[i].mission), entry: sched[i] });
  } else if (fireNow.length > 1) {
    const parts = fireNow.map(i => fireWave(sched[i].count, i, { mission: Boolean(sched[i].mission), entry: sched[i], quiet: true }).bannerPart);
    banner(`${fireNow.length} CRIMSON PACKS INBOUND — ${parts.join(' · ')}`, true, 5);
  }
}
const WAVE_WARN_LEAD = 12;

const WAVE_EDGES = ['N', 'E', 'S', 'W'];
function fireWave(count, idx = -1, opts = {}) {
  const entry = opts.entry || null;
  const isPack = Boolean(entry && entry.pack);
  const edge = (entry && WAVE_EDGES.includes(entry.edge) ? entry.edge : null)
    || (idx >= 0 && plannedWaveEdge(idx))
    || WAVE_EDGES[Math.floor(Math.random() * 4)];
  const names = { N: 'NORTH', E: 'EAST', S: 'SOUTH', W: 'WEST' };
  const bannerPart = `${count} FROM THE ${names[edge]}`;
  if (!opts.quiet) banner(isPack ? `CRIMSON PACK (${count}) INBOUND FROM THE ${names[edge]}` : `CRIMSON WAVE INBOUND FROM THE ${names[edge]}`, true, 4);
  emit('CRIMSON_WAVE', { count, edge, pack: isPack });
  const spawned = [];
  if (spawnWaveFn) {
    const h = 280;
    // offsets along the edge and slightly behind), instead of spread up to 160 apart.
    const centre = (Math.random() * 2 - 1) * 110;
    const gap = PACK.formation;
    for (let i = 0; i < count; i++) {
      const u = spawnWaveFn(1);
      if (!u || typeof u !== 'object') continue;
      u.waveCrimson = true;
      if (opts.mission) { u.missionWave = true; u.missionWaveAt = sim.elapsedReal; }
      spawned.push(u);
      let t, back = 0;
      if (isPack) {
        const side = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
        t = centre + side * gap;
        back = i === 0 ? 0 : gap * 0.6 * Math.ceil(i / 2);
      } else {
        t = (Math.random() * 2 - 1) * 160;
      }
      const hh = h + back;
      const p = edge === 'N' ? { x: t, z: -hh } : edge === 'S' ? { x: t, z: hh } : edge === 'E' ? { x: hh, z: t } : { x: -hh, z: t };
      u.x = p.x; u.z = p.z; u.lane = null;
      const sp = isPack ? PACK.speed : Math.max(14, Math.hypot(u.vx || 0, u.vz || 0));
      const a = isPack
        ? (edge === 'N' ? Math.PI / 2 : edge === 'S' ? -Math.PI / 2 : edge === 'E' ? Math.PI : 0)
        : Math.atan2(-p.z * 0.6 - u.z * 0, -p.x * 0.6);
      u.vx = Math.cos(a) * sp; u.vz = Math.sin(a) * sp;
      if (isPack) {
        u.pack = true;
        u.packId = entry.packIndex != null ? entry.packIndex : idx;
        u.packSlot = i;
        u.packHunt = entry.hunt || 'drone';
        u.packEmp = Boolean(entry.emp);
        u.packEdge = edge;
        u.packPreyFirst = entry.preyFirst || null;
        u.packPassMult = entry.passMult > 0 ? entry.passMult : 1;
        // Pack AI owns these craft: no ufoRoles stalker / harasser role on top.
        u.roleSet = true;
        u.role = 'abductor';
      }
    }
  }
  if (isPack && spawned[0] && spawned[0].terror) {
    for (const u of spawned) if (u.terror) u.terror.town = spawned[0].terror.town;
  }
  if (opts.mission && spawned.length) emit('MISSION_WAVE_SPAWNED', { uaps: spawned, edge, pack: isPack });
  spawned.bannerPart = bannerPart;
  return spawned;
}

export function forceWave(count = 2) {
  fireWave(count);
}

// or [] when the entry does not exist or already fired.
export function forceMissionWave(i = 0) {
  if (!isNevadaAO() || !isLive()) return [];
  const sched = missionWaveSchedule();
  if (!sched || !sched[i]) return [];
  ensure();
  if (sim.waveState.fired.includes(i)) return [];
  sim.waveState.fired.push(i);
  if (!Array.isArray(sim.waveState.warned)) sim.waveState.warned = [];
  if (!sim.waveState.warned.includes(i)) sim.waveState.warned.push(i);
  return fireWave(sched[i].count, i, { mission: true, entry: sched[i] });
}

// ---------------------------------------------------------------------------
// jammer, lure or ground team knocks it offline for PACK.empTime real seconds:
//   cannon  -> offlineUntil, disabledUntil (track dropped)
//   jammer  -> offlineUntil, readyAt pushed past the outage (no burst while offline)
//   lure    -> offlineUntil, disabledUntil
//   team    -> suppressed + suppressedUntil, disabledUntil (pinned in place)
// disabledUntil is what assets.js / ufoMap.js already honour (and draw as the DISABLED marker).
// Each asset can't be re-EMPed until empTime + empRearm after the last hit, so it is never permanent.
// Banner 'PACK EMP — <ASSET> OFFLINE 8s' at most once per 4 s. Called per frame from uaps.js.
// ---------------------------------------------------------------------------
const EMP_BANNER_GAP = 4;
const EMP_LABEL = { cannon: 'CANNON', jammer: 'JAMMER', lure: 'LURE', team: 'GROUND TEAM' };
let empLog = [];
let empBannerAt = -999;
export function packEmpLog() { return empLog.slice(); }

export function packEmpTick(u) {
  if (!isNevadaAO() || !isLive() || !u || !u.pack || !u.packEmp || u.mode !== 'flight') return null;
  ensure();
  const t = sim.elapsedReal;
  const R = PACK.empRange, T = PACK.empTime, rearm = PACK.empTime + PACK.empRearm;
  const hits = [];
  const knock = (kind, o) => {
    if (!o || Math.hypot(o.x - u.x, o.z - u.z) > R || t < (o.empReadyAt || 0)) return;
    o.empReadyAt = t + rearm;
    o.empAt = t;
    o.offlineUntil = Math.max(o.offlineUntil || 0, t + T);
    o.disabledUntil = Math.max(o.disabledUntil || 0, t + T);
    if (kind === 'cannon') { o.trackId = null; o.dwell = 0; o.prediction = null; }
    else if (kind === 'jammer') o.readyAt = Math.max(o.readyAt || 0, t + T);
    else if (kind === 'team') { o.suppressed = true; o.suppressedUntil = t + T; }
    hits.push(kind);
    empLog.push({ at: Math.round(t * 10) / 10, kind, uapId: u.id, packId: u.packId, x: Math.round(o.x), z: Math.round(o.z), until: Math.round((t + T) * 10) / 10 });
    if (empLog.length > 60) empLog.shift();
  };
  const a = sim.assets;
  for (const c of a.cannons) knock('cannon', c);
  for (const j of a.jammers) knock('jammer', j);
  for (const l of a.lures) knock('lure', l);
  for (const tm of a.teams) knock('team', tm);
  if (!hits.length) return null;
  if (t - empBannerAt >= EMP_BANNER_GAP) {
    empBannerAt = t;
    const nb = s => s.replace(/ /g, ' ');
    const kinds = [...new Set(hits)].map(k => nb(EMP_LABEL[k] || k.toUpperCase()));
    banner(`PACK EMP — ${kinds.join(' + ')} OFFLINE ${Math.round(T)}s`, true, 3);
  }
  emit('PACK_EMP', { uap: u, hits });
  return hits;
}

// ---------------------------------------------------------------------------
// radar -> SAM -> cannon (+ isolated jammer) -> ARV (nearest of the highest class present; keepRef is
// kept while it is still in that class). null -> no assets left (the pack hunts the drone).
// Ground teams are not prey (they can't be destroyed, so a staged team pinned the pack forever).
// ---------------------------------------------------------------------------
const PREY_ORDER = ['radar', 'sam', 'cannon', 'arv'];
const PREY_LABEL = { radar: 'RADAR', sam: 'SAM', cannon: 'CANNON', arv: 'ARV', team: 'GROUND TEAM', jammer: 'EW JAMMER' };
let packHitBannerAt = -999;
let packHitLog = [];
export function packAssetHitLog() { return packHitLog.slice(); }

const JAM_HP = 4;
const JAM_GRACE = 6;          // s from first targeting before the first pass can land
const JAM_ISO_ASSET = 60;     // no other player asset within this
const JAM_ISO_DRONE = 80;     // no airborne drone within this
const JAM_CUE_GAP = 4;
// peelers (uaps.js packPeel). First peeler pass waits JAM_EXPOSE_GRACE s.
export const JAM_EXPOSE = 40;
export const JAM_EXPOSE_RANGE = 160;
const JAM_EXPOSE_GRACE = 3;
const JAM_HIT_GAP = 5;
let jamLog = [];
let jamCueAt = -999;
const jamHp = j => { if (typeof j.hp !== 'number') j.hp = JAM_HP; return j.hp; };
export function jammerLog() { return jamLog.slice(); }
export function jammerHits() {
  ensure();
  return sim.assets.jammers.map(j => ({
    x: Math.round(j.x), z: Math.round(j.z), hp: jamHp(j), targetedAt: j.targetedAt ?? null,
    exposedUntil: j.exposedUntil != null ? Math.round(j.exposedUntil * 10) / 10 : null
  }));
}
function jamLogPush(kind, j, ids) {
  const e = { at: Math.round(sim.elapsedReal * 10) / 10, kind, x: Math.round(j.x), z: Math.round(j.z) };
  if (ids && ids.length) e.ids = ids.slice();
  jamLog.push(e);
  if (jamLog.length > 60) jamLog.shift();
}
export function jammerExposeStart(j) {
  if (!j || !isNevadaAO()) return;
  const t = sim.elapsedReal;
  j.exposedUntil = (j.burstAt ?? t) + JAM_EXPOSE;
  j.peelAt = null; j.peelSeenAt = null; j.peelIdsKey = '';
  jamLogPush('exposed', j);
}
// Live jammers still inside their exposure window.
export function exposedJammers() {
  if (!isNevadaAO()) return [];
  ensure();
  const t = sim.elapsedReal;
  return sim.assets.jammers.filter(j => j.exposedUntil != null && t < j.exposedUntil);
}
export function jammerExposed(j) {
  return Boolean(j && sim.assets.jammers.includes(j) && j.exposedUntil != null && sim.elapsedReal < j.exposedUntil);
}
// Peelers (ids) are on exposed jammer j this frame: grace start, cue on a fresh attack, log id changes.
export function jammerPeelTargeted(j, ids) {
  const t = sim.elapsedReal;
  jamHp(j);
  const fresh = j.peelSeenAt == null || t - j.peelSeenAt > 2;
  j.peelSeenAt = t;
  if (j.peelAt == null) j.peelAt = t;
  const key = ids.join(',');
  if (fresh || key !== j.peelIdsKey) { j.peelIdsKey = key; jamLogPush('peel', j, ids); }
  jamCueCheck(j);
}
// is within JAM_CUE_NEAR x the ring radius or on its strike run; once per approach; never over a
// visible PACK ... INBOUND / EW burst result banner (deferred and retried next frame instead).
const JAM_CUE_NEAR = 1.5;
function jamAttackerNear(j) {
  const R = ASSET.jammer.radius * JAM_CUE_NEAR;
  const jx = Math.round(j.x), jz = Math.round(j.z);
  return sim.uaps.some(u => {
    if (!u.pack || u.mode !== 'flight') return false;
    const pi = u.packPreyInfo;
    const committed = u.jamPeelRef === j || (pi && pi.kind === 'jammer' && pi.x === jx && pi.z === jz);
    return committed && (u.packMode === 'pass' || Math.hypot(u.x - j.x, u.z - j.z) <= R);
  });
}
function jamBannerBusy() {
  const b = sim.banner;
  if (!b || !(b.timer > 0)) return false;
  const s = String(b.text || '');
  return /PACK.*INBOUND/.test(s) || /^EW (BURST|JAMMER AUTO-BURST)/.test(s);
}
function jamCueCheck(j) {
  if (!j) return;
  if (j.cueHitPending) { jamCue(j, true); return; }
  if (!jamAttackerNear(j)) { j.cueShown = false; return; }
  if (!j.cueShown) jamCue(j, false);
}
function jamCue(j, hit) {
  const t = sim.elapsedReal;
  if (j && !hit && j.cueShown) return;
  if (t - jamCueAt < JAM_CUE_GAP) { if (j) { j.cueHitPending = false; j.cueShown = true; } return; }
  if (jamBannerBusy()) { if (j && hit) j.cueHitPending = true; return; }
  jamCueAt = t;
  if (j) { j.cueShown = true; j.cueHitPending = false; }
  banner('JAMMER UNDER ATTACK — FIRE IT NOW (J) OR DEFEND IT', true, 3);
  emit('JAMMER_UNDER_ATTACK', {});
}
// Isolated = no other live player asset within 60 and no airborne drone within 80. Cached ~1 s.
export function jammerIsolated(j) {
  if (!j) return false;
  const t = sim.elapsedReal;
  if (j.isoAt != null && t - j.isoAt < 1 && t >= j.isoAt) return !!j.isolated;
  j.isoAt = t;
  const a = sim.assets;
  const near = (o, R) => o && Math.hypot(o.x - j.x, o.z - j.z) <= R;
  let iso = true;
  const others = [
    ...a.radars.filter(r => !r.destroyed), ...a.sams, ...a.cannons, ...a.lures,
    ...a.teams.filter(Boolean), ...a.arvs.filter(v => v.state !== 'falling')
  ];
  if (others.some(o => near(o, JAM_ISO_ASSET))) iso = false;
  const r = sim.reaper;
  if (iso && r && !r.down && !(sim.gh && sim.gh.state === 'resupply') && near(r, JAM_ISO_DRONE)) iso = false;
  const p = sim.pred;
  if (iso && p && p.state !== 'resupply' && near(p, JAM_ISO_DRONE)) iso = false;
  j.isolated = iso;
  return iso;
}
// Called when a pack takes jammer j as prey (every frame it is prey): first targeting + cue.
function jamTargeted(j) {
  const t = sim.elapsedReal;
  jamHp(j);
  const fresh = j.preyAt == null || t - j.preyAt > 2;
  j.preyAt = t;
  if (j.targetedAt == null) j.targetedAt = t;
  if (fresh) jamLogPush('targeted', j);
  jamCueCheck(j);
}
// Can a pass on jammer j land yet? (first pass waits JAM_GRACE s after first targeting)
export function jammerPassReady(j) {
  if (!j) return false;
  const t = sim.elapsedReal;
  if (j.targetedAt != null && t >= j.targetedAt + JAM_GRACE) return true;
  return j.exposedUntil != null && t < j.exposedUntil && j.peelAt != null && t >= j.peelAt + JAM_EXPOSE_GRACE;
}
// Drone-hunting packs: nearest isolated jammer within `range` of (x, z) (keepRef kept while isolated).
export function packJammerPrey(x, z, range = 120, keepRef = null) {
  if (!isNevadaAO()) return null;
  ensure();
  const list = sim.assets.jammers;
  if (keepRef && list.includes(keepRef) && jammerIsolated(keepRef)) { jamTargeted(keepRef); return keepRef; }
  let best = null, bd = range;
  for (const j of list) {
    const d = Math.hypot(j.x - x, j.z - z);
    if (d <= bd && jammerIsolated(j)) { bd = d; best = j; }
  }
  if (best) jamTargeted(best);
  return best;
}

// (drone-hunting packs that check for ARVs before going after the drone).
export function packAssetPrey(x, z, keepRef, first = null, arvOnly = false) {
  if (!isNevadaAO()) return null;
  ensure();
  const a = sim.assets;
  const lists = {
    radar: a.radars.filter(r => !r.destroyed),
    sam: a.sams.filter(s => !s.destroyed),
    cannon: [...a.cannons.filter(c => !c.destroyed), ...a.jammers.filter(jammerIsolated)],
    arv: a.arvs.filter(v => v.state !== 'falling')
  };
  const kindOf = (cls, o) => (cls === 'cannon' && a.jammers.includes(o) ? 'jammer' : cls);
  const pick = (cls, o) => { const kind = kindOf(cls, o); if (kind === 'jammer') jamTargeted(o); return { kind, ref: o }; };
  const order = arvOnly ? ['arv'] : first && PREY_ORDER.includes(first) ? [first, ...PREY_ORDER.filter(k => k !== first)] : PREY_ORDER;
  for (const cls of order) {
    const list = lists[cls];
    if (!list.length) continue;
    if (keepRef && list.includes(keepRef)) return pick(cls, keepRef);
    let best = null, bd = Infinity;
    for (const o of list) {
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < bd) { bd = d; best = o; }
    }
    return pick(cls, best);
  }
  return null;
}

// A completed pass on asset `ref` by pack craft u (uaps.js paints u; packmates untouched).
export function packAssetPassHit(u, kind, ref) {
  if (!isNevadaAO() || !ref) return null;
  ensure();
  const t = sim.elapsedReal;
  const D = PACK.assetPassDisable;
  const a = sim.assets;
  let killed = false;
  if (kind === 'radar') {
    if (ref.destroyed) return null;
    ref.hp -= 1;
    if (ref.hp <= 0) { ref.hp = 0; ref.destroyed = true; killed = true; banner('RADAR STATION DESTROYED', true, 3); bookLostGear('radar', ref); }
  } else if (kind === 'sam' || kind === 'cannon') {
    if (ref.destroyed) return null;
    ref.offlineUntil = Math.max(ref.offlineUntil || 0, t + D);
    ref.disabledUntil = Math.max(ref.disabledUntil || 0, t + D);
    if (kind === 'sam') ref.missile = null;
    else { ref.trackId = null; ref.dwell = 0; ref.prediction = null; }
    ref.packHits = (ref.packHits || 0) + 1;
    if (ref.packHits >= PACK.assetHitsToKill) {
      // Destroyed: removed from its list the same way pickup does (no refund).
      ref.destroyed = true;
      removeFrom(kind === 'sam' ? a.sams : a.cannons, ref);
      if (sim.selectedAsset && sim.selectedAsset.ref === ref) sim.selectedAsset = null;
      killed = true;
      banner(kind === 'sam' ? 'SAM DESTROYED' : 'CANNON DESTROYED', true, 3);
      bookLostGear(kind, ref);
    }
  } else if (kind === 'arv') {
    if (ref.state === 'falling') return null;
    ref.hp -= 35;
    if (ref.hp <= 0) { arvDown(ref, false); killed = true; }
  } else if (kind === 'team') {
    ref.suppressed = true;
    ref.suppressedUntil = t + D;
    ref.disabledUntil = Math.max(ref.disabledUntil || 0, t + D);
  } else if (kind === 'jammer') {
    if (!a.jammers.includes(ref) || !jammerPassReady(ref)) return null;
    if (ref.lastHitAt != null && t - ref.lastHitAt < JAM_HIT_GAP) return null;
    ref.lastHitAt = t;
    ref.hp = jamHp(ref) - 1;
    if (ref.hp <= 0) {
      ref.hp = 0;
      ref.destroyed = true;
      removeFrom(a.jammers, ref);
      if (sim.selectedAsset && sim.selectedAsset.ref === ref) sim.selectedAsset = null;
      killed = true;
      jamLogPush('destroyed', ref, u ? [u.id] : null);
      banner('EW JAMMER DESTROYED', true, 3);
      bookLostGear('jammer', ref);
    } else {
      jamLogPush('hit', ref, u ? [u.id] : null);
      jamCue(ref, true);
    }
  } else return null;
  if (!killed && kind !== 'jammer' && t - packHitBannerAt >= 3) {
    packHitBannerAt = t;
    banner(`PACK HIT — ${PREY_LABEL[kind]}`, true, 2);
  }
  packHitLog.push({ at: Math.round(t * 10) / 10, kind, uapId: u ? u.id : null, packId: u ? u.packId : null, x: Math.round(ref.x), z: Math.round(ref.z), killed });
  if (packHitLog.length > 60) packHitLog.shift();
  emit('PACK_ASSET_HIT', { uap: u, kind, ref, killed });
  return { kind, killed };
}

export function packScheduleIndex(packIndex = 0) {
  const sched = missionWaveSchedule() || [];
  return sched.findIndex(e => e.pack && e.packIndex === packIndex);
}

// ---------------------------------------------------------------------------
// Feed hooks
// ---------------------------------------------------------------------------
function placeNear(x, z) {
  const zone = zoneAtPoint ? zoneAtPoint(x, z) : null;
  if (zone) return { place: zone.place || zone.name || 'town', zoneId: zone.id };
  const hit = nearestRoad(x, z);
  if (hit && hit.d < 30) return { place: hit.road.label || hit.road.id, road: hit.road.id };
  return null;
}

export function feedShootdown(x, z, craft) {
  if (!isLive()) return null;
  const loc = placeNear(x, z);
  if (!loc) return null;
  return publishCivilianPost({
    source: 'cannon', kind: 'cannon',
    place: loc.place, road: loc.road, zoneId: loc.zoneId, x, z, craft,
    text: `That boom near ${loc.place} was NOT thunder. Official line: military flares. Confirmed by nobody.`,
    penaltyMult: 0.25, remote: !loc.zoneId
  });
}

export function feedRoadblock(block) {
  if (!isLive() || !block) return null;
  emit('ROADBLOCK_POSTED', { roadId: block.roadId, block });
  const loc = { place: block.label || 'the highway', road: block.roadId };
  return publishCivilianPost({
    source: 'roadblock', kind: 'chatter',
    place: loc.place, road: loc.road, x: block.x, z: block.z,
    text: `Road closed on ${loc.place}, no signs, no detour, no cones. Why? Drill. Construction. Nothing to see here, they say.`,
    penaltyMult: 0.2, flavor: true, force: true
  });
}

export function feedJammer(j) {
  if (!isLive() || !j) return null;
  const loc = placeNear(j.x, j.z);
  if (!loc) return null;
  j.lastFeedAt = sim.elapsedReal;
  if (loc.zoneId) addZoneNoise(j.x, j.z, 0.4, 'jammer');
  return publishCivilianPost({
    source: 'jammer', kind: 'chatter',
    place: loc.place, road: loc.road, zoneId: loc.zoneId, x: j.x, z: j.z,
    text: `Anyone else's phone just die near ${loc.place}? Zero bars. Radio is static. Weird night.`,
    penaltyMult: 0.15, flavor: true
  });
}

// Inside a town -> the program gets hauled before Congress; open desert / near a small camp -> the
// Roswell-style "weather balloon" bulletin. Flavor only (no score / heat). Parody handles only.
const CONGRESS_LINES = [
  t => `BREAKING: Something fell out of the sky onto ${t}. Sources say a program "that does not exist" has been called to testify before Congress. Program declines to exist for comment.`,
  t => `DEVELOPING: After tonight's impact in ${t}, a House subcommittee demands answers from an agency whose name is fully redacted. Hearing set for Tuesday. Snacks redacted.`,
  t => `JUST IN: Lawmakers want a "classified briefing" on the ${t} crash. The briefing room has been booked under the name "Weather Balloon Appreciation Society."`
];
const ROSWELL_LINES = [
  p => `BREAKING: Officials confirm the object recovered near ${p} was a weather balloon. A very heavy, very shiny, very fast weather balloon.`,
  p => `UPDATE: Crash near ${p} identified as "a weather balloon, probably." Witnesses who saw it turn at right angles are advised to get some sleep.`,
  p => `BREAKING: Debris near ${p} is a weather balloon, a spokesperson read aloud from a card. The card has been classified.`
];
const NEWS_HANDLES = [
  { handle: '@FoxholeNewsNow', display: 'FOXHOLE NEWS NOW' },
  { handle: '@CNNotNews', display: 'CNNOT — CABLE NEWS NETWORK-ISH' },
  { handle: '@MSNBeeSee', display: 'MSNBEESEE' }
];
const pickR = a => a[Math.floor(Math.random() * a.length)];

export function feedCrashFlavor(site) {
  if (!isLive() || !isNevadaAO() || !site || site.arvId || site.newsPosted) return null;
  site.newsPosted = true; // one post per crash
  const zones = LEVEL.populatedZones || [];
  const town = zones.find(z => z.kind === 'town' && Math.hypot(site.x - z.x, site.z - z.z) <= z.radius);
  const author = { ...pickR(NEWS_HANDLES), flair: 'PARODY', role: 'news', personaId: 'parody-news' };
  if (town) {
    return publishCivilianPost({
      source: 'chatter', kind: 'chatter', platform: 'X', flavor: true, force: true, penaltyMult: 0,
      place: town.name, zoneId: town.id, x: site.x, z: site.z, author,
      text: pickR(CONGRESS_LINES)(town.name)
    });
  }
  const camp = zones.find(z => z.kind === 'homestead' && Math.hypot(site.x - z.x, site.z - z.z) <= z.radius + 60);
  const place = camp ? camp.name : 'the open desert';
  return publishCivilianPost({
    source: 'chatter', kind: 'chatter', platform: 'X', flavor: true, force: true, penaltyMult: 0,
    place, zoneId: camp ? camp.id : undefined, x: site.x, z: site.z, author,
    text: pickR(ROSWELL_LINES)(place)
  });
}

export function feedAbduction(x, z, place) {
  if (!isLive()) return null;
  const loc = placeNear(x, z);
  const where = place || (loc && loc.place) || 'the highway';
  return publishCivilianPost({
    source: 'abduction', kind: 'chatter',
    place: where, road: loc && loc.road, zoneId: loc && loc.zoneId, x, z,
    text: `Truck left running on the shoulder near ${where}. Door open, headlights on, nobody home. Sheriff says walked off.`,
    penaltyMult: 0.3, flavor: true, force: true
  });
}

// ---------------------------------------------------------------------------
// Reset (safe to call twice)
// ---------------------------------------------------------------------------
export function resetCommand() {
  jamLog = []; jamCueAt = -999;
  supplySpentSent = false; supplyLowSent = false;
  sim.supplySpent = 0;
  sim.abductions = 0;
  sim.assets.jammers = [];
  sim.assets.flares = [];
  sim.assets.roadblocks = [];
  sim.assets.cannons = [];
  sim.assets.lures = [];
  sim.assets.sams = [];
  sim.assets.radars = [];
  sim.assets.disinfo = [];
  sim.assets.arvs = [];
  sim.assets.teams = [];
  sim.assets.team = null;
  sim.heloQueue = [];
  sim.assets.cannon = null;
  sim.assets.lure = null;
  sim.helo = null;
  sim.selectedAsset = null;
  sim.waveState = { fired: [], warned: [] };
  empLog = [];
  empBannerAt = -999;
  packHitLog = []; packHitBannerAt = -999;
  sim.supplySettled = false;
  sim.whistleblower = null;
  sim.frugality = null;
  jamFeedClock = 0;
}


export function overdraftRoom() {
  if (!isNevadaAO()) return 0;
  return Math.max(0, nightCap() - nightAllotment());
}

export function overdraftTier(od) {
  const used = typeof od === 'number' ? od : overdraftUsed();
  if (used <= 0) return null;
  const room = overdraftRoom();
  const small = Math.max(1, Math.ceil(room * (SUPPLY.odSmallFrac || 0.25)));
  const mid = Math.max(small + 1, Math.ceil(room * (SUPPLY.odMediumFrac || 0.65)));
  if (used <= small) return 'small';
  if (used <= mid) return 'medium';
  return 'large';
}


function buildOverdraftBeat(od, tier, pts) {
  if (tier === 'small') {
    return {
      tier, overdraft: od, pts,
      kind: 'contained',
      label: 'VIRAL POST CONTAINED',
      className: 'COVER DESK',
      kicker: 'VIRAL POST CONTAINED',
      newspaper: false,
      thread: [
        { handle: '@drylake_acct', name: 'Jordan Phelps', time: '3h', metrics: '12.4K', viral: true,
          text: 'Anyone else seeing a night-operations support line that does not match any program on the public ledger? The number is not small.' },
        { handle: '@field_affairs_nv', name: 'Range Liaison', time: '2h', kind: 'reply',
          text: 'This is a misread of a routine training allocation. The thread is inaccurate. No further comment.' },
        { handle: '@drylake_acct', name: 'Jordan Phelps', time: '47m', kind: 'removed',
          text: 'This post was removed. The account is unavailable.' }
      ],
      feed: []
    };
  }
  if (tier === 'medium') {
    return {
      tier, overdraft: od, pts,
      kind: 'thread',
      label: 'VIRAL THREAD',
      className: 'UNCONTAINED',
      kicker: 'VIRAL THREAD — COVER FAILED',
      newspaper: false,
      thread: [
        { handle: '@drylake_acct', name: 'Jordan Phelps', time: '6h', metrics: '84.1K', viral: true,
          text: 'Third quarter in a row a desert test account will not reconcile. Invoices say training. Trucks say something else. Asking for a friend at the building.' },
        { handle: '@ledgerhawk', name: 'Mara Ellison', time: '5h', kind: 'quote', metrics: '31.2K',
          text: 'Quote-posting this because procurement people are going quiet in the group chat. If this is a rounding error it is a very loud one.' },
        { handle: '@nellis_cousin', name: 'A.V.', time: '4h', kind: 'reply', metrics: '9,440',
          text: 'My cousin who does contracting at the test range says the work orders will not take a name and the flights are at 3am. Budget office is losing its mind.' },
        { handle: '@field_affairs_nv', name: 'Range Liaison', time: '3h', kind: 'reply',
          text: 'We are aware of online speculation. There is no official statement at this time.' }
      ],
      feed: [
        { source: 'whistle', kind: 'chatter', place: 'the basin', x: 0, z: 0,
          text: 'That missing-money thread is everywhere this morning and the liaison office just said "no official statement." That is not a denial.',
          penaltyMult: 0.12, force: true, flavor: true },
        { source: 'whistle', kind: 'chatter', place: 'the highway', x: 16, z: 8,
          text: 'People out here are quoting a desert-budget post like it is sports scores. Somebody in a toted lanyard looked sick at the gas station.',
          penaltyMult: 0.12, force: true, flavor: true }
      ]
    };
  }
  return {
    tier, overdraft: od, pts,
    kind: 'whistle',
    label: 'WHISTLEBLOWER',
    className: 'THE DAILY POST',
    kicker: 'NATIONAL PRESS',
    newspaper: true,
    outlet: 'The Daily Post',
    date: 'NATIONAL EDITION',
    headline: 'Pentagon Auditor Blows Whistle on Missing Millions',
    dek: 'Unaccounted night-operations funds leave a paper trail in the desert.',
    body: 'A contract auditor retained for a Government Accountability Office review told The Daily Post that several million dollars in "miscellaneous night-operations support" vanished from a classified line item last quarter. "Nobody at the building can tell me which program signed for the materiel," said Ellis Harlow, 54, an outside accountant attached to the review. "The invoices say desert, the receipts say training, and the inventory says nothing." The Pentagon declined to comment. A spokesperson for the Office of the Inspector General said only that the matter "remains under review."',
    thread: [],
    feed: [
      { source: 'whistle', kind: 'chatter', place: 'the basin', x: 0, z: 0,
        text: 'The Daily Post is running a Pentagon missing-money story and half the range just went radio silent. Normal Tuesday out here.',
        penaltyMult: 0.15, force: true, flavor: true },
      { source: 'whistle', kind: 'chatter', place: 'the highway', x: 20, z: 20,
        text: 'My cousin who does contracting at the test range says they have been flying stuff at 3am and the budget office is losing its mind. Nobody will put a name on the work order.',
        penaltyMult: 0.15, force: true, flavor: true }
    ]
  };
}

export function settleSupplyScore() {
  if (!isNevadaAO() || sim.supplySettled) return sim.whistleblower || null;
  sim.supplySettled = true;
  const od = overdraftUsed();
  const wasLive = sim.phase === 'LIVE';
  // Debrief / game-over settlement is allowed even after the clock stops.
  if (!wasLive) sim.supplySettling = true;
  if (od > 0) {
    const tier = overdraftTier(od);
    const rate = tier === 'small'
      ? (SUPPLY.whistleSmallPer || 0)
      : tier === 'medium'
        ? (SUPPLY.whistleMediumPer || 120)
        : (SUPPLY.whistleLargePer || 220);
    const pts = -Math.round(od * rate);
    const beat = buildOverdraftBeat(od, tier, pts);
    if (pts) {
      awardScore(pts, { kind: beat.kind, label: beat.label, className: beat.className, settle: true });
    } else {
      if (!Array.isArray(sim.scoreEvents)) sim.scoreEvents = [];
      sim.scoreEvents.push({ pts: 0, kind: beat.kind, label: beat.label, className: beat.className });
    }
    sim.whistleblower = beat;
    for (const post of (beat.feed || [])) publishCivilianPost(post);
    sim.supplySettling = false;
    return sim.whistleblower;
  }
  // the same; Nights 8-11 / maps without an entry use the night allotment as before.
  const lv = level();
  const fb = SUPPLY.frugalBudget ? SUPPLY.frugalBudget[lv] : undefined;
  const frugalBase = (lv >= 0 && lv <= 6 && typeof fb === 'number')
    ? fb + (sim.supplyBonus || 0)
    : nightAllotment();
  const frugalLeft = Math.max(0, frugalBase - spentSupply());
  const frugalCap = Math.max(0, Math.round((sim.score || 0) * (SUPPLY.frugalShare || 0.25)));
  if (frugalLeft > 0 && frugalCap > 0) {
    const pts = Math.min(frugalCap, Math.round(frugalLeft * (SUPPLY.frugalPer || 150)));
    awardScore(pts, { kind: 'frugal', label: 'FRUGALITY BONUS', className: frugalLeft + ' UNSPENT', settle: true });
    sim.frugality = { unused: frugalLeft, pts };
  }
  sim.supplySettling = false;
  return null;
}
