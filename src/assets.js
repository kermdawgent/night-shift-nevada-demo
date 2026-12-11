// Pure simulation: no Three.js, no DOM. Reports through events.js.
//
//   P3 Lure        Beacon that draws one non-hostile UAP at a time into a hover
//                  and coaxes it to land intact beside the specialist.
//   Cannon         Fixed emplacement with a firing cone. While ARMED it engages
//                  anything that dwells in the cone; downed craft fall
//                  ballistically and leave a wreck. A shootdown in view of a
//                  town, or a crash into any populated zone, is a catastrophic
//                  breach (instant Game Over).
//   Ground Team    Drives from its staging point to a landed / downed craft,
//                  secures it, and must exfiltrate back to staging to bank the
//                  retrieval. The auto-router prefers roads and avoids
//
// Contacts in mode 'lured' | 'hover' | 'falling' are steered here, not in
// uaps.js. Landed and crashed craft leave sim.uaps and become sim.sites.

import { WORLD, LEVEL, LURE, CANNON, FALL, TEAM, RETRIEVAL, ASSET, KILL, CASE, RADAR, EXPOSURE } from './config.js';
import { cannonHeatMasked } from './maps/runtime.js';
import { sim, awardScore } from './state.js';
import { emit } from './events.js';
import { getTerrainHeight, inRiver, inWater, inSafeEngage } from './terrain.js';
import { zoneAtPoint, distToSegment, triggerCatastrophicBreach, addZoneNoise } from './exposure.js';
import { updateCommandAssets, clusterFactor, setSplashFn, setFireGuard, canPlaceKind } from './commandAssets.js';
import { inheritIdentity, isIdentified, isNevadaAO, isHostile } from './scan.js';
import { updateHelo, wipeTeamAtUnidentified, shouldAutoRecover, siteRecoverValue } from './helo.js';
import { pushHighlight, noteRecovered, noteInteracted } from './cases.js';
import { setArsenalHooks, updateArsenal, chainStep, onRecovered, resolveImpact, radarCovers, impactBlocked } from './arsenal.js';
import { grantIntel } from './intel.js';
import { missionDef } from './missions.js';

let assetHooks = {};

const teamMult = key => { const d = missionDef(); return d && d[key] > 0 ? d[key] : 1; };
const WRECK_LIM = () => WORLD.half - 10;
const clampEdge = v => Math.max(-WRECK_LIM(), Math.min(WRECK_LIM(), v));
export function setAssetHooks(h) { assetHooks = h || {}; }

export function createAbducteeSite(x, z, info, u) {
  const site = {
    id: sim.siteSeq++, kind: 'abductee', cls: (u && u.cls) || { id: 'disk', name: 'DISK', mult: 1, size: 2.6 },
    tierKey: 'passive', uapId: -1, x, z, y: getTerrainHeight(x, z), age: 0, secured: false,
    heading: 0, abductee: true, caseId: -1, identified: true, scanProgress: 1
  };
  sim.sites.push(site);
  return site;
}
export function createGiftSite(u) {
  const s = createSite('intact', u, u.x, u.z);
  s.gift = u.gift;
  s.hulls = 2;
  return s;
}
export function createEventSite(u) {
  const s = createSite('intact', u, u.x, u.z);
  s.eventFleet = true;
  return s;
}
// Any team securing the intact site drops back to idle (it re-targets the wreck). Returns the wreck.
export function wreckEventCraft(u) {
  if (!u) return null;
  const i = sim.sites.findIndex(s => s.uapId === u.id && s.kind === 'intact');
  let wasPainted = false;
  let wasIdent = false;
  if (i >= 0) {
    const s = sim.sites[i];
    if (s.secured) return null;
    wasPainted = s.painted === true;
    wasIdent = s.identified === true;
    for (const t of listTeams()) {
      if (t.siteId === s.id && (t.state === 'securing' || t.state === 'enroute')) { t.state = 'idle'; t.siteId = null; t.progress = 0; t.path = []; }
    }
    sim.sites.splice(i, 1);
  }
  clearLureCapture(u.id);
  removeUap(u);
  u.downSource = 'event';
  const w = createSite('wreck', u, u.x, u.z);
  w.eventFleet = true;
  w.downSource = 'event';
  if (wasPainted) w.painted = true;
  if (wasIdent) { w.identified = true; w.scanProgress = 1; }
  emit('UAP_CRASHED', w);
  return w;
}
export function removeSiteForUap(uapId) {
  const i = sim.sites.findIndex(s => s.uapId === uapId);
  if (i >= 0) sim.sites.splice(i, 1);
}

const DEG = Math.PI / 180;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const hdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
let towns = [];

export function listCannons() {
  const a = sim.assets;
  if (!Array.isArray(a.cannons)) a.cannons = a.cannon ? [a.cannon] : [];
  return a.cannons;
}
export function listLures() {
  const a = sim.assets;
  if (!Array.isArray(a.lures)) a.lures = a.lure ? [a.lure] : [];
  return a.lures;
}
function syncLegacy() {
  sim.assets.cannon = listCannons()[0] || null;
  sim.assets.lure = listLures()[0] || null;
}
function lureHolding(u) {
  if (!u) return null;
  return listLures().find(l => l.capturedId === u.id) || null;
}
function clearLureCapture(uId) {
  for (const l of listLures()) if (l.capturedId === uId) l.capturedId = null;
}

// ---------------------------------------------------------------------------
// Placement & commands (called from main.js input handlers)
// ---------------------------------------------------------------------------
export function canPlace(x, z) {
  return !inWater(x, z) && Math.abs(x) <= WORLD.half - 4 && Math.abs(z) <= WORLD.half - 4;
}

