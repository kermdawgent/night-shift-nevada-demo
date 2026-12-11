import { sim } from './state.js';
import { LOGI, GH, PRED, HULL_LIFT, WORLD } from './config.js';
import { emit } from './events.js';
const banner = (text, warn, dur) => emit('BANNER', { text, warn, dur });
import { isNevadaAO } from './scan.js';
import { getActiveMap } from './maps/runtime.js';
import { inMap, pullInside, lostContactOrbit } from './mapBounds.js';

let hooks = { downUap: null, creditHulls: null, getTerrainHeight: null };
export function setLogisticsHooks(h) { Object.assign(hooks, h); }

const LIM = WORLD.half - 10;
const clampW = (v) => Math.max(-LIM, Math.min(LIM, v));
let missileSeq = 1;

function terrain(x, z) {
  try { return (hooks.getTerrainHeight && hooks.getTerrainHeight(x, z)) || 0; } catch (e) { return 0; }
}

function active() { return isNevadaAO() && !!dumbPos(); }

export function dumbPos() {
  if (!isNevadaAO()) return null;
  let map = null;
  try { map = getActiveMap(); } catch (e) { map = null; }
  const d = map && map.dumb;
  return d ? { x: d.x, z: d.z, name: d.name, label: d.label } : null;
}

function newPred(d) {
  return {
    x: d.x + 8, y: terrain(d.x + 8, d.z) + LOGI.padAlt, z: d.z, heading: 0,
    state: 'parked', orbitCenter: { x: d.x, z: d.z }, orbitAngle: 0, trackId: null,
    missiles: PRED.missiles, timer: 0, resume: null, kills: 0,
  };
}

export function resetLogistics() {
  const d = dumbPos();
  sim.gh = { battery: GH.battery, state: 'field', timer: 0, resume: null, reason: '' };
  sim.pred = d ? newPred(d) : null;
  sim.hellfires = [];
  sim.hellfireBursts = [];
  sim.hullLift = { queue: [], helo: null };
}

export function ghBusy() {
  return isNevadaAO() && !!sim.gh && sim.gh.state !== 'field';
}

export function startShiftLogistics() {
  if (!active()) return;
  if (!sim.pred) sim.pred = newPred(dumbPos());
  const p = sim.pred;
  const oc = sim.reaper && sim.reaper.orbitCenter ? sim.reaper.orbitCenter : { x: 0, z: 0 };
  p.resume = { x: clampW(oc.x + PRED.startOffset.x), z: clampW(oc.z + PRED.startOffset.z) };
  p.state = 'return';
  p.missiles = PRED.missiles;
  p.trackId = null;
  banner(`MQ-1 PREDATOR AIRBORNE FROM THE DUMB — ${PRED.missiles} HELLFIRES`, false, 4);
}

export function drainCapture(isVideo) {
  if (!active() || sim.phase !== 'LIVE' || !sim.gh || sim.gh.state !== 'field') return;
  sim.gh.battery = Math.max(0, sim.gh.battery - (isVideo ? GH.videoCost : GH.photoCost));
}

export function requestRtb(which) {
  if (!active()) return { ok: false, msg: 'NO DUMB IN THIS AO' };
  if (which === 'gh') {
    const g = sim.gh;
    if (!g || g.state !== 'field') return { ok: false, msg: 'GLOBAL HAWK ALREADY RTB' };
    beginGhRtb(false);
    return { ok: true, msg: 'GLOBAL HAWK RTB — DUMB RESUPPLY' };
  }
  const p = sim.pred;
  if (!p || p.state !== 'field') return { ok: false, msg: 'PREDATOR NOT ON STATION' };
  beginPredRtb(false);
  return { ok: true, msg: 'PREDATOR RTB — DUMB REARM' };
}

function beginGhRtb(forced) {
  const g = sim.gh, r = sim.reaper;
  g.state = 'rtb';
  g.resume = { x: r.orbitCenter.x, z: r.orbitCenter.z };
  g.reason = forced ? 'low' : 'manual';
  r.waypoints = [];
  if (forced) banner('GLOBAL HAWK RECORDER FULL — RTB TO THE DUMB TO OFFLOAD', true, 4);
  else banner('GLOBAL HAWK RTB — DATA OFFLOAD AT THE DUMB', false, 3);
  emit('GH_RTB', { forced });
}

