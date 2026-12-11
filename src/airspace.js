import { sim, awardScore } from './state.js';
import { AIRSPACE, LEVEL, EXPOSURE } from './config.js';
import { publishCivilianPost } from './feed.js';
import { isNevadaAO } from './scan.js';
import { emit, on } from './events.js';
const banner = (text, warn, dur) => emit('BANNER', { text, warn, dur });
import { missionEventDef } from './missions.js';

const hooks = {};
export function setAirspaceHooks(h) { Object.assign(hooks, h || {}); }

// Module state
let iffRolled = new Set();
let cityTried = new Set();
let cityDone = new Set();
let witnessRolled = new Set();
let witnessQueue = [];
let securedTime = new Map();
let driveByTimer = 0;
let driveByIdx = 0;
let blackoutWasActive = false;
let incidentSeq = 0;

const rnd = (a, b) => a + Math.random() * (b - a);
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const nightIdx = () => (hooks.nightIndex ? hooks.nightIndex() : 0);

function bumpHeat(n) {
  const e = sim.exposure;
  e.heat = Math.min(EXPOSURE.heatMax, e.heat + n);
  if (e.heat > (e.peakHeat || 0)) e.peakHeat = e.heat;
}

export function resetAirspace() {
  iffRolled = new Set();
  forceMisid = null;
  cityTried = new Set();
  cityDone = new Set();
  witnessRolled = new Set();
  witnessQueue = [];
  securedTime = new Map();
  driveByTimer = rnd(AIRSPACE.driveByEvery[0], AIRSPACE.driveByEvery[1]);
  blackoutWasActive = false;
  incidentSeq = 0;
  sim.airIncidents = [];
  sim.oversight = [];
  sim.blackoutUntil = 0;
  sim.blackoutReadyAt = 0;
  sim.blackoutSuppressed = 0;
}

function segDist(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - a.x) * dx + (pz - a.z) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), pz - (a.z + t * dz));
}

function nearestZone(x, z) {
  let best = null, bd = Infinity;
  for (const zn of LEVEL.populatedZones || []) {
    const d = dist2(x, z, zn.x, zn.z);
    if (d < bd) { bd = d; best = zn; }
  }
  return { zone: best, d: bd };
}

let forceMisid = null;
export function forceSamMisid(v) {
  forceMisid = v === true ? true : v === false ? false : null;
  return forceMisid;
}
export function samMisidInfo() {
  return {
    force: forceMisid, nearUfo: AIRSPACE.iffNearUfo, lineWidth: AIRSPACE.iffLineWidth,
    chanceNearUfo: AIRSPACE.iffErrNearUfo, chanceLineOfFire: AIRSPACE.iffErrLineOfFire,
    m6Mult: AIRSPACE.iffErrM6Mult, m6: !!missionEventDef(), rolled: iffRolled.size
  };
}

// SAM's engagement radius AND either near that UFO or in the SAM->UFO line of fire (between them).
// Returns the airliner to fire at instead, or null. No UFO -> never (hard guard).
export function samMisidentifiedAirliner(sam, radius, ufo) {
  if (!ufo) return null;
  const list = sim.exposure && sim.exposure.airliners;
  if (!list || !list.length) return null;
  const samKey = sam.id ?? (sam.x + ',' + sam.z);
  const dx = ufo.x - sam.x, dz = ufo.z - sam.z;
  const l2 = dx * dx + dz * dz;
  for (const a of list) {
    if (dist2(sam.x, sam.z, a.x, a.z) > radius) continue;
    const nearUfo = dist2(a.x, a.z, ufo.x, ufo.z) <= AIRSPACE.iffNearUfo;
    let inLine = false;
    if (!nearUfo && l2 > 0) {
      const t = ((a.x - sam.x) * dx + (a.z - sam.z) * dz) / l2; // 0 = SAM, 1 = UFO
      inLine = t > 0 && t < 1 && segDist(a.x, a.z, sam, ufo) <= AIRSPACE.iffLineWidth;
    }
    if (!nearUfo && !inLine) continue;
    if (forceMisid === true) return a;
    if (forceMisid === false) continue;
    const key = `${samKey}:${a.id}:${ufo.id ?? (ufo.x + ',' + ufo.z)}`;
    if (iffRolled.has(key)) continue;
    iffRolled.add(key);
    let p = nearUfo ? AIRSPACE.iffErrNearUfo : AIRSPACE.iffErrLineOfFire;
    if (missionEventDef()) p *= AIRSPACE.iffErrM6Mult ?? 1;
    if (Math.random() < Math.min(1, p)) return a;
  }
  return null;
}