export function placeLure(x, z) {
  if (!canPlaceKind('lure')) return null;
  const L = { x, z, active: true, capturedId: null, energy: LURE.energyMax };
  listLures().push(L);
  sim.assets.lure = L;
  sim.selectedAsset = { kind: 'lure', ref: L };
  return L;
}

export function toggleLure() {
  const list = listLures();
  if (!list.length) return null;
  const anyOn = list.some(l => l.active);
  const next = !anyOn;
  for (const L of list) {
    L.active = next;
    if (!L.active) releaseLured(L);
  }
  return next;
}

export function placeCannon(x, z) {
  if (!canPlaceKind('cannon')) return null;
  const list = listCannons();
  const prev = list[list.length - 1] || sim.assets.cannon;
  const az = prev ? prev.azimuth : -Math.PI / 2;
  const c = {
    x, z, azimuth: az, targetAzimuth: az, armed: true, auto: true,
    cooldown: 0, dwell: 0, trackId: null, prediction: null,
    flash: 0, lastShot: null, shots: 0, kills: 0,
    ammo: (ASSET.cannon && ASSET.cannon.ammo) || 10
  };
  list.push(c);
  sim.assets.cannon = list[0];
  sim.selectedAsset = { kind: 'cannon', ref: c };
  return c;
}

// Pre-shift aim is instant; live re-aim traverses slowly in update.
export function aimCannon(x, z, instant) {
  if (sim.phase === 'LIVE') return;
  const list = listCannons();
  if (!list.length) return;
  let c = sim.selectedAsset && sim.selectedAsset.kind === 'cannon' && list.includes(sim.selectedAsset.ref)
    ? sim.selectedAsset.ref : null;
  if (!c) {
    c = list[0];
    let bd = Infinity;
    for (const cand of list) {
      const d = Math.hypot(x - cand.x, z - cand.z);
      if (d < bd) { bd = d; c = cand; }
    }
  }
  if (!c || Math.hypot(x - c.x, z - c.z) < 1) return;
  const prevAz = c.targetAzimuth;
  c.targetAzimuth = Math.atan2(z - c.z, x - c.x);
  if (instant) c.azimuth = c.targetAzimuth;
  sim.selectedAsset = { kind: 'cannon', ref: c };
  return c.targetAzimuth !== prevAz;
}

export function toggleCannon() {
  const list = listCannons();
  if (!list.length) return null;
  for (const c of list) { c.armed = true; c.auto = true; }
  return true;
}


export function listTeams() {
  if (!Array.isArray(sim.assets.teams)) sim.assets.teams = sim.assets.team ? [sim.assets.team] : [];
  return sim.assets.teams;
}
function syncTeamAlias() { sim.assets.team = listTeams()[0] || null; }

export function placeTeamStaging(x, z) {
  if (!canPlaceKind('team')) return null; // cap (3) / unlock / supply; a failed placement never charges
  const t = {
    id: 'team-' + (sim.teamSeq = (sim.teamSeq || 0) + 1),
    x, z, stageX: x, stageZ: z, state: 'staged', path: [],
    siteId: null, progress: 0, carrying: null, suppressed: false, recalled: false
  };
  listTeams().push(t);
  syncTeamAlias();
  sim.selectedAsset = { kind: 'team', ref: t };
  return t;
}

// Which team does a click at (x,z) command? Nearest non-securing team (prefers empty-handed).
export function pickTeamFor(x, z) {
  let best = null; let bs = Infinity;
  for (const t of listTeams()) {
    if (t.state === 'securing' || t.state === 'dead') continue;
    const s = Math.hypot(t.x - x, t.z - z) + (t.carrying ? 60 : 0);
    if (s < bs) { bs = s; best = t; }
  }
  return best;
}

// Manual path drawn by the operator (overrides any auto-route).
export function setTeamPath(points, team) {
  if (sim.phase === 'LIVE') return false;
  const t = team || pickTeamFor(points[0].x, points[0].z);
  if (!t || t.state === 'securing') return false;
  t.path = points.map(p => ({ x: p.x, z: p.z }));
  t.state = t.carrying ? 'exfil' : 'moving';
  t.siteId = null;
  return true;
}

// Auto-dispatch: exfil if carrying, else to the nearest unsecured site.
export function dispatchTeam() {
  const teams = listTeams();
  if (!teams.length) return { ok: false, reason: 'NO GROUND TEAM STAGED' };
  let n = 0;
  for (const t of teams) {
    if (t.state === 'securing' && !t.carrying) continue;
    t.siteId = null;
    t.progress = 0;
    t.recalled = true;
    t.path = route(t, { x: t.stageX, z: t.stageZ });
    t.state = 'exfil';
    n++;
  }
  return { ok: true, reason: n > 1 ? `${n} TEAMS RECALLED TO STAGING` : (teams[0].carrying ? 'EXFIL TO STAGING' : 'RECALLED TO STAGING') };
}

