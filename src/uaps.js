// Procedural UAP spawning, 3D Super Highway corridor following, RNG deviation,
// and tier-based aggression AI. Pure simulation: no Three.js, no DOM.
//
// A contact is either ON-CORRIDOR (u.lane set: it rides a 3D Super Highway
// curve at a constant speed) or FREE (steered by its tier AI). Passive contacts
// never leave their corridor. Other tiers break off at random, and evasive
// contacts also break off with a hard 90° turn the moment the FLIR pod paints
// them.

import {
  WORLD, UAP_CLASSES, TIERS, TIER_SPAWN_TABLE, UAP_LIMITS, UAP_AI, LEVEL, CORRIDOR, CANNON, CASE,
  CRIMSON, SHIFT, PAINT
, JUKE, STALKER, PACK } from './config.js';
import { sim, sensorRadius, prefs, getRng } from './state.js';
import { emit } from './events.js';
import { nightAt, CRASH } from './campaign.js';
import { getTerrainHeight, terrainOcclusion, inLake, waterSurfaceAt } from './terrain.js';
import { getActiveMap } from './maps/runtime.js';
import { initContact, isNevadaAO, isGrace, isHostile, wantsPursueDrone, noteAbduction } from './scan.js';
import { setWaveSpawner, updateWaves, crimsonSlowMult, abductionBlockedAt, applyCrimsonAoE, packEmpTick, packAssetPrey, packAssetPassHit, packJammerPrey, jammerPassReady, exposedJammers, jammerExposed, jammerIsolated, jammerPeelTargeted, JAM_EXPOSE_RANGE } from './commandAssets.js';
import { requestRtb } from './logistics.js';
import { updateZip, pickHostileAssetTarget, abductionCovered, noteCoveredAbduction, arsenalAoE } from './arsenal.js';
import { steerByIntent } from './ufoRoles.js';
import { elapsedAtShiftFrac } from './shiftClock.js';
import { missionWaveSchedule, missionCrimsonSchedule, missionCrimsonPauseUntil } from './missions.js';
const curNight = () => nightAt(prefs.campaignLevel);
const speedOf = u => u.tier.speed * (u.speedScale || 1) * crimsonSlowMult(u);

function downReaper(cause, u) {
  const r = sim.reaper;
  if (r.down) return;
  r.down = true;
  r.hull = 0;
  r.waypoints = [];
  emit('REAPER_DOWN', { cause, uap: u, x: r.x, z: r.z, y: r.y });
}

const pick = arr => arr[Math.floor(Math.random() * arr.length)];

const CLASS_WEIGHT_TOTAL = UAP_CLASSES.reduce((s, c) => s + (c.spawnWeight || 1), 0);
function pickClass() {
  let r = Math.random() * CLASS_WEIGHT_TOTAL;
  for (const c of UAP_CLASSES) {
    r -= (c.spawnWeight || 1);
    if (r <= 0) return c;
  }
  return UAP_CLASSES[0];
}

const clampAlt = (y, x, z) => {
  let floor = WORLD.flightFloor;
  let ceil = WORLD.flightCeiling;
  if (x != null && z != null) {
    try {
      const map = getActiveMap();
      const lake = inLake(x, z);
      if (map?.usoDip && lake) {
        floor = waterSurfaceAt(x, z) - 4.2;
      } else {
        floor = Math.max(floor, getTerrainHeight(x, z) + 5);
      }
    } catch (_) { /* keep */ }
  }
  return Math.max(floor, Math.min(ceil, y));
};
const horizDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------------------------------------------------------------------------
// Super Highway curves with an arc-length table, so contacts move along them
// at constant speed regardless of how the quadratic's control point bends.
// ---------------------------------------------------------------------------
const LUT_SAMPLES = 64;

export function corridorPoint(hw, t) {
  const m = 1 - t;
  const a = m * m;
  const b = 2 * m * t;
  const c = t * t;
  return {
    x: a * hw.p0.x + b * hw.c.x + c * hw.p1.x,
    y: a * hw.p0.y + b * hw.c.y + c * hw.p1.y,
    z: a * hw.p0.z + b * hw.c.z + c * hw.p1.z
  };
}

function corridorTangent(hw, t) {
  const d = axis => 2 * (1 - t) * (hw.c[axis] - hw.p0[axis]) + 2 * t * (hw.p1[axis] - hw.c[axis]);
  const v = { x: d('x'), y: d('y'), z: d('z') };
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

let corridors = {};
let corridorIds = [];

export function rebuildCorridors() {
  corridors = {};
  for (const hw of LEVEL.superHighways) {
    const cum = [0];
    let prev = corridorPoint(hw, 0);
    for (let i = 1; i <= LUT_SAMPLES; i++) {
      const p = corridorPoint(hw, i / LUT_SAMPLES);
      cum.push(cum[i - 1] + Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z));
      prev = p;
    }
    corridors[hw.id] = { hw, cum, length: cum[LUT_SAMPLES] };
  }
  corridorIds = Object.keys(corridors);
}
rebuildCorridors();

// Arc length -> curve parameter t
function tAtDistance(cor, s) {
  const { cum, length } = cor;
  const d = Math.max(0, Math.min(length, s));
  let lo = 0;
  let hi = LUT_SAMPLES;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < d) lo = mid; else hi = mid;
  }
  const span = cum[hi] - cum[lo] || 1;
  return (lo + (d - cum[lo]) / span) / LUT_SAMPLES;
}

// World position on a lane. The lane offset is horizontal (perpendicular to
// the corridor's ground track), so parallel contacts fly side by side.
function lanePose(lane) {
  const cor = corridors[lane.id];
  const t = tAtDistance(cor, lane.s);
  const p = corridorPoint(cor.hw, t);
  const tan = corridorTangent(cor.hw, t);
  const hLen = Math.hypot(tan.x, tan.z) || 1;
  return {
    x: p.x - (tan.z / hLen) * lane.offset,
    y: p.y,
    z: p.z + (tan.x / hLen) * lane.offset,
    dir: { x: tan.x * lane.dir, y: tan.y * lane.dir, z: tan.z * lane.dir }
  };
}

// ---------------------------------------------------------------------------
// Spawning
// ---------------------------------------------------------------------------
function makeUap(tierKey, pos, vel, lane = null, decoy = false) {
  const cls = pickClass();
  const u = {
    speedScale: curNight().spawn.speedScale,
    id: sim.uapSeq++,
    cls,
    tierKey,
    tier: TIERS[tierKey],
    x: pos.x,
    y: pos.y,
    z: pos.z,
    vx: vel.x,
    vy: vel.y,
    vz: vel.z,
    lane,
    mode: 'flight', // 'lured' | 'hover' | 'falling' are driven by assets.js
    hoverTime: 0,
    burstTimer: 0,
    buzzEmitTimer: 0,
    phase: Math.random() * Math.PI * 2,
    thermalCore: 0.78 + Math.random() * 0.22,
    decoy: !!decoy,
    tint: decoy ? 'amber' : undefined,
    whir: !!cls.whir
  };
  initContact(u);
  return u;
}

function spawnDecoy() {
  const d = LEVEL.decoys;
  if (!d) return;
  const ang = Math.random() * Math.PI * 2;
  const rad = Math.random() * d.radius;
  const x = d.x + Math.cos(ang) * rad;
  const z = d.z + Math.sin(ang) * rad;
  const y = WORLD.flightFloor + 6 + Math.random() * 14;
  const u = makeUap('drifter' in TIERS ? 'drifter' : Object.keys(TIERS)[0], { x, y, z }, { x: 0, y: 0, z: 0 }, null, true);
  u.homeX = d.x;
  u.homeZ = d.z;
  sim.uaps.push(u);
}

function updateDecoys(dt) {
  const d = LEVEL.decoys;
  if (!d) return;
  let n = 0;
  for (const u of sim.uaps) {
    if (!u.decoy) continue;
    n++;
    if (u.mode !== 'flight') continue;
    u.x += Math.cos(u.phase * 0.4 + u.id) * 2.2 * dt;
    u.z += Math.sin(u.phase * 0.35 + u.id) * 2.2 * dt;
    u.y += Math.sin(u.phase * 0.3) * 0.5 * dt;
    const dx = u.x - d.x, dz = u.z - d.z;
    const dd = Math.hypot(dx, dz);
    if (dd > d.radius) { u.x -= (dx / dd) * 4 * dt; u.z -= (dz / dd) * 4 * dt; }
    u.vx = Math.cos(u.phase * 0.4 + u.id);
    u.vz = Math.sin(u.phase * 0.35 + u.id);
  }
  if (sim.phase === 'LIVE') {
    for (; n < d.count; n++) spawnDecoy();
  }
}