function buildMail() {
  return {
    from: "Office of the Inspector General, Joint Oversight Subcommittee",
    to: "CEDAR Program Office",
    subject: "Request for briefing: deep underground complexes",
    body: [
      "The Subcommittee has been informed that a commercial airliner made an unscheduled landing in the desert last night. All aboard are reported safe. The Subcommittee would like to understand why a program office was the first to arrive.",
      "Please provide all records concerning deep underground complexes within the vicinity of the landing site, including facility designations, funding lines, and any correspondence with the carrier or the FAA.",
      "Please also note that the carrier is preparing a civil claim. Responses are requested within ten business days, on the attached form, in triplicate."
    ],
    at: sim.elapsedReal
  };
}

export function downAirliner(a, cause) {
  const list = sim.exposure.airliners;
  const i = list.indexOf(a);
  if (i >= 0) list.splice(i, 1);

  const { zone, d } = nearestZone(a.x, a.z);
  const near = zone && d <= 160;
  const place = zone ? zone.name : "the open desert";
  const incident = {
    id: `air-${++incidentSeq}`, x: a.x, z: a.z, at: sim.elapsedReal,
    place, cause, secured: false, roadblock: false, disinfo: false, teamAt: null
  };
  sim.airIncidents.push(incident);

  awardScore(-AIRSPACE.shootdownPenalty, { kind: "airliner", label: "CIVILIAN AIRLINER FORCED DOWN" });
  bumpHeat(AIRSPACE.shootdownHeat);
  banner("CIVILIAN AIRLINER FORCED DOWN — SECURE THE SITE", true, 5);

  const where = near
    ? { zoneId: zone.id, place: zone.name }
    : { place: "the open desert", penaltyMult: 0.7 };
  const base = { source: "civilian", kind: "airliner", x: a.x, z: a.z, platform: "IG", wantStill: true, force: true, ...where };
  publishCivilianPost({
    ...base,
    text: `A whole airliner just came down near ${place}. Hard landing, everyone is walking around with their carry-ons. The slides are out. Wild.`
  });
  publishCivilianPost({
    ...base,
    text: `Passengers standing in the desert next to a jet near ${place}, waiting for buses. Someone is handing out peanuts. Nobody seems hurt.`
  });
  publishCivilianPost({
    source: "civilian", kind: "airliner", place, x: a.x, z: a.z, platform: "X",
    flavor: true, force: true,
    text: `Hearing that a plane landed in the desert. Saw a post saying a plane landed in the desert. Sources: that post.`
  });

  const mail = buildMail();
  sim.oversight.push(mail);
  if (hooks.onOversightEmail) hooks.onOversightEmail(mail);
  if (hooks.onAirlinerDown) hooks.onAirlinerDown(incident);
  emit("AIRLINER_DOWN", incident);
}

function trackIncidents(dt, now) {
  const teams = sim.assets.teams || [];
  for (const inc of sim.airIncidents) {
    const here = teams.some((t) => dist2(t.x, t.z, inc.x, inc.z) <= AIRSPACE.teamSecureRadius);
    if (here) {
      if (inc.teamAt == null) inc.teamAt = now;
      if (!inc.secured) {
        const s = (securedTime.get(inc.id) || 0) + dt;
        securedTime.set(inc.id, s);
        if (s >= 6) {
          inc.secured = true;
          banner("AIRLINER SITE SECURED — CARRIER LAWYERS SOFTENED", false, 4);
        }
      }
    }
    if (!inc.roadblock) {
      inc.roadblock = (sim.assets.roadblocks || []).some(
        (r) => !r.broken && dist2(r.x, r.z, inc.x, inc.z) <= AIRSPACE.roadblockRadius);
    }
    if (!inc.disinfo) {
      inc.disinfo = (sim.assets.disinfo || []).some(
        (d) => d.offlineUntil <= now && dist2(d.x, d.z, inc.x, inc.z) <= 140);
    }
  }
}