function beginPredRtb(forced) {
  const p = sim.pred;
  p.state = 'rtb';
  p.resume = { x: p.orbitCenter.x, z: p.orbitCenter.z };
  p.trackId = null;
  if (forced) banner('PREDATOR WINCHESTER — RTB TO THE DUMB FOR REARM', true, 4);
  else banner('PREDATOR RTB — DUMB REARM', false, 3);
  emit('PRED_RTB', { forced });
}

export function predOrbit(x, z) {
  const p = sim.pred;
  if (!active() || !p) return false;
  const c = { x: clampW(x), z: clampW(z) };
  let ok = false;
  if (p.state === 'field') { p.orbitCenter = c; p.trackId = null; ok = true; }
  else if (p.state === 'return') { p.resume = c; p.orbitCenter = { ...c }; p.trackId = null; ok = true; }
  if (ok) {
    emit('DRONE_TASKED', { kind: 'pred', mode: 'orbit' });
    emit('MQ1_SUMMONED', { mode: 'orbit' });
  }
  return ok;
}

// vectored onto a contact the Global Hawk has already identified.
export const MQ1_IDENT_MSG = 'IDENTIFY WITH THE GLOBAL HAWK CAMERA FIRST';
let lastCue = null;
export function mq1LastCue() { return lastCue; }
export function mq1Cue(msg, warn = true, secs = 2.2, reason = null) {
  lastCue = { msg, warn, reason, at: sim.elapsedReal || 0 };
  banner(msg, warn, secs);
}

export function predTrack(u) {
  const p = sim.pred;
  if (!active() || !p || !u) return false;
  if (p.state !== 'field' && p.state !== 'return') return false;
  if (u.identified !== true) return false;
  if (!inMap(u.x, u.z)) return false; // off-map contacts can't be tracked
  p.trackId = u.id;
  p.lastContact = { x: u.x, z: u.z };
  emit('DRONE_TASKED', { kind: 'pred', mode: 'follow' });
  return true;
}

// reason: 'station' | 'ammo' | 'target' | 'decoy' | 'down' | 'unidentified' | 'passive' | 'range' | null (ok)
export function hellfireEligible(u) {
  const p = sim.pred;
  if (!u) return { ok: false, reason: 'target', msg: 'NO TARGET' };
  if (u.decoy) return { ok: false, reason: 'decoy', msg: 'DECOY — NO VALID TARGET' };
  if (u.mode === 'falling') return { ok: false, reason: 'down', msg: 'TARGET ALREADY DOWN' };
  if (u.identified !== true) return { ok: false, reason: 'unidentified', msg: MQ1_IDENT_MSG };
  if (u.tierKey === 'passive') return { ok: false, reason: 'passive', msg: 'PASSIVE CONTACT — WEAPONS HOLD' };
  if (!p || p.state !== 'field') return { ok: false, reason: 'station', msg: 'PREDATOR NOT ON STATION' };
  if (p.missiles <= 0) return { ok: false, reason: 'ammo', msg: 'NO HELLFIRES LEFT' };
  const dist = Math.hypot(u.x - p.x, u.z - p.z);
  if (dist > PRED.range) {
    return { ok: false, reason: 'range', dist, range: PRED.range,
      msg: `MQ-1 OUT OF RANGE — MOVE THE PREDATOR CLOSER (now ${Math.round(dist)} / range ${Math.round(PRED.range)})` };
  }
  return { ok: true, reason: null, dist, range: PRED.range, msg: 'HELLFIRE READY' };
}

// Shared MQ-1 strike request (MQ-1 tool click, H key / Hellfire button). Fires only when eligible;
// an identified strike-legal target out of range summons the MQ-1 toward it instead (never auto-fires).
export function requestMq1Strike(u, name) {
  const el = hellfireEligible(u);
  if (el.ok) {
    const r = fireHellfire(u);
    emit('MQ1_SUMMONED', { mode: 'strike', id: u ? u.id : null, outcome: 'fired' });
    return r;
  }
  if (el.reason === 'range') {
    const vectored = predTrack(u);
    mq1Cue(vectored ? `${el.msg} — MQ-1 VECTORING TO ${name || 'TARGET'}` : el.msg, true, 2.8, 'range');
    emit('MQ1_SUMMONED', { mode: 'strike', id: u ? u.id : null, outcome: vectored ? 'vectoring' : 'range' });
    return { ...el, vectored };
  }
  mq1Cue(el.msg, true, el.reason === 'unidentified' ? 2.4 : 1.8, el.reason);
  emit('MQ1_SUMMONED', { mode: 'strike', id: u ? u.id : null, outcome: el.reason });
  return el;
}