function spawnOnCorridor(tierKey, corridorId, startS, dirOpt) {
  const cor = corridors[corridorId];
  const rng = getRng();
  const dir = dirOpt != null ? dirOpt : rng.sign();
  const lane = {
    id: corridorId,
    dir,
    s: startS ?? (dir > 0 ? 0 : cor.length),
    offset: (rng() * 2 - 1) * CORRIDOR.laneSpread
  };
  const pose = lanePose(lane);
  const speed = TIERS[tierKey].speed * curNight().spawn.speedScale;
  sim.uaps.push(makeUap(tierKey, pose, {
    x: pose.dir.x * speed, y: pose.dir.y * speed, z: pose.dir.z * speed
  }, lane));
}

function spawnFromEdge(tierKey) {
  const h = WORLD.half;
  const o = UAP_LIMITS.edgeOffset;
  const rng = getRng();
  const along = (rng() * 2 - 1) * h;
  const edge = rng.int(4);
  const x = edge === 0 ? -h - o : edge === 1 ? h + o : along;
  const z = edge === 2 ? -h - o : edge === 3 ? h + o : along;
  const y = WORLD.flightFloor + rng() * (WORLD.flightCeiling - WORLD.flightFloor);

  const tx = (rng() * 2 - 1) * h * 0.6;
  const tz = (rng() * 2 - 1) * h * 0.6;
  const ang = Math.atan2(tz - z, tx - x);
  const speed = TIERS[tierKey].speed * curNight().spawn.speedScale;
  sim.uaps.push(makeUap(tierKey, { x, y, z }, { x: Math.cos(ang) * speed, y: 0, z: Math.sin(ang) * speed }));
}

export function spawnForeignArv(cls, x, z) {
  const u = makeUap('crimson', { x, y: WORLD.flightFloor + 20, z }, { x: -Math.sign(x) * 10, y: 0, z: -Math.sign(z) * 10 });
  u.cls = cls;
  u.whir = false;
  sim.uaps.push(u);
  return u;
}

export function debugSpawn(tierKey, x, y, z, vx = 0, vz = 0) {
  const u = makeUap(tierKey, { x, y, z }, { x: vx, y: 0, z: vz });
  sim.uaps.push(u);
  return u;
}

// ---------------------------------------------------------------------------
// STALKER.hullFloor, so it teaches the threat without killing the bird. Cannons and Hellfires can
// self-identify on its first close pass below is only a backup, never a requirement.
// ---------------------------------------------------------------------------
// lethality (Mission 1: hullFloor 0, so the passes can kill the Global Hawk). Other nights keep STALKER.
function stalkerCfg() {
  const n = curNight();
  const sp = (n.spawn && n.spawn.stalker) || null;
  const ms = (n.mission && n.mission.stalker) || null;
  if (!sp && !ms) return null;
  return {
    at: (ms && ms.at != null) ? ms.at : (sp && sp.at != null ? sp.at : 25),
    damage: (ms && ms.damage != null) ? ms.damage : STALKER.damage,
    hullFloor: (ms && ms.hullFloor != null) ? ms.hullFloor : STALKER.hullFloor
  };
}

function maybeSpawnStalker() {
  const st = stalkerCfg();
  if (!st || sim.stalkerSpawned || sim.elapsedReal < st.at) return;
  sim.stalkerSpawned = true;
  const rng = getRng();
  const ang = rng() * Math.PI * 2;
  const r = sim.reaper;
  const x = Math.max(-WORLD.half + 10, Math.min(WORLD.half - 10, r.x + Math.cos(ang) * 170));
  const z = Math.max(-WORLD.half + 10, Math.min(WORLD.half - 10, r.z + Math.sin(ang) * 170));
  const u = debugSpawn('evasive', x, 45, z, 0, 0);
  u.stalker = true;
  u.lane = null;
  u.roleSet = true;
  u.abductCool = 1e9;
  u.cls = UAP_CLASSES.find(c => c.id === 'hornet') || u.cls;
  u.stalkState = 'orbit';
  u.stalkT = 5;
  u.stalkAng = ang + Math.PI;
  u.stalkPasses = 0;
  emit('STALKER_INBOUND', u);
}

function stalkTarget(u) {
  const r = sim.reaper;
  const p = sim.pred && sim.pred.state === 'field' ? sim.pred : null;
  const dr = r.down ? Infinity : Math.hypot(r.x - u.x, r.z - u.z);
  const dp = p ? Math.hypot(p.x - u.x, p.z - u.z) : Infinity;
  if (dp < dr) return { o: p, kind: 'pred' };
  return r.down ? null : { o: r, kind: 'gh' };
}

function updateStalker(u, dt) {
  const tgt = stalkTarget(u);
  let wx = 0, wz = 0, wy = 45;
  if (!tgt) {
    u.stalkAng += 0.3 * dt;
    wx = Math.cos(u.stalkAng) * STALKER.speed; wz = Math.sin(u.stalkAng) * STALKER.speed;
  } else {
    const T = tgt.o;
    const dx = T.x - u.x, dz = T.z - u.z;
    const d = Math.hypot(dx, dz) || 1;
    if (u.stalkState === 'orbit') {
      u.stalkT -= dt;
      u.stalkAng = Math.atan2(u.z - T.z, u.x - T.x) + 0.45 * dt;
      const ox = T.x + Math.cos(u.stalkAng) * STALKER.orbit, oz = T.z + Math.sin(u.stalkAng) * STALKER.orbit;
      const ex = ox - u.x, ez = oz - u.z, ed = Math.hypot(ex, ez) || 1;
      const sp = Math.min(STALKER.speed * 1.4, ed * 1.2 + STALKER.speed * 0.6);
      wx = (ex / ed) * sp; wz = (ez / ed) * sp;
      wy = (T.y || 40) + 6;
      if (u.stalkT <= 0) { u.stalkState = 'pass'; u.stalkT = STALKER.passTimeout; emit('STALKER_PASS_START', u); }
    } else if (u.stalkState === 'pass') {
      u.stalkT -= dt;
      wx = (dx / d) * STALKER.passSpeed; wz = (dz / d) * STALKER.passSpeed;
      wy = T.y || 40;
      const d3 = Math.hypot(dx, (T.y || 0) - u.y, dz);
      if (d3 < STALKER.passRange || u.stalkT <= 0) {
        if (d3 < STALKER.passRange) {
          u.stalkPasses += 1;
          if (tgt.kind === 'gh' && !u.identified) { u.identified = true; u.identSource = 'stalker'; }
          u.paintedHostile = true;
          let killed = false;
          const cfg = stalkerCfg() || STALKER;
          const harmless = !(cfg.damage > 0);
          if (tgt.kind === 'gh' && !harmless) {
            if (T.hull == null) T.hull = 100;
            if (T.hull > cfg.hullFloor) T.hull = Math.max(cfg.hullFloor, T.hull - cfg.damage);
            // hullFloor 0: the last pass kills the bird through the normal drone-down path.
            if (T.hull <= 0 && !T.down) { downReaper('hull', u); killed = true; }
          }
          if (!killed) emit('STALKER_PASS', { u, target: tgt.kind, hull: Math.round(sim.reaper.hull ?? 100), harmless });
        }
        u.stalkState = 'break';
        u.stalkT = 2.4;
        u.breakX = -dx / d; u.breakZ = -dz / d;
      }
    } else {
      u.stalkT -= dt;
      wx = (u.breakX || 1) * STALKER.passSpeed; wz = (u.breakZ || 0) * STALKER.passSpeed;
      wy = (T.y || 40) + 10;
      if (u.stalkT <= 0) {
        u.stalkState = 'orbit';
        const ev = STALKER.passEvery;
        u.stalkT = ev[0] + getRng()() * (ev[1] - ev[0]);
      }
    }
  }
  // Smooth velocity (no snaps), then integrate. Keep inside the AO.
  const k = 1 - Math.exp(-3 * dt);
  u.vx += (wx - u.vx) * k;
  u.vz += (wz - u.vz) * k;
  u.x += u.vx * dt;
  u.z += u.vz * dt;
  u.y += (wy - u.y) * (1 - Math.exp(-1.5 * dt));
  const lim = WORLD.half - 5;
  u.x = Math.max(-lim, Math.min(lim, u.x));
  u.z = Math.max(-lim, Math.min(lim, u.z));
}

