import { WORLD, LEVEL, UAP_CLASSES, TIERS, ASSET, CASE, SHIFT, WAVE, ROLE, FOREIGN, GIFT, STIGMA, PAINT } from './config.js';
import { sim, prefs, awardScore } from './state.js';
import { emit } from './events.js';
import { isNevadaAO, isGrace, wantsPursueDrone } from './scan.js';
import { nightAt, AIR_BASE } from './campaign.js';
import { publishCivilianPost } from './feed.js';
const banner = (text, warn, dur) => emit('BANNER', { text, warn, dur });
import { getActiveMap } from './maps/runtime.js';
import { inWater } from './terrain.js';
import { elapsedAtShiftFrac, elapsedAtClock } from './shiftClock.js';
import { EVENT } from './config.js';
import { missionEventDef, missionEventRecovered, missionEvent, missionNoGifts } from './missions.js';
import { disinfoCovers } from './arsenal.js';
import { bookLostGear } from './commandAssets.js';

export const BAD_ABDUCT_PENALTY = 600;
let hooks = {};
export function setUfoHooks(h) { hooks = h || {}; }

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const hd = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const nightIdx = () => nightAt(prefs.campaignLevel).index;
const now = () => sim.elapsedReal;
const compass = (x, z) => {
  const a = Math.atan2(x, -z) * 180 / Math.PI;
  return ['NORTH', 'NORTHEAST', 'EAST', 'SOUTHEAST', 'SOUTH', 'SOUTHWEST', 'WEST', 'NORTHWEST'][(Math.round((a + 360) / 45)) % 8];
};

// ---- state
let foreignSched = [];
let foreignFired = 0;
let giftSched = null;
let lastStigmaT = 0;
let rs = { lastNight: -1 };

export function resetUfoRoles() {
  foreignSched = [];
  foreignFired = 0;
  giftSched = null;
  lastStigmaT = 0;
  rs = { lastNight: -1 };
  resetEvent();
  sim.gifts = [];
  sim.stigma = STIGMA.start;
  sim.stigmaMult = 0.55 + 0.45 * (sim.stigma / 100);
  const n = nightIdx();
  const fr = FOREIGN.schedule[n] || [];
  const edges = ['N', 'E', 'S', 'W'];
  foreignSched = fr.map((f, i) => ({
    at: elapsedAtShiftFrac(f + rnd(-0.03, 0.03)),
    edge: pick(edges),
    kind: (i % 2 === 0) ? 'ru' : 'cn',
    fired: false
  }));
}

// Scheduled foreign ARVs, read by intel.js
export function foreignSchedule() { return foreignSched; }

// Gifts predicted by intel are queued here
export function scheduleGift(at, x, z, predicted) {
  const g = { id: 'g' + (sim.gifts.length + 1) + '_' + Math.floor(at), x, z, at, until: 0, predicted: !!predicted, state: 'pending' };
  sim.gifts.push(g);
  return g;
}

// Leaving unfilmed calls hooks.onGiftLeft -> missions.js GIFT_LEFT (mission fail when captureGift is primary).
// One gift, fixed clock times, random valid ground point; hidden from every map layer
// (g.hidden / craft.mapHidden / site.mapHidden) until revealMissionGift().
const missionGiftDef = () => (hooks.missionGiftDef ? hooks.missionGiftDef() : null);

function validGiftPoint(x, z) {
  if (Math.abs(x) > WORLD.half - 30 || Math.abs(z) > WORLD.half - 30) return false;
  if (inWater(x, z)) return false;
  for (const t of (LEVEL.populatedZones || [])) {
    if (Math.hypot(t.x - x, t.z - z) < (t.radius || 30) + 20) return false;
  }
  const ab = LEVEL.airBase || AIR_BASE;
  if (ab && ab.x != null && Math.hypot(ab.x - x, ab.z - z) < 30) return false;
  return true;
}

function pickRoadsideGiftPoint() {
  const roads = (LEVEL.roads || []).filter(r => r && r.traffic && Array.isArray(r.points) && r.points.length >= 2);
  if (!roads.length) return null;
  for (let i = 0; i < 200; i++) {
    const road = pick(roads);
    const k = Math.floor(Math.random() * (road.points.length - 1));
    const a = road.points[k], b = road.points[k + 1];
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
    const t = Math.random();
    const off = rnd(6, 12) * (Math.random() < 0.5 ? -1 : 1);
    const x = a.x + dx * t + (-dz / len) * off, z = a.z + dz * t + (dx / len) * off;
    if (validGiftPoint(x, z) && roadsideClear(road, x, z)) return { x, z, roadId: road.id, roadLabel: road.label || road.id };
  }
  for (const strict of [true, false]) {
    for (const road of roads) {
      for (let k = 0; k < road.points.length - 1; k++) {
        const a = road.points[k], b = road.points[k + 1];
        const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
        for (const t of [0.25, 0.5, 0.75]) {
          for (const off of [9, -9]) {
            const x = a.x + dx * t + (-dz / len) * off, z = a.z + dz * t + (dx / len) * off;
            if (validGiftPoint(x, z) && (!strict || roadsideClear(road, x, z))) return { x, z, roadId: road.id, roadLabel: road.label || road.id };
          }
        }
      }
    }
  }
  return null;
}

function distToRoad(road, x, z) {
  let best = Infinity;
  const pts = road.points || [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const vx = b.x - a.x, vz = b.z - a.z;
    const L2 = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / L2));
    best = Math.min(best, Math.hypot(a.x + vx * t - x, a.z + vz * t - z));
  }
  return best;
}

function roadsideClear(road, x, z) {
  const own = distToRoad(road, x, z);
  for (const r of (LEVEL.roads || [])) {
    if (!r || r === road || (road.id != null && r.id === road.id) || !Array.isArray(r.points)) continue;
    const d = distToRoad(r, x, z);
    if (d < 14 || d <= own) return false;
  }
  return true;
}

function pickGiftPoint() {
  const d = missionGiftDef();
  if (d && d.nearRoad) { const p = pickRoadsideGiftPoint(); if (p) return p; }
  for (let i = 0; i < 200; i++) {
    const x = rnd(-0.8, 0.8) * WORLD.half, z = rnd(-0.8, 0.8) * WORLD.half;
    if (validGiftPoint(x, z)) return { x, z };
  }
  return { x: 0, z: WORLD.half * 0.4 };
}

