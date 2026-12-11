// Class-specific meshes for contact types beyond the base set.
// addClassParts builds parts; animateClassMesh runs per frame with no allocations.

import { isRevealedHostile } from './ufoMap.js';

const TAU = Math.PI * 2;
let G = null; // geometry cache, created on first use
let V = null;

function villainGeos(T) {
  if (V) return V;
  // Barbed arrowhead hull, nose toward +x (the heading axis the world3d root yaws onto)
  const s = new T.Shape();
  s.moveTo(1.35, 0);
  s.lineTo(-0.6, 1.05);
  s.lineTo(-0.3, 0.42);
  s.lineTo(-0.78, 0.3);
  s.lineTo(-0.5, 0);
  s.lineTo(-0.78, -0.3);
  s.lineTo(-0.3, -0.42);
  s.lineTo(-0.6, -1.05);
  s.lineTo(1.35, 0);
  const hull = new T.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false });
  hull.rotateX(-Math.PI / 2);
  hull.translate(0, -0.05, 0);
  const seams = new T.EdgesGeometry(hull, 20);
  // Inner chevron seam scribed into the top skin
  const inner = new T.ShapeGeometry(s).scale(0.55, 0.55, 1).rotateX(-Math.PI / 2).translate(0.12, 0.06, 0);
  const innerSeam = new T.EdgesGeometry(inner);
  inner.dispose();
  V = {
    hull,
    seams,
    innerSeam,
    ring: new T.TorusGeometry(1.0, 0.05, 5, 24).rotateX(Math.PI / 2),
    spike: new T.ConeGeometry(0.09, 0.42, 4),
    core: new T.IcosahedronGeometry(0.2, 1),
    shell: new T.IcosahedronGeometry(0.34, 1),
    halo: new T.IcosahedronGeometry(0.62, 1)
  };
  return V;
}

// Built lazily the first time a contact is revealed as crimson, so unknowns carry no tell-tale geometry.
function buildVillainKit(T, root) {
  const g = villainGeos(T);
  const kit = new T.Group();
  kit.name = 'crimsonKit';

  const hullMat = new T.MeshLambertMaterial({ color: 0x120507, emissive: 0x3a0000, flatShading: true });
  kit.add(mesh(g.hull, hullMat));
  const seamMat = new T.LineBasicMaterial({ color: 0xff3a1e });
  kit.add(new T.LineSegments(g.seams, seamMat));
  kit.add(new T.LineSegments(g.innerSeam, seamMat));

  // Rotating spiked blade ring
  const blades = new T.Group();
  const ringMat = new T.MeshLambertMaterial({ color: 0x1a0b0c, emissive: 0x5a0505, flatShading: true });
  blades.add(mesh(g.ring, ringMat));
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const sp = mesh(g.spike, ringMat, Math.cos(a) * 1.12, 0, Math.sin(a) * 1.12);
    sp.rotation.set(0, -a, -Math.PI / 2); // cone tip (+y) -> radially outward
    blades.add(sp);
  }
  kit.add(blades);

  // Pulsing reactor cores (belly + spine) — white-hot centre so FLIR reads them as the hottest pixels
  const coreMat = new T.MeshBasicMaterial({ color: 0xfff0e6 });
  const shellMat = new T.MeshBasicMaterial({
    color: 0xff2a10, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false
  });
  const haloMat = new T.MeshBasicMaterial({
    color: 0xff1a0a, transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false
  });
  const cores = new T.Group();
  for (const y of [-0.3, 0.32]) {
    const c = new T.Group();
    c.position.set(0.1, y, 0);
    c.add(mesh(g.core, coreMat), mesh(g.shell, shellMat), mesh(g.halo, haloMat));
    cores.add(c);
  }
  kit.add(cores);

  kit.visible = false; // updateVillain flips it on (and shrinks the class body) on the same frame
  root.add(kit);
  return { kit, blades, cores, seamMat, shellMat, haloMat, hullMat };
}