// (radius ~16) so ufoRoles.js can strike the landed fleet every EVENT.attackEvery s. Stays in the AO.
function updateEventCrimson(u, dt) {
  const S = sim.eventSite || sim.eventPlan;
  if (!S) { updateFree(u, dt, sensorRadius()); return; }
  const g = getTerrainHeight(S.x, S.z);
  const d = horizDist(u, S);
  const sp = TIERS.crimson.speed * (u.speedScale || 1) * crimsonSlowMult(u);
  let tx, tz, ty;
  if (d > 30) { tx = S.x; tz = S.z; ty = g + 22; }
  else {
    u.eventAng = (u.eventAng == null ? Math.atan2(u.z - S.z, u.x - S.x) : u.eventAng) + 0.9 * dt;
    tx = S.x + Math.cos(u.eventAng) * 16; tz = S.z + Math.sin(u.eventAng) * 16; ty = g + 12;
  }
  const ex = tx - u.x, ez = tz - u.z, ed = Math.hypot(ex, ez) || 1;
  const want = Math.min(sp, ed * 2 + 4);
  const k = 1 - Math.exp(-3 * dt);
  u.vx += ((ex / ed) * want - u.vx) * k;
  u.vz += ((ez / ed) * want - u.vz) * k;
  u.x += u.vx * dt;
  u.z += u.vz * dt;
  u.y += (ty - u.y) * (1 - Math.exp(-1.5 * dt));
  const lim = WORLD.half + 6; // may enter from just outside the edge, never leaves
  u.x = Math.max(-lim, Math.min(lim, u.x));
  u.z = Math.max(-lim, Math.min(lim, u.z));
}

// ---------------------------------------------------------------------------
// u.packSlot / u.packHunt / u.packEmp). With a drone up (Global Hawk not down, or the MQ-1 in the
// field) and hunt 'drone', the pack closes on the drone nearest its formation lead and orbits it in
// formation (lead = first live member not mid-pass; the others hold offsets behind / beside it). Every
// PACK.passEvery seconds ONE member (round-robin) breaks out for a stalker-style pass: on the GH a hit
// costs PACK.passDamage hull down to 0 (normal REAPER_DOWN path); on the MQ-1 it costs PACK.predDamage
// of a pack-only hull (u.packHull on sim.pred) and at 0 forces it RTB. A hit may paint THAT craft
// hostile but never identifies it, and never touches its packmates. No drone up (or a flare bait) ->
// the normal crimson AI (updateFree). Remaining members re-form automatically when one is downed.
// ---------------------------------------------------------------------------
let packAI = new Map(); // packId -> { passer, passStartedAt, nextPassAt, turn }
const rr = ab => ab[0] + getRng()() * (ab[1] - ab[0]);

function packMembers(packId) {
  return sim.uaps
    .filter(o => o.pack && o.packId === packId && o.mode !== 'falling' && !o.decoy)
    .sort((a, b) => (a.packSlot ?? 0) - (b.packSlot ?? 0));
}
const isPassing = o => o.packMode === 'pass' || o.packMode === 'break';

function packPrey(lead, ps) {
  // drone only once none remain. Ground assets get a proxy point just above the flight floor.
  const assetTgt = p => {
    if (ps) ps.preyRef = p.ref;
    const R = p.ref;
    const o = p.kind === 'arv' ? R : { x: R.x, y: clampAlt(getTerrainHeight(R.x, R.z) + 6, R.x, R.z), z: R.z };
    return { o, kind: p.kind, ref: R, asset: true };
  };
  if (lead.packHunt === 'assets') {
    const p = packAssetPrey(lead.x, lead.z, ps ? ps.preyRef : null, lead.packPreyFirst || null);
    if (p) return assetTgt(p);
    if (ps) ps.preyRef = null;
  } else if (lead.packHunt && lead.packHunt !== 'drone') return null;
  else if (lead.packPreyFirst === 'arv') {
    const p = packAssetPrey(lead.x, lead.z, ps ? ps.preyRef : null, 'arv', true);
    if (p) return assetTgt(p);
    if (ps) ps.preyRef = null;
  }
  // is destroyed or no longer isolated; isolation is re-checked ~1 s in commandAssets).
  const j = packJammerPrey(lead.x, lead.z, 120, ps ? ps.jamRef : null);
  if (ps) ps.jamRef = j || null;
  if (j) return { o: { x: j.x, y: clampAlt(getTerrainHeight(j.x, j.z) + 6, j.x, j.z), z: j.z }, kind: 'jammer', ref: j, asset: true };
  const t = stalkTarget(lead);
  // A Global Hawk parked at the DUMB for resupply is not "up": hunt the MQ-1 if it is out, else fall back.
  if (t && t.kind === 'gh' && sim.gh && sim.gh.state === 'resupply') {
    const p = sim.pred && sim.pred.state === 'field' ? sim.pred : null;
    return p ? { o: p, kind: 'pred' } : null;
  }
  return t;
}

function packPassHit(u, tgt) {
  const T = tgt.o;
  // A pass may paint THIS craft hostile; it never identifies it and never paints packmates.
  u.paintedHostile = true;
  u.packPasses = (u.packPasses || 0) + 1;
  if (tgt.asset) { packAssetPassHit(u, tgt.kind, tgt.ref); return; }
  if (tgt.kind === 'gh') {
    if (T.hull == null) T.hull = 100;
    T.hull = Math.max(0, T.hull - PACK.passDamage);
    if (T.hull <= 0 && !T.down) { downReaper('hull', u); return; }
    emit('PACK_PASS', { u, target: 'gh', hull: Math.round(T.hull) });
    return;
  }
  // MQ-1: pack-only hull; at 0 it is forced home (never shot down, never an identification).
  if (T.packHull == null) T.packHull = 100;
  T.packHull = Math.max(0, T.packHull - PACK.predDamage);
  let rtb = false;
  if (T.packHull <= 0) {
    const r = requestRtb('pred');
    rtb = Boolean(r && r.ok);
    T.packHull = 100; // patched up at the DUMB
  }
  emit('PACK_PASS', { u, target: 'pred', hull: Math.round(T.packHull), rtb });
}

// Nearest player asset within PACK.empSweep (ground distance) not on EMP rearm, or null.
function packSweepTarget(u) {
  const a = sim.assets;
  if (!a) return null;
  const now = sim.elapsedReal;
  let best = null;
  for (const list of [a.cannons, a.jammers, a.lures, a.teams]) {
    for (const o of list || []) {
      if (!o || o.empReadyAt > now) continue;
      const dist = Math.hypot(o.x - u.x, o.z - u.z);
      if (dist <= PACK.empSweep && (!best || dist < best.dist)) best = { x: o.x, z: o.z, dist };
    }
  }
  return best;
}

// within JAM_EXPOSE_RANGE of a non-isolated exposed jammer send up to ceil(n/2) (>=1) peelers, highest
// packSlot first; the rest keep their normal prey. Sticky per pack (ps.peel); peelers rejoin when the
// jammer is gone, no longer exposed, or isolated (then the whole-pack rule in packPrey applies).
// Sets u.jamPeelRef on peelers, null on everyone else. Once per pack per frame.
function packPeel(packId, ps, members) {
  const now = sim.elapsedReal;
  if (ps.peelAt === now) return;
  ps.peelAt = now;
  const free = m => { if (isPassing(m) || m.packMode === 'peel') m.packMode = 'form'; m.jamPeelRef = null; };
  let pl = ps.peel;
  if (pl && (!jammerExposed(pl.j) || jammerIsolated(pl.j))) {
    for (const o of sim.uaps) if (o.pack && o.packId === packId && o.jamPeelRef) free(o);
    pl = ps.peel = null;
  }
  if (!pl) {
    let best = null, bd = JAM_EXPOSE_RANGE;
    for (const j of exposedJammers()) {
      if (jammerIsolated(j)) continue;
      for (const m of members) {
        const d = Math.hypot(m.x - j.x, m.z - j.z);
        if (d <= bd) { bd = d; best = j; }
      }
    }
    if (best) pl = ps.peel = { j: best, ids: [] };
  }
  if (pl) {
    const ok = m => !m.flareBait && !m.abductee;
    const byId = new Map(members.map(m => [m.id, m]));
    pl.ids = pl.ids.filter(id => byId.has(id) && ok(byId.get(id)));
    const quota = Math.max(1, Math.ceil(members.length / 2));
    const bySlot = members.slice().sort((a, b) => (b.packSlot ?? 0) - (a.packSlot ?? 0));
    for (const m of bySlot) {
      if (pl.ids.length >= quota) break;
      if (pl.ids.includes(m.id) || !ok(m) || Math.hypot(m.x - pl.j.x, m.z - pl.j.z) > JAM_EXPOSE_RANGE) continue;
      m.packMode = 'peel';
      m.peelNextAt = now + pl.ids.length * 3; // stagger the first passes
      pl.ids.push(m.id);
    }
    // Packmates downed: shed the lowest-slot extras so the drone keeps an escort.
    while (pl.ids.length > quota) {
      pl.ids.sort((a, b) => (byId.get(a).packSlot ?? 0) - (byId.get(b).packSlot ?? 0));
      free(byId.get(pl.ids.shift()));
    }
  }
  for (const m of members) {
    if (pl && pl.ids.includes(m.id)) m.jamPeelRef = pl.j;
    else if (m.jamPeelRef) free(m);
  }
  if (pl && pl.ids.length) jammerPeelTargeted(pl.j, pl.ids);
}

