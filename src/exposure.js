//
// Populated zones (towns, homesteads) and highway traffic carry Civilian
// Sighting Radii that breathe with the time of night. While the Reaper is
// inside one, that zone builds "witness-seconds"; crossing the threshold makes
// a civilian post about it:
//   1st crossing            -> X.com post        (-points, heat spike)
//   repeat within window    -> Instagram video   (-major points, bigger spike)
// Heat cools slowly once the Reaper is clear of every witness. Heat at max is a
// catastrophic breach: instant Game Over.
//
// Pure simulation: all distances are horizontal (x/z). Results leave this
// module only as state changes and events (X_POST, IG_POST, EXPOSURE_TICK,
// CATASTROPHIC_BREACH) — main.js routes those to HUD and audio.

import { LEVEL, EXPOSURE, ACTIVITY_CURVE, SHIFT, TEAM, UAP_WITNESS, FAIL, AIRSPACE, SOCIAL_HEAT } from './config.js';
import { inSafeEngage } from './terrain.js';
import { sim, currentAltitude, chargeNoFly } from './state.js';
import { emit } from './events.js';
import { publishCivilianPost } from './feed.js';
import { missionDef, missionWaveSchedule } from './missions.js';
import { getActiveMapId } from './maps/runtime.js';
import { simHoursAt, elapsedAtShiftFrac } from './shiftClock.js';

let zoneById = {};
let roadById = {};
let trafficRoads = [];
let roadGeom = {};

export function rebuildExposure() {
  zoneById = Object.fromEntries(LEVEL.populatedZones.map(z => [z.id, z]));
  roadById = Object.fromEntries(LEVEL.roads.map(r => [r.id, r]));
  trafficRoads = LEVEL.roads.filter(r => r.traffic);
  roadGeom = {};
  for (const road of LEVEL.roads) {
    const segLens = [];
    let length = 0;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      segLens.push(len);
      length += len;
    }
    roadGeom[road.id] = { segLens, length };
  }
}
rebuildExposure();

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
function pointOnRoad(road, dist) {
  const { segLens, length } = roadGeom[road.id];
  let d = Math.max(0, Math.min(length, dist));
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i];
    if (d <= len || i === segLens.length - 1) {
      const a = road.points[i];
      const b = road.points[i + 1];
      const t = len > 0 ? d / len : 0;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, angle: Math.atan2(b.z - a.z, b.x - a.x) };
    }
    d -= len;
  }
  return { ...road.points[0], angle: 0 };
}

export function distToSegment(p, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lenSq)) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

// ---------------------------------------------------------------------------
// Civilian activity curve -> dynamic sighting radii
// ---------------------------------------------------------------------------
export function activityAt(elapsedReal) {
  const h = simHoursAt(elapsedReal);
  for (let i = 1; i < ACTIVITY_CURVE.length; i++) {
    const a = ACTIVITY_CURVE[i - 1];
    const b = ACTIVITY_CURVE[i];
    if (h <= b.h) {
      const t = (h - a.h) / (b.h - a.h);
      return a.v + (b.v - a.v) * t;
    }
  }
  return ACTIVITY_CURVE[ACTIVITY_CURVE.length - 1].v;
}

// Radius never collapses entirely: a few insomniacs are always up.
const radiusScale = activity => 0.5 + 0.5 * activity;

// ---------------------------------------------------------------------------
// Highway traffic
// ---------------------------------------------------------------------------
function roadBlocked(id) {
  return (sim.assets.roadblocks || []).some(b => !b.broken && b.roadId === id);
}

