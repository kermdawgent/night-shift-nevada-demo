import { sim, awardScore, fmtDollars } from './state.js';
import { bookLostGear } from './commandAssets.js';
import { HELO, RETRIEVAL, CASE, WORLD } from './config.js';
import { emit } from './events.js';
const banner = (text, warn, dur) => emit('BANNER', { text, warn, dur });
import { publishCivilianPost } from './feed.js';
import { AIR_BASE } from './campaign.js';
import { isNevadaAO, isSiteIdentified } from './scan.js';

function baseStart() {
  if (AIR_BASE && typeof AIR_BASE.x === 'number' && typeof AIR_BASE.z === 'number') {
    return { x: AIR_BASE.x, z: AIR_BASE.z };
  }
  const half = (WORLD && WORLD.half) || 400;
  return { x: 0, z: -half };
}

export function isTeamWiped() {
  const t = sim.assets && sim.assets.team;
  if (t && t.state === 'dead') return true;
  return !t && !!sim.helo;
}

function syncAlias() { sim.assets.team = (sim.assets.teams && sim.assets.teams[0]) || null; }

export function startTeamAirlift(wiped) {
  if (!Array.isArray(sim.assets.teams)) sim.assets.teams = [];
  const teams = sim.assets.teams;
  const t = wiped || teams[0];
  let sx;
  let sz;
  if (t) {
    sx = typeof t.stageX === 'number' ? t.stageX : t.x;
    sz = typeof t.stageZ === 'number' ? t.stageZ : t.z;
  } else if (sim.helo) {
    sx = sim.helo.toX;
    sz = sim.helo.toZ;
  } else {
    sx = 0;
    sz = 0;
  }
  if (t) { const i = teams.indexOf(t); if (i >= 0) teams.splice(i, 1); }
  syncAlias();
  if (sim.helo) { // one helo at a time; queue the next replacement
    if (!Array.isArray(sim.heloQueue)) sim.heloQueue = [];
    if (t) sim.heloQueue.push({ x: sx, z: sz });
    return sim.helo;
  }
  return launchHelo(sx, sz);
}

function launchHelo(sx, sz) {
  const start = baseStart();
  const dist = Math.hypot(sx - start.x, sz - start.z);
  const flight = dist / Math.max(1, HELO.speed);
  sim.helo = {
    x: start.x, z: start.z, y: HELO.alt,
    fromX: start.x, fromZ: start.z,
    toX: sx, toZ: sz,
    t: 0,
    flight,
    dur: Math.max(HELO.delay, flight),
    arriving: false
  };
  emit('HELO_INBOUND', sim.helo);
  return sim.helo;
}

export function updateHelo(dt) {
  const h = sim.helo;
  if (!h) return;
  h.t += dt;
  const k = h.flight > 0 ? Math.min(1, h.t / h.flight) : 1;
  h.x = h.fromX + (h.toX - h.fromX) * k;
  h.z = h.fromZ + (h.toZ - h.fromZ) * k;
  h.y = HELO.alt;
  h.arriving = k >= 1;
  if (h.arriving && h.t >= h.dur) {
    if (!Array.isArray(sim.assets.teams)) sim.assets.teams = [];
    const nt = {
      id: 'team-' + (sim.teamSeq = (sim.teamSeq || 0) + 1),
      x: h.toX, z: h.toZ,
      state: 'staged',
      path: [],
      siteId: null,
      progress: 0,
      carrying: null,
      recalled: false,
      suppressed: false,
      stageX: h.toX,
      stageZ: h.toZ
    };
    sim.assets.teams.push(nt);
    syncAlias();
    sim.helo = null;
    emit('TEAM_REINFORCED', nt);
    banner('REPLACEMENT SQUAD ON DECK', false, 3);
    const q = sim.heloQueue && sim.heloQueue.shift();
    if (q) launchHelo(q.x, q.z);
  }
}

export function wipeTeamAtUnidentified(site, team) {
  if (!isNevadaAO() || sim.phase !== 'LIVE') return false;
  awardScore(-HELO.wipePenalty, { kind: 'wipe', label: 'TEAM LOST', className: 'UNIDENTIFIED HOSTILE' });
  const gear = team ? bookLostGear('team', team, null, true) : 0;
  banner(gear ? `TEAM LOST — UNIDENTIFIED HOSTILE — REPLACEMENT ${fmtDollars(gear)} CHARGED` : 'TEAM LOST — UNIDENTIFIED HOSTILE', true, 3.5);
  const sx = site ? site.x : 0;
  const sz = site ? site.z : 0;
  publishCivilianPost({
    source: 'recovery', kind: 'chatter',
    place: 'the desert', x: sx, z: sz,
    text: `Radio chatter from the dry lake: squad went quiet mid-sentence. Something tore through them before anyone got a shot off. Nobody is coming on the net to explain.`,
    penaltyMult: 0.3, flavor: true, force: true
  });
  emit('TEAM_LOST', site);
  startTeamAirlift(team);
  return true;
}

export function shouldAutoRecover(site) {
  if (!isNevadaAO() || !site) return true;
  if (site.painted === true) return true;
  if (site.tierKey === 'crimson' && !isSiteIdentified(site)) return false;
  return true;
}

export function siteRecoverValue(site) {
  if (!site) return 0;
  const base = site.kind === 'intact' ? RETRIEVAL.intactBase : RETRIEVAL.wreckBase;
  const mult = (site.cls && site.cls.mult) || 1;
  const ident = isSiteIdentified(site) ? RETRIEVAL.identifiedMult : 1;
  return base * mult * ident + (site.abductee ? CASE.abducteeBonus : 0);
}