export function inTeamRange(t, s) {
  return Math.hypot(s.x - t.stageX, s.z - t.stageZ) <= TEAM.autoRadius;
}
// 'team' | 'range' (no team covers it, not painted) | 'unidentified' (crimson site, not identified/painted)
// | 'none' (no ground team staged). ARVs never recover sites, so they don't count.
export function teamWillRecover(site) {
  const teams = listTeams().filter(t => t.state !== 'dead');
  if (!teams.length) return 'none';
  if (!site) return 'range';
  if (!shouldAutoRecover(site)) return 'unidentified';
  if (site.painted === true) return 'team';
  return teams.some(t => inTeamRange(t, site)) ? 'team' : 'range';
}
function teamIdle(t) {
  return !t.carrying && !t.recalled && !t.suppressed && (t.state === 'staged' || t.state === 'idle');
}
function claimedSite(id, except) {
  return listTeams().some(t => t !== except && t.siteId === id && (t.state === 'enroute' || t.state === 'securing'));
}
// One job per site: the nearest in-range idle team takes it.
function autoAssignTeams() {
  const idle = listTeams().filter(teamIdle);
  if (!idle.length) return;
  const sites = sim.sites.filter(s => !s.secured && shouldAutoRecover(s) && !claimedSite(s.id, null));
  sites.sort((a, b) => siteValue(b) - siteValue(a));
  for (const s of sites) {
    let best = null; let bd = Infinity;
    for (const t of idle) {
      if (t.siteId != null && t.state === 'enroute') continue;
      if (!inTeamRange(t, s)) continue;
      const d = hdist(t, s);
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) continue;
    best.path = route(best, s);
    best.siteId = s.id;
    best.state = 'enroute';
    idle.splice(idle.indexOf(best), 1);
    if (!idle.length) break;
  }
  // unless that team has a closer unclaimed site of its own to secure first (it waits).
  if (!idle.length) return;
  for (const s of sites) {
    if (s.painted !== true || claimedSite(s.id, null)) continue;
    let best = null; let bd = Infinity;
    for (const t of idle) {
      const d = hdist(t, s);
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) break;
    const closer = sites.some(o => o !== s && !claimedSite(o.id, null) && hdist(best, o) < bd &&
      (inTeamRange(best, o) || o.painted === true));
    if (closer) continue;
    best.path = route(best, s);
    best.siteId = s.id;
    best.state = 'enroute';
    idle.splice(idle.indexOf(best), 1);
    if (!idle.length) break;
  }
  if (!idle.length) return;
  for (const inc of sim.airIncidents || []) {
    if (inc.secured || listTeams().some(t => t.incidentId === inc.id)) continue;
    let best = null; let bd = Infinity;
    for (const t of idle) {
      if (!inTeamRange(t, inc)) continue;
      const d = hdist(t, inc);
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) continue;
    best.path = route(best, inc);
    best.siteId = null;
    best.incidentId = inc.id;
    best.state = 'enroute';
    idle.splice(idle.indexOf(best), 1);
    if (!idle.length) break;
  }
}
const PAINTED_SECURE_MULT = 2;

function siteValue(s) {
  return siteRecoverValue(s);
}


function crimsonNear(x, z, r) {
  return sim.uaps.some(u => u.tierKey === 'crimson' && u.mode === 'flight' && Math.hypot(u.x - x, u.z - z) < r);
}

// ---------------------------------------------------------------------------
// Covert ground routing: Dijkstra over the road graph plus off-road legs.
// Edge cost = travel time × penalty while inside any current sighting radius.
// ---------------------------------------------------------------------------
const NODE_STEP = 5;
const nodes = [];  // { x, z }
const edges = [];  // per node: [{ to, len, mx, mz }]
let ROAD_NODES = 0;
const gridIndex = new Map();

function nodeAt(p) {
  for (let i = 0; i < nodes.length; i++) {
    if (Math.hypot(nodes[i].x - p.x, nodes[i].z - p.z) < 0.5) return i; // merge junctions
  }
  nodes.push({ x: p.x, z: p.z });
  edges.push([]);
  return nodes.length - 1;
}

export function rebuildAssetGraph() {
  towns = LEVEL.populatedZones.filter(z => z.kind === 'town');
  nodes.length = 0;
  edges.length = 0;
  gridIndex.clear();

  for (const road of LEVEL.roads) {
    let prev = null;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / NODE_STEP));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const idx = nodeAt({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
        if (prev !== null && prev !== idx) {
          const p = nodes[prev];
          const q = nodes[idx];
          const len = Math.hypot(q.x - p.x, q.z - p.z);
          const e = { len, mx: (p.x + q.x) / 2, mz: (p.z + q.z) / 2 };
          edges[prev].push({ to: idx, ...e });
          edges[idx].push({ to: prev, ...e });
        }
        prev = idx;
      }
    }
  }
  ROAD_NODES = nodes.length;

  const GRID = 20;
  for (let gx = -WORLD.half; gx <= WORLD.half; gx += GRID) {
    for (let gz = -WORLD.half; gz <= WORLD.half; gz += GRID) {
      nodes.push({ x: gx, z: gz });
      edges.push([]);
      gridIndex.set(`${gx},${gz}`, nodes.length - 1);
    }
  }
  const linkOffroad = (i, j) => {
    edges[i].push({ to: j, offroad: true });
    edges[j].push({ to: i, offroad: true });
  };
  for (const [key, i] of gridIndex) {
    const [gx, gz] = key.split(',').map(Number);
    for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const j = gridIndex.get(`${gx + dx * GRID},${gz + dz * GRID}`);
      if (j !== undefined) linkOffroad(i, j);
    }
  }
  for (let i = 0; i < ROAD_NODES; i++) {
    const n = nodes[i];
    const gx = Math.floor(n.x / GRID) * GRID;
    const gz = Math.floor(n.z / GRID) * GRID;
    for (const [ox, oz] of [[0, 0], [GRID, 0], [0, GRID], [GRID, GRID]]) {
      const j = gridIndex.get(`${gx + ox},${gz + oz}`);
      if (j !== undefined) linkOffroad(i, j);
    }
  }
}
rebuildAssetGraph();

function inSightline(x, z) {
  for (const zone of LEVEL.populatedZones) {
    if (Math.hypot(x - zone.x, z - zone.z) < sim.exposure.zones[zone.id].radius) return true;
  }
  return false;
}

function offroadCost(a, b) {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(len / 4));
  let t = 0;
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n;
    const x = a.x + (b.x - a.x) * f;
    const z = a.z + (b.z - a.z) * f;
    const speed = TEAM.offroadSpeed * (inRiver(x, z) ? TEAM.fordSpeedMult : 1);
    t += (len / n / speed) * (inSightline(x, z) ? TEAM.routePenalty : 1);
  }
  return t;
}

