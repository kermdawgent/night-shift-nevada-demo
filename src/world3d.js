//
// Owns the one THREE.Scene + WebGLRenderer that BOTH cameras render:
// renderMap.js (tilted RTS camera) and renderFlir.js (Reaper belly gimbal).
// Static content is built once; syncWorld() mirrors simulation state into the
// scene every frame. Nothing here mutates simulation state.
//
// Visibility layers:
//   layers.mapOnly  — tactical overlays (sighting rings, corridors, grid)
//   layers.flirOnly — atmosphere only the pod sees (cloud decks)
// Each renderer toggles them before drawing.

import * as THREE from 'three';
import { WORLD, LEVEL, EXPOSURE, TIERS, LURE, CANNON, RETRIEVAL, TEAM } from './config.js';
import { sim, prefs, renderPos } from './state.js';
import { AIR_BASE, nightAt } from './campaign.js';
import { isFireWindow, isStraitsFog, getActiveMapId, getActiveMap } from './maps/runtime.js';
import { getTownPlan } from './townPlan.js';
import { buildDesertScenery, syncDesertScenery, clearDesertScenery, desertTracks } from './desertScenery.js';
import { isIdentified, isSiteIdentified, contactHex, UNKNOWN_HEX } from './scan.js';
import { corridorPoint } from './uaps.js';
import { distToSegment } from './exposure.js';
import { createArsenalFx } from './arsenalFx.js';
import { createLogisticsFx } from './logisticsFx.js';
import { addClassParts, animateClassMesh } from './ufoMeshes.js';
import { getTerrainHeight, riverCenterX, inLake, inWater, inSand, terrainNormal, terrainParams, riverHalfWidth, CULEBRA_POINTS, snapToPeak, mountainEnvelope, waterSurfaceAt, inIsland, landFraction, inValleyFog } from './terrain.js';

function edgeFade(x, z) {
  const m = Math.max(Math.abs(x), Math.abs(z));
  const u = Math.min(1, Math.max(0, (m - 260) / 38));
  return 1 - u * u * (3 - 2 * u);
}

const TAU = Math.PI * 2;

const isDesertMap = () => getActiveMapId() === 'nevada';
function desertKeepouts() {
  const out = [{ x: AIR_BASE.x, z: AIR_BASE.z, r: (AIR_BASE.runway || 40) * 0.7 }];
  const dumb = getActiveMap() && getActiveMap().dumb;
  if (dumb) out.push({ x: dumb.x, z: dumb.z, r: 14 });
  return out;
}

export { getTerrainHeight, riverCenterX, terrainNormal, snapToPeak };

const riverWaterY = z => getTerrainHeight(riverCenterX(z), z) + 1.8;
const lakeWaterY = lake => (lake.bed ?? -2.4) + 2.2;

function waterSurfaceY(x, z) {
  const lake = inLake(x, z);
  if (lake) return lakeWaterY(lake);
  return riverWaterY(z);
}

// Road deck height: follows terrain, but bridges over river and lake.
export function roadSurfaceY(x, z) {
  const h = getTerrainHeight(x, z);
  for (const mark of LEVEL.landmarks || []) {
    if (mark.kind !== 'bridge') continue;
    const ax = mark.x0, az = mark.z0, bx = mark.x1, bz = mark.z1;
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1;
    let tt = ((x - ax) * dx + (z - az) * dz) / len2;
    tt = Math.max(0, Math.min(1, tt));
    const px = ax + tt * dx, pz = az + tt * dz;
    if (Math.hypot(x - px, z - pz) < (mark.width || 3.4) + 2.2) return mark.deck ?? 9.5;
  }
  if (Math.abs(x - riverCenterX(z)) < riverHalfWidth('main', z) + 5 || inLake(x, z)) {
    return Math.max(h, waterSurfaceY(x, z) + 0.4);
  }
  return h;
}

// Deterministic RNG so the world never reshuffles between shifts.
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------------------------------------------------------------------------
// Renderer, scene, layers, lights
// ---------------------------------------------------------------------------
export const canvas = document.getElementById('simCanvas');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x03060a);
// Fog density is set per camera (renderMap / renderFlir): the high RTS camera
// needs a clear view, the low gimbal camera wants atmospheric depth.
scene.fog = new THREE.FogExp2(0x04080c, 0.0007);

export const layers = { mapOnly: new THREE.Group(), flirOnly: new THREE.Group() };
scene.add(layers.mapOnly, layers.flirOnly);

// Map-specific meshes, rebuilt when the active region changes.
export const mapVisuals = new THREE.Group();
export const mapOverlay = new THREE.Group();
let rangeFlashes = [];
scene.add(mapVisuals);
layers.mapOnly.add(mapOverlay);

function disposeObject(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m.dispose();
    }
  });
}

function clearGroup(g) {
  while (g.children.length) {
    const c = g.children[0];
    g.remove(c);
    disposeObject(c);
  }
}

function applyBiome() {
  const b = LEVEL.biome || {};
  scene.background = new THREE.Color(b.background ?? 0x03060a);
  if (scene.fog) scene.fog.color = new THREE.Color(b.fog ?? 0x04080c);
}

// Low-angle moonlight from the northwest (~25° elevation) so slopes throw
// real shadows in the night RTS view. Hemisphere stays dim so the key light wins.
scene.add(new THREE.HemisphereLight(0x101820, 0x06070a, 0.16));
const moon = new THREE.DirectionalLight(0x9bb6d4, 1.25);
const moonElev = 25 * Math.PI / 180;
const moonAz = -45 * Math.PI / 180; // northwest; +x is east, -z is north
moon.position.set(
  Math.sin(moonAz) * Math.cos(moonElev),
  Math.sin(moonElev),
  -Math.cos(moonAz) * Math.cos(moonElev)
).multiplyScalar(400);
scene.add(moon);

// Size the drawing buffer to the canvas's CSS box. Returns { w, h } in CSS px.
const size = { w: 0, h: 0 };
export function resizeRenderer() {
  const w = canvas.clientWidth || 960;
  const h = canvas.clientHeight || 540;
  if (w !== size.w || h !== size.h) {
    size.w = w;
    size.h = h;
    renderer.setSize(w, h, false);
  }
  return size;
}

// ---------------------------------------------------------------------------
// Shared textures
// ---------------------------------------------------------------------------
function radialTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const glowTex = radialTexture([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);
const cloudTex = radialTexture([[0, 'rgba(255,255,255,0.9)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);

function glowSprite(color, scale, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  s.scale.setScalar(scale);
  return s;
}

// ---------------------------------------------------------------------------
// Terrain
// ---------------------------------------------------------------------------
const SPAN = WORLD.half * 2;
const SEG = 320;
// Matches the directional moon (NW, 25° up).
const MOON_DIR = new THREE.Vector3(
  Math.sin(-45 * Math.PI / 180) * Math.cos(25 * Math.PI / 180),
  Math.sin(25 * Math.PI / 180),
  -Math.cos(-45 * Math.PI / 180) * Math.cos(25 * Math.PI / 180)
).normalize();
const ROCK_COL = new THREE.Color(0x3a424c);
const ROCK_HIGH = new THREE.Color(0x5a6570);
const SNOW_COL = new THREE.Color(0xc5d0da);
const FOREST_COL = new THREE.Color(0x27382c);
const CREST_COL = new THREE.Color(0xd4dee6);

// Cheap hashed value noise (no visible sine pattern)
function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, z) {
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

export const terrainMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(SPAN, SPAN, SEG, SEG).rotateX(-Math.PI / 2),
  new THREE.MeshLambertMaterial({ vertexColors: true })
);
scene.add(terrainMesh);

function rebuildTerrainMesh() {
  const geo = new THREE.PlaneGeometry(SPAN, SPAN, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const biome = LEVEL.biome || {};
  const low = new THREE.Color(biome.terrainLow ?? 0x1a1c18);
  const mid = new THREE.Color(biome.terrainMid ?? 0x2a2722);
  const high = new THREE.Color(biome.terrainHigh ?? 0x3d3b33);
  const tmp = new THREE.Color();
  const tp = terrainParams();
  const snowCol = SNOW_COL.clone();
  const edgeBg = new THREE.Color(biome.background ?? biome.fog ?? 0x05070a);
  const smooth = (a, b, x) => {
    const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const desert = isDesertMap();
  const PLAYA_COL = new THREE.Color(0x4b4a41);
  const BAJADA_COL = new THREE.Color(0x3a342b);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = getTerrainHeight(x, z);
    pos.setY(i, h);
    const nrm = terrainNormal(x, z);
    const slope = 1 - nrm.y;
    const env = mountainEnvelope(x, z);
    const t = Math.min(1, Math.max(0, (h + 2.2) / 22));
    if (t < 0.45) tmp.lerpColors(low, mid, t / 0.45);
    else tmp.lerpColors(mid, high, (t - 0.45) / 0.55);
    // Smooth rock / forest ramps — no per-vertex snow or rock speckles.
    if (env > 0.08) {
      const rockAmt = smooth(0.16, 0.42, slope) * smooth(0.08, 0.45, env);
      tmp.lerp(ROCK_COL, rockAmt * 0.7);
      tmp.lerp(ROCK_HIGH, rockAmt * smooth(0.35, 0.7, slope) * 0.35);
      const forestAmt = (1 - smooth(0.18, 0.4, slope)) * smooth(tp.forestLine - 4, tp.forestLine + 10, h) * (1 - smooth(tp.snowLine - 16, tp.snowLine, h));
      if (forestAmt > 0.02 && (tp.snowLine < 900 || tp.forestOnKnobs)) tmp.lerp(FOREST_COL, forestAmt * 0.55);
    } else if (tp.forestOnKnobs && h > tp.forestLine - 3 && slope > 0.08) {
      tmp.lerp(FOREST_COL, 0.4);
    }
    // Soft snowcap on the highest, flatter ridges only. Catches the moonlight.
    if (tp.snowLine < 900) {
      const cap = smooth(tp.snowLine - 6, tp.snowLine + 16, h) * (1 - smooth(0.14, 0.36, slope));
      if (cap > 0.01) tmp.lerp(snowCol, cap * 0.92);
    }
    if (tp.rec === 'mackinac' && landFraction(x, z) > 0.5) {
      const patch = vnoise(x * 0.05 + 11, z * 0.05 + 3) * 0.65 + vnoise(x * 0.11, z * 0.11 + 7) * 0.35;
      const f = smooth(0.42, 0.62, patch);
      tmp.lerp(FOREST_COL, f * 0.8);
      tmp.offsetHSL(0, 0, (vnoise(x * 0.07 + 2, z * 0.07) - 0.5) * 0.03);
    }
    const sand = inSand(x, z);
    if (sand) {
      const sandCol = new THREE.Color(biome.sand ?? 0x8a7350);
      const dx = (x - sand.x) / sand.rx;
      const dz = (z - sand.z) / sand.rz;
      tmp.lerp(sandCol, Math.max(0.35, 1 - (dx * dx + dz * dz)));
    }
    // Tiny jitter only on the valley floor — mountain colors stay smooth.
    if (env < 0.2) {
      const n = (vnoise(x * 0.045, z * 0.045) - 0.5) * 0.03 * (1 - env / 0.2);
      tmp.offsetHSL(0, 0, n);
    }
    if (desert) {
      const playa = smooth(-1.3, -2.15, h) * smooth(16, 30, Math.abs(x - riverCenterX(z)));
      if (playa > 0.01) tmp.lerp(PLAYA_COL, playa * (0.42 + 0.2 * vnoise(x * 0.08 + 5, z * 0.08)));
      const fan = smooth(0.03, 0.12, env) * (1 - smooth(0.2, 0.42, env));
      if (fan > 0.01) tmp.lerp(BAJADA_COL, fan * 0.3 * vnoise(x * 0.21, z * 0.21 + 3));
    }
    const diffuse = Math.max(0, nrm.x * MOON_DIR.x + nrm.y * MOON_DIR.y + nrm.z * MOON_DIR.z);
    // Strong baked contrast on mountains; valleys stay softly lit and readable.
    const envAmb = tp.rec === 'blue-ridge' ? 0.40 : 0.22;
    const shade = (1 - env) * (0.82 + 0.22 * diffuse) + env * (envAmb + 1.05 * diffuse);
    tmp.multiplyScalar(shade);
    if (tp.rec === 'blue-ridge') {
      const brCrest = env * (1 - smooth(0.05, 0.22, slope)) * smooth(0.3, 0.8, env) * smooth(14, 55, h);
      if (brCrest > 0.02) tmp.lerp(CREST_COL, brCrest * 0.5);
      const gdx = x + 205, gdz = z + 145;
      const gTop = Math.exp(-(gdx * gdx) / 260 - (gdz * gdz) / 230) * smooth(60, 100, h);
      if (gTop > 0.02) tmp.lerp(SNOW_COL, gTop * 0.8);
    }
    // Slightly brighter crest edges so the ridgeline catches the moon.
    const crest = env * (1 - smooth(0.05, 0.2, slope)) * smooth(0.45, 0.9, env) * smooth((tp.snowLine < 900 ? tp.snowLine : 40) - 24, (tp.snowLine < 900 ? tp.snowLine : 40), h);
    if (crest > 0.02) tmp.lerp(CREST_COL, crest * 0.4);
    if (tp.rec === 'crane' && !inWater(x, z)) {
      tmp.lerp(FOREST_COL, env * 0.72);
      if (env < 0.4) {
        const gx = Math.floor((x + 300) / 22);
        const gz = Math.floor((z + 300) / 22);
        const check = ((gx + gz) & 1) ? 0.06 : -0.05;
        tmp.offsetHSL(0.05, 0.14 * (1 - env), check * (1 - env));
      }
    }
    const edgeK = edgeFade(x, z);
    if (edgeK < 1) tmp.lerp(edgeBg, 1 - edgeK);
    tmp.toArray(colors, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const old = terrainMesh.geometry;
  terrainMesh.geometry = geo;
  old.dispose();
}

// Topographic contours (map view only — lives on mapOverlay, hidden in FLIR).
function buildContours() {
  const tp = terrainParams();
  const interval = tp.contour || 5;
  const n = 160;
  const half = SPAN / 2;
  const step = SPAN / n;
  const cols = n + 1;
  const hs = new Float32Array(cols * cols);
  let maxH = -1e9;
  for (let j = 0; j <= n; j++) {
    const z = -half + j * step;
    for (let i = 0; i <= n; i++) {
      const h = getTerrainHeight(-half + i * step, z);
      hs[j * cols + i] = h;
      if (h > maxH) maxH = h;
    }
  }
  const at = (i, j) => ({ x: -half + i * step, z: -half + j * step, h: hs[j * cols + i] });
  const interp = (a, b, L) => {
    const t = (L - a.h) / ((b.h - a.h) || 1e-6);
    return [a.x + (b.x - a.x) * t, L + 0.35, a.z + (b.z - a.z) * t];
  };
  // mask -> pairs of edge indices (0 bottom, 1 right, 2 top, 3 left)
  const PAIRS = {
    1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 6: [[0, 2]], 7: [[3, 2]],
    8: [[2, 3]], 9: [[0, 2]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[0, 3]],
    5: [[3, 0], [1, 2]], 10: [[0, 1], [2, 3]]
  };
  const fine = [];
  const index = [];
  const start = Math.ceil(10 / interval) * interval;
  for (let L = start; L < maxH - 0.5; L += interval) {
    const dest = (Math.round(L / interval) % 5 === 0) ? index : fine;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const c00 = at(i, j);
        const c10 = at(i + 1, j);
        const c11 = at(i + 1, j + 1);
        const c01 = at(i, j + 1);
        const mask = (c00.h >= L ? 1 : 0) | (c10.h >= L ? 2 : 0) | (c11.h >= L ? 4 : 0) | (c01.h >= L ? 8 : 0);
        const pairs = PAIRS[mask];
        if (!pairs) continue;
        const edge = [
          (c00.h >= L) !== (c10.h >= L) ? interp(c00, c10, L) : null,
          (c10.h >= L) !== (c11.h >= L) ? interp(c10, c11, L) : null,
          (c11.h >= L) !== (c01.h >= L) ? interp(c11, c01, L) : null,
          (c01.h >= L) !== (c00.h >= L) ? interp(c01, c00, L) : null
        ];
        for (const [a, b] of pairs) {
          if (!edge[a] || !edge[b]) continue;
          dest.push(...edge[a], ...edge[b]);
        }
      }
    }
  }
  const add = (arr, color, opacity) => {
    if (arr.length < 6) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    mapOverlay.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      color, transparent: true, opacity, depthWrite: false
    })));
  };
  const brc = tp.rec === 'blue-ridge';
  add(fine, brc ? 0x86a8b2 : 0x6a8a94, brc ? 0.4 : 0.22);
  add(index, brc ? 0xb8d4de : 0x9bb8c2, brc ? 0.62 : 0.42);
}

