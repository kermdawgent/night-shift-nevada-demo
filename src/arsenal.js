import { sim, awardScore, fmtMoney, prefs } from './state.js';
import { queueHullPickup } from './logistics.js';
import { WORLD, ASSET, ARV, RADAR, DISINFO, ZIP, FOLLOW, CHAIN, LEVEL, AIRSPACE, JAMMER_SELF_EMP } from './config.js';
import { downAirliner } from './airspace.js';
import { emit } from './events.js';
const banner = (text, warn, dur) => emit('BANNER', { text, warn, dur });
import { publishCivilianPost, setPostInterceptor } from './feed.js';
import { zoneAtPoint } from './exposure.js';
import { isNevadaAO, isIdentified, isHostile, identifyContact } from './scan.js';
import { chargeSupply, canPlaceKind, jammerExposeStart, bookLostGear } from './commandAssets.js';
import { getTerrainHeight } from './terrain.js';
import { AIR_BASE, nightAt, arvUnlockNight } from './campaign.js';
import { inMap, pullInside, lostContactOrbit } from './mapBounds.js';
import { missionDef } from './missions.js';

let hooks = { downUap: null, makeWreckSite: null, breach: null };
let lastErr = '';
let idSeq = 1;
let wreckSeq = 0;
let guard = false;
let installed = false;

export function setArsenalHooks(h) {
  hooks = Object.assign({ downUap: null, makeWreckSite: null, breach: null }, h || {});
}
export function lastPlaceError() { return lastErr; }

function now() { return sim.elapsedReal || 0; }
function fail(msg) { lastErr = msg; return null; }

function ensure() {
  if (!sim.assets) sim.assets = {};
  const a = sim.assets;
  for (const k of ['cannons', 'sams', 'lures', 'jammers', 'roadblocks', 'radars', 'disinfo', 'arvs']) {
    if (!Array.isArray(a[k])) a[k] = [];
  }
  if (typeof sim.hulls !== 'number') sim.hulls = 0;
  if (!Array.isArray(sim.arvFleet)) sim.arvFleet = [];
  if (typeof sim.arvBuilt !== 'number') sim.arvBuilt = 0;
  if (sim.follow === undefined) sim.follow = null;
  if (!Array.isArray(sim.jamBursts)) sim.jamBursts = [];
  if (!sim.chain || typeof sim.chain !== 'object') sim.chain = {};
  if (sim.frontPage === undefined) sim.frontPage = null;
  if (sim.cityCrash === undefined) sim.cityCrash = null;
  if (!Array.isArray(sim.uaps)) sim.uaps = [];
  if (!Array.isArray(sim.sites)) sim.sites = [];
}

export function resetArsenal() {
  if (!sim.assets) sim.assets = {};
  sim.assets.radars = [];
  sim.assets.disinfo = [];
  sim.assets.arvs = [];
  sim.hulls = 0;
  sim.arvFleet = [];
  sim.arvBuilt = 0;
  sim.follow = null;
  sim.jamBursts = [];
  sim.chain = {};
  sim.frontPage = null;
  sim.cityCrash = null;
  sim.arvMissionSeeded = false;
  selfEmpLog = [];
  guard = false;
  fieldBannerAt = -999;
  ensure();
  seedMissionArvs();
}

function seedMissionArvs() {
  const md = missionDef();
  const n = md && md.arvFleet > 0 ? Math.floor(md.arvFleet) : 0;
  if (!n || sim.arvMissionSeeded) return;
  sim.arvMissionSeeded = true;
  for (let i = 1; i <= n; i++) {
    if (!sim.arvFleet.some((f) => f.id === `ARV-M${i}`)) sim.arvFleet.push({ id: `ARV-M${i}`, type: 'arv-mk1', state: 'ready', builtAt: now(), mission: true });
  }
}
export function arvAirborneMax() {
  const md = missionDef();
  return Math.max(ASSET.arv.max, (md && md.arvFleet) || 0);
}

// ---------------------------------------------------------------- content
const HANDLES = ['@definitely_a_local', '@SkyIsFakeLOL', '@NVPatriotDad1979', '@weather_guy_dan', '@ratio_bot_9000', '@Basin_Facts', '@not_a_fed_lol', '@lensflare_larry'];
const pick = (arr, seed) => arr[Math.abs(Math.floor(seed)) % arr.length];
const pickRand = (arr) => arr[Math.floor(Math.random() * arr.length)];

const MEAN = [
  (t) => `Imagine thinking a lens flare in ${t} is news. Touch grass, buddy.`,
  (t) => `Third "UFO" this month from ${t}. Third time it was Venus. Do better.`,
  (t) => `Nobody in ${t} saw anything. We would know. We are all very awake.`,
  (t) => `This is just a weather balloon with main character energy. Delete.`,
  (t) => `Ratio. Also your phone camera is from 2014 and it shows.`,
  (t) => `Sir this is a ${t} gas station parking lot. Nothing is happening.`,
  (t) => `Posting blurry dots and calling it disclosure is not the flex you think it is.`,
  (t) => `${t} locals confirm: you were just up too late. Go to bed.`,
  (t) => `Cool story. Did the aliens also steal your reading comprehension?`,
  (t) => `That was a drone. A normal one. From a normal hobbyist. Case closed.`,
  (t) => `The only thing unidentified here is your credibility.`,
  (t) => `Oh good, another expert in the comments. Please, enlighten us, ${t} Dave.`
];
const THREATS = [
  () => `delete this or your router is going to have a very bad night`,
  () => `we know where your WiFi lives`,
  () => `nice phone. shame if it updated itself into a brick`,
  () => `your smart fridge is going to start ordering only kale. consider this a warning`,
  () => `keep posting and your printer will never work again. we mean never`,
  () => `your thermostat has opinions about this post and they are not good`,
  () => `the cloud remembers. also the cloud is mad at you`,
  () => `delete it or every autocorrect you own becomes very, very weird`,
  () => `your streaming password will be changed to something unpronounceable`
];
const OUTAGE = [
  (t) => `Basin Broadband: service interruption in ${t}, cause unknown, ETA unknown.`,
  (t) => `Basin Broadband: we are aware of an outage affecting ${t}. Have you tried not posting?`,
  (t) => `Basin Broadband: ${t} users may experience total silence. Technicians are not dispatched.`,
  (t) => `Basin Broadband status: ${t} is offline. This is normal. Please stand by.`,
  (t) => `Basin Broadband: a mystery backhoe has affected ${t}. We do not own a backhoe.`,
  (t) => `Basin Broadband: ${t} outage resolved soon(tm). Reason withheld for your comfort.`
];
const CONTAIN = [
  (t) => `${t}: that loud bang was a transformer. The scorch mark is a lawn art project. Move along.`,
  (t) => `Utility crew in ${t} confirms a routine propane hiccup. Zero saucers were involved.`,
  (t) => `Eyewitnesses in ${t} are now recalling a very normal Tuesday. Funny how that works.`,
  (t) => `${t} cleanup: totally ordinary weather debris. Do not look at the weather debris.`,
  (t) => `Reminder from the ${t} Community Facts Council: you saw a firework. Everyone saw a firework.`
];

