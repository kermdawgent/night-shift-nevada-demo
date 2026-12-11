// EO/IR FLIR Pod View — the Reaper Belly Gimbal Camera.
//
// Renders the SAME world3d scene from a gimbal mounted at
// (reaper.x, reaper.y - POD.mountDrop, reaper.z), then grades it through a
// thermal shader (WHOT / BHOT / NVG). Hot = bright in the scene: emissive UAP
// hulls, window lights and headlights glow; terrain and sky stay cold.
//
// Gimbal model: the boresight servo chases (target direction + operator
// cursor offset) with inertia, so fast or erratic contacts drift off-centre
// and the operator has to lead them. Reticle lock accuracy for scoring comes
// from the true angle between boresight and target.

import * as THREE from 'three';
import { ZOOMS, POD, HUD } from './config.js';
import { sim, prefs, currentAltitude, toFeet, renderPos } from './state.js';
import { scene, renderer, layers, actors } from './world3d.js';
import { terrainOcclusion, waterHide } from './terrain.js';
import { isStraitsFog, inJamZone, inBloom, inStorm } from './maps/runtime.js';
import { displayName, isIdentified, activeScan, showsAbductee, droneAltFeet } from './scan.js';

const FONT = "'JetBrains Mono', 'Cascadia Mono', Consolas, 'Courier New', monospace";
const DEG = Math.PI / 180;

export const camera = new THREE.PerspectiveCamera(POD.fovAt1x, 16 / 9, 0.3, 1400);

// ---------------------------------------------------------------------------
// Gimbal math
// ---------------------------------------------------------------------------
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const mount = r => {
  const p = renderPos(r);
  return { x: p.x, y: p.y - POD.mountDrop, z: p.z };
};

// Visual camera (smoothed). Sim gimbal angles stay in sim.pod for scoring.
const camPos = new THREE.Vector3();
const camFwd = new THREE.Vector3();
const camLook = new THREE.Vector3();
const _wantPos = new THREE.Vector3();
const _wantFwd = new THREE.Vector3();
let camReady = false;
let camSmoothOn = true;
const CAM_POS_RATE = 30;
const CAM_LOOK_RATE = 22;

export function resetFlirCamera() { camReady = false; }

const _probe = new THREE.Vector3();
export const trackLog = { on: false, rows: [], droneOn: false, drone: [] };
function logTrack(w, h) {
  if (!trackLog.on) return;
  const u = lockedTarget();
  if (!u) return;
  const p = renderPos(u);
  _probe.set(p.x, p.y, p.z).project(camera);
  trackLog.rows.push({ t: performance.now(), sx: (_probe.x * 0.5 + 0.5) * w, sy: (-_probe.y * 0.5 + 0.5) * h });
}
export function setCamSmooth(on) { camSmoothOn = !!on; camReady = false; }
export function cameraSample() {
  const f = camReady ? camFwd : dirFrom(sim.pod.yaw, sim.pod.pitch);
  const q = camera.quaternion;
  return {
    x: camera.position.x, y: camera.position.y, z: camera.position.z,
    fx: f.x, fy: f.y, fz: f.z,
    qw: q.w, qx: q.x, qy: q.y, qz: q.z
  };
}


