// Converts elapsed real seconds <-> sim minutes since shift start (21:00), honouring an optional
// clock warp from the active mission, e.g. Mission 2's "missing time":
//   clockWarp: { from: '03:00', to: '03:15', realSeconds: 30 }
// While the sim clock is inside [from, to) it runs so that window lasts `realSeconds` real seconds.
// Outside the window the normal rate applies (SHIFT.realDuration real s for SHIFT.simHours).
//
// The active warp is module state: missions.js sets it in resetMission(); with no warp every
// function here matches the old linear formula exactly.

import { SHIFT } from './config.js';

let activeWarp = null;

export function setClockWarp(warp) { activeWarp = normWarp(warp); }
export function getClockWarp() { return activeWarp; }

const shiftMinutes = () => SHIFT.simHours * 60;
const realPerMin = () => SHIFT.realDuration / shiftMinutes();

// 'HH:MM' (or minutes-of-day number) -> sim minutes since shift start.
export function clockToShiftMinutes(hhmm) {
  let mod;
  if (typeof hhmm === 'number') mod = hhmm;
  else {
    const [h, m] = String(hhmm).split(':').map(Number);
    mod = (h || 0) * 60 + (m || 0);
  }
  return ((mod - SHIFT.startHour * 60) % 1440 + 1440) % 1440;
}

function normWarp(w) {
  if (!w) return null;
  if (w._norm) return w;
  const a = clockToShiftMinutes(w.from);
  const b = clockToShiftMinutes(w.to);
  const real = Number(w.realSeconds);
  if (!(b > a) || !(real > 0) || b > shiftMinutes()) return null;
  return { from: w.from, to: w.to, realSeconds: real, tag: w.tag || 'MISSING TIME', a, b, _norm: true };
}

const pickWarp = w => (w === undefined ? activeWarp : normWarp(w));

// Elapsed real seconds -> sim minutes since 21:00 (float, clamped at 0).
export function simMinutesAt(elapsedSec, warp) {
  const w = pickWarp(warp);
  const r = realPerMin();
  const t = Math.max(0, elapsedSec);
  if (!w) return t / r;
  const ta = w.a * r;
  if (t < ta) return t / r;
  if (t < ta + w.realSeconds) return w.a + (t - ta) * (w.b - w.a) / w.realSeconds;
  return w.b + (t - ta - w.realSeconds) / r;
}

// Inverse: sim minutes since 21:00 -> elapsed real seconds.
export function elapsedAtSimMinutes(min, warp) {
  const w = pickWarp(warp);
  const r = realPerMin();
  const m = Math.max(0, min);
  if (!w || m <= w.a) return m * r;
  const ta = w.a * r;
  if (m < w.b) return ta + (m - w.a) * w.realSeconds / (w.b - w.a);
  return ta + w.realSeconds + (m - w.b) * r;
}

// Elapsed real seconds at a wall-clock time ('03:00').
export function elapsedAtClock(hhmm, warp) {
  return elapsedAtSimMinutes(clockToShiftMinutes(hhmm), warp);
}

// Effective real length of the shift (21:00 -> 05:00) in seconds.
export function shiftRealDuration(warp) {
  return elapsedAtSimMinutes(shiftMinutes(), warp);
}

// Fraction of the effective shift (0..1) -> elapsed real seconds. For schedules written as fractions.
export function shiftFracToElapsed(frac, warp) {
  return frac * shiftRealDuration(warp);
}

// Fraction of the SIM shift (0..1 of 21:00 -> 05:00) -> elapsed real seconds. Use this for schedules
// written as "fraction of SHIFT.realDuration": identical to frac * SHIFT.realDuration with no warp,
// and keeps the event at the same clock time when a warp is active.
export function elapsedAtShiftFrac(frac, warp) {
  return elapsedAtSimMinutes(frac * shiftMinutes(), warp);
}

// Elapsed real seconds -> sim hours since 21:00 (float).
export function simHoursAt(elapsedSec, warp) {
  return simMinutesAt(elapsedSec, warp) / 60;
}

// True while the sim clock is inside the warp window (HUD "MISSING TIME" tag).
export function isClockWarped(elapsedSec, warp) {
  const w = pickWarp(warp);
  if (!w) return false;
  const m = simMinutesAt(elapsedSec, w);
  return m >= w.a && m < w.b;
}

// Minutes of day (0..1439, integer) at an elapsed time.
export function clockMinutesOfDay(elapsedSec, warp) {
  return (SHIFT.startHour * 60 + Math.floor(simMinutesAt(elapsedSec, warp))) % 1440;
}

// 'HH:MM' string at an elapsed time.
export function clockHHMM(elapsedSec, warp) {
  const cur = clockMinutesOfDay(elapsedSec, warp);
  return String(Math.floor(cur / 60)).padStart(2, '0') + ':' + String(cur % 60).padStart(2, '0');
}