function nearestNodes(p, k) {
  return nodes
    .map((n, i) => ({ i, d: Math.hypot(n.x - p.x, n.z - p.z) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, k)
    .map(o => o.i);
}

export function route(from, to) {
  const N = nodes.length;
  const S = N;
  const G = N + 1;
  const dist = new Float64Array(N + 2).fill(Infinity);
  const prev = new Int32Array(N + 2).fill(-1);
  const done = new Uint8Array(N + 2);
  const extra = { [S]: [], ...Object.fromEntries(nodes.map((_, i) => [i, []])) };

  extra[S].push({ to: G, cost: offroadCost(from, to) });
  for (const i of nearestNodes(from, 6)) extra[S].push({ to: i, cost: offroadCost(from, nodes[i]) });
  for (const i of nearestNodes(to, 6)) extra[i].push({ to: G, cost: offroadCost(nodes[i], to) });

  dist[S] = 0;
  for (;;) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < N + 2; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u === -1 || u === G) break;
    done[u] = 1;
    const out = u < N
      ? edges[u].map(e => ({
          to: e.to,
          cost: e.offroad
            ? offroadCost(nodes[u], nodes[e.to])
            : (e.len / TEAM.roadSpeed) * (inSightline(e.mx, e.mz) ? TEAM.routePenalty : 1)
        })).concat(extra[u])
      : extra[u];
    for (const e of out) {
      if (dist[u] + e.cost < dist[e.to]) {
        dist[e.to] = dist[u] + e.cost;
        prev[e.to] = u;
      }
    }
  }

  const path = [];
  for (let v = G; v !== -1 && v !== S; v = prev[v]) path.unshift(v === G ? { x: to.x, z: to.z } : { ...nodes[v] });
  return path;
}

// ---------------------------------------------------------------------------
// Ballistic fall + impact prediction
// ---------------------------------------------------------------------------
function stepFall(b, dt) {
  const k = Math.max(0, 1 - FALL.drag * dt);
  b.vx *= k;
  b.vz *= k;
  b.vy -= FALL.gravity * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
}

function townInView(x, z) {
  return towns.find(t => Math.hypot(x - t.x, z - t.z) < sim.exposure.zones[t.id].radius * CANNON.viewRadiusMult) || null;
}

// Where would this contact come down if hit right now?
export function predictImpact(u) {
  const b = { x: u.x, y: u.y, z: u.z, vx: u.vx, vy: 0, vz: u.vz };
  for (let i = 0; i < 600 && b.y > getTerrainHeight(b.x, b.z); i++) stepFall(b, 0.05);
  const zone = zoneAtPoint(b.x, b.z);
  const view = townInView(u.x, u.z);
  return {
    x: b.x,
    z: b.z,
    zoneName: zone ? zone.name : null,
    viewName: view ? view.name : null,
    danger: Boolean((zone && (zone.kind === 'town' || zone.kind === 'homestead')) || view)
  };
}

// ---------------------------------------------------------------------------
// Sites
// ---------------------------------------------------------------------------
function createSite(kind, u, x, z) {
  if (kind === 'wreck') { x = clampEdge(x); z = clampEdge(z); }
  const site = {
    id: sim.siteSeq++,
    kind,
    cls: u.cls,
    tierKey: u.tierKey,
    uapId: u.id,
    x, z,
    y: getTerrainHeight(x, z),
    age: 0,
    secured: false,
    heading: Math.atan2(u.vz, u.vx),
    abductee: !!u.abductee,
    caseId: u.id,
    identified: true,
    scanProgress: 1
  };
  inheritIdentity(site, u);
  sim.sites.push(site);
  return site;
}

export function makeWreckSite({ x, z, cls, tierKey, arvId, keepArv, uapId }) {
  x = clampEdge(x); z = clampEdge(z);
  const site = {
    id: sim.siteSeq++,
    kind: 'wreck',
    cls,
    tierKey: tierKey || 'passive',
    uapId: uapId != null ? uapId : -1,
    x, z,
    y: getTerrainHeight(x, z),
    age: 0,
    secured: false,
    heading: 0,
    abductee: false,
    caseId: uapId != null ? uapId : -1,
    identified: true,
    scanProgress: 1,
    arvId: arvId || null,
    keepArv: !!keepArv
  };
  sim.sites.push(site);
  emit('UAP_CRASHED', site);
  return site;
}

function removeUap(u) {
  const i = sim.uaps.indexOf(u);
  if (i >= 0) sim.uaps.splice(i, 1);
}

// ---------------------------------------------------------------------------
// Lure
// ---------------------------------------------------------------------------
// Single lift-off helper: fresh heading away from the lure, slow climb, immune to lures.
function beginClimbout(u) {
  const L = lureHolding(u) || listLures().find(l => l.active) || sim.assets.lure;
  let ang = Math.random() * Math.PI * 2;
  if (L && hdist(u, L) > 1) {
    ang = Math.atan2(u.z - L.z, u.x - L.x) + (Math.random() - 0.5) * 1.4;
  }
  const sp = u.tier.speed * (u.speedScale || 1) * LURE.climboutSpeedMult;
  u.mode = 'climbout';
  u.lane = null;
  u.lureImmune = true;
  u.climbT = LURE.climboutTime;
  u.climbHeading = ang;
  u.vx = Math.cos(ang) * sp;
  u.vz = Math.sin(ang) * sp;
  u.vy = LURE.climboutVy;
}

