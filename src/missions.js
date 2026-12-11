//
// main.js feeds game facts in; this module tracks objective state and emits transitions on the
// events.js bus. Fail handling (GAME_OVER, fail card, nothing banked) stays in main.js.
//
// Lifecycle
//   resetMission(def)          at commence / retry. def = active night's `mission` block, or null
//                              (non-Nevada maps): then everything is a no-op and missionState() is null.
//                              Also installs def.clockWarp into shiftClock.js (or clears it).
//   missionEvent(type, data)   feed a game fact (table below). Returns the outcome object for the
//                              two shift-end types, otherwise undefined.
//   updateMission(dt, ctx)     once per LIVE frame. ctx = { elapsed } (real seconds since commence),
//                              optionally ctx.simMinutes (number or () => number, sim minutes since
//                              21:00); defaults to shiftClock.simMinutesAt(ctx.elapsed).
//   missionState()             { code, name, rule, objectives:[{id,kind,text,done,failed,progress?}],
//                                status:'active'|'complete'|'failed', failReason, primaryDone,
//                                intelCount, warped } | null
//   missionOutcomeOnEnd(opts)  { pass, reason } for End Shift (opts.timeout falsy) or 05:00
//                              (opts.timeout true). Finalises status; does NOT emit MISSION_FAILED
//                              (the caller acts on the return value).
//
// Input event types (missionEvent):
//   'UAP_DOWN'            { uap, cause, inTown }  any craft downed / crashed. inTown -> fail.
//                         uap.stalker -> Mission 1 kill. Registered wave uap (or uap.missionWave) -> wave tally.
//   'TOWN_CRASH'          { place? }              a craft crashed in a populated area -> fail.
//                                                 (rule 'survive' times out with noIdent if still open).
//   'REAPER_LOST'         { reason? }             Global Hawk destroyed with no replacement -> fail
//                                                 when def.failOnReaperLost.
//   'INTEL'               { card, elapsed? }      an intel card was earned (any source). The first one
//                                                 starts def.crimsonPauseAfterIntel (real s) of no new
//                                                 crimson singles (emits MISSION_CRIMSON_PAUSE*/RESUME).
//                                                 before def.intelBy; past it -> fail noIntel.
//   'RECOVERED'           { retrieval? }          ground team RETRIEVAL_COMPLETE -> rule 'recover' tally
//                                                 ('recoverOne', n/def.recoverCount, default 1).
//   'GIFT_CAPTURED'       { gift? }               gift craft filmed while down -> objective done.
//   'GIFT_LEFT'           { gift? }               gift craft lifted off unfilmed -> bonus missed, or
//                                                 (captureGift kind 'primary') mission fail 'giftLeft'.
//                         Also checked by updateMission at sim time >= def.gift.leaves.
//                         'blockGiftRoad' when roadId === giftRoadId after the reveal; updateMission also
//                         polls ctx.giftRoadBlocked() ~1/s. Open when the gift leaves -> giftRoadOpen.
//                         picked-up roadblock -> giftRoadOpen).
//   'AIRLINER_DOWN'       { cause }               cause 'jammer' + def.jammerHitsAirliners -> fail.
//   'WAVE_SPAWNED'        { uaps:[...] } | { uap } register mission wave craft (by id).
//   'WAVE_CRAFT_DOWN'     { uap }                 a wave craft was downed.
//   'WAVE_CRAFT_ESCAPED'  { uap }                 a wave craft left the map alive -> fail.
//                         objective 'downPacks' ('n/total' over every pack craft), escape -> packEscaped,
//                         05:00 with any still up -> packTimeout.
//   (n/recoverNeeded); 'EVENT_HEAT_MAX' -> fail eventPublic; 'EVENT_IMPOSSIBLE' { possible } -> fail
//   'EVENT_CRIMSON_DOWN' -> bonus 'downEventCrimson'.
//   05:00 short -> eventLost.
//   'SHIFT_FAILED'        { reason }              any other game-over (exposure / heat / abduction
//                                                 breach) -> fail with that reason.
//   'SHIFT_END_REQUESTED' -                    same as missionOutcomeOnEnd({ timeout:false }).
//   'SHIFT_TIMEOUT'       -                       same as missionOutcomeOnEnd({ timeout:true }).
//
// Emitted events (events.js):
//   'MISSION_OBJECTIVE_DONE'    { id, kind, text }      an objective ticked (primary or bonus)
//   'MISSION_OBJECTIVE_FAILED'  { id, kind, text }      a bonus objective was missed (no mission fail)
//   'MISSION_PROGRESS'          { id, done, total }     counted objective moved (wave tally)
//   'MISSION_PRIMARY_COMPLETE'  { code, name }          all primaries done -> "OBJECTIVE COMPLETE" banner
//   'MISSION_FAILED'            { code, name, reason }  a fail rule triggered mid-shift -> GAME_OVER
//   'MISSION_CRIMSON_PAUSE'        { until, seconds }   first intel: crimson singles paused until `until`
//   'MISSION_CRIMSON_PAUSE_BANNER' { until }            ~3 s later: 'INTEL IN — CRIMSON TRAFFIC PAUSED'
//   'MISSION_CRIMSON_RESUME'       { at }               pause over: 'CRIMSON TRAFFIC RESUMING'