// MGRS grid draped on the terrain (map only)
function buildMgrsGrid() {
  const pts = [];
  const step = 50;
  for (let g = -WORLD.half + step; g < WORLD.half; g += step) {
    for (let s = -WORLD.half; s < WORLD.half; s += 4) {
      pts.push(g, getTerrainHeight(g, s) + 0.25, s, g, getTerrainHeight(g, s + 4) + 0.25, s + 4);
      pts.push(s, getTerrainHeight(s, g) + 0.25, g, s + 4, getTerrainHeight(s + 4, g) + 0.25, g);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  mapOverlay.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: 0x8fd1bf, transparent: true, opacity: 0.1, depthWrite: false
  })));
}

// ---------------------------------------------------------------------------
// Ribbons: river and roads
// ---------------------------------------------------------------------------
function ribbonGeometry(samples, halfWidthIn, yFn) {
  const verts = [];
  const idx = [];
  const hwFn = typeof halfWidthIn === 'function' ? halfWidthIn : () => halfWidthIn;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const p = samples[i];
    const y = yFn(p.x, p.z);
    const halfWidth = hwFn(p.z, i / Math.max(1, samples.length - 1));
    verts.push(p.x + nx * halfWidth, y, p.z + nz * halfWidth, p.x - nx * halfWidth, y, p.z - nz * halfWidth);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function resamplePolyline(points, step) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  out.push({ ...points[points.length - 1] });
  return out;
}

function buildLakeMesh(lake) {
  const segs = 48;
  const y = lakeWaterY(lake);
  const verts = [];
  const idx = [];
  verts.push(lake.x, y, lake.z);
  for (let i = 0; i <= segs; i++) {
    const ang = (i / segs) * TAU;
    verts.push(lake.x + Math.cos(ang) * lake.rx, y, lake.z + Math.sin(ang) * lake.rz);
    if (i > 0) idx.push(0, i, i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const biome = LEVEL.biome || {};
  mapVisuals.add(new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: biome.river ?? 0x0d2430, roughness: 0.2, metalness: 0.55, side: THREE.DoubleSide
    })
  ));
  const mapGeo = geo.clone();
  const pos = mapGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, y + 0.08);
  mapOverlay.add(new THREE.Mesh(
    mapGeo,
    new THREE.MeshBasicMaterial({
      color: biome.riverMap ?? 0x143846, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false
    })
  ));
}

function buildOpenWater() {
  const step = 4;
  const biome = LEVEL.biome || {};
  const bg = new THREE.Color(biome.background ?? biome.fog ?? 0x05070a);
  const deep = new THREE.Color(0x0a2a4a);
  const shal = new THREE.Color(0x2c8a9a);
  const tmpC = new THREE.Color();
  const verts = [], cols = [];
  const iceVerts = [], iceCols = [];
  const n = Math.floor((WORLD.half * 2) / step);
  const L = [];
  for (let j = 0; j <= n; j++) {
    const row = new Float32Array(n + 1);
    const z = -WORLD.half + j * step;
    for (let i = 0; i <= n; i++) row[i] = landFraction(-WORLD.half + i * step, z);
    L.push(row);
  }
  const colorAt = (x, z, lf, ice) => {
    const t = Math.min(1, Math.max(0, 1 - lf / 0.5)); // 0 at shore, 1 deep
    const s = Math.pow(1 - t, 2.2);
    tmpC.copy(deep).lerp(shal, s);
    if (ice) tmpC.lerp(new THREE.Color(0xa8c4d0), 0.55);
    tmpC.lerp(bg, 1 - edgeFade(x, z));
    return [tmpC.r, tmpC.g, tmpC.b];
  };
  const emit = (poly, ice) => {
    // poly: array of [x, z, lf]; fan triangulate
    for (let k = 1; k < poly.length - 1; k++) {
      for (const p of [poly[0], poly[k], poly[k + 1]]) {
        const lift = ice ? 0.18 : 0;
        const y = waterSurfaceAt(p[0], p[1]);
        const yy = (y == null ? -0.3 : y) + lift;
        const c = colorAt(p[0], p[1], Math.max(0, Math.min(0.5, p[2])), ice);
        const vv = ice ? iceVerts : verts;
        const cc = ice ? iceCols : cols;
        vv.push(p[0], yy, p[1]);
        cc.push(c[0], c[1], c[2]);
      }
    }
  };
  const IS = 0.5;
  for (let j = 0; j < n; j++) {
    const z0 = -WORLD.half + j * step, z1 = z0 + step;
    for (let i = 0; i < n; i++) {
      const x0 = -WORLD.half + i * step, x1 = x0 + step;
      // corners CCW: a(x0,z0) b(x1,z0) c(x1,z1) d(x0,z1)
      const c4 = [
        [x0, z0, L[j][i]], [x1, z0, L[j][i + 1]],
        [x1, z1, L[j + 1][i + 1]], [x0, z1, L[j + 1][i]]
      ];
      // Sutherland-Hodgman clip to lf <= IS
      const out = [];
      for (let k = 0; k < 4; k++) {
        const a = c4[k], b = c4[(k + 1) % 4];
        const ain = a[2] < IS, bin = b[2] < IS;
        if (ain) out.push(a);
        if (ain !== bin) {
          const t = (IS - a[2]) / (b[2] - a[2]);
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, IS]);
        }
      }
      if (out.length < 3) continue;
      emit(out, false);
      const mx = x0 + step * 0.5, mz = z0 + step * 0.5;
      const lake = inLake(mx, mz);
      if (lake && lake.id === 'straits') emit(out, true);
    }
  }
  if (verts.length < 9) return false;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  mapVisuals.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
    vertexColors: true, side: THREE.DoubleSide
  })));
  mapOverlay.add(new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false
  })));
  if (iceVerts.length >= 9) {
    const iceGeo = new THREE.BufferGeometry();
    iceGeo.setAttribute('position', new THREE.Float32BufferAttribute(iceVerts, 3));
    iceGeo.setAttribute('color', new THREE.Float32BufferAttribute(iceCols, 3));
    iceGeo.computeVertexNormals();
    mapVisuals.add(new THREE.Mesh(iceGeo, new THREE.MeshLambertMaterial({
      vertexColors: true, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false
    })));
  }
  return true;
}

let valleyFogGroup = null;
function buildValleyFog() {
  valleyFogGroup = null;
  if (!LEVEL.valleyFog) return;
  const g = new THREE.Group();
  for (let i = 0; i < 40; i++) {
    const x = (Math.random() - 0.5) * 520;
    const z = (Math.random() - 0.5) * 520;
    if (!inValleyFog(x, z)) continue;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 12),
      new THREE.MeshBasicMaterial({ color: 0xaab4bc, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, getTerrainHeight(x, z) + 3, z);
    m.rotation.z = Math.random() * Math.PI;
    g.add(m);
  }
  g.visible = false;
  valleyFogGroup = g;
  mapVisuals.add(g);
}

let stormMeshes = [];
function buildStorms() {
  stormMeshes = [];
  for (const s of LEVEL.storms || []) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(s.radius, 32),
      new THREE.MeshBasicMaterial({ color: 0x2a2f38, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xeef4ff, transparent: true, opacity: 0 }));
    flash.scale.set(30, 30, 1);
    mapVisuals.add(m, flash);
    stormMeshes.push({ s, m, flash });
  }
}
function syncStorms() {
  for (const e of stormMeshes) {
    e.m.position.set(e.s.x, 38, e.s.z);
    e.flash.position.set(e.s.x, 34, e.s.z);
    e.flash.material.opacity = (e.s.flash || 0) * 0.8;
  }
  if (valleyFogGroup) valleyFogGroup.visible = !!isStraitsFog(sim.elapsedReal);
}

let straitsFogMesh = null;
function buildStraitsFog() {
  straitsFogMesh = null;
  if (!(LEVEL.fogWindows && LEVEL.fogWindows.length)) return;
  if (LEVEL.valleyFog) return;
  const geo = new THREE.CircleGeometry(90, 40);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xb8c8d4, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(8, 7.5, -8);
  mesh.scale.set(1, 1, 0.42);
  mesh.visible = false;
  mapVisuals.add(mesh);
  straitsFogMesh = mesh;
}
function syncStraitsFog() {
  if (!straitsFogMesh) return;
  const fog = isStraitsFog(sim.elapsedReal);
  straitsFogMesh.visible = !!fog;
  straitsFogMesh.material.opacity = fog ? 0.34 : 0;
}

function buildWater() {
  const biome = LEVEL.biome || {};
  if (LEVEL.river) {
    const samples = [];
    for (let z = -WORLD.half; z <= WORLD.half; z += 2) samples.push({ x: riverCenterX(z), z });
    const halfW = z => riverHalfWidth('main', z);
    mapVisuals.add(new THREE.Mesh(
      ribbonGeometry(samples, halfW, (x, z) => riverWaterY(z)),
      new THREE.MeshStandardMaterial({
        color: biome.river ?? 0x0d2430, roughness: 0.2, metalness: 0.55, side: THREE.DoubleSide
      })
    ));
    mapOverlay.add(new THREE.Mesh(
      ribbonGeometry(samples, halfW, (x, z) => riverWaterY(z) + 0.08),
      new THREE.MeshBasicMaterial({
        color: biome.riverMap ?? 0x143846, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false
      })
    ));
    const glintGeo = new THREE.BufferGeometry().setFromPoints(
      samples.map(pt => new THREE.Vector3(pt.x, riverWaterY(pt.z) + 0.12, pt.z))
    );
    mapOverlay.add(new THREE.Line(glintGeo, new THREE.LineBasicMaterial({
      color: 0x4a7686, transparent: true, opacity: 0.35, depthWrite: false
    })));
  }
  if (!buildOpenWater()) {
    for (const lake of LEVEL.lakes || []) buildLakeMesh(lake);
  }
  for (const stream of LEVEL.streams || []) {
    const pts = stream.id === 'culebra' ? CULEBRA_POINTS : stream.points;
    if (!pts || pts.length < 2) continue;
    const samples = resamplePolyline(pts, 2);
    const hw = (z, t) => (stream.id === 'culebra' ? 0.7 + 0.7 * Math.sqrt(t) : (stream.width ?? 2.6) / 2);
    const streamY = (x, z) => getTerrainHeight(x, z) + 0.35;
    mapVisuals.add(new THREE.Mesh(
      ribbonGeometry(samples, hw, streamY),
      new THREE.MeshStandardMaterial({
        color: biome.river ?? 0x0d2430, roughness: 0.2, metalness: 0.55, side: THREE.DoubleSide
      })
    ));
    mapOverlay.add(new THREE.Mesh(
      ribbonGeometry(samples, hw, (x, z) => streamY(x, z) + 0.1),
      new THREE.MeshBasicMaterial({
        color: biome.riverMap ?? 0x143846, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false
      })
    ));
  }
}

// One canvas atlas, four 64 px columns (v repeats along the road):
//   0 highway (edge lines + faint centre dash)   1 minor paved (edge lines)
//   2 dirt / gravel shoulder                     3 town street
let roadAtlasTex = null;
function roadAtlas() {
  if (roadAtlasTex) return roadAtlasTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const rnd = mulberry32(7331);
  const column = (i, base, specks, n) => {
    g.fillStyle = base;
    g.fillRect(i * 64, 0, 64, 256);
    for (let k = 0; k < n; k++) {
      g.fillStyle = specks[k % specks.length];
      g.fillRect(i * 64 + Math.floor(rnd() * 61), Math.floor(rnd() * 253), 1 + Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 3));
    }
  };
  column(0, '#191c20', ['#1f2226', '#141619'], 260);
  column(1, '#1b1d20', ['#212326', '#151719'], 260);
  column(2, '#2e2a22', ['#3a352b', '#25221b', '#423c30'], 460);
  column(3, '#1d1f22', ['#232528', '#17191b'], 220);
  g.fillStyle = '#8c8c82';            // highway edge lines
  g.fillRect(5, 0, 3, 256);
  g.fillRect(56, 0, 3, 256);
  g.fillStyle = '#9a8438';            // faint centre dash
  g.fillRect(31, 0, 2, 96);
  g.fillStyle = '#6a6a62';            // minor road edge lines
  g.fillRect(64 + 5, 0, 2, 256);
  g.fillRect(64 + 57, 0, 2, 256);
  g.fillStyle = 'rgba(18, 16, 12, 0.45)'; // wheel ruts on dirt
  g.fillRect(128 + 13, 0, 9, 256);
  g.fillRect(128 + 42, 0, 9, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  roadAtlasTex = tex;
  return tex;
}
const atlasCol = i => [(i * 64 + 3) / 256, (i * 64 + 61) / 256];

// Append a draped ribbon (with UVs) to a shared accumulator: { pos, uv, idx }.
function pushRibbon(acc, samples, halfWidth, yFn, u0, u1, vRepeat) {
  const base = acc.pos.length / 3;
  let dist = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const p = samples[i];
    if (i > 0) dist += Math.hypot(p.x - samples[i - 1].x, p.z - samples[i - 1].z);
    const y = yFn(p.x, p.z);
    acc.pos.push(p.x + nx * halfWidth, y, p.z + nz * halfWidth, p.x - nx * halfWidth, y, p.z - nz * halfWidth);
    acc.uv.push(u0, dist / vRepeat, u1, dist / vRepeat);
    if (i > 0) {
      const k = base + i * 2;
      acc.idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  }
}
function ribbonAccGeometry(acc) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  geo.setIndex(acc.idx);
  geo.computeVertexNormals();
  return geo;
}
function offsetSamples(samples, off) {
  return samples.map((p, i) => {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(samples.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: p.x - ((b.z - a.z) / len) * off, z: p.z + ((b.x - a.x) / len) * off };
  });
}