function spawnVehicle() {
  if (!trafficRoads.length) return;
  const ferries = trafficRoads.filter(r => r.ferry && !roadBlocked(r.id));
  const ferryCount = sim.exposure.vehicles.filter(v => v.ferry).length;
  let road;
  if (ferries.length && ferryCount < Math.min(3, ferries.length + 1) && Math.random() < 0.45) {
    road = ferries[Math.floor(Math.random() * ferries.length)];
  } else {
    const land = trafficRoads.filter(r => !r.ferry && !roadBlocked(r.id));
    const pool = land.length ? land : trafficRoads.filter(r => !roadBlocked(r.id));
    if (!pool.length) return;
    road = pool[Math.floor(Math.random() * pool.length)];
  }
  const forward = Math.random() < 0.5;
  const v = EXPOSURE.vehicle;
  sim.exposure.vehicles.push({
    id: sim.exposure.vehicleSeq++,
    roadId: road.id,
    dist: forward ? 0 : roadGeom[road.id].length,
    dir: forward ? 1 : -1,
    speed: v.speedMin + Math.random() * v.speedJitter,
    x: road.points[forward ? 0 : road.points.length - 1].x,
    z: road.points[forward ? 0 : road.points.length - 1].z,
    angle: 0,
    ferry: !!road.ferry
  });
}

// that crosses the basin has a jet on it around the wave, so the jammer's airliner risk is real.
const airlinersRequired = () => { const d = missionDef(); return Boolean(d && d.airlinersRequired); };
const BASIN_JET_WINDOW = [-30, 60]; // real seconds around the mission wave arrival
let basinCache = { level: null, cor: null };
function basinRoute(cors) {
  if (basinCache.level === LEVEL && basinCache.cor) return basinCache.cor;
  let best = null, bd = Infinity;
  for (const c of cors) {
    for (let i = 1; i < c.points.length; i++) {
      const a = c.points[i - 1], b = c.points[i];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, -(a.x * dx + a.z * dz) / l2));
      const d = Math.hypot(a.x + dx * t, a.z + dz * t); // distance from map centre
      if (d < bd) { bd = d; best = c; }
    }
  }
  basinCache = { level: LEVEL, cor: best };
  return best;
}

function ensureBasinJet(e) {
  const ws = missionWaveSchedule();
  if (!ws) return;
  const inWindow = ws.some(w => {
    const t = sim.elapsedReal - elapsedAtShiftFrac(w.at);
    return t >= BASIN_JET_WINDOW[0] && t <= BASIN_JET_WINDOW[1];
  });
  if (!inWindow) return;
  const cors = (LEVEL.airCorridors || []).filter(c => c.airliner);
  const basin = basinRoute(cors);
  if (!basin || e.airliners.some(a => a.corId === basin.id)) return; // one on the route is enough
  spawnAirliner(basin);
}

export const AIRLINES = [
  { name: 'SouthBest', code: 'SB' },
  { name: 'JetGreen', code: 'JG' },
  { name: 'United-ish Airways', code: 'UX' },
  { name: 'Allegedly Air', code: 'ALG' },
  { name: 'Basin Hopper Express', code: 'BH' },
  { name: 'Mostly On Time Airlines', code: 'MT' }
];

// Craft that count as "up" for traffic pairing: real contacts in the air (not decoys, not landed/falling).
function activeCraftCount() {
  let n = 0;
  for (const u of sim.uaps || []) {
    if (u.decoy || u.mode === 'landed' || u.mode === 'falling' || u.down) continue;
    n++;
  }
  return n;
}

function spawnAirliner(forceCor = null) {
  const cors = (LEVEL.airCorridors || []).filter(c => c.airliner);
  if (!cors.length) return;
  let c = forceCor || cors[Math.floor(Math.random() * cors.length)];
  if (!forceCor && airlinersRequired() && Math.random() < 0.5) c = basinRoute(cors) || c;
  const fwd = Math.random() < 0.5;
  const pts = fwd ? c.points : c.points.slice().reverse();
  const segLens = [];
  let length = 0;
  for (let i = 1; i < pts.length; i++) {
    const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    segLens.push(len);
    length += len;
  }
  const T = AIRSPACE.traffic;
  const carrier = AIRLINES[Math.floor(Math.random() * AIRLINES.length)];
  const a = {
    id: sim.exposure.vehicleSeq++,
    roadId: '__air',
    corId: c.id,
    airliner: true,
    pts, segLens, length,
    dist: 0,
    dir: 1,
    speed: Math.max(c.speed || 14, T.speed * (1 - T.speedJitter + Math.random() * 2 * T.speedJitter)),
    y: c.y || 30,
    x: pts[0].x, z: pts[0].z, angle: 0,
    ferry: false,
    airline: carrier.name,
    flight: `${carrier.code} ${100 + Math.floor(Math.random() * 2800)}`
  };
  sim.exposure.airliners.push(a);
  return a;
}