function updateClimbout(u, dt) {
  u.climbT -= dt;
  u.x += u.vx * dt;
  u.y += u.vy * dt;
  u.z += u.vz * dt;
  if (u.climbT <= 0) {
    const sp = u.tier.speed * (u.speedScale || 1);
    u.mode = 'flight';
    u.lane = null;
    u.vx = Math.cos(u.climbHeading) * sp;
    u.vz = Math.sin(u.climbHeading) * sp;
    u.vy = 0;
    if (u.y < 25) u.y = 25;
  }
}

export function onLureRemoved(L) { releaseLured(L); }

function releaseLured(only) {
  for (const u of sim.uaps) {
    if (only && lureHolding(u) !== only) continue;
    if (u.eventFleet) continue;
    if (u.mode === 'lured' || u.mode === 'hover' || (u.mode === 'landed' && !u.secured)) {
      if (u.mode === 'landed') {
        dropLandedSite(u);
        beginClimbout(u);
      } else {
        u.mode = 'flight';
        u.lane = null;
        u.vy = 4; // never landed: not immune
      }
    }
  }
  if (only) only.capturedId = null;
  else for (const l of listLures()) l.capturedId = null;
}

function dropLandedSite(u) {
  const i = sim.sites.findIndex(s => s.uapId === u.id && s.kind === 'intact');
  if (i >= 0) {
    const s = sim.sites[i];
    for (const t of listTeams()) {
      if (t.state === 'securing' && t.siteId === s.id) {
        t.state = 'idle';
        t.siteId = null;
        t.progress = 0;
      }
    }
    sim.sites.splice(i, 1);
    emit('SITE_LOST', s);
  }
}

function updateOneLure(L, dt) {
  if (L.disabledUntil && sim.elapsedReal < L.disabledUntil) return;
  if (L.capturedId !== null && !sim.uaps.some(u => u.id === L.capturedId)) L.capturedId = null;
  const held = L.capturedId !== null ? sim.uaps.find(u => u.id === L.capturedId) : null;
  if (held && held.mode === 'landed') {
    L.energy = Math.max(0, L.energy - LURE.energyDrainPerSec * dt);
    if (L.energy <= 0 || !L.active) {
      dropLandedSite(held);
      beginClimbout(held);
      L.capturedId = null;
    }
    return;
  }
  L.energy = Math.min(LURE.energyMax, L.energy + LURE.energyRegenPerSec * dt);
  if (!L.active) return;
  if (L.capturedId !== null) return;
  for (const u of sim.uaps) {
    if (u.mode !== 'flight' || u.lureImmune || u.gift || hdist(u, L) > LURE.attractRadius) continue;
    if (lureHolding(u)) continue;
    if (Math.random() < LURE.captureRate[u.tierKey] * dt) {
      u.mode = 'lured';
      u.lane = null;
      u.hoverTime = 0;
      L.capturedId = u.id;
      lureNudgeUsed = true;
      emit('UAP_LURED', u);
      break;
    }
  }
  if (L.capturedId === null) lureNudge(L, dt);
}

// of the shift that has waited `after` s with nothing drawn in pulls the nearest lure-able contact
// within `radius` straight in (full tier speed, short hover) so it is down ~20 s after placement.
let lureNudgeUsed = false;
export function resetLureNudge() { lureNudgeUsed = false; }
function lureNudge(L, dt) {
  const cfg = assetHooks.lureNudge ? assetHooks.lureNudge() : null;
  if (!cfg || lureNudgeUsed) return;
  L.nudgeWait = (L.nudgeWait || 0) + dt;
  if (L.nudgeWait < (cfg.after ?? 6)) return;
  let best = null, bd = cfg.radius ?? 170;
  for (const u of sim.uaps) {
    if (u.mode !== 'flight' || u.lureImmune || u.gift || u.decoy || u.foreign || u.stalker) continue;
    if (u.abductee || u.abducting || u.abductTarget || u.zip) continue;
    if (!(LURE.captureRate[u.tierKey] > 0) || lureHolding(u)) continue;
    const d = hdist(u, L);
    if (d < bd) { bd = d; best = u; }
  }
  if (!best) return;
  lureNudgeUsed = true;
  best.mode = 'lured';
  best.lane = null;
  best.hoverTime = 0;
  best.lureNudged = { landTime: cfg.landTime ?? 5 };
  L.capturedId = best.id;
  emit('UAP_LURED', best);
}

function updateLure(dt) {
  if (sim.phase !== 'LIVE') return;
  for (const L of listLures()) updateOneLure(L, dt);
  syncLegacy();
}

function updateLuredUap(u, dt) {
  const L = lureHolding(u);
  if (!L || !L.active) {
    u.mode = 'flight';
    return;
  }
  // Land just beside the specialist, not on top of them
  const lx = L.x + 5;
  const lz = L.z;
  const ground = getTerrainHeight(lx, lz);

  if (u.mode === 'lured') {
    const tx = lx - u.x;
    const ty = ground + LURE.hoverAlt - u.y;
    const tz = lz - u.z;
    const d = Math.hypot(tx, ty, tz);
    if (d < LURE.hoverRadius) {
      u.mode = 'hover';
      u.hoverTime = 0;
      return;
    }
    const speed = u.tier.speed * (u.lureNudged ? 1 : LURE.approachSpeedMult);
    u.vx = (tx / d) * speed;
    u.vy = (ty / d) * speed;
    u.vz = (tz / d) * speed;
    u.x += u.vx * dt;
    u.y += u.vy * dt;
    u.z += u.vz * dt;
    return;
  }

  // Hover, then settle
  u.hoverTime += dt;
  const t = Math.min(1, u.hoverTime / (u.lureNudged ? Math.min(u.lureNudged.landTime, LURE.landTime[u.tierKey]) : LURE.landTime[u.tierKey]));
  const ease = t * t * (3 - 2 * t);
  const wob = (1 - t) * 1.5;
  u.x = lx + Math.cos(u.phase * 0.7) * wob;
  u.z = lz + Math.sin(u.phase * 0.7) * wob;
  u.y = ground + LURE.hoverAlt + (u.cls.size * 0.3 - LURE.hoverAlt) * ease;
  u.vx = u.vy = u.vz = 0;
  if (t >= 1) {
    u.mode = 'landed';
    u.y = ground + u.cls.size * 0.3;
    const site = createSite('intact', u, u.x, u.z);
    emit('UAP_LANDED', site);
    if (sim.phase === 'LIVE') emit('LANDING_SEEN', { id: u.id });
  }
}

