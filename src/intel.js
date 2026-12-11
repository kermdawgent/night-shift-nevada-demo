import { INTEL, GIFT, WAVE, SHIFT, WORLD } from './config.js';
import { sim, prefs, awardScore, getRng } from './state.js';
import { isNevadaAO, identifyContact, isIdentified } from './scan.js';
import { nightAt } from './campaign.js';
import { emit } from './events.js';
import { publishCivilianPost } from './feed.js';
import { foreignSchedule, scheduleGift, revealMissionGift, revealEventSite } from './ufoRoles.js';
import { clockHHMM, elapsedAtShiftFrac, simMinutesAt, shiftRealDuration, elapsedAtClock } from './shiftClock.js';
import { missionWantsGiftReveal, missionIntelWhimsyOnly, missionNoGifts, missionWaveSchedule, missionCrimsonSchedule, missionWantsEventFix } from './missions.js';

const banner = (text, warn, dur) => emit('BANNER', { text, warn, dur });
const intelCard = card => emit('INTEL_CARD', card);

let hooks = {};
export function setIntelHooks(h) { hooks = h || {}; }

const pick = a => a[Math.floor(Math.random() * a.length)];
const now = () => sim.elapsedReal;
const clock = t => clockHHMM(t);
const EDGES = ['N', 'E', 'S', 'W'];
const EDGE_NAME = { N: 'NORTH', S: 'SOUTH', E: 'EAST', W: 'WEST' };

let planned = {};
let seq = 1;
let pendingPosts = [];

const WHIMSY = [
  'There is good pizza in Beatty. Tell no one.',
  'The blue people will get nosebleeds on Wednesday.',
  'A coyote near the dry lake has been seen reading a map.',
  'Someone left a lawn chair on the ridge. It is not ours. It is not theirs.',
  'The third cactus from the gate hums at 21:40.',
  'Do not trust the vending machine at the motor pool.',
  'A man in Amargosa says the moon is a little closer than last week.',
  'The radio will play a song you almost remember. Ignore it.',
  'Somebody is selling jerky labeled as evidence.',
  'The wind will change its mind around midnight.',
  'Three trucks will pass the same mile marker twice. Nobody will mention it.',
  'The diner east of the base will run out of pie. The pie knows.',
  'A weather balloon will be blamed for something it did not do.',
  'The night clerk in Pahrump has seen your callsign on a napkin.',
  'There is a second moon in the motel pool. Tip the lifeguard.',
  'One of the lights is just a very ambitious firefly.'
];
const WHIMSY_REF = [
  'ok but is anyone else thinking about the pizza situation in Beatty',
  'heard a rumor about nosebleeds midweek. just saying',
  'coyote with a map. i saw it. do not @ me',
  'who left a lawn chair out on the ridge',
  'the cactus humming thing is real btw',
  'vending machine at the motor pool ate my dollar and stared at me',
  'the wind definitely changed its mind just now'
];

export function resetIntel() {
  sim.intel = [];
  planned = {};
  seq = 1;
  pendingPosts = [];
  const rng = getRng();
  const jit = WAVE.timeJitter || 0.1;
  waveSchedule().forEach((e, i) => {
    const at = e.mission ? e.at : Math.max(0.08, Math.min(0.92, e.at + (rng() * 2 - 1) * jit));
    planned[i] = { edge: e.mission && EDGES.includes(e.edge) ? e.edge : rng.pick(EDGES), at };
  });
}

function waveSchedule() {
  return missionWaveSchedule() || (missionCrimsonSchedule() ? [] : (WAVE.schedule[nightAt(prefs.campaignLevel).index] || []));
}

export function plannedWaveEdge(index) {
  const e = waveSchedule()[index];
  if (e && e.mission && EDGES.includes(e.edge)) return e.edge;
  const p = planned[index];
  return p ? p.edge : null;
}

export function plannedWaveAt(index) {
  const p = planned[index];
  return p ? p.at : null;
}