import { emit } from './events.js';
import { setClockWarp, simMinutesAt, clockToShiftMinutes, isClockWarped } from './shiftClock.js';
import { SHIFT } from './config.js';

export const MISSION_FAIL = {
  town: 'A CRAFT CAME DOWN IN A POPULATED AREA.',
  reaper: 'GLOBAL HAWK LOST — NO REPLACEMENT.',
  noIntel: 'NO INTEL BY 03:15 — NOTHING SCANNED IN TIME.',
  giftLeft: 'THE GIFT LEFT UNFILMED.',
  noRecovery: 'NO CASE FILE — NOTHING RECOVERED BY 05:00.',
  airliner: 'THE EW JAMMER BROUGHT DOWN A CIVILIAN AIRLINER.',
  waveEscaped: 'A CRIMSON WAVE CRAFT LEFT THE MAP ALIVE.',
  waveTimeout: 'CRIMSON WAVE CRAFT STILL AIRBORNE AT 05:00.',
  packEscaped: 'A CRIMSON PACK CRAFT LEFT THE MAP ALIVE.',
  packTimeout: 'PACK CRAFT STILL AIRBORNE AT 05:00.',
  stalkerTimeout: 'THE HARASSER WAS STILL UP AT 05:00.',
  eventPublic: 'THE EVENT WENT PUBLIC — TOO MANY WITNESSES ON THE ROADS.',
  eventLost: n => `THE EVENT — ONLY ${n} OF ${eventFleetTotal()} CRAFT RECOVERED.`,
  eventSpooked: n => `FLEET SPOOKED BY GUNFIRE — IT LEFT. ONLY ${n} OF ${eventFleetTotal()} CRAFT RECOVERABLE.`,
  endedEarly: 'SHIFT ENDED BEFORE THE OBJECTIVE WAS MET',
  noIdent: 'NO CONTACT IDENTIFIED BY THE GLOBAL HAWK CAMERA.',
  giftRoadOpen: 'THE ROAD BESIDE THE GIFT WAS NEVER CLOSED.'
};

const NO_INTEL_DEFAULT = MISSION_FAIL.noIntel;

let def = null;
let st = null;

export function resetMission(d) {
  def = d || null;
  setClockWarp(def && def.clockWarp ? def.clockWarp : null);
  if (!def) { st = null; return; }
  st = {
    objectives: (def.objectives || []).map(o => ({ id: o.id, kind: o.kind || 'primary', text: o.text, done: false, failed: false })),
    status: 'active',
    failReason: null,
    primaryDone: false,
    intelCount: 0,
    waveIds: new Set(),
    waveDown: new Set(),
    simMin: 0,
    elapsed: 0,
    recovered: 0,
    eventRecovered: 0,
    // bannerAt = when the 'PAUSED' banner fires (a beat after the intel card's own banner).
    crimsonPause: { until: 0, startedAt: null, bannerAt: null, resumeSent: false }
  };
  // The 03:15 intel deadline text tracks def.intelBy.
  MISSION_FAIL.noIntel = def.intelBy ? `NO INTEL BY ${def.intelBy} — NOTHING SCANNED IN TIME.` : NO_INTEL_DEFAULT;
  const ro = obj('recoverOne');
  if (ro) ro.progress = `0/${recoverTotal()}`;
  const wo = obj('downWave');
  if (wo) wo.progress = `0/${waveTotal()}`;
  const po = obj('downPacks');
  if (po) po.progress = `0/${packTotal()}`;
  const fo = obj('secureFleet');
  if (fo) fo.progress = `0/${eventNeeded()}`;
}