const CITY_LINES = [
  (t) => `Filmed this from my driveway in ${t}. Something silent just slid directly over the house. The dog is fine, the dog is unimpressed.`,
  (t) => `Is anyone else in ${t} seeing this? A glowing shape right above the main street. Phone video, shaky, sorry.`,
  (t) => `${t} residents: look up. I am not joking. Posting the clip before my neighbor posts a worse one.`,
  (t) => `Craft directly over ${t} for about ten seconds. Then it left. My coffee went cold waiting for an explanation.`,
  (t) => `Got it on camera over ${t}, no zoom. Please stop asking if it was a drone. Drones do not do that.`
];

function citySightings(dt) {
  if (nightIdx() < AIRSPACE.citySightingMinNight) return;
  for (const u of sim.uaps || []) {
    if (u.decoy || u.mode !== "flight" || cityDone.has(u.id)) continue;
    for (const zn of LEVEL.populatedZones || []) {
      if (zn.kind !== "town") continue;
      if (dist2(u.x, u.z, zn.x, zn.z) > zn.radius) continue;
      const key = `${u.id}:${zn.id}`;
      if (cityTried.has(key)) continue;
      if (Math.random() < AIRSPACE.citySightingPerSec * dt) {
        cityTried.add(key);
        cityDone.add(u.id);
        const line = CITY_LINES[Math.floor(Math.random() * CITY_LINES.length)](zn.name);
        publishCivilianPost({
          source: "civilian", kind: "sighting", platform: "IG", wantStill: true, force: true,
          zoneId: zn.id, place: zn.name, x: zn.x, z: zn.z, text: line
        });
        banner(`RESIDENT FILMED A CRAFT OVER ${zn.name.toUpperCase()} — PAY IT OFF`, true, 4);
        break;
      }
    }
  }
}

const STREAMERS = [
  (r) => `LIVE from the shoulder of ${r}. Strange lights, two black SUVs, zero explanations. They cannot buy me. Subscribe.`,
  (r) => `Streaming on ${r} right now, hazards on. Lights in the sky, SUVs idling with no plates. I am not scared and I am not for sale.`,
  (r) => `Day 3 of watching ${r}. Black SUVs, odd lights, a very polite man who asked me to move along. They cannot buy me.`,
  (r) => `Chat, I am parked on ${r} and the lights are back. Black SUV just passed twice. No one is paying me to say this.`
];

function driveBys(dt, now) {
  if (nightIdx() < AIRSPACE.driveByMinNight) return;
  driveByTimer -= dt;
  if (driveByTimer > 0) return;
  driveByTimer = rnd(AIRSPACE.driveByEvery[0], AIRSPACE.driveByEvery[1]);
  const roads = (LEVEL.roads || []).filter((r) => r.traffic > 0 && r.points && r.points.length);
  if (!roads.length) return;
  const road = roads[Math.floor(Math.random() * roads.length)];
  const midPts = road.ctrl || road.points;
  const mid = midPts[Math.floor(midPts.length / 2)];
  const { zone } = nearestZone(mid.x, mid.z);
  const place = zone ? zone.name : "the open desert";
  const base = { source: "civilian", kind: "driveby", road: road.label, place, x: mid.x, z: mid.z, platform: "X", force: true };
  if (zone) base.zoneId = zone.id;

  const blocked = (sim.assets.roadblocks || []).some((r) => !r.broken && r.roadId === road.id);
  if (blocked) {
    publishCivilianPost({
      ...base, flavor: true,
      text: `Got turned around at a checkpoint on ${road.label}. A very friendly officer said "road work." There was no road work.`
    });
    banner("DRIVE-BY STOPPED AT THE ROADBLOCK", false, 3);
    return;
  }
  const gaslit = zone && (sim.assets.disinfo || []).some(
    (d) => d.offlineUntil <= now && (d.zoneId === zone.id || dist2(d.x, d.z, zone.x, zone.z) <= d.radius));
  if (gaslit) {
    publishCivilianPost({
      ...base, flavor: true,
      text: `Streamed the lights on ${road.label}, played it back, and now it looks like a normal moth. Several people say I was never there. Maybe I need more sleep.`
    });
    banner("DRIVE-BY GASLIT", false, 3);
    return;
  }
  const text = STREAMERS[driveByIdx++ % STREAMERS.length](road.label);
  publishCivilianPost({ ...base, text, unpayable: true, viralIn: AIRSPACE.driveByViralIn, pileonCount: 2 });
  banner(`CONSPIRACY DRIVE-BY ON ${road.label.toUpperCase()} — CAN'T BE BOUGHT. ROADBLOCK OR GASLIGHT NEXT TIME`, true, 5);
}