function futureEvents() {
  const out = [];
  const w = waveSchedule();
  const fired = (sim.waveState && sim.waveState.fired) || [];
  w.forEach((e, i) => {
    if (fired.includes(i)) return;
    const frac = (planned[i] && planned[i].at != null) ? planned[i].at : e.at;
    const at = elapsedAtShiftFrac(frac);
    if (!planned[i]) planned[i] = { edge: getRng().pick(EDGES), at: frac };
    if (at > now()) out.push({ type: 'wave', idx: i, at, edge: plannedWaveEdge(i), count: e.count });
  });
  for (const f of foreignSchedule()) {
    if (!f.fired && f.at > now()) out.push({ type: 'foreign', at: f.at, edge: f.edge, kind: f.kind });
  }
  return out.sort((a, b) => a.at - b.at);
}

// WAVE WARNING). Not an earned intel card: it is not added to sim.intel and does not tick objectives.
const isPackEntry = idx => { const e = waveSchedule()[idx]; return Boolean(e && e.pack); };
const groupWord = idx => (isPackEntry(idx) ? 'pack' : 'wave');

export function pushWaveWarning(idx, count, atElapsed, opts = {}) {
  const edge = plannedWaveEdge(idx);
  const eta = Math.max(1, Math.round(simMinutesAt(atElapsed) - simMinutesAt(now())));
  const from = edge ? ` from the ${EDGE_NAME[edge]} edge` : '';
  const pack = isPackEntry(idx);
  if (!opts.noCard) intelCard({ id: seq++, at: now(), kind: 'wave', title: 'WAVE WARNING', bonus: 0,
    text: `Crimson ${groupWord(idx)} (${count} craft)${from} around ${clock(atElapsed)}. ETA ~${eta} min.` });
  if (opts.noBanner) return { edge, eta, pack, count, atElapsed };
  banner(`WAVE WARNING — ${pack ? 'PACK OF ' + count : count + ' CRIMSONS'}${edge ? ' FROM THE ' + EDGE_NAME[edge] : ''} · ETA ~${eta} MIN`, true, 4);
}

// ws = pushWaveWarning(..., { noBanner: true, noCard: true }) results.
export function pushCombinedWaveWarning(ws) {
  if (!ws || !ws.length) return;
  const counts = ws.map(w => w.count);
  const same = counts.every(c => c === counts[0]);
  const word = ws.every(w => w.pack) ? 'packs' : 'groups';
  const size = same ? `${ws.length} ${word} of ${counts[0]}` : `${ws.length} ${word} (${counts.join('/')} craft)`;
  const edges = ws.map(w => (w.edge ? EDGE_NAME[w.edge] : '?')).join(', ');
  const at = Math.min(...ws.map(w => w.atElapsed));
  const eta = Math.min(...ws.map(w => w.eta));
  intelCard({ id: seq++, at: now(), kind: 'wave', title: 'WAVE WARNING', bonus: 0,
    text: `${size} from the ${edges} around ${clock(at)}. ETA ~${eta} min.` });
}

const INTENT_LINES = [
  'They want the radar.', 'They are going for Beatty.', 'They are curious about the DUMB.', 'They are interested in Camp Healy.'
];

function card(kind, title, text, bonus) {
  const c = { id: seq++, at: now(), kind, title, text, bonus: bonus || 0 };
  sim.intel.push(c);
  intelCard(c);
  banner('INTEL ACQUIRED — ' + title, false, 3);
  if (hooks.onIntel) hooks.onIntel(c);
  return c;
}

function whimsyCard() {
  const line = pick(WHIMSY);
  awardScore(INTEL.whimsyBonus, { kind: 'intel', label: 'WHIMSICAL INTEL' });
  const c = card('whimsy', 'WHIMSICAL INTEL', line, INTEL.whimsyBonus);
  pendingPosts.push({ at: now() + INTEL.postDelay });
  return c;
}

