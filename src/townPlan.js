// lots, a motel / gas station / small casino on the main drag, water tower, lamp spots).
// Pure data, no Three.js: world3d + desertScenery build the 3D town from it and the
// minimap draws the same footprint, so both views match. Parody business names only.

import { LEVEL } from './config.js';
import { riverCenterX } from './terrain.js';

export function seededRand(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const BU = 8.5;          // block length along the main street
const BV = 6.5;          // block depth across it
const ST_HALF = 0.35;    // side street half width
const MAIN_HALF = 1.1;   // highway half width + verge

const MOTELS = ['WEATHER BALLOON MOTEL', 'MOTEL HALF-LIFE', 'NOTHING TO SEE INN', 'THE DENIAL LODGE'];
const GAS = ['SWAMP GAS', 'GLOW-N-GO', 'LAST GAS (PROBABLY)', 'FUMES & SUNDRIES'];
const CASINOS = ['LUCKY NEUTRINO', 'THE REDACTED ROOM', 'SILVER SAUCER SLOTS'];

function segDist(px, pz, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / l2)) : 0;
  return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
}

// True when (x, z) is at least `pad` clear of every road edge.
function roadClear(x, z, pad) {
  const p = { x, z };
  for (const road of LEVEL.roads || []) {
    const pts = road.points || [];
    const need = (road.width || 1) / 2 + pad;
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1].x - x, bx = pts[i].x - x;
      if ((ax > 60 && bx > 60) || (ax < -60 && bx < -60)) continue; // cheap reject
      if (segDist(p.x, p.z, pts[i - 1], pts[i]) < need) return false;
    }
  }
  return true;
}

const wet = (x, z) => Math.abs(x - riverCenterX(z)) < 9;

const cache = new WeakMap();

// -> plan for a town zone (null for homesteads). Cached per zone object.
export function getTownPlan(zone) {
  if (!zone || zone.kind !== 'town') return null;
  let plan = cache.get(zone);
  if (!plan) {
    plan = makePlan(zone);
    cache.set(zone, plan);
  }
  return plan;
}