function witnesses(dt, now) {
  for (const t of sim.assets.teams || []) {
    if (t.state !== "securing" || t.siteId == null || witnessRolled.has(t.siteId)) continue;
    const nearTown = (LEVEL.populatedZones || []).some(
      (z) => z.kind === "town" && dist2(t.x, t.z, z.x, z.z) - z.radius <= 70);
    const nearCar = (sim.exposure.vehicles || []).some((v) => dist2(t.x, t.z, v.x, v.z) <= 30);
    if (!nearTown && !nearCar) continue;
    witnessRolled.add(t.siteId);
    if (Math.random() < AIRSPACE.witnessChance) witnessQueue.push({ at: now + 3, x: t.x, z: t.z });
  }
  for (let i = witnessQueue.length - 1; i >= 0; i--) {
    const w = witnessQueue[i];
    if (now < w.at) continue;
    witnessQueue.splice(i, 1);
    awardScore(-AIRSPACE.witnessPenalty, { kind: "witness", label: "WITNESS DETAINED — PAPERWORK" });
    bumpHeat(AIRSPACE.witnessHeat);
    banner("WITNESS DETAINED OFF-SCREEN — SIGNED A FORM ABOUT WEATHER BALLOONS", true, 4);
    publishCivilianPost({
      source: "civilian", kind: "witness", platform: "X", flavor: true, force: true,
      x: w.x, z: w.z, place: "the open desert",
      text: `My cousin says some men in windbreakers had him sign a very long form about weather balloons, then gave him a commemorative mug. He is home now. The mug is nice.`
    });
  }
}

// "over a landed craft" roll per flight. Flavor only: no payoff, no heat, no penalty.
// 'over empty desert'), so templates never add their own preposition.
const SEAT_LINES = [
  (a, p) => `Window seat on ${a}, ${p}. Something glowing paced the wing for a bit. Photo attached. It is blurry. I am also blurry. Free pretzels though.`,
  (a, p) => `seat 23C, ${a}, ${p}: there is a light out there doing loops and the flight attendant said "that's just Nevada, hon"`,
  (a, p) => `Me on ${a}, ${p}, trying to photograph a UFO through a scratched window at 600 mph: [photo of my own reflection]`,
  (a, p) => `Pilot on ${a} just said "folks, if you look out the left side... actually, don't." We're ${p}. Very normal flight.`,
  (a, p) => `Got a pic of a weird light from ${a}, ${p}. My seatmate says it's a star. Stars don't do that. My seatmate is also asleep.`,
  (a, p) => `${a} wifi is $14.99 and I am using it exclusively to post this blurry dot, ${p}. Worth it.`,
  (a, p) => `Something zipped under the wing, ${p}. ${a} gave us extra cookies after. Bribe? Accepted.`,
  (a, p) => `Whole left side of ${a} pressed to the windows like a fish tank, ${p}. Captain did not comment. Captain knows.`
];
const LANDED_LINES = [
  (a, p) => `Just saw something LAND ${p} from ${a}. Not a plane. Not a car. Lights went down and stayed down.`,
  (a, p) => `From ${a} at cruising altitude: glowing thing settling down ${p}. Guy next to me said "Grubbo delivery." No, Kevin.`,
  (a, p) => `Looking down from ${a} and there is a lit-up something parked in the dirt ${p}. Like, parked. Who parks there.`,
  (a, p) => `${a} passengers on the right side: did you also see a whole craft sitting on the ground ${p} or do I need to cut back on the tomato juice`,
  (a, p) => `There is something landed out there, ${p}. I saw it from ${a}. It saw me too, probably. I waved. Rude not to.`
];
const CRUDE_SEAT_LINES = [
  (a, p) => `Was in the ${a} lavatory, ${p}, when something lit up the tiny window. Worst possible timing. Did not get the shot. Got other things done.`
];