// yaw 0 = north (-z), positive toward east (+x); pitch positive = up
function anglesTo(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  return { yaw: Math.atan2(dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

function dirFrom(yaw, pitch) {
  const c = Math.cos(pitch);
  return new THREE.Vector3(Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c);
}

const halfFovV = () => ((POD.fovAt1x / ZOOMS[prefs.zoomIdx]) * DEG) / 2;
const lockedTarget = () => sim.uaps.find(u => u.id === sim.pod.lockedUapId);

export function boresightError(u) {
  const a = anglesTo(mount(sim.reaper), u);
  const bore = dirFrom(sim.pod.yaw, sim.pod.pitch);
  const toT = dirFrom(a.yaw, a.pitch);
  return Math.acos(Math.min(1, Math.max(-1, bore.dot(toT))));
}

export function uapsInFrame(uaps, aspect = 16 / 9) {
  const half = halfFovV() * 1.05;
  const halfH = Math.atan(Math.tan(halfFovV()) * aspect) * 1.05;
  const m = mount(sim.reaper);
  const out = [];
  for (const u of uaps) {
    const a = anglesTo(m, u);
    if (Math.abs(wrap(a.yaw - sim.pod.yaw)) <= halfH && Math.abs(a.pitch - sim.pod.pitch) <= half) out.push(u);
  }
  return out;
}

// Snap the gimbal near the target with a small random acquisition error.
export function acquireTarget(u) {
  const a = anglesTo(mount(sim.reaper), u);
  const pod = sim.pod;
  pod.yaw = a.yaw + (Math.random() - 0.5) * halfFovV() * 0.8;
  pod.pitch = a.pitch + (Math.random() - 0.5) * halfFovV() * 0.6;
  pod.cursorX = 0;
  pod.cursorY = 0;
}

export function aimAt(u) {
  const a = anglesTo(mount(sim.reaper), { x: u.x, y: u.y || 0, z: u.z });
  const pod = sim.pod;
  pod.yaw = a.yaw;
  pod.pitch = Math.max(-80 * DEG, Math.min(80 * DEG, a.pitch));
  pod.cursorX = 0;
  pod.cursorY = 0;
}

// Operator cursor in normalised screen units (-1..1, +y down).
export function setGimbalCursor(nx, ny) {
  sim.pod.cursorX = Math.max(-1, Math.min(1, nx));
  sim.pod.cursorY = Math.max(-1, Math.min(1, ny));
}

// Advances servo inertia + focus. Returns slew speed (deg/s) for audio.
export function updateGimbal(dt, aspect = 16 / 9) {
  const pod = sim.pod;
  const tv = prefs.polarity === 'TV';
  let u = lockedTarget() || (pod.lockedSiteId != null ? (sim.sites || []).find(s => s.id === pod.lockedSiteId) : null);
  const half = halfFovV();
  const halfH = Math.atan(Math.tan(half) * aspect);
  if (tv) {
    let best = null;
    let be = Infinity;
    for (const c of uapsInFrame(sim.uaps, aspect)) {
      const e = boresightError(c);
      if (e < be) { be = e; best = c; }
    }
    if (!best) {
      const k0 = Math.min(1, dt * POD.slewRate);
      const dY = pod.cursorX * POD.cursorReach * halfH * k0 * 2;
      const dP = -pod.cursorY * POD.cursorReach * half * k0 * 2;
      pod.yaw = wrap(pod.yaw + dY);
      pod.pitch = Math.max(-80 * DEG, Math.min(80 * DEG, pod.pitch + dP));
      pod.error = half * 2;
      pod.focus += (0.9 - pod.focus) * Math.min(1, dt * 4);
      return (Math.hypot(dY, dP) / Math.max(dt, 1e-3)) / DEG;
    }
    u = best;
  }
  if (!u) return 0;
  const a = anglesTo(mount(sim.reaper), u);

  // Cursor right -> look right (target slides left), cursor down -> look down
  let wantYaw = a.yaw + pod.cursorX * POD.cursorReach * halfH;
  let wantPitch = a.pitch - pod.cursorY * POD.cursorReach * half;
  if (tv) {
    wantYaw = pod.yaw + pod.cursorX * POD.cursorReach * halfH * 2;
    wantPitch = pod.pitch - pod.cursorY * POD.cursorReach * half * 2;
  }
  const k = Math.min(1, dt * POD.slewRate);
  const dYaw = wrap(wantYaw - pod.yaw) * k;
  const dPitch = (wantPitch - pod.pitch) * k;
  pod.yaw = wrap(pod.yaw + dYaw);
  pod.pitch = Math.max(-80 * DEG, Math.min(80 * DEG, pod.pitch + dPitch));

  const bore = dirFrom(pod.yaw, pod.pitch);
  const toT = dirFrom(a.yaw, a.pitch);
  pod.error = Math.acos(Math.min(1, Math.max(-1, bore.dot(toT))));

  const errFrac = pod.error / half;
  const desiredFocus = Math.max(0.45, 1 - errFrac * 0.35);
  pod.focus += (desiredFocus - pod.focus) * Math.min(1, dt * 4);

  return (Math.hypot(dYaw, dPitch) / Math.max(dt, 1e-3)) / DEG;
}

// Reticle lock: target inside the centre gate.
export function isPointLocked() {
  return sim.pod.error < POD.lockGate * halfFovV();
}

// ---------------------------------------------------------------------------
// Thermal grading pass
// ---------------------------------------------------------------------------
const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
const gradeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const gradeScene = new THREE.Scene();
const gradeMat = new THREE.ShaderMaterial({
  uniforms: {
    tScene: { value: target.texture },
    mode: { value: 0 },
    time: { value: 0 },
    focus: { value: 1 },
    res: { value: new THREE.Vector2(1, 1) }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tScene;
    uniform int mode;
    uniform float time, focus;
    uniform vec2 res;
    varying vec2 vUv;
    float rand(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 px = 1.0 / res;
      float blur = (1.0 - focus) * 4.0;
      vec3 c = texture2D(tScene, vUv).rgb;
      vec3 b = 0.25 * (
        texture2D(tScene, vUv + vec2(px.x, 0.0) * blur).rgb +
        texture2D(tScene, vUv - vec2(px.x, 0.0) * blur).rgb +
        texture2D(tScene, vUv + vec2(0.0, px.y) * blur).rgb +
        texture2D(tScene, vUv - vec2(0.0, px.y) * blur).rgb);
      c = mix(c, b, clamp(blur / 4.0, 0.0, 1.0));

      if (mode == 3) {
        vec3 tv = pow(max(c, vec3(0.0)), vec3(1.0 / 1.35)) * 1.55 + vec3(0.035);
        tv += (rand(vUv * res + time) - 0.5) * 0.08;
        tv *= 0.94 + 0.06 * sin(vUv.y * res.y * 1.5708);
        vec2 dd = vUv - 0.5;
        tv *= 1.0 - dot(dd, dd) * 0.8;
        gl_FragColor = vec4(clamp(tv, 0.0, 1.0), 1.0);
        return;
      }
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // Two-slope remap: cool pixels -> mid greys, hot emissive -> ~1.0
      float cool = 0.12 + clamp(l * 3.0, 0.0, 1.0) * 0.28;
      float hotv = 0.40 + clamp((l - 0.2) * 1.4, 0.0, 1.0) * 0.60;
      l = mix(cool, hotv, smoothstep(0.15, 0.45, l));
      // Horizontal thermal halation for very bright pixels
      float bleed = 0.0;
      for (int i = 1; i <= 4; i++) {
        float o = float(i) * px.x * 1.5;
        float wgt = 1.0 / (1.0 + float(i) * float(i) * 0.5);
        vec3 s1 = texture2D(tScene, vUv + vec2(o, 0.0)).rgb;
        vec3 s2 = texture2D(tScene, vUv - vec2(o, 0.0)).rgb;
        float l1 = dot(s1, vec3(0.299, 0.587, 0.114));
        float l2 = dot(s2, vec3(0.299, 0.587, 0.114));
        bleed += wgt * (smoothstep(0.55, 0.9, l1) + smoothstep(0.55, 0.9, l2));
      }
      l += bleed * 0.12;
      // Noise stronger in darker bands
      l += (rand(vUv * res + time) - 0.5) * 0.16 * (1.0 - l) * (1.0 - l)
         + (rand(vUv * res - time) - 0.5) * 0.02;
      l *= 0.93 + 0.07 * sin(vUv.y * res.y * 1.5708);            // scanlines
      vec2 d = vUv - 0.5;
      l *= 1.0 - dot(d, d) * 0.9;                                // vignette
      l = clamp(l, 0.0, 1.0);

      vec3 outc = mode == 0 ? vec3(l)
                : mode == 1 ? vec3(1.0 - l)
                : vec3(0.12, 1.0, 0.24) * l * 1.15 + vec3(0.0, 0.035, 0.0);
      gl_FragColor = vec4(outc, 1.0);
    }
  `,
  depthTest: false,
  depthWrite: false
});
gradeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gradeMat));

// ---------------------------------------------------------------------------
// HUD overlay (reticle, tapes, telemetry)
// ---------------------------------------------------------------------------
const v3 = new THREE.Vector3();

function drawOverlay(ctx, w, h, u) {
  const pod = sim.pod;
  const pol = prefs.polarity;
  const zoom = ZOOMS[prefs.zoomIdx];
  const tvMode = pol === 'TV';
  const polLabel = tvMode ? 'CCTV' : pol;
  const ink = tvMode ? '#f3e6b8' : pol === 'WHOT' ? '#e8f1f5' : pol === 'BHOT' ? '#101418' : '#76ff7a';
  const cx = w / 2;
  const cy = h / 2;
  const locked = isPointLocked();
  const top = HUD.topInset || 108;

  ctx.save();
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 1.4;

  // Centre gate brackets (tighten on point-lock)
  const gate = locked ? 34 : 52;
  const arm = 12;
  ctx.beginPath();
  ctx.moveTo(cx - gate, cy - gate + arm); ctx.lineTo(cx - gate, cy - gate); ctx.lineTo(cx - gate + arm, cy - gate);
  ctx.moveTo(cx + gate - arm, cy - gate); ctx.lineTo(cx + gate, cy - gate); ctx.lineTo(cx + gate, cy - gate + arm);
  ctx.moveTo(cx + gate, cy + gate - arm); ctx.lineTo(cx + gate, cy + gate); ctx.lineTo(cx + gate - arm, cy + gate);
  ctx.moveTo(cx - gate + arm, cy + gate); ctx.lineTo(cx - gate, cy + gate); ctx.lineTo(cx - gate, cy + gate - arm);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - 14, cy); ctx.lineTo(cx - 5, cy);
  ctx.moveTo(cx + 5, cy); ctx.lineTo(cx + 14, cy);
  ctx.moveTo(cx, cy - 14); ctx.lineTo(cx, cy - 5);
  ctx.moveTo(cx, cy + 5); ctx.lineTo(cx, cy + 14);
  ctx.stroke();

  // Azimuth tape (scrolls with gimbal yaw) — sits below the reserved HTML HUD band
  const azDeg = ((pod.yaw / DEG) + 360) % 360;
  const tapeY = top + 10;
  ctx.beginPath();
  ctx.moveTo(cx - 110, tapeY);
  ctx.lineTo(cx + 110, tapeY);
  const pxPerDeg = 4;
  for (let d = Math.ceil((azDeg - 27) / 5) * 5; d <= azDeg + 27; d += 5) {
    const x = cx + (d - azDeg) * pxPerDeg;
    ctx.moveTo(x, tapeY - (d % 10 === 0 ? 7 : 4));
    ctx.lineTo(x, tapeY);
  }
  ctx.moveTo(cx, tapeY + 2);
  ctx.lineTo(cx - 4, tapeY + 8);
  ctx.lineTo(cx + 4, tapeY + 8);
  ctx.closePath();
  ctx.stroke();

  // Elevation tape
  const elDeg = pod.pitch / DEG;
  ctx.beginPath();
  ctx.moveTo(w - 28, cy - 75);
  ctx.lineTo(w - 28, cy + 75);
  for (let d = Math.ceil((elDeg - 15) / 5) * 5; d <= elDeg + 15; d += 5) {
    const y = cy - (d - elDeg) * 5;
    ctx.moveTo(w - 28, y);
    ctx.lineTo(w - (d % 10 === 0 ? 18 : 22), y);
  }
  ctx.stroke();

  const r = sim.reaper;
  const alt = currentAltitude();
  const progressFor = id => (sim.caseProgress && sim.caseProgress[id]) || { filmed: false, interacted: false, recovered: false };
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillText(`${tvMode ? 'CCTV' : 'FLIR'} // ${polLabel} // ${zoom.toFixed(1)}X  FOV ${(POD.fovAt1x / zoom).toFixed(1)}°`, 16, top + 16);
  const fog = !!isStraitsFog(sim.elapsedReal);
  const jam = inJamZone(r.x, r.z);
  const ridge = u ? Math.max(
    terrainOcclusion(r.x, r.y - (POD.mountDrop || 1.5), r.z, u.x, u.y, u.z),
    waterHide(u.x, u.y, u.z, fog)
  ) : 0;
  let track = ridge > 0.35 ? 'TRACK: RIDGE MASK' : locked ? 'TRACK: POINT-LOCK' : 'TRACK: AREA-SLEW';
  if (u && ridge > 0.35 && waterHide(u.x, u.y, u.z, fog) > 0.5) {
    track = fog ? 'TRACK: STRAITS FOG' : 'TRACK: USO MASK';
  }
  if (tvMode) track = 'TRACK: MANUAL';
  if (u && u.decoy) track = 'TRACK: DECOY';
  if (jam) track = 'TRACK: SENSOR JAM';
  const bloom = inBloom(r.x, r.z, sim.elapsedReal);
  const storm = inStorm(r.x, r.z);
  if (bloom) track = 'TRACK: BLOOM WASH';
  else if (storm) track = 'TRACK: STORM CLUTTER';
  ctx.fillText(track, 16, top + 32);
  if (bloom) {
    ctx.fillStyle = 'rgba(255,200,120,0.55)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d7e6d0';
  } else if (storm) {
    ctx.fillStyle = 'rgba(160,180,200,0.18)';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = 'rgba(220,230,240,0.25)';
      ctx.fillRect(Math.random() * w, Math.random() * h, 1, 6 + Math.random() * 8);
    }
    ctx.fillStyle = '#d7e6d0';
  }

  ctx.fillText(`OWN ALT ${droneAltFeet(r.y)} FT (${alt.id})`, 16, top + 48);
  ctx.fillText(`AZ ${azDeg.toFixed(0).padStart(3, '0')}°  EL ${elDeg >= 0 ? '+' : ''}${elDeg.toFixed(1)}°`, 16, top + 64);

  if (u) {
    // Target box around the contact's projected position
    v3.set(u.x, u.y, u.z).project(camera);
    if (v3.z < 1 && ridge < 0.35) {
      const tx = (v3.x * 0.5 + 0.5) * w;
      const ty = (-v3.y * 0.5 + 0.5) * h;
      const bs = 9;
      ctx.lineWidth = 1;
      ctx.strokeRect(tx - bs, ty - bs, bs * 2, bs * 2);
      ctx.lineWidth = 1.4;
    }
    const slant = Math.hypot(u.x - r.x, u.y - (r.y - POD.mountDrop), u.z - r.z);
    const cp = progressFor(u.id);
    if (cp.filmed || cp.interacted || cp.recovered) {
      ctx.fillText(`CASE ${cp.filmed ? 'F' : '·'}${cp.interacted ? 'L' : '·'}${cp.recovered ? 'R' : '·'}`, 16, top + 80);
    }
    if (showsAbductee(u)) {
      ctx.fillStyle = '#ffb02e';
      ctx.fillText('CARRYING ABDUCTEE', 16, top + 96);
      ctx.fillStyle = '#d7e6d0';
    }
    ctx.fillText(isIdentified(u) ? `CLASS: ${displayName(u)} (${u.cls.mult.toFixed(1)}X)` : 'CLASS: UNKNOWN', 16, h - 30);
    ctx.fillText(`RNG: ${(slant * 0.2).toFixed(1)} NM  ALT: ${toFeet(u.y)} FT  ERR ${(pod.error / DEG).toFixed(2)}°`, 16, h - 14);
  }

  const barW = 84;
  const sc = activeScan && activeScan();
  if (sc && sc.u && u && sc.u.id === u.id) {
    ctx.fillText(`SCAN ${Math.round(sc.progress * 100)}%`, 16, (HUD.topInset || 108) + 80);
  }
  ctx.fillText(`FOCUS ${Math.round(pod.focus * 100)}%`, w - 112, h - 26);
  ctx.strokeRect(w - 112, h - 20, barW, 7);
  ctx.fillRect(w - 112, h - 20, barW * pod.focus, 7);

  if (pod.recording) {
    const pct = Math.min(100, Math.round((pod.recordHoldTime / (pod.videoHold || POD.videoHoldSeconds)) * 100));
    ctx.fillStyle = '#ff4c45';
    ctx.beginPath();
    ctx.arc(w - 150, top + 12, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(`REC FMV ${pct}%`, w - 140, top + 16);
  }

  if (pod.cue && pod.cue.t > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, pod.cue.t / 0.4);
    ctx.font = `bold 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = ink;
    ctx.fillText(pod.cue.text, cx, cy + gate + 18);
    ctx.restore();
  }

  if (sim.exposure.exposedZoneId) {
    ctx.fillStyle = '#ff4c45';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ CIVILIAN SIGHTLINE — EXPOSURE BUILDING', cx, h - 46);
    ctx.textAlign = 'start';
  }
  ctx.restore();

  if (pod.shutterFlash > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${pod.shutterFlash * 0.65})`;
    ctx.fillRect(0, 0, w, h);
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
export function updateFlirCamera(dt, w, h) {
  const pod = sim.pod;
  const m = mount(sim.reaper);
  camera.fov = POD.fovAt1x / ZOOMS[prefs.zoomIdx];
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  _wantPos.set(m.x, m.y, m.z);
  // so the camera never chases a target that steps every sim tick.
  const al = sim.renderAlpha || 0;
  const yaw = pod._pyaw == null ? pod.yaw : pod.yaw + wrap(pod.yaw - pod._pyaw) * al;
  const pitch = pod._ppitch == null ? pod.pitch : pod.pitch + (pod.pitch - pod._ppitch) * al;
  _wantFwd.copy(dirFrom(yaw, pitch));
  if (!camReady || !camSmoothOn) {
    camPos.copy(_wantPos);
    camFwd.copy(_wantFwd);
    camReady = true;
  } else {
    const kPos = 1 - Math.exp(-CAM_POS_RATE * Math.max(dt, 0));
    const kLook = 1 - Math.exp(-CAM_LOOK_RATE * Math.max(dt, 0));
    camPos.lerp(_wantPos, kPos);
    camFwd.lerp(_wantFwd, kLook);
    if (camFwd.lengthSq() > 1e-8) camFwd.normalize();
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook.copy(camPos).add(camFwd));
  camera.updateMatrixWorld();
}

export function probeFlirFrame(dt, w, h, t) {
  updateFlirCamera(dt, w, h);
  if (!trackLog.on) return;
  const u = lockedTarget();
  if (!u) return;
  const p = renderPos(u);
  _probe.set(p.x, p.y, p.z).project(camera);
  trackLog.rows.push({ t, sx: (_probe.x * 0.5 + 0.5) * w, sy: (-_probe.y * 0.5 + 0.5) * h });
}

export function renderFlir(dt, w, h, overlayCtx) {
  const pod = sim.pod;
  updateFlirCamera(dt, w, h);

  const dpr = renderer.getPixelRatio();
  const pw = Math.floor(w * dpr);
  const ph = Math.floor(h * dpr);
  if (target.width !== pw || target.height !== ph) target.setSize(pw, ph);

  scene.fog.density = 0.0035;
  layers.mapOnly.visible = false;
  layers.flirOnly.visible = true;
  actors.reaper.visible = false; // the camera is inside the airframe's shadow

  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);

  gradeMat.uniforms.mode.value = prefs.polarity === 'WHOT' ? 0 : prefs.polarity === 'BHOT' ? 1 : prefs.polarity === 'TV' ? 3 : 2;
  gradeMat.uniforms.time.value = (performance.now() / 1000) % 100;
  gradeMat.uniforms.focus.value = pod.focus;
  gradeMat.uniforms.res.value.set(pw, ph);
  renderer.render(gradeScene, gradeCam);

  drawOverlay(overlayCtx, w, h, lockedTarget());
  logTrack(w, h);
  flirFrameKey = flirKey();
}

// otherwise zoom + polarity at that render. A capture only copies the canvas when it matches now.
let flirFrameKey = '';
function flirKey() { return `${prefs.zoomIdx}|${prefs.polarity}`; }
export function markFlirStale() { flirFrameKey = ''; }

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// One image per capture at HUD.captureWidth (1280) px wide, same aspect as the pod view; a portrait view
// keeps its aspect with the long side capped at HUD.captureMaxLong (2300). Paths:
//   'canvas'    the WebGL canvas is already >= the capture width: downscale a copy of it (no re-render);
//   'offscreen' re-render the FLIR scene + grade pass into offscreen targets at the capture size and read
//               them back (a REAL higher-resolution frame, not an upscale);
//   'canvas-fallback' the offscreen path failed: copy the canvas at its own size (never upscaled).
// The reticle / HUD text is redrawn on top with drawOverlay scaled by captureWidth / cssWidth, so it stays
// sharp and keeps its on-screen layout. The grade pass gets the SCREEN pixel size as `res`, so scanline
// density and blur match what the player saw. All renderer / camera / uniform / layer state is restored.
export const captureInfo = { path: '', w: 0, h: 0, cssW: 0, cssH: 0, srcW: 0, srcH: 0, scale: 0, samples: 0, ms: 0, error: '', count: 0 };
const _capSize = new THREE.Vector2();

function captureSize(cssW, cssH) {
  const want = HUD.captureWidth || 1280;
  const maxLong = HUD.captureMaxLong || 2300;
  let w = want;
  let h = Math.round(want * cssH / cssW);
  if (h > maxLong) {
    h = maxLong;
    w = Math.round(maxLong * cssW / cssH);
  }
  let lim = 4096;
  try {
    const gl = renderer.getContext();
    lim = Math.min(lim, renderer.capabilities.maxTextureSize || 4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096);
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    if (vp && vp.length >= 2) lim = Math.min(lim, vp[0], vp[1]);
  } catch (_) { /* keep 4096 */ }
  const over = Math.max(w, h) / lim;
  if (over > 1) {
    w = Math.floor(w / over);
    h = Math.floor(h / over);
  }
  return { w: Math.max(2, w), h: Math.max(2, h) };
}

function renderOffscreen(ctx, cw, ch, cssW, cssH) {
  const u = gradeMat.uniforms;
  const prev = {
    target: renderer.getRenderTarget(),
    fog: scene.fog ? scene.fog.density : null,
    mapOnly: layers.mapOnly.visible,
    flirOnly: layers.flirOnly.visible,
    reaper: actors.reaper.visible,
    aspect: camera.aspect,
    tScene: u.tScene.value,
    mode: u.mode.value,
    focus: u.focus.value,
    resX: u.res.value.x,
    resY: u.res.value.y
  };
  // Supersampled relative to the screen already; skip MSAA on very large (portrait) frames to bound memory.
  const samples = cw * ch > 1600 * 900 ? 0 : 4;
  captureInfo.samples = samples;
  let sceneRT = null;
  let gradeRT = null;
  try {
    sceneRT = new THREE.WebGLRenderTarget(cw, ch, { samples });
    gradeRT = new THREE.WebGLRenderTarget(cw, ch, { depthBuffer: false });
    if (scene.fog) scene.fog.density = 0.0035;
    layers.mapOnly.visible = false;
    layers.flirOnly.visible = true;
    actors.reaper.visible = false;
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();

    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);

    const dpr = renderer.getPixelRatio();
    u.tScene.value = sceneRT.texture;
    u.mode.value = prefs.polarity === 'WHOT' ? 0 : prefs.polarity === 'BHOT' ? 1 : prefs.polarity === 'TV' ? 3 : 2;
    u.focus.value = sim.pod.focus;
    u.res.value.set(Math.floor(cssW * dpr), Math.floor(cssH * dpr)); // SCREEN px: same look as on screen
    renderer.setRenderTarget(gradeRT);
    renderer.render(gradeScene, gradeCam);

    const img = ctx.createImageData(cw, ch);
    const buf = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);
    renderer.readRenderTargetPixels(gradeRT, 0, 0, cw, ch, buf);
    // The grade pass writes alpha 1.0 everywhere; zero alpha = the readback did not happen.
    if (buf[3] === 0 && buf[buf.length - 1] === 0) {
      captureInfo.error = 'readback empty';
      return false;
    }
    // GL rows are bottom-up; flip in place.
    const row = cw * 4;
    const tmp = new Uint8Array(row);
    for (let y = 0, y2 = ch - 1; y < y2; y++, y2--) {
      const a = y * row;
      const b = y2 * row;
      tmp.set(buf.subarray(a, a + row));
      buf.copyWithin(a, b, b + row);
      buf.set(tmp, b);
    }
    ctx.putImageData(img, 0, 0);
    return true;
  } finally {
    renderer.setRenderTarget(prev.target);
    if (scene.fog && prev.fog != null) scene.fog.density = prev.fog;
    layers.mapOnly.visible = prev.mapOnly;
    layers.flirOnly.visible = prev.flirOnly;
    actors.reaper.visible = prev.reaper;
    camera.aspect = prev.aspect;
    camera.updateProjectionMatrix();
    u.tScene.value = prev.tScene;
    u.mode.value = prev.mode;
    u.focus.value = prev.focus;
    u.res.value.set(prev.resX, prev.resY);
    if (sceneRT) sceneRT.dispose();
    if (gradeRT) gradeRT.dispose();
  }
}

// Returns { canvas, path } (a 2D canvas holding the finished still) or null.
export function renderCaptureCanvas() {
  const t0 = performance.now();
  const glc = renderer.domElement;
  renderer.getSize(_capSize);
  const cssW = _capSize.x || glc.clientWidth;
  const cssH = _capSize.y || glc.clientHeight;
  if (!glc || !glc.width || !glc.height || !cssW || !cssH) return null;
  captureInfo.error = '';
  const { w: cw, h: ch } = captureSize(cssW, cssH);
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  let ctx = out.getContext('2d');
  if (!ctx) return null;
  let path = '';
  // in the same tick as entering the pod or a zoom / polarity change) re-render it offscreen below.
  const canvasFresh = flirFrameKey !== '' && flirFrameKey === flirKey();
  if (glc.width >= cw && canvasFresh) {
    try {
      ctx.drawImage(glc, 0, 0, cw, ch);
      path = 'canvas';
    } catch (e) { captureInfo.error = String((e && e.message) || e); }
  }
  if (!path) {
    try {
      updateFlirCamera(0, cssW, cssH);
      if (renderOffscreen(ctx, cw, ch, cssW, cssH)) path = 'offscreen';
    } catch (e) { captureInfo.error = String((e && e.message) || e); }
  }
  if (!path) {
    // Fallback: the canvas at its own size (or smaller), never upscaled.
    const fw = Math.min(glc.width, cw);
    const fh = Math.max(1, Math.round(fw * cssH / cssW));
    out.width = fw;
    out.height = fh;
    ctx = out.getContext('2d');
    try {
      ctx.drawImage(glc, 0, 0, fw, fh);
      path = 'canvas-fallback';
    } catch (e) {
      captureInfo.error = String((e && e.message) || e);
      return null;
    }
  }
  // Overlay (reticle, tapes, telemetry) redrawn at the still's scale; the shutter flash is not baked in.
  const pod = sim.pod;
  const flash = pod.shutterFlash;
  pod.shutterFlash = 0;
  const kx = out.width / cssW;
  const ky = out.height / cssH;
  ctx.save();
  try {
    ctx.setTransform(kx, 0, 0, ky, 0, 0);
    drawOverlay(ctx, cssW, cssH, lockedTarget());
  } catch (e) {
    captureInfo.error = captureInfo.error || String((e && e.message) || e);
  } finally {
    ctx.restore();
    pod.shutterFlash = flash;
  }
  Object.assign(captureInfo, {
    path, w: out.width, h: out.height, cssW, cssH, srcW: glc.width, srcH: glc.height,
    scale: Math.round(kx * 1000) / 1000, ms: Math.round(performance.now() - t0), count: captureInfo.count + 1
  });
  if (path !== 'offscreen') captureInfo.samples = 0;
  return { canvas: out, path };
}
