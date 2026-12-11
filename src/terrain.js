// Deterministic terrain height. Pure math so the simulation (crash points,
// landings, ground-team movement) and the renderer share identical elevations.
// Recipes live on the active map; the Nevada basin path keeps its macro shape.
// Importing this module also boots the map runtime so LEVEL is populated
// before world3d builds meshes.

import { LEVEL } from './config.js';
import { getActiveMap } from './maps/runtime.js';

// ---------------------------------------------------------------------------
// Tiny hashed value noise + ridged multifractal (CPU only, no per-frame use)
// ---------------------------------------------------------------------------
function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function vnoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

// 0..1, sharp ridges. 4 octaves.
function ridged(x, z, freq, octaves = 4) {
  let total = 0;
  let amp = 1;
  let max = 0;
  let f = freq;
  let prev = 1;
  const nOct = octaves;
  for (let i = 0; i < nOct; i++) {
    let n = 1 - Math.abs(vnoise(x * f + i * 31.7, z * f - i * 17.3) * 2 - 1);
    n = n * n;
    n *= 0.5 + 0.5 * prev; // weight by previous octave for sharper drainages
    total += n * amp;
    max += amp;
    prev = n;
    amp *= 0.5;
    f *= 2;
  }
  return total / max;
}

// Mid-frequency roughness only (3 octaves, min wavelength ~6 units) so
// contours go jagged without aliasing into snow/rock speckles.
function roughness(x, z, env, amp = 7) {
  if (env < 0.05) return 0;
  return (ridged(x, z, 0.042, 3) - 0.45) * amp * env;
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Detail displacement, zero-mean-ish, scaled by envelope in the caller.
function detail(x, z, freq, rugged) {
  return (ridged(x, z, freq) - 0.42) * rugged;
}

// Macro-scale ridge undulation (wavelength tens of units — visible from the RTS camera).
function macroRidge(x, z, freq) {
  return ridged(x, z, freq);
}

// ---------------------------------------------------------------------------
// Nevada
// ---------------------------------------------------------------------------
function nevadaRiverX(z) {
  return Math.sin(z * 0.022) * 35 + Math.sin(z * 0.06 + 1.3) * 2.2;
}

function nevadaHeight(x, z) {
  const riverCenter = nevadaRiverX(z);
  const distToRiver = Math.abs(x - riverCenter);
  const riverCarve = Math.max(0, 1 - distToRiver / 18) * -4.5;

  const hills =
    Math.sin(x * 0.018) * Math.cos(z * 0.018) * 7.5 +
    Math.sin(x * 0.045 + z * 0.03) * 2.5;

  // Envelope: hills above the river floor, fading near the channel.
  const env = smoothstep(6, 26, distToRiver) * smoothstep(-2, 5, hills);
  const extra = env > 0.01 ? detail(x, z, 0.022, 8) * env + roughness(x, z, env, 4) : 0;
  const relief = 1.25;

  return Math.max(-2.2, hills * relief + riverCarve + extra);
}

// ---------------------------------------------------------------------------
// Rio Grande (New Mexico)
// ---------------------------------------------------------------------------
function rioCenterX(z) {
  let x = 25 + Math.sin(z * 0.01) * 10;
  const elephant = Math.exp(-((z + 110) * (z + 110)) / (90 * 90));
  x += elephant * 40;
  const caballo = Math.exp(-((z - 175) * (z - 175)) / (50 * 50));
  x += caballo * 16;
  x += Math.sin(z * 0.045 + 0.7) * 3.2;
  return x;
}

function lakeCarveAt(x, z) {
  let carve = 0;
  const lakes = LEVEL.lakes || [];
  for (let i = 0; i < lakes.length; i++) {
    const lake = lakes[i];
    const dx = (x - lake.x) / lake.rx;
    const dz = (z - lake.z) / lake.rz;
    const d = dx * dx + dz * dz;
    if (d < 1.15) {
      const t = Math.max(0, 1 - d);
      carve += t * (lake.bed ?? -2.4);
    }
  }
  return carve;
}

function rioGrandeHeight(x, z) {
  const cx = rioCenterX(z);
  const distToRiver = Math.abs(x - cx);
  const riverCarve = Math.max(0, 1 - distToRiver / 20) * -5.0;
  const valley = Math.max(0, 1 - distToRiver / 90) * -2.2;
  const lakes = lakeCarveAt(x, z);

  let jornada = 0;
  if (x > 40 && x < 210 && z > -200 && z < 200) {
    jornada = -1.4 + Math.sin(x * 0.01) * 0.6;
  }

  const blackDx = x + 230;
  const blackG = Math.exp(-(blackDx * blackDx) / (55 * 55));
  const blackRange = blackG * (10 + 6 * Math.max(0, Math.cos((z - 80) * 0.008)));
  const westT = Math.max(0, (-x - 140) / 160);
  const westFoothills = westT * (8 + Math.sin(z * 0.02) * 3);

  const cabX = x - 115;
  const cabZ = z - 175;
  const cabG = Math.exp(-(cabX * cabX) / (28 * 28) - (cabZ * cabZ) / (70 * 70));
  const caballoMtn = cabG * 14;

  const eastMesa = Math.max(0, (x - 200) / 100) * (3 + Math.sin(z * 0.015) * 2);

  const hills =
    Math.sin(x * 0.016) * Math.cos(z * 0.014) * 3.2 +
    Math.sin(x * 0.04 + z * 0.028) * 1.6;

  const env = Math.min(1, blackG * 1.2 + Math.min(1, westT) * 0.9 + cabG * 1.1);
  const extra = env > 0.02 ? detail(x, z, 0.02, 10) * env + roughness(x, z, env, 5) : 0;
  const relief = 1.1;

  const h = hills + riverCarve + lakes + valley + jornada +
    (blackRange + westFoothills + caballoMtn) * relief + eastMesa + extra;
  return Math.max(-3.2, h);
}

// ---------------------------------------------------------------------------
// San Luis Valley (Colorado)
// ---------------------------------------------------------------------------
function slvRioX(z) {
  return -110 + Math.sin(z * 0.008) * 16 + Math.sin(z * 0.02) * 6 +
    Math.sin(z * 0.043 + 0.9) * 4.5;
}

function sangresRidgeX(z) {
  return 210 + Math.sin(z * 0.007) * 22 + Math.sin(z * 0.02) * 8;
}

// Culebra Creek: headwaters on the east wall, meanders west across the valley
// near San Luis (z~98), then curves south and joins slvRioX smoothly.
function buildCulebraPoints() {
  const pts = [];
  // Upstream: east-wall headwaters, meandering west past San Luis (z ~ 95).
  // +z is south — the creek drifts slightly south as it crosses the valley.
  for (let x = 185; x >= -50; x -= 10) {
    const t = (185 - x) / 235;
    const z = 86 + Math.sin(x * 0.055) * 7 + Math.sin(x * 0.13) * 3 + t * 16;
    pts.push({ x, z });
  }
  // Confluence: turn south and ease into slvRioX over ~36 units of +z.
  const startZ = pts[pts.length - 1].z;
  const startX = pts[pts.length - 1].x;
  const blendLen = 36;
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    const zz = startZ + blendLen * t;
    const e = t * t * (3 - 2 * t);
    const x = startX * (1 - e) + slvRioX(zz) * e;
    pts.push({ x, z: zz });
  }
  return pts;
}