export function missionWantsEventFix() {
  return Boolean(st && def.rule === 'event' && def.event && st.intelCount === 0 && st.status !== 'failed');
}
export const missionEventDef = () => (def && def.rule === 'event' && def.event ? def.event : null);
export const missionEventRecovered = () => (st ? st.eventRecovered : 0);

export const missionDef = () => def;
export const missionActive = () => Boolean(st) && st.status !== 'failed';

// True while the next intel card should be the Mission 2 gift reveal.
export function missionWantsGiftReveal() {
  return Boolean(st && def.firstIntelRevealsGift && st.intelCount === 0 && st.status !== 'failed');
}

// Mission-scoped waves / packs replace WAVE.schedule (and the single-crimson schedule) for the night.
// Returns [{ at (sim-shift fraction), count, edge, roam, mission:true, pack?, packIndex?, hunt?, emp? }]
// or null when the active mission has neither a `wave` block nor a `packs` array. The legacy `wave`
// entry (if any) comes first, then one entry per pack in `def.packs` order. `at` may be written as a
// shift fraction or an 'HH:MM' clock string; clock strings become the sim-shift fraction, which the
// callers turn into real seconds with elapsedAtShiftFrac (clock-warp aware).
// Read by commandAssets.updateWaves, intel.js and uaps.js.
export function shiftFracOf(at, fallback = 0.4) {
  if (typeof at === 'number' && isFinite(at)) return at;
  if (typeof at === 'string' && at.includes(':')) return clockToShiftMinutes(at) / (SHIFT.simHours * 60);
  return fallback;
}
export function missionWaveSchedule() {
  if (!def) return null;
  const out = [];
  if (def.wave && def.wave.count > 0) {
    const w = def.wave;
    out.push({ at: shiftFracOf(w.at), count: w.count, edge: w.edge || 'random', roam: w.roam, mission: true });
  }
  if (Array.isArray(def.packs)) {
    def.packs.forEach((p, i) => {
      if (!p || !(p.count > 0)) return;
      out.push({
        at: shiftFracOf(p.at), count: p.count, edge: p.edge || 'random', roam: p.roam,
        mission: true, pack: true, packIndex: i, hunt: p.hunt || 'drone', emp: Boolean(p.emp),
        preyFirst: p.preyFirst || null, passMult: p.passMult > 0 ? p.passMult : 1
      });
    });
  }
  return out.length ? out : null;
}

// night) or null. Read by uaps.js updateCrimsonSchedule.
export function missionCrimsonSchedule() {
  return def && Array.isArray(def.crimsonSchedule) && def.crimsonSchedule.length ? def.crimsonSchedule : null;
}

// No NEW scheduled single (or tier-table crimson) spawns while sim.elapsedReal < this.
export function missionCrimsonPauseUntil() {
  return st && st.crimsonPause ? st.crimsonPause.until : 0;
}

export function missionCrimsonPause(elapsed) {
  if (!st) return { until: 0, startedAt: null, active: false };
  const p = st.crimsonPause;
  const t = elapsed != null ? elapsed : st.elapsed;
  return { until: p.until, startedAt: p.startedAt, active: p.until > 0 && t < p.until };
}

// After the reveal, Mission 2 intel is whimsy only.
export function missionNoGifts() {
  return Boolean(st && def && def.rule === 'intel');
}

export function missionIntelWhimsyOnly() {
  return Boolean(st && def.laterIntel === 'whimsy' && st.intelCount > 0);
}

export function missionState() {
  if (!st) return null;
  return {
    code: def.code,
    name: def.name,
    rule: def.rule,
    objectives: st.objectives.map(o => ({ ...o })),
    status: st.status,
    failReason: st.failReason,
    primaryDone: st.primaryDone,
    intelCount: st.intelCount,
    recovered: st.recovered,
    eventRecovered: st.eventRecovered,
    crimsonPauseUntil: st.crimsonPause.until,
    warped: isClockWarped(st.elapsed)
  };
}

// --- internals -------------------------------------------------------------

const obj = id => (st ? st.objectives.find(o => o.id === id) : null);
const waveTotal = () => (def && def.wave && def.wave.count) || 0;
const recoverTotal = () => Math.max(1, (def && def.recoverCount > 0) ? def.recoverCount : 1);
const packTotal = () => (def && Array.isArray(def.packs) ? def.packs.reduce((s, p) => s + ((p && p.count > 0) ? p.count : 0), 0) : 0);
const eventNeeded = () => (def && def.event && def.event.recoverNeeded > 0 ? def.event.recoverNeeded : 3);
function eventFleetTotal() { return (def && def.event && def.event.fleet > 0) ? def.event.fleet : 5; }