export function grantIntel(source) {
  if (!isNevadaAO() || sim.phase !== 'LIVE') return null;
  if (!sim.intel) sim.intel = [];
  if (missionWantsGiftReveal()) {
    const rv = revealMissionGift();
    if (rv) {
      const g = rv.gift;
      if (g.roadLabel) {
        const near = rv.near ? ` near ${rv.near}` : ` in the ${rv.dir} of the basin`;
        return card('gift', 'GIFT PREDICTION', `At ${g.atClock} a craft will set down beside ${g.roadLabel}${near}. Close the road before it leaves at ${g.leavesClock}.`);
      }
      const where = rv.near ? `in the ${rv.dir} of the basin, near ${rv.near}` : `in the ${rv.dir} of the basin`;
      return card('gift', 'GIFT PREDICTION', `At ${g.atClock} a craft will set down ${where}. It leaves at ${g.leavesClock}.`);
    }
  }
  if (missionWantsEventFix()) {
    const fx = revealEventSite();
    if (fx) {
      const past = now() >= elapsedAtClock(fx.atClock);
      const c = card('event', 'LEGACY FIX', past
        ? `LEGACY FIX — the fleet is down near ${fx.grid} (${fx.label}).`
        : `LEGACY FIX — the fleet sets down near ${fx.grid} (${fx.label}) at ${fx.atClock}.`);
      if (hooks.onEventFix) hooks.onEventFix(fx);
      return c;
    }
  }
  if (missionIntelWhimsyOnly()) return whimsyCard();
  const ev = futureEvents();
  const r = Math.random();
  if (ev.length && r < 0.5) {
    const e = ev[0];
    const eta = Math.max(1, Math.round(simMinutesAt(e.at) - simMinutesAt(now())));
    let text = e.type === 'wave'
      ? `Crimson ${groupWord(e.idx)} (${e.count} craft) from the ${EDGE_NAME[e.edge]} edge around ${clock(e.at)}. ETA ~${eta} min.`
      : `Foreign ARV (${e.kind === 'ru' ? 'RU' : 'CN'}) from the ${EDGE_NAME[e.edge]} edge around ${clock(e.at)}. ETA ~${eta} min.`;
    if (Math.random() < 0.4) text += ' ' + pick(INTENT_LINES);
    return card(e.type === 'wave' ? 'wave' : 'intent', e.type === 'wave' ? 'WAVE WARNING' : 'FOREIGN ARV WARNING', text);
  }
  if (r < 0.5 + INTEL.giftChance && nightAt(prefs.campaignLevel).index >= 1 && !missionNoGifts()) {
    const x = (Math.random() * 2 - 1) * WORLD.half * 0.5;
    const z = (Math.random() * 2 - 1) * WORLD.half * 0.5;
    const at = now() + 20 + Math.random() * 40;
    if (at < shiftRealDuration() - GIFT.window) {
      scheduleGift(at, x, z, true);
      const dir = Math.abs(x) > Math.abs(z) ? (x > 0 ? 'EAST' : 'WEST') : (z > 0 ? 'SOUTH' : 'NORTH');
      return card('gift', 'GIFT PREDICTION', `Something will land in the ${dir} of the basin around ${clock(at)}. It will stay about ${GIFT.window} seconds.`);
    }
  }
  if (r < 0.5 + (missionNoGifts() ? 0 : INTEL.giftChance) + INTEL.whimsyChance) return whimsyCard();
  // class note
  const un = sim.uaps.filter(u => !u.decoy && !isIdentified(u) && u.mode !== 'falling');
  if (un.length) {
    const u = pick(un);
    identifyContact(u, 'intel');
    return card('class', 'CLASS NOTE', `Contact #${u.id} is a ${u.cls.name}.`);
  }
  return card('class', 'CLASS NOTE', pick([
    'Large craft abduct. Small craft stalk. The egg is whatever it feels like.',
    'Right-angle turns mean the contact is working an overfly route.',
    'Slow and steady contacts have not been seen to disable anything.'
  ]));
}

export function updateIntel(dt) {
  if (!isNevadaAO() || sim.phase !== 'LIVE') return;
  for (let i = pendingPosts.length - 1; i >= 0; i--) {
    if (now() >= pendingPosts[i].at) {
      pendingPosts.splice(i, 1);
      publishCivilianPost({ source: 'chatter', kind: 'chatter', flavor: true, force: true, place: 'the basin', text: pick(WHIMSY_REF) });
    }
  }
}