const SEAT_NOWHERE = [
  "over empty desert",
  "somewhere over the basin",
  "out past the highway",
  "over a whole lot of nothing",
  "over dark desert, no lights for miles"
];
const SEAT_NOWHERE_GROUND = [
  "out in the basin",
  "out past the highway",
  "in the empty desert",
  "out in the dark desert, no lights for miles",
  "in the middle of a whole lot of nothing"
];
function seatPlace(x, z, ground = false) {
  const { zone, d } = nearestZone(x, z);
  if (zone) {
    const name = zone.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    const r = zone.radius || 20;
    if (d < r) return `${ground ? "in" : "over"} ${name}`;
    if (d < r * 3) return `near ${name}`;
  }
  const pool = ground ? SEAT_NOWHERE_GROUND : SEAT_NOWHERE;
  return pool[Math.floor(Math.random() * pool.length)];
}

// in that pool has been drawn. Bags live on sim.windowSeatBags (nulled by resetSim each shift).
const SEAT_POOLS = { near: SEAT_LINES, landed: LANDED_LINES, crude: CRUDE_SEAT_LINES };
function seatBags() {
  if (!sim.windowSeatBags) sim.windowSeatBags = { near: [], landed: [], crude: [], used: [] };
  return sim.windowSeatBags;
}
function drawSeatLine(poolKey) {
  const bags = seatBags();
  const pool = SEAT_POOLS[poolKey];
  if (!bags[poolKey].length) {
    const idx = pool.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    bags[poolKey] = idx;
  }
  const i = bags[poolKey].pop();
  bags.used.push(`${poolKey}:${i}`);
  return pool[i];
}
export function windowSeatUsed() {
  return sim.windowSeatBags ? sim.windowSeatBags.used.slice() : [];
}

export function publishWindowSeatPost(a, kind = "near", u = null) {
  const airline = a.flight ? `${a.airline} ${a.flight}` : (a.airline || "a regional flight");
  const x = u ? u.x : a.x, z = u ? u.z : a.z;
  const place = seatPlace(x, z, kind === "landed");
  let poolKey = kind === "landed" ? "landed" : "near";
  if (kind !== "landed" && Math.random() < 0.06) poolKey = "crude"; // crude, rarely
  const text = drawSeatLine(poolKey)(airline, place);
  const post = publishCivilianPost({
    source: "chatter", kind: "chatter", flavor: true, force: true, platform: "X",
    place, x, z, text, pileonCount: Math.random() < 0.35 ? 1 : 0
  });
  if (post) post.windowSeat = kind;
  return post;
}

function planeWitnesses() {
  for (const a of (sim.exposure && sim.exposure.airliners) || []) {
    if (a.debug) continue;
    for (const u of sim.uaps || []) {
      if (u.decoy || u.mapHidden) continue;
      const d = dist2(a.x, a.z, u.x, u.z);
      if (u.mode === "landed") {
        if (a.landRolled || d > AIRSPACE.planeLandRadius) continue;
        a.landRolled = true;
        if (Math.random() < AIRSPACE.planeLandChance) publishWindowSeatPost(a, "landed", u);
      } else if (u.mode !== "falling") {
        if (a.spotRolled || d > AIRSPACE.planeSpotRadius) continue;
        a.spotRolled = true;
        if (Math.random() < AIRSPACE.planeSpotChance) publishWindowSeatPost(a, "near", u);
      }
    }
  }
}

