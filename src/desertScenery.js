// Everything is procedural and instanced: sagebrush/creosote, Joshua trees in the south,
// bajada rocks, power-line corridors, ranch corrals + troughs, water towers, a radio mast
// with a blinking red light, pitched roofs, motel / gas / casino signs, TV-flicker windows
// and slow ambient cars on town streets. Seeded, so the map looks the same every load.
// ~11 draw calls in total; per frame only the car matrices and (at 10 Hz) light colours change.

import * as THREE from 'three';
import { LEVEL } from './config.js';
import { getTerrainHeight, riverCenterX, mountainEnvelope, snapToPeak, vnoise } from './terrain.js';
import { getTownPlan, seededRand, hashStr } from './townPlan.js';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const CAR_BODY = new THREE.Vector3(0.95, 0.3, 0.42);
const CAR_HEAD = new THREE.Vector3(0.12, 0.15, 0.42);
const CAR_TAIL = new THREE.Vector3(0.08, 0.11, 0.4);
const CAR_POOL = new THREE.Vector3(1.5, 0.02, 0.5);

let S = null;       // live scenery state (null on other maps)
let signCache = null;

const frac = x => x - Math.floor(x);
const smooth01 = x => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };

function segDist(px, pz, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / l2)) : 0;
  return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
}

// Distance to the nearest road centreline, and that point.
function nearestRoadPoint(x, z) {
  let best = Infinity;
  let bx = x;
  let bz = z;
  for (const road of LEVEL.roads || []) {
    const pts = road.points || [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dx = b.x - a.x, dz = b.z - a.z;
      const l2 = dx * dx + dz * dz;
      const t = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
      const px = a.x + dx * t, pz = a.z + dz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best) { best = d; bx = px; bz = pz; }
    }
  }
  return { d: best, x: bx, z: bz };
}
function roadDist(x, z) {
  let best = Infinity;
  for (const road of LEVEL.roads || []) {
    const pts = road.points || [];
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1].x - x, bx = pts[i].x - x;
      if ((ax > 40 && bx > 40) || (ax < -40 && bx < -40)) continue;
      const d = segDist(x, z, pts[i - 1], pts[i]);
      if (d < best) best = d;
    }
  }
  return best;
}

const nearRiver = (x, z, d) => Math.abs(x - riverCenterX(z)) < d;
const kept = (x, z, keepouts) => keepouts.some(k => Math.hypot(x - k.x, z - k.z) < k.r);

// Radio mast site: first candidate hilltop clear of towns, roads and the river.
function mastSite(keepouts) {
  const zones = LEVEL.populatedZones || [];
  const cands = [[100, 20], [-140, 95], [0, -205], [-25, 232], [170, 60]];
  for (const [mx, mz] of cands) {
    const pk = snapToPeak(mx, mz, 26);
    if (pk.h < 3) continue;
    if (zones.some(zn => Math.hypot(pk.x - zn.x, pk.z - zn.z) < zn.radius + 14)) continue;
    if (roadDist(pk.x, pk.z) < 10 || kept(pk.x, pk.z, keepouts) || nearRiver(pk.x, pk.z, 20)) continue;
    return { x: pk.x, z: pk.z };
  }
  return null;
}

// Visual-only dirt two-tracks: homesteads that sit off the road network, and the mast.
// -> [[{x, z}, ...], ...]  (world3d drapes them as wheel ruts)
export function desertTracks(keepouts = []) {
  const out = [];
  const link = (x, z, seed) => {
    const hit = nearestRoadPoint(x, z);
    if (hit.d < 4 || hit.d > 150) return;
    const r = seededRand(hashStr('q3track:' + seed));
    const amp = Math.min(4, hit.d * 0.08) * (r() < 0.5 ? -1 : 1);
    const ph = r() * TAU;
    const dx = hit.x - x, dz = hit.z - z;
    const nx = -dz / hit.d, nz = dx / hit.d;
    const n = Math.max(2, Math.ceil(hit.d / 3));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off = Math.sin(t * Math.PI) * amp * Math.sin(t * 5 + ph);
      const px = x + dx * t + nx * off, pz = z + dz * t + nz * off;
      if (nearRiver(px, pz, 6)) return; // no fords
      pts.push({ x: px, z: pz });
    }
    out.push(pts);
  };
  for (const zn of LEVEL.populatedZones || []) {
    if (zn.kind !== 'town') link(zn.x, zn.z, zn.id);
  }
  const mast = mastSite(keepouts);
  if (mast) link(mast.x, mast.z, 'mast');
  return out;
}