export function airTrafficTarget() {
  const T = AIRSPACE.traffic;
  const active = activeCraftCount();
  const k = Math.min(1, active / Math.max(1, T.busyAt));
  const req = airlinersRequired();
  const want = Math.round(T.maxQuiet + (T.maxBusy - T.maxQuiet) * k) + (req ? T.requiredBonus : 0);
  const gapMin = T.gapQuiet[0] + (T.gapBusy[0] - T.gapQuiet[0]) * k;
  const gapMax = T.gapQuiet[1] + (T.gapBusy[1] - T.gapQuiet[1]) * k;
  return { active, busy: k, want, gap: [gapMin, gapMax], required: req };
}

function updateAirliners(dt) {
  const e = sim.exposure;
  if (!e.airliners) e.airliners = [];
  if (!(LEVEL.airCorridors || []).length) { e.airliners.length = 0; return; }
  e.airlinerTimer = (e.airlinerTimer ?? 0) - dt;
  const req = airlinersRequired();
  const tgt = airTrafficTarget();
  if (e.airliners.length < tgt.want && e.airlinerTimer <= 0) {
    spawnAirliner();
    e.airlinerTimer = tgt.gap[0] + Math.random() * (tgt.gap[1] - tgt.gap[0]);
  }
  if (req && sim.phase === 'LIVE') ensureBasinJet(e);
  for (let i = e.airliners.length - 1; i >= 0; i--) {
    const a = e.airliners[i];
    a.dist += a.speed * dt;
    if (a.dist >= a.length) { e.airliners.splice(i, 1); continue; }
    let d = a.dist;
    for (let k = 0; k < a.segLens.length; k++) {
      if (d <= a.segLens[k] || k === a.segLens.length - 1) {
        const p0 = a.pts[k], p1 = a.pts[k + 1];
        const t = a.segLens[k] > 0 ? Math.min(1, d / a.segLens[k]) : 0;
        a.x = p0.x + (p1.x - p0.x) * t;
        a.z = p0.z + (p1.z - p0.z) * t;
        a.angle = Math.atan2(p1.z - p0.z, p1.x - p0.x);
        break;
      }
      d -= a.segLens[k];
    }
  }
}

// jammer ring for a while. Returns the airliner object (in sim.exposure.airliners).
export function debugPlaceAirliner(x, z, { speed = 3, y = 82, span = 60 } = {}) {
  const e = sim.exposure;
  if (!e.airliners) e.airliners = [];
  const pts = [{ x: x - span, z }, { x: x + span, z }];
  const a = {
    id: e.vehicleSeq++, roadId: '__air', corId: 'DEBUG', airliner: true,
    pts, segLens: [span * 2], length: span * 2, dist: span, dir: 1,
    speed, y, x, z, angle: 0, ferry: false, debug: true
  };
  e.airliners.push(a);
  return a;
}

function updateVehicles(dt) {
  const e = sim.exposure;
  const cap = LEVEL.trafficMax ?? EXPOSURE.vehicle.maxCount;
  const target = Math.max(1, Math.round(cap * e.activity));
  e.vehicleSpawnTimer -= dt;
  if (e.vehicles.length < target && e.vehicleSpawnTimer <= 0) {
    spawnVehicle();
    e.vehicleSpawnTimer = 2 + Math.random() * 3;
  }
  for (let i = e.vehicles.length - 1; i >= 0; i--) {
    const v = e.vehicles[i];
    const road = roadById[v.roadId];
    if (roadBlocked(v.roadId)) { e.vehicles.splice(i, 1); continue; }
    v.dist += v.dir * v.speed * dt;
    if (v.dist < 0 || v.dist > roadGeom[road.id].length) {
      e.vehicles.splice(i, 1);
      continue;
    }
    const p = pointOnRoad(road, v.dist);
    v.x = p.x;
    v.z = p.z;
    v.angle = v.dir > 0 ? p.angle : p.angle + Math.PI;
  }
}