// Shows/hides the crimson kit and drives its pulse. Allocation-free after the one-time build.
function updateVillain(m, d, u, t) {
  const on = isRevealedHostile(u);
  if (!on && !d.villain) return;
  if (on && !d.villain && THREE) d.villain = buildVillainKit(THREE, m);
  const v = d.villain;
  if (!v) return;
  if (v.kit.visible !== on) {
    v.kit.visible = on;
    d.spin.scale.setScalar(on ? 0.62 : 1); // class body shrinks into the villain hull
    if (d.glow) {
      if (d.glowBase == null) d.glowBase = d.glow.scale.x;
      d.glow.scale.setScalar(d.glowBase);
    }
  }
  if (!on) return;
  const ph = u.phase || 0;
  const p = 0.5 + 0.5 * Math.sin(t * 6 + ph);
  v.blades.rotation.y = -t * 3.2;
  const cs = 0.9 + 0.25 * p;
  v.cores.children[0].scale.setScalar(cs);
  v.cores.children[1].scale.setScalar(cs * 0.8);
  v.shellMat.opacity = 0.35 + 0.4 * p;
  v.haloMat.opacity = 0.1 + 0.18 * p;
  v.seamMat.color.setRGB(1, 0.12 + 0.3 * p, 0.06 + 0.1 * p);
  v.hullMat.emissive.setRGB(0.16 + 0.14 * p, 0, 0);
  if (d.glow && d.glowBase != null) d.glow.scale.setScalar(d.glowBase * (1.25 + 0.3 * p));
}

function geos(THREE) {
  if (G) return G;
  // Manta wing: swept triangle with curved tips
  const s = new THREE.Shape();
  s.moveTo(0.9, 0);
  s.lineTo(-0.5, 1.5);
  s.quadraticCurveTo(-0.75, 1.65, -0.6, 1.2);
  s.quadraticCurveTo(-0.25, 0.4, -0.35, 0);
  s.quadraticCurveTo(-0.25, -0.4, -0.6, -1.2);
  s.quadraticCurveTo(-0.75, -1.65, -0.5, -1.5);
  s.lineTo(0.9, 0);
  const wing = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
  wing.rotateX(-Math.PI / 2);
  wing.translate(0, -0.04, 0);

  G = {
    tetra: new THREE.TetrahedronGeometry(0.9, 0),
    tetraCore: new THREE.OctahedronGeometry(0.2, 0),
    ico: new THREE.IcosahedronGeometry(0.75, 1),
    blobCore: new THREE.SphereGeometry(0.35, 12, 8),
    beamOrb: new THREE.SphereGeometry(0.3, 14, 10),
    halo: new THREE.TorusGeometry(0.62, 0.045, 6, 28),
    wing,
    dot: new THREE.SphereGeometry(0.08, 6, 4),
    hemi: new THREE.SphereGeometry(0.55, 16, 8, 0, TAU, 0, Math.PI / 2),
    tent: new THREE.CylinderGeometry(0.025, 0.012, 1, 4).translate(0, -0.5, 0),
    ellip: new THREE.SphereGeometry(0.55, 14, 10),
    hornetLow: new THREE.SphereGeometry(0.3, 10, 8),
    stinger: new THREE.ConeGeometry(0.1, 0.5, 6),
    tendril: new THREE.CylinderGeometry(0.02, 0.01, 0.6, 4).translate(0, -0.3, 0),
    egg: new THREE.SphereGeometry(0.6, 20, 14),
    hex: new THREE.CylinderGeometry(1, 0.9, 0.22, 6),
    hexDome: new THREE.SphereGeometry(0.3, 10, 6, 0, TAU, 0, Math.PI / 2),
    fin: new THREE.BoxGeometry(0.4, 0.3, 0.05),
    lens: new THREE.SphereGeometry(1, 20, 10).scale(1, 0.18, 1),
    light: new THREE.SphereGeometry(0.06, 6, 4),
    puff: new THREE.SphereGeometry(0.14, 6, 4)
  };
  return G;
}

const STAR_COLS = [0x2dd4bf, 0x4ade80, 0x3b82f6, 0xef4444, 0xffffff];

function mesh(g, m, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  return o;
}
let THREE = null; // set by addClassParts

export function addClassParts(T, id, ctx) {
  THREE = T;
  const built = buildClassParts(T, id, ctx);
  // base classes (orb/disk/…) still return false and let world3d build their parts.
  const ud = ctx.root.userData;
  if (!ud.anim) ud.anim = 'base';
  return built;
}