// Concatenate transformed geometries (position + normal only).
function mergeGeos(parts) {
  const list = parts.map(g => (g.index ? g.toNonIndexed() : g));
  let n = 0;
  for (const g of list) n += g.attributes.position.array.length;
  const pos = new Float32Array(n);
  const nor = new Float32Array(n);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o);
    nor.set(g.attributes.normal.array, o);
    o += g.attributes.position.array.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  for (const g of list) g.dispose();
  for (const g of parts) g.dispose();
  return out;
}

function joshuaGeometry() {
  const parts = [];
  const limb = (r, h, y, tilt, yaw) => {
    const g = new THREE.CylinderGeometry(r * 0.8, r, h, 5);
    g.translate(0, h / 2, 0);
    g.rotateZ(tilt);
    g.rotateY(yaw);
    g.translate(0, y, 0);
    parts.push(g);
  };
  const tuft = (x, y, z, r) => {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1, 0.8, 1);
    g.translate(x, y, z);
    parts.push(g);
  };
  limb(0.11, 1.3, 0, 0, 0);
  limb(0.08, 0.85, 1.1, -0.75, 0);
  limb(0.08, 0.75, 0.9, 0.8, 1.9);
  tuft(0, 1.45, 0, 0.3);
  tuft(0.58, 1.72, 0, 0.27);
  tuft(0.17, 1.42, 0.51, 0.26);
  return mergeGeos(parts);
}