function ensureMissionGift() {
  const d = missionGiftDef();
  if (!d || giftSched) return;
  giftSched = true; // also suppresses the random nightly gift
  const p = pickGiftPoint();
  const g = scheduleGift(elapsedAtClock(d.at || '03:00'), p.x, p.z, false);
  g.mission = true;
  g.hidden = true;
  g.leaveAt = elapsedAtClock(d.leaves || '03:30');
  g.atClock = d.at || '03:00';
  g.leavesClock = d.leaves || '03:30';
  if (p.roadId) { g.roadId = p.roadId; g.roadLabel = p.roadLabel; }
}

function setGiftHidden(g, hidden) {
  g.hidden = hidden;
  if (g.craft) g.craft.mapHidden = hidden;
  if (g.craft) for (const s of (sim.sites || [])) if (s.uapId === g.craft.id) s.mapHidden = hidden;
}

// The Mission 2 gift (or null). Schedules it on first call if the mission wants one.
export function missionGift() {
  ensureMissionGift();
  return (sim.gifts || []).find(g => g.mission) || null;
}

// Reveal: un-hide and show the predicted-gift marker. Returns { gift, dir, near } or null.
export function revealMissionGift() {
  const g = missionGift();
  if (!g) return null;
  g.predicted = true;
  setGiftHidden(g, false);
  let near = null, nd = 1e9;
  for (const t of (LEVEL.populatedZones || [])) {
    const d = Math.hypot(t.x - g.x, t.z - g.z);
    if (t.name && d < nd) { nd = d; near = t; }
  }
  return { gift: g, dir: compass(g.x, g.z), near: near && nd < 140 ? near.name : null };
}

function edgePoint(edge) {
  const h = WORLD.half + 10;
  const t = rnd(-0.6, 0.6) * WORLD.half;
  if (edge === 'N') return { x: t, z: -h };
  if (edge === 'S') return { x: t, z: h };
  if (edge === 'E') return { x: h, z: t };
  return { x: -h, z: t };
}
const EDGE_NAME = { N: 'NORTH', S: 'SOUTH', E: 'EAST', W: 'WEST' };

// ---- friendly assets
function friendlyAssets() {
  const a = sim.assets || {};
  const out = [];
  const add = (kind, list) => {
    for (const r of (list || [])) {
      if (!r || r.destroyed || (r.disabledUntil && now() < r.disabledUntil)) continue;
      out.push({ kind, ref: r, x: r.x, z: r.z });
    }
  };
  add('cannon', a.cannons); add('radar', a.radars); add('lure', a.lures); add('sam', a.sams);
  add('team', a.teams); add('jammer', a.jammers); add('arv', (a.arvs || []).filter(v => v.state !== 'falling'));
  return out;
}

function disableAsset(u, tgt) {
  const r = tgt.ref;
  r.disabledUntil = now() + ROLE.disableTime;
  if (tgt.kind === 'radar') {
    r.hp = (r.hp == null ? ASSET.radar.hp : r.hp) - 1;
    if (r.hp <= 0) { r.destroyed = true; if (bookLostGear('radar', r)) return; }
  }
  const who = u.foreign ? (u.foreign === 'ru' ? 'SOKOL-K' : 'TIANLONG') : 'STALKER ' + (u.cls ? u.cls.name : '');
  banner(`ASSET DISABLED — ${tgt.kind.toUpperCase()} (${who})`, true, 3);
}

// ---- intent steering (Nevada flight-mode, free contacts)
function interestPoints() {
  const pts = [];
  for (const a of friendlyAssets()) pts.push({ x: a.x, z: a.z });
  const m = getActiveMap();
  if (m && m.dumb) pts.push({ x: m.dumb.x, z: m.dumb.z });
  const ab = LEVEL.airBase || AIR_BASE;
  if (ab && ab.x != null) pts.push({ x: ab.x, z: ab.z });
  for (const z of (LEVEL.populatedZones || [])) if (z.kind === 'town') pts.push({ x: z.x, z: z.z });
  return pts;
}

export function steerByIntent(u, dt) {
  if (!isNevadaAO() || sim.phase !== 'LIVE') return;
  if (u.decoy || u.lane || u.mode !== 'flight' || u.zip) return;
  if (u.abductTarget || u.abducting || u.abductee || wantsPursueDrone(u) || isGrace(u)) return;
  if (u.stalk && u.stalk.phase === 'strike') return;
  if (u.stalk || u.harass || u.foreign || u.gift || u.terror) return;
  const k = u.tierKey;
  const spd = Math.hypot(u.vx, u.vz) || 1;
  const rot = ang => {
    const c = Math.cos(ang), s = Math.sin(ang);
    const nx = u.vx * c - u.vz * s, nz = u.vx * s + u.vz * c;
    u.vx = nx; u.vz = nz;
  };
  if (u.turnLeft) {
    const rate = k === 'crimson' ? 4.5 : 1.3;
    const st = Math.sign(u.turnLeft) * Math.min(Math.abs(u.turnLeft), rate * dt);
    rot(st); u.turnLeft -= st;
    if (Math.abs(u.turnLeft) < 1e-4) u.turnLeft = 0;
  }
  u.intT = (u.intT == null ? rnd(1, 3) : u.intT) - dt;
  if (k === 'passive') {
    rot(Math.sin(u.phase * 0.3) * 0.05 * dt);
    const want = TIERS.passive.speed * (u.speedScale || 1) * 0.8;
    const f = Math.min(1, dt * 0.8);
    const s2 = spd + (want - spd) * f;
    u.vx *= s2 / spd; u.vz *= s2 / spd;
  } else if (k === 'evasive' || k === 'prismatic') {
    if (u.intT <= 0) { u.intT = rnd(2.5, 5); u.turnLeft = (u.turnLeft || 0) + (Math.random() - 0.5) * 1.6; }
    if (k === 'prismatic') u.vy += Math.sin(u.phase * 0.22) * 1.5 * dt;
  } else if (k === 'crimson') {
    if (u.intT <= 0 || u.legT == null) {
      u.intT = rnd(2.5, 5);
      // right-angle turn; prefer the side whose leg overflies the most interesting points
      const heading = Math.atan2(u.vz, u.vx);
      const pts = interestPoints();
      let bestSide = Math.random() < 0.5 ? 1 : -1, bestScore = -1;
      for (const side of [1, -1]) {
        const a = heading + side * Math.PI / 2;
        const dx = Math.cos(a), dz = Math.sin(a);
        let sc = 0;
        for (const p of pts) {
          const rx = p.x - u.x, rz = p.z - u.z;
          const along = rx * dx + rz * dz;
          const off = Math.abs(rx * -dz + rz * dx);
          if (along > 0 && along < 160 && off < 22) sc += 1;
        }
        if (sc > bestScore) { bestScore = sc; bestSide = side; }
      }
      u.turnLeft = bestSide * Math.PI / 2;
      u.legT = 1;
    }
    const want = TIERS.crimson.speed * (u.speedScale || 1);
    const s2 = spd + (want - spd) * Math.min(1, dt);
    u.vx *= s2 / spd; u.vz *= s2 / spd;
  }
}