// ---------------------------------------------------------------------------
// Social posts (copy + scoring live in feed.js / feedContent.js)
// ---------------------------------------------------------------------------
const titleCase = s => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

function zoneLabel(zoneId) {
  const z = zoneById[zoneId];
  if (z) return titleCase(z.name);
  if (zoneId === '__air') return 'Airliner';
  return roadById[zoneId] ? roadById[zoneId].label : '';
}

function firePost(zoneId, source = 'drone', pin0 = null) {
  const z = zoneById[zoneId];
  const road = roadById[zoneId];
  if (!z && !road) return null;

  let x, zz, place, roadLabel, weight;
  if (z) {
    x = z.x;
    zz = z.z;
    place = titleCase(z.name);
    roadLabel = z.mainStreet ? z.mainStreet.roadId : null;
    weight = z.weight;
  } else {
    place = road.label;
    roadLabel = road.label;
    weight = EXPOSURE.vehicle.weight;
    const r = sim.reaper;
    const onRoad = sim.exposure.vehicles.filter(v => v.roadId === zoneId);
    const pin = pin0 ? pin0 : onRoad.length
      ? onRoad.reduce((a, b) => Math.hypot(a.x - r.x, a.z - r.z) < Math.hypot(b.x - r.x, b.z - r.z) ? a : b)
      : (road.ctrl || road.points)[Math.floor((road.ctrl || road.points).length / 2)];
    x = pin.x;
    zz = pin.z;
  }

  return publishCivilianPost({
    source,
    place,
    road: roadLabel,
    zoneId,
    x,
    z: zz,
    weight,
    hovering: source === 'uap'
  });
}

// ---------------------------------------------------------------------------
// Catastrophic breach (instant Game Over). Heat overflow, plus cannon
// shootdowns / crashes into towns, call this.
// ---------------------------------------------------------------------------
export function triggerCatastrophicBreach(reason) {
  if (sim.phase !== 'LIVE') return;
  sim.phase = 'GAME_OVER';
  sim.gameOverReason = reason;
  emit('CATASTROPHIC_BREACH', reason);
}

// One-off noise (e.g. a cannon shot) heard inside a populated zone.
export function addZoneNoise(x, z, amount, source) {
  if (sim.phase !== 'LIVE') return;
  const zone = zoneAtPoint(x, z);
  if (!zone) return;
  // Restricted safe-engage boxes (e.g. WSMR) do not take civilian heat
  // unless a town or homestead is also in the blast.
  if (inSafeEngage(x, z) && zone.kind !== 'town' && zone.kind !== 'homestead') return;
  const zs = sim.exposure.zones[zone.id];
  zs.exposure += amount;
  if (zs.exposure >= EXPOSURE.postThreshold) firePost(zone.id, source);
}