function updatePeeler(u, dt, j) {
  const now = sim.elapsedReal;
  const T = { x: j.x, y: clampAlt(getTerrainHeight(j.x, j.z) + 6, j.x, j.z), z: j.z };
  const ty = T.y;
  u.packPreyInfo = { kind: 'jammer', x: Math.round(T.x), z: Math.round(T.z), peel: true };
  let wx = 0, wz = 0, wy = ty + 6;
  const k = 1 - Math.exp(-3 * dt);
  const dx = T.x - u.x, dz = T.z - u.z, d = Math.hypot(dx, dz) || 1;
  if (u.packMode === 'pass') {
    u.packT -= dt;
    wx = (dx / d) * PACK.passSpeed; wz = (dz / d) * PACK.passSpeed; wy = ty;
    const d3 = Math.hypot(dx, ty - u.y, dz);
    if (d3 < PACK.passRange || u.packT <= 0) {
      if (d3 < PACK.passRange) packPassHit(u, { o: T, kind: 'jammer', ref: j, asset: true });
      u.packMode = 'break';
      u.packT = 2.4;
      u.packBreakX = -dx / d; u.packBreakZ = -dz / d;
    }
  } else if (u.packMode === 'break') {
    u.packT -= dt;
    wx = (u.packBreakX || 1) * PACK.passSpeed; wz = (u.packBreakZ || 0) * PACK.passSpeed;
    wy = ty + 10;
    if (u.packT <= 0) { u.packMode = 'peel'; u.peelNextAt = now + rr(PACK.passEvery) * 0.8; }
  } else {
    u.packMode = 'peel';
    u.packAng = Math.atan2(u.z - T.z, u.x - T.x) + 0.4 * dt;
    const ox = T.x + Math.cos(u.packAng) * PACK.orbit, oz = T.z + Math.sin(u.packAng) * PACK.orbit;
    const ex = ox - u.x, ez = oz - u.z, ed = Math.hypot(ex, ez) || 1;
    const sp = Math.min(PACK.speed * 1.4, ed * 1.2 + PACK.speed * 0.6);
    wx = (ex / ed) * sp; wz = (ez / ed) * sp;
    if (now >= (u.peelNextAt || 0) && d < PACK.orbit * 2.2 && u.mode === 'flight' && !u.zip && jammerPassReady(j)) {
      u.packMode = 'pass';
      u.packT = PACK.passTimeout;
      emit('PACK_PASS_START', { u, target: 'jammer', peel: true });
    }
  }
  u.vx += (wx - u.vx) * k;
  u.vz += (wz - u.vz) * k;
  u.vy = 0;
  u.x += u.vx * dt;
  u.z += u.vz * dt;
  u.y = clampAlt(u.y + (wy - u.y) * (1 - Math.exp(-1.5 * dt)), u.x, u.z);
  const lim = WORLD.half - 5;
  u.x = Math.max(-lim, Math.min(lim, u.x));
  u.z = Math.max(-lim, Math.min(lim, u.z));
  return true;
}

// Returns true when the pack AI moved the craft this frame (else the caller runs updateFree).
function updatePack(u, dt) {
  if (u.flareBait || u.abductee) { u.packMode = 'crimson'; return false; }
  const members = packMembers(u.packId);
  if (!members.length) return false;
  let ps = packAI.get(u.packId);
  const pm = u.packPassMult || 1;
  if (!ps) { ps = { passer: null, passStartedAt: 0, nextPassAt: sim.elapsedReal + rr(PACK.passEvery) * pm, turn: 0 }; packAI.set(u.packId, ps); }
  packPeel(u.packId, ps, members);
  if (u.jamPeelRef) return updatePeeler(u, dt, u.jamPeelRef);
  const main = members.filter(m => !m.jamPeelRef);
  if (!main.length) return false;
  const lead = main.find(m => !isPassing(m)) || main[0];
  const tgt = packPrey(lead, ps);
  u.packPreyInfo = tgt ? { kind: tgt.kind, x: Math.round(tgt.o.x), z: Math.round(tgt.o.z) } : null;
  if (!tgt) {
    // No drone up: normal crimson behaviour. A pass in progress is abandoned.
    if (ps.passer === u.id) ps.passer = null;
    u.packMode = 'crimson';
    return false;
  }
  // Leaving the fallback: drop any abduction run so the pack commits to the hunt.
  if (u.packMode === 'crimson' || u.packMode == null) {
    u.packMode = 'form';
    u.abducting = null; u.abductTarget = null;
  }
  const now = sim.elapsedReal;
  // Stale passer (downed, zipped off by a paint, lured, or stuck): release the slot.
  if (ps.passer != null) {
    const p = main.find(m => m.id === ps.passer);
    if (!p || p.mode !== 'flight' || p.zip || !isPassing(p) || now - ps.passStartedAt > PACK.passTimeout + 6) {
      if (p && isPassing(p)) p.packMode = 'form';
      ps.passer = null;
      ps.nextPassAt = Math.max(ps.nextPassAt, now + rr(PACK.passEvery) * 0.5 * pm);
    }
  }
  const T = tgt.o;
  const ty = T.y || 40;
  // Start the next pass (one member at a time, round-robin) once the pack is on the prey.
  const jamHold = tgt.kind === 'jammer' && !jammerPassReady(tgt.ref);
  if (ps.passer == null && !jamHold && now >= ps.nextPassAt && Math.hypot(lead.x - T.x, lead.z - T.z) < PACK.orbit * 2.2) {
    const ready = main.filter(m => m.mode === 'flight' && !m.zip && !m.abductee);
    if (ready.length) {
      const m = ready[ps.turn % ready.length];
      ps.turn += 1;
      ps.passer = m.id;
      ps.passStartedAt = now;
      m.packMode = 'pass';
      m.packT = PACK.passTimeout;
      emit('PACK_PASS_START', { u: m, target: tgt.kind });
    }
  }

  let wx = 0, wz = 0, wy = ty + 6, k = 1 - Math.exp(-3 * dt);
  const dx = T.x - u.x, dz = T.z - u.z, d = Math.hypot(dx, dz) || 1;
  if (u.packMode === 'pass') {
    u.packT -= dt;
    wx = (dx / d) * PACK.passSpeed; wz = (dz / d) * PACK.passSpeed; wy = ty;
    const d3 = Math.hypot(dx, ty - u.y, dz);
    if (d3 < PACK.passRange || u.packT <= 0) {
      if (d3 < PACK.passRange) packPassHit(u, tgt);
      u.packMode = 'break';
      u.packT = 2.4;
      u.packBreakX = -dx / d; u.packBreakZ = -dz / d;
      // EMP craft: break toward the nearest armed asset in sweep range (packEmpTick does the knock-out).
      const sw = u.packEmp ? packSweepTarget(u) : null;
      u.packSweep = sw ? { x: sw.x, z: sw.z } : null;
      if (sw) u.packT = Math.min(6, sw.dist / PACK.passSpeed + 0.6);
    }
  } else if (u.packMode === 'break') {
    u.packT -= dt;
    const sw = u.packSweep;
    if (sw) {
      const sx = sw.x - u.x, sz = sw.z - u.z, sd = Math.hypot(sx, sz) || 1;
      wx = (sx / sd) * PACK.passSpeed; wz = (sz / sd) * PACK.passSpeed;
    } else {
      wx = (u.packBreakX || 1) * PACK.passSpeed; wz = (u.packBreakZ || 0) * PACK.passSpeed;
    }
    wy = ty + 10;
    if (u.packT <= 0) {
      u.packSweep = null;
      u.packMode = 'form';
      if (ps.passer === u.id) { ps.passer = null; ps.nextPassAt = now + rr(PACK.passEvery) * pm; }
    }
  } else if (u === lead) {
    // Formation lead: close on the prey, then orbit it (stalker orbit feel).
    u.packMode = 'form';
    u.packAng = Math.atan2(u.z - T.z, u.x - T.x) + 0.4 * dt;
    const ox = T.x + Math.cos(u.packAng) * PACK.orbit, oz = T.z + Math.sin(u.packAng) * PACK.orbit;
    const ex = ox - u.x, ez = oz - u.z, ed = Math.hypot(ex, ez) || 1;
    const sp = Math.min(PACK.speed * 1.4, ed * 1.2 + PACK.speed * 0.6);
    wx = (ex / ed) * sp; wz = (ez / ed) * sp;
  } else {
    // Wingman: hold a formation slot off the lead (behind, alternating sides).
    u.packMode = 'form';
    const flock = main.filter(m => !isPassing(m));
    const slot = Math.max(1, flock.indexOf(u));
    const lsp = Math.hypot(lead.vx || 0, lead.vz || 0);
    const fx = lsp > 0.5 ? lead.vx / lsp : (T.x - lead.x) / (Math.hypot(T.x - lead.x, T.z - lead.z) || 1);
    const fz = lsp > 0.5 ? lead.vz / lsp : (T.z - lead.z) / (Math.hypot(T.x - lead.x, T.z - lead.z) || 1);
    const rank = Math.ceil(slot / 2), side = slot % 2 ? 1 : -1;
    const F = PACK.formation;
    const px = lead.x - fx * rank * F * 0.8 + (-fz) * side * rank * F;
    const pz = lead.z - fz * rank * F * 0.8 + (fx) * side * rank * F;
    const ex = px - u.x, ez = pz - u.z;
    wx = (lead.vx || 0) + ex * 1.4; wz = (lead.vz || 0) + ez * 1.4;
    const ws = Math.hypot(wx, wz), cap = PACK.speed * 1.8;
    if (ws > cap) { wx *= cap / ws; wz *= cap / ws; }
    wy = (lead.y || ty + 6) + (slot % 2 ? 2 : -2);
    k = 1 - Math.exp(-4 * dt);
  }
  u.vx += (wx - u.vx) * k;
  u.vz += (wz - u.vz) * k;
  u.vy = 0;
  u.x += u.vx * dt;
  u.z += u.vz * dt;
  u.y = clampAlt(u.y + (wy - u.y) * (1 - Math.exp(-1.5 * dt)), u.x, u.z);
  const lim = WORLD.half - 5;
  u.x = Math.max(-lim, Math.min(lim, u.x));
  u.z = Math.max(-lim, Math.min(lim, u.z));
  return true;
}