export const CULEBRA_POINTS = buildCulebraPoints();

function culebraDist(x, z) {
  const p = CULEBRA_POINTS;
  let best = 1e9;
  for (let i = 1; i < p.length; i++) {
    const ax = p[i - 1].x;
    const az = p[i - 1].z;
    const bx = p[i].x;
    const bz = p[i].z;
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / l2;
    t = Math.min(1, Math.max(0, t));
    const px = ax + dx * t - x;
    const pz = az + dz * t - z;
    const d = px * px + pz * pz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function sanLuisParts(x, z) {
  const rx = sangresRidgeX(z);
  const dRidge = x - rx;
  const wall = Math.exp(-(dRidge * dRidge) / (48 * 48));
  const spine = 26 + 10 * (0.55 + 0.45 * Math.cos(z * 0.011));
  // Chain of peaks and cols along the range so it is not a uniform extruded wall.
  const along = 0.58 + 0.42 * macroRidge(rx * 0.25, z, 0.011);
  const crest = Math.exp(-(dRidge * dRidge) / (14 * 14)) *
    (5 + 4 * macroRidge(rx, z, 0.016));
  let sangres = (wall * spine + crest) * along;
  // West-face drainages: gullies running down from the crest, breaking parallel slopes.
  if (dRidge < 0) {
    const gully = macroRidge(z, dRidge * 0.35, 0.028);
    const gAmt = (1 - Math.exp(-(dRidge * dRidge) / (22 * 22))) * 0.55;
    sangres *= 1 - gAmt * (0.65 - 0.65 * gully);
    sangres *= 0.94;
  }

  const bdx = x - 175;
  const bdz = z + 155;
  const blancaG = Math.exp(-(bdx * bdx) / (70 * 70) - (bdz * bdz) / (55 * 55));
  const summit = Math.exp(-(bdx * bdx) / 1200 - (bdz * bdz) / 1000);
  const blanca = blancaG * (34 + 8 * summit + 6 * macroRidge(x, z, 0.016));
  const ellG = Math.exp(-((x - 150) * (x - 150)) / 2400 - ((z + 128) * (z + 128)) / 2000);
  const ell = ellG * 20;
  const westT = Math.max(0, (-x - 200) / 120);
  const westFoots = westT * (9 + Math.sin(z * 0.018) * 3);
  const env = Math.min(1, wall * 1.15 + blancaG * 1.35 + ellG * 1.0 + Math.min(1, westT) * 0.7);
  return { sangres, blanca, ell, westFoots, westT, env, wall, blancaG };
}

function sanLuisHeight(x, z) {
  const rio = slvRioX(z);
  const distRio = Math.abs(x - rio);
  const riverCarve = Math.max(0, 1 - distRio / 14) * -4.6;
  const creek = Math.max(0, 1 - culebraDist(x, z) / 6) * -2.4;
  const valley = 1.4 + Math.sin(x * 0.01) * Math.cos(z * 0.008) * 1.2;

  const p = sanLuisParts(x, z);
  let dunes = 0;
  const duneX = x - 100;
  const duneZ = z + 175;
  const duneGate = Math.exp(-(duneX * duneX) / 3600 - (duneZ * duneZ) / 3000);
  if (duneGate > 0.05) {
    dunes = (2.0 + 3.4 * Math.abs(Math.sin(x * 0.14) * Math.cos(z * 0.18))) * duneGate;
  }
  const lakes = lakeCarveAt(x, z);
  // Low-frequency ridged detail (visible at 256 segs / 600 world units).
  const extra = p.env > 0.03
    ? detail(x, z, 0.018, 10) * p.env * smoothstep(0.08, 0.5, p.env) + roughness(x, z, p.env, 8)
    : 0;
  const relief = 0.85;
  const h = valley + riverCarve + creek + dunes + lakes +
    (p.westFoots + p.sangres + p.blanca + p.ell + extra) * relief;
  return Math.max(-3.2, h);
}

// ---------------------------------------------------------------------------
// Fort Sill (Oklahoma)
// ---------------------------------------------------------------------------
function medicineX(z) {
  return -20 + Math.sin(z * 0.012) * 18 + Math.max(0, (-z - 40) / 8) +
    Math.sin(z * 0.05 + 0.4) * 2.8;
}

function knobG(x, z, cx, cz, rx, rz) {
  const wx = x + (vnoise(x * 0.04, z * 0.04) - 0.5) * 7;
  const wz = z + (vnoise(x * 0.04 + 9.1, z * 0.04 - 4.7) - 0.5) * 7;
  const dx = (wx - cx) / rx;
  const dz = (wz - cz) / rz;
  const d = dx * dx + dz * dz;
  if (d >= 1.6) return 0;
  return Math.exp(-d);
}

function fortSillHeight(x, z) {
  const prairie =
    Math.sin(x * 0.012) * Math.cos(z * 0.01) * 2.4 +
    Math.sin(x * 0.035 + z * 0.02) * 1.1;
  const creek = Math.max(0, 1 - Math.abs(x - medicineX(z)) / 8) * (z < 40 && z > -180 ? -3.0 : 0);
  const lakes = lakeCarveAt(x, z);

  const gs = knobG(x, z, -125, -165, 28, 22);
  const g1 = knobG(x, z, -170, -200, 22, 18);
  const g2 = knobG(x, z, -90, -210, 18, 16);
  const g3 = knobG(x, z, -200, -140, 20, 16);
  const g4 = knobG(x, z, -60, -175, 14, 12);
  const g5 = knobG(x, z, -155, -90, 16, 14);
  const knobs = gs * 26 + g1 * 16 + g2 * 14 + g3 * 13 + g4 * 10 + g5 * 11;

  const env = Math.min(1, gs + g1 + g2 + g3 + g4 + g5);
  const extra = env > 0.04 ? detail(x, z, 0.03, 9) * env + roughness(x, z, env, 6) : 0;
  const relief = 1.15;

  const h = 0.8 + prairie + creek + lakes + (knobs + extra) * relief;
  return Math.max(-3.0, h);
}


// ---------------------------------------------------------------------------
// Michigan — Straits of Mackinac
// ---------------------------------------------------------------------------
const MACKINAC_LAKES = {
  michigan: { id: 'michigan', name: 'LAKE MICHIGAN', x: -200, z: 20, rx: 200, rz: 310, bed: -1.4 },
  huron: { id: 'huron', name: 'LAKE HURON', x: 200, z: 15, rx: 200, rz: 310, bed: -1.3 },
  straits: { id: 'straits', name: 'STRAITS OF MACKINAC', x: 8, z: -8, rx: 95, rz: 38, bed: -0.8 }
};

function islandScore(x, z, isl) {
  const dx = (x - isl.x) / (isl.rx || 10);
  const dz = (z - isl.z) / (isl.rz || 10);
  return smoothstep(1.18, 0.72, Math.hypot(dx, dz));
}

export function islandList() {
  return getActiveMap()?.islands || LEVEL.islands || [];
}

export function inIsland(x, z) {
  const islands = islandList();
  for (let i = 0; i < islands.length; i++) {
    const isl = islands[i];
    const dx = (x - isl.x) / (isl.rx || 10);
    const dz = (z - isl.z) / (isl.rz || 10);
    if (dx * dx + dz * dz <= 1) return isl;
  }
  return null;
}

// 0 = open water, 1 = solid land. Smooth so shores get a bluff instead of a cliff.
// The Lower Peninsula comes to a cape at Mackinaw City; the Upper Peninsula
// has a matching cape at St. Ignace. Shores are wavy, not axis-aligned boxes.
export function landFraction(x, z) {
  if (recipeId() === 'mackinac') return mackinacLand(x, z);
  if (recipeId() === 'st-johns') {
    const c = coastX(z);
    const t = (c - x) / 10;
    // marsh/shallows soften NE of the river mouth
    return Math.max(0, Math.min(1, t));
  }
  return inWater(x, z) ? 0 : 1;
}

function mackinacLand(x0, z0) {
  const x = x0 + (vnoise(x0 * 0.035 + 3, z0 * 0.035) - 0.5) * 9 + (vnoise(x0 * 0.09, z0 * 0.09 + 5) - 0.5) * 3.5;
  const z = z0 + (vnoise(x0 * 0.035, z0 * 0.035 + 9) - 0.5) * 9 + (vnoise(x0 * 0.09 + 7, z0 * 0.09) - 0.5) * 3.5;
  let land = 0;
  const islands = islandList();
  for (let i = 0; i < islands.length; i++) {
    land = Math.max(land, islandScore(x, z, islands[i]));
  }
  const cape = 24 * Math.exp(-(((x - 10) / 34) ** 2));
  const lpNorth = 52 - cape + 5 * Math.sin(x * 0.08) + 3 * Math.sin(x * 0.19 + 0.5);
  const lpWest = -42 + 12 * Math.sin(z * 0.02) + 6 * Math.sin(z * 0.055 + 0.7);
  const south = smoothstep(lpNorth - 16, lpNorth + 9, z) * smoothstep(lpWest - 16, lpWest + 11, x);
  land = Math.max(land, south);
  const upCape = 18 * Math.exp(-(((x + 5) / 32) ** 2));
  const upSouth = -38 - upCape + 5 * Math.sin(x * 0.07 + 0.4) + 3 * Math.sin(x * 0.16);
  const upWest = -72 + 11 * Math.sin(z * 0.02) + 5 * Math.sin(z * 0.05);
  const upEast = 58 + 9 * Math.sin(z * 0.022 + 1.1) + 4 * Math.sin(z * 0.07);
  const north = smoothstep(upSouth + 16, upSouth - 9, z)
    * smoothstep(upWest - 14, upWest + 11, x)
    * smoothstep(upEast + 14, upEast - 11, x);
  land = Math.max(land, north);
  const southHead = Math.exp(-(((x - 10) / 22) ** 2) - (((z - 58) / 18) ** 2));
  const northHead = Math.exp(-(((x + 5) / 20) ** 2) - (((z + 86) / 18) ** 2));
  return Math.min(1, land + southHead * 0.7 + northHead * 0.7);
}

function mackinacHeight(x, z) {
  const land = mackinacLand(x, z);
  const isl = inIsland(x, z);
  const hills = 2.0
    + vnoise(x * 0.03, z * 0.03) * 2.1
    + vnoise(x * 0.07 + 8, z * 0.065) * 1.2
    + ridged(x, z, 0.02, 3) * 2.2 * land;
  const bluff = land * (1 - land) * 5.2;
  const islandLift = isl ? (isl.h || 5) * islandScore(x, z, isl) : 0;
  const landH = hills + bluff + islandLift + roughness(x, z, land * 0.7, 2.4);
  const waterH = -1.15 + vnoise(x * 0.02, z * 0.02) * 0.25;
  return waterH + (landH - waterH) * smoothstep(0.28, 0.72, land);
}

function mackinacLakeAt(x, z) {
  if (mackinacLand(x, z) >= 0.5) return null;
  if (x < -22) return MACKINAC_LAKES.michigan;
  if (x > 22) return MACKINAC_LAKES.huron;
  return MACKINAC_LAKES.straits;
}

// ---------------------------------------------------------------------------
// Indiana — Crane hills and forest
// ---------------------------------------------------------------------------
function craneHeight(x, z) {
  const rolls = (vnoise(x * 0.012, z * 0.012) - 0.42) * 7
    + (vnoise(x * 0.028 + 4, z * 0.025) - 0.5) * 3.4
    + (ridged(x, z, 0.018, 3) - 0.42) * 6;
  const base = Math.exp(-(((x - 10) / 145) ** 2) - (((z - 10) / 145) ** 2));
  const hoosier = Math.exp(-(((x - 40) / 125) ** 2) - (((z - 180) / 125) ** 2));
  const env = Math.min(1, base * 0.75 + hoosier * 0.9 + smoothstep(1, 9, Math.abs(rolls)));
  let h = 2.4 + rolls * 1.25 + env * 4.2 + roughness(x, z, Math.max(0.15, env), 3.6);
  const ldx = (x - 18) / 38;
  const ldz = (z - 48) / 22;
  const ld = ldx * ldx + ldz * ldz;
  if (ld < 1.2) {
    const carve = smoothstep(1.2, 0.75, ld);
    h = h * (1 - carve) + (-1.6 + 0.3 * vnoise(x * 0.05, z * 0.05)) * carve;
  } else {
    h = Math.max(1.5, h);
  }
  return h;
}

function craneEnvelope(x, z) {
  const rolls = (vnoise(x * 0.012, z * 0.012) - 0.42) * 7 + (ridged(x, z, 0.018, 3) - 0.42) * 6;
  const base = Math.exp(-(((x - 10) / 145) ** 2) - (((z - 10) / 145) ** 2));
  const hoosier = Math.exp(-(((x - 40) / 125) ** 2) - (((z - 180) / 125) ** 2));
  return Math.min(1, base * 0.55 + hoosier * 0.7 + smoothstep(3, 11, Math.abs(rolls)) * 0.8);
}

// ---------------------------------------------------------------------------
// Ohio — Dayton flats, Great Miami and Mad River
// ---------------------------------------------------------------------------
function miamiX(z) {
  return -58 + Math.sin(z * 0.018) * 8 + Math.sin(z * 0.05 + 0.6) * 3.2;
}

export const MAD_POINTS = [
  { x: 90, z: -300 }, { x: 72, z: -200 }, { x: 50, z: -110 },
  { x: 18, z: -20 }, { x: -30, z: 22 }, { x: -52, z: 40 }
];

function polyDist(points, x, z) {
  let best = 1e9;
  for (let i = 1; i < points.length; i++) {
    const ax = points[i - 1].x, az = points[i - 1].z;
    const bx = points[i].x, bz = points[i].z;
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx, pz = az + t * dz;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) best = d;
  }
  return best;
}

function madDist(x, z) {
  return polyDist(MAD_POINTS, x, z);
}

function daytonHeight(x, z) {
  const flat = 1.7 + vnoise(x * 0.02, z * 0.02) * 1.05 + vnoise(x * 0.05, z * 0.048) * 0.45;
  const farm = (vnoise(x * 0.008, z * 0.008) - 0.45) * 1.35;
  const md = Math.abs(x - miamiX(z));
  const carveM = -2.7 * Math.exp(-(md * md) / (14 * 14));
  const carveMad = -2.1 * Math.exp(-(madDist(x, z) ** 2) / (9 * 9));
  return flat + farm + carveM + carveMad + roughness(x, z, 0.22, 1.15);
}

// ---------------------------------------------------------------------------
// Washington DC — Potomac
// ---------------------------------------------------------------------------
export const POTOMAC_POINTS = [
  { x: -150, z: -300 }, { x: -118, z: -190 }, { x: -92, z: -100 },
  { x: -80, z: -40 }, { x: -62, z: 12 }, { x: -52, z: 50 },
  { x: -42, z: 88 }, { x: -22, z: 130 }, { x: 10, z: 175 },
  { x: 50, z: 225 }, { x: 95, z: 300 }
];

export const ANACOSTIA_POINTS = [
  { x: 300, z: 40 }, { x: 230, z: 60 }, { x: 160, z: 80 },
  { x: 95, z: 95 }, { x: 50, z: 108 }, { x: 15, z: 120 }
];

function potomacCenterX(z) {
  const p = POTOMAC_POINTS;
  if (z <= p[0].z) return p[0].x;
  if (z >= p[p.length - 1].z) return p[p.length - 1].x;
  for (let i = 1; i < p.length; i++) {
    if (z <= p[i].z) {
      const t = (z - p[i - 1].z) / (p[i].z - p[i - 1].z || 1);
      return p[i - 1].x + (p[i].x - p[i - 1].x) * t + Math.sin(z * 0.09) * 1.6;
    }
  }
  return p[p.length - 1].x;
}

function potomacHalfWidthAt(z) {
  return 9 + 7 * smoothstep(-100, 160, z);
}

function potomacHeight(x, z) {
  const flat = 3.2 + vnoise(x * 0.02, z * 0.02) * 1.1 + (vnoise(x * 0.06, z * 0.06) - 0.5) * 0.6;
  // gentle rises: Arlington Heights (west), Capitol Hill, Rosslyn bluff
  const arl = Math.exp(-(((x + 120) / 55) ** 2) - (((z - 40) / 90) ** 2)) * 5;
  const hill = Math.exp(-(((x - 70) / 30) ** 2) - (((z - 22) / 26) ** 2)) * 3.5;
  const rossBluff = Math.exp(-(((x + 85) / 22) ** 2) - (((z + 52) / 24) ** 2)) * 4.5;
  const dx = Math.abs(x - potomacCenterX(z));
  const hw = potomacHalfWidthAt(z);
  const carve = -3.6 * Math.exp(-(dx * dx) / ((hw * 1.5) * (hw * 1.5)));
  const ana = -2.6 * Math.exp(-(polyDist(ANACOSTIA_POINTS, x, z) ** 2) / (8 * 8));
  return flat + arl + hill + rossBluff + carve + ana;
}

// ---------------------------------------------------------------------------
// North Carolina — Blue Ridge / Hickory
// ---------------------------------------------------------------------------
export const CATAWBA_POINTS = [
  { x: -30, z: -300 }, { x: -12, z: -220 }, { x: 25, z: -140 },
  { x: 58, z: -96 }, { x: 100, z: -72 }, { x: 150, z: -50 },
  { x: 175, z: 10 }, { x: 190, z: 90 }, { x: 205, z: 190 }, { x: 215, z: 300 }
];

export const GORGE_POINTS = [
  { x: -215, z: -75 }, { x: -195, z: -48 }, { x: -185, z: -20 },
  { x: -170, z: 8 }, { x: -140, z: 28 }, { x: -105, z: 40 }
];

function catawbaCenterX(z) {
  const p = CATAWBA_POINTS;
  if (z <= p[0].z) return p[0].x;
  if (z >= p[p.length - 1].z) return p[p.length - 1].x;
  for (let i = 1; i < p.length; i++) {
    if (z <= p[i].z) {
      const t = (z - p[i - 1].z) / (p[i].z - p[i - 1].z || 1);
      return p[i - 1].x + (p[i].x - p[i - 1].x) * t + Math.sin(z * 0.07) * 2.4;
    }
  }
  return p[p.length - 1].x;
}

function blueRidgeParts(x, z) {
  // Western wall: height rises toward -x, with a jagged crest line.
  const wallX = -185 + Math.sin(z * 0.012) * 18 + Math.sin(z * 0.034) * 7;
  const dW = x - wallX;
  const wall = dW < 0 ? 1 : Math.exp(-(dW * dW) / (95 * 95));
  const crestLine = 0.55 + 0.45 * macroRidge(wallX * 0.2, z, 0.014);
  const westRise = smoothstep(-40, -290, x) * 16;
  const ridgeBand = (0.5 + 0.5 * macroRidge(x * 0.6, z, 0.022)) * Math.exp(-(dW * dW) / (150 * 150)) * 14;
  let wallH = (wall * 18 + westRise + ridgeBand) * crestLine;
  // Grandfather Mountain
  const gdx = x + 205;
  const gdz = z + 145;
  const gm = Math.exp(-(gdx * gdx) / (75 * 75) - (gdz * gdz) / (65 * 65));
  const gmSummit = Math.exp(-(gdx * gdx) / 900 - (gdz * gdz) / 800);
  const grand = gm * (32 + 10 * gmSummit + 6 * macroRidge(x, z, 0.018));
  // Brown Mountain: distinct low ridge running NE-SW
  const bdx = x + 150;
  const bdz = z - 50;
  const bu = (bdx * 0.82 - bdz * 0.57);
  const bv = (bdx * 0.57 + bdz * 0.82);
  const brown = Math.exp(-(bu * bu) / (11 * 11) - (bv * bv) / (46 * 46)) *
    (22 + 9 * macroRidge(x, z, 0.03));
  const foot = smoothstep(60, -120, x) * (5 + Math.sin(z * 0.03) * 2.4);
  const env = Math.min(1, wall * 0.9 + gm * 1.3 + brown * 0.05 + Math.min(1, foot * 0.12));
  return { wallH, grand, brown, foot, env, wall, gm };
}

function blueRidgeHeight(x, z) {
  const base = 2.4 + vnoise(x * 0.02, z * 0.02) * 1.4 + Math.sin(x * 0.012) * Math.cos(z * 0.01) * 1.6;
  const p = blueRidgeParts(x, z);
  let gorge = 0;
  const gd = polyDist(GORGE_POINTS, x, z);
  gorge = -22 * Math.exp(-(gd * gd) / (30 * 30)) * smoothstep(-300, -90, x);
  const rd = Math.abs(x - catawbaCenterX(z));
  const rcarve = Math.max(0, 1 - rd / 24) * -3.4 * smoothstep(-150, -60, x + 0 * z);
  const lakes = lakeCarveAt(x, z);
  const extra = p.env > 0.03
    ? detail(x, z, 0.018, 10) * p.env * smoothstep(0.08, 0.5, p.env) + roughness(x, z, p.env, 8)
    : 0;
  const relief = 0.85;
  const h = base + rcarve + lakes + (p.wallH + p.grand + p.brown + p.foot + gorge + extra) * relief;
  return Math.max(-3.4, h);
}

function recipeId() {
  return (getActiveMap()?.terrain?.recipe) || (LEVEL.terrain?.recipe) || 'nevada-basin';
}

// ---- Tennessee / Alabama / Florida recipes ----
const TN_RIDGES = [
  { z0: -40, slope: 0.5, w: 14, h: 18 },   // Black Oak Ridge (NE-SW)
  { z0: 40, slope: 0.5, w: 14, h: 14 }     // Pine Ridge
];
function ridgeLine(x, z, r) {
  const d = (z - r.z0 + x * r.slope * 0.0 - (-x * r.slope)) / Math.sqrt(1 + r.slope * r.slope);
  return Math.exp(-(d * d) / (r.w * r.w));
}
function smokiesEnv(x, z) {
  const t = Math.max(0, (x + z - 120) / 260);
  const wob = (vnoise(x * 0.03, z * 0.03) - 0.5) * 0.4;
  return Math.min(1, Math.max(0, t + wob * t));
}
function ridgeValleyHeight(x, z) {
  let h = 4 + (vnoise(x * 0.02, z * 0.02) - 0.5) * 3;
  for (let i = 0; i < TN_RIDGES.length; i++) {
    h += ridgeLine(x, z, TN_RIDGES[i]) * TN_RIDGES[i].h * (0.8 + 0.4 * vnoise(x * 0.05 + i * 7, z * 0.05));
  }
  const s = smokiesEnv(x, z);
  h += s * s * 42 * (0.75 + 0.5 * Math.abs(vnoise(x * 0.04, z * 0.04) * 2 - 1));
  h += (vnoise(x * 0.12, z * 0.12) - 0.5) * 1.4;
  if (inRiver(x, z)) h -= 2.5;
  return h;
}
export function inValleyFog(x, z) {
  if (recipeId() !== 'ridge-valley') return false;
  if (smokiesEnv(x, z) > 0.12) return false;
  const h = ridgeValleyHeight(x, z);
  return h < 9;
}
function huntsvilleHeight(x, z) {
  let h = 3 + (vnoise(x * 0.015, z * 0.015) - 0.5) * 2.2;
  const g = Math.exp(-(((x - 115) / 55) ** 2) - (((z + 5) / 60) ** 2));
  h += g * 28 * (0.85 + 0.3 * vnoise(x * 0.06, z * 0.06));
  const g2 = Math.exp(-(((x - 150) / 22) ** 2) - (((z - 25) / 24) ** 2));
  h += g2 * 12;
  h += (vnoise(x * 0.1, z * 0.1) - 0.5) * 0.8;
  if (inRiver(x, z)) h -= 2.5;
  return h;
}
const TNRIVER_POINTS = [
  { x: -300, z: 140 }, { x: -230, z: 110 }, { x: -150, z: 120 },
  { x: -80, z: 135 }, { x: 0, z: 160 }, { x: 100, z: 190 }, { x: 300, z: 210 }
];
const STJOHNS_POINTS = [
  { x: -30, z: 300 }, { x: -20, z: 200 }, { x: -25, z: 120 }, { x: -5, z: 60 },
  { x: 0, z: 25 }, { x: 40, z: 5 }, { x: 90, z: -15 }, { x: 140, z: -25 }, { x: 175, z: -30 }
];
const CLINCH_POINTS = [
  { x: -230, z: -120 }, { x: -170, z: -40 }, { x: -120, z: 30 },
  { x: -60, z: 70 }, { x: 0, z: 85 }, { x: 50, z: 70 }, { x: 80, z: 55 }
];
function coastX(z) {
  return 200 + Math.sin(z * 0.025) * 10 + (vnoise(z * 0.04, 3) - 0.5) * 14;
}
function stJohnsHeight(x, z) {
  const cx = coastX(z);
  let h = 1.6 + (vnoise(x * 0.02, z * 0.02) - 0.5) * 0.8;
  if (x > cx - 14) h = Math.max(-2, h - (x - (cx - 14)) * 0.18);
  if (x > cx - 8 && x < cx) h += 0.8; // dune / beach rise
  if (inRiver(x, z)) h -= 1.6;
  return h;
}
export function stormRadiusGuard() { return recipeId() === 'st-johns'; }

export function getTerrainHeight(x, z) {
  const rec = recipeId();
  if (rec === 'ridge-valley') return ridgeValleyHeight(x, z);
  if (rec === 'huntsville') return huntsvilleHeight(x, z);
  if (rec === 'st-johns') return stJohnsHeight(x, z);
  if (rec === 'rio-grande') return rioGrandeHeight(x, z);
  if (rec === 'san-luis') return sanLuisHeight(x, z);
  if (rec === 'fort-sill') return fortSillHeight(x, z);
  if (rec === 'mackinac') return mackinacHeight(x, z);
  if (rec === 'crane') return craneHeight(x, z);
  if (rec === 'dayton') return daytonHeight(x, z);
  if (rec === 'potomac') return potomacHeight(x, z);
  if (rec === 'blue-ridge') return blueRidgeHeight(x, z);
  return nevadaHeight(x, z);
}

// Central-difference surface normal (unit vector, y up).
export function terrainNormal(x, z) {
  const e = 1.0;
  const hl = getTerrainHeight(x - e, z);
  const hr = getTerrainHeight(x + e, z);
  const hd = getTerrainHeight(x, z - e);
  const hu = getTerrainHeight(x, z + e);
  const nx = hl - hr;
  const ny = 2 * e;
  const nz = hd - hu;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

// Per-recipe shading parameters for vertex coloring.
export function terrainParams() {
  const rec = recipeId();
  if (rec === 'san-luis') {
    return { snowLine: 78, forestLine: 28, forestOnKnobs: false, contour: 6, rec };
  }
  if (rec === 'fort-sill') {
    return { snowLine: 999, forestLine: 10, forestOnKnobs: true, contour: 5, rec };
  }
  if (rec === 'rio-grande') {
    return { snowLine: 999, forestLine: 16, forestOnKnobs: false, contour: 5, rec };
  }
  if (rec === 'mackinac') {
    return { snowLine: 999, forestLine: 2, forestOnKnobs: false, contour: 5, rec, pineDensity: 0.9 };
  }
  if (rec === 'crane') {
    return { snowLine: 999, forestLine: 4, forestOnKnobs: true, contour: 5, rec, pineDensity: 0.7 };
  }
  if (rec === 'dayton') {
    return { snowLine: 999, forestLine: 999, forestOnKnobs: false, contour: 4, rec, pineDensity: 0.08 };
  }
  if (rec === 'potomac') {
    return { snowLine: 999, forestLine: 999, forestOnKnobs: false, contour: 4, rec, pineDensity: 0.04 };
  }
  if (rec === 'blue-ridge') {
    return { snowLine: 92, forestLine: 18, forestOnKnobs: false, contour: 6, rec, pineDensity: 0.8 };
  }
  if (rec === 'ridge-valley') {
    return { snowLine: 999, forestLine: 6, forestOnKnobs: true, contour: 6, rec, pineDensity: 0.85 };
  }
  if (rec === 'huntsville') {
    return { snowLine: 999, forestLine: 12, forestOnKnobs: false, contour: 5, rec, pineDensity: 0.25 };
  }
  if (rec === 'st-johns') {
    return { snowLine: 999, forestLine: 999, forestOnKnobs: false, contour: 3, rec, pineDensity: 0.15 };
  }
  return { snowLine: 999, forestLine: 999, forestOnKnobs: false, contour: 5, rec };
}

// 0..1 mountain/hill mask used to scale hillshade contrast and skip valley noise.
export function mountainEnvelope(x, z) {
  const rec = recipeId();
  if (rec === 'san-luis') return sanLuisParts(x, z).env;
  if (rec === 'fort-sill') {
    const gs = knobG(x, z, -125, -165, 28, 22);
    const g1 = knobG(x, z, -170, -200, 22, 18);
    const g2 = knobG(x, z, -90, -210, 18, 16);
    const g3 = knobG(x, z, -200, -140, 20, 16);
    const g4 = knobG(x, z, -60, -175, 14, 12);
    const g5 = knobG(x, z, -155, -90, 16, 14);
    return Math.min(1, gs + g1 + g2 + g3 + g4 + g5);
  }
  if (rec === 'rio-grande') {
    const blackG = Math.exp(-((x + 230) * (x + 230)) / (55 * 55));
    const westT = Math.max(0, (-x - 140) / 160);
    const cabG = Math.exp(-(((x - 115) / 28) ** 2) - (((z - 175) / 70) ** 2));
    return Math.min(1, blackG * 1.2 + Math.min(1, westT) * 0.9 + cabG * 1.1);
  }
  if (rec === 'mackinac') return mackinacLand(x, z) * 0.45;
  if (rec === 'crane') return craneEnvelope(x, z);
  if (rec === 'dayton') return 0.12;
  if (rec === 'potomac') return 0.1;
  if (rec === 'blue-ridge') return blueRidgeParts(x, z).env;
  if (rec === 'ridge-valley') {
    let e = smokiesEnv(x, z);
    for (let i = 0; i < TN_RIDGES.length; i++) e = Math.max(e, ridgeLine(x, z, TN_RIDGES[i]) * 0.8);
    return Math.min(1, e);
  }
  if (rec === 'huntsville') {
    return Math.min(1, Math.exp(-(((x - 115) / 34) ** 2) - (((z + 5) / 40) ** 2)) * 1.1);
  }
  if (rec === 'st-johns') return 0.05;
  const riverCenter = nevadaRiverX(z);
  const distToRiver = Math.abs(x - riverCenter);
  const hills =
    Math.sin(x * 0.018) * Math.cos(z * 0.018) * 7.5 +
    Math.sin(x * 0.045 + z * 0.03) * 2.5;
  return smoothstep(6, 26, distToRiver) * smoothstep(-2, 5, hills);
}

// Walk a coarse grid for the local maximum near (x, z).
export function snapToPeak(x, z, radius = 24) {
  const step = 4;
  let bx = x;
  let bz = z;
  let bh = getTerrainHeight(x, z);
  for (let dx = -radius; dx <= radius; dx += step) {
    for (let dz = -radius; dz <= radius; dz += step) {
      if (dx * dx + dz * dz > radius * radius) continue;
      const h = getTerrainHeight(x + dx, z + dz);
      if (h > bh) {
        bh = h;
        bx = x + dx;
        bz = z + dz;
      }
    }
  }
  return { x: bx, z: bz, h: bh };
}

// ---------------------------------------------------------------------------
// Rivers
// ---------------------------------------------------------------------------
export function riverCenterX(z, which) {
  const rec = recipeId();
  if (which === 'culebra') return null;
  if (rec === 'rio-grande') return rioCenterX(z);
  if (rec === 'san-luis') return slvRioX(z);
  if (rec === 'fort-sill') return medicineX(z);
  if (rec === 'dayton') return miamiX(z);
  if (rec === 'potomac') return potomacCenterX(z);
  if (rec === 'blue-ridge') return catawbaCenterX(z);
  if (rec === 'mackinac' || rec === 'crane') return 10000;
  if (rec === 'ridge-valley' || rec === 'huntsville' || rec === 'st-johns') return 10000;
  return nevadaRiverX(z);
}

// Visual half-width (world units). Tapers toward headwaters (north / -z end).
export function riverHalfWidth(which, z = 0) {
  if (which === 'culebra') return 1.3;
  const rec = recipeId();
  let mouth = 4.0;
  let head = 1.8;
  if (rec === 'fort-sill') { mouth = 1.5; head = 0.9; }
  else if (rec === 'nevada-basin') { mouth = 3.4; head = 2.2; }
  else if (rec === 'san-luis') { mouth = 3.8; head = 2.2; }
  else if (rec === 'dayton') { mouth = 3.2; head = 2.0; }
  else if (rec === 'potomac') { mouth = 6.5; head = 3.6; }
  else if (rec === 'blue-ridge') { mouth = 3.4; head = 1.8; }
  else if (rec === 'mackinac' || rec === 'crane') { mouth = 0.4; head = 0.4; }
  else if (rec === 'ridge-valley') { mouth = 3.6; head = 3.6; }
  else if (rec === 'huntsville') { mouth = 6; head = 6; }
  else if (rec === 'st-johns') { mouth = 6.5; head = 6.5; }
  const t = smoothstep(-300, 300, z);
  return head + (mouth - head) * t;
}

export function riverWidth(which) {
  if (which === 'culebra') return 2.6;
  return riverHalfWidth('main', 0) * 2;
}

export function watercourses() {
  const rec = recipeId();
  if (rec === 'san-luis') {
    return [{
      id: 'riogrande', name: 'RIO GRANDE',
      halfWidth: z => riverHalfWidth('main', z), centerX: slvRioX
    }];
  }
  if (rec === 'dayton') {
    return [{
      id: 'miami', name: 'GREAT MIAMI RIVER',
      halfWidth: z => riverHalfWidth('main', z), centerX: miamiX
    }];
  }
  if (rec === 'potomac') {
    return [{
      id: 'potomac', name: 'POTOMAC RIVER',
      halfWidth: z => riverHalfWidth('main', z), centerX: potomacCenterX
    }];
  }
  if (rec === 'blue-ridge') {
    return [{
      id: 'catawba', name: 'CATAWBA RIVER',
      halfWidth: z => riverHalfWidth('main', z), centerX: catawbaCenterX
    }];
  }
  if (rec === 'mackinac' || rec === 'crane') return [];
  if (rec === 'ridge-valley' || rec === 'huntsville' || rec === 'st-johns') return [];
  const cx = rec === 'rio-grande' ? rioCenterX : rec === 'fort-sill' ? medicineX : nevadaRiverX;
  const name = rec === 'rio-grande' ? 'RIO GRANDE' : rec === 'fort-sill' ? 'MEDICINE CREEK' : 'RIVER';
  return [{
    id: 'main', name,
    halfWidth: z => riverHalfWidth('main', z), centerX: cx
  }];
}

export function inRiver(x, z) {
  const rec = recipeId();
  if (rec === 'mackinac' || rec === 'crane') return false;
  if (rec === 'ridge-valley') return polyDist(CLINCH_POINTS, x, z) < 3.6;
  if (rec === 'huntsville') return polyDist(TNRIVER_POINTS, x, z) < 6;
  if (rec === 'st-johns') return polyDist(STJOHNS_POINTS, x, z) < 6 + Math.max(0, (x - 120) * 0.04);
  if (rec === 'dayton') {
    if (Math.abs(x - miamiX(z)) < riverHalfWidth('main', z)) return true;
    return madDist(x, z) < 2.2;
  }
  if (rec === 'potomac') {
    if (Math.abs(x - potomacCenterX(z)) < riverHalfWidth('main', z)) return true;
    return polyDist(ANACOSTIA_POINTS, x, z) < 2.6;
  }
  if (rec === 'blue-ridge') {
    return Math.abs(x - catawbaCenterX(z)) < riverHalfWidth('main', z) && x > -60;
  }
  if (rec === 'san-luis') {
    if (Math.abs(x - slvRioX(z)) < riverHalfWidth('main', z)) return true;
    return culebraDist(x, z) < riverHalfWidth('culebra', z);
  }
  if (rec === 'fort-sill') {
    return Math.abs(x - medicineX(z)) < riverHalfWidth('main', z) && z < 40 && z > -180;
  }
  return Math.abs(x - riverCenterX(z)) < riverHalfWidth('main', z);
}

export function inLake(x, z) {
  if (inIsland(x, z)) return null;
  if (recipeId() === 'mackinac') return mackinacLakeAt(x, z);
  if (recipeId() === 'st-johns' && landFraction(x, z) < 0.45) {
    return { id: 'atlantic', name: 'ATLANTIC', x, z, rx: 1, rz: 1, bed: -2.2 };
  }
  const lakes = LEVEL.lakes || [];
  for (let i = 0; i < lakes.length; i++) {
    const lake = lakes[i];
    const dx = (x - lake.x) / lake.rx;
    const dz = (z - lake.z) / lake.rz;
    if (dx * dx + dz * dz <= 1) return lake;
  }
  return null;
}

export function waterSurfaceAt(x, z) {
  const lake = inLake(x, z);
  if (lake) return (lake.bed ?? -6) + 2.2;
  if (inRiver(x, z)) return getTerrainHeight(x, z) + 1.8;
  return getTerrainHeight(x, z);
}

export function waterHide(bx, by, bz, fog) {
  if (fog && LEVEL.valleyFog && inValleyFog(bx, bz) && by < getTerrainHeight(bx, bz) + 6) return 0.9;
  if (recipeId() === 'st-johns' && landFraction(bx, bz) < 0.2 && by < 3) return 0.92;
  const lake = inLake(bx, bz);
  if (!lake) return 0;
  const wy = (lake.bed ?? -6) + 2.2;
  let o = 0;
  if (by < wy + 1.2) o = 0.92;
  if (fog) o = Math.max(o, 0.88);
  return o;
}

export function inWater(x, z) {
  return inRiver(x, z) || !!inLake(x, z);
}

export function inSpecialZone(x, z, pred) {
  const zones = LEVEL.specialZones || [];
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    const dx = x - zone.x;
    const dz = z - zone.z;
    if (dx * dx + dz * dz <= zone.radius * zone.radius) {
      if (!pred || pred(zone)) return zone;
    }
  }
  return null;
}

export function inSafeEngage(x, z) {
  return !!inSpecialZone(x, z, (zone) => zone.safeEngage);
}

export function inSand(x, z) {
  const fields = LEVEL.sandFields || [];
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    const dx = (x - f.x) / f.rx;
    const dz = (z - f.z) / f.rz;
    if (dx * dx + dz * dz <= 1) return f;
  }
  return null;
}

// 0..1 occlusion along a 3D segment caused by the heightfield (ridges block FLIR).
export function terrainOcclusion(ax, ay, az, bx, by, bz, steps = 20) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1.5) return 0;
  const n = steps;
  let blocked = 0;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = ax + dx * t;
    const y = ay + dy * t;
    const z = az + dz * t;
    const pen = getTerrainHeight(x, z) + 1.0 - y;
    if (pen > 0) blocked += Math.min(1, pen / 5);
  }
  return blocked > 0 ? Math.min(1, blocked / 2) : 0;
}

export function lineOfSightClear(ax, ay, az, bx, by, bz) {
  return terrainOcclusion(ax, ay, az, bx, by, bz) < 0.2;
}