// All Nevada road surfaces, shoulders, town streets and dirt two-tracks in ONE mesh,
// plus one merged map-overlay ribbon and one overlay line set (3 draw calls, was 3 per road).
function buildDesertRoads() {
  const surf = { pos: [], uv: [], idx: [] };
  const over = { pos: [], uv: [], idx: [] };
  const lines = [];
  const lift = d => (x, z) => roadSurfaceY(x, z) + d;
  const [h0, h1] = atlasCol(0);
  const [m0, m1] = atlasCol(1);
  const [d0, d1] = atlasCol(2);
  const [s0, s1] = atlasCol(3);
  const addLine = (samples, d) => {
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1];
      const b = samples[i];
      lines.push(a.x, roadSurfaceY(a.x, a.z) + d, a.z, b.x, roadSurfaceY(b.x, b.z) + d, b.z);
    }
  };
  // Town street grids (same plan the buildings and the minimap use).
  for (const zn of LEVEL.populatedZones) {
    const plan = getTownPlan(zn);
    if (!plan) continue;
    for (const st of plan.streets) {
      const samples = resamplePolyline([{ x: st.ax, z: st.az }, { x: st.bx, z: st.bz }], 2);
      pushRibbon(surf, samples, 0.36, lift(0.11), s0, s1, 8);
      addLine(samples, 0.4);
    }
  }
  // Dirt two-tracks out to the off-road homesteads and the radio mast (visual only).
  for (const track of desertTracks(desertKeepouts())) {
    const samples = resamplePolyline(track, 2);
    for (const side of [-0.3, 0.3]) {
      pushRibbon(surf, offsetSamples(samples, side), 0.12, lift(0.09), (128 + 26) / 256, (128 + 38) / 256, 8);
    }
  }
  for (const road of LEVEL.roads) {
    const samples = resamplePolyline(road.points, 2);
    roadSamples[road.id] = samples;
    const hw = road.width / 2;
    if (road.surface === 'dirt') {
      pushRibbon(surf, samples, hw + 0.1, lift(0.15), d0, d1, 8);
    } else {
      pushRibbon(surf, samples, hw + 0.5, lift(0.08), d0, d1, 8); // gravel shoulder
      if (road.traffic) pushRibbon(surf, samples, hw, lift(0.16), h0, h1, 8);
      else pushRibbon(surf, samples, hw, lift(0.16), m0, m1, 8);
    }
    pushRibbon(over, samples, Math.max(1.15, road.width * 0.42), lift(0.28), 0, 1, 8);
    addLine(samples, 0.42);
  }
  mapVisuals.add(new THREE.Mesh(
    ribbonAccGeometry(surf),
    new THREE.MeshStandardMaterial({
      map: roadAtlas(), color: 0xffffff, roughness: 0.92, metalness: 0.03, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    })
  ));
  mapOverlay.add(new THREE.Mesh(
    ribbonAccGeometry(over),
    new THREE.MeshBasicMaterial({
      color: 0x555a60, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false
    })
  ));
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  mapOverlay.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({
    color: 0x555a60, transparent: true, opacity: 0.45, depthWrite: false
  })));
}

let roadSamples = {};
function buildRoads() {
  roadSamples = {};
  if (isDesertMap()) { buildDesertRoads(); return; }
  for (const road of LEVEL.roads) {
    const samples = resamplePolyline(road.points, 2);
    roadSamples[road.id] = samples;
    if (road.ferry) {
      const wake = samples.map(pt => new THREE.Vector3(pt.x, waterSurfaceAt(pt.x, pt.z) + 0.15, pt.z));
      mapOverlay.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(wake),
        new THREE.LineBasicMaterial({ color: 0x8aa0aa, transparent: true, opacity: 0.45, depthWrite: false })
      ));
      continue;
    }
    mapVisuals.add(new THREE.Mesh(
      ribbonGeometry(samples, road.width / 2, (x, z) => roadSurfaceY(x, z) + 0.15),
      new THREE.MeshStandardMaterial({
        color: 0x181b1f, roughness: 0.9, metalness: 0.05, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
      })
    ));
    mapOverlay.add(new THREE.Mesh(
      ribbonGeometry(samples, Math.max(1.15, road.width * 0.42), (x, z) => roadSurfaceY(x, z) + 0.28),
      new THREE.MeshBasicMaterial({
        color: 0x555a60, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false
      })
    ));
    const linePts = samples.map(pt => new THREE.Vector3(pt.x, roadSurfaceY(pt.x, pt.z) + 0.42, pt.z));
    mapOverlay.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(linePts),
      new THREE.LineBasicMaterial({ color: 0x555a60, transparent: true, opacity: 0.85, depthWrite: false })
    ));
  }
}

function distToRoads(x, z) {
  let best = Infinity;
  for (const road of LEVEL.roads) {
    for (let i = 1; i < road.points.length; i++) {
      best = Math.min(best, distToSegment({ x, z }, road.points[i - 1], road.points[i]));
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
function pineWant(x, z) {
  const rec = (LEVEL.terrain && LEVEL.terrain.recipe) || '';
  if (rec === 'mackinac') return 0.9;
  if (rec === 'crane') {
    const base = Math.exp(-(((x - 10) / 125) ** 2) - (((z - 10) / 125) ** 2));
    const hoos = Math.exp(-(((x - 40) / 110) ** 2) - (((z - 180) / 110) ** 2));
    return 0.12 + 0.78 * Math.max(base, hoos);
  }
  if (rec === 'dayton') return 0.07;
  return 0.5 + 0.5 * Math.sin(x * 0.035 + 1.3) * Math.cos(z * 0.04 - 0.7);
}

function buildPines() {
  const rec = (LEVEL.terrain && LEVEL.terrain.recipe) || '';
  const MAX = rec === 'mackinac' || rec === 'crane' ? 2200 : 1400;
  const geo = new THREE.ConeGeometry(0.85, 2.8, 5);
  geo.translate(0, 1.4, 0);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x0a120b }), MAX);
  const rand = mulberry32(1337);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const s = new THREE.Vector3();
  const pt = new THREE.Vector3();
  let count = 0;
  for (let tries = 0; tries < MAX * 6 && count < MAX; tries++) {
    const x = (rand() * 2 - 1) * (WORLD.half - 2);
    const z = (rand() * 2 - 1) * (WORLD.half - 2);
    const density = pineWant(x, z);
    if (rand() > density) continue;
    if (inWater(x, z) || inSand(x, z)) continue;
    if (LEVEL.river && Math.abs(x - riverCenterX(z)) < 12) continue;
    if (getTerrainHeight(x, z) > 22) continue;
    if (distToRoads(x, z) < 4) continue;
    if (LEVEL.populatedZones.some(zn => Math.hypot(x - zn.x, z - zn.z) < zn.radius * (zn.kind === 'town' ? 0.75 : 0.5))) continue;
    if (Math.hypot(x - AIR_BASE.x, z - AIR_BASE.z) < AIR_BASE.runway * 0.7) continue;
    const sc = (0.7 + rand() * 0.8) * (rec === 'mackinac' ? 1.5 : 1);
    pt.set(x, getTerrainHeight(x, z) - 0.2, z);
    eul.set((rand() - 0.5) * 0.2, rand() * TAU, (rand() - 0.5) * 0.2);
    q.setFromEuler(eul);
    s.set(sc, 0.6 + rand() * 1.2, sc);
    mesh.setMatrixAt(count++, m.compose(pt, q, s));
  }
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  mapVisuals.add(mesh);
}

// ---------------------------------------------------------------------------

let townLights = [];
let windowMesh;
let towerWindowMesh;
let beaconMesh;
let buildingMesh;
let lampPoleMesh;
let lampBulbMesh;
let settlementBuildings = [];
let lowBuildings = [];
let tallBuildings = [];
let beaconBuildings = [];
const WIN_PER = 3;
const TOWER_WIN_MAX = 2400;

function buildSettlements() {
// Towns & homesteads: building footprints, downtown highrises, window lights
// ---------------------------------------------------------------------------
function isDcKeepout(x, z) {
  if (inWater(x, z)) return true;
  if (!LEVEL.lenfant) return false;
  if (Math.abs(z - 18) < 10 && x > -48 && x < 68) return true;
  const marks = LEVEL.landmarks || [];
  for (const m of marks) {
    if ((m.kind === 'monument' || m.kind === 'capitol' || m.kind === 'memorial' || m.kind === 'whitehouse') &&
        Math.hypot(x - m.x, z - m.z) < 10) return true;
  }
  return false;
}
function skylineFor(z) {
  if (z.skyline) return z.skyline;
  if (z.highrise) return { high: 6, mid: 4 };
  return null;
}

  const desert = isDesertMap();
  const zoneBuildings = {}; // zoneId -> [{ x, z, w, d, h, rot, lit }]
for (const z of LEVEL.populatedZones) {
  const rand = mulberry32(hashString(z.id));
  const list = [];
  const q3plan = desert ? getTownPlan(z) : null;
  if (q3plan) {
    zoneBuildings[z.id] = q3plan.buildings.map(b => ({ ...b }));
    continue;
  }
  const spread = z.kind === 'town' ? z.radius * 0.5 : 4.5;
  for (let i = 0; i < z.blocks; i++) {
    let x;
    let zz;
    let rot = rand() * 0.3 - 0.15;
    if (z.mainStreet && i < z.blocks * 0.45) {
      const t = rand();
      const a = z.mainStreet.from;
      const b = z.mainStreet.to;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const nx = -(b.z - a.z) / len;
      const nz = (b.x - a.x) / len;
      const off = (rand() < 0.5 ? -1 : 1) * (2.2 + rand() * 1.6);
      x = a.x + (b.x - a.x) * t + nx * off;
      zz = a.z + (b.z - a.z) * t + nz * off;
      rot = -Math.atan2(b.z - a.z, b.x - a.x);
    } else {
      const ang = rand() * TAU;
      const dist = Math.sqrt(rand()) * spread;
      x = z.x + Math.cos(ang) * dist;
      zz = z.z + Math.sin(ang) * dist;
    }
    const town = z.kind === 'town';
    if (isDcKeepout(x, zz)) continue;
    list.push({
      x, z: zz, rot,
      w: 1.2 + rand() * (town ? 2.2 : 1.4),
      d: 1.2 + rand() * 1.6,
      h: town ? 0.9 + rand() * (rand() < 0.15 ? 3 : 1.4) : 0.8 + rand() * 0.6,
      lit: rand(),
      ...(desert ? { kind: 'ranch', roof: 'pitched' } : null)
    });
  }
  const plan = desert ? null : skylineFor(z);
  if (plan) {
    const total = plan.high + plan.mid;
    let added = 0;
    for (let tries = 0; tries < total * 10 && added < total; tries++) {
      const ang = rand() * TAU;
      const dist = 1.8 + Math.sqrt(rand()) * z.radius * 0.26;
      const x = z.x + Math.cos(ang) * dist;
      const zz = z.z + Math.sin(ang) * dist;
      if (isDcKeepout(x, zz)) continue;
      if (list.some(b => Math.hypot(b.x - x, b.z - zz) < 2.1)) continue;
      const high = added < plan.high;
      list.push({
        x, z: zz,
        rot: rand() * 0.2 - 0.1,
        w: 1.0 + rand() * 0.5,
        d: 1.0 + rand() * 0.5,
        h: high ? 6 + rand() * 6 : 3.6 + rand() * 2.2,
        lit: 0.15 + rand() * 0.6,
        tall: true
      });
      added++;
    }
  }
  zoneBuildings[z.id] = list;
}

const allBuildings = Object.values(zoneBuildings).flat();
  settlementBuildings = allBuildings;
  buildingMesh = new THREE.InstancedMesh(
  new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  new THREE.MeshLambertMaterial({ color: 0xffffff }),
  allBuildings.length
);
lowBuildings = allBuildings.filter(b => b.h <= 4);
  tallBuildings = allBuildings.filter(b => b.h > 4);
  windowMesh = new THREE.InstancedMesh(
  new THREE.BoxGeometry(0.55, 0.48, 0.22),
  new THREE.MeshBasicMaterial({ color: 0xffebb5 }),
  Math.max(1, lowBuildings.length) * WIN_PER
);
towerWindowMesh = new THREE.InstancedMesh(
  new THREE.BoxGeometry(0.1, 0.2, 0.04),
  new THREE.MeshBasicMaterial({ color: 0xffebb5 }),
  TOWER_WIN_MAX
);
beaconBuildings = allBuildings.filter(b => b.h > 8);
  beaconMesh = new THREE.InstancedMesh(
  new THREE.SphereGeometry(0.28, 8, 6),
  new THREE.MeshBasicMaterial({ color: 0xff2211 }),
  Math.max(1, beaconBuildings.length)
);
{
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  const rand = mulberry32(99);
  allBuildings.forEach((b, i) => {
    const y = getTerrainHeight(b.x, b.z) - 0.1;
    b.baseY = y;
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.rot);
    m.compose(new THREE.Vector3(b.x, y, b.z), q, new THREE.Vector3(b.w, b.h, b.d));
    buildingMesh.setMatrixAt(i, m);
    if (b.tone) col.setHSL(b.tone[0], b.tone[1], b.tone[2]);
    else if (b.h > 4) col.setHSL(0.58, 0.07, 0.16 + rand() * 0.08);
    else col.setHSL(0.08, 0.10, 0.22 + rand() * 0.12);
    buildingMesh.setColorAt(i, col);
  });
  buildingMesh.frustumCulled = false;
  windowMesh.frustumCulled = false;
  towerWindowMesh.frustumCulled = false;
  beaconMesh.frustumCulled = false;
  mapVisuals.add(buildingMesh, windowMesh, towerWindowMesh, beaconMesh);

  // Low-rise windows (3 per building)
  lowBuildings.forEach((b, bi) => {
    const y = b.baseY;
    const cs = Math.cos(b.rot);
    const sn = Math.sin(b.rot);
    b.windows = [];
    b.winBase = bi * WIN_PER;
    for (let k = 0; k < WIN_PER; k++) {
      const side = rand() < 0.5 ? 1 : -1;
      const lx = (rand() - 0.5) * b.w * 0.7;
      const ly = b.h * (0.3 + rand() * 0.45);
      const lz = side * (b.d / 2 + 0.04);
      const wx = b.x + lx * cs + lz * sn;
      const wz = b.z - lx * sn + lz * cs;
      b.windows.push({ pos: new THREE.Vector3(wx, y + ly, wz), th: rand() });
    }
  });

  // Highrise facade grids
  let tw = 0;
  tallBuildings.forEach(b => {
    const y = b.baseY;
    const cs = Math.cos(b.rot);
    const sn = Math.sin(b.rot);
    b.windows = [];
    b.winBase = tw;
    const floorH = 0.7;
    const faces = [
      { ox: 0, oz: 1, span: b.w, depth: b.d / 2 + 0.03 },
      { ox: 0, oz: -1, span: b.w, depth: b.d / 2 + 0.03 },
      { ox: 1, oz: 0, span: b.d, depth: b.w / 2 + 0.03 },
      { ox: -1, oz: 0, span: b.d, depth: b.w / 2 + 0.03 }
    ];
    for (const f of faces) {
      const cols = Math.max(1, Math.floor(f.span / 0.36));
      for (let c = 0; c < cols && tw < TOWER_WIN_MAX; c++) {
        const along = (c + 0.5) / cols - 0.5;
        for (let ly = 0.9; ly < b.h - 0.35 && tw < TOWER_WIN_MAX; ly += floorH) {
          const lx = f.ox === 0 ? along * f.span : f.ox * f.depth;
          const lz = f.oz === 0 ? along * f.span : f.oz * f.depth;
          const wx = b.x + lx * cs + lz * sn;
          const wz = b.z - lx * sn + lz * cs;
          b.windows.push({ pos: new THREE.Vector3(wx, y + ly, wz), th: rand() });
          tw += 1;
        }
      }
    }
    b.winCount = b.windows.length;
  });
  towerWindowMesh.count = tw;

  const bq = new THREE.Quaternion();
  beaconBuildings.forEach((b, i) => {
    b.beacon = new THREE.Vector3(b.x, b.baseY + b.h + 0.35, b.z);
    bq.identity();
    m.compose(b.beacon, bq, new THREE.Vector3(1, 1, 1));
    beaconMesh.setMatrixAt(i, m);
  });
  beaconMesh.count = beaconBuildings.length;
}

// Warm street glow over each town, scaled by civilian activity (high-pressure sodium)
townLights = LEVEL.populatedZones.filter(z => z.kind === 'town').map(z => {
    const light = new THREE.PointLight(0xffb366, 0, 90, 2);
    light.position.set(z.x, getTerrainHeight(z.x, z.z) + 8, z.z);
    mapVisuals.add(light);
    return light;
  });