// window). Leaving the map alive (e.g. a hard push from something else) still fails the mission.
function keepPackInBasin(u, dt) {
  const lim = WORLD.half - WAVE_EDGE_SOFT;
  const push = 44 * dt;
  if (Math.abs(u.x) > lim) u.vx -= Math.sign(u.x) * push * (1 + (Math.abs(u.x) - lim) / WAVE_EDGE_SOFT);
  if (Math.abs(u.z) > lim) u.vz -= Math.sign(u.z) * push * (1 + (Math.abs(u.z) - lim) / WAVE_EDGE_SOFT);
}

export function packCraft() {
  return sim.uaps.filter(u => u.pack).map(u => ({
    id: u.id, packId: u.packId, slot: u.packSlot, x: Math.round(u.x), z: Math.round(u.z), mode: u.mode,
    packMode: u.packMode || null, identified: u.identified === true, paintedHostile: !!u.paintedHostile,
    emp: !!u.packEmp, passes: u.packPasses || 0
  }));
}

export function spawnUap() {
  const table = curNight().spawn.tierTable;
  let tierKey = pick(table);
  if (tierKey === 'crimson' && crimsonPaused()) {
    const calm = table.filter(k => k !== 'crimson');
    tierKey = calm.length ? pick(calm) : 'evasive';
  }
  if (getRng()() < TIERS[tierKey].corridorChance) {
    spawnOnCorridor(tierKey, getRng().pick(corridorIds));
  } else {
    spawnFromEdge(tierKey);
  }
}

// Three contacts already mid-corridor when the shift opens, so the player can
// read the Super Highways during pre-shift planning.
export function seedInitialContacts() {
  sim.uaps = [];
  sim.uapSeq = 1;
  packAI = new Map();
  const sp = curNight().spawn;
  const rng = getRng();
  const ids = rng.shuffle(corridorIds);
  for (let i = 1; i <= sp.seedCount; i++) {
    const id = ids[(i - 1) % ids.length];
    const startS = corridors[id].length * rng.range(0.08, 0.82);
    spawnOnCorridor(sp.tierTable[(i - 1) % sp.tierTable.length], id, startS, rng.sign());
  }
}