function squadReplies(n, text, seed) {
  const out = [];
  for (let i = 0; i < n; i++) out.push({ handle: pick(HANDLES, seed + i * 3 + 1), text: text(i) });
  return out;
}

// ---------------------------------------------------------------- placement
export function placeRadar(x, z) {
  ensure();
  if (!isNevadaAO()) return fail('NEVADA ONLY');
  if (!canPlaceKind('radar')) return fail('CANNOT PLACE RADAR');
  if (!chargeSupply('radar', sim.phase === 'LIVE')) return fail('NOT ENOUGH SUPPLY');
  const r = { id: `radar-${idSeq++}`, x, z, hp: ASSET.radar.hp, destroyed: false, hitT: 0, sweep: 0 };
  sim.assets.radars.push(r);
  return r;
}

// placement preview: { zone, name, dist, inReach (within radius + snap), taken (squad already there) } or null.
export function disinfoTownFor(x, z) {
  let best = null;
  let bd = Infinity;
  for (const zn of (LEVEL.populatedZones || [])) {
    if (zn.kind !== 'town' && zn.kind !== 'homestead') continue;
    const d = Math.hypot(zn.x - x, zn.z - z);
    if (d < bd) { bd = d; best = zn; }
  }
  if (!best) return null;
  const taken = ((sim.assets && sim.assets.disinfo) || []).some((s) => s.zoneId === best.id);
  return { zone: best, name: best.name, dist: bd, inReach: bd <= best.radius + ASSET.disinfo.snap, taken };
}

// (x, z) must be within a town's reach unless zoneId names the town (confirmed preview). Never field.
export function placeDisinfo(x, z, zoneId = null) {
  ensure();
  if (!isNevadaAO()) return fail('NEVADA ONLY');
  let best = null;
  if (zoneId != null) {
    best = (LEVEL.populatedZones || []).find((zn) => zn.id === zoneId && (zn.kind === 'town' || zn.kind === 'homestead')) || null;
  } else {
    const t = disinfoTownFor(x, z);
    if (t && t.inReach) best = t.zone;
  }
  if (!best) return fail('NO TOWN IN RANGE');
  if (sim.assets.disinfo.some((s) => s.zoneId === best.id)) return fail('SQUAD ALREADY HERE');
  if (!canPlaceKind('disinfo')) return fail('CANNOT PLACE DISINFO');
  if (!chargeSupply('disinfo', sim.phase === 'LIVE')) return fail('NOT ENOUGH SUPPLY');
  const s = {
    id: `disinfo-${idSeq++}`, zoneId: best.id, name: best.name, x: best.x, z: best.z,
    radius: best.radius + ASSET.disinfo.pad, level: 0, lastAt: -999, offlineUntil: 0, contained: 0
  };
  sim.assets.disinfo.push(s);
  return s;
}

export function deployArv(x, z) {
  ensure();
  if (!isNevadaAO()) return fail('NEVADA ONLY');
  if (sim.phase !== 'LIVE') return fail('LIVE ONLY');
  seedMissionArvs();
  const entry = sim.arvFleet.find((f) => f.state === 'ready');
  if (!entry) return fail('NO ARV READY');
  const airborne = sim.assets.arvs.filter((a) => a.state !== 'falling').length;
  if (airborne >= arvAirborneMax()) return fail('ARV ALREADY AIRBORNE');
  const t = sim.assets.team;
  const sx = t ? (t.stageX !== undefined ? t.stageX : t.x) : AIR_BASE.x;
  const sz = t ? (t.stageZ !== undefined ? t.stageZ : t.z) : AIR_BASE.z;
  const arv = {
    id: entry.id, type: entry.type, x: sx, y: getTerrainHeight(sx, sz) + 3, z: sz,
    homeX: x, homeZ: z, hp: ARV.hp, state: 'inbound', ang: 0, fireT: ARV.fireEvery * 0.5,
    targetId: null, vy: 0, beam: null, spin: { x: 0, y: 0, z: 0 }, keep: false
  };
  entry.state = 'deployed';
  sim.assets.arvs.push(arv);
  banner(`${arv.id} DEPLOYED`, false, 2.5);
  return arv;
}

// ---------------------------------------------------------------- jammer
export function jammerReady(j) { return !!j && now() >= (j.readyAt || 0); }
export function jammerCooldownLeft(j) { return j ? Math.max(0, (j.readyAt || 0) - now()) : 0; }

function jamTargets(j) {
  const r = ASSET.jammer.radius;
  const out = [];
  for (const u of sim.uaps) {
    if (u.decoy) continue;
    if (!['flight', 'lured', 'hover', 'climbout'].includes(u.mode)) continue;
    if (Math.hypot(u.x - j.x, u.z - j.z) <= r) out.push(u);
  }
  return out;
}

// painted hostile, not falling) is in its ring, no airliner or friendly ARV is, and nothing the burst would
// down is over/near a town or would fall on one (same impactBlocked rule as cannons/SAMs; disinfo cover
// clears it). Manual fireJammer is unaffected. Caller (main.js tickAutoJammers) throttles + fires.
// Returns 'ok' or why it holds: 'not-ready'|'no-hostile'|'unidentified'|'airliner'|'arv'|'town'.
export function jammerAutoWhy(j) {
  if (!j || !jammerReady(j)) return 'not-ready';
  ensure();
  const r = ASSET.jammer.radius;
  const targets = jamTargets(j);
  const hostiles = targets.filter((u) => (u.tierKey === 'crimson' || u.paintedHostile) && u.mode !== 'falling');
  if (!hostiles.length) return 'no-hostile';
  if (!hostiles.some((u) => isIdentified(u))) return 'unidentified';
  for (const jet of ((sim.exposure && sim.exposure.airliners) || [])) {
    if (Math.hypot(jet.x - j.x, jet.z - j.z) <= r) return 'airliner';
  }
  for (const a of (sim.assets.arvs || [])) {
    if (a.state !== 'falling' && Math.hypot(a.x - j.x, a.z - j.z) <= r) return 'arv';
  }
  // Town hold: every craft the burst would down (ARVs in the ring already held above).
  // hooks.fireGuard is assets.js townGuard = impactBlocked(predictImpact(u)) — injected, so no import cycle.
  for (const u of targets) {
    if (impactBlocked({ x: u.x, z: u.z })) return 'town';
    if (hooks.fireGuard && hooks.fireGuard(u)) return 'town';
  }
  return 'ok';
}

