// Map registry and active-map runtime. Mutates the shared LEVEL object in
// config.js so existing modules keep working after a region switch.

import { LEVEL, REAPER } from '../config.js';
import { nevada } from './nevada.js';
import { newmexico } from './newmexico.js';
import { colorado } from './colorado.js';
import { oklahoma } from './oklahoma.js';
import { michigan } from './michigan.js';
import { indiana } from './indiana.js';
import { ohio } from './ohio.js';
import { dc } from './dc.js';
import { northcarolina } from './northcarolina.js';
import { tennessee } from './tennessee.js';
import { alabama } from './alabama.js';
import { florida } from './florida.js';

export const MAPS = {
  tennessee,
  alabama,
  florida,
  nevada,
  newmexico,
  colorado,
  oklahoma,
  michigan,
  indiana,
  ohio,
  dc,
  northcarolina
};

export const PLAYABLE_MAP_IDS = Object.keys(MAPS);

let activeId = 'nevada';

function clearLevel() {
  LEVEL.name = '';
  LEVEL.superHighways = [];
  LEVEL.roads = [];
  LEVEL.populatedZones = [];
  LEVEL.specialZones = [];
  LEVEL.lakes = [];
  LEVEL.landmarks = [];
  LEVEL.streams = [];
  LEVEL.sandFields = [];
  LEVEL.fireWindows = [];
  LEVEL.islands = [];
  LEVEL.fogWindows = [];
  LEVEL.farmGrid = null;
  LEVEL.usoDip = false;
  LEVEL.heatScale = 1;
  LEVEL.feedChannel = 'CIVNET';
  LEVEL.biome = null;
  LEVEL.river = null;
  LEVEL.terrain = null;
  LEVEL.airCorridors = [];
  LEVEL.heatDecayScale = 1;
  LEVEL.lenfant = false;
  LEVEL.decoys = null;
  LEVEL.noFly = null;
  LEVEL.valleyFog = false;
  LEVEL.storms = [];
  LEVEL.flirBloom = false;
}

export function applyMapToLevel(map) {
  if (!map) return;
  const src = map.level;
  LEVEL.name = src.name;
  LEVEL.superHighways = src.superHighways;
  LEVEL.roads = src.roads;
  LEVEL.populatedZones = src.populatedZones;
  LEVEL.specialZones = map.specialZones || [];
  LEVEL.lakes = map.lakes || [];
  LEVEL.landmarks = map.landmarks || [];
  LEVEL.streams = map.streams || [];
  LEVEL.sandFields = map.sandFields || [];
  LEVEL.fireWindows = map.fireWindows || [];
  LEVEL.islands = map.islands || [];
  LEVEL.fogWindows = map.fogWindows || [];
  LEVEL.farmGrid = map.farmGrid || null;
  LEVEL.usoDip = !!map.usoDip;
  LEVEL.heatScale = map.heatScale ?? 1;
  LEVEL.feedChannel = map.feedChannel || 'CIVNET';
  LEVEL.biome = map.biome || null;
  LEVEL.river = map.river || null;
  LEVEL.terrain = map.terrain || null;
  LEVEL.trafficMax = map.trafficMax ?? 8;
  LEVEL.airCorridors = map.airCorridors || [];
  LEVEL.heatDecayScale = map.heatDecayScale ?? 1;
  LEVEL.lenfant = !!map.lenfant;
  LEVEL.decoys = map.decoys || null;
  LEVEL.noFly = map.noFly || null;
  LEVEL.valleyFog = !!map.valleyFog;
  LEVEL.flirBloom = !!map.flirBloom;
  LEVEL.storms = (map.storms || []).map(s => ({ ...s, home: { x: s.x, z: s.z } }));
  if (map.reaperStart) {
    REAPER.start.x = map.reaperStart.x;
    REAPER.start.z = map.reaperStart.z;
  }
}

export function getActiveMapId() {
  return activeId;
}

export function getActiveMap() {
  return MAPS[activeId] || MAPS.nevada;
}

export function getMap(id) {
  return MAPS[id] || null;
}

export function setActiveMap(id) {
  const map = MAPS[id];
  if (!map) return getActiveMap();
  activeId = id;
  applyMapToLevel(map);
  return map;
}

export function isPlayableMap(id) {
  return !!MAPS[id];
}

// Apply Nevada immediately so LEVEL is valid as soon as any importer
// (terrain.js, then world3d.js) finishes evaluating this module.
applyMapToLevel(nevada);

export function isFireWindow(elapsedReal) {
  const wins = getActiveMap()?.fireWindows || LEVEL.fireWindows || [];
  for (let i = 0; i < wins.length; i++) {
    const w = wins[i];
    if (elapsedReal >= w.start && elapsedReal < w.end) return w;
  }
  return null;
}

export function cannonHeatMasked(x, z, elapsedReal) {
  if (!isFireWindow(elapsedReal)) return false;
  const zones = LEVEL.specialZones || [];
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    if (!zone.fireMask) continue;
    const dx = x - zone.x;
    const dz = z - zone.z;
    if (dx * dx + dz * dz <= zone.radius * zone.radius) return true;
  }
  return false;
}

export function isStraitsFog(elapsedReal) {
  const wins = getActiveMap()?.fogWindows || LEVEL.fogWindows || [];
  for (let i = 0; i < wins.length; i++) {
    const w = wins[i];
    if (elapsedReal >= w.start && elapsedReal < w.end) return w;
  }
  return null;
}

// Storm cells: drift and wrap at the map edge. Called from main each frame.
export function updateStorms(dt) {
  const ss = LEVEL.storms || [];
  for (let i = 0; i < ss.length; i++) {
    const s = ss[i];
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    if (s.x < -320) s.x = 320;
    if (s.x > 320) s.x = -320;
    if (s.z < -320) s.z = 320;
    if (s.z > 320) s.z = -320;
    s.flash = Math.max(0, (s.flash || 0) - dt * 3);
    if (Math.random() < dt * 0.25) s.flash = 1;
  }
}

export function inStorm(x, z) {
  const ss = LEVEL.storms || [];
  for (let i = 0; i < ss.length; i++) {
    const s = ss[i];
    const dx = x - s.x, dz = z - s.z;
    if (dx * dx + dz * dz <= s.radius * s.radius) return s;
  }
  return null;
}

// Test-stand bloom: fireMask zone active during a fire window.
export function inBloom(x, z, elapsedReal) {
  if (!isFireWindow(elapsedReal)) return null;
  const zones = LEVEL.specialZones || [];
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    if (!zone.fireMask) continue;
    const dx = x - zone.x, dz = z - zone.z;
    const r = zone.radius * 1.4;
    if (dx * dx + dz * dz <= r * r) return zone;
  }
  return null;
}

export function inJamZone(x, z) {
  const zones = LEVEL.specialZones || [];
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    if (!zone.jam) continue;
    const dx = x - zone.x;
    const dz = z - zone.z;
    if (dx * dx + dz * dz <= zone.radius * zone.radius) return zone;
  }
  return null;
}