// Sensor footprint is horizontal: anything above the ring is in range.
export function getNearestUapInSensor() {
  const r = sim.reaper;
  const range = sensorRadius();
  let best = null;
  let bestDist = Infinity;
  for (const u of sim.uaps) {
    const d = horizDist(u, r);
    if (d <= range && d < bestDist) {
      best = u;
      bestDist = d;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Behaviour
// ---------------------------------------------------------------------------
function breakOffCorridor(u, hardTurn) {
  const pose = lanePose(u.lane);
  u.lane = null;
  let { x: dx, y: dy, z: dz } = pose.dir;
  let speed = speedOf(u);
  if (hardTurn) {
    // Sharp 90° turn in the horizontal plane, with an acceleration burst
    const side = Math.random() < 0.5 ? 1 : -1;
    [dx, dz] = [-dz * side, dx * side];
    dy = (Math.random() - 0.5) * 0.4; // pitch up or down slightly
    speed *= CORRIDOR.evasiveBurst;
    u.burstTimer = 2.5;
  }
  u.vx = dx * speed;
  u.vy = dy * speed;
  u.vz = dz * speed;

  if (horizDist(u, sim.reaper) <= sensorRadius()) emit('CORRIDOR_BREAK', u);
}

function updateOnCorridor(u, dt, painted) {
  const cor = corridors[u.lane.id];
  u.lane.s += u.lane.dir * speedOf(u) * dt;

  // Reached the end of the corridor: carry straight on out of the AO
  if (u.lane.s < 0 || u.lane.s > cor.length) {
    const pose = lanePose(u.lane);
    u.lane = null;
    u.vx = pose.dir.x * speedOf(u);
    u.vy = 0;
    u.vz = pose.dir.z * speedOf(u);
    return;
  }

  const pose = lanePose(u.lane);
  u.x = pose.x;
  u.y = clampAlt(pose.y, pose.x, pose.z);
  u.z = pose.z;
  u.vx = pose.dir.x * speedOf(u);
  u.vy = pose.dir.y * speedOf(u);
  u.vz = pose.dir.z * speedOf(u);

  if (u.tierKey === 'evasive' && painted) {
    breakOffCorridor(u, true);
  } else if (Math.random() < u.tier.deviationRate * dt) {
    breakOffCorridor(u, u.tierKey === 'evasive');
  }
}


// ease (smootherstep displacement, zero velocity at both ends), then settles on its new line.
const smoother = t => t * t * t * (t * (t * 6 - 15) + 10);
function updateJuke(u, dt) {
  if (!JUKE.enabled || u.lane || u.zip || u.abducting || u.decoy || !isNevadaAO()) return;
  const tracked = sim.pod.lockedUapId === u.id || (sim.follow && sim.follow.uapId === u.id);
  if (!tracked) { u.jukeT = null; return; }
  if (u.juke) {
    const j = u.juke;
    const s0 = smoother(Math.min(1, j.t / j.dur));
    j.t += dt;
    const s1 = smoother(Math.min(1, j.t / j.dur));
    u.x += j.dx * (s1 - s0); u.z += j.dz * (s1 - s0); u.y += j.dy * (s1 - s0);
    if (j.t >= j.dur) u.juke = null;
    return;
  }
  if (u.jukeT == null) u.jukeT = rrangeJ(JUKE.every);
  u.jukeT -= dt;
  if (u.jukeT > 0) return;
  u.jukeT = rrangeJ(JUKE.every);
  const r = sim.reaper;
  const lx = u.x - r.x, lz = u.z - r.z; const l = Math.hypot(lx, lz) || 1;
  const side = Math.random() < 0.5 ? 1 : -1;
  const d = rrangeJ(JUKE.dist);
  u.juke = { t: 0, dur: rrangeJ(JUKE.dur), dx: (-lz / l) * side * d, dz: (lx / l) * side * d, dy: (Math.random() - 0.5) * d * 0.3 };
}
const rrangeJ = ab => ab[0] + Math.random() * (ab[1] - ab[0]);

function updateFree(u, dt, range) {
  const r = sim.reaper;
  const dist = horizDist(u, r);
  steerByIntent(u, dt);
  if (u.tierKey === 'evasive' && dist < range * 1.15) {
    const away = Math.atan2(u.z - r.z, u.x - r.x);
    u.vx += Math.cos(away) * UAP_AI.evasiveFlee * dt;
    u.vz += Math.sin(away) * UAP_AI.evasiveFlee * dt;
  } else if (u.tierKey === 'prismatic') {
    const ph = u.phase + u.id * 1.7;
    u.vx += (Math.cos(ph * 0.11) + 0.6 * Math.cos(ph * 0.071 + 1.3)) * UAP_AI.prismaticWobble * dt;
    u.vz += (Math.sin(ph * 0.13) + 0.6 * Math.sin(ph * 0.083 + 0.4)) * UAP_AI.prismaticWobble * dt;
    u.vy += Math.sin(ph * 0.09) * UAP_AI.prismaticVertical * dt;
  } else if (u.tierKey === 'crimson') {
    if (u.abductCool > 0) u.abductCool -= dt;
    if (isGrace(u)) {
      // short grace after paint — no hunt, no abduct
    } else if (!u.abductee && !u.decoy && !u.foreign && !u.stalk && (!u.role || u.role === 'abductor' || !isNevadaAO())) {
      if (!u.abducting && !u.abductTarget && u.abductCool <= 0) {
        if (u.abductHuntT === undefined || (u.abductHuntT -= dt) <= 0) {
          u.abductHuntT = 5 + Math.random() * 4;
          if (Math.random() < 0.4) {
            const huntR = 90;
            const vs = sim.exposure.vehicles.filter(v => !v.airliner && !v.ferry);
            let pick = null, bd = huntR;
            for (const v of vs) {
              const d = horizDist(u, v);
              if (d < bd) { bd = d; pick = v; }
            }
            if (pick) {
              const road = (LEVEL.roads || []).find(rd => rd.id === pick.roadId);
              u.abductTarget = { x: pick.x, z: pick.z, vehicleId: pick.id, place: road?.label || 'the highway', source: 'vehicle' };
            } else {
              const zs = (LEVEL.populatedZones || []).filter(z => z.kind === 'town' || z.kind === 'homestead');
              let zp = null, zd = huntR;
              for (const z of zs) {
                const d = Math.hypot(u.x - z.x, u.z - z.z);
                if (d < zd) { zd = d; zp = z; }
              }
              if (zp) u.abductTarget = { x: zp.x, z: zp.z, zoneId: zp.id, place: zp.name || 'town', source: 'town' };
            }
          }
        }
      }
      if (u.abductTarget && !u.abductee) {
        const at = u.abductTarget;
        if (at.vehicleId) {
          const v = sim.exposure.vehicles.find(q => q.id === at.vehicleId);
          if (!v) u.abductTarget = null;
          else { at.x = v.x; at.z = v.z; }
        }
        if (u.abductTarget && Math.hypot(u.x - at.x, u.z - at.z) < CASE.abductionRange) {
          if (!u.abducting) {
            u.abducting = { x: at.x, z: at.z, t: 0, vehicleId: at.vehicleId, zoneId: at.zoneId, place: at.place, source: at.source };
          }
        }
      }
      if (u.abducting) {
        const ab = u.abducting;
        if (abductionBlockedAt(ab.x, ab.z) || abductionBlockedAt(u.x, u.z)) {
          u.abducting = null;
          u.abductTarget = null;
          u.abductCool = CASE.abductionCooldown;
        }
      }
      if (u.abducting) {
        const ab = u.abducting;
        ab.t += dt;
        u.vx *= 0.9;
        u.vz *= 0.9;
        if (ab.vehicleId) {
          const v = sim.exposure.vehicles.find(q => q.id === ab.vehicleId);
          if (!v) { u.abducting = null; u.abductTarget = null; u.abductCool = CASE.abductionCooldown; }
          else { ab.x = v.x; ab.z = v.z; }
        }
        if (u.abducting && ab.t >= CASE.abductionCharge) {
          u.abductee = { source: ab.source, place: ab.place, zoneId: ab.zoneId };
          if (ab.vehicleId) {
            const i = sim.exposure.vehicles.findIndex(q => q.id === ab.vehicleId);
            if (i >= 0) sim.exposure.vehicles.splice(i, 1);
          }
          u.abducting = null;
          u.abductTarget = null;
          u.abductCool = CASE.abductionCooldown;
          emit('ABDUCTED', u);
          if (isNevadaAO() && abductionCovered(u.x, u.z)) noteCoveredAbduction(u.x, u.z, ab.place);
          else noteAbduction();
          applyCrimsonAoE(u.x, u.z);
          arsenalAoE(u.x, u.z, 32);
        }
      }
    }

    let tgt = null;
    if (u.flareBait && !u.abducting) {
      tgt = { x: u.flareBait.x, y: getTerrainHeight(u.flareBait.x, u.flareBait.z) + 14, z: u.flareBait.z };
    } else if (wantsPursueDrone(u) && !u.abducting) {
      tgt = { x: r.x, y: r.y, z: r.z };
      if (isNevadaAO()) {
        if (u.assetBiasT === undefined || (u.assetBiasT -= dt) <= 0) { u.assetBiasT = 6; u.assetBias = u.paintSource !== 'drone' && Math.random() < 0.35; }
        if (u.assetBias) {
          const o = pickHostileAssetTarget(u);
          if (o) tgt = { x: o.x, y: Math.max(o.y || 0, getTerrainHeight(o.x, o.z) + 8), z: o.z };
        }
      }
    } else if (isNevadaAO() && isHostile(u) && !u.abducting && !u.abductTarget) {
      const o = pickHostileAssetTarget(u);
      if (o) tgt = { x: o.x, y: Math.max(o.y || 0, getTerrainHeight(o.x, o.z) + 8), z: o.z };
    }
    const terrorTgt = (!tgt && u.terror && !u.abducting && (!u.abductTarget || u.terror.state === 'baited'))
      ? crimsonTerror(u, dt, r) : null;
    if (tgt) {
      /* flare / painted pursuit already set */
    } else if (terrorTgt) {
      tgt = terrorTgt;
    } else if (u.abducting) {
      tgt = { x: u.abducting.x, y: getTerrainHeight(u.abducting.x, u.abducting.z) + 12, z: u.abducting.z };
    } else if (u.abductTarget) {
      const at = u.abductTarget;
      tgt = { x: at.x, y: getTerrainHeight(at.x, at.z) + 12, z: at.z };
    } else if (isHostile(u) && dist < range * 1.25) {
      const guns = Array.isArray(sim.assets.cannons) ? sim.assets.cannons : (sim.assets.cannon ? [sim.assets.cannon] : []);
      const lures = Array.isArray(sim.assets.lures) ? sim.assets.lures : (sim.assets.lure ? [sim.assets.lure] : []);
      const tm = sim.assets.team;
      const onGun = guns.some(cn => cn.armed && Math.hypot(r.x - cn.x, r.z - cn.z) < CANNON.range);
      if (u.pursueRoll === undefined || u.pursueRoll < 0 || (u.pursueT = (u.pursueT || 0) - dt) <= 0) {
        u.pursueT = 4;
        u.pursueRoll = Math.random();
      }
      tgt = { x: r.x, y: r.y, z: r.z };
      if (isNevadaAO()) {
        if (u.paintSource !== 'drone' && (onGun || u.pursueRoll < 0.45)) {
          const o = pickHostileAssetTarget(u);
          if (o) tgt = { x: o.x, y: Math.max(o.y || 0, getTerrainHeight(o.x, o.z) + 8), z: o.z };
        }
      } else {
        const others = [...guns, ...lures, ...(tm ? [tm] : []), ...(sim.assets.sams || [])];
        if (others.length && (onGun || u.pursueRoll < 0.35)) {
          const o = others[Math.floor(u.pursueRoll * 997) % others.length];
          tgt = { x: o.x, y: getTerrainHeight(o.x, o.z) + 10, z: o.z };
        }
      }
    }
    if (tgt && !u.abducting) {
      const toward = Math.atan2(tgt.z - u.z, tgt.x - u.x);
      const acc = terrorTgt ? CRIMSON.accel : UAP_AI.crimsonPursue;
      u.vx += Math.cos(toward) * acc * dt;
      u.vz += Math.sin(toward) * acc * dt;
      u.vy += Math.sign(tgt.y - u.y) * acc * 0.5 * dt;
    }
  }

  // San Luis twist: evasive / prismatic contacts break for ridge shadows.
  const map = getActiveMap();
  if (map?.ridgeHide && (u.tierKey === 'evasive' || u.tierKey === 'prismatic') && dist < range * 1.35) {
    let best = 0;
    let bx = 0;
    let bz = 0;
    const ocNow = terrainOcclusion(r.x, r.y, r.z, u.x, u.y, u.z);
    if (ocNow < 0.55) {
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + u.phase;
        const sx = u.x + Math.cos(ang) * 28;
        const sz = u.z + Math.sin(ang) * 28;
        const sy = clampAlt(u.y, sx, sz);
        const oc = terrainOcclusion(r.x, r.y, r.z, sx, sy, sz);
        if (oc > best) { best = oc; bx = Math.cos(ang); bz = Math.sin(ang); }
      }
      if (best > ocNow + 0.08) {
        u.vx += bx * 14 * dt;
        u.vz += bz * 14 * dt;
      }
    }
  }

  // Mackinac twist: evasive / prismatic / crimson contacts dive into the lakes (USOs).
  if (map?.usoDip && (u.tierKey === 'evasive' || u.tierKey === 'prismatic' || u.tierKey === 'crimson')) {
    const lake = inLake(u.x, u.z);
    if (lake) {
      const wy = waterSurfaceAt(u.x, u.z);
      const painted = dist < range * 1.2;
      if (painted || (u.tierKey !== 'passive' && (u.phase % 8) < 3)) {
        u.vy -= 18 * dt;
        if (u.y < wy + 2) u.submerged = true;
      } else if (u.y < wy - 0.5 && !painted) {
        // occasional resurface when not painted
        if ((u.phase % 11) > 8) u.vy += 8 * dt;
      }
    } else {
      u.submerged = false;
    }
  }

  // Crane twist: radar-test beacons attract free contacts.
  const beacons = (LEVEL.landmarks || []).filter(m => m.attract);
  if (beacons.length && (u.tierKey === 'evasive' || u.tierKey === 'prismatic' || u.tierKey === 'passive')) {
    let best = 1e9, bx = 0, bz = 0;
    for (const b of beacons) {
      const d = Math.hypot(u.x - b.x, u.z - b.z);
      if (d < best) { best = d; bx = b.x - u.x; bz = b.z - u.z; }
    }
    if (best < 160 && best > 8) {
      const inv = 10 / best;
      u.vx += bx * inv * dt;
      u.vz += bz * inv * dt;
    }
  }

  if (u.burstTimer > 0) u.burstTimer -= dt;
  const spd = Math.hypot(u.vx, u.vy, u.vz);
  const maxSpd = speedOf(u) * (u.burstTimer > 0
 ? CORRIDOR.evasiveBurst : UAP_AI.maxSpeedMult);
  if (spd > maxSpd) {
    u.vx = (u.vx / spd) * maxSpd;
    u.vy = (u.vy / spd) * maxSpd;
    u.vz = (u.vz / spd) * maxSpd;
  }
  u.x += u.vx * dt;
  u.y = clampAlt(u.y + u.vy * dt, u.x, u.z);
  u.z += u.vz * dt;
  if (u.y >= WORLD.flightCeiling) u.vy *= -0.5;
}

// ---------------------------------------------------------------------------
// Scheduled aggressive crimsons
// ---------------------------------------------------------------------------
const rrange = ab => ab[0] + Math.random() * (ab[1] - ab[0]);

function crimsonTowns() {
  const zs = LEVEL.populatedZones || [];
  const towns = zs.filter(z => z.kind === 'town');
  return towns.length ? towns : zs.filter(z => z.kind === 'homestead');
}

let crimsonSched = null;

function buildCrimsonSchedule() {
  const lvl = prefs.campaignLevel;
  const ms = missionCrimsonSchedule();
  const src = ms || CRIMSON.schedule[lvl] || null;
  const list = (src || []).map(f => elapsedAtShiftFrac(Math.max(0.02, Math.min(0.98, f + (Math.random() * 2 - 1) * CRIMSON.timeJitter))));
  list.sort((a, b) => a - b);
  crimsonSched = { lvl, src, times: list, last: sim.elapsedReal, deferred: 0, spawned: 0 };
}

const CRIMSON_RESUME_STAGGER = 4; // real seconds between deferred arrivals once a pause ends

// staggered so they don't all arrive on the same frame.
function deferCrimsonsForPause() {
  const until = missionCrimsonPauseUntil();
  if (!(until > 0) || sim.elapsedReal >= until) return;
  const ts = crimsonSched.times;
  let k = 0;
  for (let i = 0; i < ts.length; i++) {
    if (ts[i] < until) {
      ts[i] = until + 0.5 + k * CRIMSON_RESUME_STAGGER;
      k += 1;
      crimsonSched.deferred += 1;
    }
  }
  if (k) {
    // Any later arrivals that now collide with the deferred block keep the stagger.
    ts.sort((a, b) => a - b);
    for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] < CRIMSON_RESUME_STAGGER && ts[i - 1] >= until) ts[i] = ts[i - 1] + CRIMSON_RESUME_STAGGER;
  }
}

