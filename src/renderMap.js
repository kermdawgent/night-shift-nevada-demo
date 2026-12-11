// Executive Command View — the Tilted RTS Perspective Camera.
//
// Renders the shared world3d scene from a pitched (50°–65°) orbit rig and owns
// the map's camera input: WASD / arrow / screen-edge pan, right-drag orbit &
// pitch, scroll zoom, and terrain raycasting that turns clicks into world
// (x, z) points. What a click MEANS (set loiter orbit, draw a path) is decided
// by main.js through the handlers passed to attachMapControls().
//
// Map-only helpers live here: Reaper sensor footprint + sweep, loiter orbit,
// flight path, and vertical altitude drop-lines. Labels go on the 2D overlay.

import * as THREE from 'three';
import { WORLD, LEVEL, EXPOSURE, RETRIEVAL, HUD, SUPPLY, ASSET, TEAM, MONEY } from './config.js';
import { sim, prefs, currentAltitude, sensorRadius, toFeet, fmtMoney, getBankroll } from './state.js';
import { AIR_BASE, nightAt } from './campaign.js';
import { zoneAtPoint, exposureLabel } from './exposure.js';
import { displayName, displayTier, displaySiteName, activeScan, isIdentified, isSiteIdentified, contactHex, showsAbductee, showsSiteAbductee, droneAltFeet } from './scan.js';
import { corridorPoint } from './uaps.js';
import { drawArsenalOverlay, pickUapAtScreen, drawJammerHullLabels } from './arsenalMap.js';
import { drawLogisticsOverlay } from './logisticsMap.js';
import { drawUfoOverlay, isRevealedHostile, drawHostileMarker, drawHostileMini, packTag } from './ufoMap.js';
import { drawAirspaceOverlay } from './airspaceMap.js';
import { getActiveMapId } from './maps/runtime.js';
import { getTownPlan } from './townPlan.js';
import { projectedEndBank } from './state.js';
import { isNevadaAO } from './scan.js';
import {
  scene, renderer, layers, actors, getTerrainHeight, riverCenterX, drapedLine, setDrapedArc, snapToPeak
} from './world3d.js';

const FONT = "'JetBrains Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace";
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Camera rig
// ---------------------------------------------------------------------------
export const camera = new THREE.PerspectiveCamera(45, 16 / 9, 1, 3200);

const RIG = {
  pitchMin: 50 * DEG,
  pitchMax: 65 * DEG,
  distMin: 80,
  distMax: 720,
  edgePx: 16,
  panSpeed: 0.9,       // × distance per second
  orbitSpeed: 0.005,   // rad per px
  pitchSpeed: 0.003
};
const rig = { tx: -10, tz: -20, yaw: 0, pitch: 58 * DEG, dist: 500 };

export function focusMap(tx, tz, dist) {
  rig.tx = tx;
  rig.tz = tz;
  if (dist != null) rig.dist = Math.max(RIG.distMin, Math.min(RIG.distMax, dist));
  applyRig();
}

export function focusMapOn(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  focusMap(x, z);
}

function applyRig() {
  const ty = getTerrainHeight(rig.tx, rig.tz) * 0.5;
  const c = Math.cos(rig.pitch);
  camera.position.set(
    rig.tx + rig.dist * c * Math.sin(rig.yaw),
    ty + rig.dist * Math.sin(rig.pitch),
    rig.tz + rig.dist * c * Math.cos(rig.yaw)
  );
  camera.lookAt(rig.tx, ty, rig.tz);
}

// ---------------------------------------------------------------------------
// Input: pan / orbit / zoom + left-button ground commands
// ---------------------------------------------------------------------------
const keys = new Set();
const pointer = { inside: false, x: 0, y: 0, orbiting: false, lastX: 0, lastY: 0, commanding: false };
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let mapCanvas = null;

// Ray-march the analytic heightfield: exact, and far cheaper than raycasting
// the 50k-triangle terrain mesh on every drag event.
export function pickGround(clientX, clientY) {
  const rect = mapCanvas.getBoundingClientRect();
  ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const o = raycaster.ray.origin;
  const d = raycaster.ray.direction;
  const below = t => o.y + d.y * t <= getTerrainHeight(o.x + d.x * t, o.z + d.z * t);

  let hit = null;
  for (let t = 0; t < 4000; t += 3) {
    if (below(t)) {
      let lo = Math.max(0, t - 2);
      let hi = t;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (below(mid)) hi = mid; else lo = mid;
      }
      hit = hi;
      break;
    }
  }
  if (hit === null) {
    if (d.y >= 0) return null;
    hit = -o.y / d.y;
  }
  const lim = WORLD.half;
  return {
    x: Math.max(-lim, Math.min(lim, o.x + d.x * hit)),
    z: Math.max(-lim, Math.min(lim, o.z + d.z * hit))
  };
}

const PAN_KEYS = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };

// pan keys are neither captured nor preventDefaulted and reach the briefing scroller instead.
let mapActive = null;

export function attachMapControls(canvas, { onGroundDown, onGroundDrag, onGroundUp, onGroundRight, isActive }) {
  mapCanvas = canvas;
  mapActive = isActive;

  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (PAN_KEYS[k] && isActive() && !(e.target instanceof HTMLInputElement)) {
      keys.add(k);
      if (k.startsWith('arrow')) e.preventDefault();
    }
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('contextmenu', e => e.preventDefault());

  const track = e => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
  };
  canvas.addEventListener('pointerenter', e => { track(e); pointer.inside = true; });
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; });

  canvas.addEventListener('pointerdown', e => {
    track(e);
    pointer.inside = true;
    if (!isActive()) return;
    if (e.button === 2) {
      const p = pickGround(e.clientX, e.clientY);
      if (p && onGroundRight && onGroundRight(p)) {
        e.preventDefault();
        return;
      }
      pointer.orbiting = true;
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    } else if (e.button === 0) {
      const p = pickGround(e.clientX, e.clientY);
      if (p) {
        pointer.commanding = true;
        onGroundDown(p, e);
      }
    }
  });

  canvas.addEventListener('pointermove', e => {
    track(e);
    if (!isActive()) return;
    if (pointer.orbiting) {
      rig.yaw -= (e.clientX - pointer.lastX) * RIG.orbitSpeed;
      rig.pitch = Math.max(RIG.pitchMin, Math.min(RIG.pitchMax, rig.pitch + (e.clientY - pointer.lastY) * RIG.pitchSpeed));
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
    } else if (pointer.commanding) {
      const p = pickGround(e.clientX, e.clientY);
      if (p) onGroundDrag(p);
    }
  });

  window.addEventListener('pointerup', e => {
    if (e.button === 2) pointer.orbiting = false;
    if (e.button === 0 && pointer.commanding) {
      pointer.commanding = false;
      onGroundUp();
    }
  });

  canvas.addEventListener('wheel', e => {
    if (!isActive()) return;
    e.preventDefault();
    rig.dist = Math.max(RIG.distMin, Math.min(RIG.distMax, rig.dist * (e.deltaY > 0 ? 1.1 : 1 / 1.1)));
  }, { passive: false });
}