export function jammerAutoWants(j) { return jammerAutoWhy(j) === 'ok'; }

export function jammerRingTowns(x, z) {
  const r = ASSET.jammer.radius;
  const out = [];
  for (const zn of (LEVEL.populatedZones || [])) {
    if (zn.kind !== 'town' && zn.kind !== 'homestead') continue;
    if (Math.hypot(zn.x - x, zn.z - z) < r + zn.radius) out.push(zn.name);
  }
  return out;
}

export function fireJammer(j) {
  ensure();
  if (!isNevadaAO()) return { ok: false, downed: 0, reason: 'NEVADA ONLY' };
  if (sim.phase !== 'LIVE') return { ok: false, downed: 0, reason: 'LIVE ONLY' };
  if (j && !sim.assets.jammers.includes(j)) j = null;
  if (!j) {
    let bestN = -1;
    for (const c of sim.assets.jammers) {
      if (!jammerReady(c)) continue;
      const n = jamTargets(c).length;
      if (n > bestN) { bestN = n; j = c; }
    }
    if (!j) {
      const left = Math.min(...sim.assets.jammers.map(jammerCooldownLeft));
      return { ok: false, downed: 0, reason: sim.assets.jammers.length ? `RECHARGING ${Math.ceil(left)}s` : 'NO JAMMER' };
    }
  }
  if (!jammerReady(j)) return { ok: false, downed: 0, reason: `RECHARGING ${Math.ceil(jammerCooldownLeft(j))}s` };
  const r = ASSET.jammer.radius;
  const targets = jamTargets(j);
  let downed = 0;
  for (const u of targets) {
    if (hooks.downUap) { hooks.downUap(u, 'jammer'); downed++; }
  }
  for (const a of sim.assets.arvs) {
    if (a.state === 'falling') continue;
    if (Math.hypot(a.x - j.x, a.z - j.z) <= r) { arvDown(a, true); downed++; }
  }
  // airliner inside the ring comes down (AIRLINER_DOWN cause 'jammer' -> mission fail). Else random.
  const md = missionDef();
  const allJets = Boolean(md && md.jammerHitsAirliners);
  for (const jet of (sim.exposure.airliners || []).slice()) {
    if (Math.hypot(jet.x - j.x, jet.z - j.z) <= r && (allJets || Math.random() < AIRSPACE.jammerHitChance)) { downAirliner(jet, 'jammer'); downed++; }
  }
  j.readyAt = now() + ASSET.jammer.cooldown;
  j.burstAt = now();
  jammerExposeStart(j);
  sim.jamBursts.push({ x: j.x, z: j.z, r, at: now() });
  const selfEmp = jamSelfEmp(j);
  banner(`EW BURST — ${downed} DOWN${selfEmp}`, !!selfEmp, 3);
  const zn = zoneAtPoint(j.x, j.z) || nearTown(j.x, j.z, r);
  if (zn) {
    const town = zn.name;
    withGuard(() => publishCivilianPost({
      source: 'jammer', kind: 'flavor', place: town, zoneId: zn.id, x: j.x, z: j.z,
      text: pickRand([
        `Every phone in ${town} just died at the same time and the lights flickered. Anyone else?`,
        `Power blinked in ${town}, my phone rebooted, and the dog is staring at the ceiling.`
      ]),
      penaltyMult: 0, flavor: true, force: true
    }));
  }
  return { ok: true, downed, reason: '', selfEmp };
}

// (PACK EMP offline fields: offlineUntil + disabledUntil, track / missile dropped). Returns the
// banner suffix (' · OWN CANNON + RADAR OFFLINE 4s') or '' when nothing was hit.
const SELF_EMP_LABEL = { radar: 'RADAR', cannon: 'CANNON', sam: 'SAM' };
let selfEmpLog = [];
export function jamSelfEmpLog() { return selfEmpLog.map(e => ({ t: e.t, kinds: e.kinds.slice(), ids: e.ids.slice() })); }
function jamSelfEmp(j) {
  const cfg = JAMMER_SELF_EMP;
  if (!cfg || !(cfg.seconds > 0)) return '';
  const t = now();
  const R = ASSET.jammer.radius * (cfg.radiusFrac || 0.7);
  const until = t + cfg.seconds;
  const kinds = [];
  const ids = [];
  const knock = (kind, o, i) => {
    if (!o || o.destroyed || Math.hypot(o.x - j.x, o.z - j.z) > R) return;
    o.offlineUntil = Math.max(o.offlineUntil || 0, until);
    o.disabledUntil = Math.max(o.disabledUntil || 0, until);
    if (kind === 'sam') o.missile = null;
    else if (kind === 'cannon') { o.trackId = null; o.dwell = 0; o.prediction = null; }
    else if (kind === 'radar') o.trackId = null;
    if (!kinds.includes(kind)) kinds.push(kind);
    ids.push(o.id || `${kind}-${i}`);
  };
  const a = sim.assets;
  (a.radars || []).forEach((o, i) => knock('radar', o, i));
  (a.cannons || []).forEach((o, i) => knock('cannon', o, i));
  (a.sams || []).forEach((o, i) => knock('sam', o, i));
  if (!kinds.length) return '';
  selfEmpLog.push({ t: Math.round(t * 10) / 10, kinds, ids });
  if (selfEmpLog.length > 60) selfEmpLog.shift();
  return ` · OWN ${kinds.map(k => SELF_EMP_LABEL[k]).join(' + ')} OFFLINE ${Math.round(cfg.seconds)}s`;
}

function nearTown(x, z, r) {
  for (const zn of (LEVEL.populatedZones || [])) {
    if (Math.hypot(zn.x - x, zn.z - z) <= zn.radius + r * 0.5) return zn;
  }
  return null;
}

function withGuard(fn) {
  const was = guard;
  guard = true;
  try { return fn(); } finally { guard = was; }
}

// ---------------------------------------------------------------- follow
const FOLLOW_EDGE_MARGIN = 6; // follow slot is kept this far inside the map edge

export function followUap(u) {
  ensure();
  if (!isNevadaAO() || !u) return false;
  if (!inMap(u.x, u.z)) { banner('CONTACT OUTSIDE THE AO — CANNOT FOLLOW', false, 2); return false; }
  const prevV = sim.follow && sim.follow.v;
  sim.follow = { uapId: u.id, v: prevV || null, last: { x: u.x, z: u.z } };
  if (sim.reaper) sim.reaper.waypoints = [];
  const nm = isIdentified(u) && u.cls ? u.cls.name : 'UNKNOWN';
  banner(`DRONE FOLLOWING — ${nm}`, false, 2.5);
  emit('DRONE_TASKED', { kind: 'gh', mode: 'follow' });
  return true;
}