// Highway / downtown lamps (instanced poles + bulbs, no PointLights)
const downtownZones = LEVEL.populatedZones.filter(z => skylineFor(z));
  function inDowntown(x, z) {
    return downtownZones.some(zn => Math.hypot(x - zn.x, z - zn.z) < zn.radius * 0.48);
  }
  const lampPoles = [];
  {
  const seen = [];
  for (const road of LEVEL.roads) {
    if (!road.lamps) continue;
    const samples = roadSamples[road.id];
    if (!samples || samples.length < 2) continue;
    let acc = 0;
    let side = 1;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1];
      const b = samples[i];
      const seg = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const dx = (b.x - a.x) / seg;
      const dz = (b.z - a.z) / seg;
      acc += seg;
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const spacing = inDowntown(midX, midZ) ? 3 : 12;
      if (acc < spacing) continue;
      acc = 0;
      const ox = -dz * (road.width * 0.5 + 0.45) * side;
      const oz = dx * (road.width * 0.5 + 0.45) * side;
      const x = b.x + ox;
      const z = b.z + oz;
      if (Math.abs(x - riverCenterX(z)) < 11) continue;
      if (seen.some(p => Math.hypot(p.x - x, p.z - z) < spacing * 0.6)) continue;
      seen.push({ x, z });
      lampPoles.push({ x, z, y: roadSurfaceY(x, z), h: 2.0 });
      side *= -1;
    }
  }
  if (desert) {
    for (const zn of LEVEL.populatedZones) {
      const plan = getTownPlan(zn);
      if (!plan) continue;
      for (const lp of plan.lamps) {
        if (seen.some(p => Math.hypot(p.x - lp.x, p.z - lp.z) < 2.2)) continue;
        seen.push({ x: lp.x, z: lp.z });
        lampPoles.push({ x: lp.x, z: lp.z, y: roadSurfaceY(lp.x, lp.z), h: 1.8 });
      }
    }
  }
}
lampPoleMesh = new THREE.InstancedMesh(
  new THREE.CylinderGeometry(0.05, 0.06, 1, 5).translate(0, 0.5, 0),
  new THREE.MeshLambertMaterial({ color: 0x111111 }),
  Math.max(1, lampPoles.length)
);
lampBulbMesh = new THREE.InstancedMesh(
  new THREE.SphereGeometry(0.22, 6, 6),
  new THREE.MeshBasicMaterial({ color: 0xffd280, transparent: true, opacity: 0.95, depthWrite: false }),
  Math.max(1, lampPoles.length)
);
{
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  lampPoles.forEach((lp, i) => {
    q.identity();
    m.compose(new THREE.Vector3(lp.x, lp.y, lp.z), q, new THREE.Vector3(1, lp.h, 1));
    lampPoleMesh.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(lp.x, lp.y + lp.h + 0.05, lp.z), q, new THREE.Vector3(1, 1, 1));
    lampBulbMesh.setMatrixAt(i, m);
  });
  lampPoleMesh.count = lampPoles.length;
  lampBulbMesh.count = lampPoles.length;
  lampPoleMesh.frustumCulled = false;
  lampBulbMesh.frustumCulled = false;
  mapVisuals.add(lampPoleMesh, lampBulbMesh);
}

}

let lastActivity = -1;
const _wm = new THREE.Matrix4();
const _wq = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
function syncTownLights(activity) {
  if (Math.abs(activity - lastActivity) < 0.005) return;
  lastActivity = activity;
  lowBuildings.forEach(b => {
    _wq.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.rot);
    for (let k = 0; k < WIN_PER; k++) {
      const w = b.windows[k];
      const on = b.lit <= activity && w.th <= 0.35 + activity * 0.65;
      windowMesh.setMatrixAt(b.winBase + k, on ? _wm.compose(w.pos, _wq, _one) : _zero);
    }
  });
  windowMesh.instanceMatrix.needsUpdate = true;
  let ti = 0;
  tallBuildings.forEach(b => {
    _wq.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.rot);
    for (const w of b.windows) {
      const on = b.lit <= activity && w.th <= 0.28 + activity * 0.7;
      towerWindowMesh.setMatrixAt(ti++, on ? _wm.compose(w.pos, _wq, _one) : _zero);
    }
  });
  towerWindowMesh.instanceMatrix.needsUpdate = true;
  for (const l of townLights) l.intensity = 3.5 * activity;
}

const _bm = new THREE.Matrix4();
const _bq = new THREE.Quaternion();
let lastBeaconOn = null;
function syncBeacons(t) {
  const on = (t % 3) < 2;
  if (on === lastBeaconOn) return;
  lastBeaconOn = on;
  const s = on ? _one : new THREE.Vector3(0, 0, 0);
  beaconBuildings.forEach((b, i) => {
    _bm.compose(b.beacon, _bq, s);
    beaconMesh.setMatrixAt(i, _bm);
  });
  beaconMesh.instanceMatrix.needsUpdate = true;
}

function buildCorridors() {
  for (const hw of LEVEL.superHighways) {
    const air = [];
    const ground = [];
    for (let i = 0; i <= 96; i++) {
      const pt = corridorPoint(hw, i / 96);
      air.push(new THREE.Vector3(pt.x, pt.y, pt.z));
      ground.push(new THREE.Vector3(pt.x, getTerrainHeight(pt.x, pt.z) + 0.4, pt.z));
    }
    const airLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(air),
      new THREE.LineDashedMaterial({ color: 0x6ed2ff, dashSize: 3, gapSize: 4, transparent: true, opacity: 0.6 })
    );
    airLine.computeLineDistances();
    const groundLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ground),
      new THREE.LineDashedMaterial({ color: 0x6ed2ff, dashSize: 1.5, gapSize: 5, transparent: true, opacity: 0.18 })
    );
    groundLine.computeLineDistances();
    mapOverlay.add(airLine, groundLine);
  }
}

// Draped overlays: lines / discs that hug the terrain. Exported so renderMap
// can build its own (sensor footprint, drop-line ground ticks).
// ---------------------------------------------------------------------------
export function drapedLine(segments, color, opacity = 1) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((segments + 1) * 3), 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  line.userData.segments = segments;
  line.frustumCulled = false;
  return line;
}

export function setDrapedArc(line, cx, cz, r, lift = 0.5, start = 0, sweep = TAU) {
  const n = line.userData.segments;
  const a = line.geometry.attributes.position;
  for (let i = 0; i <= n; i++) {
    const ang = start + (sweep * i) / n;
    const x = cx + Math.cos(ang) * r;
    const z = cz + Math.sin(ang) * r;
    a.setXYZ(i, x, getTerrainHeight(x, z) + lift, z);
  }
  a.needsUpdate = true;
}

const DISC_RINGS = 5;
const DISC_SEGS = 48;
function drapedDisc(color) {
  const count = 1 + DISC_RINGS * DISC_SEGS;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  // Vertex colour = falloff weight (additive blend: dark = transparent)
  const weights = new Float32Array(count * 3);
  const idx = [];
  for (let r = 0; r < DISC_RINGS; r++) {
    const w = 1 - (r + 1) / DISC_RINGS * 0.85;
    for (let s = 0; s < DISC_SEGS; s++) {
      const v = 1 + r * DISC_SEGS + s;
      weights.set([w, w, w], v * 3);
      const sn = (s + 1) % DISC_SEGS;
      if (r === 0) idx.push(0, 1 + sn, v);
      else {
        const pv = 1 + (r - 1) * DISC_SEGS + s;
        const pn = 1 + (r - 1) * DISC_SEGS + sn;
        idx.push(pv, pn, v, pn, 1 + r * DISC_SEGS + sn, v);
      }
    }
  }
  weights.set([1, 1, 1], 0);
  geo.setAttribute('color', new THREE.BufferAttribute(weights, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  }));
  mesh.frustumCulled = false;
  return mesh;
}

function setDrapedDisc(mesh, cx, cz, radius, lift = 0.45) {
  const a = mesh.geometry.attributes.position;
  a.setXYZ(0, cx, getTerrainHeight(cx, cz) + lift, cz);
  for (let r = 0; r < DISC_RINGS; r++) {
    const rr = (radius * (r + 1)) / DISC_RINGS;
    for (let s = 0; s < DISC_SEGS; s++) {
      const ang = (s / DISC_SEGS) * TAU;
      const x = cx + Math.cos(ang) * rr;
      const z = cz + Math.sin(ang) * rr;
      a.setXYZ(1 + r * DISC_SEGS + s, x, getTerrainHeight(x, z) + lift, z);
    }
  }
  a.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Witness / sighting radius overlays (map only), driven by sim.exposure
// ---------------------------------------------------------------------------
const AMBER = new THREE.Color(0xffb048);
const RED = new THREE.Color(0xff5246);

let zoneFx = [];
function buildZoneFx() {
  zoneFx = LEVEL.populatedZones.map(z => {
    const fx = {
      zone: z,
      fill: drapedDisc(AMBER),
      edge: drapedLine(96, 0xffba5a, 0.5),
      warn: drapedLine(96, 0xff5252, 0),
      progress: [drapedLine(64, 0xff5246, 1), drapedLine(64, 0xff5246, 1)]
    };
    mapOverlay.add(fx.fill, fx.edge, fx.warn, ...fx.progress);
    return fx;
  });
}

function buildSpecialOverlays() {
  for (const zone of LEVEL.specialZones || []) {
    if (zone.kind === 'forest' || zone.kind === 'water') continue;
    const isP56 = zone.noFly === 'p56';
    const isFrz = zone.noFly === 'frz';
    const edgeCol = isP56 ? 0xff4a40 : isFrz ? 0xffa83a : zone.jam ? 0x7aa0d4 : zone.safeEngage ? 0x7dcd7d : 0xd4a45a;
    const fillCol = isP56 ? 0xc02820 : isFrz ? 0xc07a1c : zone.jam ? 0x3a5a8a : zone.safeEngage ? 0x3c7a4a : 0xc4a05a;
    const edge = drapedLine(96, edgeCol, 0.7);
    setDrapedArc(edge, zone.x, zone.z, zone.radius, 0.7);
    mapOverlay.add(edge);
    const fill = drapedDisc(fillCol);
    setDrapedDisc(fill, zone.x, zone.z, zone.radius, 0.4);
    fill.material.color.multiplyScalar(0.12);
    mapOverlay.add(fill);
  }
}

function buildLandmarks() {
  for (const mark of LEVEL.landmarks || []) {
    if (mark.kind === 'rocket') {
      const y = getTerrainHeight(mark.x, mark.z);
      const h = mark.h || 40;
      const g = new THREE.Group();
      const mats = [0xd8d8d0, 0x1a1a1a, 0xd8d8d0];
      let yy = 0;
      [[1.6, h * 0.5], [1.3, h * 0.3], [0.9, h * 0.2]].forEach(([r, seg], i) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, seg, 10),
          new THREE.MeshLambertMaterial({ color: mats[i] }));
        m.position.y = yy + seg / 2;
        yy += seg;
        g.add(m);
      });
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.9, 4, 10), new THREE.MeshLambertMaterial({ color: 0x2a2a2a }));
      tip.position.y = yy + 2;
      g.add(tip);
      g.position.set(mark.x, y, mark.z);
      mapVisuals.add(g);
    } else if (mark.kind === 'plant') {
      const y = getTerrainHeight(mark.x, mark.z);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(6, mark.h || 5, 4),
          new THREE.MeshLambertMaterial({ color: 0x3a3c3e }));
        b.position.set(mark.x + (i - 1) * 7, y + (mark.h || 5) / 2, mark.z + (i % 2) * 3);
        mapVisuals.add(b);
      }
    } else if (mark.kind === 'bridge') {
      const y = getTerrainHeight(mark.x, mark.z) + 1.2;
      const b = new THREE.Mesh(new THREE.BoxGeometry(mark.length || 24, 0.4, 2.4),
        new THREE.MeshLambertMaterial({ color: 0x4a4c50 }));
      b.position.set(mark.x, y, mark.z);
      mapVisuals.add(b);
    } else if (mark.kind === 'runway') {
      const y = getTerrainHeight(mark.x, mark.z) + 0.12;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(mark.length || 48, 0.18, mark.width || 5),
        new THREE.MeshLambertMaterial({ color: 0x1a1c1f })
      );
      mesh.position.set(mark.x, y, mark.z);
      mesh.rotation.y = -(mark.heading || 0);
      mapVisuals.add(mesh);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry((mark.length || 48) * 0.9, 0.04, 0.35),
        new THREE.MeshBasicMaterial({ color: 0xc8c4b0 })
      );
      stripe.position.set(mark.x, y + 0.12, mark.z);
      stripe.rotation.y = -(mark.heading || 0);
      mapVisuals.add(stripe);
    } else if (mark.kind === 'tower') {
      const y = getTerrainHeight(mark.x, mark.z);
      const h = mark.h || 8;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.4, h, 6),
        new THREE.MeshLambertMaterial({ color: 0x3a3d32 })
      );
      pole.position.set(mark.x, y + h / 2, mark.z);
      mapVisuals.add(pole);
      const deck = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 1.6, 0.3, 8),
        new THREE.MeshLambertMaterial({ color: 0x2a2c24 })
      );
      deck.position.set(mark.x, y + h, mark.z);
      mapVisuals.add(deck);
      const light = glowSprite(0xffd080, 4, 0.7);
      light.position.set(mark.x, y + h + 0.8, mark.z);
      mapVisuals.add(light);
    } else if (mark.kind === 'bridge') {
      buildBridge(mark);
    } else if (mark.kind === 'hangar') {
      buildHangar(mark);
    } else if (mark.kind === 'radar') {
      buildRadar(mark);
    } else if (mark.kind === 'monument') {
      buildMonument(mark);
    } else if (mark.kind === 'capitol') {
      buildCapitol(mark);
    } else if (mark.kind === 'memorial') {
      buildMemorial(mark);
    } else if (mark.kind === 'whitehouse') {
      buildWhiteHouse(mark);
    } else if (mark.kind === 'pentagon') {
      buildPentagon(mark);
    }
  }
}

function litMat(color = 0x8a8a84) {
  return new THREE.MeshLambertMaterial({ color, emissive: 0x4a4638, emissiveIntensity: 0.7 });
}

function buildMonument(mark) {
  const y = getTerrainHeight(mark.x, mark.z);
  const h = mark.h || 54;
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(116, 20),
    new THREE.MeshBasicMaterial({ color: 0x2a3a22, transparent: true, opacity: 0.55, depthWrite: false })
  );
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(10, getTerrainHeight(10, 18) + 0.15, 18);
  mapVisuals.add(lawn);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.6, h, 4), litMat(0xf2efe0));
  shaft.position.set(mark.x, y + h / 2, mark.z);
  shaft.rotation.y = Math.PI / 4;
  mapVisuals.add(shaft);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.4, 4), litMat(0xe0ddd0));
  cap.position.set(mark.x, y + h + 1.2, mark.z);
  cap.rotation.y = Math.PI / 4;
  mapVisuals.add(cap);
  const beacon = glowSprite(0xff3a2a, 12, 1.0);
  beacon.position.set(mark.x, y + h + 3, mark.z);
  mapVisuals.add(beacon);
  const glow = glowSprite(0xfff0c0, 18, 0.5);
  glow.position.set(mark.x, y + h * 0.5, mark.z);
  mapVisuals.add(glow);
}

function buildCapitol(mark) {
  const y = getTerrainHeight(mark.x, mark.z);
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(22, 5, 7), litMat(0xc8c6bc));
  base.position.y = 2.5;
  g.add(base);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 3, 12), litMat(0xd8d6cc));
  drum.position.y = 6.5;
  g.add(drum);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), litMat(0xe4e2d8));
  dome.position.y = 8;
  g.add(dome);
  const lantern = glowSprite(0xffe8b0, 5, 0.8);
  lantern.position.y = 11.6;
  g.add(lantern);
  g.position.set(mark.x, y, mark.z);
  g.rotation.y = -(mark.heading || 0);
  mapVisuals.add(g);
}