function updateRig(dt, w, h) {
  // Map inactive (e.g. briefing open): drop held pan keys and skip key / edge panning.
  if (mapActive && !mapActive()) {
    keys.clear();
    return;
  }
  let fx = 0;
  let fz = 0;
  for (const k of keys) {
    fx += PAN_KEYS[k][0];
    fz += PAN_KEYS[k][1];
  }
  if (pointer.inside && !pointer.orbiting && !pointer.commanding) {
    if (pointer.x < RIG.edgePx) fx -= 1;
    else if (pointer.x > w - RIG.edgePx) fx += 1;
    if (pointer.y < RIG.edgePx) fz += 1;
    else if (pointer.y > h - RIG.edgePx) fz -= 1;
  }
  if (fx || fz) {
    const speed = rig.dist * RIG.panSpeed * dt;
    // forward = camera's horizontal look direction; right = perpendicular
    const fwdX = -Math.sin(rig.yaw);
    const fwdZ = -Math.cos(rig.yaw);
    rig.tx += (fwdX * fz + Math.cos(rig.yaw) * fx) * speed;
    rig.tz += (fwdZ * fz - Math.sin(rig.yaw) * fx) * speed;
    rig.tx = Math.max(-WORLD.half, Math.min(WORLD.half, rig.tx));
    rig.tz = Math.max(-WORLD.half, Math.min(WORLD.half, rig.tz));
  }
}

// ---------------------------------------------------------------------------
// Map-only 3D helpers
// ---------------------------------------------------------------------------
const helpers = new THREE.Group();
layers.mapOnly.add(helpers);

const sensorRing = drapedLine(128, 0x9dd2ff, 0.7);
const sensorSweep = drapedLine(24, 0x9dd2ff, 0.45);
helpers.add(sensorRing, sensorSweep);

function flatLine(points, color, opacity) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  line.frustumCulled = false;
  helpers.add(line);
  return line;
}
const ORBIT_SEGS = 64;
const MAX_PATH = 96;
const orbitLine = flatLine(ORBIT_SEGS + 1, 0x9dd2ff, 0.45);
const pathLine = flatLine(MAX_PATH, 0x9dd2ff, 0.85);

// Vertical altitude drop-lines (UAPs + Reaper), pooled
const dropGeo = new THREE.BufferGeometry();
const MAX_DROPS = 16;
dropGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_DROPS * 2 * 3), 3));
dropGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX_DROPS * 2 * 3), 3));
const dropLines = new THREE.LineSegments(dropGeo, new THREE.LineBasicMaterial({
  vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false
}));
dropLines.frustumCulled = false;
helpers.add(dropLines);
const groundTicks = Array.from({ length: MAX_DROPS }, () => {
  const l = drapedLine(20, 0xffffff, 0.6);
  helpers.add(l);
  return l;
});

const tmpColor = new THREE.Color();
function syncHelpers() {
  const r = sim.reaper;
  const range = sensorRadius();

  setDrapedArc(sensorRing, r.x, r.z, range, 0.8);
  // Radar sweep: a draped radial line
  const sweepA = sim.radarAngle;
  const sa = sensorSweep.geometry.attributes.position;
  for (let i = 0; i <= 24; i++) {
    const d = (range * i) / 24;
    const x = r.x + Math.cos(sweepA) * d;
    const z = r.z + Math.sin(sweepA) * d;
    sa.setXYZ(i, x, getTerrainHeight(x, z) + 0.8, z);
  }
  sa.needsUpdate = true;

  // Loiter orbit at flight altitude — red if the planned orbit sits in a sightline
  const conflict = zoneAtPoint(r.orbitCenter.x, r.orbitCenter.z);
  const oa = orbitLine.geometry.attributes.position;
  for (let i = 0; i <= ORBIT_SEGS; i++) {
    const ang = (i / ORBIT_SEGS) * TAU;
    oa.setXYZ(i, r.orbitCenter.x + Math.cos(ang) * r.orbitRadius, r.y, r.orbitCenter.z + Math.sin(ang) * r.orbitRadius);
  }
  oa.needsUpdate = true;
  orbitLine.material.color.set(conflict ? 0xff6050 : 0x9dd2ff);
  orbitLine.material.opacity = conflict ? 0.9 : 0.45;

  // Flight path
  const pa = pathLine.geometry.attributes.position;
  const pts = [{ x: r.x, z: r.z }, ...r.waypoints].slice(0, MAX_PATH);
  pts.forEach((p, i) => pa.setXYZ(i, p.x, r.y, p.z));
  pa.needsUpdate = true;
  pathLine.geometry.setDrawRange(0, pts.length > 1 ? pts.length : 0);

  // Drop-lines
  const da = dropGeo.attributes.position;
  const dc = dropGeo.attributes.color;
  const items = [{ x: r.x, y: r.y, z: r.z, hex: '#e8f5ff' }, ...sim.uaps.filter(u => !u.mapHidden).map(u => ({ x: u.x, y: u.y, z: u.z, hex: contactHex(u) }))]
    .slice(0, MAX_DROPS);
  items.forEach((it, i) => {
    const gy = getTerrainHeight(it.x, it.z);
    da.setXYZ(i * 2, it.x, it.y, it.z);
    da.setXYZ(i * 2 + 1, it.x, gy + 0.3, it.z);
    tmpColor.set(it.hex);
    dc.setXYZ(i * 2, tmpColor.r, tmpColor.g, tmpColor.b);
    dc.setXYZ(i * 2 + 1, tmpColor.r * 0.3, tmpColor.g * 0.3, tmpColor.b * 0.3);
    setDrapedArc(groundTicks[i], it.x, it.z, 1.4, 0.4);
    groundTicks[i].material.color.copy(tmpColor);
    groundTicks[i].visible = true;
  });
  for (let i = items.length; i < MAX_DROPS; i++) groundTicks[i].visible = false;
  da.needsUpdate = true;
  dc.needsUpdate = true;
  dropGeo.setDrawRange(0, items.length * 2);
}

// ---------------------------------------------------------------------------
// 2D overlay: labels, contact tags, telemetry
// ---------------------------------------------------------------------------
const v3 = new THREE.Vector3();
function project(x, y, z, w, h) {
  v3.set(x, y, z).project(camera);
  if (v3.z > 1 || v3.z < -1) return null;
  return { x: (v3.x * 0.5 + 0.5) * w, y: (-v3.y * 0.5 + 0.5) * h };
}

export function pickUapAt(clientX, clientY) {
  const rect = mapCanvas.getBoundingClientRect();
  return pickUapAtScreen(clientX - rect.left, clientY - rect.top, { project, w: rect.width, h: rect.height });
}

import { progressFor } from './cases.js';

const TEAM_STATE_LABEL = {
  staged: 'STAGED', moving: 'MOVING', enroute: 'EN ROUTE', securing: 'SECURING',
  exfil: 'EXFIL', idle: 'HOLDING'
};

function groundLabel(ctx, x, z, lift, lines, w, h) {
  const p = project(x, getTerrainHeight(x, z) + lift, z, w, h);
  if (!p) return;
  ctx.textAlign = 'center';
  const fonts = lines.map(([, , bold]) => `${bold ? 'bold ' : ''}10px ${FONT}`);
  let maxW = 0;
  lines.forEach(([text], i) => {
    ctx.font = fonts[i];
    maxW = Math.max(maxW, ctx.measureText(text).width);
  });
  const th = lines.length * 12;
  if (!claimLabel(p.x, p.y - 8, maxW + 8, th)) return;
  lines.forEach(([text, color, bold], i) => {
    ctx.font = fonts[i];
    ctx.fillStyle = color;
    ctx.fillText(text, p.x, p.y - 8 - (lines.length - 1 - i) * 12);
  });
}

function listOf(kind) {
  const a = sim.assets;
  if (kind === 'cannon') return Array.isArray(a.cannons) ? a.cannons : (a.cannon ? [a.cannon] : []);
  if (kind === 'lure') return Array.isArray(a.lures) ? a.lures : (a.lure ? [a.lure] : []);
  if (kind === 'sam') return a.sams || [];
  return [];
}