export function releaseFollow(reason) {
  ensure();
  if (!sim.follow) return false;
  sim.follow = null;
  if (reason) banner(reason, false, 2.5);
  return true;
}

export function followTargetUap() {
  ensure();
  if (!sim.follow) return null;
  return sim.uaps.find((u) => u.id === sim.follow.uapId) || null;
}

export function isZipping(u) { return !!(u && u.zip); }

// New orbit centre for the Global Hawk; the orbit phase starts on the drone's side of the circle so
// the flight back is a straight, speed-capped leg (main.js updateReaper), never a jump.
function setReaperOrbit(c) {
  const r = sim.reaper;
  r.orbitCenter = { x: c.x, z: c.z };
  r.orbitAngle = Math.atan2(r.z - c.z, r.x - c.x);
}

function validateFollow() {
  if (!sim.follow) return;
  const u = followTargetUap();
  // A hostile that turns on the drone ends the follow: following it while it hunts the bird is a feedback loop.
  if (u && u.tierKey === 'crimson' && u.paintedHostile && !u.zip && sim.reaper && Math.hypot(u.x - sim.reaper.x, u.z - sim.reaper.z) < 40) {
    sim.reaper.orbitCenter = { x: sim.reaper.x, z: sim.reaper.z };
    releaseFollow('BREAK — HOSTILE TURNED ON THE BIRD, FOLLOW RELEASED');
    return;
  }
  // Contact culled or crossed the map edge: drop the lock and circle the last in-bounds contact point.
  // The drone is never moved here, only given a new orbit centre it flies to smoothly.
  if (!u || !inMap(u.x, u.z)) {
    const crashed = !u && (sim.sites || []).some((s) => s.uapId === sim.follow.uapId);
    if (sim.reaper) setReaperOrbit(lostContactOrbit(sim.follow.last, sim.reaper));
    releaseFollow(crashed ? 'FOLLOW LOST — RETURNING TO ORBIT' : 'CONTACT LOST — ORBITING LAST KNOWN POSITION');
    return;
  }
  if (u.mode === 'falling' || u.mode === 'landed' || u.zip) {
    if (sim.reaper) setReaperOrbit(pullInside(u.x, u.z));
    releaseFollow('FOLLOW LOST — RETURNING TO ORBIT');
  } else {
    sim.follow.last = { x: u.x, z: u.z };
  }
}

export function followSteer() {
  ensure();
  if (!isNevadaAO() || !sim.follow) return null;
  validateFollow();
  const u = followTargetUap();
  if (!u || !sim.reaper) return null;
  // (slow or hovering contacts) and from whichever side the drone was on, so drone and contact chased
  // each other in circles. Direction and side are now latched and only refreshed by real contact motion.
  const f = sim.follow;
  const sp = Math.hypot(u.vx || 0, u.vz || 0);
  if (sp > 3 || !f.dir) {
    const dx0 = sp > 0.5 ? u.vx / sp : Math.cos(sim.reaper.heading || 0);
    const dz0 = sp > 0.5 ? u.vz / sp : Math.sin(sim.reaper.heading || 0);
    f.dir = f.dir ? { dx: f.dir.dx * 0.9 + dx0 * 0.1, dz: f.dir.dz * 0.9 + dz0 * 0.1 } : { dx: dx0, dz: dz0 };
    const n = Math.hypot(f.dir.dx, f.dir.dz) || 1; f.dir.dx /= n; f.dir.dz /= n;
  }
  const dx = f.dir.dx; const dz = f.dir.dz;
  const px = -dz; const pz = dx;
  if (!f.side) f.side = ((sim.reaper.x - u.x) * px + (sim.reaper.z - u.z) * pz) >= 0 ? 1 : -1;
  const side = f.side;
  const a = (FOLLOW.trailAngle || 45) * Math.PI / 180;
  const back = Math.cos(a) * FOLLOW.offset, lat = Math.sin(a) * FOLLOW.offset;
  const sx = u.x - dx * back + px * side * lat;
  const sz = u.z - dz * back + pz * side * lat;
  // Never steer the bird off the map: keep the slot inside and drop any outward feed-forward velocity.
  const slot = pullInside(sx, sz, FOLLOW_EDGE_MARGIN);
  const h = WORLD.half - FOLLOW_EDGE_MARGIN;
  const rp = sim.reaper;
  let vx = u.vx || 0, vz = u.vz || 0;
  if (slot.x !== sx && vx * sx > 0) vx = 0;
  else if (Math.abs(rp.x) >= h && vx * rp.x > 0) vx = 0;
  if (slot.z !== sz && vz * sz > 0) vz = 0;
  else if (Math.abs(rp.z) >= h && vz * rp.z > 0) vz = 0;
  return { x: slot.x, z: slot.z, vx, vz };
}

// ---------------------------------------------------------------- paint zip
const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const lerp = (a, b, t) => a + (b - a) * t;