function buildMemorial(mark) {
  const y = getTerrainHeight(mark.x, mark.z);
  const g = new THREE.Group();
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(13, 1.6, 9), litMat(0xc8c6bc));
  plinth.position.y = 0.8;
  g.add(plinth);
  const block = new THREE.Mesh(new THREE.BoxGeometry(11, 5, 7), litMat(0xd6d4c8));
  block.position.y = 4.1;
  g.add(block);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12, 0.8, 8), litMat(0xe0ded2));
  roof.position.y = 7;
  g.add(roof);
  const glow = glowSprite(0xffeab8, 10, 0.5);
  glow.position.y = 4;
  g.add(glow);
  g.position.set(mark.x, y, mark.z);
  g.rotation.y = -(mark.heading || 0);
  mapVisuals.add(g);
}

function buildWhiteHouse(mark) {
  const y = getTerrainHeight(mark.x, mark.z);
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(10, 3.4, 5), litMat(0xe4e2dc));
  body.position.y = 1.7;
  g.add(body);
  const portico = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3, 2), litMat(0xeeece6));
  portico.position.set(0, 1.6, 3.2);
  g.add(portico);
  const glow = glowSprite(0xfff4d0, 8, 0.5);
  glow.position.y = 3;
  g.add(glow);
  g.position.set(mark.x, y, mark.z);
  g.rotation.y = -(mark.heading || 0);
  mapVisuals.add(g);
}

function buildPentagon(mark) {
  const y = getTerrainHeight(mark.x, mark.z);
  const R = mark.r || 14;
  const h = mark.h || 6;
  const ring = (rad) => {
    const out = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      out.push(new THREE.Vector2(Math.cos(a) * rad, Math.sin(a) * rad));
    }
    return out;
  };
  const outer = ring(R);
  const shape = new THREE.Shape(outer);
  const hole = new THREE.Path(ring(R * 0.62));
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, litMat(0x6a6a66));
  mesh.position.set(mark.x, y + h, mark.z);
  mapVisuals.add(mesh);
  const edgePts = outer.map(p => new THREE.Vector3(mark.x + p.x, y + h + 0.2, mark.z + p.y));
  const edge = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(edgePts),
    new THREE.LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.9 })
  );
  mapVisuals.add(edge);
  const inner = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(ring(R * 0.62).map(p => new THREE.Vector3(mark.x + p.x, y + h + 0.2, mark.z + p.y))),
    new THREE.LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.6 })
  );
  mapVisuals.add(inner);
  for (const p of outer) {
    const s = glowSprite(0xffc070, 4, 0.6);
    s.position.set(mark.x + p.x, y + h + 0.6, mark.z + p.y);
    mapVisuals.add(s);
  }
}

function buildLenfantGrid() {
  const inWater = (x, z) => (typeof waterSurfaceAt === 'function') && inLake(x, z);
  const mat = new THREE.LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.2 });
  const matDense = new THREE.LineBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0.32 });
  const mallStrip = (x, z) => Math.abs(z - 18) < 6 && x > -45 && x < 65;
  const addSeg = (a, b, m) => {
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    if (inWater(mx, mz) || mallStrip(mx, mz)) return;
    const pa = new THREE.Vector3(a.x, getTerrainHeight(a.x, a.z) + 0.3, a.z);
    const pb = new THREE.Vector3(b.x, getTerrainHeight(b.x, b.z) + 0.3, b.z);
    mapVisuals.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([pa, pb]), m));
  };
  const step = 10;
  // Orthogonal core
  for (let x = -70; x <= 90; x += step) {
    for (let z = -50; z < 70; z += step) {
      addSeg({ x, z }, { x, z: z + step }, mat);
    }
  }
  for (let z = -50; z <= 70; z += step) {
    for (let x = -70; x < 90; x += step) {
      addSeg({ x, z }, { x: x + step, z }, mat);
    }
  }
  // Diagonal avenues radiating from Capitol / White House
  const hubs = [{ x: 50, z: 18 }, { x: -20, z: 0 }, { x: 0, z: 18 }];
  for (const hub of hubs) {
    for (const ang of [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
      let prev = { x: hub.x, z: hub.z };
      for (let i = 1; i <= 7; i++) {
        const next = { x: hub.x + Math.cos(ang) * i * 8, z: hub.z + Math.sin(ang) * i * 8 };
        addSeg(prev, next, mat);
        prev = next;
      }
    }
  }
  // Denser downtown blocks
  for (let x = -10; x <= 40; x += 5) {
    for (let z = -20; z < 20; z += 5) {
      addSeg({ x, z }, { x, z: z + 5 }, matDense);
      addSeg({ x, z }, { x: x + 5, z }, matDense);
    }
  }
  // Rosslyn highrise cluster
  for (let i = 0; i < 9; i++) {
    const bx = -75 + (i % 3) * 5 - 5;
    const bz = -55 + Math.floor(i / 3) * 5 - 5;
    const h = 5 + ((i * 7) % 5) * 1.6;
    const y = getTerrainHeight(bx, bz);
    const b = new THREE.Mesh(new THREE.BoxGeometry(3, h, 3), litMat(0x6a6a70));
    b.position.set(bx, y + h / 2, bz);
    mapVisuals.add(b);
    const g = glowSprite(0xffc878, 4, 0.45);
    g.position.set(bx, y + h + 0.5, bz);
    mapVisuals.add(g);
  }
  // Lit beltway / interstate corridors
  const ribbonMat = new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.55 });
  for (const road of LEVEL.roads || []) {
    if (!/495|395|66/.test(road.id + ' ' + (road.label || ''))) continue;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const ya = getTerrainHeight(a.x, a.z) + 0.25;
      const yb = getTerrainHeight(b.x, b.z) + 0.25;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 1.1), ribbonMat);
      rib.position.set((a.x + b.x) / 2, (ya + yb) / 2, (a.z + b.z) / 2);
      rib.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      mapVisuals.add(rib);
      const gl = glowSprite(0xffb050, 6, 0.3);
      gl.position.set((a.x + b.x) / 2, (ya + yb) / 2 + 0.4, (a.z + b.z) / 2);
      mapVisuals.add(gl);
    }
  }
}

function buildBridge(mark) {
  const x0 = mark.x0, z0 = mark.z0, x1 = mark.x1, z1 = mark.z1;
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz) || 1;
  const midX = (x0 + x1) / 2, midZ = (z0 + z1) / 2;
  const deckY = mark.deck ?? 9.5;
  const width = mark.width ?? 3.4;
  const yaw = -Math.atan2(dx, dz);
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.45, len),
    new THREE.MeshLambertMaterial({ color: 0x2a2e34 })
  );
  deck.position.set(midX, deckY, midZ);
  deck.rotation.y = yaw;
  mapVisuals.add(deck);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.06, len * 0.98),
    new THREE.MeshBasicMaterial({ color: 0xc8c4a0 })
  );
  stripe.position.set(midX, deckY + 0.28, midZ);
  stripe.rotation.y = yaw;
  mapVisuals.add(stripe);
  const towerH = mark.h || 28;
  const tPos = [0.28, 0.72];
  for (const s of tPos) {
    const tx = x0 + dx * s, tz = z0 + dz * s;
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(width * 1.15, towerH, 2.4),
      new THREE.MeshLambertMaterial({ color: 0x9aa0a8, emissive: 0x3a3420, emissiveIntensity: 0.18 })
    );
    tower.position.set(tx, deckY + towerH / 2 - 1, tz);
    tower.rotation.y = yaw;
    mapVisuals.add(tower);
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(width * 2.4, 0.5, 1.3),
      new THREE.MeshLambertMaterial({ color: 0x4a5058 })
    );
    arm.position.set(tx, deckY + towerH - 2, tz);
    arm.rotation.y = yaw;
    mapVisuals.add(arm);
    const light = glowSprite(0xffe8a0, 14, 1);
    light.position.set(tx, deckY + towerH + 1.2, tz);
    mapVisuals.add(light);
  }
  const px = (-dz / len) * (width * 0.5 + 0.25);
  const pz = (dx / len) * (width * 0.5 + 0.25);
  const cableY = s => {
    if (s <= 0.28) {
      const u = s / 0.28;
      return deckY + 2 + (towerH - 4) * (1 - (1 - u) * (1 - u));
    }
    if (s >= 0.72) {
      const u = (s - 0.72) / 0.28;
      return deckY + 2 + (towerH - 4) * (1 - u * u);
    }
    const u = (s - 0.28) / 0.44;
    return deckY + towerH - 2 - 8 * 4 * u * (1 - u);
  };
  for (const sign of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const s = i / 40;
      pts.push(new THREE.Vector3(x0 + dx * s + px * sign, cableY(s), z0 + dz * s + pz * sign));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    mapVisuals.add(new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: 0xc8c0a0, transparent: true, opacity: 0.9
    })));
  }
  for (let i = 1; i < 28; i++) {
    const s = i / 28;
    const lamp = glowSprite(0xffe8b0, 8, 1);
    lamp.position.set(x0 + dx * s, deckY + 1.6, z0 + dz * s);
    mapVisuals.add(lamp);
  }
  const glowSamples = [];
  for (let i = 0; i <= 24; i++) {
    const s = i / 24;
    glowSamples.push({ x: x0 + dx * s, z: z0 + dz * s });
  }
  mapOverlay.add(new THREE.Mesh(
    ribbonGeometry(glowSamples, Math.max(4.2, width * 1.1), (x, z) => deckY + 0.5),
    new THREE.MeshBasicMaterial({
      color: 0xffd890, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false,
      blending: THREE.AdditiveBlending
    })
  ));
  mapVisuals.add(new THREE.Mesh(
    ribbonGeometry(glowSamples, width * 0.2, (x, z) => deckY + 0.55),
    new THREE.MeshBasicMaterial({
      color: 0xfff3c8, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false
    })
  ));
}

function buildHangar(mark) {
  const y = getTerrainHeight(mark.x, mark.z);
  const len = mark.length || 18, w = mark.width || 10, h = mark.h || 7;
  const mat = new THREE.MeshLambertMaterial({ color: 0x3a3e36 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, len), mat);
  body.position.set(mark.x, y + h / 2, mark.z);
  body.rotation.y = -(mark.heading || 0);
  mapVisuals.add(body);
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.8, 0.5, len + 0.6),
    new THREE.MeshLambertMaterial({ color: 0x2a2e28 })
  );
  roof.position.set(mark.x, y + h + 0.2, mark.z);
  roof.rotation.y = -(mark.heading || 0);
  mapVisuals.add(roof);
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.85, h * 0.7, 0.2),
    new THREE.MeshLambertMaterial({ color: 0x1a1c18, emissive: 0x3a2a10, emissiveIntensity: 0.25 })
  );
  const hx = Math.sin(-(mark.heading || 0)) * (len / 2 + 0.15);
  const hz = Math.cos(-(mark.heading || 0)) * (len / 2 + 0.15);
  door.position.set(mark.x + hx, y + h * 0.4, mark.z + hz);
  door.rotation.y = -(mark.heading || 0);
  mapVisuals.add(door);
  const light = glowSprite(0xffc070, 7, 0.75);
  light.position.set(mark.x, y + h + 2.2, mark.z);
  mapVisuals.add(light);
}

function buildRadar(mark) {
  const y = getTerrainHeight(mark.x, mark.z);
  const h = mark.h || 14;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.5, h, 6),
    new THREE.MeshLambertMaterial({ color: 0x4a4e48 })
  );
  pole.position.set(mark.x, y + h / 2, mark.z);
  mapVisuals.add(pole);
  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 2.4, 0.25, 12),
    new THREE.MeshLambertMaterial({ color: 0x8a9088, emissive: 0x204030, emissiveIntensity: 0.35 })
  );
  dish.position.set(mark.x, y + h, mark.z);
  dish.rotation.x = 0.4;
  mapVisuals.add(dish);
  const light = glowSprite(0x7dffb0, 6, 0.85);
  light.position.set(mark.x, y + h + 1.4, mark.z);
  mapVisuals.add(light);
}

function buildUrbanGlow() {
  if ((LEVEL.heatScale || 1) < 1.15) return;
  const rand = mulberry32(4242);
  for (const z of LEVEL.populatedZones || []) {
    if (z.kind !== 'town') continue;
    const n = Math.round(22 * (z.weight || 1) * Math.max(1, z.radius / 36));
    for (let i = 0; i < n; i++) {
      const ang = rand() * TAU;
      const dist = Math.sqrt(rand()) * z.radius * 0.72;
      const x = z.x + Math.cos(ang) * dist;
      const zz = z.z + Math.sin(ang) * dist;
      const s = glowSprite(0xffc070, 3.2 + rand() * 5.5, 0.4 + rand() * 0.35);
      s.position.set(x, getTerrainHeight(x, zz) + 1.8 + rand() * 7, zz);
      mapVisuals.add(s);
    }
  }
}

function buildFarmGrid() {
  const g = LEVEL.farmGrid;
  if (!g) return;
  const mat = new THREE.LineBasicMaterial({ color: 0x6a7a50, transparent: true, opacity: 0.48, depthWrite: false });
  const skipR = g.skipRadius || 0;
  const cx = 10, cz = 10;
  const addRun = (pts) => {
    if (pts.length < 2) return;
    mapOverlay.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
  };
  for (let x = g.x0; x <= g.x1; x += g.step) {
    let run = [];
    for (let z = g.z0; z <= g.z1; z += 8) {
      if (Math.hypot(x - cx, z - cz) < skipR || inWater(x, z) || inIsland(x, z)) {
        addRun(run); run = [];
        continue;
      }
      run.push(new THREE.Vector3(x, getTerrainHeight(x, z) + 0.32, z));
    }
    addRun(run);
  }
  for (let z = g.z0; z <= g.z1; z += g.step) {
    let run = [];
    for (let x = g.x0; x <= g.x1; x += 8) {
      if (Math.hypot(x - cx, z - cz) < skipR || inWater(x, z) || inIsland(x, z)) {
        addRun(run); run = [];
        continue;
      }
      run.push(new THREE.Vector3(x, getTerrainHeight(x, z) + 0.32, z));
    }
    addRun(run);
  }
}