function buildClassParts(T, id, ctx) {
  const g = geos(T);
  const { root, spin, body, hot, tint, color } = ctx;
  const ud = root.userData;
  const basic = (c, extra) => new T.MeshBasicMaterial({ color: c, ...extra });

  switch (id) {
    case 'tetra': {
      const dark = new T.MeshLambertMaterial({ color: 0x08090b, flatShading: true });
      spin.add(mesh(g.tetra, dark));
      spin.add(mesh(g.tetraCore, body));
      const puffMat = basic(0xffffff, { transparent: true, opacity: 0.5 });
      for (let i = 0; i < 3; i++) spin.add(mesh(g.puff, puffMat, (i - 1) * 0.35, -0.7 - i * 0.12, 0.1 * i));
      ud.anim = 'tumble';
      return true;
    }
    case 'blob': {
      const shell = new T.MeshLambertMaterial({
        color: 0x330000, emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0.55, flatShading: true
      });
      tint.push(shell);
      spin.add(mesh(g.ico, shell));
      const core = mesh(g.blobCore, hot);
      spin.add(core);
      ud.core = core;
      ud.anim = 'pulse';
      return true;
    }
    case 'beam': {
      const dim = new T.MeshLambertMaterial({ color: 0x15181c, emissive: color, emissiveIntensity: 0.2 });
      tint.push(dim);
      spin.add(mesh(g.beamOrb, dim));
      const haloMat = basic(color, { transparent: true, opacity: 0.9 });
      tint.push(haloMat);
      const halo = mesh(g.halo, haloMat);
      halo.rotation.x = Math.PI / 2;
      spin.add(halo);
      ud.anim = 'jitter';
      return true;
    }
    case 'manta': {
      spin.add(mesh(g.wing, new T.MeshLambertMaterial({ color: 0x0a0b0d, flatShading: true })));
      spin.add(mesh(g.dot, body, 0.5, 0.05, 0));
      const cols = [0xff7ac8, 0x4ade80, 0x2dd4bf, 0xffffff];
      const pos = [[0.1, 1.0], [0.1, -1.0], [-0.2, 0.5], [-0.2, -0.5]];
      for (let i = 0; i < 4; i++) {
        const d = mesh(g.dot, basic(cols[i]), pos[i][0], 0.1, pos[i][1]);
        d.scale.setScalar(1.3);
        spin.add(d);
      }
      ud.anim = 'tumble';
      ud.slow = true;
      return true;
    }
    case 'brightstar': {
      const refl = new T.MeshLambertMaterial({ color: 0xdfe6ee, emissive: color, emissiveIntensity: 0.3, flatShading: true });
      tint.push(refl);
      spin.add(mesh(g.tetra, refl));
      const lights = [];
      const p = [[0.6, 0.2, 0.2], [-0.6, 0.2, 0.2], [0, 0.6, -0.5], [0, -0.5, 0.5]];
      for (let i = 0; i < 4; i++) {
        const l = mesh(g.dot, basic(STAR_COLS[i]), p[i][0], p[i][1], p[i][2]);
        l.scale.setScalar(1.6);
        spin.add(l);
        lights.push(l);
      }
      ud.lights = lights;
      ud.anim = 'jitter';
      ud.fast = true;
      return true;
    }
    case 'jellyfish': {
      const bulb = new T.MeshLambertMaterial({ color: 0xf4f6f8, emissive: color, emissiveIntensity: 0.25 });
      tint.push(bulb);
      spin.add(mesh(g.hemi, bulb));
      const tents = [];
      const tm = basic(0xe8ecf0, { transparent: true, opacity: 0.8 });
      const n = 8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const piv = new T.Group();
        piv.position.set(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4);
        const tn = mesh(g.tent, tm);
        tn.scale.y = 1.7; // ~3x head length
        piv.add(tn);
        spin.add(piv);
        tents.push(piv);
      }
      ud.tents = tents;
      ud.anim = 'sway';
      return true;
    }
    case 'hornet': {
      const up = new T.Group();
      const upMat = new T.MeshLambertMaterial({ color: 0x2a1040, emissive: color, emissiveIntensity: 0.35 });
      tint.push(upMat);
      const ell = mesh(g.ellip, upMat);
      ell.scale.set(1.1, 0.7, 1.1);
      up.add(ell);
      const tm = new T.MeshLambertMaterial({ color: 0x3b1a6b });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        const td = mesh(g.tendril, tm, Math.cos(a) * 0.4, -0.2, Math.sin(a) * 0.4);
        up.add(td);
      }
      up.position.y = 0.25;
      const low = new T.Group();
      low.add(mesh(g.hornetLow, new T.MeshLambertMaterial({ color: 0x151518, emissive: 0x7a1020, emissiveIntensity: 0.5 })));
      const st = mesh(g.stinger, new T.MeshLambertMaterial({ color: 0x0a0a0c }));
      st.position.set(0, -0.35, 0);
      st.rotation.x = Math.PI;
      low.add(st);
      low.position.y = -0.3;
      spin.add(up, low);
      ud.upper = up;
      ud.lower = low;
      ud.anim = 'tumble';
      return true;
    }
    case 'egg': {
      const m = new T.MeshLambertMaterial({ color: 0xe9e6dc, emissive: color, emissiveIntensity: 0.15 });
      tint.push(m);
      const e = mesh(g.egg, m);
      e.scale.set(0.8, 1.15, 0.8);
      spin.add(e);
      ud.anim = 'bob';
      return true;
    }
    case 'arv-ru': {
      const m = new T.MeshLambertMaterial({ color: 0x4a4f55, flatShading: true });
      spin.add(mesh(g.hex, m));
      spin.add(mesh(g.hexDome, new T.MeshLambertMaterial({ color: 0x2f3338, flatShading: true }), 0, 0.1, 0));
      const red = basic(0xff2a2a);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.PI / 6;
        spin.add(mesh(g.light, red, Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95));
      }
      spin.add(mesh(g.fin, m, -0.5, 0.3, 0));
      ud.anim = 'bob';
      return true;
    }
    case 'arv-cn': {
      const m = new T.MeshLambertMaterial({ color: 0x2b3640, flatShading: true });
      const lens = mesh(g.lens, m);
      lens.scale.set(1.1, 1, 0.9);
      spin.add(lens);
      const amber = basic(0xffc21a);
      // chevron: pairs sweeping back from the nose
      for (let i = 0; i < 3; i++) {
        for (const s of [-1, 1]) spin.add(mesh(g.light, amber, 0.6 - i * 0.3, 0.02, s * (0.12 + i * 0.22)));
      }
      ud.anim = 'bob';
      return true;
    }
    default:
      return false;
  }
}