// Unit gable roof: ridge along local x, base 1 x 1 at y = 0, ridge at y = 1.
function roofGeometry() {
  const v = [
    -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0,
    -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,
    0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0,
    0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,
    0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0,
    -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

// items: [x, y, z, sx, sy, sz, rotY, hex]
function instanced(geo, mat, items) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    _q.setFromAxisAngle(UP, it[6]);
    mesh.setMatrixAt(i, _m.compose(_p.set(it[0], it[1], it[2]), _q, _s.set(it[3], it[4], it[5])));
    mesh.setColorAt(i, _c.setHex(it[7]));
  }
  mesh.count = items.length;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

// One canvas atlas for every sign (2 x 8 cells of 256 x 64). Parody names only.
function signAtlas(signs) {
  const key = signs.map(s => s.type + ':' + s.text).join('|');
  if (signCache && signCache.key === key) return signCache.tex;
  if (signCache) signCache.tex.dispose();
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#050607';
  g.fillRect(0, 0, 512, 512);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  signs.forEach((s, cell) => {
    if (cell >= 16) return;
    const cx = (cell % 2) * 256;
    const cy = Math.floor(cell / 2) * 64;
    const col = s.type === 'motel' ? '#ff5aa8' : s.type === 'gas' ? '#7dffb0' : '#ffd24a';
    g.strokeStyle = col;
    g.lineWidth = 3;
    g.strokeRect(cx + 5, cy + 5, 246, 54);
    let fs = 30;
    g.font = `bold ${fs}px Arial, Helvetica, sans-serif`;
    const tw = g.measureText(s.text).width;
    if (tw > 224) {
      fs = Math.max(11, Math.floor((fs * 224) / tw));
      g.font = `bold ${fs}px Arial, Helvetica, sans-serif`;
    }
    g.shadowColor = col;
    g.shadowBlur = 7;
    g.fillStyle = col;
    g.fillText(s.text, cx + 128, cy + 33);
    g.shadowBlur = 0;
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  signCache = { key, tex };
  return tex;
}

export function clearDesertScenery() {
  S = null;
}

// ctx: { group, glowSprite, roadY(x, z), buildings: [{x, z, rot, w, d, h, lit, kind, roof, baseY}], keepouts: [{x, z, r}] }
export function buildDesertScenery(ctx) {
  const { group, glowSprite, roadY, buildings = [], keepouts = [] } = ctx;
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const zones = LEVEL.populatedZones || [];
  const plans = zones.map(getTownPlan).filter(Boolean);
  const inZone = (x, z, kT, kH) => zones.some(zn => Math.hypot(x - zn.x, z - zn.z) < zn.radius * (zn.kind === 'town' ? kT : kH));
  const open = (x, z) => !nearRiver(x, z, 7) && !kept(x, z, keepouts);
  const ground = (x, z) => getTerrainHeight(x, z);

  const boxes = [];   // generic props (unit box, origin at its base)
  const cyls = [];    // tanks
  const roofs = [];
  const fx = [];      // emissive bits: { x, y, z, sx, sy, sz, rot, hex, mode, ph, seq, gate }
  const wires = [];   // line segment vertices
  const signs = [];   // { x, y, z, rx, rz, w, h, text, type }
  const box = (x, y, z, sx, sy, sz, rot, hex) => boxes.push([x, y, z, sx, sy, sz, rot, hex]);
  const light = (x, y, z, sx, sy, sz, rot, hex, mode = 0, ph = 0, seq = 0, gate = 0) =>
    fx.push({ x, y, z, sx, sy, sz, rot, hex, mode, ph, seq, gate, k: -1 });

  // --- sagebrush / creosote ----------------------------------------------------
  const BR = touch ? 1500 : 2600;
  const brushGeo = new THREE.IcosahedronGeometry(0.5, 0);
  brushGeo.scale(1, 0.55, 1);
  brushGeo.translate(0, 0.2, 0);
  const brush = new THREE.InstancedMesh(brushGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), BR);
  {
    const rand = seededRand(0x51a6eb);
    let n = 0;
    for (let tries = 0; tries < BR * 8 && n < BR; tries++) {
      const x = (rand() * 2 - 1) * 264;
      const z = (rand() * 2 - 1) * 264;
      const r1 = rand(), r2 = rand(), r3 = rand();
      const h = ground(x, z);
      const playa = h < -2.1; // alkali flats stay nearly bare
      const dens = playa ? 0.1 + 0.12 * vnoise(x * 0.03 + 9, z * 0.03 - 4) : 0.4 + 0.6 * vnoise(x * 0.03 + 9, z * 0.03 - 4);
      if (r1 > dens || h > 20) continue;
      if (!open(x, z) || inZone(x, z, 0.64, 0.3)) continue;
      if (roadDist(x, z) < 1.7) continue;
      const sc = 0.55 + r2 * 0.75;
      _q.setFromAxisAngle(UP, r3 * TAU);
      brush.setMatrixAt(n, _m.compose(_p.set(x, h - 0.05, z), _q, _s.set(sc, sc * (0.7 + r3 * 0.6), sc)));
      if (r2 < 0.3) _c.setHSL(0.2, 0.22, 0.04 + r3 * 0.025); // creosote
      else _c.setHSL(0.24, 0.1, 0.06 + r3 * 0.045);           // sagebrush
      brush.setColorAt(n, _c);
      n++;
    }
    brush.count = n;
    brush.instanceMatrix.needsUpdate = true;
    if (brush.instanceColor) brush.instanceColor.needsUpdate = true;
  }

  // --- Joshua trees, south half only ---------------------------------------------
  const JT = touch ? 90 : 150;
  const joshua = new THREE.InstancedMesh(joshuaGeometry(), new THREE.MeshLambertMaterial({ color: 0x1a2218 }), JT);
  {
    const rand = seededRand(0x70511a);
    let n = 0;
    for (let tries = 0; tries < JT * 30 && n < JT; tries++) {
      const x = (rand() * 2 - 1) * 262;
      const z = 60 + rand() * 204;
      const r1 = rand(), r2 = rand(), r3 = rand();
      if (r1 > smooth01((z - 60) / 140)) continue;
      const h = ground(x, z);
      if (h < -1.5 || h > 12) continue;
      if (!open(x, z) || nearRiver(x, z, 12) || inZone(x, z, 0.7, 0.45)) continue;
      if (roadDist(x, z) < 2) continue;
      const sc = 0.9 + r2 * 0.8;
      _q.setFromAxisAngle(UP, r3 * TAU);
      joshua.setMatrixAt(n++, _m.compose(_p.set(x, h - 0.05, z), _q, _s.set(sc, sc * (0.85 + r3 * 0.3), sc)));
    }
    joshua.count = n;
    joshua.instanceMatrix.needsUpdate = true;
  }

  // --- rocks on the bajada fans at mountain feet -----------------------------------
  const RK = touch ? 260 : 420;
  const rockGeo = new THREE.DodecahedronGeometry(0.5, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), RK);
  {
    const rand = seededRand(0x0b47ad);
    let n = 0;
    for (let tries = 0; tries < RK * 40 && n < RK; tries++) {
      const x = (rand() * 2 - 1) * 264;
      const z = (rand() * 2 - 1) * 264;
      const r1 = rand(), r2 = rand(), r3 = rand();
      const env = mountainEnvelope(x, z);
      if (env < 0.04 || env > 0.34) continue;
      if (nearRiver(x, z, 28) || vnoise(x * 0.05 + 3, z * 0.05 + 17) < 0.42) continue;
      if (kept(x, z, keepouts) || inZone(x, z, 0.7, 0.5) || roadDist(x, z) < 2) continue;
      const sc = 0.35 + r1 * r1 * 1.3;
      _q.setFromEuler(_e.set(r2 * 0.6, r3 * TAU, r1 * 0.5));
      rocks.setMatrixAt(n, _m.compose(_p.set(x, ground(x, z) - sc * 0.12, z), _q, _s.set(sc, sc * 0.6, sc * 0.85)));
      rocks.setColorAt(n, _c.setHSL(0.07, 0.07, 0.1 + r2 * 0.09));
      n++;
    }
    rocks.count = n;
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  }

  // --- roofs, TV glow, porch lights on plan buildings --------------------------------
  {
    const rb = seededRand(0xb17d00);
    const ROOF = [0x241a16, 0x1e1f22, 0x2a211a];
    for (const b of buildings) {
      if (!b.kind) continue;
      const a = rb(), c = rb(), d = rb(), e = rb();
      const by = b.baseY != null ? b.baseY : ground(b.x, b.z) - 0.1;
      if (b.roof === 'pitched') {
        roofs.push([b.x, by + b.h, b.z, b.w + 0.28, 0.3 + 0.3 * a, b.d + 0.28, b.rot, ROOF[Math.floor(a * 3) % 3]]);
      }
      if (b.kind !== 'house' && b.kind !== 'trailer' && b.kind !== 'ranch') continue;
      const cs = Math.cos(b.rot), sn = Math.sin(b.rot);
      const face = c < 0.5 ? 1 : -1;
      if (d < 0.2) {            // someone is still watching television
        const lx = (e - 0.5) * b.w * 0.5, lz = face * (b.d / 2 + 0.05);
        light(b.x + lx * cs + lz * sn, by + b.h * 0.55, b.z - lx * sn + lz * cs, 0.4, 0.3, 0.07, b.rot, 0x86a8ff, 1, e, 0, b.lit);
      } else if (d < 0.5) {     // porch light
        const lx = (e - 0.5) * b.w * 0.6, lz = -face * (b.d / 2 + 0.08);
        light(b.x + lx * cs + lz * sn, by + Math.min(0.7, b.h * 0.7), b.z - lx * sn + lz * cs, 0.12, 0.12, 0.12, b.rot, 0xffc878, 0, 0, 0, b.lit * 0.6);
      }
    }
  }

  // --- motel strip, gas station, small casino, water tower ----------------------------
  for (const plan of plans) {
    const rot = plan.rot;
    const signRot = -(plan.ang + Math.PI / 2); // box x axis across the street
    for (const sp of plan.specials) {
      const P = (du, dv) => plan.toWorld(sp.u + du, sp.s * dv);
      if (sp.type === 'motel') {
        const w = P(0.3, 2.22);
        box(w.x, ground(w.x, w.z) + 0.93, w.z, 5.7, 0.06, 0.55, rot, 0x15171a);        // walkway roof
        const gp = P(0.3, 1.9);
        light(gp.x, ground(gp.x, gp.z) + 0.06, gp.z, 6.0, 0.02, 1.3, rot, 0x4a3820);
        for (let i = 0; i < 6; i++) {
          const dp = P(0.3 - 2.4 + i * 0.96, 2.3);
          light(dp.x, ground(dp.x, dp.z) + 0.72, dp.z, 0.1, 0.1, 0.1, rot, 0xffc070);   // door lights
        }
        const s = P(3.4, 1.75);
        const gy = ground(s.x, s.z);
        box(s.x, gy, s.z, 0.1, 2.5, 0.1, 0, 0x1a1c1f);
        signs.push({ x: s.x, y: gy + 2.75, z: s.z, rx: plan.vx, rz: plan.vz, w: 2.5, h: 0.62, text: sp.name, type: 'motel' });
        light(s.x, gy + 2.36, s.z, 2.5, 0.07, 0.07, signRot, 0xff4fa0, 3, 0.31);       // neon bar
        light(s.x, gy + 2.18, s.z, 0.9, 0.13, 0.07, signRot, 0x58ff9a, 3, 0.77);       // VACANCY
      } else if (sp.type === 'gas') {
        const c = P(0, 1.95);
        const gy = ground(c.x, c.z);
        box(c.x, gy + 1.15, c.z, 2.9, 0.14, 1.5, rot, 0x2c2f33);                        // canopy
        light(c.x, gy + 0.06, c.z, 3.6, 0.02, 2.2, rot, 0x2a4650);
        for (const du of [-1.25, 1.25]) {
          for (const dv of [1.4, 2.5]) {
            const pp = P(du, dv);
            box(pp.x, ground(pp.x, pp.z), pp.z, 0.1, 1.15, 0.1, rot, 0x202225);
          }
        }
        for (const du of [-0.65, 0.65]) {
          const pp = P(du, 1.95);
          box(pp.x, ground(pp.x, pp.z), pp.z, 0.25, 0.5, 0.18, rot, 0x40151a);          // pumps
          for (const dv of [1.6, 2.3]) {
            const lp = P(du, dv);
            light(lp.x, gy + 1.11, lp.z, 0.36, 0.05, 0.36, rot, 0xdfeaff);              // canopy lights
          }
        }
        const s = P(-3.2, 1.75);
        const sy = ground(s.x, s.z);
        box(s.x, sy, s.z, 0.1, 2.7, 0.1, 0, 0x1a1c1f);
        signs.push({ x: s.x, y: sy + 2.95, z: s.z, rx: plan.vx, rz: plan.vz, w: 1.9, h: 0.55, text: sp.name, type: 'gas' });
        light(s.x, sy + 2.6, s.z, 1.9, 0.07, 0.07, signRot, 0x58ff9a, 3, 0.12);
      } else if (sp.type === 'casino') {
        const c = P(0, 3.0);
        const gy = ground(c.x, c.z) - 0.1;
        for (let i = 0; i < 16; i++) {                                                  // light-chase marquee
          const top = P(-2.4 + i * 0.32, 1.66);
          light(top.x, gy + 2.0, top.z, 0.13, 0.13, 0.13, rot, 0xffd35a, 2, 0, i);
          light(top.x, gy + 1.25, top.z, 0.11, 0.11, 0.11, rot, 0xff7a3a, 2, 0, -i);
        }
        const door = P(0, 1.67);
        light(door.x, gy + 0.42, door.z, 0.9, 0.55, 0.06, rot, 0xffb860);
        const s = P(0, 1.72);
        signs.push({ x: s.x, y: gy + 2.55, z: s.z, rx: plan.ux, rz: plan.uz, w: 3.7, h: 0.85, text: sp.name, type: 'casino' });
      }
    }
    if (plan.tower) {
      const t = plan.tower;
      const gy = ground(t.x, t.z);
      for (const [ox, oz] of [[-0.75, -0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, 0.75]]) {
        box(t.x + ox, gy - 0.1, t.z + oz, 0.12, 3.2, 0.12, 0, 0x1c1e21);
      }
      cyls.push([t.x, gy + 3.0, t.z, 1.25, 1.5, 1.25, 0, 0x2d3033]);
      cyls.push([t.x, gy + 4.5, t.z, 1.36, 0.14, 1.36, 0, 0x232528]);
      light(t.x, gy + 4.76, t.z, 0.16, 0.16, 0.16, 0, 0xffe2b0);
    }
  }

  // --- ranch compounds at the homesteads: corral, trough, stock tank ------------------
  for (const hz of zones) {
    if (hz.kind === 'town') continue;
    const r = seededRand(hashStr('q3ranch:' + hz.id));
    for (let attempt = 0; attempt < 6; attempt++) {
      const a = r() * TAU, dist = 6 + r() * 2.5, yaw = r() * TAU;
      const cx = hz.x + Math.cos(a) * dist, cz = hz.z + Math.sin(a) * dist;
      if (nearRiver(cx, cz, 10) || roadDist(cx, cz) < 3.6) continue;
      const e1x = Math.cos(yaw), e1z = Math.sin(yaw), e2x = -e1z, e2z = e1x;
      const A = 1.9, B = 1.4, WOOD = 0x1c1610;
      const at = (p, q) => ({ x: cx + e1x * p + e2x * q, z: cz + e1z * p + e2z * q });
      for (const q of [-B, B]) {                 // long rails
        const m = at(0, q);
        for (const hh of [0.3, 0.58]) box(m.x, ground(m.x, m.z) + hh, m.z, A * 2, 0.05, 0.05, -yaw, WOOD);
        for (const p of [-A, 0, A]) { const c = at(p, q); box(c.x, ground(c.x, c.z) - 0.05, c.z, 0.09, 0.8, 0.09, -yaw, WOOD); }
      }
      for (const p of [-A, A]) {                 // short rails
        const m = at(p, 0);
        for (const hh of [0.3, 0.58]) box(m.x, ground(m.x, m.z) + hh, m.z, B * 2, 0.05, 0.05, -(yaw + Math.PI / 2), WOOD);
      }
      const tr = at(0.6, -0.5);
      box(tr.x, ground(tr.x, tr.z), tr.z, 0.95, 0.22, 0.32, -yaw, 0x28363e);               // water trough
      const tk = at(A + 1.3, 0.4);
      cyls.push([tk.x, ground(tk.x, tk.z) - 0.05, tk.z, 0.6, 0.36, 0.6, 0, 0x2a3238]);     // stock tank
      cyls.push([tk.x, ground(tk.x, tk.z) + 0.3, tk.z, 0.54, 0.02, 0.54, 0, 0x16303c]);
      break;
    }
  }

  // --- power-line corridors beside the two long highways -------------------------------
  {
    const corridor = (roadId, off) => {
      const road = (LEVEL.roads || []).find(r => r.id === roadId);
      if (!road) return;
      const pts = road.points;
      let prev = null;
      let carry = 8;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
        let d = carry;
        for (; d <= len; d += 17) {
          const x = a.x + dx * d - dz * off, z = a.z + dz * d + dx * off;
          if (Math.abs(x) > 286 || Math.abs(z) > 286) { prev = null; continue; }
          if (nearRiver(x, z, 7) || roadDist(x, z) < 1.4 || kept(x, z, keepouts)) continue;
          if (buildings.some(bd => Math.abs(bd.x - x) < 1.6 && Math.abs(bd.z - z) < 1.6)) continue;
          const gy = ground(x, z);
          const ang = Math.atan2(dz, dx);
          box(x, gy - 0.1, z, 0.12, 3.5, 0.12, 0, 0x14110d);
          box(x, gy + 3.05, z, 1.3, 0.08, 0.1, -(ang + Math.PI / 2), 0x14110d);
          const cur = { x, z, y: gy + 3.16, nx: -dz, nz: dx };
          if (prev && Math.hypot(cur.x - prev.x, cur.z - prev.z) < 60) {
            for (const sgn of [-0.55, 0.55]) {
              let lx = prev.x + prev.nx * sgn, ly = prev.y, lz = prev.z + prev.nz * sgn;
              for (let k = 1; k <= 4; k++) {
                const t = k / 4;
                const wx = prev.x + prev.nx * sgn + (cur.x + cur.nx * sgn - prev.x - prev.nx * sgn) * t;
                const wz = prev.z + prev.nz * sgn + (cur.z + cur.nz * sgn - prev.z - prev.nz * sgn) * t;
                const wy = prev.y + (cur.y - prev.y) * t - 0.5 * 4 * t * (1 - t);
                wires.push(lx, ly, lz, wx, wy, wz);
                lx = wx; ly = wy; lz = wz;
              }
            }
          }
          prev = cur;
        }
        carry = d - len;
      }
    };
    corridor('US-95', 9);
    corridor('NV-373', -8);
  }

  // --- radio mast with a blinking red light -------------------------------------------
  let mastGlow = null;
  {
    const mast = mastSite(keepouts);
    if (mast) {
      const gy = ground(mast.x, mast.z);
      const H = 14;
      box(mast.x, gy - 0.2, mast.z, 0.16, H + 0.2, 0.16, 0, 0x2a2c30);
      box(mast.x + 1.3, gy - 0.1, mast.z + 0.4, 0.95, 0.7, 0.75, 0.3, 0x24262a);   // equipment hut
      for (let k = 0; k < 3; k++) {
        const a = 0.5 + (k * TAU) / 3;
        const gx = mast.x + Math.cos(a) * 5.5, gz = mast.z + Math.sin(a) * 5.5;
        wires.push(mast.x, gy + H * 0.8, mast.z, gx, ground(gx, gz) + 0.1, gz);
      }
      light(mast.x, gy + H * 0.5, mast.z, 0.22, 0.22, 0.22, 0, 0x7a1408);
      light(mast.x, gy + H + 0.15, mast.z, 0.32, 0.32, 0.32, 0, 0xff2010, 4);
      if (glowSprite) {
        mastGlow = glowSprite(0xff2a18, 5, 0.9);
        mastGlow.position.set(mast.x, gy + H + 0.2, mast.z);
        group.add(mastGlow);
      }
    }
  }

  // --- ambient cars on town streets (visual only; they never leave town) ---------------
  const cars = [];
  for (const plan of plans) {
    const mine = [];
    for (const st of plan.streets) {
      const len = Math.hypot(st.bx - st.ax, st.bz - st.az);
      if (len < 8) continue;
      const dx = (st.bx - st.ax) / len, dz = (st.bz - st.az) / len;
      const n = Math.ceil(len / 2) + 1;
      const h = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1);
        h[i] = roadY(st.ax + (st.bx - st.ax) * f, st.az + (st.bz - st.az) * f);
      }
      const yaw = -Math.atan2(dz, dx);
      mine.push({
        ax: st.ax, az: st.az, dx, dz, len, step: len / (n - 1), h, main: !!st.main,
        qf: new THREE.Quaternion().setFromAxisAngle(UP, yaw),
        qb: new THREE.Quaternion().setFromAxisAngle(UP, yaw + Math.PI)
      });
    }
    if (!mine.length) continue;
    const main = mine.find(s => s.main) || mine[0];
    const nCars = Math.max(4, Math.min(12, Math.round((plan.zone.pop || 0) / 200)));
    const r = seededRand(hashStr('q3cars:' + plan.zone.id));
    for (let i = 0; i < nCars; i++) {
      const a = r(), b = r(), c = r(), d = r();
      const st = a < 0.4 ? main : mine[Math.floor(b * mine.length) % mine.length];
      cars.push({ st, speed: 1.4 + c * 1.4, off: d * st.len * 2, gate: i / nCars, hidden: false });
    }
  }
  const carMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
    Math.max(1, cars.length * 4)
  );
  for (let i = 0; i < cars.length; i++) {
    for (let k = 0; k < 4; k++) carMesh.setMatrixAt(i * 4 + k, ZERO);
    carMesh.setColorAt(i * 4, _c.setHex(0x22262c));
    carMesh.setColorAt(i * 4 + 1, _c.setHex(0xfff0c8));
    carMesh.setColorAt(i * 4 + 2, _c.setHex(0xff2a1a));
    carMesh.setColorAt(i * 4 + 3, _c.setHex(0x3a3424));
  }
  carMesh.count = cars.length * 4;
  carMesh.frustumCulled = false;
  if (carMesh.instanceColor) carMesh.instanceColor.needsUpdate = true;

  // --- assemble -------------------------------------------------------------------
  const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const boxMesh = instanced(boxGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), boxes);
  const cylMesh = instanced(new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), cyls);
  const roofMesh = instanced(roofGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), roofs);
  const fxItems = fx.map(f => [f.x, f.y, f.z, f.sx, f.sy, f.sz, f.rot, f.hex]);
  const fxMesh = instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), fxItems);
  for (const m of [brush, joshua, rocks]) m.frustumCulled = false;
  group.add(brush, joshua, rocks, boxMesh, cylMesh, roofMesh, fxMesh, carMesh);

  if (wires.length) {
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    const wl = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x30343a, transparent: true, opacity: 0.75 }));
    wl.frustumCulled = false;
    group.add(wl);
  }

  if (signs.length) {
    const tex = signAtlas(signs);
    const pos = [];
    const uv = [];
    signs.forEach((s, cell) => {
      if (cell >= 16) return;
      const u0 = (cell % 2) * 0.5, u1 = u0 + 0.5;
      const v1 = 1 - Math.floor(cell / 2) / 8, v0 = v1 - 1 / 8;
      const nx = -s.rz, nz = s.rx; // faces this way; a mirrored twin faces the other
      for (const f of [1, -1]) {
        const cx = s.x + nx * 0.035 * f, cz = s.z + nz * 0.035 * f;
        const hx = s.rx * s.w * 0.5 * f, hz = s.rz * s.w * 0.5 * f;
        const y0 = s.y - s.h / 2, y1 = s.y + s.h / 2;
        // left-bottom, right-bottom, right-top, left-top (as read from side f)
        const L = [cx - hx, cz - hz], Rr = [cx + hx, cz + hz];
        pos.push(L[0], y0, L[1], Rr[0], y0, Rr[1], Rr[0], y1, Rr[1], L[0], y0, L[1], Rr[0], y1, Rr[1], L[0], y1, L[1]);
        uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      }
    });
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
    sm.frustumCulled = false;
    group.add(sm);
  }

  S = {
    fx, fxMesh, cars, carMesh, mastGlow, lastFx: -1,
    info: {
      brush: brush.count, joshua: joshua.count, rocks: rocks.count, boxes: boxes.length, tanks: cyls.length,
      roofs: roofs.length, lights: fx.length, cars: cars.length, signs: signs.map(s => s.text),
      wireSegments: wires.length / 6, mast: !!mastGlow, drawCalls: 8 + (wires.length ? 1 : 0) + (signs.length ? 1 : 0) + (mastGlow ? 1 : 0)
    }
  };
  syncDesertScenery(0, 1);
  return S.info;
}