function buildMetroGrid() {
  const zones = LEVEL.populatedZones || [];
  const hub = id => zones.find(z => z.id === id);
  const names = ['dayton', 'kettering', 'huberheights', 'fairborn'].map(hub).filter(Boolean);
  if (names.length < 3) return;
  const minX = Math.min(...names.map(z => z.x)) - 25, maxX = Math.max(...names.map(z => z.x)) + 25;
  const minZ = Math.min(...names.map(z => z.z)) - 25, maxZ = Math.max(...names.map(z => z.z)) + 25;
  // sprawl weight: near the segments joining the four hubs
  const segs = [[0, 1], [0, 2], [2, 3], [0, 3]].filter(s => names[s[0]] && names[s[1]]);
  const sprawl = (x, z) => {
    let best = 1e9;
    for (const [a, b] of segs) {
      const A = names[a], B = names[b];
      const dx = B.x - A.x, dz = B.z - A.z, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - A.x) * dx + (z - A.z) * dz) / l2));
      best = Math.min(best, Math.hypot(x - (A.x + t * dx), z - (A.z + t * dz)));
    }
    for (const zn of names) best = Math.min(best, Math.max(0, Math.hypot(x - zn.x, z - zn.z) - zn.radius * 0.6));
    return Math.max(0, 1 - best / 42);
  };
  const skip = (x, z) => {
    if (Math.hypot(x - AIR_BASE.x, z - AIR_BASE.z) < AIR_BASE.runway * 0.75) return true;
    if (LEVEL.river && Math.abs(x - riverCenterX(z)) < 8) return true;
    return inWater(x, z);
  };
  // street grid lines
  const pos = [];
  const sp = 12;
  const addLine = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const k = Math.max(1, Math.round(len / 4));
    let prev = null;
    for (let i = 0; i <= k; i++) {
      const x = x0 + (x1 - x0) * i / k, z = z0 + (z1 - z0) * i / k;
      const ok = sprawl(x, z) > 0.18 && !skip(x, z);
      if (prev && ok) pos.push(prev[0], getTerrainHeight(prev[0], prev[1]) + 0.35, prev[1], x, getTerrainHeight(x, z) + 0.35, z);
      prev = ok ? [x, z] : null;
    }
  };
  for (let x = Math.ceil(minX / sp) * sp; x <= maxX; x += sp) addLine(x, minZ, x, maxZ);
  for (let z = Math.ceil(minZ / sp) * sp; z <= maxZ; z += sp) addLine(minX, z, maxX, z);
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    mapOverlay.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({
      color: 0xc88a3c, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending
    })));
  }
  // suburban buildings and glows
  const rand = mulberry32(4242);
  const bgeo = new THREE.BoxGeometry(1, 1, 1);
  bgeo.translate(0, 0.5, 0);
  const MAXB = 900;
  const bm = new THREE.InstancedMesh(bgeo, new THREE.MeshLambertMaterial({ color: 0x2a2824, emissive: 0x3a2810, emissiveIntensity: 0.5 }), MAXB);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  let cnt = 0;
  for (let t = 0; t < 6000 && cnt < MAXB; t++) {
    const x = minX + rand() * (maxX - minX), z = minZ + rand() * (maxZ - minZ);
    const w = sprawl(x, z);
    if (w < 0.2 || rand() > w * 0.7 || skip(x, z)) continue;
    const h = 1.2 + rand() * 2.6;
    pv.set(x, getTerrainHeight(x, z), z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() < 0.5 ? 0 : Math.PI / 2);
    sv.set(1.6 + rand() * 1.8, h, 1.6 + rand() * 1.8);
    bm.setMatrixAt(cnt++, m4.compose(pv, q, sv));
    if (rand() < 0.22) {
      const g = glowSprite(0xffb460, 4.5, 0.55);
      g.position.set(x, pv.y + h + 0.8, z);
      mapVisuals.add(g);
    }
  }
  bm.count = cnt;
  bm.instanceMatrix.needsUpdate = true;
  mapVisuals.add(bm);
  // lit I-75 / I-70 corridors
  for (const road of LEVEL.roads || []) {
    if (road.id !== 'I-75' && road.id !== 'I-70') continue;
    const samples = [];
    const P = road.points;
    for (let i = 1; i < P.length; i++) {
      const k = 10;
      for (let s = 0; s < k; s++) {
        samples.push({ x: P[i - 1].x + (P[i].x - P[i - 1].x) * s / k, z: P[i - 1].z + (P[i].z - P[i - 1].z) * s / k });
      }
    }
    samples.push({ x: P[P.length - 1].x, z: P[P.length - 1].z });
    mapOverlay.add(new THREE.Mesh(
      ribbonGeometry(samples, 3.6, (x, z) => getTerrainHeight(x, z) + 0.5),
      new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })
    ));
    for (let i = 0; i < samples.length; i += 2) {
      const s = samples[i];
      if (Math.abs(s.x) > 295 || Math.abs(s.z) > 295) continue;
      const g = glowSprite(0xffcf90, 5, 0.7);
      g.position.set(s.x, getTerrainHeight(s.x, s.z) + 1.4, s.z);
      mapVisuals.add(g);
    }
  }
}

export function rebuildMapVisuals() {
  applyBiome();
  rebuildTerrainMesh();
  clearGroup(mapVisuals);
  clearGroup(mapOverlay);
  lastActivity = -1;
  lastBeaconOn = null;
  buildMgrsGrid();
  buildContours();
  buildWater();
  buildRoads();
  const desert = isDesertMap();
  if (!desert) buildPines();
  buildSettlements();
  if (desert) {
    buildDesertScenery({
      group: mapVisuals, glowSprite, roadY: roadSurfaceY,
      buildings: settlementBuildings, keepouts: desertKeepouts()
    });
  } else {
    clearDesertScenery();
  }
  buildCorridors();
  buildValleyFog();
  buildStorms();

  buildZoneFx();
  buildSpecialOverlays();
  buildLandmarks();
  buildFarmGrid();
  buildUrbanGlow();
  if (LEVEL.heatScale > 1.15) buildMetroGrid();
  if (LEVEL.lenfant) buildLenfantGrid();
  buildStraitsFog();
  buildRangeFx();
  if (typeof rebuildAirBase === 'function') rebuildAirBase();
}

function syncZoneFx(t) {
  const e = sim.exposure;
  for (const fx of zoneFx) {
    const z = fx.zone;
    const zs = e.zones[z.id];
    const hot = sim.elapsedReal - zs.lastPostAt <= EXPOSURE.escalationWindow;
    const level = Math.min(1, zs.exposure / EXPOSURE.postThreshold);

    setDrapedDisc(fx.fill, z.x, z.z, zs.radius);
    fx.fill.material.color.copy(zs.inside ? RED : AMBER).multiplyScalar(zs.inside ? 0.32 : 0.14);

    setDrapedArc(fx.edge, z.x, z.z, zs.radius, 0.6);
    fx.edge.material.color.set(zs.inside ? 0xff6050 : 0xffba5a);
    fx.edge.material.opacity = zs.inside ? 0.95 : hot ? 0.8 : 0.5;

    // Escalation warning: pulsing outer ring after a post went out
    setDrapedArc(fx.warn, z.x, z.z, zs.radius + 1.4, 0.6);
    fx.warn.material.opacity = hot ? 0.35 + 0.35 * Math.sin(t * 5) : 0;

    fx.progress.forEach((line, i) => {
      line.visible = level > 0.01;
      if (line.visible) {
        setDrapedArc(line, z.x, z.z, zs.radius + 2.4 + i * 0.4, 0.7, -Math.PI / 2, level * TAU);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Clouds (FLIR only): parallax decks between flight levels
// ---------------------------------------------------------------------------
const clouds = (() => {
  const rand = mulberry32(4242);
  const list = [];
  for (let i = 0; i < 52; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTex, color: 0x4a545c, transparent: true, opacity: 0.05 + rand() * 0.1, depthWrite: false, fog: true
    }));
    s.scale.set(40 + rand() * 60, 12 + rand() * 16, 1);
    s.position.set((rand() * 2 - 1) * (WORLD.half + 20), 32 + rand() * 50, (rand() * 2 - 1) * (WORLD.half + 20));
    s.userData.drift = 1 + rand() * 2.5;
    layers.flirOnly.add(s);
    list.push(s);
  }
  return list;
})();

// Cloud occlusion along a segment A->B (0..1). Each sprite is treated as a
// flat ellipsoid (half-extents from scale; thin vertically). No allocations.
export function cloudOcclusion(ax, ay, az, bx, by, bz) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return 0;
  let total = 0;
  for (let i = 0; i < clouds.length; i++) {
    const c = clouds[i];
    const rx = c.scale.x * 0.5;
    const ry = c.scale.y * 0.5;
    const rz = c.scale.x * 0.35;
    const px = c.position.x - ax;
    const py = c.position.y - ay;
    const pz = c.position.z - az;
    let t = (px * dx + py * dy + pz * dz) / (len * len);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = (ax + dx * t - c.position.x) / rx;
    const qy = (ay + dy * t - c.position.y) / ry;
    const qz = (az + dz * t - c.position.z) / rz;
    const d2 = qx * qx + qy * qy + qz * qz;
    if (d2 < 1) total += (1 - d2) * (0.35 + c.material.opacity * 4);
  }
  return total > 1 ? 1 : total;
}

// ---------------------------------------------------------------------------
// Actors: UAPs, Reaper, vehicles — pooled by sim id
// ---------------------------------------------------------------------------
const uapGeo = {
  orb: new THREE.SphereGeometry(0.5, 20, 14),
  orbShell: new THREE.SphereGeometry(0.68, 12, 8),
  tictac: new THREE.CapsuleGeometry(0.32, 1.1, 6, 14).rotateZ(Math.PI / 2),
  tictacCap: new THREE.CircleGeometry(0.26, 14).rotateY(Math.PI / 2),
  diskBody: new THREE.CylinderGeometry(1, 0.85, 0.2, 32),
  diskDome: new THREE.SphereGeometry(0.42, 16, 8, 0, TAU, 0, Math.PI / 2),
  diskRim: new THREE.TorusGeometry(0.95, 0.04, 6, 32).rotateX(Math.PI / 2),
  diskLight: new THREE.SphereGeometry(0.07, 6, 4),
  cubeShell: new THREE.SphereGeometry(0.85, 14, 10),
  cubeCore: new THREE.BoxGeometry(0.75, 0.75, 0.75),
  triangle: new THREE.CylinderGeometry(1, 1, 0.22, 3),
  triLight: new THREE.SphereGeometry(0.12, 8, 6),
  square: new THREE.BoxGeometry(1.2, 0.3, 1.2),
  squareRim: new THREE.BoxGeometry(1.26, 0.06, 1.26),
  cigar: new THREE.CapsuleGeometry(0.28, 2.0, 6, 16).rotateZ(Math.PI / 2),
  cigarBand: new THREE.TorusGeometry(0.285, 0.025, 5, 14).rotateY(Math.PI / 2)
};

function tintContactMesh(m, u) {
  const known = isIdentified(u);
  const { body, glow } = m.userData;
  if (known && u.tierKey === 'prismatic') {
    const hue = ((u.phase * 90) % 360) / 360;
    if (body && body.emissive) body.emissive.setHSL(hue, 0.9, 0.6);
    if (glow) glow.material.color.setHSL(hue, 0.9, 0.65);
    return;
  }
  const col = new THREE.Color(contactHex(u) || UNKNOWN_HEX);
  if (body) {
    if (body.emissive) body.emissive.copy(col);
    if (body.color && !body.emissive) body.color.copy(col);
  }
  if (glow) glow.material.color.copy(col);
  if (m.userData.tint) {
    for (const mat of m.userData.tint) {
      if (!mat) continue;
      if (mat.emissive) mat.emissive.copy(col);
      else if (mat.color) mat.color.copy(col);
    }
  }
}

function buildUapMesh(u) {
  const color = new THREE.Color(contactHex(u) || UNKNOWN_HEX);
  const body = new THREE.MeshLambertMaterial({ color: 0x9aa4ae, emissive: color, emissiveIntensity: 0.85 });
  const hot = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const root = new THREE.Group();
  const spin = new THREE.Group(); // rotating part (disk rim, cube core)
  root.add(spin);
  const tint = [body];

  if (addClassParts(THREE, u.cls.id, { root, spin, body, hot, tint, color })) { } else switch (u.cls.id) {
    case 'orb': {
      spin.add(new THREE.Mesh(uapGeo.orb, new THREE.MeshLambertMaterial({
        color: 0x000000, emissive: 0x222222
      })));
      root.add(new THREE.Mesh(uapGeo.orbShell, new THREE.MeshBasicMaterial({
        color: 0xffffff, wireframe: true, transparent: true, opacity: 0.8
      })));
      root.userData.spinRate = 1.2;
      break;
    }
    case 'tictac': {
      const tt = new THREE.Mesh(uapGeo.tictac, body);
      tt.scale.set(1, 0.85, 0.85);
      spin.add(tt);
      for (const sgn of [-1, 1]) {
        const cap = new THREE.Mesh(uapGeo.tictacCap, hot);
        cap.position.x = sgn * 0.88;
        cap.rotation.y = sgn > 0 ? 0 : Math.PI;
        spin.add(cap);
      }
      break;
    }
    case 'disk': {
      spin.add(new THREE.Mesh(uapGeo.diskBody, body));
      spin.add(new THREE.Mesh(uapGeo.diskRim, hot));
      for (let i = 0; i < 8; i++) {
        const l = new THREE.Mesh(uapGeo.diskLight, hot);
        const a = (i / 8) * TAU;
        l.position.set(Math.cos(a) * 0.95, -0.05, Math.sin(a) * 0.95);
        spin.add(l);
      }
      const dome = new THREE.Mesh(uapGeo.diskDome, hot);
      dome.position.y = 0.1;
      root.add(dome);
      root.userData.spinRate = 2.4;
      break;
    }
    case 'cube': {
      const cubeShell = new THREE.MeshBasicMaterial({
        color, wireframe: true, transparent: true, opacity: 0.45
      });
      tint.push(cubeShell);
      root.add(new THREE.Mesh(uapGeo.cubeShell, cubeShell));
      spin.add(new THREE.Mesh(uapGeo.cubeCore, new THREE.MeshLambertMaterial({ color: 0x0b0d10 })));
      root.userData.spinRate = 0.8;
      break;
    }
    case 'triangle': {
      const triMat = new THREE.MeshLambertMaterial({
        color: 0x15181c, emissive: color, emissiveIntensity: 0.25
      });
      tint.push(triMat);
      const tri = new THREE.Mesh(uapGeo.triangle, triMat);
      tri.scale.set(1, 0.7, 1);
      spin.add(tri);
      for (let i = 0; i < 3; i++) {
        const l = new THREE.Mesh(uapGeo.triLight, hot);
        const a = (i / 3) * TAU + Math.PI / 2;
        l.position.set(Math.cos(a) * 0.8, -0.12, Math.sin(a) * 0.8);
        spin.add(l);
      }
      break;
    }
    case 'square': {
      spin.add(new THREE.Mesh(uapGeo.square, body));
      const rimMat = new THREE.MeshBasicMaterial({ color });
      tint.push(rimMat);
      const rim = new THREE.Mesh(uapGeo.squareRim, rimMat);
      rim.position.y = -0.06;
      spin.add(rim);
      break;
    }
    default: {
      spin.add(new THREE.Mesh(uapGeo.cigar, body));
      for (let i = -2; i <= 2; i++) {
        const band = new THREE.Mesh(uapGeo.cigarBand, hot);
        band.position.x = i * 0.42;
        spin.add(band);
      }
    }
  }

  root.scale.setScalar(u.cls.size);
  const glow = glowSprite(color, 2.4, 0.45);
  root.add(glow);
  root.userData = { ...root.userData, spin, glow, body, tint };
  return root;
}

function buildReaperMesh() {
  const mat = new THREE.MeshLambertMaterial({ color: 0xd9e6ee, emissive: 0x1a2632 });
  const g = new THREE.Group();          // yaw
  const roll = new THREE.Group();       // bank
  g.add(roll);
  const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 2.6, 4, 10).rotateZ(Math.PI / 2), mat);
  const wings = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 7.2), mat);
  wings.position.x = 0.1;
  const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 1.4), mat);
  tailL.position.set(-1.45, 0.25, 0.45);
  tailL.rotation.x = -0.6;
  const tailR = tailL.clone();
  tailR.position.z = -0.45;
  tailR.rotation.x = 0.6;
  const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), mat);
  prop.position.x = -1.65;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshLambertMaterial({ color: 0x30363c }));
  ball.position.set(0.8, -0.32, 0);
  roll.add(fuselage, wings, tailL, tailR, prop, ball);
  const nav = glowSprite(0xd8f0ff, 3, 0.35);
  g.add(nav);
  g.userData = { roll, prop };
  return g;
}

function buildVehicleMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 0.55), new THREE.MeshLambertMaterial({ color: 0x9aa0a4 }));
  body.position.y = 0.25;
  const head = glowSprite(0xfff1c8, 2.4, 0.9);
  head.position.set(1.2, 0.35, 0);
  const tail = glowSprite(0xff3a2a, 0.9, 0.8);
  tail.position.set(-0.65, 0.35, 0);
  g.add(body, head, tail);
  return g;
}