export function fireHellfire(u) {
  const e = hellfireEligible(u);
  if (!e.ok) return e;
  const p = sim.pred;
  p.missiles -= 1;
  p.trackId = u.id;
  p.lastContact = { x: u.x, z: u.z };
  sim.hellfires.push({
    id: missileSeq++, x: p.x, y: p.y - 0.5, z: p.z,
    targetId: u.id, tx: u.x, ty: u.y, tz: u.z, life: 4,
  });
  banner('RIFLE — HELLFIRE AWAY (' + p.missiles + ' LEFT)', false, 3);
  emit('HELLFIRE_FIRED', u);
  return { ok: true, msg: 'HELLFIRE AWAY' };
}

export function queueHullPickup(x, z, gain, label) {
  if (!sim.hullLift) sim.hullLift = { queue: [], helo: null };
  sim.hullLift.queue.push({ x, z, gain, label });
  banner('HULL STRUCTURE STAGED — DUMB HELO INBOUND', false, 3);
}

export function pendingHulls() {
  const h = sim.hullLift;
  if (!h) return 0;
  let s = 0;
  for (const j of h.queue) s += j.gain || 0;
  if (h.helo && h.helo.state !== 'home' && h.helo.job) s += h.helo.job.gain || 0;
  return s;
}

// Move obj toward (tx,tz) at speed; returns remaining horizontal distance.
function flyTo(obj, tx, tz, speed, dt, setHeading) {
  const dx = tx - obj.x, dz = tz - obj.z;
  const d = Math.hypot(dx, dz);
  if (d > 1e-4) {
    const step = Math.min(d, speed * dt);
    obj.x += (dx / d) * step;
    obj.z += (dz / d) * step;
    if (setHeading) obj.heading = Math.atan2(dz, dx);
  }
  return Math.hypot(tx - obj.x, tz - obj.z);
}

function easeTo(v, target, rate, dt) {
  const s = rate * dt;
  return Math.abs(target - v) <= s ? target : v + Math.sign(target - v) * s;
}

// Shared RTB flight for both drones. Returns true on arrival at the pad.
function rtbFlight(obj, d, dt) {
  const dist = flyTo(obj, d.x, d.z, LOGI.rtbSpeed, dt, true);
  if (dist < 25) {
    const padY = terrain(d.x, d.z) + LOGI.padAlt;
    obj.y = easeTo(obj.y, padY, 10, dt);
    if (obj.y < terrain(obj.x, obj.z) + LOGI.padAlt) obj.y = terrain(obj.x, obj.z) + LOGI.padAlt;
  }
  if (dist < LOGI.arriveDist) {
    obj.x = d.x; obj.z = d.z;
    obj.y = terrain(d.x, d.z) + LOGI.padAlt;
    return true;
  }
  return false;
}

function updateGh(dt, d) {
  const g = sim.gh, r = sim.reaper;
  if (!g || !r) return;
  if (g.state === 'field') {
    if (sim.phase === 'LIVE' && !r.down) {
      g.battery = Math.max(0, g.battery - GH.drainPerSec * dt);
      if (g.battery <= GH.lowAt) beginGhRtb(true);
    }
    return;
  }
  if (r.down) return;
  if (g.state === 'rtb') {
    if (rtbFlight(r, d, dt)) { g.state = 'resupply'; g.timer = g.offloadTime = (GH.offload ?? LOGI.resupply); g.startBatt = g.battery; }
  } else if (g.state === 'resupply') {
    g.timer = Math.max(0, g.timer - dt);
    const k = 1 - g.timer / (g.offloadTime || LOGI.resupply);
    const b0 = g.startBatt != null ? g.startBatt : g.battery;
    g.battery = b0 + (GH.battery - b0) * k;
    r.y = Math.max(r.y, terrain(r.x, r.z) + LOGI.padAlt);
    if (g.timer <= 0) {
      g.battery = GH.battery;
      g.state = 'return';
      banner('GLOBAL HAWK DATA OFFLOADED — RETURNING TO STATION', false, 3);
    }
  } else if (g.state === 'return') {
    const rs = g.resume || r.orbitCenter;
    const dist = flyTo(r, rs.x, rs.z, LOGI.rtbSpeed, dt, true);
    r.y = easeTo(r.y, 42, 7, dt);
    if (dist < LOGI.arriveDist) {
      g.state = 'field';
      r.orbitCenter = { x: rs.x, z: rs.z };
      g.resume = null;
    }
  }
}