function fail(reason) {
  if (!st || st.status === 'failed') return;
  st.status = 'failed';
  st.failReason = reason;
  emit('MISSION_FAILED', { code: def.code, name: def.name, reason });
}

function complete(id) {
  const o = obj(id);
  if (!o || o.done || o.failed || st.status === 'failed') return;
  o.done = true;
  emit('MISSION_OBJECTIVE_DONE', { id: o.id, kind: o.kind, text: o.text });
  checkPrimary();
}

// A missed objective: a primary one fails the mission with `reason`, a bonus one is just missed.
function missObjective(id, reason) {
  const o = obj(id);
  if (!o || o.done || o.failed) return;
  if (o.kind === 'primary') { o.failed = true; fail(reason); }
  else missBonus(id);
}

function missBonus(id) {
  const o = obj(id);
  if (!o || o.done || o.failed || o.kind === 'primary') return;
  o.failed = true;
  emit('MISSION_OBJECTIVE_FAILED', { id: o.id, kind: o.kind, text: o.text });
}

// gift leaves (03:30 / GIFT_LEFT, once) and at shift end. Never toggled during the 1/s poll.
function recheckGiftRoad() {
  if (!def.gift || !def.gift.nearRoad || st.status === 'failed' || st.giftRoadFinal || st.giftNoRoad) return;
  st.giftRoadFinal = true;
  const ro = obj('blockGiftRoad');
  if (!ro || !ro.done || typeof st.giftRoadBlocked !== 'function' || st.giftRoadBlocked()) return;
  ro.done = false;
  st.primaryDone = false;
  missObjective('blockGiftRoad', MISSION_FAIL.giftRoadOpen);
}

function checkPrimary() {
  if (st.primaryDone) return;
  const prim = st.objectives.filter(o => o.kind === 'primary');
  if (prim.length && prim.every(o => o.done)) {
    st.primaryDone = true;
    if (st.status === 'active') st.status = 'complete';
    emit('MISSION_PRIMARY_COMPLETE', { code: def.code, name: def.name });
  }
}

const uapId = u => (u && (u.id ?? u.uid)) ?? null;

function isWaveUap(u) {
  if (!u) return false;
  if (u.missionWave) return true;
  const id = uapId(u);
  return id != null && st.waveIds.has(id);
}

function tallyWaveDown(u) {
  if (def.rule !== 'wave' && def.rule !== 'packs') return;
  if (def.rule === 'packs' && !(u && u.pack)) return;
  const id = uapId(u);
  if (id == null || st.waveDown.has(id)) return;
  st.waveDown.add(id);
  st.waveIds.add(id);
  const packs = def.rule === 'packs';
  const total = packs ? packTotal() : waveTotal();
  const oid = packs ? 'downPacks' : 'downWave';
  const o = obj(oid);
  if (o) o.progress = `${Math.min(st.waveDown.size, total)}/${total}`;
  emit('MISSION_PROGRESS', { id: oid, done: st.waveDown.size, total });
  if (total > 0 && st.waveDown.size >= total) complete(oid);
}

// --- inputs ----------------------------------------------------------------