function buildAirlinerMesh() {
  const g = new THREE.Group();
  const fus = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.5, 0.5), new THREE.MeshLambertMaterial({ color: 0xe0e2e6 }));
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 3.2), new THREE.MeshLambertMaterial({ color: 0xc8ccd2 }));
  wing.position.set(0.1, 0, 0);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.08), new THREE.MeshLambertMaterial({ color: 0xc8ccd2 }));
  tailFin.position.set(-1.5, 0.4, 0);
  const strobe = glowSprite(0xff3a2a, 1.4, 0.9);
  strobe.position.set(-1.6, 0.2, 0);
  const nav = glowSprite(0xfff1c8, 2.6, 0.9);
  nav.position.set(1.8, 0, 0);
  g.add(fus, wing, tailFin, strobe, nav);
  return g;
}

function buildBoatMesh() {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 0.85), new THREE.MeshLambertMaterial({ color: 0xc8c4b8 }));
  hull.position.y = 0.2;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.62), new THREE.MeshLambertMaterial({ color: 0x2a3038 }));
  cabin.position.set(0.15, 0.62, 0);
  const head = glowSprite(0xfff1c8, 3.4, 0.95);
  head.position.set(1.5, 0.7, 0);
  const tail = glowSprite(0xff3a2a, 1.15, 0.8);
  tail.position.set(-1.25, 0.5, 0);
  g.add(hull, cabin, head, tail);
  return g;
}

export const actors = {
  reaper: buildReaperMesh(),
  uaps: new Map(),      // uap id -> Object3D
  vehicles: new Map()   // vehicle id -> { mesh, ring }
};
scene.add(actors.reaper);

function syncPool(pool, items, create, update, dispose) {
  const live = new Set();
  for (const item of items) {
    live.add(item.id);
    let obj = pool.get(item.id);
    if (!obj) {
      obj = create(item);
      pool.set(item.id, obj);
    }
    update(obj, item);
  }
  for (const [id, obj] of pool) {
    if (!live.has(id)) {
      dispose(obj);
      pool.delete(id);
    }
  }
}

const fireTex = radialTexture([[0, 'rgba(255,240,200,1)'], [0.3, 'rgba(255,150,40,0.8)'], [1, 'rgba(255,60,0,0)']]);
function fireSprite(scale) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: fireTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  s.scale.setScalar(scale);
  return s;
}

function syncUaps(t) {
  syncPool(actors.uaps, sim.uaps,
    u => {
      const m = buildUapMesh(u);
      scene.add(m);
      return m;
    },
    (m, u) => {
      { const p = renderPos(u); m.position.set(p.x, p.y, p.z); }
      if (u.mode === 'falling') {
        // Tumbling, burning descent
        if (!m.userData.fire) {
          m.userData.fire = fireSprite(2.2);
          m.add(m.userData.fire);
        }
        m.rotation.set(u.phase * 0.8, -Math.atan2(u.vz, u.vx), u.phase * 0.5);
        m.userData.fire.material.opacity = 0.7 + 0.3 * Math.sin(t * 30);
        return;
      }
      if (u.mode !== 'hover') {
        const want = -Math.atan2(u.vz, u.vx);
        if (m.userData.yaw == null) m.userData.yaw = want;
        const dh = Math.atan2(Math.sin(want - m.userData.yaw), Math.cos(want - m.userData.yaw));
        m.userData.yaw += dh * Math.min(1, (sim.frameDt || 0.016) * 6);
        m.rotation.y = m.userData.yaw;
      }
      const { spin, glow, body } = m.userData;
      if (u.decoy && !m.userData.amber) {
        m.userData.amber = true;
        body.emissive?.setHex(0xff9a28);
        glow.material.color.setHex(0xffb040);
      } else if (!u.decoy) {
        tintContactMesh(m, u);
      }
      if (m.userData.spinRate) spin.rotation.y = t * m.userData.spinRate;
      if (m.userData.anim) animateClassMesh(m, u, t);
      glow.material.opacity = 0.55 + 0.25 * Math.sin(u.phase * 2);
      if (u.abducting) {
        if (!m.userData.beam) {
          const g = new THREE.CylinderGeometry(0.8, 1.6, 1, 10, 1, true);
          const bm = new THREE.MeshBasicMaterial({ color: 0xb0b6be, transparent: true, opacity: 0.45, depthWrite: false });
          m.userData.beam = new THREE.Mesh(g, bm);
          scene.add(m.userData.beam);
        }
        m.userData.beam.material.color.set(isIdentified(u) ? 0xff6a5a : 0xb0b6be);
        const gy = getTerrainHeight(u.abducting.x, u.abducting.z);
        const hgt = Math.max(1, u.y - gy);
        const b = m.userData.beam;
        b.visible = true;
        b.scale.set(1, hgt, 1);
        b.position.set(u.abducting.x, gy + hgt / 2, u.abducting.z);
        b.material.opacity = 0.35 + 0.15 * Math.sin(t * 20);
      } else if (m.userData.beam) {
        m.userData.beam.visible = false;
      }
    },
    m => {
      if (m.userData.beam) {
        scene.remove(m.userData.beam);
        m.userData.beam.geometry.dispose();
        m.userData.beam.material.dispose();
      }
      scene.remove(m);
      m.traverse(o => o.material?.dispose()); // geometries + textures are shared
    });
}

function syncReaper(t) {
  const r = sim.reaper;
  const m = actors.reaper;
  { const p = renderPos(r); m.position.set(p.x, p.y, p.z); }
  m.rotation.y = -r.heading;
  m.userData.roll.rotation.x = r.waypoints.length ? -0.15 : -0.35; // banked into the left-hand orbit
  m.userData.prop.rotation.x = t * 40;
  m.visible = !(r.down && r.y <= getTerrainHeight(r.x, r.z) + 0.5);
}

function syncVehicles() {
  syncPool(actors.vehicles, sim.exposure.vehicles.concat(sim.exposure.airliners || []),
    (v) => {
      const mesh = v.airliner ? buildAirlinerMesh() : v.ferry ? buildBoatMesh() : buildVehicleMesh();
      const ring = drapedLine(32, 0xffba5a, 0.25);
      scene.add(mesh);
      layers.mapOnly.add(ring);
      return { mesh, ring };
    },
    (o, v) => {
      const y = v.airliner ? v.y : v.ferry ? waterSurfaceAt(v.x, v.z) + 0.3 : roadSurfaceY(v.x, v.z) + 0.15;
      o.mesh.position.set(v.x, y, v.z);
      o.mesh.rotation.y = -v.angle;
      const zs = sim.exposure.zones[v.roadId];
      setDrapedArc(o.ring, v.x, v.z, v.airliner ? Math.max(zs.radius, 18) * 1.15 : zs.radius, 0.5);
      o.ring.material.color.set(zs.inside ? 0xff6050 : 0xffba5a);
      o.ring.material.opacity = zs.inside ? 0.8 : 0.25;
    },
    o => {
      scene.remove(o.mesh);
      layers.mapOnly.remove(o.ring);
      o.ring.geometry.dispose();
    });
}

// ---------------------------------------------------------------------------
// Phase 3 assets: P3 lure, cannon, ground team, retrieval sites
// ---------------------------------------------------------------------------
const DEG = Math.PI / 180;

// Draped pie-slice (cannon firing cone)
function drapedFan(rings, segs, color) {
  const count = 1 + rings * (segs + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const idx = [];
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const v = 1 + r * (segs + 1) + s;
      if (r === 0) idx.push(0, v + 1, v);
      else {
        const p = v - (segs + 1);
        idx.push(p, p + 1, v, p + 1, v + 1, v);
      }
    }
  }
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
  }));
  mesh.frustumCulled = false;
  mesh.userData = { rings, segs };
  return mesh;
}

function setDrapedFan(mesh, cx, cz, radius, start, sweep, lift = 0.6) {
  const { rings, segs } = mesh.userData;
  const a = mesh.geometry.attributes.position;
  a.setXYZ(0, cx, getTerrainHeight(cx, cz) + lift, cz);
  for (let r = 0; r < rings; r++) {
    const rr = (radius * (r + 1)) / rings;
    for (let s = 0; s <= segs; s++) {
      const ang = start + (sweep * s) / segs;
      const x = cx + Math.cos(ang) * rr;
      const z = cz + Math.sin(ang) * rr;
      a.setXYZ(1 + r * (segs + 1) + s, x, getTerrainHeight(x, z) + lift, z);
    }
  }
  a.needsUpdate = true;
}

// Draped polyline through arbitrary points (team path), resampled for draping
function drapedPolyline(maxPts, color, opacity) {
  const line = drapedLine(maxPts - 1, color, opacity);
  line.userData.maxPts = maxPts;
  return line;
}
function setDrapedPolyline(line, pts, lift = 0.7) {
  const a = line.geometry.attributes.position;
  let n = 0;
  for (let i = 1; i < pts.length && n < line.userData.maxPts - 1; i++) {
    const p = pts[i - 1];
    const q = pts[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 3));
    for (let k = 0; k < steps && n < line.userData.maxPts - 1; k++) {
      const x = p.x + ((q.x - p.x) * k) / steps;
      const z = p.z + ((q.z - p.z) * k) / steps;
      a.setXYZ(n++, x, roadSurfaceY(x, z) + lift, z);
    }
  }
  const last = pts[pts.length - 1];
  if (last) a.setXYZ(n++, last.x, roadSurfaceY(last.x, last.z) + lift, last.z);
  a.needsUpdate = true;
  line.geometry.setDrawRange(0, pts.length > 1 ? n : 0);
}

// --- P3 lure ---------------------------------------------------------------
function makeLureFx() {
  const g = new THREE.Group();
  const person = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.9, 4, 8), new THREE.MeshLambertMaterial({ color: 0x2b3238 }));
  person.position.y = 0.75;
  const beacon = glowSprite(0x7dffd4, 5, 0.9);
  beacon.position.y = 2.2;
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 16), new THREE.MeshBasicMaterial({ color: 0x5fdcb6 }));
  pad.position.y = 0.06;
  g.add(person, beacon, pad);
  g.visible = false;
  scene.add(g);
  const ring = drapedLine(128, 0x7dffd4, 0.5);
  const inner = drapedLine(64, 0x7dffd4, 0.35);
  layers.mapOnly.add(ring, inner);
  return { g, beacon, ring, inner };
}
const lurePool = [];

function listLures3d() {
  const a = sim.assets;
  return Array.isArray(a.lures) ? a.lures : (a.lure ? [a.lure] : []);
}
function listCannons3d() {
  const a = sim.assets;
  return Array.isArray(a.cannons) ? a.cannons : (a.cannon ? [a.cannon] : []);
}
function syncLure(t) {
  const list = listLures3d();
  while (lurePool.length < list.length) lurePool.push(makeLureFx());
  for (let i = 0; i < lurePool.length; i++) {
    const fx = lurePool[i];
    const L = list[i];
    fx.g.visible = fx.ring.visible = fx.inner.visible = Boolean(L);
    if (!L) continue;
    fx.g.position.set(L.x, getTerrainHeight(L.x, L.z), L.z);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3 + i);
    fx.beacon.material.opacity = L.active ? 0.5 + 0.5 * pulse : 0.15;
    fx.beacon.scale.setScalar(L.active ? 4 + pulse * 2 : 2.5);
    setDrapedArc(fx.ring, L.x, L.z, LURE.attractRadius, 0.7);
    fx.ring.material.opacity = L.active ? 0.3 + 0.3 * pulse : 0.12;
    setDrapedArc(fx.inner, L.x, L.z, LURE.attractRadius * (1 - ((t * 0.35) % 1)), 0.7);
    fx.inner.visible = L.active;
  }
}

// --- Cannon ----------------------------------------------------------------
function makeCannonFx() {
  const mat = new THREE.MeshLambertMaterial({ color: 0x4a5246 });
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 0.8, 16), mat);
  base.position.y = 0.4;
  const turret = new THREE.Group();
  turret.position.y = 1.1;
  const head = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 1.2), mat);
  const barrelPivot = new THREE.Group();
  barrelPivot.rotation.z = 35 * DEG; // fixed elevation
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 4, 10).rotateZ(-Math.PI / 2), mat);
  barrel.position.x = 2;
  const muzzle = glowSprite(0xffd28a, 5, 0);
  muzzle.position.x = 4.1;
  barrelPivot.add(barrel, muzzle);
  turret.add(head, barrelPivot);
  g.add(base, turret);
  g.visible = false;
  scene.add(g);

  const tracerGeo = new THREE.BufferGeometry();
  tracerGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const tracer = new THREE.Line(tracerGeo, new THREE.LineBasicMaterial({ color: 0xfff0b0, transparent: true }));
  tracer.frustumCulled = false;
  scene.add(tracer);
  const burst = fireSprite(6);
  scene.add(burst);

  const cone = drapedFan(4, 24, 0xff7a3a);
  const coneEdge = drapedLine(24, 0xff9a5a, 0.7);
  const predict = drapedLine(32, 0xff5246, 0.9);
  const predictX = drapedLine(1, 0xff5246, 0.9);
  const predictX2 = drapedLine(1, 0xff5246, 0.9);
  layers.mapOnly.add(cone, coneEdge, predict, predictX, predictX2);
  return { g, turret, muzzle, tracer, burst, cone, coneEdge, predict, predictX, predictX2 };
}
const cannonPool = [];

const muzzleWorld = new THREE.Vector3();
function syncCannon() {
  const list = listCannons3d();
  while (cannonPool.length < list.length) cannonPool.push(makeCannonFx());
  for (let i = 0; i < cannonPool.length; i++) {
    const fx = cannonPool[i];
    const c = list[i];
    const show = Boolean(c);
    fx.g.visible = fx.cone.visible = fx.coneEdge.visible = show;
    if (!show) {
      fx.tracer.visible = fx.burst.visible = fx.predict.visible = fx.predictX.visible = fx.predictX2.visible = false;
      continue;
    }
    fx.g.position.set(c.x, getTerrainHeight(c.x, c.z), c.z);
    fx.turret.rotation.y = -c.azimuth;
    fx.muzzle.material.opacity = c.flash || 0;

    const half = CANNON.arcHalfDeg * DEG;
    setDrapedFan(fx.cone, c.x, c.z, CANNON.range, c.azimuth - half, half * 2);
    setDrapedArc(fx.coneEdge, c.x, c.z, CANNON.range, 0.7, c.azimuth - half, half * 2);
    const tracking = c.armed && c.trackId !== null;
    fx.cone.material.color.set(!c.armed ? 0x55606a : tracking ? 0xff4a2a : 0xff7a3a);
    fx.cone.material.opacity = !c.armed ? 0.08 : tracking ? 0.28 : 0.16;
    fx.coneEdge.material.color.set(c.armed ? 0xff9a5a : 0x8899a6);

    const fresh = c.lastShot && c.flash > 0;
    fx.tracer.visible = Boolean(fresh);
    fx.burst.visible = Boolean(fresh && c.lastShot.hit);
    if (fresh) {
      fx.muzzle.getWorldPosition(muzzleWorld);
      const a = fx.tracer.geometry.attributes.position;
      a.setXYZ(0, muzzleWorld.x, muzzleWorld.y, muzzleWorld.z);
      a.setXYZ(1, c.lastShot.x, c.lastShot.y, c.lastShot.z);
      a.needsUpdate = true;
      fx.tracer.material.opacity = c.flash;
      fx.burst.position.set(c.lastShot.x, c.lastShot.y, c.lastShot.z);
      fx.burst.material.opacity = c.flash;
      fx.burst.scale.setScalar(6 + (1 - c.flash) * 10);
    }

    const p = c.prediction;
    fx.predict.visible = fx.predictX.visible = fx.predictX2.visible = Boolean(p);
    if (p) {
      const col = p.danger ? 0xff3b30 : 0xffc04a;
      setDrapedArc(fx.predict, p.x, p.z, 3.2, 0.8);
      setDrapedArc(fx.predictX, p.x, p.z, 4.2, 0.8, Math.PI / 4, Math.PI);
      setDrapedArc(fx.predictX2, p.x, p.z, 4.2, 0.8, -Math.PI / 4, Math.PI);
      for (const l of [fx.predict, fx.predictX, fx.predictX2]) l.material.color.set(col);
    }
  }
}