function updateCrimsonSchedule() {
  const ms = missionCrimsonSchedule();
  if (!ms && missionWaveSchedule()) return;
  if (!crimsonSched || crimsonSched.lvl !== prefs.campaignLevel || crimsonSched.src !== (ms || CRIMSON.schedule[prefs.campaignLevel] || null) || sim.elapsedReal < crimsonSched.last - 0.01) {
    buildCrimsonSchedule();
  }
  crimsonSched.last = sim.elapsedReal;
  deferCrimsonsForPause();
  while (crimsonSched.times.length && sim.elapsedReal >= crimsonSched.times[0]) {
    crimsonSched.times.shift();
    crimsonSched.spawned += 1;
    forceCrimsonInbound();
  }
}

// next (real s of the next single or null), spawned }.
export function crimsonPauseInfo() {
  const until = missionCrimsonPauseUntil();
  const cs = crimsonSched;
  return {
    until,
    active: until > 0 && sim.elapsedReal < until,
    deferred: cs ? cs.deferred : 0,
    pending: cs ? cs.times.length : 0,
    next: cs && cs.times.length ? Math.round(cs.times[0] * 10) / 10 : null,
    spawned: cs ? cs.spawned : 0
  };
}

const crimsonPaused = () => { const u = missionCrimsonPauseUntil(); return u > 0 && sim.elapsedReal < u; };

export function forceCrimsonInbound(townId, opts = {}) {
  const towns = crimsonTowns();
  const town = (townId && towns.find(t => t.id === townId || t.name === townId)) || (towns.length ? pick(towns) : null);
  const before = sim.uaps.length;
  spawnFromEdge('crimson');
  const u = sim.uaps.length > before ? sim.uaps[sim.uaps.length - 1] : null;
  if (!u || u.tierKey !== 'crimson') return null;
  if (town) {
    u.terror = {
      town,
      state: 'inbound',
      t: 0,
      ang: 0,
      dir: Math.random() < 0.5 ? 1 : -1,
      nextStrafe: rrange(CRIMSON.strafeEvery),
      huntT: 3,
      far: 0,
      resume: 15,
      aim: null,
      lastBait: null
    };
  }
  if (!opts.silent) emit('CRIMSON_INBOUND', { town: town ? (town.name || 'TOWN') : 'THE AO', uap: u });
  return u;
}

if (typeof window !== 'undefined') window.forceCrimsonInbound = forceCrimsonInbound;
setWaveSpawner(() => forceCrimsonInbound(null, { silent: true }));

// Returns a steering target for a scheduled crimson, or null.
function crimsonTerror(u, dt, r) {
  const T = u.terror;
  const z = T.town;
  const lures = Array.isArray(sim.assets.lures) ? sim.assets.lures : (sim.assets.lure ? [sim.assets.lure] : []);
  T.t += dt;

  let bait = null;
  if (!r.down && (!isNevadaAO() || isHostile(u))) {
    const d = Math.hypot(u.x - r.x, u.z - r.z);
    if (d < CRIMSON.baitRange) bait = { x: r.x, y: r.y, z: r.z };
  }
  if (!bait) {
    for (const L of lures) {
      if (!L.active) continue;
      const d = Math.hypot(u.x - L.x, u.z - L.z);
      if (d < CRIMSON.lureBaitRange) { bait = { x: L.x, y: getTerrainHeight(L.x, L.z) + 10, z: L.z }; break; }
    }
  }
  if (bait) {
    if (T.state !== 'baited') {
      T.state = 'baited';
      T.resume = rrange(CRIMSON.baitResume);
      T.aim = null;
    }
    T.far = 0;
    T.lastBait = bait;
  }

  if (T.state === 'baited') {
    if (!bait) {
      T.far += dt;
      if (T.far >= T.resume) {
        T.state = 'inbound';
        T.t = 0;
        T.nextStrafe = rrange(CRIMSON.strafeEvery);
        return null;
      }
    }
    return bait || T.lastBait;
  }

  if (T.state === 'inbound') {
    if (Math.hypot(u.x - z.x, u.z - z.z) < CRIMSON.circleRadius * 1.25) {
      T.state = 'circle';
      T.t = 0;
      T.ang = Math.atan2(u.z - z.z, u.x - z.x);
    }
    return { x: z.x, y: getTerrainHeight(z.x, z.z) + 30, z: z.z };
  }

  if (T.state === 'strafe') {
    if (!T.aim) {
      let best = null;
      let bd = CRIMSON.huntRange;
      for (const v of sim.exposure.vehicles) {
        if (v.airliner || v.ferry) continue;
        const d = Math.hypot(u.x - v.x, u.z - v.z);
        if (d < bd) { bd = d; best = v; }
      }
      T.aim = best
        ? { x: best.x, z: best.z, vehicleId: best.id }
        : { x: z.x + (Math.random() - 0.5) * 16, z: z.z + (Math.random() - 0.5) * 16 };
    }
    if (T.aim.vehicleId) {
      const v = sim.exposure.vehicles.find(q => q.id === T.aim.vehicleId);
      if (v) { T.aim.x = v.x; T.aim.z = v.z; }
    }
    const d = Math.hypot(u.x - T.aim.x, u.z - T.aim.z);
    if (d < 14 || T.t > CRIMSON.strafeMax) {
      T.state = 'circle';
      T.t = 0;
      T.nextStrafe = rrange(CRIMSON.strafeEvery);
      T.ang = Math.atan2(u.z - z.z, u.x - z.x);
      T.aim = null;
    }
    return { x: T.aim ? T.aim.x : z.x, y: getTerrainHeight(T.aim ? T.aim.x : z.x, T.aim ? T.aim.z : z.z) + 7, z: T.aim ? T.aim.z : z.z };
  }

  // circle
  T.ang += T.dir * CRIMSON.circleRate * dt;
  T.huntT -= dt;
  if (T.huntT <= 0) {
    T.huntT = 4 + Math.random() * 3;
    if (!u.abductee && !(u.abductCool > 0)) {
      let best = null;
      let bd = CRIMSON.huntRange;
      for (const v of sim.exposure.vehicles) {
        if (v.airliner || v.ferry) continue;
        const d = Math.hypot(u.x - v.x, u.z - v.z);
        if (d < bd) { bd = d; best = v; }
      }
      if (best) {
        const road = (LEVEL.roads || []).find(rd => rd.id === best.roadId);
        u.abductTarget = { x: best.x, z: best.z, vehicleId: best.id, place: road?.label || `the highway`, source: 'vehicle' };
      } else if (Math.random() < 0.5) {
        u.abductTarget = { x: z.x, z: z.z, zoneId: z.id, place: z.name || 'town', source: 'town' };
      }
    }
  }
  if (T.t > T.nextStrafe) {
    T.state = 'strafe';
    T.t = 0;
    T.aim = null;
  }
  return {
    x: z.x + Math.cos(T.ang) * CRIMSON.circleRadius,
    y: getTerrainHeight(z.x, z.z) + 26,
    z: z.z + Math.sin(T.ang) * CRIMSON.circleRadius
  };
}