// ---------------------------------------------------------------------------
// Cannon
// ---------------------------------------------------------------------------
function inCone(c, u) {
  const d = hdist(u, c);
  if (d > CANNON.range || d < 2) return false;
  return Math.abs(wrap(Math.atan2(u.z - c.z, u.x - c.x) - c.azimuth)) <= CANNON.arcHalfDeg * DEG;
}

export function downUap(u, cannon, source) {
  if (!u || u.mode === 'falling') return;
  u.downSource = source || (cannon ? 'cannon' : 'sam');
  sim.shootdowns += 1;
  if (cannon) cannon.kills = (cannon.kills || 0) + 1;
  clearLureCapture(u.id);
  const base = (u.tierKey === 'crimson' ? (KILL && KILL.crimson) : (KILL && KILL.base)) || 500;
  const bonus = isIdentified(u) ? ((KILL && KILL.identifiedBonus) || 0) : 0;
  const pts = Math.round(base + bonus);
  awardScore(pts, { kind: 'kill', label: u.tierKey === 'crimson' ? 'CRIMSON KILL' : 'SPLASH', className: u.cls && u.cls.name });
  if (isNevadaAO()) chainStep(u.id, 'down', pts, u.cls && u.cls.name);
  u.mode = 'falling';
  u.lane = null;
  u.vy = 0;
  u.zip = null;
  emit('UAP_DOWNED', u);
  const town = townInView(u.x, u.z);
  if (town && !isNevadaAO()) {
    triggerCatastrophicBreach(`SHOOTDOWN IN VIEW OF ${town.name} — the fireball lit up the whole town. Shift terminated.`);
  } else if (town) {
    const e = sim.exposure;
    e.heat = Math.min(EXPOSURE.heatMax - 1, e.heat + 12);
    e.peakHeat = Math.max(e.peakHeat, e.heat);
  }
}

function isCannonTarget(u) {
  if (!u || u.decoy) return false;
  if (u.mode === 'falling' || u.mode === 'landed' || u.mode === 'hover') return false;
  if (!isNevadaAO()) return true;
  return (u.tierKey === 'crimson' || u.stalker) && isIdentified(u);
}

function updateOneCannon(c, dt) {
  c.flash = Math.max(0, c.flash - dt * 4);
  if (sim.phase === 'LIVE') { c.armed = true; c.auto = true; }
  if (c.disabledUntil && sim.elapsedReal < c.disabledUntil) { c.trackId = null; c.dwell = 0; c.prediction = null; return; }

  if (c.auto !== false && c.armed && sim.phase === 'LIVE') {
    let best = null;
    for (const u of sim.uaps) {
      if (!isCannonTarget(u)) continue;
      const d = hdist(u, c);
      if (d <= CANNON.range && d >= 2 && (!best || d < hdist(best, c))) best = u;
    }
    if (best) c.targetAzimuth = Math.atan2(best.z - c.z, best.x - c.x);
  }

  const diff = wrap(c.targetAzimuth - c.azimuth);
  const maxStep = CANNON.traverseDegPerSec * DEG * dt;
  c.azimuth = wrap(c.azimuth + Math.max(-maxStep, Math.min(maxStep, diff)));

  if (!c.armed || sim.phase !== 'LIVE') {
    c.trackId = null;
    c.dwell = 0;
    c.prediction = null;
    return;
  }
  c.cooldown = Math.max(0, c.cooldown - dt);

  let target = null;
  for (const u of sim.uaps) {
    if (!isCannonTarget(u) || !inCone(c, u)) continue;
    if (!target || hdist(u, c) < hdist(target, c)) target = u;
  }
  if (!target) {
    c.trackId = null;
    c.dwell = 0;
    c.prediction = null;
    return;
  }
  if (target.id !== c.trackId) {
    c.trackId = target.id;
    c.dwell = 0;
  }
  c.dwell += dt;
  c.prediction = predictImpact(target);
  const dwellNeed = CANNON.dwell * (isNevadaAO() && radarCovers(target.x, target.z) ? RADAR.cueDwellMult : 1);
  c.radarCued = dwellNeed < CANNON.dwell;

  const ammo = c.ammo == null ? 99 : c.ammo;
  c.townHold = isNevadaAO() && impactBlocked(c.prediction);
  if (c.townHold) c.dwell = Math.min(c.dwell, dwellNeed * 0.9);
  if (!c.townHold && c.dwell >= dwellNeed && c.cooldown <= 0 && ammo > 0) {
    const hit = Math.random() < CANNON.hitChance[target.tierKey];
    c.shots += 1;
    if (c.ammo != null) c.ammo -= 1;
    c.cooldown = CANNON.cooldown;
    c.dwell = 0;
    c.flash = 1;
    c.lastShot = { x: target.x, y: target.y, z: target.z, hit, at: sim.elapsedReal };
    emit('CANNON_FIRE', { hit, target, cannon: c });
    if (!cannonHeatMasked(c.x, c.z, sim.elapsedReal)) addZoneNoise(c.x, c.z, CANNON.noiseExposure, 'cannon');
    if (hit && sim.phase === 'LIVE') downUap(target, c);
  }
}

