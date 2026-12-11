import { sim } from './state.js';
import { isNevadaAO } from './scan.js';

export function createArsenalFx({ THREE, scene, layers, getTerrainHeight, glowSprite, drapedLine, setDrapedArc }) {
  const G = {
    hull: new THREE.CylinderGeometry(1.5, 1.5, 0.4, 8),
    cockpit: new THREE.CylinderGeometry(0.6, 0.8, 0.5, 8),
    sensor: new THREE.TorusGeometry(0.8, 0.1, 8, 16),
    thruster: new THREE.TorusGeometry(0.6, 0.15, 8, 8),
    duct: new THREE.BoxGeometry(0.3, 0.2, 0.3),
    mast: new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6),
    bunker: new THREE.BoxGeometry(2.5, 1, 2.5),
    rmast: new THREE.CylinderGeometry(0.2, 0.2, 1.5, 8),
    gimbal: new THREE.SphereGeometry(0.3, 10, 8),
    dish: new THREE.CylinderGeometry(1.5, 0.1, 0.2, 16),
    tip: new THREE.SphereGeometry(0.12, 8, 6)
  };
  const M = {
    hull: new THREE.MeshStandardMaterial({ color: 0x2b333a, roughness: 0.7, metalness: 0.4 }),
    cockpit: new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.5, metalness: 0.5 }),
    sensor: new THREE.MeshStandardMaterial({ color: 0x3a454f, roughness: 0.6, metalness: 0.4 }),
    thruster: new THREE.MeshBasicMaterial({ color: 0x34d399 }),
    duct: new THREE.MeshStandardMaterial({ color: 0x1f252b, roughness: 0.8 }),
    bunker: new THREE.MeshStandardMaterial({ color: 0x1f252b, roughness: 0.9 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x2b333a, roughness: 0.7, metalness: 0.4 }),
    char: new THREE.MeshStandardMaterial({ color: 0x0a0c0f, roughness: 1 }),
    tip: new THREE.MeshBasicMaterial({ color: 0x34d399 }),
    beam: new THREE.LineBasicMaterial({ color: 0xc8ffe0, transparent: true, opacity: 0.95 })
  };

  const arvs = new Map();
  const wrecks = new Map();
  const radars = new Map();
  const bursts = [];
  let burstSeed = 0;

  let S = null;
  function buildS() {
    if (S) return S;
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x2b333a, metalness: 0.75, roughness: 0.45, flatShading: true });
    const deadHullMat = new THREE.MeshStandardMaterial({ color: 0x15191c, metalness: 0.6, roughness: 0.7, flatShading: true });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a2025, metalness: 0.8, roughness: 0.5, flatShading: true });
    const deadDarkMat = new THREE.MeshStandardMaterial({ color: 0x0c0f11, metalness: 0.5, roughness: 0.8, flatShading: true });
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x3b464f, metalness: 0.8, roughness: 0.4, flatShading: true });
    const deadPanelMat = new THREE.MeshStandardMaterial({ color: 0x1b2024, metalness: 0.5, roughness: 0.75, flatShading: true });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f2a24, metalness: 0.9, roughness: 0.15, emissive: 0x34d399, emissiveIntensity: 0.35, flatShading: true });
    const deadGlassMat = new THREE.MeshStandardMaterial({ color: 0x080b0b, metalness: 0.6, roughness: 0.4, flatShading: true });
    const greenTipMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    const thrMat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    const deadThrMat = new THREE.MeshStandardMaterial({ color: 0x101416, metalness: 0.5, roughness: 0.8, side: THREE.DoubleSide });
    const ductGlowMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    const portMat = new THREE.MeshBasicMaterial({ color: 0xff8a1a });
    const starMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    const strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    S = {
      hullMat, deadHullMat, darkMat, deadDarkMat, panelMat, deadPanelMat, glassMat, deadGlassMat,
      greenTipMat, thrMat, deadThrMat, ductGlowMat, portMat, starMat, strobeMat,
      hull: new THREE.CylinderGeometry(1.5, 1.5, 0.4, 8),
      upper: new THREE.CylinderGeometry(0.85, 1.5, 0.28, 8),
      lower: new THREE.CylinderGeometry(1.2, 0.8, 0.22, 8),
      belly: new THREE.CylinderGeometry(0.75, 0.6, 0.12, 8),
      panelRing: new THREE.TorusGeometry(1.2, 0.035, 5, 8),
      rimRing: new THREE.TorusGeometry(1.5, 0.045, 5, 8),
      dome: new THREE.CylinderGeometry(0.28, 0.5, 0.26, 8),
      domeTop: new THREE.SphereGeometry(0.28, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
      thrRing: new THREE.TorusGeometry(0.65, 0.07, 6, 16),
      thrDisc: new THREE.CircleGeometry(0.58, 16),
      strutUpper: new THREE.BoxGeometry(0.07, 0.4, 0.07),
      strutPad: new THREE.CylinderGeometry(0.16, 0.2, 0.05, 6),
      mast: new THREE.CylinderGeometry(0.025, 0.04, 0.9, 5),
      mastTip: new THREE.SphereGeometry(0.055, 6, 4),
      mastBar: new THREE.BoxGeometry(0.3, 0.025, 0.025),
      turretBase: new THREE.CylinderGeometry(0.2, 0.24, 0.1, 8),
      turretGimbal: new THREE.SphereGeometry(0.17, 8, 6),
      turretLens: new THREE.CylinderGeometry(0.06, 0.07, 0.24, 8),
      lensCap: new THREE.CircleGeometry(0.06, 8),
      duct: new THREE.BoxGeometry(0.34, 0.2, 0.42),
      ductMouth: new THREE.BoxGeometry(0.24, 0.1, 0.04),
      tip: new THREE.SphereGeometry(0.085, 6, 4),
      navTip: new THREE.SphereGeometry(0.1, 6, 4)
    };
    return S;
  }

  function mkSaucer(lights) {
    const s = buildS();
    const live = !!lights;
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const mH = live ? s.hullMat : s.deadHullMat;
    const mD = live ? s.darkMat : s.deadDarkMat;
    const mP = live ? s.panelMat : s.deadPanelMat;
    const mG = live ? s.glassMat : s.deadGlassMat;

    // faceted hull stack
    const hull = new THREE.Mesh(s.hull, mH);
    const upper = new THREE.Mesh(s.upper, mH); upper.position.y = 0.32;
    const lower = new THREE.Mesh(s.lower, mD); lower.position.y = -0.3;
    const belly = new THREE.Mesh(s.belly, mP); belly.position.y = -0.46;
    body.add(hull, upper, lower, belly);

    // panel ring + rim ring (octagonal-aligned)
    const panel = new THREE.Mesh(s.panelRing, mP);
    panel.rotation.x = Math.PI / 2; panel.rotation.z = Math.PI / 8; panel.position.y = 0.2;
    const rimRing = new THREE.Mesh(s.rimRing, mD);
    rimRing.rotation.x = Math.PI / 2; rimRing.rotation.z = Math.PI / 8;
    body.add(panel, rimRing);

    // cockpit dome
    const dome = new THREE.Mesh(s.dome, mG); dome.position.y = 0.58;
    const domeTop = new THREE.Mesh(s.domeTop, mG); domeTop.position.y = 0.71;
    body.add(dome, domeTop);

    // spinning sensor ring (spins about z, ring lies in xy plane after x-rotation wrapper)
    const sens = new THREE.Mesh(s.panelRing, mD);
    sens.rotation.x = Math.PI / 2; sens.position.y = 0.05; sens.scale.set(1.08, 1.08, 1.4);
    body.add(sens);

    // ventral thruster ring (spins about z)
    const thr = new THREE.Mesh(s.thrRing, live ? s.thrMat : s.deadThrMat);
    thr.rotation.x = Math.PI / 2; thr.position.y = -0.5;
    body.add(thr);
    const disc = new THREE.Mesh(s.thrDisc, live ? s.thrMat : s.deadThrMat);
    disc.rotation.x = Math.PI / 2; disc.position.y = -0.52;
    if (live) { disc.material = s.thrMat; }
    body.add(disc);

    // landing struts folded under hull: angled inward and tucked
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const sg = new THREE.Group();
      const leg = new THREE.Mesh(s.strutUpper, mD);
      leg.position.set(0, -0.2, 0);
      leg.rotation.z = 0.9;
      const pad = new THREE.Mesh(s.strutPad, mP);
      pad.position.set(0.18, -0.38, 0);
      sg.add(leg, pad);
      sg.position.set(Math.cos(a) * 0.92, -0.38, Math.sin(a) * 0.92);
      sg.rotation.y = -a;
      body.add(sg);
    }

    // exhaust ducts at the rear, two flanking, two diagonal
    for (let i = 0; i < 4; i++) {
      const a = Math.PI + (i - 1.5) * 0.55;
      const dg = new THREE.Group();
      const duct = new THREE.Mesh(s.duct, mD);
      const mouth = new THREE.Mesh(s.ductMouth, live ? s.ductGlowMat : s.deadDarkMat);
      mouth.position.set(0, 0, 0.22);
      dg.add(duct, mouth);
      dg.position.set(Math.cos(a) * 1.38, 0.08, Math.sin(a) * 1.38);
      dg.rotation.y = -a + Math.PI / 2;
      body.add(dg);
    }

    // antenna mast with cross bar and tip
    const mast = new THREE.Mesh(s.mast, mD); mast.position.set(0, 1.12, 0);
    const mastBar = new THREE.Mesh(s.mastBar, mD); mastBar.position.set(0, 1.35, 0);
    const mastTip = new THREE.Mesh(s.mastTip, live ? s.greenTipMat : s.deadDarkMat); mastTip.position.set(0, 1.6, 0);
    body.add(mast, mastBar, mastTip);

    // forward sensor turret / gimbal (front = +z)
    const tb = new THREE.Mesh(s.turretBase, mD); tb.position.set(0, 0.22, 1.1);
    const tg = new THREE.Mesh(s.turretGimbal, mP); tg.position.set(0, 0.3, 1.1);
    const lens = new THREE.Mesh(s.turretLens, live ? s.greenTipMat : s.deadDarkMat);
    lens.rotation.x = Math.PI / 2; lens.position.set(0, 0.3, 1.28);
    body.add(tb, tg, lens);

    const out = { group: root, sens, thr };

    if (live) {
      // steady green rim running lights: emissive tips + glow sprites
      out.rim = [];
      const n = 8;
      for (let i = 0; i < n; i++) {
        const a = i * Math.PI * 2 / n + Math.PI / 8;
        const tip = new THREE.Mesh(s.tip, new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 1 }));
        tip.position.set(Math.cos(a) * 1.5, 0.02, Math.sin(a) * 1.5);
        tip.userData.sprite = glowSprite(0x34d399, 0.9, 0.7);
        tip.userData.sprite.position.copy(tip.position);
        body.add(tip, tip.userData.sprite);
        out.rim.push(tip);
      }

      // nav lights: orange port, green starboard, white strobe
      const portTip = new THREE.Mesh(s.navTip, s.portMat); portTip.position.set(-1.55, 0.12, 0);
      const starTip = new THREE.Mesh(s.navTip, s.starMat); starTip.position.set(1.55, 0.12, 0);
      const strobeTip = new THREE.Mesh(s.navTip, s.strobeMat); strobeTip.position.set(0, 0.5, -1.45);
      body.add(portTip, starTip, strobeTip);
      out.port = glowSprite(0xff8a1a, 1.3, 0.95); out.port.position.set(-1.55, 0.12, 0);
      out.star = glowSprite(0x34d399, 1.3, 0.95); out.star.position.set(1.55, 0.12, 0);
      out.strobe = glowSprite(0xffffff, 1.9, 1); out.strobe.position.set(0, 0.5, -1.45);
      body.add(out.port, out.star, out.strobe);

      // ventral thruster glow
      const tGlow = glowSprite(0x34d399, 2.4, 0.8); tGlow.position.set(0, -0.6, 0);
      body.add(tGlow);
      out.thrGlow = tGlow;

      // soft green halo (about 16 world units after 7/3 scale -> local ~6.9)
      const halo = glowSprite(0x34d399, 6.9, 0.35);
      halo.position.set(0, 0, 0);
      root.add(halo);
      out.halo = halo;
    }

    // overall craft is about 3 units across at base; scale to ~7 world units
    root.scale.setScalar(7 / 3);
    return out;
  }

  function setLights(o, t) {
    if (!o) return;
    if (o.port && o.port.material) o.port.material.opacity = 0.7 + 0.3 * Math.sin(t * 2);
    if (o.star && o.star.material) o.star.material.opacity = 0.7 + 0.3 * Math.sin(t * 2 + 1.5);
    if (o.strobe && o.strobe.material) {
      o.strobe.material.opacity = (Math.sin(t * 9) > 0.92) ? 1 : 0;
    }
    if (o.rim && o.rim.length) {
      const n = o.rim.length;
      for (let i = 0; i < n; i++) {
        const tip = o.rim[i];
        const ph = (i / n) * Math.PI * 2;
        const k = 0.5 + 0.5 * Math.sin(t * 3 - ph);
        const v = 0.45 + 0.55 * k;
        if (tip.material) tip.material.opacity = v;
        const sp = tip.userData && tip.userData.sprite;
        if (sp && sp.material) sp.material.opacity = 0.35 + 0.45 * k;
      }
    }
    if (o.thrGlow && o.thrGlow.material) o.thrGlow.material.opacity = 0.65 + 0.2 * Math.sin(t * 5);
    if (o.halo && o.halo.material) o.halo.material.opacity = 0.35 + 0.1 * Math.sin(t * 1.2);
  }

  function mkArv(arv) {
    const o = mkSaucer(true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    o.beam = new THREE.Line(geo, M.beam);
    o.beam.frustumCulled = false;
    o.beam.visible = false;
    scene.add(o.group, o.beam);
    o.id = arv.id;
    return o;
  }

  function mkWreck(site) {
    const o = mkSaucer(false);
    o.group.rotation.set(0.44, Math.random() * 6.28, 0.1);
    o.glow = glowSprite(0x34d399, 4, 0.35);
    o.glow.position.set(0, 0.3, 0);
    o.group.add(o.glow);
    scene.add(o.group);
    return o;
  }

  function mkRadar() {
    const g = new THREE.Group();
    const bunker = new THREE.Mesh(G.bunker, M.bunker); bunker.position.y = 0.5;
    const mast = new THREE.Mesh(G.rmast, M.steel); mast.position.y = 1.75;
    const head = new THREE.Group(); head.position.y = 2.5;
    const gim = new THREE.Mesh(G.gimbal, M.steel);
    const dish = new THREE.Mesh(G.dish, M.steel); dish.rotation.x = Math.PI / 2; dish.position.z = 0.3;
    const tip = new THREE.Mesh(G.tip, M.tip); tip.position.z = 1.1;
    head.add(gim, dish, tip);
    const fire = glowSprite(0xff7a1a, 4, 0.5);
    fire.position.y = 1.2; fire.visible = false;
    g.add(bunker, mast, head, fire);
    scene.add(g);
    const ring = drapedLine ? drapedLine([[0, 0, 0, 0, 0, 0]], 0x34d399, 0.0) : null;
    return { group: g, bunker, mast, head, dish, tip, fire, ring, state: 'alive' };
  }

  function disposeObj(o) {
    scene.remove(o.group);
    if (o.beam) scene.remove(o.beam);
    if (o.beam && o.beam.geometry) o.beam.geometry.dispose();
  }


  function syncArvs(t) {
    const live = new Set();
    const list = (sim.assets && sim.assets.arvs) || [];
    for (const a of list) {
      live.add(a.id);
      let o = arvs.get(a.id);
      if (!o) { o = mkArv(a); arvs.set(a.id, o); }
      o.group.position.set(a.x, a.y, a.z);
      if (a.state === 'falling') {
        o.group.rotation.set(a.rx || 0, a.ry || 0, a.rz || 0);
      } else {
        o.group.rotation.set(0, -(a.heading || 0), 0);
      }
      o.sens.rotation.z = t * 2;
      o.thr.rotation.z = -t * 5;
      setLights(o, t);
      const recent = a.beam && (sim.elapsedReal - a.beam.at) < 0.25;
      o.beam.visible = !!recent;
      if (recent) {
        const p = o.beam.geometry.attributes.position;
        p.setXYZ(0, a.x, a.y, a.z);
        p.setXYZ(1, a.beam.x, a.beam.y, a.beam.z);
        p.needsUpdate = true;
      }
    }
    for (const [id, o] of arvs) {
      if (!live.has(id)) { disposeObj(o); arvs.delete(id); }
    }
  }

  function syncWrecks() {
    const live = new Set();
    const sites = sim.sites || [];
    for (const s of sites) {
      if (!s.arvId || s.secured) continue;
      const key = s.id;
      live.add(key);
      let o = wrecks.get(key);
      if (!o) { o = mkWreck(s); wrecks.set(key, o); }
      const gy = getTerrainHeight(s.x, s.z);
      o.group.position.set(s.x, gy + 0.1, s.z);
      o.glow.visible = !!s.keepArv;
    }
    for (const [id, o] of wrecks) {
      if (!live.has(id)) { disposeObj(o); wrecks.delete(id); }
    }
  }

  function syncRadars(t) {
    const live = new Set();
    const list = (sim.assets && sim.assets.radars) || [];
    for (const r of list) {
      live.add(r.id);
      let o = radars.get(r.id);
      if (!o) { o = mkRadar(); radars.set(r.id, o); }
      const gy = getTerrainHeight(r.x, r.z);
      o.group.position.set(r.x, gy, r.z);
      if (r.destroyed) {
        if (o.state !== 'dead') {
          o.state = 'dead';
          o.bunker.material = M.char;
          o.mast.material = M.char;
          o.dish.material = M.char;
          o.mast.rotation.z = Math.PI / 2.2;
          o.mast.position.set(0.6, 0.9, 0);
          o.head.position.y = 0.2;
          o.tip.visible = false;
          o.fire.visible = true;
        }
        o.fire.material.opacity = 0.35 + 0.15 * Math.sin(t * 9);
      } else {
        o.head.rotation.y = r.sweep || 0;
      }
    }
    for (const [id, o] of radars) {
      if (!live.has(id)) { disposeObj(o); radars.delete(id); }
    }
  }

  function syncBursts(t) {
    const list = (sim.jamBursts || []).filter((b) => (sim.elapsedReal - b.at) < 0.9);
    for (const b of list) {
      if (!b._fx) {
        const ring = drapedLine ? drapedLine([[0, 0, 0, 0, 0, 0]], 0xaef6ff, 0.9) : null;
        if (ring && layers && layers.mapOnly) layers.mapOnly.add(ring);
        const glow = glowSprite(0xaef6ff, 20, 0.9);
        glow.position.set(b.x, getTerrainHeight(b.x, b.z) + 3, b.z);
        scene.add(glow);
        b._fx = { ring, glow };
        bursts.push(b);
      }
      const k = (sim.elapsedReal - b.at) / 0.9;
      if (b._fx.ring && setDrapedArc) setDrapedArc(b._fx.ring, b.x, b.z, Math.max(1, b.r * k), 0.5);
      if (b._fx.ring && b._fx.ring.material) b._fx.ring.material.opacity = 0.9 * (1 - k);
      b._fx.glow.scale.setScalar(b.r * (0.6 + 1.2 * k));
      b._fx.glow.material.opacity = 0.9 * (1 - k);
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      if ((sim.elapsedReal - b.at) >= 0.9 || !(sim.jamBursts || []).includes(b)) {
        if (b._fx) {
          if (b._fx.ring) { if (b._fx.ring.parent) b._fx.ring.parent.remove(b._fx.ring); if (b._fx.ring.geometry) b._fx.ring.geometry.dispose(); }
          scene.remove(b._fx.glow);
          b._fx = null;
        }
        bursts.splice(i, 1);
      }
    }
  }

  function clearAll() {
    for (const [, o] of arvs) disposeObj(o);
    for (const [, o] of wrecks) disposeObj(o);
    for (const [, o] of radars) disposeObj(o);
    arvs.clear(); wrecks.clear(); radars.clear();
    for (const b of bursts) {
      if (b._fx) {
        if (b._fx.ring && b._fx.ring.parent) b._fx.ring.parent.remove(b._fx.ring);
        scene.remove(b._fx.glow);
        b._fx = null;
      }
    }
    bursts.length = 0;
  }

  function sync(t) {
    if (!isNevadaAO()) { if (arvs.size || wrecks.size || radars.size || bursts.length) clearAll(); return; }
    syncArvs(t);
    syncWrecks();
    syncRadars(t);
    syncBursts(t);
  }

  return { sync };
}
