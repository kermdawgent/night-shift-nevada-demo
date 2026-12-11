import { sim, canScore, awardScore, fmtMoney } from './state.js';
import { CASE } from './config.js';
import { emit } from './events.js';
import { attachHighlightStill } from './highlightShot.js';
const banner = (text, warn, dur) => emit('BANNER', { text, warn, dur });

function ensure(u) {
  if (!sim.caseProgress) sim.caseProgress = {};
  const id = u.uapId ?? u.id;
  let p = sim.caseProgress[id];
  if (!p) {
    p = sim.caseProgress[id] = {
      filmed: false, interacted: false, recovered: false, interactKind: null,
      cls: u.cls || null, x: u.x, z: u.z, opened: false
    };
  }
  if (u.cls && !p.cls) p.cls = u.cls;
  return p;
}

export function progressFor(uapId) {
  return (sim.caseProgress && sim.caseProgress[uapId]) ||
    { filmed: false, interacted: false, recovered: false, interactKind: null, cls: null, x: 0, z: 0, opened: false };
}

export function pushHighlight({ type, points, x, z, className, uapId }) {
  if (!canScore()) return null;
  const h = { type, points, time: sim.elapsedReal, x, z, className };
  attachHighlightStill(h, uapId);
  sim.highlights.push(h);
  return h;
}

function tryOpen(p, id) {
  if (p.opened || !p.filmed || !p.interacted || !p.recovered) return;
  p.opened = true;
  if (!canScore()) return;
  const name = p.cls ? p.cls.name : 'UNKNOWN';
  awardScore(CASE.fileBonus, { kind: 'case', label: 'CASE FILE', className: name, gold: true });
  sim.caseFiles.push({ uapId: id, className: name, pts: CASE.fileBonus, time: sim.elapsedReal, x: p.x, z: p.z });
  pushHighlight({ type: 'case', points: CASE.fileBonus, x: p.x, z: p.z, className: name, uapId: id });
  banner(`CASE FILE OPENED — ${name.toUpperCase()} (${fmtMoney(CASE.fileBonus, true)})`, false, 4.5);
}

export function noteFilmed(u) {
  if (!u || u.decoy) return;
  if (!canScore()) return;
  const p = ensure(u);
  p.filmed = true;
  p.x = u.x;
  p.z = u.z;
  tryOpen(p, u.id);
}

export function noteInteracted(src, kind) {
  if (!src || src.decoy) return;
  if (!canScore()) return;
  const id = src.uapId ?? src.id;
  const p = ensure(src);
  p.interacted = true;
  if (p.interactKind !== 'downed') p.interactKind = kind;
  p.x = src.x;
  p.z = src.z;
  src.caseId = id;
  tryOpen(p, id);
}

export function noteRecovered(src) {
  if (!src) return;
  if (!canScore()) return;
  const id = src.caseId ?? src.uapId ?? src.id;
  if (id == null) return;
  const p = ensure({ id, cls: src.cls, x: src.x, z: src.z });
  p.recovered = true;
  tryOpen(p, id);
}

export function pipsFor(uapId) {
  const p = progressFor(uapId);
  return { f: p.filmed, l: p.interacted, r: p.recovered };
}

export function pipString(uapId) {
  const q = pipsFor(uapId);
  return `${q.f ? '●' : '○'} ${q.l ? '●' : '○'} ${q.r ? '●' : '○'}`;
}