function updatePred(dt, d) {
  const p = sim.pred;
  if (!p) return;
  if (p.state === 'parked') return;
  if (p.state === 'field') {
    let tracked = null;
    if (p.trackId != null) {
      const u = (sim.uaps || []).find((q) => q.id === p.trackId) || null;
      const crashed = !u && (sim.sites || []).some((s) => s.uapId === p.trackId);
      if (u && u.mode !== 'falling' && inMap(u.x, u.z)) {
        tracked = u;
      } else {
        // Culled or crossed the map edge: drop the lock and circle the last in-bounds contact point.
        if (!crashed && (!u || u.mode !== 'falling')) {
          p.orbitCenter = lostContactOrbit(p.lastContact, p);
          p.orbitAngle = Math.atan2(p.z - p.orbitCenter.z, p.x - p.orbitCenter.x);
          banner('MQ-1 CONTACT LOST — ORBITING LAST KNOWN POSITION', false, 2.5);
        }
        p.trackId = null;
      }
    }
    if (tracked) {
      p.lastContact = { x: tracked.x, z: tracked.z };
      const dx = p.x - tracked.x, dz = p.z - tracked.z;
      const dd = Math.hypot(dx, dz) || 1;
      // Track slot is kept inside the map so the Predator is never steered off it.
      const slot = pullInside(tracked.x + (dx / dd) * PRED.followOffset, tracked.z + (dz / dd) * PRED.followOffset, 6);
      flyTo(p, slot.x, slot.z, PRED.speed * 1.2, dt, false);
      p.heading = Math.atan2(tracked.z - p.z, tracked.x - p.x);
      p.orbitCenter = pullInside(tracked.x, tracked.z);
    } else {
      const c = p.orbitCenter;
      const dist = Math.hypot(p.x - c.x, p.z - c.z);
      if (dist > PRED.orbitRadius + 3) {
        flyTo(p, c.x, c.z, PRED.speed, dt, true);
        p.orbitAngle = Math.atan2(p.z - c.z, p.x - c.x);
      } else {
        p.orbitAngle += PRED.orbitRate * dt;
        const nx = c.x + Math.cos(p.orbitAngle) * PRED.orbitRadius;
        const nz = c.z + Math.sin(p.orbitAngle) * PRED.orbitRadius;
        const ddx = nx - p.x, ddz = nz - p.z;
        if (Math.hypot(ddx, ddz) > 1e-4) p.heading = Math.atan2(ddz, ddx);
        // Fly onto the circle (speed-capped) instead of assigning the point, so a new orbit centre never jumps.
        flyTo(p, nx, nz, PRED.speed, dt, false);
      }
    }
    p.y = easeTo(p.y, Math.max(PRED.alt, terrain(p.x, p.z) + 10), 8, dt);
    if (p.missiles <= 0 && sim.hellfires.length === 0) beginPredRtb(true);
  } else if (p.state === 'rtb') {
    if (rtbFlight(p, d, dt)) { p.state = 'resupply'; p.timer = PRED.rearm ?? LOGI.resupply; }
  } else if (p.state === 'resupply') {
    p.timer = Math.max(0, p.timer - dt);
    if (p.timer <= 0) {
      p.missiles = PRED.missiles;
      p.state = 'return';
      banner(`PREDATOR REARMED — ${PRED.missiles} HELLFIRES — RETURNING`, false, 3);
    }
  } else if (p.state === 'return') {
    const rs = p.resume || p.orbitCenter;
    const dist = flyTo(p, rs.x, rs.z, LOGI.rtbSpeed, dt, true);
    p.y = easeTo(p.y, Math.max(PRED.alt, terrain(p.x, p.z) + 10), 7, dt);
    if (dist < LOGI.arriveDist) {
      p.state = 'field';
      p.orbitCenter = { x: rs.x, z: rs.z };
      p.orbitAngle = Math.atan2(p.z - rs.z, p.x - rs.x);
      p.resume = null;
    }
  }
}