export function startPaintZip(u) {
  ensure();
  if (!isNevadaAO() || !u || u.gift || !sim.reaper) return false;
  const rp = sim.reaper;
  const sp = Math.hypot(u.vx || 0, u.vz || 0);
  let dx; let dz;
  if (sp > 0.5) { dx = u.vx / sp; dz = u.vz / sp; }
  else { dx = rp.x - u.x; dz = rp.z - u.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
  const px = -dz;
  const pz = dx;
  const pass = { x: rp.x + px * ZIP.passOffset, y: (rp.y || 0) + 1, z: rp.z + pz * ZIP.passOffset };
  const lim = WORLD.half - 15;
  const ex = Math.max(-lim, Math.min(lim, pass.x + dx * ZIP.exitDist));
  const ez = Math.max(-lim, Math.min(lim, pass.z + dz * ZIP.exitDist));
  const ey = Math.max(getTerrainHeight(ex, ez) + 20, pass.y + 10);
  u.zip = { t: 0, pass, exit: { x: ex, y: ey, z: ez }, from: { x: u.x, y: u.y, z: u.z } };
  u.abducting = false;
  u.abductTarget = null;
  u.lane = null;
  u.identified = true;
  u.paintedHostile = true;
  u.hostileAt = now() + ZIP.approach + ZIP.exit + ZIP.graceAfter;
  if (sim.follow && sim.follow.uapId === u.id) sim.follow = null;
  emit('PAINT_ZIP', u);
  return true;
}

export function updateZip(u, dt) {
  if (!u || !u.zip) return false;
  const z = u.zip;
  z.t += dt;
  const total = ZIP.approach + ZIP.exit;
  const px = u.x; const py = u.y; const pz = u.z;
  if (z.t < ZIP.approach) {
    const s = smooth(z.t / ZIP.approach);
    u.x = lerp(z.from.x, z.pass.x, s); u.y = lerp(z.from.y, z.pass.y, s); u.z = lerp(z.from.z, z.pass.z, s);
  } else if (z.t < total) {
    const s = smooth((z.t - ZIP.approach) / ZIP.exit);
    u.x = lerp(z.pass.x, z.exit.x, s); u.y = lerp(z.pass.y, z.exit.y, s); u.z = lerp(z.pass.z, z.exit.z, s);
  } else {
    u.x = z.exit.x; u.y = z.exit.y; u.z = z.exit.z;
    u.zip = null;
    u.zipReturnAt = now();
    const rp = sim.reaper;
    if (rp) {
      const l = Math.hypot(rp.x - u.x, rp.z - u.z) || 1;
      u.vx = ((rp.x - u.x) / l) * 8; u.vz = ((rp.z - u.z) / l) * 8; u.vy = 0;
    }
    return false;
  }
  const inv = 1 / Math.max(dt, 1e-4);
  u.vx = (u.x - px) * inv; u.vy = (u.y - py) * inv; u.vz = (u.z - pz) * inv;
  u.mode = 'flight';
  return true;
}

// ---------------------------------------------------------------- update
// identified or out of range), then RADAR.singleCooldown s before the next. State: r.trackId, r.coolUntil.
function radarTrackable(r, u) {
  return !!u && !u.decoy && u.mode !== 'falling' && u.mode !== 'landed' && !isIdentified(u)
    && Math.hypot(u.x - r.x, u.z - r.z) <= ASSET.radar.radius;
}
function radarSingleTick(r, dt, t) {
  if (t < (r.coolUntil || 0)) return;
  let u = r.trackId != null ? sim.uaps.find((o) => o.id === r.trackId) : null;
  if (!radarTrackable(r, u)) {
    u = null; r.trackId = null;
    let bd = Infinity;
    for (const o of sim.uaps) {
      if (!radarTrackable(r, o)) continue;
      const d = Math.hypot(o.x - r.x, o.z - r.z);
      if (d < bd) { bd = d; u = o; }
    }
  }
  if (!u) return;
  r.trackId = u.id;
  u.radarProgress = (u.radarProgress || 0) + dt / ASSET.radar.identHold;
  if (u.radarProgress >= 1) {
    u.radarProgress = 1;
    identifyContact(u, 'radar');
    r.trackId = null;
    r.coolUntil = t + RADAR.singleCooldown;
  }
}

export function updateArsenal(dt) {
  ensure();
  if (!isNevadaAO()) return;
  const t = now();
  seedMissionArvs();
  const md = missionDef();
  const single = Boolean(md && md.radarSingle);
  for (const r of sim.assets.radars) {
    r.sweep = (r.sweep || 0) + dt * 0.5;
    if (r.destroyed) continue;
    if (r.disabledUntil && t < r.disabledUntil) continue;
    if (single) radarSingleTick(r, dt, t);
    else for (const u of sim.uaps) {
      if (u.decoy || u.mode === 'falling' || u.mode === 'landed' || isIdentified(u)) continue;
      if (Math.hypot(u.x - r.x, u.z - r.z) > ASSET.radar.radius) continue;
      u.radarProgress = (u.radarProgress || 0) + dt / ASSET.radar.identHold;
      if (u.radarProgress >= 1) { u.radarProgress = 1; identifyContact(u, 'radar'); }
    }
    let hit = false;
    for (const u of sim.uaps) {
      if (u.mode === 'falling' || u.mode === 'landed' || u.zip) continue;
      if (isHostile(u) && Math.hypot(u.x - r.x, u.z - r.z) <= RADAR.hitRange) { hit = true; break; }
    }
    if (hit) {
      r.hitT += dt;
      if (r.hitT >= RADAR.hitEvery) {
        r.hitT = 0; r.hp -= 1;
        if (r.hp <= 0) { r.destroyed = true; banner('RADAR STATION DESTROYED', true, 3); bookLostGear('radar', r); }
        else banner('RADAR STATION HIT', true, 2);
      }
    } else r.hitT = Math.max(0, r.hitT - dt * 0.5); // damage builds while hunters circle
  }

  for (const a of sim.assets.arvs.slice()) {
    if (a.state === 'falling') { updateFallingArv(a, dt); continue; }
    updateArv(a, dt, t);
  }

  for (const s of sim.assets.disinfo) {
    if (s.level > 0 && t - s.lastAt > DISINFO.escalateWindow && t >= s.offlineUntil) s.level = 0;
  }
  sim.jamBursts = sim.jamBursts.filter((b) => t - b.at <= 2);
  validateFollow();
}

function updateArv(a, dt, t) {
  const alt = getTerrainHeight(a.x, a.z) + ARV.alt;
  a.y += (alt - a.y) * Math.min(1, dt * 2);
  const lim = WORLD.half - 10;
  const flyTo = (px, pz, sp) => {
    const dx = px - a.x; const dz = pz - a.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) return d;
    const st = Math.min(d, sp * dt);
    a.x = Math.max(-lim, Math.min(lim, a.x + (dx / d) * st));
    a.z = Math.max(-lim, Math.min(lim, a.z + (dz / d) * st));
    a.heading = Math.atan2(dz, dx);
    return d - st;
  };
  const md = missionDef();
  const big = Boolean(md && md.arvFleet > 0);
  const PR = big ? ARV.missionPatrolRadius : ARV.patrolRadius;
  const SR = big ? ARV.missionScanRadius : ARV.scanRadius;
  if (a.state === 'inbound') {
    const d = flyTo(a.homeX, a.homeZ, ARV.speed);
    if (d < PR + 4) { a.state = 'patrol'; a.ang = Math.atan2(a.z - a.homeZ, a.x - a.homeX); }
    return;
  }
  for (const u of sim.uaps) {
    if (u.decoy || u.mode === 'falling' || u.mode === 'landed' || isIdentified(u)) continue;
    if (Math.hypot(u.x - a.x, u.z - a.z) > SR) continue;
    u.arvProgress = (u.arvProgress || 0) + dt / ARV.identHold;
    if (u.arvProgress >= 1) { u.arvProgress = 1; identifyContact(u, 'arv'); }
  }
  let tgt = null; let bs = Infinity;
  const rp = sim.reaper;
  for (const u of sim.uaps) {
    if (u.decoy || u.zip || u.mode === 'falling' || u.mode === 'landed') continue;
    if (u.tierKey !== 'crimson' || !isIdentified(u) || !u.paintedHostile) continue;
    if (!inMap(u.x, u.z)) continue; // off-map contacts are lost: never hunt past the edge
    let s = Math.hypot(u.x - a.x, u.z - a.z);
    if (rp && !rp.down && Math.hypot(u.x - rp.x, u.z - rp.z) < 70) s *= 0.4; // anything near the drone comes first
    if (s < bs) { bs = s; tgt = u; }
  }
  a.targetId = tgt ? tgt.id : null;
  if (tgt) {
    const d = Math.hypot(tgt.x - a.x, tgt.z - a.z);
    if (d > ARV.engageRange * 0.7) { a.state = 'hunt'; flyTo(tgt.x, tgt.z, ARV.huntSpeed || ARV.speed); }
    else { a.state = 'engage'; a.heading = Math.atan2(tgt.z - a.z, tgt.x - a.x); }
    if (d <= ARV.engageRange) {
      a.fireT -= dt;
      if (a.fireT <= 0) {
        a.fireT = ARV.fireEvery;
        a.beam = { x: tgt.x, y: tgt.y, z: tgt.z, at: t };
        if (hooks.fireGuard && hooks.fireGuard(tgt)) { a.beam = null; a.holdTown = t; }
        else if (Math.random() < ARV.hitChance && hooks.downUap) hooks.downUap(tgt, 'arv');
      }
    }
  } else {
    // back to the assigned patrol circle, then resume patrolling
    const px = a.homeX + Math.cos(a.ang) * PR;
    const pz = a.homeZ + Math.sin(a.ang) * PR;
    if (Math.hypot(px - a.x, pz - a.z) > 8) {
      a.state = 'return';
      flyTo(px, pz, ARV.speed);
    } else {
      a.state = 'patrol';
      a.ang += ARV.patrolRate * (ARV.patrolRadius / PR) * dt;
      const nx = a.homeX + Math.cos(a.ang) * PR;
      const nz = a.homeZ + Math.sin(a.ang) * PR;
      a.heading = Math.atan2(nz - a.z, nx - a.x);
      a.x = nx; a.z = nz;
    }
  }
  let dps = 0;
  for (const u of sim.uaps) {
    if (u.mode === 'falling' || u.mode === 'landed' || u.zip) continue;
    if (isHostile(u) && Math.hypot(u.x - a.x, u.z - a.z) <= ARV.hostileRange) dps += ARV.hostileDps;
  }
  if (dps > 0) {
    a.hp -= dps * dt;
    if (a.hp <= 0) arvDown(a, false);
  }
}