function updateCannon(dt) {
  for (const c of listCannons()) updateOneCannon(c, dt);
  syncLegacy();
}

function updateFalling(u, dt) {
  stepFall(u, dt);
  u.phase += dt * 6; // tumble
  if (u.y > getTerrainHeight(u.x, u.z)) return;
  u.x = clampEdge(u.x); u.z = clampEdge(u.z);
  const site = createSite('wreck', u, u.x, u.z);
  site.downSource = u.downSource || null;
  if (u.eventFleet) site.eventFleet = true;
  removeUap(u);
  emit('UAP_CRASHED', site);
  if (isNevadaAO()) {
    resolveImpact(site);
    return;
  }
  const zone = zoneAtPoint(site.x, site.z);
  if (zone && (zone.kind === 'town' || zone.kind === 'homestead') && !inSafeEngage(site.x, site.z)) {
    triggerCatastrophicBreach(`DOWNED CRAFT IMPACTED ${zone.name} — civilian casualties, national news. Shift terminated.`);
  }
}

// ---------------------------------------------------------------------------
// Ground team
// ---------------------------------------------------------------------------
function onRoad(x, z) {
  for (const road of LEVEL.roads) {
    for (let i = 1; i < road.points.length; i++) {
      if (distToSegment({ x, z }, road.points[i - 1], road.points[i]) < TEAM.onRoadDist) return true;
    }
  }
  return false;
}

export function teamSpeedAt(x, z) {
  const m = teamMult('teamSpeedMult');
  if (onRoad(x, z)) return TEAM.roadSpeed * m;
  return TEAM.offroadSpeed * (inRiver(x, z) ? TEAM.fordSpeedMult : 1) * m;
}

export function siteCrashPayout(site) {
  if (!site || !site.cls || site.kind === 'abductee') return 0;
  const base = site.kind === 'intact' ? RETRIEVAL.intactBase : RETRIEVAL.wreckBase;
  const ident = site.identified !== false && RETRIEVAL.identifiedMult ? RETRIEVAL.identifiedMult : 1;
  return Math.round(base * (site.cls.mult || 1) * ident) + (site.kind === 'intact' ? LURE.recoverBonus : 0);
}

// Returns the bonus paid, or -1 if the site is not paintable / already painted.
export function paintSite(site) {
  if (!site || site.painted === true || site.secured) return -1;
  if (site.kind !== 'wreck' && site.kind !== 'intact') return -1;
  site.painted = true;
  const pay = siteCrashPayout(site);
  const got = awardScore(pay, { kind: 'intel', label: 'GROUND COORDINATES — SITE PAINTED', className: site.cls && site.cls.name });
  emit('SITE_PAINTED', { site, pts: got || 0 });
  return got || 0;
}

function bankRetrieval(t) {
  const cargo = t.carrying;
  if (cargo.kind === 'abductee') {
    const pay = Math.round((CASE.abducteeBonus || 0) / 2);
    awardScore(pay, { kind: 'abductee', label: 'ABDUCTEE RECOVERED' });
    pushHighlight({ type: 'abductee', points: pay, x: t.x, z: t.z, className: cargo.cls.name, uapId: cargo.uapId });
    sim.retrievals.push({ kind: 'abductee', className: cargo.cls.name, pts: pay, abductee: true });
    t.carrying = null;
    grantIntel('abductee');
    if (assetHooks.onAbducteeRecovered) assetHooks.onAbducteeRecovered();
    emit('RETRIEVAL_COMPLETE', { kind: 'abductee', className: cargo.cls.name, pts: pay, abductee: true });
    return;
  }
  const base = cargo.kind === 'intact' ? RETRIEVAL.intactBase : RETRIEVAL.wreckBase;
  const ident = cargo.identified && RETRIEVAL.identifiedMult ? RETRIEVAL.identifiedMult : 1;
  let pts = Math.round(base * cargo.cls.mult * ident) + (cargo.kind === 'intact' ? LURE.recoverBonus : 0);
  if (cargo.abductee) {
    pts += CASE.abducteeBonus;
    pushHighlight({ type: 'abductee', points: CASE.abducteeBonus, x: t.x, z: t.z, className: cargo.cls.name, uapId: cargo.uapId });
  }
  const abBonus = cargo.abductee ? (CASE.abducteeBonus || 0) : 0;
  awardScore(pts - abBonus, { kind: 'retrieval', label: 'GROUND TEAM RETRIEVALS', className: cargo.cls.name });
  if (abBonus) awardScore(abBonus, { kind: 'abductee', label: 'ABDUCTEE RECOVERED', className: cargo.cls.name });
  if (isNevadaAO()) {
    if (cargo.uapId != null && cargo.uapId >= 0) chainStep(cargo.uapId, 'recover', pts, cargo.cls.name);
    onRecovered(cargo, { x: t.x, z: t.z });
  }
  sim.retrievals.push({ kind: cargo.kind, className: cargo.cls.name, pts, abductee: !!cargo.abductee });
  t.carrying = null;
  emit('RETRIEVAL_COMPLETE', { kind: cargo.kind, className: cargo.cls.name, pts, abductee: !!cargo.abductee, eventFleet: !!cargo.eventFleet });
}

function updateTeam(dt) {
  if (sim.phase === 'LIVE') autoAssignTeams();
  for (const t of listTeams().slice()) updateOneTeam(t, dt);
}