function offlineLeft(o) {
  if (!o) return 0;
  const left = Math.max(o.disabledUntil || 0, o.offlineUntil || 0) - (sim.elapsedReal || 0);
  return left > 0 ? Math.ceil(left) : 0;
}

function drawAssetLabels(ctx, w, h, t) {
  const { team } = sim.assets;
  const blink = Math.floor(t / 0.35) % 2 === 0;
  const offLine = (n) => [`OFFLINE ${n}s`, blink ? '#ff5246' : '#fbbf24', true];

  for (const lure of listOf('lure')) {
    const off = offlineLeft(lure);
    groundLabel(ctx, lure.x, lure.z, 3, [
      ['P3 LURE', '#7dffd4', true],
      off ? offLine(off) :
      [lure.active ? (lure.capturedId !== null ? 'BEACON ON · CONTACT INBOUND' : 'BEACON ON') : 'BEACON OFF',
        lure.active ? 'rgba(125,255,212,0.75)' : 'rgba(180,190,200,0.6)']
    ], w, h);
  }

  for (const cannon of listOf('cannon')) {
    const ammo = cannon.ammo != null ? ` · AMMO ${cannon.ammo}` : '';
    const off = offlineLeft(cannon);
    groundLabel(ctx, cannon.x, cannon.z, 4, [
      ['CANNON' + ammo, '#ffb07a', true],
      off ? offLine(off) :
      [cannon.armed ? (cannon.townHold ? 'HOLDING — TOWN BELOW' : cannon.trackId !== null ? (cannon.radarCued ? 'AUTO · RADAR CUED' : 'AUTO · TRACKING') : 'AUTO-FIRE') : 'HOLD FIRE',
        cannon.armed ? 'rgba(255,176,122,0.8)' : 'rgba(180,190,200,0.6)']
    ], w, h);
    const p = cannon.prediction;
    if (p) {
      const label = p.zoneName ? `⚠ IMPACT IN ${p.zoneName}` : p.viewName ? `⚠ IN VIEW OF ${p.viewName}` : 'PREDICTED IMPACT';
      groundLabel(ctx, p.x, p.z, 2, [[label, p.danger ? (blink ? '#ff3b30' : '#ff9a8f') : '#ffc04a', true]], w, h);
    }
  }

  for (const s of listOf('sam')) {
    const ready = !s.missile && (s.cooldown || 0) <= 0;
    const off = offlineLeft(s);
    groundLabel(ctx, s.x, s.z, 3, [
      ['SAM SITE', '#f0d080', true],
      off ? offLine(off) :
      [s.missile ? 'MISSILE AWAY' : ready ? 'READY' : 'RELOAD', s.missile ? '#ffd27a' : 'rgba(240,208,128,0.75)']
    ], w, h);
  }

  const helo = sim.helo;
  if (helo) {
    groundLabel(ctx, helo.x, helo.z, 3, [
      ['HELO — REPLACEMENT SQUAD', '#9cff9c', true],
      ['AIRLIFT INBOUND', blink ? '#d4ffd4' : 'rgba(156,255,156,0.7)']
    ], w, h);
  }

  const allTeams = (sim.assets.teams && sim.assets.teams.length) ? sim.assets.teams : (team ? [team] : []);
  allTeams.forEach((tm, i) => {
    const st = tm.state === 'securing'
      ? `SECURING ${Math.round(tm.progress * 100)}%`
      : TEAM_STATE_LABEL[tm.state] + (tm.carrying ? ` · CARGO: ${tm.carrying.cls.name}` : '');
    const off = offlineLeft(tm);
    groundLabel(ctx, tm.x, tm.z, 3, [
      [`GROUND TEAM ${i + 1}`, '#8dff9c', true],
      off ? offLine(off) :
      [tm.suppressed ? 'SUPPRESSED — CRIMSON OVERHEAD' : st, tm.suppressed ? '#ff5246' : 'rgba(141,255,156,0.8)']
    ], w, h);
    if (Math.hypot(tm.x - tm.stageX, tm.z - tm.stageZ) > 6) {
      groundLabel(ctx, tm.stageX, tm.stageZ, 1, [[`POST ${i + 1}`, 'rgba(141,255,156,0.6)']], w, h);
    } else {
      groundLabel(ctx, tm.stageX, tm.stageZ, -3, [[`AUTO ${TEAM.autoRadius}u`, 'rgba(141,255,156,0.45)']], w, h);
    }
  });

  for (const s of sim.sites) {
    if (s.mapHidden) continue;
    const base = s.kind === 'intact' ? RETRIEVAL.intactBase : RETRIEVAL.wreckBase;
    const pts = fmtMoney(Math.round(base * s.cls.mult));
    const sp = progressFor(s.uapId);
    const known = isSiteIdentified(s);
    const name = displaySiteName(s);
    const warn = (!known && s.tierKey === 'crimson') ? '  ?' : (!known ? '  ?' : '');
    const lines = [[`${s.kind === 'intact' ? 'INTACT' : 'WRECK'} ${name}${warn} · ${pts}  ${sp.filmed ? '●' : '○'}${sp.interacted ? '●' : '○'}${sp.recovered ? '●' : '○'}`, !known ? '#fbbf24' : (s.kind === 'intact' ? '#7dffd4' : '#ff9a5a'), true]];
    if (!known && s.tierKey === 'crimson') lines.push(['UNIDENTIFIED — DO NOT RECOVER', blink ? '#fbbf24' : '#e8d48a', true]);
    if (showsSiteAbductee(s)) lines.push(['CARRYING ABDUCTEE', '#ffb02e', true]);
    if (s.painted === true) lines.push(['◆ PAINTED · AUTO-RETRIEVE', '#c084fc', true]);
    if (s.kind === 'intact') {
      const left = Math.max(0, Math.ceil(RETRIEVAL.intactLiftoff - s.age));
      lines.push([`LIFT-OFF IN ${left}s`, left < 15 && blink ? '#ff5246' : 'rgba(125,255,212,0.7)']);
    }
    groundLabel(ctx, s.x, s.z, 4, lines, w, h);
  }
}