export function desertInfo() {
  return S ? { ...S.info } : null;
}

// Per frame: move the ambient cars; at 10 Hz: flicker / chase / blink the emissive bits.
// No allocation. `activity` is the civilian activity curve (0..1).
export function syncDesertScenery(t, activity = 1) {
  const s = S;
  if (!s) return;

  const cars = s.cars;
  if (cars.length) {
    const mesh = s.carMesh;
    const lim = 0.3 + 0.7 * activity;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const b = i * 4;
      if (c.gate > lim) {
        if (!c.hidden) {
          c.hidden = true;
          mesh.setMatrixAt(b, ZERO); mesh.setMatrixAt(b + 1, ZERO); mesh.setMatrixAt(b + 2, ZERO); mesh.setMatrixAt(b + 3, ZERO);
        }
        continue;
      }
      c.hidden = false;
      const st = c.st;
      let d = (t * c.speed + c.off) % (2 * st.len);
      const fwd = d < st.len;
      if (!fwd) d = 2 * st.len - d;
      const sgn = fwd ? 1 : -1;
      const hx = d / st.step;
      const hi = Math.max(0, Math.min(st.h.length - 2, hx | 0));
      const y = st.h[hi] + (st.h[hi + 1] - st.h[hi]) * (hx - hi) + 0.33;
      const fx = st.dx * sgn, fz = st.dz * sgn;                 // travel direction
      const x = st.ax + st.dx * d - fz * 0.17, z = st.az + st.dz * d + fx * 0.17; // keep to one lane
      const q = fwd ? st.qf : st.qb;
      mesh.setMatrixAt(b, _m.compose(_p.set(x, y, z), q, CAR_BODY));
      mesh.setMatrixAt(b + 1, _m.compose(_p.set(x + fx * 0.5, y + 0.02, z + fz * 0.5), q, CAR_HEAD));
      mesh.setMatrixAt(b + 2, _m.compose(_p.set(x - fx * 0.48, y + 0.03, z - fz * 0.48), q, CAR_TAIL));
      mesh.setMatrixAt(b + 3, _m.compose(_p.set(x + fx * 1.5, y - 0.15, z + fz * 1.5), q, CAR_POOL));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  if (t >= s.lastFx && t - s.lastFx < 0.1) return;
  s.lastFx = t;
  const list = s.fx;
  const mesh = s.fxMesh;
  const tick = Math.floor(t * 8);
  const tv = Math.floor(t * 5);
  const buzz = Math.floor(t * 10);
  const blink = (t % 2.4) < 0.9;
  const lim = 0.25 + 0.75 * activity;
  let dirty = false;
  let moved = false;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    let k = 1;
    if (f.gate > lim) k = 0;
    else if (f.mode === 1) k = 0.3 + 0.7 * frac(Math.sin((tv + f.ph * 91.7) * 12.9898) * 43758.5453);
    else if (f.mode === 2) k = (((f.seq + tick) % 4) + 4) % 4 === 0 ? 1 : 0.16;
    else if (f.mode === 3) k = frac(Math.sin((buzz + f.ph * 57.3) * 78.233) * 43758.5453) > 0.06 ? 1 : 0.25;
    else if (f.mode === 4) k = blink ? 1 : 0;
    if (k !== f.k) {
      if (k === 0) { mesh.setMatrixAt(i, ZERO); moved = true; }
      else {
        if (f.k === 0) {
          _q.setFromAxisAngle(UP, f.rot);
          mesh.setMatrixAt(i, _m.compose(_p.set(f.x, f.y, f.z), _q, _s.set(f.sx, f.sy, f.sz)));
          moved = true;
        }
        mesh.setColorAt(i, _c.setHex(f.hex).multiplyScalar(k));
        dirty = true;
      }
      f.k = k;
    }
  }
  if (dirty && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  if (moved) mesh.instanceMatrix.needsUpdate = true;
  if (s.mastGlow) s.mastGlow.material.opacity = blink ? 0.9 : 0;
}