function updateFallingArv(a, dt) {
  a.vy -= 9 * dt;
  a.y += a.vy * dt;
  const s = a.spin || { x: 0, y: 0, z: 0 };
  a.rx = (a.rx || 0) + s.x * dt; a.ry = (a.ry || 0) + s.y * dt; a.rz = (a.rz || 0) + s.z * dt;
  const g = getTerrainHeight(a.x, a.z);
  if (a.y > g) return;
  a.y = g;
  const idx = sim.assets.arvs.indexOf(a);
  if (idx >= 0) sim.assets.arvs.splice(idx, 1);
  let site = null;
  if (hooks.makeWreckSite) {
    site = hooks.makeWreckSite({
      x: a.x, z: a.z, cls: ARV.cls, tierKey: 'passive', arvId: a.id, keepArv: !!a.keep, uapId: -1000 - (wreckSeq++)
    });
  }
  if (site) { site.identified = true; resolveImpact(site); }
}

export function arvDown(arv, keep) {
  ensure();
  if (!arv || arv.state === 'falling') return false;
  arv.state = 'falling';
  arv.keep = !!keep;
  arv.vy = 0;
  arv.spin = { x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 4 };
  const f = sim.arvFleet.find((e) => e.id === arv.id);
  if (f) { f.state = 'down'; f.keepDown = !!keep; }
  // at shift end only if never recovered (main.js).
  const lost = keep ? 0 : bookLostGear('arv', f || arv, arv.id, true);
  banner(keep ? 'ARV DOWN BY OUR OWN EW — RECOVER IT TO KEEP IT'
    : lost ? `ARV LOST — ${fmtMoney(lost / 100)} CHARGED — RECOVER THE WRECK` : 'ARV DOWN — RECOVER THE WRECK', true, 3.5);
  return true;
}

// ---------------------------------------------------------------- helpers
export function radarCovers(x, z) {
  ensure();
  if (!isNevadaAO()) return false;
  return sim.assets.radars.some((r) => !r.destroyed && !(now() < (r.disabledUntil || 0)) && Math.hypot(r.x - x, r.z - z) <= ASSET.radar.radius);
}
export function radarList() { ensure(); return sim.assets.radars; }

export function pickHostileAssetTarget(u) {
  ensure();
  if (!isNevadaAO() || !u) return null;
  const t = now();
  if (u.assetPick && t - (u.assetPickT || 0) < 4) return u.assetPick;
  const c = [];
  for (const r of sim.assets.radars) if (!r.destroyed) c.push({ x: r.x, y: getTerrainHeight(r.x, r.z) + 2, z: r.z, w: 3 });
  for (const a of sim.assets.arvs) if (a.state !== 'falling') c.push({ x: a.x, y: a.y, z: a.z, w: 2 });
  for (const k of ['cannons', 'sams']) for (const o of sim.assets[k]) c.push({ x: o.x, y: getTerrainHeight(o.x, o.z) + 2, z: o.z, w: 1 });
  for (const tm of (sim.assets.teams || [])) c.push({ x: tm.x, y: getTerrainHeight(tm.x, tm.z) + 2, z: tm.z, w: 1 });
  if (!c.length) { u.assetPick = null; u.assetPickT = t; return null; }
  let best = null; let bs = Infinity;
  for (const o of c) {
    const s = Math.hypot(o.x - u.x, o.z - u.z) / o.w;
    if (s < bs) { bs = s; best = o; }
  }
  u.assetPick = { x: best.x, y: best.y, z: best.z };
  u.assetPickT = t;
  return u.assetPick;
}

export function arsenalAoE(x, z, r) {
  ensure();
  if (!isNevadaAO()) return false;
  let hit = false;
  for (const rd of sim.assets.radars) {
    if (rd.destroyed || Math.hypot(rd.x - x, rd.z - z) > r) continue;
    rd.hp -= 1; hit = true;
    if (rd.hp <= 0) { rd.destroyed = true; banner('RADAR STATION DESTROYED', true, 3); bookLostGear('radar', rd); }
    else banner('RADAR STATION HIT', true, 2);
  }
  for (const a of sim.assets.arvs.slice()) {
    if (a.state === 'falling' || Math.hypot(a.x - x, a.z - z) > r) continue;
    a.hp -= 35; hit = true;
    if (a.hp <= 0) arvDown(a, false);
  }
  return hit;
}