// (it may have passed the spot before the craft finished landing). Flavor only; once per plane.
function rollLandedNow(x, z) {
  if (!isNevadaAO() || sim.phase !== "LIVE" || x == null || z == null) return;
  for (const a of (sim.exposure && sim.exposure.airliners) || []) {
    if (a.debug || a.landRolled) continue;
    if (dist2(a.x, a.z, x, z) > AIRSPACE.planeLandRadius) continue;
    a.landRolled = true;
    if (Math.random() < AIRSPACE.planeLandChance) publishWindowSeatPost(a, "landed", { x, z });
  }
}
on("UAP_LANDED", (site) => {
  if (!site || site.mapHidden) return;
  rollLandedNow(site.x, site.z);
});
on("GIFT_LANDED", (g) => {
  const u = g && g.craft;
  if (!u || g.hidden || u.mapHidden || u.decoy) return;
  rollLandedNow(u.x, u.z);
});

export function updateAirspace(dt) {
  if (!isNevadaAO() || sim.phase !== "LIVE") return;
  const now = sim.elapsedReal;
  planeWitnesses();
  trackIncidents(dt, now);
  citySightings(dt);
  driveBys(dt, now);
  witnesses(dt, now);
  const active = now < sim.blackoutUntil;
  if (blackoutWasActive && !active) {
    banner(`MEDIA BLACKOUT LIFTED — ${sim.blackoutSuppressed} POSTS HELD`, false, 4);
  }
  blackoutWasActive = active;
}

export function blackoutActive() {
  return sim.elapsedReal < sim.blackoutUntil;
}

export function blackoutStatus() {
  const now = sim.elapsedReal;
  return {
    active: now < sim.blackoutUntil,
    left: Math.max(0, Math.ceil(sim.blackoutUntil - now)),
    cooldown: Math.max(0, Math.ceil(sim.blackoutReadyAt - now))
  };
}

export function activateBlackout() {
  const now = sim.elapsedReal;
  if (!isNevadaAO() || sim.phase !== "LIVE") return { ok: false, reason: "LIVE ONLY" };
  if (blackoutActive()) return { ok: false, reason: "ALREADY ACTIVE" };
  if (now < sim.blackoutReadyAt) return { ok: false, reason: `COOLDOWN ${Math.ceil(sim.blackoutReadyAt - now)}s` };
  awardScore(-AIRSPACE.blackoutCost, { kind: "blackout", label: "MEDIA BLACKOUT" });
  sim.blackoutUntil = now + AIRSPACE.blackoutDuration;
  sim.blackoutReadyAt = now + AIRSPACE.blackoutDuration + AIRSPACE.blackoutCooldown;
  sim.blackoutSuppressed = 0;
  blackoutWasActive = true;
  banner(`MEDIA BLACKOUT — CIVNET THROTTLED FOR ${AIRSPACE.blackoutDuration}s`, false, 4);
  return { ok: true, reason: "" };
}

// End-of-shift court settlements, reduced by mitigation
export function settleAirspace() {
  const out = [];
  for (const incident of sim.airIncidents || []) {
    const mitigation = Math.min(
      AIRSPACE.mitigateMax,
      (incident.secured ? AIRSPACE.mitigateTeam : 0) +
      (incident.disinfo ? AIRSPACE.mitigateDisinfo : 0) +
      (incident.roadblock ? AIRSPACE.mitigateRoadblock : 0));
    const settlement = Math.round(AIRSPACE.settlementBase * (1 - mitigation));
    awardScore(-settlement, {
      kind: "settlement",
      label: "COURT SETTLEMENT — CARRIER " + (mitigation > 0 ? "(" + Math.round(mitigation * 100) + "% MITIGATED)" : "(UNMITIGATED)"),
      settle: true
    });
    out.push({ incident, settlement, mitigation });
  }
  return out;
}