// Per-frame animation; mutates existing objects only.
export function animateClassMesh(m, u, t) {
  const d = m.userData;
  if (!d || !d.anim || !d.spin) return;
  const s = d.spin;
  const ph = u.phase || 0;
  updateVillain(m, d, u, t);
  switch (d.anim) {
    case 'tumble': {
      const k = d.slow ? 0.25 : 0.6;
      s.rotation.x = Math.sin(ph * k) * 0.5;
      s.rotation.z = Math.cos(ph * k * 0.8) * 0.5;
      if (d.upper) {
        d.upper.rotation.y = t * 1.4;
        d.lower.rotation.y = -t * 2.1;
      } else if (!d.slow) {
        s.rotation.y = ph * 0.4;
      }
      break;
    }
    case 'pulse': {
      const k = 1.05 + 0.25 * Math.sin(t * 5 + ph);
      if (d.core) d.core.scale.setScalar(k);
      if (d.glow) d.glow.material.opacity = 0.5 + 0.3 * Math.sin(t * 5 + ph);
      break;
    }
    case 'jitter': {
      const f = d.fast ? 45 : 30;
      s.position.z = Math.sin(t * f + ph) * (d.fast ? 0.22 : 0.15);
      if (d.lights) {
        const n = d.lights.length;
        for (let i = 0; i < n; i++) {
          const idx = (Math.floor(t * 8) + i) % STAR_COLS.length;
          d.lights[i].material.color.setHex(STAR_COLS[idx]);
        }
      }
      break;
    }
    case 'sway': {
      const n = d.tents ? d.tents.length : 0;
      for (let i = 0; i < n; i++) {
        d.tents[i].rotation.x = Math.sin(t * 2 + i * 0.8 + ph) * 0.25;
        d.tents[i].rotation.z = Math.cos(t * 1.7 + i * 1.1) * 0.25;
      }
      break;
    }
    case 'bob':
      s.position.y = Math.sin(t * 1.6 + ph) * 0.06;
      break;
  }
}