// ---- stalkers / foreign / harassers
function isStalker(u) { return u.cls && (u.cls.role === 'stalker' || u.role === 'stalker'); }

function assignRole(u) {
  if (u.roleSet) return;
  u.roleSet = true;
  const c = u.cls;
  if (!c) return;
  u.role = c.role;
  if (c.role === 'wildcard') u.role = pick(['stalker', 'abductor']);
}

function updateStalker(u, dt) {
  if (u.mode !== 'flight' || u.zip || u.abductee || u.abducting) return;
  if (isGrace(u) || wantsPursueDrone(u)) { return; }
  const st = u.stalk;
  if (!st) {
    if ((u.stalkCool = (u.stalkCool || 0) - dt) > 0) return;
    const list = friendlyAssets();
    let best = null, bd = ROLE.stalkSearch;
    for (const a of list) { const d = hd(u, a); if (d < bd) { bd = d; best = a; } }
    if (best) {
      u.stalk = { kind: best.kind, ref: best.ref, t: rnd(ROLE.shadowTime[0], ROLE.shadowTime[1]), phase: 'shadow', ang: Math.random() * 6.28, r: rnd(18, 28) };
      u.harass = null;
    }
    return;
  }
  const ref = st.ref;
  if (!ref || ref.destroyed || (ref.disabledUntil && now() < ref.disabledUntil)) { u.stalk = null; u.stalkCool = 6; return; }
  st.t -= dt;
  let tx, tz, ty, acc = 26;
  const ground = hooks.getTerrainHeight ? hooks.getTerrainHeight(ref.x, ref.z) : 0;
  if (st.phase === 'shadow') {
    st.ang += dt * 0.35;
    tx = ref.x + Math.cos(st.ang) * st.r; tz = ref.z + Math.sin(st.ang) * st.r; ty = ground + 16;
    if (st.t <= 0 && nightIdx() >= 2) st.phase = 'strike';
    else if (st.t <= 0) { u.stalk = null; u.stalkCool = 15; return; }
  } else {
    tx = ref.x; tz = ref.z; ty = ground + 4; acc = 48;
    const damp = Math.max(0, 1 - 2.5 * dt); u.vx *= damp; u.vz *= damp;
    if (hd(u, ref) < 9) {
      disableAsset(u, st);
      u.stalk = null;
      u.stalkCool = rnd(ROLE.cooldown[0], ROLE.cooldown[1]);
      return;
    }
  }
  const a = Math.atan2(tz - u.z, tx - u.x);
  u.vx += Math.cos(a) * acc * dt;
  u.vz += Math.sin(a) * acc * dt;
  u.vy += Math.sign(ty - u.y) * acc * 0.4 * dt;
}

// Orbs harass road vehicles when no target is near.
function updateHarass(u, dt) {
  if (u.cls.id !== 'orb' || u.mode !== 'flight' || u.stalk || u.abductee || u.abducting || isGrace(u) || wantsPursueDrone(u)) return;
  u.postCool = Math.max(0, (u.postCool || 0) - dt);
  const h = u.harass;
  if (!h) {
    if (u.postCool > 0) return;
    if (friendlyAssets().some(a => hd(u, a) < ROLE.harassClear)) return;
    const vs = (sim.exposure.vehicles || []).filter(v => !v.airliner && !v.ferry);
    let best = null, bd = 1e9;
    for (const v of vs) { const d = hd(u, v); if (d < bd) { bd = d; best = v; } }
    if (best) u.harass = { vid: best.id, t: 0, buzz: 0, posted: false };
    return;
  }
  const v = (sim.exposure.vehicles || []).find(q => q.id === h.vid);
  if (!v) { u.harass = null; return; }
  const g = hooks.getTerrainHeight ? hooks.getTerrainHeight(v.x, v.z) : 0;
  const a = Math.atan2(v.z - u.z, v.x - u.x);
  u.vx += Math.cos(a) * 22 * dt; u.vz += Math.sin(a) * 22 * dt;
  u.vy += Math.sign(g + 6 - u.y) * 10 * dt;
  if (hd(u, v) < 12) {
    h.buzz += dt;
    if (h.buzz >= (h.need = h.need || rnd(4, 6)) && !h.posted) {
      h.posted = true;
      const road = (LEVEL.roads || []).find(rd => rd.id === v.roadId);
      publishCivilianPost({
        source: 'vehicle', kind: 'hover', place: road ? road.label : 'the highway', road: v.roadId,
        x: v.x, z: v.z, penaltyMult: 0.6,
        text: pick([
          'something just paced my truck for a full minute on the highway',
          'glowing ball sat on my hood line for like 5 seconds then bolted',
          'did anyone else get buzzed by a light on the road just now'
        ])
      });
      u.harass = null;
      u.postCool = ROLE.postCooldown;
    }
  }
}