// Returns which populated zone (if any) a horizontal world point sits inside.
export function zoneAtPoint(x, z) {
  for (const zone of LEVEL.populatedZones) {
    if (Math.hypot(x - zone.x, z - zone.z) < sim.exposure.zones[zone.id].radius) return zone;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Per-frame update
// ---------------------------------------------------------------------------
let heatHighSent = false;
export function resetExposureAnnouncements() {
  heatHighSent = false;
}
export function updateExposure(dt) {
  const e = sim.exposure;
  e.activity = activityAt(sim.elapsedReal);
  const scale = radiusScale(e.activity);

  for (const z of LEVEL.populatedZones) {
    e.zones[z.id].radius = z.radius * scale;
  }
  for (const road of trafficRoads) {
    e.zones[road.id].radius = EXPOSURE.vehicle.radius * scale;
  }

  updateVehicles(dt);
  updateAirliners(dt);
  if (!e.zones.__air) e.zones.__air = { exposure: 0, radius: 18, inside: false };
  e.zones.__air.radius = 18;

  if (sim.phase !== 'LIVE') {
    for (const id in e.zones) e.zones[id].inside = false;
    e.exposedZoneId = null;
    e.inNoFly = null;
    return;
  }

  const r = sim.reaper;
  const altMult = currentAltitude().exposureMult;
  let anyInsideNoFly = false;
  const gains = {};
  const sources = {}; // zoneId -> source with the largest gain this step

  const addGain = (zoneId, g, source, pin = null) => {
    g *= (LEVEL.heatScale || 1);
    gains[zoneId] = (gains[zoneId] || 0) + g;
    if (!sources[zoneId] || g > sources[zoneId].g) sources[zoneId] = { g, source, pin };
  };

  // How strongly a point inside a zone is seen (centre / main street = most)
  const proximity = (z, p, radius) => {
    const d = Math.hypot(p.x - z.x, p.z - z.z);
    if (d >= radius) return 0;
    let k = 0.6 + 0.9 * (1 - d / radius);
    if (z.mainStreet && distToSegment(p, z.mainStreet.from, z.mainStreet.to) < EXPOSURE.mainStreetWidth) {
      k *= 1.4; // main street: bars, gas station, people outside
    }
    return k;
  };

  const teamsAll = sim.assets.teams || (sim.assets.team ? [sim.assets.team] : []);
  const visibleUaps = sim.uaps.filter(u => u.mode === 'hover' || u.mode === 'lured');

  for (const z of LEVEL.populatedZones) {
    const radius = e.zones[z.id].radius;
    // Reaper overflight -> X posts
    const kd = r.down ? 0 : proximity(z, r, radius);
    if (kd) addGain(z.id, z.weight * altMult * kd, 'drone');
    // Ground team on the streets -> IG video
    for (const team of teamsAll) {
      const kt = proximity(z, team, radius);
      if (kt) addGain(z.id, z.weight * TEAM.exposureWeight * kt, 'ground');
    }
    // A craft hovering / descending near town is visible from further out
    for (const u of visibleUaps) {
      const ku = proximity(z, u, radius * UAP_WITNESS.radiusMult);
      if (ku) addGain(z.id, UAP_WITNESS.weight * ku, 'uap');
    }
  }

  // Highway traffic: strongest single witness per road
  for (const v of e.vehicles) {
    const radius = e.zones[v.roadId].radius;
    const d = Math.hypot(r.x - v.x, r.z - v.z);
    if (d >= radius) continue;
    const g = EXPOSURE.vehicle.weight * altMult * (0.6 + 0.9 * (1 - d / radius));
    if (g > (gains[v.roadId] || 0)) {
      gains[v.roadId] = g;
      sources[v.roadId] = { g, source: 'drone' };
    }
  }

  // the same craft out in open desert builds nothing here. Posts as a 'landing' on that road.
  const gd = missionDef();
  const roadGift = (gd && gd.gift && gd.gift.nearRoad) ? (sim.gifts || []).find(g => g.mission) : null;
  for (const u of sim.uaps) {
    if (u.mode !== 'landed' || u.secured || u.decoy) continue;
    const reach = SOCIAL_HEAT.roadNear * 1.5;
    for (const road of trafficRoads) {
      if (roadGift && u.gift === roadGift.id && roadBlocked(road.id)) continue;
      let d = Infinity;
      for (let i = 1; i < road.points.length; i++) d = Math.min(d, distToSegment(u, road.points[i - 1], road.points[i]));
      if (d >= reach) continue;
      const cars = e.vehicles.reduce((n, v) => n + (v.roadId === road.id && Math.hypot(v.x - u.x, v.z - u.z) < 40 ? 1 : 0), 0);
      const g = SOCIAL_HEAT.landedRoadGain * (0.5 + (1 - d / reach)) * (1 + SOCIAL_HEAT.landedCarBonus * cars) * (0.5 + 0.5 * e.activity);
      addGain(road.id, g, 'landing', { x: u.x, z: u.z });
    }
  }

  // Airliner witnesses + proximity hazard
  for (const a of e.airliners || []) {
    const d = Math.hypot(r.x - a.x, r.z - a.z);
    if (d < 18) {
      const g = 0.85 * (LEVEL.heatScale || 1) * altMult * (0.6 + 0.9 * (1 - d / 18));
      if (g > (gains.__air || 0)) { gains.__air = g; sources.__air = { g, source: 'drone' }; }
    }
    const haz = LEVEL.noFly?.airlinerHazard;
    const range = haz?.range ?? 10;
    if (!r.down && Math.hypot(r.x - a.x, r.y - a.y, r.z - a.z) < range) {
      e.heat += (haz?.heatPerSec ?? 6) * dt;
      if (r.hull == null) r.hull = 100;
      r.hull = Math.max(0, r.hull - 1.5 * dt);
      e.airlinerWarn = (e.airlinerWarn || 0) - dt;
      if (e.airlinerWarn <= 0) {
        e.airlinerWarn = 4;
        emit('AIRLINER_PROXIMITY', a);
      }
    }
  }

  // No-fly zones (P-56 / FRZ): heat + score bleed, no instant game over
  let nf = null;
  let nfZone = null;
  for (const z of LEVEL.specialZones || []) {
    if (!z.noFly) continue;
    if (Math.hypot(r.x - z.x, r.z - z.z) < z.radius) {
      nf = z.noFly;
      nfZone = z;
      if (z.noFly === 'p56') break;
    }
  }
  if (nf && !r.down) {
    const rates = (LEVEL.noFly && LEVEL.noFly[nf]) || {};
    const heatRate = nfZone.heatPerSec ?? rates.heat ?? rates.heatPerSec ?? (nf === 'p56' ? 2.4 : 0.7);
    const scoreRate = nfZone.scorePerSec ?? rates.score ?? rates.scorePerSec ?? (nf === 'p56' ? 6 : 1.5);
    e.heat += heatRate * dt;
    chargeNoFly(scoreRate * dt, !e.noFlyFining, getActiveMapId() === 'nevada');
    e.noFlyFining = true;
    anyInsideNoFly = true;
  } else e.noFlyFining = false;
  if (nf !== e.inNoFly) {
    if (nf) emit('NOFLY_ENTER', nf);
    e.inNoFly = nf;
  }

  let anyInside = false;
  let worstId = null;
  let worstLevel = 0;
  for (const id in e.zones) {
    const zs = e.zones[id];
    const g = gains[id] || 0;
    zs.inside = g > 0;
    if (zs.inside) {
      anyInside = true;
      const before = zs.exposure;
      zs.exposure += g * dt;
      if (Math.floor(zs.exposure) > Math.floor(before)) {
        emit('EXPOSURE_TICK', zs.exposure / EXPOSURE.postThreshold);
      }
      if (zs.exposure >= EXPOSURE.postThreshold) firePost(id, sources[id].source, sources[id].pin);
    } else {
      zs.exposure = Math.max(0, zs.exposure - EXPOSURE.decayPerSec * dt);
    }
    const level = zs.exposure / EXPOSURE.postThreshold;
    if (zs.inside && level >= worstLevel) {
      worstLevel = level;
      worstId = id;
    }
  }
  e.exposedZoneId = worstId;

  // Heat cools only after a few seconds clear of all witnesses
  e.clearTime = anyInside ? 0 : e.clearTime + dt;
  if (e.clearTime > EXPOSURE.heatDecayDelay) {
    e.heat = Math.max(0, e.heat - EXPOSURE.heatDecayPerSec * (LEVEL.heatDecayScale ?? 1) * dt);
  }

  if (!heatHighSent && e.heat >= EXPOSURE.heatMax * 0.9 && e.heat < EXPOSURE.heatMax) {
    heatHighSent = true;
    emit('HEAT_HIGH', { heat: e.heat / EXPOSURE.heatMax });
  }
  if (e.heat >= EXPOSURE.heatMax) {
    const nevada = (typeof getActiveMapId === 'function' && getActiveMapId() === 'nevada');
    triggerCatastrophicBreach(nevada ? FAIL.reasonHeat : 'COVER BLOWN — sightings went viral and local news is on scene. Shift terminated.');
  }
}

export function exposureLabel(zoneId) {
  return zoneId ? zoneLabel(zoneId).toUpperCase() : '';
}