export function missionEvent(type, data = {}) {
  if (!st) return type === 'SHIFT_END_REQUESTED' || type === 'SHIFT_TIMEOUT' ? { pass: true, reason: null } : undefined;
  data = data || {};
  switch (type) {
    case 'UAP_DOWN': {
      if (data.inTown) fail(MISSION_FAIL.town);
      const u = data.uap;
      if (u && u.stalker && def.rule === 'killStalker') complete('killStalker');
      if (u && isWaveUap(u)) tallyWaveDown(u);
      break;
    }
    case 'TOWN_CRASH':
      fail(MISSION_FAIL.town);
      break;
    case 'CONTACT_IDENTIFIED': {
      const u = data.uap;
      if (u && u.identSource === 'drone' && data.inPod) complete('identOne');
      break;
    }
    case 'REAPER_LOST':
      if (def.failOnReaperLost) fail(data.reason || MISSION_FAIL.reaper);
      break;
    case 'INTEL':
      if (st.status === 'failed') break;
      st.intelCount += 1;
      st.roadCheckAt = 0;
      if ((def.rule === 'gift' || def.rule === 'intel') && !deadlinePassed()) complete('getIntel');
      if (st.intelCount === 1 && def.crimsonPauseAfterIntel > 0) {
        const t = data.elapsed != null ? data.elapsed : st.elapsed;
        const p = st.crimsonPause;
        p.startedAt = t;
        p.until = t + def.crimsonPauseAfterIntel;
        p.bannerAt = t + PAUSE_BANNER_DELAY;
        p.resumeSent = false;
        emit('MISSION_CRIMSON_PAUSE', { until: p.until, seconds: def.crimsonPauseAfterIntel });
      }
      break;
    case 'RECOVERED': {
      if (st.status === 'failed') break;
      st.recovered += 1;
      if (def.rule === 'event' && data.retrieval && data.retrieval.eventFleet) {
        st.eventRecovered += 1;
        const need = eventNeeded();
        const fo = obj('secureFleet');
        if (fo) {
          fo.progress = `${Math.min(st.eventRecovered, need)}/${need}`;
          emit('MISSION_PROGRESS', { id: 'secureFleet', done: st.eventRecovered, total: need });
          if (st.eventRecovered >= need) complete('secureFleet');
        }
      }
      const o = obj('recoverOne');
      if (o) {
        const total = recoverTotal();
        o.progress = `${Math.min(st.recovered, total)}/${total}`;
        emit('MISSION_PROGRESS', { id: 'recoverOne', done: st.recovered, total });
        if (st.recovered >= total) complete('recoverOne');
      }
      break;
    }
    case 'GIFT_CAPTURED':
      complete('captureGift');
      break;
    case 'GIFT_LEFT':
      // Only the scheduled mission gift counts (an intel-predicted random gift leaving is not it).
      if (def.gift && data.gift && !data.gift.mission) break;
      missObjective('captureGift', MISSION_FAIL.giftLeft);
      recheckGiftRoad();
      missObjective('blockGiftRoad', MISSION_FAIL.giftRoadOpen);
      break;
    case 'GIFT_NO_ROAD':
      if (def.gift && def.gift.nearRoad) { st.giftNoRoad = true; complete('blockGiftRoad'); }
      break;
    case 'ROADBLOCK_POSTED':
      // revealed (so blocking at random cannot leak the landing road).
      if (def.gift && def.gift.nearRoad && data.giftRevealed && data.roadId && data.roadId === data.giftRoadId) {
        complete('blockGiftRoad');
      }
      break;
    case 'AIRLINER_DOWN':
      if (data.cause === 'jammer' && def.jammerHitsAirliners) fail(MISSION_FAIL.airliner);
      break;
    case 'WAVE_SPAWNED': {
      const list = data.uaps || (data.uap ? [data.uap] : []);
      for (const u of list) { const id = uapId(u); if (id != null) st.waveIds.add(id); }
      break;
    }
    case 'WAVE_CRAFT_DOWN':
      tallyWaveDown(data.uap);
      break;
    case 'WAVE_CRAFT_ESCAPED':
      if (data.uap && st.waveDown.has(uapId(data.uap))) break;
      if (def.rule === 'wave') fail(MISSION_FAIL.waveEscaped);
      else if (def.rule === 'packs' && data.uap && data.uap.pack) fail(MISSION_FAIL.packEscaped);
      break;
    case 'EVENT_HEAT_MAX':
      if (def.rule === 'event') fail(MISSION_FAIL.eventPublic);
      break;
    case 'EVENT_IMPOSSIBLE': {
      // data.possible = recovered + still recoverable fleet craft; below recoverNeeded -> fail early.
      if (def.rule !== 'event' || obj('secureFleet')?.done) break;
      if (data.possible != null && data.possible < eventNeeded()) {
        fail(data.spooked ? MISSION_FAIL.eventSpooked(data.possible) : MISSION_FAIL.eventLost(st.eventRecovered));
      }
      break;
    }
    case 'EVENT_CRIMSON_DOWN':
      complete('downEventCrimson');
      break;
    case 'SHIFT_FAILED':
      // Any other game-over (exposure / heat / abduction breach) closes the mission as failed.
      fail(data.reason || 'PROGRAM EXPOSED.');
      break;
    case 'SHIFT_END_REQUESTED':
      return missionOutcomeOnEnd({ timeout: false });
    case 'SHIFT_TIMEOUT':
      return missionOutcomeOnEnd({ timeout: true });
    default:
      break;
  }
  return undefined;
}

function deadlinePassed() {
  return Boolean(def.intelBy) && st.simMin >= clockToShiftMinutes(def.intelBy);
}