// ---------------------------------------------------------------- disinfo
// unblock in-town impacts); townOnly skips them entirely.
function inTownZone(x, z) {
  for (const zn of (LEVEL.populatedZones || [])) {
    if (zn.kind !== 'town' && zn.kind !== 'homestead') continue;
    if (Math.hypot(zn.x - x, zn.z - z) <= zn.radius * 1.1 + 4) return true;
  }
  return false;
}
function fieldSquadAt(x, z) {
  if (x == null || z == null) return null;
  for (const s of sim.assets.disinfo) {
    if (s.field && Math.hypot(s.x - x, s.z - z) <= s.radius) return inTownZone(x, z) ? null : s;
  }
  return null;
}

export function disinfoCovers(x, z, zoneId, townOnly = false) {
  ensure();
  if (!isNevadaAO()) return null;
  for (const s of sim.assets.disinfo) {
    if (s.field) continue;
    if ((zoneId && s.zoneId === zoneId) || Math.hypot(s.x - x, s.z - z) <= s.radius) return s;
  }
  return townOnly ? null : fieldSquadAt(x, z);
}

export function impactBlocked(p) {
  ensure();
  if (!isNevadaAO() || !p) return false;
  for (const zn of (LEVEL.populatedZones || [])) {
    if (zn.kind !== 'town' && zn.kind !== 'homestead') continue;
    if (Math.hypot(zn.x - p.x, zn.z - p.z) > zn.radius * 1.1 + 4) continue;
    if (disinfoCovers(p.x, p.z, zn.id, true)) return false;
    return true;
  }
  return false;
}

export function abductionCovered(x, z) { return !!disinfoCovers(x, z, null, true); }

function escalate(s) {
  const t = now();
  s.level = Math.min(3, (t - s.lastAt > DISINFO.escalateWindow ? 0 : s.level) + 1);
  s.lastAt = t;
  if (s.level === 3) {
    s.offlineUntil = t + DISINFO.levels[2].offline;
    banner(`${s.name} INTERNET OFFLINE — DISINFO SQUAD`, false, 3.5);
  }
  return s.level;
}

export function noteCoveredAbduction(x, z, place) {
  ensure();
  if (!isNevadaAO()) return false;
  const s = disinfoCovers(x, z, null, true);
  if (!s) return false;
  awardScore(-DISINFO.abductPenalty, { kind: 'disinfo', label: 'PAYOFF — ABDUCTION POST SCRUBBED', className: place || s.name });
  const lvl = escalate(s);
  s.contained += 1;
  const town = s.name;
  const seed = s.contained * 3 + lvl;
  // escalating squad response: 1 = mean comments, 2 = (cartoonish) threats, 3 = the internet goes away
  const line = (i) => lvl === 1 ? MEAN[(seed + i * 5) % MEAN.length](town)
    : lvl === 2 ? THREATS[(seed + i * 4) % THREATS.length]()
      : CONTAIN[(seed + i) % CONTAIN.length](town);
  withGuard(() => publishCivilianPost({
    source: 'abduction', kind: 'flavor', place: place || town, zoneId: s.zoneId, x, z,
    text: `Something strange happened near ${town} tonight, people are saying.`,
    penaltyMult: 0, flavor: true, force: true, pileonCount: 0,
    extraReplies: squadReplies(2, line, seed)
  }));
  if (lvl === 3) {
    withGuard(() => publishCivilianPost({
      source: 'chatter', kind: 'flavor', place: town, zoneId: s.zoneId, x, z,
      text: OUTAGE[seed % OUTAGE.length](town),
      penaltyMult: 0, flavor: true, force: true, pileonCount: 0
    }));
  }
  return true;
}

// one zero-penalty flavor post with cover-story replies; the payable post itself is suppressed.
const FIELD_KINDS = ['crash', 'landing', 'coverup'];
let fieldBannerAt = -999;
function fieldIntercept(s, opts) {
  if (opts.flavor) return null;
  if (!FIELD_KINDS.includes(opts.kind) && !FIELD_KINDS.includes(opts.source)) return null;
  const t = now();
  s.lastAt = t;
  if (t - (s.flavorAt || -999) >= 5) {
    s.flavorAt = t;
    s.contained += 1;
    const place = opts.place || 'the basin';
    const landing = opts.kind === 'landing' || opts.source === 'landing';
    withGuard(() => publishCivilianPost({
      source: opts.source || 'crash', kind: 'flavor', place, zoneId: opts.zoneId || null, x: opts.x, z: opts.z,
      text: landing ? `Odd lights parked out in the desert past ${place}. Probably a film crew. At 3am.`
        : `Big flash out past ${place} a minute ago. Probably nothing.`,
      penaltyMult: 0, flavor: true, force: true, pileonCount: 0,
      extraReplies: squadReplies(2, (i) => CONTAIN[(i + s.contained) % CONTAIN.length](place), s.contained + 2)
    }));
  }
  if (t - fieldBannerAt >= 4) {
    fieldBannerAt = t;
    banner(`${opts.kind === 'landing' ? 'LANDING' : 'CRASH'} COVERED — FIELD DISINFO`, false, 2.5);
  }
  return { suppress: true };
}

function interceptor(opts) {
  if (guard || !isNevadaAO() || !opts) return null;
  ensure();
  const fs = fieldSquadAt(opts.x, opts.z);
  const fr = fs ? fieldIntercept(fs, opts) : null;
  if (fr) return fr;
  const s = disinfoCovers(opts.x, opts.z, opts.zoneId, true);
  if (!s) return null;
  const always = opts.source === 'abduction';
  if (opts.flavor && !always) return null;
  if (now() < s.offlineUntil) return { suppress: true };
  const lvl = escalate(s);
  if (lvl >= 3) {
    awardScore(-DISINFO.levels[2].pen, { kind: 'disinfo', label: 'DISINFO — INTERNET OFFLINE', className: s.name });
    const town3 = s.name;
    withGuard(() => publishCivilianPost({
      source: 'disinfo', kind: 'chatter', place: town3, zoneId: s.zoneId, x: s.x, z: s.z,
      text: OUTAGE[Math.floor(Math.random() * OUTAGE.length)](town3),
      penaltyMult: 0, flavor: true, force: true, pileonCount: 0
    }));
    return { suppress: true };
  }
  const spec = DISINFO.levels[lvl - 1];
  awardScore(-spec.pen, { kind: 'disinfo', label: `DISINFO — ${['MEAN COMMENTS', 'THREATS', 'INTERNET OFFLINE'][lvl - 1]}`, className: s.name });
  const town = s.name;
  const seed = Math.floor(Math.random() * 1000);
  const replies = squadReplies(2, (i) => (lvl === 1 ? MEAN[(seed + i * 5) % MEAN.length](town) : THREATS[(seed + i * 4) % THREATS.length]()), seed);
  return { penaltyMult: spec.mult, heatMult: spec.mult, replies, level: lvl };
}