const TOOL_HINTS = {
  ORBIT: ['Click: loiter orbit · Drag: flight path · RMB asset: pick up', 'Click a contact: FOLLOW it (X releases) · Click ground: orbit · Drag: flight path'],
  LURE: ['Click: place P3 lure · RMB: pick up', 'Click: place another if supply remains · L: beacon · RMB: pick up'],
  CANNON: ['Click: place cannon · Drag: aim · RMB: pick up · locked once the shift starts', 'CANNONS LOCKED FOR THE SHIFT · always AUTO: engage identified hostiles in their arc'],
  TEAM: ['Click: place a ground team post (up to 3) · green ring = auto-recovery radius · RMB: pick up', 'Automatic: auto-recovers inside its ring · paint a crash with the camera to send it further · G: recall all'],
  JAMMER: ['Click: place EW jammer over open desert (pre-shift) · auto-bursts on IDENTIFIED hostiles in its ring · holds over towns and with an airliner in the ring', 'AUTO-BURST on identified hostiles · holds over towns / airliner in ring · Click a jammer or J: manual override for unknowns or a held burst (downs everything in radius, airliners too) · 40s recharge'],
  ROADBLOCK: ['Click a road: cut traffic · RMB: pick up', 'Click a road: drop a roadblock · RMB: pick up'],
  // decoys, gifts, the Night 6 fleet; never targets an airliner directly); while engaging a UFO it can misID a jet right beside
  // that UFO (small chance) or one crossing the SAM->UFO line of fire (smaller still). See AIRSPACE.iffErr*.
  // ("TOOL: SAM — " adds 12 chars; the prefix already names the SAM). The odds live in the Night 5 briefing / tip.
  SAM: ['Click: place · hostiles + unknowns, never an airliner alone; nearby / line-of-fire jets at risk · RMB: pick up', 'PRE-SHIFT ONLY · hostiles + unknowns, never an airliner alone; nearby / line-of-fire jets at risk'],
  RADAR: ['Click: place radar station · IDs contacts in range, cues guns/SAMs · crimsons will hunt it', 'PRE-SHIFT ONLY — radar cannot be placed mid-shift'],
  DISINFO: ['Disinfo squads deploy mid-shift · towns only', 'Tap: covers the NEAREST town (name + price shown) · tap again to confirm · buries posts and contains crashes there'],
  ARV: ['ARVs launch mid-shift: 3 hull points (intact craft 2, wreck 1) = 1 ARV', 'Click: send a ready ARV to patrol here · it IDs, paints and engages crimsons'],
  PRED: ['MQ-1 launches at shift start', 'Click an IDENTIFIED contact: Hellfire if in range, else the MQ-1 vectors in · Click ground: orbit · H fires at the pod lock']
};