// ---- foreign ARVs
function spawnForeign(entry) {
  const id = entry.kind === 'ru' ? 'arv-ru' : 'arv-cn';
  const cls = UAP_CLASSES.find(c => c.id === id);
  if (!cls || !hooks.spawnForeign) return;
  const p = edgePoint(entry.edge);
  const u = hooks.spawnForeign(cls, p.x, p.z);
  if (!u) return;
  u.foreign = entry.kind;
  u.role = 'foreign';
  u.roleSet = true;
  u.foreignT = 0;
  banner(`FOREIGN ARV INBOUND FROM THE ${EDGE_NAME[entry.edge]}`, true, 4);
  emit('FOREIGN_ARV', { kind: entry.kind, edge: entry.edge });
}

function updateForeign(u, dt) {
  if (u.mode !== 'flight') return;
  u.foreignT += dt;
  const st = u.stalk;
  if (!st && !u.loiter) {
    if ((u.fCool = (u.fCool || 0) - dt) > 0) return;
    const m = getActiveMap();
    const anchors = [];
    if (m && m.dumb) anchors.push({ x: m.dumb.x, z: m.dumb.z });
    const ab = LEVEL.airBase || AIR_BASE;
    if (ab && ab.x != null) anchors.push({ x: ab.x, z: ab.z });
    if (anchors.length && Math.random() < 0.5) u.loiter = { ...pick(anchors), t: FOREIGN.loiterTime };
    else {
      const l = friendlyAssets();
      if (l.length) { const b = pick(l); u.stalk = { kind: b.kind, ref: b.ref, t: rnd(10, 20), phase: 'shadow', ang: Math.random() * 6.28, r: 24 }; }
      else u.loiter = { x: 0, z: 0, t: 8 };
    }
    return;
  }
  if (u.loiter) {
    const L = u.loiter;
    L.t -= dt;
    const a = Math.atan2(L.z - u.z, L.x - u.x);
    const d = hd(u, L);
    const k = d > 20 ? 24 : 6;
    u.vx += Math.cos(a) * k * dt; u.vz += Math.sin(a) * k * dt;
    if (d < 20) { u.vx += -Math.sin(a) * 16 * dt; u.vz += Math.cos(a) * 16 * dt; }
    if (L.t <= 0) {
      u.loiter = null;
      const l = friendlyAssets();
      let b = null, bd = 1e9;
      for (const q of l) { const dd = Math.hypot(q.x - L.x, q.z - L.z); if (dd < bd) { bd = dd; b = q; } }
      if (b) u.stalk = { kind: b.kind, ref: b.ref, t: 0, phase: 'strike', ang: 0, r: 20 };
      else u.fCool = 5;
    }
  }
  if (u.stalk) updateStalkerCore(u, dt);
}
function updateStalkerCore(u, dt) {
  // Foreign ARVs reuse the stalker routine without the role gate.
  updateStalker(u, dt);
}

// ---- abductee outcomes
function updateAbductee(u, dt) {
  const ab = u.abductee;
  if (!ab || u.foreign) return;
  if (ab.good == null) {
    ab.good = Math.random() < ROLE.goodAbductChance;
    ab.t = 0;
    ab.dropAt = rnd(12, 20);
  }
  ab.t += dt;
  if (ab.good) {
    if (!ab.drop && ab.t >= ab.dropAt) {
      const towns = (LEVEL.populatedZones || []).filter(z => z.kind === 'town' || z.kind === 'homestead');
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * 6.28, r = rnd(40, 120);
        const x = u.x + Math.cos(a) * r, z = u.z + Math.sin(a) * r;
        if (Math.abs(x) > WORLD.half - 20 || Math.abs(z) > WORLD.half - 20) continue;
        if (towns.some(t => Math.hypot(t.x - x, t.z - z) < (t.radius || 30) + 10)) continue;
        ab.drop = { x, z };
        break;
      }
      if (!ab.drop) ab.dropAt += 4;
    }
    if (ab.drop) {
      const g = hooks.getTerrainHeight ? hooks.getTerrainHeight(ab.drop.x, ab.drop.z) : 0;
      const a = Math.atan2(ab.drop.z - u.z, ab.drop.x - u.x);
      u.vx += Math.cos(a) * 28 * dt; u.vz += Math.sin(a) * 28 * dt;
      u.vy += Math.sign(g + 6 - u.y) * 14 * dt;
      if (hd(u, ab.drop) < 8) {
        const info = { x: ab.drop.x, z: ab.drop.z, place: ab.place, good: true };
        if (hooks.createDropoff) hooks.createDropoff(ab.drop.x, ab.drop.z, info, u);
        u.abductee = null;
        banner(`ABDUCTEE RELEASED NEAR ${compass(ab.drop.x, ab.drop.z)}`, false, 4);
      }
    }
  } else if (!ab.lost) {
    const out = Math.abs(u.x) > WORLD.half - 8 || Math.abs(u.z) > WORLD.half - 8;
    if (ab.t >= ROLE.badAbductTime || out) {
      ab.lost = true;
      awardScore(-BAD_ABDUCT_PENALTY, { kind: 'abduct', label: 'ABDUCTEE TAKEN — NOT RETURNED' });
      banner('ABDUCTEE TAKEN — NOT RETURNED', true, 3.5);
    }
  }
}