function updateOneTeam(t, dt) {
  if (t.disabledUntil && sim.elapsedReal < t.disabledUntil) return;

  // Crimson contacts nearby pin the team down
  const threatened = sim.phase === 'LIVE' && sim.uaps.some(u =>
    u.tierKey === 'crimson' && u.mode === 'flight' && isHostile(u) && hdist(u, t) < TEAM.crimsonThreatRange);
  if (threatened && !t.suppressed) emit('TEAM_SUPPRESSED', t);
  t.suppressed = threatened;

  if (sim.phase !== 'LIVE') return;

  if (threatened && t.state !== 'securing') return;

  if (t.state === 'enroute' && t.siteId != null) {
    const cur = sim.sites.find(s => s.id === t.siteId);
    if (!cur) {
      t.state = 'idle';
      t.path = [];
    } else if (t.path.length && crimsonNear(t.path[0].x, t.path[0].z, TEAM.crimsonThreatRange * 1.5)) {
      t.path = route(t, cur);
    }
  }

  if (t.state === 'securing') {
    const site = sim.sites.find(s => s.id === t.siteId);
    if (!site) {
      t.state = 'idle';
      return;
    }
    if (!t.suppressed) t.progress += (dt / RETRIEVAL.secureTime[site.kind]) * (site.painted ? PAINTED_SECURE_MULT : 1) * teamMult('secureMult');
    if (t.progress >= 1) {
      site.secured = true;
      sim.sites.splice(sim.sites.indexOf(site), 1);
      const landedU = sim.uaps.find(x => x.id === site.uapId);
      if (landedU) {
        removeUap(landedU);
        clearLureCapture(landedU.id);
      }
      t.carrying = {
        kind: site.kind, cls: site.cls, abductee: !!site.abductee, identified: site.identified !== false,
        tierKey: site.tierKey, uapId: site.caseId != null ? site.caseId : site.uapId,
        arvId: site.arvId || null, keepArv: !!site.keepArv,
        eventFleet: !!site.eventFleet
      };
      t.siteId = null;
      t.progress = 0;
      emit('SITE_SECURED', site);
      noteRecovered(site);
      t.path = route(t, { x: t.stageX, z: t.stageZ });
      t.state = 'exfil';
    }
    return;
  }

  if (t.path.length) {
    const wp = t.path[0];
    const dx = wp.x - t.x;
    const dz = wp.z - t.z;
    const d = Math.hypot(dx, dz);
    const stepLen = teamSpeedAt(t.x, t.z) * dt;
    if (d <= stepLen) {
      t.x = wp.x;
      t.z = wp.z;
      t.path.shift();
    } else {
      t.x += (dx / d) * stepLen;
      t.z += (dz / d) * stepLen;
    }
    if (t.path.length) return;
  }

  if (t.incidentId != null) {
    const inc = (sim.airIncidents || []).find(i => i.id === t.incidentId);
    if (!inc || inc.secured || t.recalled || t.carrying || t.siteId != null) t.incidentId = null;
    else { t.state = 'enroute'; return; }
  }

  // Arrived (or idle): bank cargo at staging, or start securing a site
  const atStage = Math.hypot(t.x - t.stageX, t.z - t.stageZ) < TEAM.arriveDist * 2;
  if (t.carrying) {
    if (atStage) {
      bankRetrieval(t);
      t.state = 'staged';
      t.recalled = false;
    } else {
      sendHome(t, 'exfil');
    }
    return;
  }
  const site = sim.sites.find(s => !s.secured && hdist(s, t) < TEAM.arriveDist + 2 && !claimedSite(s.id, t));
  if (t.recalled && atStage) t.recalled = false;
  if (site && !t.recalled) {
    if (!shouldAutoRecover(site)) {
      wipeTeamAtUnidentified(site, t);
      return;
    }
    t.state = 'securing';
    t.siteId = site.id;
    t.progress = 0;
    emit('SECURING_STARTED', site);
  } else if (t.state !== 'staged') {
    t.state = atStage ? 'staged' : 'idle';
    if (!atStage) sendHome(t, 'idle');
  }
}
function sendHome(t, state) {
  t.path = route(t, { x: t.stageX, z: t.stageZ });
  if (!t.path.length) t.path = [{ x: t.stageX, z: t.stageZ }];
  t.state = state;
}

function updateSites(dt) {
  if (sim.phase !== 'LIVE') return;
  const teams = listTeams();
  for (let i = sim.sites.length - 1; i >= 0; i--) {
    const s = sim.sites[i];
    s.age += dt;
    const beingSecured = teams.some(t => t.state === 'securing' && t.siteId === s.id);
    if (s.kind === 'intact' && !s.eventFleet && !beingSecured && s.age > RETRIEVAL.intactLiftoff) {
      const u = sim.uaps.find(x => x.id === s.uapId && x.mode === 'landed');
      if (u) {
        beginClimbout(u);
        clearLureCapture(u.id);
      }
      sim.sites.splice(i, 1);
      emit('SITE_LOST', s);
    }
  }
}

// ---------------------------------------------------------------------------
// Per-step update (after uaps.js, before exposure.js)
// ---------------------------------------------------------------------------
setSplashFn((u) => downUap(u, null, 'sam'));
const townGuard = u => isNevadaAO() && impactBlocked(predictImpact(u));
setFireGuard(townGuard);
setArsenalHooks({
  downUap: (u, src) => downUap(u, null, src),
  makeWreckSite,
  breach: reason => triggerCatastrophicBreach(reason),
  fireGuard: townGuard
});

export function updateAssets(dt) {
  updateCommandAssets(dt);
  if (sim.phase === 'LIVE') updateArsenal(dt);
  updateHelo(dt);
  updateLure(dt);
  for (const u of [...sim.uaps]) {
    if (u.mode === 'lured' || u.mode === 'hover') updateLuredUap(u, dt);
    else if (u.mode === 'climbout') updateClimbout(u, dt);
    else if (u.mode === 'falling') updateFalling(u, dt);
  }
  updateCannon(dt);
  updateTeam(dt);
  updateSites(dt);
}