function makeSamFx() {
  const mat = new THREE.MeshLambertMaterial({ color: 0x4a4638 });
  const g = new THREE.Group();
  const pad = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 3.2), mat);
  pad.position.y = 0.2;
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.6), mat);
  box.position.y = 1.0;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 3.2, 8).rotateZ(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x6a6458 }));
  tube.position.set(0.4, 1.4, 0);
  g.add(pad, box, tube);
  g.visible = false;
  scene.add(g);
  const ring = drapedLine(64, 0xf0d080, 0.35);
  layers.mapOnly.add(ring);
  const tracerGeo = new THREE.BufferGeometry();
  tracerGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const tracer = new THREE.Line(tracerGeo, new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true }));
  tracer.frustumCulled = false;
  tracer.visible = false;
  scene.add(tracer);
  return { g, ring, tracer };
}
const samPool = [];
function syncSams() {
  const list = sim.assets.sams || [];
  while (samPool.length < list.length) samPool.push(makeSamFx());
  for (let i = 0; i < samPool.length; i++) {
    const fx = samPool[i];
    const s = list[i];
    fx.g.visible = fx.ring.visible = Boolean(s);
    if (!s) { fx.tracer.visible = false; continue; }
    fx.g.position.set(s.x, getTerrainHeight(s.x, s.z), s.z);
    const rad = (typeof ASSET !== 'undefined' && ASSET.sam) ? ASSET.sam.radius : 160;
    // radius ring drawn in overlay; keep a short local ring
    setDrapedArc(fx.ring, s.x, s.z, 12, 0.5);
    if (s.missile) {
      fx.tracer.visible = true;
      const a = fx.tracer.geometry.attributes.position;
      a.setXYZ(0, s.x, getTerrainHeight(s.x, s.z) + 2, s.z);
      a.setXYZ(1, s.missile.x, s.missile.y || 12, s.missile.z);
      a.needsUpdate = true;
    } else fx.tracer.visible = false;
  }
}

const heloFx = (() => {
  const mat = new THREE.MeshLambertMaterial({ color: 0x2f3a2c });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.6, 1.8), mat);
  body.position.y = 0;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 0.4), mat);
  tail.position.set(-4.4, 0.4, 0);
  const rotor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.08, 0.4), new THREE.MeshLambertMaterial({ color: 0x1a1c18 }));
  rotor.position.y = 1.2;
  g.add(body, tail, rotor);
  g.visible = false;
  scene.add(g);
  return { g, rotor };
})();
function syncHelo(t) {
  const h = sim.helo;
  heloFx.g.visible = Boolean(h);
  if (!h) return;
  heloFx.g.position.set(h.x, h.y || 22, h.z);
  const dx = (h.toX || 0) - (h.fromX || 0);
  const dz = (h.toZ || 0) - (h.fromZ || 0);
  if (Math.hypot(dx, dz) > 0.2) heloFx.g.rotation.y = -Math.atan2(dz, dx);
  heloFx.rotor.rotation.y = t * 28;
}

// --- Ground team -----------------------------------------------------------
function makeTeamFx() {
  const truckMat = new THREE.MeshLambertMaterial({ color: 0x3e4a38 });
  const g = new THREE.Group();
  const trucks = [];
  for (let i = 0; i < 2; i++) {
    const truck = new THREE.Group();
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.75, 0.8), truckMat);
    cab.position.y = 0.45;
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.85), truckMat);
    bed.position.set(-1.2, 0.55, 0);
    truck.add(cab, bed);
    truck.position.x = -i * 3.6;
    g.add(truck);
    trucks.push(truck);
  }
  const ir = glowSprite(0x9cff9c, 2.5, 0.25); // IR strobe: only bright under NVG/thermal
  ir.position.y = 1.6;
  g.add(ir);
  g.visible = false;
  scene.add(g);

  const path = drapedPolyline(160, 0x8dff9c, 0.8);
  const stage = drapedLine(4, 0x8dff9c, 0.9);   // diamond
  const stageRing = drapedLine(32, 0x8dff9c, 0.4);
  const secure = [drapedLine(48, 0x8dff9c, 1), drapedLine(48, 0x8dff9c, 1)];
  const radius = drapedLine(72, 0x8dff9c, 0.3); // auto-recovery radius
  layers.mapOnly.add(path, stage, stageRing, radius, ...secure);
  return { g, ir, path, stage, stageRing, secure, radius, lastX: 0, lastZ: 0, heading: 0 };
}
const teamFxPool = new Map();
function disposeTeamFx(fx) {
  scene.remove(fx.g);
  layers.mapOnly.remove(fx.path, fx.stage, fx.stageRing, fx.radius, ...fx.secure);
}

function syncTeam(t) {
  const teams = (sim.assets.teams && sim.assets.teams.length) ? sim.assets.teams : (sim.assets.team ? [sim.assets.team] : []);
  const live = new Set();
  for (const team of teams) {
    if (!team.id) team.id = 'team-' + (sim.teamSeq = (sim.teamSeq || 0) + 1);
    live.add(team.id);
    let fx = teamFxPool.get(team.id);
    if (!fx) { fx = makeTeamFx(); teamFxPool.set(team.id, fx); }
    fx.g.visible = fx.stage.visible = fx.stageRing.visible = true;
    fx.radius.visible = sim.assets.teams && TEAM.autoRadius > 0;
    // Heading follows actual motion
    const mdx = team.x - fx.lastX;
    const mdz = team.z - fx.lastZ;
    if (Math.hypot(mdx, mdz) > 0.01) fx.heading = Math.atan2(mdz, mdx);
    fx.lastX = team.x;
    fx.lastZ = team.z;
    fx.g.position.set(team.x, roadSurfaceY(team.x, team.z) + 0.1, team.z);
    fx.g.rotation.y = -fx.heading;
    fx.ir.material.opacity = 0.15 + 0.2 * (Math.sin(t * 8) > 0.6 ? 1 : 0);

    fx.path.visible = team.path.length > 0;
    if (fx.path.visible) setDrapedPolyline(fx.path, [{ x: team.x, z: team.z }, ...team.path]);
    fx.path.material.color.set(team.carrying ? 0xffd27a : 0x8dff9c);

    setDrapedArc(fx.stage, team.stageX, team.stageZ, 2.5, 0.7, 0, Math.PI * 2);
    setDrapedArc(fx.stageRing, team.stageX, team.stageZ, 4.5, 0.6);
    setDrapedArc(fx.radius, team.stageX, team.stageZ, TEAM.autoRadius, 0.5);

    const securing = team.state === 'securing';
    fx.secure.forEach((l, i) => {
      l.visible = securing && team.progress > 0.005;
      if (l.visible) setDrapedArc(l, team.x, team.z, 5 + i * 0.4, 0.8, -Math.PI / 2, team.progress * Math.PI * 2);
      l.material.color.set(team.suppressed ? 0xff5246 : 0x8dff9c);
    });
  }
  for (const [id, fx] of teamFxPool) {
    if (!live.has(id)) { disposeTeamFx(fx); teamFxPool.delete(id); }
  }
}

// --- Retrieval sites (landed intact craft / burning wrecks) ------------------
const siteFx = new Map();
let arsenalFx = null;
function syncArsenal(t) {
  if (!arsenalFx) arsenalFx = createArsenalFx({ THREE, scene, layers, getTerrainHeight, glowSprite, drapedLine, setDrapedArc });
  arsenalFx.sync(t);
  if (!logisticsFx) logisticsFx = createLogisticsFx({ THREE, scene, getTerrainHeight, glowSprite });
  logisticsFx.sync(t);
}
let logisticsFx = null;

function syncSites(t) {
  syncPool(siteFx, sim.sites.filter(s => !s.arvId), // ARV husks are drawn by arsenalFx
    s => {
      const m = buildUapMesh({ cls: s.cls, tier: TIERS[s.tierKey], tierKey: s.tierKey, identified: isSiteIdentified(s) });
      const o = { m, ring: drapedLine(48, 0xffffff, 0.6), fire: null, smoke: [] };
      m.visible = !(s.kind === 'intact' && sim.uaps.some(x => x.id === s.uapId)) && s.kind !== 'abductee';
      if (s.kind === 'wreck') {
        m.userData.body.emissiveIntensity = 0.15;
        m.userData.glow.visible = false;
        m.rotation.set(0.5, -s.heading, 0.35);
        o.fire = fireSprite(3.5);
        o.fire.position.set(s.x, s.y + 1, s.z);
        scene.add(o.fire);
        for (let i = 0; i < 4; i++) {
          const puff = new THREE.Sprite(new THREE.SpriteMaterial({
            map: cloudTex, color: 0x30363a, transparent: true, opacity: 0.35, depthWrite: false
          }));
          puff.userData.offset = i / 4;
          scene.add(puff);
          o.smoke.push(puff);
        }
      } else {
        m.rotation.y = -s.heading;
      }
      m.position.set(s.x, s.y + s.cls.size * 0.3, s.z);
      scene.add(m);
      layers.mapOnly.add(o.ring);
      return o;
    },
    (o, s) => {
      o.m.visible = !(s.kind === 'intact' && sim.uaps.some(x => x.id === s.uapId));
      setDrapedArc(o.ring, s.x, s.z, 6 + Math.sin(t * 3) * 0.6, 0.7);
      o.ring.material.color.set(!isSiteIdentified(s) ? 0x8b939c : (s.kind === 'intact' ? 0x7dffd4 : 0xff9a5a));
      if (s.kind === 'abductee') { o.m.visible = false; o.ring.material.color.set(0x7fd0ff); return; }
      tintContactMesh(o.m, { cls: s.cls, tier: TIERS[s.tierKey], tierKey: s.tierKey, identified: isSiteIdentified(s) });
      if (s.kind === 'intact') {
        // Pulse faster as lift-off approaches
        const urgency = Math.min(1, s.age / RETRIEVAL.intactLiftoff);
        o.m.userData.glow.material.opacity = 0.4 + 0.4 * Math.sin(t * (2 + urgency * 10));
      } else {
        o.fire.material.opacity = 0.6 + 0.4 * Math.sin(t * 23) * Math.sin(t * 7);
        o.smoke.forEach(p => {
          const k = (t * 0.25 + p.userData.offset) % 1;
          p.position.set(s.x + k * 3, s.y + 2 + k * 14, s.z - k * 1.5);
          p.scale.setScalar(3 + k * 9);
          p.material.opacity = 0.35 * (1 - k);
        });
      }
    },
    o => {
      scene.remove(o.m);
      layers.mapOnly.remove(o.ring);
      if (o.fire) scene.remove(o.fire);
      o.smoke.forEach(p => scene.remove(p));
      o.m.traverse(n => n.material?.dispose());
    });
}

// ---------------------------------------------------------------------------
// Per-frame state -> scene sync (called once per frame, before either camera)
// ---------------------------------------------------------------------------
// ---- Camp Healy air base + Reaper wrecks ----
const baseGroup = new THREE.Group();
scene.add(baseGroup);
let baseBlink = null;
let baseBuilt = false;
const wreckGroup = new THREE.Group();
scene.add(wreckGroup);
const wreckMeshes = new Map();

function rebuildAirBase() {
  clearGroup(baseGroup);
  baseBlink = null;
  baseBuilt = false;
  buildBase();
}

function buildBase() {
  const y = getTerrainHeight(AIR_BASE.x, AIR_BASE.z) + 0.15;
  baseGroup.position.set(AIR_BASE.x, y, AIR_BASE.z);
  baseGroup.rotation.y = -AIR_BASE.heading;
  const run = new THREE.Mesh(new THREE.BoxGeometry(AIR_BASE.runway, 0.2, 4), new THREE.MeshLambertMaterial({ color: 0x15181b }));
  baseGroup.add(run);
  const hm = new THREE.MeshLambertMaterial({ color: 0x4a5258 });
  for (let i = 0; i < 3; i++) {
    const h = new THREE.Mesh(new THREE.BoxGeometry(4, 2.2, 3), hm);
    h.position.set(-6 + i * 5, 1.1, 6);
    baseGroup.add(h);
  }
  const tower = new THREE.Mesh(new THREE.BoxGeometry(1, 5, 1), hm);
  tower.position.set(10, 2.5, 5);
  baseGroup.add(tower);
  baseBlink = glowSprite(0xffb050, 3, 0.9);
  baseBlink.position.set(10, 5.4, 5);
  baseGroup.add(baseBlink);
  const ring = new THREE.Mesh(new THREE.RingGeometry(AIR_BASE.runway * 0.45, AIR_BASE.runway * 0.47, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x7a8a6a, transparent: true, opacity: 0.55 }));
  ring.position.y = 0.3;
  baseGroup.add(ring);
  baseBuilt = true;
}

function syncBase(t) {
  const on = nightAt(prefs.campaignLevel).hasAirBase;
  if (on && !baseBuilt) buildBase();
  baseGroup.visible = on;
  if (baseBlink) baseBlink.visible = on && Math.sin(t * 4) > 0;
}

rebuildMapVisuals();

function syncWrecks() {
  for (const w of sim.reaperWrecks) {
    if (!wreckMeshes.has(w.id)) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.5, 1.2), new THREE.MeshLambertMaterial({ color: 0x2a2220, emissive: 0x401408 }));
      m.position.set(w.x, w.y + 0.3, w.z);
      m.rotation.y = w.id * 1.7;
      const fire = glowSprite(0xff7030, 4, 0.8);
      fire.position.y = 1;
      m.add(fire);
      wreckGroup.add(m);
      wreckMeshes.set(w.id, m);
    }
  }
  for (const [id, m] of wreckMeshes) {
    if (!sim.reaperWrecks.find(w => w.id === id)) {
      wreckGroup.remove(m);
      wreckMeshes.delete(id);
    }
  }
}


function buildRangeFx() {
  rangeFlashes = [];
  for (const zone of LEVEL.specialZones || []) {
    if (!zone.fireMask) continue;
    const s = glowSprite(0xffc070, 22, 0);
    s.position.set(zone.x, getTerrainHeight(zone.x, zone.z) + 6, zone.z);
    mapOverlay.add(s);
    rangeFlashes.push({ sprite: s, zone, phase: Math.random() * 12 });
  }
}

function syncRangeFx(t) {
  const hot = isFireWindow(sim.elapsedReal);
  for (const f of rangeFlashes) {
    if (!hot) {
      f.sprite.material.opacity = 0;
      continue;
    }
    const pulse = Math.sin(t * 9 + f.phase) > 0.78 || Math.sin(t * 14.3 + f.phase * 1.7) > 0.88;
    f.sprite.material.opacity = pulse ? 0.9 : 0.07;
    f.sprite.position.y = getTerrainHeight(f.zone.x, f.zone.z) + 6 + (pulse ? 2 : 0);
  }
}

export function syncWorld(dt) {
  const t = performance.now() / 1000;
  syncBase(t);
  syncRangeFx(t);
  syncWrecks();
  syncTownLights(sim.exposure.activity);
  syncDesertScenery(t, sim.exposure.activity);
  syncBeacons(t);
  syncZoneFx(t);
  syncUaps(t);
  syncReaper(t);
  syncVehicles();
  syncStraitsFog();
  syncStorms();
  syncLure(t);
  syncCannon();
  syncSams();
  syncHelo(t);
  syncTeam(t);
  syncSites(t);
  syncArsenal(t);
  for (const c of clouds) {
    c.position.x += c.userData.drift * dt;
    if (c.position.x > WORLD.half + 20) c.position.x = -(WORLD.half + 20);
  }
}