// ---- gifts
function updateGifts(dt) {
  const n = nightIdx();
  ensureMissionGift();
  if (n >= 1 && !giftSched && !missionNoGifts()) {
    giftSched = true;
    const p = { x: rnd(-0.55, 0.55) * WORLD.half, z: rnd(-0.55, 0.55) * WORLD.half };
    scheduleGift(elapsedAtShiftFrac(rnd(GIFT.shiftFrac[0], GIFT.shiftFrac[1])), p.x, p.z, false);
  }
  for (const g of sim.gifts) {
    if (g.state === 'pending' && now() >= g.at - (g.mission ? 20 : GIFT.leadTime)) {
      g.state = 'inbound';
      const craft = hooks.spawnGiftCraft ? hooks.spawnGiftCraft(g.x, g.z, { near: !!g.mission }) : null;
      g.craft = craft || null;
      if (craft) {
        craft.gift = g.id; craft.giftTarget = { x: g.x, z: g.z };
        craft.tierKey = 'passive'; craft.tier = TIERS.passive;
        craft.latentHostile = false; craft.paintedHostile = false; craft.hostileAt = null;
        if (g.mission) craft.mapHidden = !!g.hidden;
      } else g.state = 'gone';
    }
    if (g.state === 'inbound') {
      const u = g.craft;
      if (!u || !sim.uaps.includes(u)) { g.state = 'gone'; if (g.mission && hooks.onGiftLeft) hooks.onGiftLeft(g); continue; }
      const g0 = hooks.getTerrainHeight ? hooks.getTerrainHeight(g.x, g.z) : 0;
      const d = hd(u, g);
      const a = Math.atan2(g.z - u.z, g.x - u.x);
      const sp = Math.min(TIERS.passive.speed * (u.speedScale || 1), 4 + d * 0.6);
      u.vx = Math.cos(a) * sp; u.vz = Math.sin(a) * sp;
      u.vy = Math.max(-8, Math.min(8, (g0 + 8 - u.y) * 0.6));
      const early = g.mission && now() < g.at;
      if (early && d < 3) { u.vx = u.vz = 0; }
      u.x += u.vx * dt; u.z += u.vz * dt; u.y += u.vy * dt;
      u.mode = 'flight';
      u.giftFlying = true;
      if (d < 3 && !early) {
        u.mode = 'landed';
        u.vx = u.vy = u.vz = 0;
        u.y = g0 + (u.cls.size || 3) * 0.3;
        g.state = 'landed';
        g.until = g.mission && g.leaveAt != null ? Math.max(now() + 1, g.leaveAt) : now() + GIFT.window;
        if (hooks.landGift) {
          const site = hooks.landGift(u, g);
          if (site && g.hidden) site.mapHidden = true;
        }
        const plc = compass(g.x, g.z);
        if (!g.hidden) {
          const win = Math.round(g.until - now());
          banner(g.mission ? `GIFT LANDING — ${plc} — LEAVES ${g.leavesClock}` : `GIFT LANDING — ${plc} — ${win}s WINDOW`, false, 4);
        }
        emit('GIFT_LANDED', g);
        if (!g.hidden && sim.phase === 'LIVE') emit('LANDING_SEEN', { id: u.id });
      }
    } else if (g.state === 'landed') {
      const u = g.craft;
      if (!u || !sim.uaps.includes(u)) { g.state = 'taken'; continue; }
      if (u.secured || (hooks.giftSecured && hooks.giftSecured(g))) {
        g.state = 'taken';
        if (hooks.onGiftCaptured) hooks.onGiftCaptured(g);
        continue;
      }
      if (now() >= g.until) {
        g.state = 'gone';
        if (hooks.liftGift) hooks.liftGift(u, g);
        else { u.mode = 'flight'; u.vy = 6; u.vx = (u.x > 0 ? 1 : -1) * 18; }
        if (hooks.onGiftLeft) hooks.onGiftLeft(g);
      }
    }
  }
}

// mission.event = { at, fleet, leaves, zones[], estimateRadius, scatter, attackDelay, recoverNeeded, heatFail }.
// resetEvent (via resetUfoRoles) picks a zone -> sim.eventEstimate (visible pre-shift) and a hidden
// landing point -> sim.eventPlan. LIVE: the fleet spawns ~15 s before `at`, hovers over its spots
// and sets down at `at` (hooks.landEventCraft -> intact site, eventFleet). sim.eventSite is set on the
// LEGACY FIX intel card or at touchdown. `attackDelay` s after touchdown one crimson (eventCrimson)
// comes in from the nearest edge (steered in uaps.js) and every EVENT.attackEvery s wrecks one landed
// fleet craft (hooks.wreckEventCraft). sim.eventHeat (0-100) rises per uncovered fleet site; fleet
// craft still down at `leaves` lift off. Mission tally / fails live in missions.js.
let ev = null;
const FLEET_SPACING = 10;
const FLEET_LEAD = 15; // real seconds before `at` the fleet appears

export function gridRef(x, z) {
  const cell = 50;
  const col = Math.max(0, Math.min(11, Math.floor((x + WORLD.half) / cell)));
  const row = Math.max(0, Math.min(11, Math.floor((z + WORLD.half) / cell)));
  return `GRID ${'ABCDEFGHIJKL'[col]}${row + 1}`;
}
// Nearest named populated place within `max` units, or null.
export function nearPlace(x, z, max = 140) {
  let near = null, nd = 1e9;
  for (const t of (LEVEL.populatedZones || [])) {
    const d = Math.hypot(t.x - x, t.z - z);
    if (t.name && d < nd) { nd = d; near = t; }
  }
  return near && nd < max ? near.name : null;
}

function validEventPoint(x, z) {
  if (Math.abs(x) > 280 || Math.abs(z) > 280) return false;
  if (inWater(x, z)) return false;
  for (const t of (LEVEL.populatedZones || [])) {
    if (t.kind !== 'town' && t.kind !== 'homestead') continue;
    if (Math.hypot(t.x - x, t.z - z) < (t.radius || 30) + 15) return false;
  }
  return true;
}

function resetEvent() {
  ev = null;
  sim.eventEstimate = null;
  sim.eventPlan = null;
  sim.eventSite = null;
  sim.eventHeat = 0;
  const d = missionEventDef();
  if (!d || !Array.isArray(d.zones) || !d.zones.length) return;
  const zone = pick(d.zones);
  const sc = d.scatter || 45;
  let p = null;
  for (let i = 0; i < 300 && !p; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * sc;
    const x = zone.x + Math.cos(a) * r, z = zone.z + Math.sin(a) * r;
    // keep the whole cluster clear of towns
    if (validEventPoint(x, z) && validEventPoint(x + FLEET_SPACING * 1.3, z) && validEventPoint(x - FLEET_SPACING * 1.3, z)
      && validEventPoint(x, z + FLEET_SPACING * 1.3) && validEventPoint(x, z - FLEET_SPACING * 1.3)) p = { x, z };
  }
  if (!p) p = { x: Math.max(-280, Math.min(280, zone.x)), z: Math.max(-280, Math.min(280, zone.z)) };
  sim.eventEstimate = { x: zone.x, z: zone.z, r: d.estimateRadius || 70, label: zone.label };
  sim.eventPlan = { x: p.x, z: p.z, zoneId: zone.id };
  ev = {
    def: d, zone,
    state: 'pending',       // pending -> inbound -> landed -> gone
    fleet: [],              // craft objects
    spots: [],
    landedAt: null,
    crimson: null, crimsonSpawned: false, nextAttack: 0,
    heatAcc: 0, checkAcc: 0, leftAnnounced: false, downAnnounced: false,
    spook: null,
    landTimes: {},
    siteSeen: {}
  };
}