export function updateMission(dt, ctx = {}) {
  if (!st) return;
  if (ctx.elapsed != null) st.elapsed = ctx.elapsed;
  const sm = typeof ctx.simMinutes === 'function' ? ctx.simMinutes()
    : ctx.simMinutes != null ? ctx.simMinutes
    : simMinutesAt(st.elapsed);
  st.simMin = sm;
  if (st.status === 'failed') return;

  if (def.rule === 'intel') {
    const io = obj('getIntel');
    if (io && !io.done && deadlinePassed()) fail(MISSION_FAIL.noIntel);
  }

  if (def.rule === 'gift') {
    const io = obj('getIntel');
    if (io && !io.done && deadlinePassed()) fail(MISSION_FAIL.noIntel);
    // ctx.giftRoadBlocked() (main.js) is true only once the gift is revealed and its road is blocked.
    const ro = obj('blockGiftRoad');
    if (typeof ctx.giftRoadBlocked === 'function') st.giftRoadBlocked = ctx.giftRoadBlocked;
    if (ro && !ro.done && def.gift && def.gift.nearRoad && typeof ctx.giftRoadBlocked === 'function'
      && st.elapsed >= (st.roadCheckAt || 0)) {
      st.roadCheckAt = st.elapsed + 1;
      if (ctx.giftRoadBlocked()) complete('blockGiftRoad');
    }
    if (st.status !== 'failed' && def.gift && def.gift.leaves && sm >= clockToShiftMinutes(def.gift.leaves)) {
      missObjective('captureGift', MISSION_FAIL.giftLeft);
      recheckGiftRoad();
      missObjective('blockGiftRoad', MISSION_FAIL.giftRoadOpen);
    }
  }

  const p = st.crimsonPause;
  if (p.until > 0 && st.status !== 'failed') {
    if (p.bannerAt != null && st.elapsed >= p.bannerAt && st.elapsed < p.until) {
      p.bannerAt = null;
      emit('MISSION_CRIMSON_PAUSE_BANNER', { until: p.until });
    }
    if (!p.resumeSent && st.elapsed >= p.until) {
      p.resumeSent = true;
      p.bannerAt = null;
      emit('MISSION_CRIMSON_RESUME', { at: p.until });
    }
  }
}
const PAUSE_BANNER_DELAY = 3.2; // real seconds: let the 'INTEL ACQUIRED' banner read first

export function missionOutcomeOnEnd(opts = {}) {
  if (!st) return { pass: true, reason: null };
  if (st.status === 'failed') return { pass: false, reason: st.failReason };
  const timeout = Boolean(opts.timeout);

  if (timeout && (def.rule === 'survive' || def.rule === 'recover' || def.rule === 'intel')) complete('surviveShift');
  // Bonus objectives still open at shift end are missed.
  for (const o of st.objectives) if (o.kind !== 'primary' && !o.done) missBonus(o.id);

  if (def.rule === 'gift') {
    st.giftRoadFinal = false; // allow this one last re-check after the 03:30 one
    recheckGiftRoad();
    if (st.status === 'failed') return { pass: false, reason: st.failReason };
  }
  if (st.primaryDone) return { pass: true, reason: null };

  let reason = MISSION_FAIL.endedEarly;
  if (timeout) {
    if (def.rule === 'killStalker') reason = MISSION_FAIL.stalkerTimeout;
    else if (def.rule === 'wave') reason = MISSION_FAIL.waveTimeout;
    else if (def.rule === 'packs') reason = MISSION_FAIL.packTimeout;
    else if (def.rule === 'recover') reason = MISSION_FAIL.noRecovery;
    else if (def.rule === 'survive') {
      const id = obj('identOne');
      if (id && !id.done) reason = MISSION_FAIL.noIdent;
    }
    else if (def.rule === 'event') reason = MISSION_FAIL.eventLost(st.eventRecovered);
    else if (def.rule === 'intel') reason = MISSION_FAIL.noIntel;
    else if (def.rule === 'gift') {
      const io = obj('getIntel');
      const co = obj('captureGift');
      const ro = obj('blockGiftRoad');
      reason = (io && !io.done) ? MISSION_FAIL.noIntel
        : (co && !co.done) ? MISSION_FAIL.giftLeft
        : (ro && !ro.done) ? MISSION_FAIL.giftRoadOpen
        : MISSION_FAIL.giftLeft;
    }
  }
  st.status = 'failed';
  st.failReason = reason;
  return { pass: false, reason };
}