// after they arrive instead of drifting straight back out. During the roam window a soft inward
// push near the map edge keeps them in play; after it, normal behaviour (and the escape fail) apply.
const WAVE_ROAM_DEFAULT = 90; // real seconds
const WAVE_EDGE_SOFT = 40;    // start pushing back this far inside the map edge
function keepWaveInBasin(u, dt) {
  const ms = missionWaveSchedule();
  const roam = ms && ms[0].roam != null ? ms[0].roam : WAVE_ROAM_DEFAULT;
  if (sim.elapsedReal - (u.missionWaveAt ?? sim.elapsedReal) > roam) return;
  const lim = WORLD.half - WAVE_EDGE_SOFT;
  const push = 36 * dt;
  if (Math.abs(u.x) > lim) u.vx -= Math.sign(u.x) * push * (1 + (Math.abs(u.x) - lim) / WAVE_EDGE_SOFT);
  if (Math.abs(u.z) > lim) u.vz -= Math.sign(u.z) * push * (1 + (Math.abs(u.z) - lim) / WAVE_EDGE_SOFT);
}

export function updateUaps(dt) {
  const r = sim.reaper;
  const range = sensorRadius();
  const live = sim.phase === 'LIVE';

  if (live) {
    const sp = curNight().spawn;
    sim.spawnTimer -= dt;
    const normalCount = sim.uaps.filter(u => !u.decoy).length;
    if (sim.spawnTimer <= 0 && normalCount < sp.maxActive) {
      spawnUap();
      sim.spawnTimer = sp.intervalMin + getRng()() * sp.intervalJitter;
    }
  }

  if (live && isNevadaAO()) maybeSpawnStalker();
  if (live) {
    if (isNevadaAO()) {
      updateWaves(dt);
      if (missionCrimsonSchedule()) updateCrimsonSchedule(dt);
    } else updateCrimsonSchedule(dt);
  }
  updateDecoys(dt);


  const bound = WORLD.half + UAP_LIMITS.cullMargin;
  for (let i = sim.uaps.length - 1; i >= 0; i--) {
    const u = sim.uaps[i];
    u.phase += dt * 3.2;
    if (u.decoy) continue; // decoys handled in updateDecoys
    if (u.mode !== 'flight') continue; // lured / hovering / falling: assets.js

    if (!live) {
      // Gentle pre-shift hover
      u.x += Math.cos(u.phase * 0.5) * 1.6 * dt;
      u.z += Math.sin(u.phase * 0.5) * 1.6 * dt;
      u.y += Math.sin(u.phase * 0.3) * 0.4 * dt;
      continue;
    }

    if (u.eventFleet) continue;
    if (u.zip && updateZip(u, dt)) continue;
    const painted = sim.view === 'POD' && sim.pod.lockedUapId === u.id;
    if (u.eventCrimson) updateEventCrimson(u, dt);
    else if (u.stalker) updateStalker(u, dt);
    else if (u.pack && updatePack(u, dt)) { }
    else if (u.lane) updateOnCorridor(u, dt, painted);
    else updateFree(u, dt, range);
    if (u.pack) { keepPackInBasin(u, dt); packEmpTick(u); }
    else if (u.missionWave) keepWaveInBasin(u, dt);
    updateJuke(u, dt);

    // Hostile buzz: throttled warning + hull damage over time (true 3D distance)
    const d3 = Math.hypot(u.x - r.x, u.y - r.y, u.z - r.z);
    if (!r.down && u.tierKey === 'prismatic' && d3 < CRASH.prismaticCollide) {
      downReaper('collision', u);
    }
    const harmlessStalker = u.stalker && !((stalkerCfg() || STALKER).damage > 0);
    if (!r.down && !u.pack && !harmlessStalker && u.tierKey === 'crimson' && (!isNevadaAO() || isHostile(u))) {
      const nv = isNevadaAO();
      const oneHit = !nv && prefs.campaignLevel > 0 && (curNight().hasAirBase || prefs.campaignLevel >= 2);
      const chunk = cause => {
        if (oneHit) { downReaper(cause, u); return; }
        if (r.hull == null) r.hull = 100;
        r.hull = Math.max(0, r.hull - (nv ? PAINT.harassPass : 34));
        u.passCooldown = 3;
        emit('CRIMSON_PROXIMITY', u);
      };
      if (u.passCooldown > 0) u.passCooldown -= dt;
      if (d3 < CRASH.crimsonCollide) {
        if (!(u.passCooldown > 0)) chunk('collision');
      } else if (d3 < CRASH.shotRange) {
        u.shotCharge = (u.shotCharge || 0) + dt;
        if (u.shotCharge >= CRASH.shotCharge && !(u.passCooldown > 0)) {
          u.shotCharge = 0;
          chunk('shot');
        }
      } else {
        u.shotCharge = 0;
      }
    }
    if (!r.down && u.tierKey === 'crimson' && (!isNevadaAO() || isHostile(u))) {
      const nvB = isNevadaAO();
      if (!u.pack && !harmlessStalker && d3 < (nvB ? PAINT.harassRange : UAP_AI.crimsonBuzzRange)) {
        if (r.hull == null) r.hull = 100;
        r.hull = Math.max(0, r.hull - (nvB ? PAINT.harassDps : 4) * dt);
      }
      if (nvB && live) {
        const closing = d3 < (u.prevD3 == null ? Infinity : u.prevD3) - 0.02;
        u.prevD3 = d3;
        if (d3 < PAINT.warnRange && closing) sim.threat = { at: sim.elapsedReal, d: d3, id: u.id };
      }
    }

    // Cull contacts that leave the AO. If the FLIR pod was locked on this one,
    // the pod controller sees the missing target and auto-ejects.
    if (Math.abs(u.x) > bound || Math.abs(u.z) > bound) {
      sim.uaps.splice(i, 1);
      if (u.missionWave) emit('MISSION_WAVE_ESCAPED', u);
    }
  }

  // Hull depleted by a crimson intercept: reaper goes down (handled in main)
  if (live && !r.down && (r.hull ?? 100) <= 0) downReaper('hull', null);
}

export function nearestUapInfo() {
  const r = sim.reaper;
  let dist = Infinity;
  let whir = false;
  for (const u of sim.uaps) {
    const d = Math.hypot(u.x - r.x, u.y - r.y, u.z - r.z);
    if (d < dist) dist = d;
    if (u.whir && d < 28) whir = true;
  }
  return { dist, whir };
}

export function minUapDistance() {
  const r = sim.reaper;
  let m = Infinity;
  for (const u of sim.uaps) m = Math.min(m, Math.hypot(u.x - r.x, u.y - r.y, u.z - r.z));
  return m;
}