// LEGACY FIX intel card: reveals the exact spot early. Returns { x, z, grid, label, atClock } or null.
export function revealEventSite() {
  if (!ev || !sim.eventPlan) return null;
  sim.eventSite = { x: sim.eventPlan.x, z: sim.eventPlan.z };
  return { x: sim.eventPlan.x, z: sim.eventPlan.z, grid: gridRef(sim.eventPlan.x, sim.eventPlan.z), label: ev.zone.label, atClock: ev.def.at || '00:30' };
}

const fleetAlive = () => (ev ? ev.fleet.filter(u => sim.uaps.includes(u)) : []);

function spawnFleet() {
  if (!ev || ev.state !== 'pending' || !hooks.spawnEventCraft) return;
  ev.state = 'inbound';
  const n = Math.max(1, ev.def.fleet || 5);
  const P = sim.eventPlan;
  const inA = Math.atan2(-P.z, -P.x) + (Math.random() - 0.5) * 1.0; // come in from the map-centre side
  for (let i = 0; i < n; i++) {
    let sx = P.x, sz = P.z;
    if (i > 0) {
      const a = (i - 1) * (Math.PI * 2 / Math.max(1, n - 1)) + rnd(-0.3, 0.3);
      const r = FLEET_SPACING * rnd(0.9, 1.25);
      sx += Math.cos(a) * r; sz += Math.sin(a) * r;
    }
    ev.spots.push({ x: sx, z: sz });
    const u = hooks.spawnEventCraft(P.x + Math.cos(inA) * 80 + rnd(-8, 8), P.z + Math.sin(inA) * 80 + rnd(-8, 8));
    if (!u) continue;
    u.eventFleet = true;
    u.eventSpot = i;
    u.lureImmune = true;
    u.abductCool = 1e9;
    u.roleSet = true; u.role = 'event';
    u.tierKey = 'passive'; u.tier = TIERS.passive;
    u.latentHostile = false; u.paintedHostile = false; u.hostileAt = null;
    u.lane = null;
    ev.fleet.push(u);
  }
}

// Fleet craft are driven here (uaps.js skips u.eventFleet).
function moveFleet(dt) {
  const atT = elapsedAtClock(ev.def.at || '00:30');
  for (const u of fleetAlive()) {
    if (u.mode === 'falling') continue; // shot down: assets.js owns it
    if (u.eventLeaving) {
      const a = Math.atan2(u.z, u.x);
      u.vx = Math.cos(a) * 22; u.vz = Math.sin(a) * 22; u.vy = 6;
      u.x += u.vx * dt; u.z += u.vz * dt; u.y = Math.min(70, u.y + u.vy * dt);
      if (Math.abs(u.x) > WORLD.half + 20 || Math.abs(u.z) > WORLD.half + 20) {
        const i = sim.uaps.indexOf(u);
        if (i >= 0) sim.uaps.splice(i, 1);
      }
      continue;
    }
    if (u.mode !== 'flight') continue;
    const s = ev.spots[u.eventSpot] || sim.eventPlan;
    const g0 = hooks.getTerrainHeight ? hooks.getTerrainHeight(s.x, s.z) : 0;
    const d = hd(u, s);
    const a = Math.atan2(s.z - u.z, s.x - u.x);
    const sp = Math.min(14, 2 + d * 0.6);
    if (d > 0.6) { u.vx = Math.cos(a) * sp; u.vz = Math.sin(a) * sp; u.x += u.vx * dt; u.z += u.vz * dt; }
    else { u.vx = u.vz = 0; }
    const early = now() < atT;
    const wantY = (early || d > 2) ? g0 + 14 : g0 + (u.cls.size || 3) * 0.3;
    u.vy = Math.max(-6, Math.min(6, (wantY - u.y) * 1.2));
    u.y += u.vy * dt;
    if (!early && d < 2 && u.y <= g0 + (u.cls.size || 3) * 0.3 + 0.4) {
      u.mode = 'landed';
      u.vx = u.vy = u.vz = 0;
      u.y = g0 + (u.cls.size || 3) * 0.3;
      if (ev.landTimes[u.id] == null) ev.landTimes[u.id] = now();
      if (hooks.landEventCraft) hooks.landEventCraft(u);
      if (sim.phase === 'LIVE') emit('LANDING_SEEN', { id: u.id });
      if (ev.landedAt == null) {
        ev.landedAt = now();
        ev.state = 'landed';
        if (!sim.eventSite) sim.eventSite = { x: sim.eventPlan.x, z: sim.eventPlan.z };
      }
    }
  }
  // Banner once the whole surviving fleet is down.
  if (ev.landedAt != null && !ev.downAnnounced && fleetAlive().every(u => u.mode !== 'flight' || u.eventLeaving)) {
    ev.downAnnounced = true;
    const n = fleetAlive().filter(u => u.mode === 'landed').length;
    if (hooks.onEventLanded) hooks.onEventLanded({ count: n, label: ev.zone.label, x: sim.eventPlan.x, z: sim.eventPlan.z });
  }
}

function spawnEventCrimson() {
  if (!hooks.spawnEventCrimson || !sim.eventSite) return;
  ev.crimsonSpawned = true;
  const S = sim.eventSite;
  // nearest edge to the site
  const dE = [WORLD.half - S.x, S.x + WORLD.half, WORLD.half - S.z, S.z + WORLD.half];
  const k = dE.indexOf(Math.min(...dE));
  const h = WORLD.half + 8;
  const along = k < 2 ? S.z : S.x;
  const x = k === 0 ? h : k === 1 ? -h : along;
  const z = k === 2 ? h : k === 3 ? -h : along;
  const u = hooks.spawnEventCrimson(x, z);
  if (!u) return;
  u.eventCrimson = true;
  u.roleSet = true; u.role = 'event';
  u.abductCool = 1e9;
  u.lane = null; u.terror = null;
  ev.crimson = u;
  ev.nextAttack = now() + (EVENT.attackEvery || 6);
}