export function installFeedInterceptor() {
  if (installed) return;
  installed = true;
  setPostInterceptor(interceptor);
}

// ---------------------------------------------------------------- city crash
export function resolveImpact(site) {
  ensure();
  if (!isNevadaAO() || !site) return 'none';
  const zn = zoneAtPoint(site.x, site.z);
  if (!zn || (zn.kind !== 'town' && zn.kind !== 'homestead')) return 'none';
  if (Math.hypot(zn.x - site.x, zn.z - site.z) > zn.radius * 1.1) return 'none';
  const town = zn.name;
  const sq = disinfoCovers(site.x, site.z, zn.id, true);
  if (sq) {
    awardScore(-DISINFO.crashPenalty, { kind: 'disinfo', label: 'PAYOFF — CRASH COVER STORY', className: town });
    sim.cityCrash = { town, contained: true };
    banner(`CRASH IN ${town} — CONTAINED BY DISINFO SQUAD`, false, 4);
    withGuard(() => publishCivilianPost({
      source: 'crash', kind: 'flavor', place: town, zoneId: zn.id, x: site.x, z: site.z,
      text: `Huge bang and a glow over ${town} just now. Smoke everywhere.`,
      penaltyMult: 0, flavor: true, force: true, pileonCount: 0,
      extraReplies: squadReplies(2, (i) => CONTAIN[(i + sq.contained) % CONTAIN.length](town), sq.contained + 2)
    }));
    escalate(sq);
    return 'contained';
  }
  sim.cityCrash = { town, contained: false };
  sim.frontPage = {
    newspaper: true,
    headline: `SAUCER CRASHES IN ${town.toUpperCase()}`,
    dek: `Wreckage strewn across ${town} as residents wake to smoke, sirens, and no official explanation.`,
    body: `"It came down right over the rooftops, I thought the world was ending," said one resident who asked not to be named. A base spokesperson said only, "We are aware of the incident and have nothing to add at this time."`,
    date: 'NATIONAL EDITION',
    town
  };
  if (hooks.breach) hooks.breach(`CRASH IN ${town} — a downed craft came down on a populated town. Front page by sunrise. Shift terminated.`);
  return 'fail';
}

// ---------------------------------------------------------------- chain
const CHAIN_ORDER = ['ident', 'capture', 'down', 'recover'];

export function chainStep(uapId, step, basePts, className) {
  ensure();
  if (!isNevadaAO()) return 0;
  const idx = CHAIN_ORDER.indexOf(step);
  if (idx < 0) return 0;
  const c = sim.chain[uapId] || (sim.chain[uapId] = { steps: [], full: false });
  let k = 0;
  for (let i = 0; i < idx; i++) if (c.steps.includes(CHAIN_ORDER[i])) k++;
  const mult = Math.min(CHAIN.maxMult, 1 + CHAIN.step * k);
  let total = 0;
  if (mult > 1) {
    const extra = Math.round(basePts * (mult - 1));
    if (extra !== 0) {
      awardScore(extra, { kind: 'chain', label: `CHAIN x${mult.toFixed(1)} — ${step.toUpperCase()}`, className });
      total += extra;
    }
  }
  if (!c.steps.includes(step)) c.steps.push(step);
  if (!c.full && CHAIN_ORDER.every((s) => c.steps.includes(s))) {
    c.full = true;
    awardScore(CHAIN.fullBonus, { kind: 'chain', label: 'FULL CHAIN — ID / FILM / DOWN / RECOVER', className });
    banner(`FULL CHAIN ${fmtMoney(CHAIN.fullBonus, true)}`, false, 3);
    total += CHAIN.fullBonus;
  }
  return total;
}

// ---------------------------------------------------------------- recovery
export function onRecovered(cargo, pos) {
  ensure();
  if (!isNevadaAO() || !cargo) return false;
  if (cargo.arvId) {
    const f = sim.arvFleet.find((e) => e.id === cargo.arvId);
    if (cargo.keepArv) {
      if (f) f.state = 'ready';
      banner('ARV RECOVERED — READY TO REDEPLOY', false, 3);
    } else if (f) f.state = 'lost';
    return true;
  }
  if (cargo.tierKey === 'crimson' && ARV.crimsonHulls === false) return false;
  const gain = cargo.kind === 'intact' ? (ARV.hullIntact || 2) : (ARV.hullWreck || 1);
  if (!nightAt(prefs.campaignLevel).unlock.includes('arv')) {
    const cash = cargo.kind === 'intact' ? ARV.salvageIntact : ARV.salvageWreck;
    awardScore(cash, { kind: 'salvage', label: 'HULL SALVAGE (CASH ONLY — NO ARV CREDIT)', className: cargo.cls && cargo.cls.name });
    banner(`HULL STRUCTURE SOLD FOR SALVAGE ${fmtMoney(cash, true)} — ARV CREDIT OPENS ON NIGHT ${arvUnlockNight()}`, false, 3);
    return true;
  }
  if (pos && sim.phase === 'LIVE' && sim.hullLift) {
    queueHullPickup(pos.x, pos.z, gain, cargo.cls && cargo.cls.name);
    return true;
  }
  return creditHulls(gain);
}

export function creditHulls(gain) {
  ensure();
  if (!gain) return false;
  sim.hulls += gain;
  banner(`HULL POINTS +${gain} — ${Math.min(sim.hulls, ARV.hullsPerArv)}/${ARV.hullsPerArv}`, false, 2.5);
  if (sim.hulls >= ARV.hullsPerArv && sim.arvBuilt < ARV.maxPerShift) {
    sim.hulls -= ARV.hullsPerArv;
    sim.arvBuilt += 1;
    sim.arvFleet.push({ id: `ARV-${sim.arvBuilt}`, type: 'arv-mk1', state: 'ready', builtAt: now() });
    banner('ARV ASSEMBLED — DEPLOY FROM SLOT 0', false, 3.5);
    emit('ARV_READY', null);
  }
  return true;
}

export function settleArsenal() {
  ensure();
  if (!isNevadaAO()) return 0;
  let total = 0;
  for (const a of sim.assets.arvs) {
    if (a.state === 'falling') continue;
    awardScore(ARV.kickback, { kind: 'kickback', label: 'ARV KICKBACK', className: a.id, settle: true });
    total += ARV.kickback;
  }
  return total;
}

// ---------------------------------------------------------------- getters
export function hullCount() { ensure(); return sim.hulls; }
export function arvReadyCount() { ensure(); return sim.arvFleet.filter((f) => f.state === 'ready').length; }
export function arvFleet() { ensure(); return sim.arvFleet; }
export function arvList() { ensure(); return sim.assets.arvs; }
export function disinfoList() { ensure(); return sim.assets.disinfo; }