function drawDroneStatus(ctx, w, h, t) {
  const r = sim.reaper;
  if (!r || r.down) return;
  const p = project(r.x, r.y, r.z, w, h);
  if (!p) return;
  const hull = Math.max(0, Math.min(100, r.hull ?? 100));
  const th = sim.threat;
  const danger = Boolean(th) && sim.phase === 'LIVE' && (sim.elapsedReal - th.at) < 0.8;
  if (danger) {
    const k = (t * 2.2) % 1;
    for (let i = 0; i < 2; i++) {
      const kk = (k + i * 0.5) % 1;
      ctx.strokeStyle = `rgba(255, 59, 48, ${(0.85 * (1 - kk)).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, 16 + kk * 44, 0, TAU); ctx.stroke();
    }
    ctx.strokeStyle = (Math.floor(t * 4) % 2 === 0) ? '#ff3b30' : '#ff9a8f';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, 15, 0, TAU); ctx.stroke();
  }
  const bw = 54; const bh = 6; const bx = p.x - bw / 2; const by = p.y + 20;
  ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
  const col = hull > 60 ? '#34d399' : hull > 30 ? '#fbbf24' : '#ff3b30';
  ctx.fillStyle = col; ctx.fillRect(bx, by, bw * hull / 100, bh);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(bx - 0.5, by - 0.5, bw + 1, bh + 1);
  ctx.font = `bold 9px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillStyle = danger && Math.floor(t * 4) % 2 === 0 ? '#ff3b30' : col;
  ctx.fillText(`HULL ${Math.round(hull)}%`, p.x, by + bh + 11);
}

function drawFeedPins(ctx, w, h) {
  const hovered = sim.exposure.hoveredPostId;
  const now = sim.elapsedReal;
  const prevAlign = ctx.textAlign;
  const latest = new Map();
  for (const post of sim.exposure.posts) {
    if (post.x == null || post.z == null) continue;
    const key = post.zoneId || `${post.x.toFixed(0)},${post.z.toFixed(0)}`;
    const prev = latest.get(key);
    if (!prev) latest.set(key, { post, count: 1 });
    else {
      prev.count += 1;
      if (post.id > prev.post.id) prev.post = post;
    }
  }
  for (const { post, count } of latest.values()) {
    const groundY = getTerrainHeight(post.x, post.z);
    const p = project(post.x, groundY + 10, post.z, w, h);
    if (!p) continue;
    const viral = post.viralNote || post.reach >= 10000 || post.heatGain >= 15;
    const age = now - (post.at || 0);
    const color = viral ? '#ff5246' : post.platform === 'IG' ? '#e0af68' : '#88c0d0';
    const focus = hovered === post.id;
    if (age >= 0 && age < 1.15) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = Math.max(0, 1 - age / 1.15);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 8 + age * 26, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    const s = focus ? 8 : 5;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.strokeStyle = color;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = focus ? 1.8 : 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s, 0);
    ctx.lineTo(0, s);
    ctx.lineTo(-s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(0, s);
    ctx.lineTo(0, s + 11);
    ctx.stroke();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.font = `bold 9px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText((post.packet || `#${post.id}`) + (count > 1 ? ` ×${count}` : ''), p.x, p.y - s - 4);
    if (focus) {
      ctx.font = `9px ${FONT}`;
      ctx.fillStyle = 'rgba(226, 238, 235, 0.95)';
      ctx.fillText(String(post.place || '').toUpperCase(), p.x, p.y + s + 14);
    }
  }
  ctx.textAlign = prevAlign;
}


// telemetry. Display-only (no input), so it is simply skipped there. Same query as roundN.css.
const SHORT_LANDSCAPE = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(min-width: 600px) and (max-height: 450px)')
  : null;

function drawMinimap(ctx, w, h) {
  if (SHORT_LANDSCAPE && SHORT_LANDSCAPE.matches) return;
  const size = Math.min(148, Math.max(112, Math.floor(Math.min(w, h) * 0.16)));
  const pad = 8;
  const x0 = 14;
  const y0 = h - 28 - size;
  const half = WORLD.half;
  const toX = x => x0 + pad + ((x + half) / (half * 2)) * (size - pad * 2);
  const toY = z => y0 + pad + ((z + half) / (half * 2)) * (size - pad * 2);

  ctx.save();
  ctx.fillStyle = 'rgba(4, 8, 12, 0.78)';
  ctx.strokeStyle = 'rgba(143, 209, 191, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(x0, y0, size, size);
  ctx.fill();
  ctx.stroke();

  // Lakes
  for (const lake of LEVEL.lakes || []) {
    ctx.fillStyle = 'rgba(40, 110, 130, 0.45)';
    ctx.beginPath();
    ctx.ellipse(toX(lake.x), toY(lake.z), (lake.rx / (half * 2)) * (size - pad * 2), (lake.rz / (half * 2)) * (size - pad * 2), 0, 0, TAU);
    ctx.fill();
  }

  // River
  ctx.strokeStyle = 'rgba(70, 120, 150, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const riverSteps = 24;
  for (let i = 0; i <= riverSteps; i++) {
    const z = -half + (i / riverSteps) * half * 2;
    const x = riverCenterX(z);
    if (i === 0) ctx.moveTo(toX(x), toY(z));
    else ctx.lineTo(toX(x), toY(z));
  }
  ctx.stroke();

  for (const stream of LEVEL.streams || []) {
    if (!stream.points || stream.points.length < 2) continue;
    ctx.strokeStyle = 'rgba(70, 120, 150, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    stream.points.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
      else ctx.lineTo(toX(pt.x), toY(pt.z));
    });
    ctx.stroke();
  }

  for (const field of LEVEL.sandFields || []) {
    ctx.fillStyle = 'rgba(180, 150, 90, 0.22)';
    ctx.beginPath();
    ctx.ellipse(toX(field.x), toY(field.z), (field.rx / (half * 2)) * (size - pad * 2), (field.rz / (half * 2)) * (size - pad * 2), 0, 0, TAU);
    ctx.fill();
  }

  // Restricted / special zones
  for (const zone of LEVEL.specialZones || []) {
    ctx.strokeStyle = zone.safeEngage ? 'rgba(120, 200, 120, 0.7)' : 'rgba(220, 160, 80, 0.7)';
    ctx.setLineDash([3, 2]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(toX(zone.x), toY(zone.z), (zone.radius / (half * 2)) * (size - pad * 2), 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Roads
  ctx.lineWidth = 1;
  for (const road of LEVEL.roads) {
    ctx.strokeStyle = road.traffic ? 'rgba(200, 190, 150, 0.55)' : 'rgba(160, 150, 120, 0.35)';
    ctx.beginPath();
    road.points.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
      else ctx.lineTo(toX(pt.x), toY(pt.z));
    });
    ctx.stroke();
  }

  if (getActiveMapId() === 'nevada') {
    for (const z of LEVEL.populatedZones) {
      const plan = getTownPlan(z);
      if (!plan) continue;
      ctx.fillStyle = 'rgba(255, 200, 140, 0.16)';
      ctx.strokeStyle = 'rgba(255, 200, 140, 0.4)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      plan.footprint.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(toX(pt.x), toY(pt.z));
        else ctx.lineTo(toX(pt.x), toY(pt.z));
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      for (const st of plan.streets) {
        if (!st.main && st.i !== 0) continue;
        ctx.beginPath();
        ctx.moveTo(toX(st.ax), toY(st.az));
        ctx.lineTo(toX(st.bx), toY(st.bz));
        ctx.stroke();
      }
    }
    ctx.lineWidth = 1;
  }

  // Zones
  for (const z of LEVEL.populatedZones) {
    const town = z.kind === 'town';
    ctx.fillStyle = town ? 'rgba(255, 200, 140, 0.9)' : 'rgba(210, 180, 130, 0.55)';
    ctx.beginPath();
    ctx.arc(toX(z.x), toY(z.z), town ? 3.2 : 1.8, 0, TAU);
    ctx.fill();
  }

  if (nightAt(prefs.campaignLevel).hasAirBase) {
    ctx.strokeStyle = 'rgba(200, 210, 180, 0.85)';
    ctx.lineWidth = 1.2;
    const hx = toX(AIR_BASE.x);
    const hz = toY(AIR_BASE.z);
    ctx.strokeRect(hx - 3, hz - 3, 6, 6);
  }

  // Camera look-at
  ctx.strokeStyle = 'rgba(157, 210, 255, 0.7)';
  ctx.lineWidth = 1;
  const cx = toX(rig.tx);
  const cz = toY(rig.tz);
  ctx.beginPath();
  ctx.moveTo(cx - 4, cz);
  ctx.lineTo(cx + 4, cz);
  ctx.moveTo(cx, cz - 4);
  ctx.lineTo(cx, cz + 4);
  ctx.stroke();

  // Reaper
  const r = sim.reaper;
  ctx.fillStyle = '#9dd2ff';
  ctx.beginPath();
  ctx.arc(toX(r.x), toY(r.z), 2.4, 0, TAU);
  ctx.fill();

  // UAPs
  for (const u of sim.uaps) {
    if (u.mapHidden) continue;
    if (isRevealedHostile(u)) { drawHostileMini(ctx, toX(u.x), toY(u.z), performance.now() / 1000); continue; }
    ctx.fillStyle = contactHex(u);
    ctx.beginPath();
    ctx.arc(toX(u.x), toY(u.z), 1.8, 0, TAU);
    ctx.fill();
  }

  ctx.font = `bold 8px ${FONT}`;
  ctx.fillStyle = 'rgba(215, 240, 235, 0.55)';
  ctx.textAlign = 'left';
  ctx.fillText('AO', x0 + 5, y0 + 11);
  ctx.restore();
}


// ---------------------------------------------------------------------------
// screen, edge arrow + 'GIFT <dist>u' when off screen. Reads sim.gifts only (no scheduling).
// ---------------------------------------------------------------------------
function visibleGift() {
  let best = null;
  for (const g of (sim.gifts || [])) {
    if (!g || g.hidden) continue;
    if (!(g.state === 'landed' || (g.state === 'pending' && g.predicted))) continue;
    if (!best || (g.mission && !best.mission)) best = g;
  }
  return best;
}

function drawGiftFraming(ctx, w, h, t) {
  const g = visibleGift();
  if (!g) return;
  const top = (HUD.topInset || 108) + 18, bot = h - 64, lft = 28, rgt = w - 28;
  const p = project(g.x, getTerrainHeight(g.x, g.z), g.z, w, h);
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);
  ctx.save();
  if (p && p.x >= lft && p.x <= rgt && p.y >= top && p.y <= bot) {
    ctx.strokeStyle = `rgba(52,211,153,${(0.25 + 0.55 * (1 - pulse)).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 22 + pulse * 14, 0, TAU); ctx.stroke();
    ctx.restore();
    return;
  }
  // Screen direction: projected point if available, else camera-yaw ground vector.
  const cx = w / 2, cy = (top + bot) / 2;
  let dx, dy;
  if (p) { dx = p.x - cx; dy = p.y - cy; }
  else {
    const gx = g.x - rig.tx, gz = g.z - rig.tz;
    const s = Math.sin(rig.yaw), c = Math.cos(rig.yaw);
    dx = gx * c - gz * s;      // right = (cos, -sin)
    dy = gx * s + gz * c;      // forward = (-sin, -cos) -> screen up is -dy
  }
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const k = Math.min(
    dx > 0 ? (rgt - cx) / dx : dx < 0 ? (lft - cx) / dx : Infinity,
    dy > 0 ? (bot - cy) / dy : dy < 0 ? (top - cy) / dy : Infinity
  );
  const ax = cx + dx * k, ay = cy + dy * k;
  const ang = Math.atan2(dy, dx);
  ctx.translate(ax, ay);
  ctx.rotate(ang);
  ctx.fillStyle = pulse > 0.5 ? '#34d399' : '#9fe8c8';
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-6, -8); ctx.lineTo(-2, 0); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.save();
  const src = sim.reaper || { x: rig.tx, z: rig.tz };
  const dist = Math.round(Math.hypot(g.x - src.x, g.z - src.z));
  const text = `GIFT ${dist}u`;
  ctx.font = `bold 10px ${FONT}`;
  const tw = ctx.measureText(text).width;
  const lx = Math.max(lft + tw / 2, Math.min(rgt - tw / 2, ax - dx * 26));
  const ly = Math.max(top + 10, Math.min(bot, ay - dy * 22 + 4));
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.strokeText(text, lx, ly);
  ctx.fillStyle = '#34d399';
  ctx.fillText(text, lx, ly);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
function worldRadiusPx(x, z, r, w, h) {
  const gy = getTerrainHeight(x, z);
  const a = project(x, gy, z, w, h);
  const b = project(x + r, gy, z, w, h);
  if (!a || !b) return null;
  return { c: a, r: Math.hypot(b.x - a.x, b.y - a.y) };
}

function drawEventMarkers(ctx, w, h, t) {
  const est = sim.eventEstimate;
  const site = sim.eventSite;
  if (!est && !site) return;
  ctx.save();
  if (est && Number.isFinite(est.x) && Number.isFinite(est.z)) {
    const pr = worldRadiusPx(est.x, est.z, est.r || 60, w, h);
    if (pr) {
      ctx.strokeStyle = 'rgba(251,191,36,0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 7]);
      ctx.beginPath(); ctx.arc(pr.c.x, pr.c.y, Math.max(8, pr.r), 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      groundLabel(ctx, est.x, est.z, 6, [['LEGACY ESTIMATE', '#fbbf24', true]], w, h);
    }
  }
  if (site && Number.isFinite(site.x) && Number.isFinite(site.z)) {
    const p = project(site.x, getTerrainHeight(site.x, site.z), site.z, w, h);
    if (p) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3);
      ctx.fillStyle = 'rgba(255,107,61,0.85)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ff6b3d';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 12 + pulse * 3, 0, TAU); ctx.stroke();
      const heat = Math.max(0, Math.min(100, Math.round(Number(sim.eventHeat) || 0)));
      groundLabel(ctx, site.x, site.z, 10, [
        ['THE EVENT', '#ff8a5c', true],
        [`EVENT HEAT ${heat}%`, heat >= 75 ? '#ff5246' : '#fbbf24', false]
      ], w, h);
    }
  }
  ctx.restore();
}

const labelBoxes = [];
function resetLabelPack(w, h) {
  labelBoxes.length = 0;
  const inset = HUD.topInset || 108;
  // Reserved HTML HUD: left telemetry, center score, right mutes/gallery
  labelBoxes.push({ x: 0, y: 0, w: Math.min(360, w * 0.32), h: inset });
  labelBoxes.push({ x: w / 2 - 180, y: 0, w: 360, h: inset });
  labelBoxes.push({ x: w - 340, y: 0, w: 340, h: inset + 8 });
  labelBoxes.push({ x: 0, y: h - 28, w: w, h: 28 });
  labelBoxes.push({ x: w - 260, y: h - 48, w: 260, h: 22 });
  const size = Math.min(148, Math.max(112, Math.floor(Math.min(w, h) * 0.16)));
  labelBoxes.push({ x: 6, y: h - 40 - size, w: size + 18, h: size + 24 });
  labelBoxes.push({ x: w - 52, y: h - 104, w: 52, h: 52 });
}
function claimLabel(cx, baseline, tw, th, pad = 4) {
  const box = { x: cx - tw / 2, y: baseline - th + 3, w: tw, h: th };
  for (const o of labelBoxes) {
    if (box.x < o.x + o.w + pad && box.x + box.w + pad > o.x &&
        box.y < o.y + o.h + pad && box.y + box.h + pad > o.y) return false;
  }
  labelBoxes.push(box);
  return true;
}
function tryLabel(ctx, text, x, y, font, color, align = 'center', pad = 4) {
  ctx.font = font;
  const tw = ctx.measureText(text).width + 8;
  const cx = align === 'start' ? x + tw / 2 - 4 : align === 'end' ? x - tw / 2 + 4 : x;
  if (!claimLabel(cx, y, tw, 12, pad)) return false;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
  return true;
}

function drawOverlay(ctx, w, h) {
  const e = sim.exposure;
  const t = performance.now() / 1000;
  const zoom = rig.dist;
  resetLabelPack(w, h);
  ctx.textAlign = 'center';

  const showPop = zoom < 640;
  const showHomesteads = zoom < 300;
  const showCorridors = zoom >= 220 && zoom <= 620;
  const showRoads = zoom < 520;
  const zoneNames = new Set();
  for (const pz of LEVEL.populatedZones) {
    if (pz.name) zoneNames.add(pz.name.toLowerCase());
  }
  const softPad = zoom >= 500 ? 22 : 4;

  // Towns first (highest priority world labels)
  for (const z of LEVEL.populatedZones) {
    if (z.kind !== 'town') continue;
    const zs = e.zones[z.id];
    const hot = sim.elapsedReal - zs.lastPostAt <= EXPOSURE.escalationWindow;
    const p = project(z.x, getTerrainHeight(z.x, z.z - zs.radius) + 1, z.z - zs.radius, w, h);
    if (!p) continue;
    const pop = `POP ${z.pop.toLocaleString('en-US')}${hot ? ' · ⚠ POSTED' : ''}`;
    ctx.font = `bold 11px ${FONT}`;
    const nw = ctx.measureText(z.name).width;
    ctx.font = `10px ${FONT}`;
    const pw = ctx.measureText(pop).width;
    const blockW = Math.max(nw, showPop ? pw : 0) + 10;
    const blockH = showPop ? 24 : 13;
    if (!claimLabel(p.x, p.y - 3, blockW, blockH)) continue;
    ctx.font = `bold 11px ${FONT}`;
    ctx.fillStyle = 'rgba(255, 222, 180, 0.95)';
    ctx.fillText(z.name, p.x, p.y - (showPop ? 14 : 4));
    if (showPop) {
      ctx.font = `10px ${FONT}`;
      ctx.fillStyle = hot ? 'rgba(255, 130, 115, 0.95)' : 'rgba(255, 222, 180, 0.65)';
      ctx.fillText(pop, p.x, p.y - 3);
    }
  }

  if (nightAt(prefs.campaignLevel).hasAirBase) {
    const p = project(AIR_BASE.x, getTerrainHeight(AIR_BASE.x, AIR_BASE.z) + 2, AIR_BASE.z, w, h);
    if (p) {
      const two = zoom < 500;
      ctx.font = `bold 10px ${FONT}`;
      const tw = ctx.measureText(AIR_BASE.name).width;
      if (claimLabel(p.x, p.y + (two ? 1 : -10), tw + 8, two ? 22 : 12)) {
        ctx.fillStyle = 'rgba(200, 210, 180, 0.9)';
        ctx.fillText(AIR_BASE.name, p.x, p.y - 10);
        if (two) {
          ctx.font = `9px ${FONT}`;
          ctx.fillStyle = 'rgba(200, 210, 180, 0.55)';
          ctx.fillText('DIVERT FIELD', p.x, p.y + 1);
        }
      }
    }
  }

  for (const zone of LEVEL.specialZones || []) {
    if (zone.name && AIR_BASE.name && zone.name.toLowerCase() === AIR_BASE.name.toLowerCase()) continue;
    if (zone.name && zoneNames.has(zone.name.toLowerCase())) continue;
    const p = project(zone.x, getTerrainHeight(zone.x, zone.z) + 2, zone.z, w, h);
    if (p) tryLabel(ctx, zone.name, p.x, p.y, `bold 10px ${FONT}`, zone.safeEngage ? 'rgba(150, 220, 150, 0.85)' : 'rgba(220, 180, 120, 0.85)', 'center', softPad);
  }
  for (const field of LEVEL.sandFields || []) {
    const p = project(field.x, getTerrainHeight(field.x, field.z) + 2, field.z, w, h);
    if (p) tryLabel(ctx, field.name, p.x, p.y, `10px ${FONT}`, 'rgba(210, 190, 140, 0.8)');
  }
  for (const lake of LEVEL.lakes || []) {
    if (!lake.name) continue;
    const y = (lake.bed ?? -6) + 3;
    const p = project(lake.x, y, lake.z, w, h);
    if (p) tryLabel(ctx, lake.name, p.x, p.y, `10px ${FONT}`, 'rgba(160, 200, 210, 0.75)');
  }
  for (const isl of LEVEL.islands || []) {
    if (!isl.name) continue;
    const p = project(isl.x, getTerrainHeight(isl.x, isl.z) + (isl.h || 4), isl.z, w, h);
    if (p) tryLabel(ctx, isl.name, p.x, p.y, `10px ${FONT}`, 'rgba(200, 210, 180, 0.8)');
  }
  for (const mark of LEVEL.landmarks || []) {
    if (!mark.name || mark.kind === 'runway') continue;
    if (zoneNames.has(mark.name.toLowerCase())) continue;
    if (mark.kind === 'hangar' && zoom >= 400) continue;
    let p;
    if (mark.kind === 'peak') {
      const sp = snapToPeak(mark.x, mark.z, 22);
      p = project(sp.x, sp.h + 5, sp.z, w, h);
    } else {
      p = project(mark.x, getTerrainHeight(mark.x, mark.z) + (mark.h || 4), mark.z, w, h);
    }
    if (p) tryLabel(ctx, mark.name, p.x, p.y, `10px ${FONT}`, 'rgba(255, 220, 140, 0.85)', 'center', softPad);
  }

  // Orbit warning
  const r = sim.reaper;
  if (sim.phase === 'PRE_SHIFT' && zoneAtPoint(r.orbitCenter.x, r.orbitCenter.z)) {
    const p = project(r.orbitCenter.x, r.y, r.orbitCenter.z + r.orbitRadius, w, h);
    if (p) tryLabel(ctx, 'ORBIT IN SIGHTLINE', p.x, p.y + 14, `bold 10px ${FONT}`, '#ff7a6e');
  }
  drawAssetLabels(ctx, w, h, t);
  drawDroneStatus(ctx, w, h, t);
  drawFeedPins(ctx, w, h);

  // UAP contact blips + tags (glyphs always; text yields to towns)
  const range = sensorRadius();
  ctx.textAlign = 'start';
  for (const u of sim.uaps) {
    if (u.mapHidden) continue;
    const p = project(u.x, u.y, u.z, w, h);
    if (!p) continue;
    const color = (isIdentified(u) && u.tierKey === 'prismatic')
      ? `hsl(${Math.floor((u.phase * 90) % 360)}, 88%, 68%)`
      : contactHex(u);
    const inSensor = Math.hypot(u.x - r.x, u.z - r.z) <= range;
    const hostile = isRevealedHostile(u);
    if (hostile) {
      drawHostileMarker(ctx, p, t, u.phase || 0);
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 7);
      ctx.lineTo(p.x + 7, p.y);
      ctx.lineTo(p.x, p.y + 7);
      ctx.lineTo(p.x - 7, p.y);
      ctx.closePath();
      ctx.stroke();
      if (inSensor) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 11 + Math.sin(u.phase * 2) * 3, 0, TAU);
        ctx.stroke();
      }
    }
    const pp = progressFor(u.id);
    const known = isIdentified(u);
    const ptag = hostile ? packTag(u) : '';
    const line1 = known
      ? `${ptag ? ptag + ' ' : ''}${displayName(u)} ${u.cls.mult.toFixed(1)}X  ${pp.filmed ? '●' : '○'}${pp.interacted ? '●' : '○'}${pp.recovered ? '●' : '○'}`
      : 'UNKNOWN';
    const line2 = showsAbductee(u)
      ? 'CARRYING ABDUCTEE'
      : known
        ? `FL${Math.round(toFeet(u.y) / 100)} · ${displayTier(u)} · ${u.lane ? u.lane.id : 'OFF-CORR'}`
        : 'UNSCANNED BLIP';
    ctx.font = `bold 10px ${FONT}`;
    const w1 = ctx.measureText(line1).width;
    ctx.font = `10px ${FONT}`;
    const w2 = ctx.measureText(line2).width;
    const tw = Math.max(w1, w2) + 8;
    const offsets = [{ dx: 12, dy: 0 }, { dx: 12, dy: -16 }, { dx: 12, dy: 16 }, { dx: -tw - 4, dy: 0 }];
    let placed = null;
    for (const o of offsets) {
      if (claimLabel(p.x + o.dx + tw / 2, p.y + o.dy + 9, tw, 22, 3)) { placed = o; break; }
    }
    if (!placed) continue;
    ctx.textAlign = 'start';
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillStyle = hostile ? '#ff8a7e' : '#e6f4f1';
    ctx.fillText(line1, p.x + placed.dx, p.y + placed.dy - 3);
    ctx.font = `10px ${FONT}`;
    ctx.fillStyle = showsAbductee(u) ? '#ffb02e' : 'rgba(210, 235, 230, 0.75)';
    ctx.fillText(line2, p.x + placed.dx, p.y + placed.dy + 9);
  }

  ctx.textAlign = 'center';
  // Homesteads, corridors, roads — dropped first when space is tight
  for (const z of LEVEL.populatedZones) {
    if (z.kind === 'town') continue;
    const zs = e.zones[z.id];
    const hot = sim.elapsedReal - zs.lastPostAt <= EXPOSURE.escalationWindow;
    if (!hot && !showHomesteads) continue;
    const p = project(z.x, getTerrainHeight(z.x, z.z - zs.radius) + 1, z.z - zs.radius, w, h);
    if (!p) continue;
    const name = hot ? `${z.name} ⚠` : z.name;
    tryLabel(ctx, name, p.x, p.y - 4, `10px ${FONT}`,
      hot ? 'rgba(255, 120, 110, 0.9)' : 'rgba(255, 222, 180, 0.55)');
  }

  if (showCorridors) {
    for (const hw of LEVEL.superHighways) {
      const c = corridorPoint(hw, 0.5);
      const p = project(c.x, c.y, c.z, w, h);
      if (p) tryLabel(ctx, `UAP CORRIDOR ${hw.id}`, p.x, p.y - 8, `10px ${FONT}`, 'rgba(110, 210, 255, 0.6)');
    }
  }
  if (showRoads) {
    for (const road of LEVEL.roads) {
      const labelPts = road.ctrl || road.points;
      const mid = labelPts[Math.min(1, labelPts.length - 1)];
      const p = project(mid.x, getTerrainHeight(mid.x, mid.z) + 1, mid.z, w, h);
      if (p) tryLabel(ctx, road.label, p.x + 18, p.y, `10px ${FONT}`, 'rgba(210, 200, 160, 0.5)');
    }
  }
  ctx.textAlign = 'start';

  // Corner telemetry
  const alt = currentAltitude();
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = 'rgba(215, 240, 235, 0.85)';
  const hs = window.innerWidth < 600 ? document.getElementById('hintStack') : null;
  if (!(hs && !hs.hidden)) ctx.fillText(`SAT-ISR // ${LEVEL.name} // RQ-4 GLOBAL HAWK-11 // ${alt.id} FL${Math.round(droneAltFeet(r.y) / 100)}`, 14, h - 14);
  ctx.textAlign = 'end';
  ctx.fillText(`CIV ACTIVITY ${Math.round(e.activity * 100)}%  ·  TRAFFIC ${e.vehicles.length}`, w - 14, h - 14);
  ctx.fillStyle = 'rgba(215, 240, 235, 0.45)';
  ctx.fillText('WASD/EDGE PAN · RMB ORBIT · WHEEL ZOOM', w - 14, h - 30);

  // Compass: north is -z — bottom-right, clear of the Music/Audio/Alerts stack
  const cx = w - 30;
  const cy = h - 78;
  const north = rig.yaw; // facing west (yaw 90°) puts north on the right
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(north);
  ctx.strokeStyle = 'rgba(215, 240, 235, 0.6)';
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, TAU);
  ctx.moveTo(0, -11);
  ctx.lineTo(4, 2);
  ctx.lineTo(-4, 2);
  ctx.closePath();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(215, 240, 235, 0.85)';
  ctx.font = `bold 10px ${FONT}`;
  ctx.fillText('N', 0, -16);
  ctx.restore();
  ctx.textAlign = 'start';

  drawMinimap(ctx, w, h);

  let sightText = '';
  let sightBlink = false;
  if (e.exposedZoneId) {
    const zs = e.zones[e.exposedZoneId];
    const pct = Math.round(Math.min(1, zs.exposure / EXPOSURE.postThreshold) * 100);
    sightText = `⚠ CIVILIAN SIGHTLINE: ${exposureLabel(e.exposedZoneId)} — EXPOSURE ${pct}%`;
    sightBlink = Math.floor(t / 0.35) % 2 !== 0;
  }

  // Scan ring
  const sc = activeScan && activeScan();
  if (sc && sc.u) {
    const sp = project(sc.u.x, sc.u.y, sc.u.z, w, h);
    if (sp) {
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, sc.progress)));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.25)';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 26, 0, TAU);
      ctx.stroke();
    }
  }

  // Command assets
  const drawZone = (x, z, rad, color) => {
    const a = project(x, getTerrainHeight(x, z), z, w, h);
    const b = project(x + rad, getTerrainHeight(x, z), z, w, h);
    if (!a || !b) return;
    const px = Math.hypot(b.x - a.x, b.y - a.y);
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(a.x, a.y, Math.max(6, px), 0, TAU);
    ctx.stroke();
    return a;
  };
  ctx.lineWidth = 1;
  drawArsenalOverlay(ctx, { project, getTerrainHeight, groundLabel, w, h, t: sim.elapsedReal || 0 });
  drawLogisticsOverlay(ctx, { project, getTerrainHeight, groundLabel, w, h, t: sim.elapsedReal || 0 });
  drawUfoOverlay(ctx, { project, getTerrainHeight, groundLabel, w, h, t: sim.elapsedReal || 0 });
  drawEventMarkers(ctx, w, h, t);
  drawGiftFraming(ctx, w, h, t);
  drawAirspaceOverlay(ctx, { project, getTerrainHeight, groundLabel, w, h, t: sim.elapsedReal || 0 });
  for (const b of (sim.assets.roadblocks || [])) {
    if (b.broken) continue;
    const a = project(b.x, getTerrainHeight(b.x, b.z), b.z, w, h);
    if (a) {
      ctx.fillStyle = '#34D399';
      ctx.fillRect(a.x - 6, a.y - 2, 12, 4);
    }
  }

  // Cluster warning rings while an asset tool is selected
  for (const s of (sim.assets.sams || [])) {
    const rad = (ASSET.sam && ASSET.sam.radius) || 160;
    const a = drawZone(s.x, s.z, rad, s.missile ? 'rgba(251,191,36,0.7)' : 'rgba(240,208,128,0.4)');
    if (a) { ctx.fillStyle = '#F0D080'; ctx.beginPath(); ctx.moveTo(a.x, a.y - 6); ctx.lineTo(a.x + 4, a.y + 4); ctx.lineTo(a.x - 4, a.y + 4); ctx.closePath(); ctx.fill(); }
    if (s.missile) {
      const m = project(s.missile.x, s.missile.y || 10, s.missile.z, w, h);
      if (m) { ctx.fillStyle = '#fff3c4'; ctx.fillRect(m.x - 2, m.y - 2, 4, 4); }
    }
  }
  if (sim.helo) {
    const hp = project(sim.helo.x, sim.helo.y || 20, sim.helo.z, w, h);
    if (hp) {
      ctx.fillStyle = '#9cff9c';
      ctx.fillRect(hp.x - 5, hp.y - 2, 10, 4);
      ctx.strokeStyle = 'rgba(156,255,156,0.8)';
      ctx.beginPath(); ctx.moveTo(hp.x - 8, hp.y); ctx.lineTo(hp.x + 8, hp.y); ctx.stroke();
    }
  }

  if (['LURE','CANNON','TEAM','JAMMER','ROADBLOCK','SAM','RADAR'].includes(sim.tool) && (sim.phase !== 'LIVE' || sim.tool === 'ROADBLOCK')) {
    const pts = [];
    for (const l of listOf('lure')) pts.push(l);
    for (const c of listOf('cannon')) pts.push(c);
    for (const s of listOf('sam')) pts.push(s);
    for (const tm of (sim.assets.teams || [])) pts.push(tm);
    for (const j of (sim.assets.jammers || [])) pts.push(j);
    for (const r of (sim.assets.radars || [])) pts.push(r);
    for (const b of (sim.assets.roadblocks || [])) if (!b.broken) pts.push(b);
    ctx.strokeStyle = 'rgba(248,113,113,0.35)';
    for (const p of pts) drawZone(p.x, p.z, SUPPLY.clusterRange, 'rgba(248,113,113,0.35)');
  }
  drawJammerHullLabels(ctx, { project, getTerrainHeight, w, h, font: FONT });

  const live = sim.phase === 'LIVE' ? 1 : 0;
  syncHintStack(sightText, sightBlink, `TOOL: ${sim.tool} — ${(TOOL_HINTS[sim.tool] || ['', ''])[live]}`);
}