function attackTick() {
  const u = ev.crimson;
  if (!u || !sim.uaps.includes(u) || u.mode === 'falling') return;
  if (u.zip || !sim.eventSite || hd(u, sim.eventSite) > 45) { ev.nextAttack = Math.max(ev.nextAttack, now() + 1); return; }
  if (now() < ev.nextAttack) return;
  ev.nextAttack = now() + (EVENT.attackEvery || 6);
  const targets = fleetAlive().filter(c => c.mode === 'landed' && !c.secured && !c.eventLeaving);
  if (!targets.length) return;
  // nearest landed craft to the attacker
  let best = targets[0], bd = 1e9;
  for (const c of targets) { const d = hd(u, c); if (d < bd) { bd = d; best = c; } }
  const g = hooks.getTerrainHeight ? hooks.getTerrainHeight(best.x, best.z) : 0;
  if (Array.isArray(sim.hellfireBursts)) sim.hellfireBursts.push({ x: best.x, y: g, z: best.z, t0: sim.elapsedReal });
  const w = hooks.wreckEventCraft ? hooks.wreckEventCraft(best) : null;
  if (hooks.onEventCraftWrecked) hooks.onEventCraftWrecked({ site: w, left: fleetAlive().filter(c => c.mode === 'landed').length });
}

function roadDist(x, z) {
  let best = Infinity;
  for (const road of (LEVEL.roads || [])) {
    const pts = road.points || [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const vx = b.x - a.x, vz = b.z - a.z;
      const L2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / L2));
      best = Math.min(best, Math.hypot(a.x + vx * t - x, a.z + vz * t - z));
    }
  }
  return best;
}

function siteCovered(s) {
  const rbs = (sim.assets && sim.assets.roadblocks) || [];
  if (rbs.some(b => !b.broken && Math.hypot(b.x - s.x, b.z - s.z) <= (EVENT.coverRoadblock || 60))) return true;
  try { if (disinfoCovers(s.x, s.z)) return true; } catch (_) { /* ignore */ }
  return false;
}

const fleetSites = () => (sim.sites || []).filter(s => s.eventFleet && !s.secured);

// (wreck sites keep their craft's touchdown time; unknown -> first seen).
function siteLandedAt(s) {
  if (s.uapId != null && ev.landTimes[s.uapId] != null) return ev.landTimes[s.uapId];
  if (ev.siteSeen[s.id] == null) ev.siteSeen[s.id] = now();
  return ev.siteSeen[s.id];
}
function siteHeatRate(s) {
  if (now() < siteLandedAt(s) + (EVENT.graceSec ?? 10)) return 0;
  if (siteCovered(s)) return 0;
  return (EVENT.heatPerSec || 0.4) * (roadDist(s.x, s.z) <= (EVENT.roadRange || 40) ? (EVENT.roadMult || 1) : 1);
}

function heatTick() {
  let add = 0;
  for (const s of fleetSites()) add += siteHeatRate(s);
  sim.eventHeat = Math.max(0, Math.min(100, (sim.eventHeat || 0) + add));
  if (sim.eventHeat >= (ev.def.heatFail || 100)) missionEvent('EVENT_HEAT_MAX');
}

// kill) at a fleet craft spooks the fleet: every fleet craft still flying or landed (not falling, wrecked
// or secured) lifts off and leaves the map (eventLeaving). The jammer is the sanctioned passive tool and
// the event crimson is not fleet, so neither spooks. `target` = fleet uap or its site ({ uapId }).
export function eventFleetFiredOn(target, by) {
  if (!ev || ev.spook || !target || sim.phase !== 'LIVE' || ev.state === 'pending') return null;
  if (by === 'jammer') return null;
  const id = target.eventFleet && target.uapId != null ? target.uapId : target.id;
  if (!ev.fleet.some(c => c.id === id) || target.eventCrimson) return null;
  const departed = [];
  for (const c of fleetAlive()) {
    if (c.mode === 'falling' || c.secured || c.eventLeaving) continue;
    if (c.mode === 'landed' && hooks.liftEventCraft) hooks.liftEventCraft(c);
    c.mode = 'flight';
    c.eventLeaving = true;
    c.vy = 6;
    departed.push(c.id);
  }
  ev.spook = { at: Math.round(now() * 10) / 10, by: by || 'fire', targetId: id, departed };
  ev.leftAnnounced = true; // no second 'FLEET IS LEAVING' banner at `leaves`
  if (hooks.onEventSpooked) hooks.onEventSpooked({ count: departed.length, by: ev.spook.by, x: sim.eventPlan.x, z: sim.eventPlan.z, label: ev.zone.label });
  if (sim.phase === 'LIVE') missionEvent('EVENT_IMPOSSIBLE', { possible: eventPossible(), spooked: true });
  return ev.spook;
}
export function eventScareInfo() {
  const s = ev && ev.spook;
  return { spooked: Boolean(s), at: s ? s.at : null, by: s ? s.by : null, departed: s ? s.departed.length : 0, departedIds: s ? s.departed.slice() : [], targetId: s ? s.targetId : null };
}

// Fleet craft that can still be recovered (in the air before touchdown, on the ground, or in a team's truck).
function eventPossible() {
  const inbound = fleetAlive().filter(u => u.mode === 'flight' && !u.eventLeaving && !u.eventLanded).length;
  const falling = fleetAlive().filter(u => u.mode === 'falling').length;
  const ground = fleetSites().length;
  const carried = ((sim.assets && sim.assets.teams) || []).filter(t => t.carrying && t.carrying.eventFleet).length;
  return missionEventRecovered() + inbound + falling + ground + carried;
}

function liftFleet() {
  let n = 0;
  for (const u of fleetAlive()) {
    if (u.mode !== 'landed') continue;
    if (hooks.liftEventCraft) hooks.liftEventCraft(u);
    u.mode = 'flight';
    u.eventLeaving = true;
    n++;
  }
  if (n && hooks.onEventLeft) hooks.onEventLeft({ count: n });
}