function makePlan(zone) {
  const rand = seededRand(hashStr('q3town:' + zone.id));
  // Sign names rotate by town order so neighbours never share one.
  const pickIdx = Math.max(0, (LEVEL.populatedZones || []).filter(z => z.kind === 'town').indexOf(zone));
  const ms = zone.mainStreet;
  let dx = 1;
  let dz = 0;
  if (ms && ms.from && ms.to) { dx = ms.to.x - ms.from.x; dz = ms.to.z - ms.from.z; }
  const dl = Math.hypot(dx, dz) || 1;
  const ux = dx / dl, uz = dz / dl;      // along the main street
  const vx = -uz, vz = ux;               // across it
  const ang = Math.atan2(uz, ux);
  const rot = -ang;                      // Three.js Y rotation that lines a box up with the street
  const R = zone.radius * 0.62;
  const toWorld = (u, v) => ({ x: zone.x + ux * u + vx * v, z: zone.z + uz * u + vz * v });
  const J = Math.max(1, Math.floor((R - 4) / BV));
  const I = Math.max(1, Math.floor((R - 4) / BU));

  const streets = [];
  const buildings = [];
  const specials = [];
  const lamps = [];

  // --- streets ---------------------------------------------------------------
  for (let j = -J; j <= J; j++) {
    const v = j * BV;
    const hl = j === 0 ? R * 1.05 : Math.sqrt(Math.max(1, R * R - v * v));
    const a = toWorld(-hl, v), b = toWorld(hl, v);
    if (j !== 0 && (wet(a.x, a.z) || wet(b.x, b.z))) continue;
    streets.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, main: j === 0, j, hl });
  }
  for (let i = -I; i <= I; i++) {
    const u = i * BU;
    const hl = Math.sqrt(Math.max(1, R * R - u * u));
    const a = toWorld(u, -hl), b = toWorld(u, hl);
    if (wet(a.x, a.z) || wet(b.x, b.z)) continue;
    streets.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, main: false, i, hl });
  }

  // --- water tower at the edge of the grid -------------------------------------
  let tower = null;
  {
    const su = rand() < 0.5 ? -1 : 1;
    const sv = rand() < 0.5 ? -1 : 1;
    for (const [a, b] of [[su, sv], [-su, sv], [su, -sv], [-su, -sv]]) {
      const p = toWorld(a * BU * 0.5, b * (J + 0.5) * BV);
      if (wet(p.x, p.z) || !roadClear(p.x, p.z, 2.2)) continue;
      tower = p;
      break;
    }
  }

  // --- main-street specials: each takes a whole block cell on one side -----------
  const reserved = new Map(); // 'm:side' -> type
  {
    const cands = [];
    for (let m = -I - 1; m <= I; m++) {
      for (const s of [1, -1]) {
        const uc = (m + 0.5) * BU;
        if (Math.hypot(uc, 3) > R * 0.86) continue;
        let ok = true;
        for (const du of [-2.8, 0, 2.8]) {
          for (const dv of [2.0, 3.6]) {
            const p = toWorld(uc + du, s * dv);
            if (wet(p.x, p.z) || !roadClear(p.x, p.z, 0.9)) ok = false;
          }
        }
        if (ok) cands.push({ m, s, uc, key: rand() });
      }
    }
    cands.sort((a, b) => a.key - b.key);
    const want = ['motel', 'gas'];
    if ((zone.pop || 0) >= 1000) want.push('casino');
    const add = (u, v, w, d, h, kind) => {
      const p = toWorld(u, v);
      buildings.push({ x: p.x, z: p.z, rot, w, d, h, lit: 0.02, kind, roof: 'flat', tone: kind === 'casino' ? [0.02, 0.2, 0.2] : [0.09, 0.1, 0.27] });
    };
    want.forEach((type, n) => {
      const c = cands[n];
      if (!c) return;
      reserved.set(c.m + ':' + c.s, type);
      const { uc, s } = c;
      let name;
      if (type === 'motel') {
        name = MOTELS[pickIdx % MOTELS.length];
        add(uc + 0.3, s * 2.95, 5.6, 1.2, 0.95, 'motel');   // room strip
        add(uc - 2.9, s * 2.2, 1.2, 1.4, 1.25, 'motel');    // office
      } else if (type === 'gas') {
        name = GAS[pickIdx % GAS.length];
        add(uc, s * 3.2, 1.7, 1.1, 0.95, 'gas');            // kiosk behind the canopy
      } else {
        name = CASINOS[pickIdx % CASINOS.length];
        add(uc, s * 3.0, 5.0, 2.6, 1.9, 'casino');
      }
      const p = toWorld(uc, s * 2.6);
      specials.push({ type, name, u: uc, s, x: p.x, z: p.z });
    });
  }

  // --- lots ------------------------------------------------------------------
  const lotW = (BU - 1.5) / 3;
  for (let k = -J - 1; k <= J; k++) {
    for (let m = -I - 1; m <= I; m++) {
      const u0 = m * BU;
      for (let face = 0; face < 2; face++) {
        const jv = face === 0 ? k : k + 1;        // street this row faces
        if (jv < -J || jv > J) continue;
        const side = face === 0 ? 1 : -1;         // from that street into the strip
        const onMain = jv === 0;
        const cellSide = k === 0 ? 1 : k === -1 ? -1 : 0;
        if (cellSide && reserved.has(m + ':' + cellSide)) continue; // special owns the whole cell
        const sv = jv * BV;
        for (let n = 0; n < 3; n++) {
          const r1 = rand(), r2 = rand(), r3 = rand(), r4 = rand(), r5 = rand(), r6 = rand();
          const uc = u0 + 0.75 + lotW * (n + 0.5);
          const far = Math.hypot(uc, sv + side * 2) / R;
          let kind, w, d, h, roof, tone, brot = rot + (r6 - 0.5) * 0.06;
          if (onMain) {
            kind = 'shop';
            w = lotW * (0.72 + 0.22 * r1); d = 1.25 + 0.45 * r2; h = 1.0 + 0.7 * r3;
            roof = 'flat'; tone = [0.07, 0.12, 0.2 + 0.1 * r4];
          } else if (far > 0.66 && r5 < 0.55) {
            kind = 'trailer';                      // mobile homes cluster at the edge of town
            w = 2.0 + 0.3 * r1; d = 0.72; h = 0.72;
            roof = 'flat'; tone = [0.1, 0.04, 0.3 + 0.08 * r4]; brot += Math.PI / 2;
          } else {
            kind = 'house';
            w = lotW * (0.58 + 0.26 * r1); d = 1.25 + 0.55 * r2; h = 0.82 + 0.4 * r3;
            roof = r5 < 0.72 ? 'pitched' : 'flat'; tone = [0.06 + 0.04 * r4, 0.14, 0.2 + 0.1 * r4];
          }
          const depth = kind === 'trailer' ? w : d; // extent across the lot
          const vc = sv + side * ((onMain ? MAIN_HALF : ST_HALF) + 0.4 + 0.3 * r2 + depth / 2);
          const dist = Math.hypot(uc, vc);
          if (dist > R - 0.8) continue;
          if (r6 > 0.94 - 0.5 * (dist / R) * (dist / R)) continue; // thins out toward the edge
          const p = toWorld(uc, vc);
          if (wet(p.x, p.z)) continue;
          if (!roadClear(p.x, p.z, depth * 0.5 + 0.15)) continue;
          if (tower && Math.hypot(p.x - tower.x, p.z - tower.z) < 2.8) continue;
          buildings.push({ x: p.x, z: p.z, rot: brot, w, d, h, lit: r3, kind, roof, tone });
        }
      }
    }
  }

  // --- street lights -----------------------------------------------------------
  {
    const mainRoad = ms && (LEVEL.roads || []).find(r => r.id === ms.roadId);
    const push = (u, v) => {
      const p = toWorld(u, v);
      if (!wet(p.x, p.z) && roadClear(p.x, p.z, 0.3)) lamps.push(p);
    };
    if (!(mainRoad && mainRoad.lamps)) {
      let s = 1;
      for (let u = -R; u <= R; u += 4.2) { push(u, s * 1.3); s = -s; }
    }
    for (const st of streets) {
      if (st.main) continue;
      if (st.i === 0) {
        for (let v = -st.hl + 2; v <= st.hl - 2; v += 5) if (Math.abs(v) > 2.5) push(0.62, v);
      } else if (st.j === 1 || st.j === -1) {
        for (let u = -st.hl + 2; u <= st.hl - 2; u += 6.5) push(u, st.j * BV + 0.62);
      }
    }
  }

  const eu = Math.min(R, (I + 1) * BU);
  const ev = Math.min(R, (J + 1) * BV);
  const footprint = [toWorld(-eu, -ev), toWorld(eu, -ev), toWorld(eu, ev), toWorld(-eu, ev)];

  return { zone, R, ang, rot, ux, uz, vx, vz, toWorld, streets, buildings, specials, lamps, tower, footprint };
}