// stack outside COMMAND view / PRE_SHIFT·LIVE, since this only runs while the map renders.
const hintCache = { sight: null, blink: null, tool: null, budget: null };
function syncHintStack(sight, blink, tool) {
  const stack = document.getElementById('hintStack');
  if (!stack) return;
  const sEl = document.getElementById('sightlineHint');
  const tEl = document.getElementById('toolHint');
  const on = sim.phase === 'PRE_SHIFT' || sim.phase === 'LIVE';
  if (stack.hidden === on) stack.hidden = !on;
  if (sEl && sight !== hintCache.sight) {
    hintCache.sight = sight;
    sEl.textContent = sight;
    sEl.hidden = !sight;
  }
  if (sEl && blink !== hintCache.blink) {
    hintCache.blink = blink;
    sEl.classList.toggle('is-blink', blink);
  }
  if (tEl && tool !== hintCache.tool) {
    hintCache.tool = tool;
    tEl.textContent = tool;
    tEl.hidden = !tool;
  }
  // measure the deck top twice a second so the strip never covers the asset bar.
  if (on && window.innerWidth < 600) {
    const t = performance.now();
    if (!(t - (hintCache.deckAt || 0) < 500)) {
      hintCache.deckAt = t;
      const deck = document.querySelector('.deck');
      const r = deck && deck.offsetParent ? deck.getBoundingClientRect() : null;
      const gap = r && r.height > 0 ? Math.max(8, Math.round(window.innerHeight - r.top + 6)) : 8;
      if (gap !== hintCache.deckGap) { hintCache.deckGap = gap; stack.style.setProperty('--hint-bottom', gap + 'px'); }
    }
  }
  const bEl = document.getElementById('budgetHint');
  if (bEl) {
    let over = on && sim.view === 'COMMAND' && isNevadaAO();
    if (over) {
      const t = performance.now();
      if (!(t - (hintCache.budgetAt || 0) < 250) || hintCache.budget == null) {
        hintCache.budgetAt = t;
        hintCache.budgetProj = projectedEndBank() < 0;
      }
      over = Boolean(hintCache.budgetProj);
    }
    if (over !== hintCache.budget) {
      hintCache.budget = over;
      bEl.hidden = !over;
    }
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
export function renderMap(dt, w, h, overlayCtx) {
  updateRig(dt, w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  applyRig();
  syncHelpers();

  scene.fog.density = 0.00115;
  layers.mapOnly.visible = true;
  layers.flirOnly.visible = false;
  actors.reaper.visible = true;
  renderer.setRenderTarget(null);
  renderer.render(scene, camera);

  drawOverlay(overlayCtx, w, h);
}