function updateEvent(dt) {
  if (!ev || !sim.eventPlan) return;
  const atT = elapsedAtClock(ev.def.at || '00:30');
  const leaveT = elapsedAtClock(ev.def.leaves || '04:15');
  if (ev.state === 'pending' && now() >= atT - FLEET_LEAD) spawnFleet();
  if (ev.state === 'pending') return;
  for (const u of fleetAlive()) if (u.mode === 'landed') u.eventLanded = true;
  moveFleet(dt);
  if (ev.landedAt == null && fleetSites().length > 0) {
    ev.landedAt = now();
    ev.state = 'landed';
    if (!sim.eventSite) sim.eventSite = { x: sim.eventPlan.x, z: sim.eventPlan.z };
  }
  if (ev.landedAt != null && !ev.crimsonSpawned && now() >= ev.landedAt + (ev.def.attackDelay ?? 15) && now() < leaveT) spawnEventCrimson();
  if (ev.crimson) attackTick();
  if (!ev.leftAnnounced && now() >= leaveT) { ev.leftAnnounced = true; liftFleet(); }
  // 1 Hz: heat + recoverability check
  ev.heatAcc += dt;
  while (ev.heatAcc >= 1) {
    ev.heatAcc -= 1;
    if (ev.landedAt != null) heatTick();
    if (sim.phase !== 'LIVE') return;
    missionEvent('EVENT_IMPOSSIBLE', { possible: eventPossible(), spooked: Boolean(ev.spook) });
    if (sim.phase !== 'LIVE') return;
  }
}

export function eventInfo() {
  if (!ev) return null;
  const c = ev.crimson && sim.uaps.includes(ev.crimson) ? ev.crimson : null;
  return {
    estimate: sim.eventEstimate, plan: sim.eventPlan, site: sim.eventSite, heat: Math.round((sim.eventHeat || 0) * 10) / 10,
    fleet: ev.fleet.map(u => {
      const site = (sim.sites || []).find(s => s.uapId === u.id && s.eventFleet);
      return { id: u.id, mode: sim.uaps.includes(u) ? u.mode : (site ? site.kind : 'gone'), secured: !sim.uaps.includes(u) && !site && !u.eventLeaving };
    }),
    crimson: c ? { id: c.id, mode: c.mode } : null,
    recovered: missionEventRecovered(),
    state: ev.state, possible: eventPossible(),
    graceSec: EVENT.graceSec ?? 10, heatPerSec: EVENT.heatPerSec,
    sites: fleetSites().map(s => {
      const at = siteLandedAt(s), rate = siteHeatRate(s);
      return {
        id: s.id, uapId: s.uapId, kind: s.kind, x: Math.round(s.x), z: Math.round(s.z),
        landedAt: Math.round(at * 10) / 10, heatStartAt: Math.round((at + (EVENT.graceSec ?? 10)) * 10) / 10,
        covered: siteCovered(s), nearRoad: roadDist(s.x, s.z) <= (EVENT.roadRange || 40), rate: Math.round(rate * 100) / 100
      };
    }),
    heatRate: Math.round(fleetSites().reduce((a, s) => a + siteHeatRate(s), 0) * 100) / 100,
    spook: eventScareInfo()
  };
}
// Jump the landing to now: spawn the fleet on its spots and set it down immediately.
export function eventLandNow() {
  if (!ev || sim.phase !== 'LIVE') return null;
  if (ev.state === 'pending') spawnFleet();
  for (const u of fleetAlive()) {
    if (u.mode !== 'flight' || u.eventLeaving) continue;
    const s = ev.spots[u.eventSpot] || sim.eventPlan;
    const g0 = hooks.getTerrainHeight ? hooks.getTerrainHeight(s.x, s.z) : 0;
    u.x = s.x; u.z = s.z; u.y = g0 + (u.cls.size || 3) * 0.3;
    u.mode = 'landed'; u.eventLanded = true; u.vx = u.vy = u.vz = 0;
    if (ev.landTimes[u.id] == null) ev.landTimes[u.id] = now();
    if (hooks.landEventCraft) hooks.landEventCraft(u);
  }
  if (ev.landedAt == null) { ev.landedAt = now(); ev.state = 'landed'; if (!sim.eventSite) sim.eventSite = { x: sim.eventPlan.x, z: sim.eventPlan.z }; }
  moveFleet(0); // fires the landing banner
  return eventInfo();
}
export function eventCrimsonNow() {
  if (!ev || sim.phase !== 'LIVE') return null;
  if (!sim.eventSite && sim.eventPlan) sim.eventSite = { x: sim.eventPlan.x, z: sim.eventPlan.z };
  if (!ev.crimson || !sim.uaps.includes(ev.crimson)) spawnEventCrimson();
  return ev.crimson ? { id: ev.crimson.id, mode: ev.crimson.mode } : null;
}

// ---- stigma
function updateStigma(dt) {
  if (sim.phase !== 'LIVE') return;
  const e = sim.exposure;
  if (e && e.heat > STIGMA.heatThreshold) sim.stigma = Math.max(0, sim.stigma - STIGMA.drift * dt);
  sim.stigma = Math.max(0, Math.min(100, sim.stigma));
  sim.stigmaMult = 0.55 + 0.45 * (sim.stigma / 100);
}

// ---- main update
export function updateUfoRoles(dt) {
  if (!isNevadaAO()) return;
  updateStigma(dt);
  if (sim.phase !== 'LIVE') return;
  updateGifts(dt);
  updateEvent(dt);
  if (sim.phase !== 'LIVE') return;
  const n = nightIdx();
  if (n >= 2) {
    for (const f of foreignSched) {
      if (!f.fired && now() >= f.at) { f.fired = true; spawnForeign(f); }
    }
  }
  for (const u of sim.uaps.slice()) {
    if (u.decoy) continue;
    assignRole(u);
    if (u.abductee && u.tierKey === 'crimson') updateAbductee(u, dt);
    if (u.foreign) { updateForeign(u, dt); continue; }
    if (u.tierKey !== 'crimson' || u.mode !== 'flight') continue;
    if (u.role === 'stalker') {
      if (n >= 2 || u.stalk) updateStalker(u, dt);
      updateHarass(u, dt);
    }
  }
}

export function onAbducteeRecoveredHook() {}