function updateMissiles(dt) {
  const list = sim.hellfires, p = sim.pred;
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    m.life -= dt;
    const u = (sim.uaps || []).find((q) => q.id === m.targetId);
    if (!u || u.mode === 'falling' || m.life <= 0) {
      sim.hellfireBursts.push({ x: m.x, y: m.y, z: m.z, t0: sim.elapsedReal });
      emit('HELLFIRE_IMPACT', { x: m.x, y: m.y, z: m.z, hit: false });
      list.splice(i, 1);
      continue;
    }
    m.tx = u.x; m.ty = u.y; m.tz = u.z;
    const dx = u.x - m.x, dy = u.y - m.y, dz = u.z - m.z;
    const dist = Math.hypot(dx, dy, dz);
    const step = PRED.missileSpeed * dt;
    if (dist <= 3 || dist <= step) {
      const chance = u.tierKey === 'crimson' ? PRED.crimsonHitChance : PRED.hitChance;
      const hit = Math.random() < chance;
      if (hit) {
        if (p) p.kills += 1;
        hooks.downUap && hooks.downUap(u, null, 'hellfire');
        banner('HELLFIRE IMPACT — SPLASH ' + (u.cls ? u.cls.name : 'CONTACT'), false, 3);
      } else {
        banner('HELLFIRE MISS — TARGET JINKED', true, 3);
      }
      sim.hellfireBursts.push({ x: u.x, y: u.y, z: u.z, t0: sim.elapsedReal });
      emit('HELLFIRE_IMPACT', { x: u.x, y: u.y, z: u.z, hit });
      list.splice(i, 1);
      continue;
    }
    m.x += (dx / dist) * step;
    m.y += (dy / dist) * step;
    m.z += (dz / dist) * step;
  }
  const now = sim.elapsedReal;
  sim.hellfireBursts = sim.hellfireBursts.filter((b) => now - b.t0 < 1.5);
}

function creditJob(job) {
  if (job && job.gain) hooks.creditHulls && hooks.creditHulls(job.gain, job.label);
}

function updateHull(dt, d) {
  const h = sim.hullLift;
  if (!h) return;
  if (sim.phase !== 'LIVE') {
    if (h.queue.length || h.helo) {
      for (const j of h.queue) creditJob(j);
      if (h.helo && h.helo.state !== 'home' && !h.helo.credited) creditJob(h.helo.job);
      h.queue = [];
      h.helo = null;
    }
    return;
  }
  if (!h.helo && h.queue.length) {
    const job = h.queue.shift();
    h.helo = { x: d.x, y: terrain(d.x, d.z) + HULL_LIFT.alt, z: d.z, state: 'out', job, t: 0, heading: 0, credited: false };
  }
  const o = h.helo;
  if (!o) return;
  if (o.state === 'out') {
    const dist = flyTo(o, o.job.x, o.job.z, HULL_LIFT.speed, dt, true);
    o.y = easeTo(o.y, terrain(o.x, o.z) + HULL_LIFT.alt, 10, dt);
    if (dist < 2) { o.state = 'load'; o.t = 0; }
  } else if (o.state === 'load') {
    o.t += dt;
    o.y = easeTo(o.y, terrain(o.x, o.z) + 3, 12, dt);
    if (o.t >= HULL_LIFT.loadTime) {
      creditJob(o.job);
      o.credited = true;
      o.state = 'home';
    }
  } else if (o.state === 'home') {
    const dist = flyTo(o, d.x, d.z, HULL_LIFT.speed, dt, true);
    o.y = easeTo(o.y, terrain(o.x, o.z) + HULL_LIFT.alt, 10, dt);
    if (dist < 3) h.helo = null;
  }
}

export function updateLogistics(dt) {
  const d = dumbPos();
  if (!d) return;
  if (!sim.gh || !sim.hullLift || !sim.hellfires) resetLogistics();
  if (!sim.hellfireBursts) sim.hellfireBursts = [];
  updateGh(dt, d);
  updatePred(dt, d);
  updateMissiles(dt);
  updateHull(dt, d);
}
