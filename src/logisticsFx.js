import { sim } from './state.js';
import { PRED } from './config.js';
import { isNevadaAO } from './scan.js';
import { getActiveMap } from './maps/runtime.js';

export function createLogisticsFx({ THREE, scene, getTerrainHeight, glowSprite }) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const gnd = (x, z) => { try { return getTerrainHeight(x, z) || 0; } catch (e) { return 0; } };
  const std = (c, r = 0.8, m = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });

  let built = false;
  let dumbGroup = null, beacon = null, lampSprites = [], masts = [];
  let pred = null, predProp = null, predRails = [], predMissiles = [], predBank = 0, predPrevH = 0;
  let helo = null, rotorA = null, rotorB = null, heloBlink = null, crate = null, sling = null;
  const mslPool = new Map();
  const burstPool = [];

  // shared geometry / materials
  const cylG = new THREE.CylinderGeometry(0.12, 0.12, 1, 8);
  const mslMat = std(0xdddddd, 0.5, 0.3);

  function build(dumb) {
    built = true;
    // DUMB bunker portal
    dumbGroup = new THREE.Group();
    const concrete = std(0x8a8d8f, 0.95);
    const earth = std(0x5b4a38, 1);
    const apron = new THREE.Mesh(new THREE.BoxGeometry(16, 0.4, 10), concrete);
    apron.position.set(0, 0.2, 0);
    dumbGroup.add(apron);
    // sloped earth berm behind the doors
    const berm = new THREE.Mesh(new THREE.BoxGeometry(14, 5, 7), earth);
    berm.position.set(0, 2.2, -7);
    berm.rotation.x = 0.35;
    dumbGroup.add(berm);
    // blast-door frame (angled) and two dark doors
    const frameMat = std(0x55595c, 0.8, 0.3);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(8, 3.6, 0.8), frameMat);
    frame.position.set(0, 2.2, -3.6);
    frame.rotation.x = -0.3;
    dumbGroup.add(frame);
    const doorMat = std(0x1a1c1e, 0.7, 0.4);
    for (const sx of [-1.8, 1.8]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(3.3, 3, 0.3), doorMat);
      door.position.set(sx, 2.15, -3.15);
      door.rotation.x = -0.3;
      dumbGroup.add(door);
    }
    // antenna masts with red tips
    const mastMat = std(0x777b7e, 0.6, 0.5);
    masts = [];
    for (const sx of [-6.5, 6.5]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 8, 6), mastMat);
      mast.position.set(sx, 4, -4);
      dumbGroup.add(mast);
      const tip = glowSprite(0xff2020, 1.4, 0.9);
      tip.position.set(sx, 8.1, -4);
      dumbGroup.add(tip);
      masts.push(tip);
    }
    // sodium lamps
    lampSprites = [];
    for (const [lx, lz] of [[-7, 3.5], [7, 3.5]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), mastMat);
      pole.position.set(lx, 1.5, lz);
      dumbGroup.add(pole);
      const lamp = glowSprite(0xffb347, 3.5, 0.85);
      lamp.position.set(lx, 3.1, lz);
      dumbGroup.add(lamp);
      lampSprites.push(lamp);
    }
    // helipad ring with beacon
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(5, 0.18, 6, 32),
      new THREE.MeshBasicMaterial({ color: 0xe8e8e8 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(8, 0.15, 9.5);
    dumbGroup.add(ring);
    beacon = glowSprite(0x34d399, 2.2, 0.9);
    beacon.position.set(8, 0.7, 9.5);
    dumbGroup.add(beacon);
    dumbGroup.position.set(dumb.x, gnd(dumb.x, dumb.z), dumb.z);
    root.add(dumbGroup);

    // Predator (local x forward)
    pred = new THREE.Group();
    const body = std(0x7f8fa3, 0.6, 0.3);
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 3.2, 8), body);
    fus.rotation.z = Math.PI / 2;
    pred.add(fus);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), std(0x3a4350, 0.5, 0.4));
    nose.position.set(0.9, -0.2, 0);
    pred.add(nose);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 7.4), body);
    wing.position.set(0.1, 0.05, 0);
    pred.add(wing);
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.9), body);
      fin.position.set(-1.5, -0.25, s * 0.4);
      fin.rotation.x = s * 0.9;
      pred.add(fin);
    }
    predProp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.9), std(0x222222));
    predProp.position.set(-1.65, 0, 0);
    pred.add(predProp);
    predRails = [];
    predMissiles = [];
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.05), std(0x333333));
      rail.position.set(0.1, -0.12, s * 1.6);
      pred.add(rail);
      predRails.push(rail);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 6), mslMat);
      m.rotation.z = Math.PI / 2;
      m.position.set(0.1, -0.2, s * 1.6);
      pred.add(m);
      predMissiles.push(m);
    }
    const nav = glowSprite(0x22dd66, 0.8, 0.6);
    nav.position.set(0, 0.1, 3.7);
    pred.add(nav);
    pred.scale.setScalar(PRED.meshScale * 2.2);
    pred.visible = false;
    root.add(pred);

    // Hull-lift helicopter (tandem rotor)
    helo = new THREE.Group();
    const olive = std(0x4b5320, 0.8, 0.1);
    const hb = new THREE.Mesh(new THREE.BoxGeometry(7, 1.5, 1.8), olive);
    helo.add(hb);
    const tail1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1.8, 1.4), olive);
    tail1.position.set(-3, 1.2, 0);
    helo.add(tail1);
    const rotMat = new THREE.MeshBasicMaterial({ color: 0x151515 });
    rotorA = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.05, 0.3), rotMat);
    rotorA.position.set(2.6, 1.0, 0);
    helo.add(rotorA);
    rotorB = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.05, 0.3), rotMat);
    rotorB.position.set(-2.8, 2.1, 0);
    helo.add(rotorB);
    heloBlink = glowSprite(0xff2020, 1.2, 0.9);
    heloBlink.position.set(0, 0.9, 0);
    helo.add(heloBlink);
    crate = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), std(0x8a6a3a, 0.9));
    crate.position.set(0, -5, 0);
    helo.add(crate);
    sling = new THREE.Mesh(cylG, std(0x222222));
    sling.scale.set(1, 4, 1);
    sling.position.set(0, -2.5, 0);
    helo.add(sling);
    helo.visible = false;
    root.add(helo);
  }

  function getMsl(id) {
    let m = mslPool.get(id);
    if (m) return m;
    const g = new THREE.Group();
    const body = new THREE.Mesh(cylG, mslMat);
    body.scale.set(1, 1.6, 1);
    body.rotation.z = Math.PI / 2;
    g.add(body);
    const glow = glowSprite(0xffaa44, 3, 1);
    glow.position.set(-0.9, 0, 0);
    g.add(glow);
    const N = 10;
    const pos = new Float32Array(N * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const trail = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.6 }));
    trail.frustumCulled = false;
    root.add(g);
    root.add(trail);
    m = { g, trail, pos, hist: [], seen: false };
    mslPool.set(id, m);
    return m;
  }

  function getBurst(i) {
    while (burstPool.length <= i) {
      const s = glowSprite(0xff9a3c, 1, 1);
      s.visible = false;
      root.add(s);
      burstPool.push(s);
    }
    return burstPool[i];
  }

  function sync(t) {
    const dumb = isNevadaAO() && (() => { try { return getActiveMap().dumb; } catch (e) { return null; } })();
    if (!dumb) { root.visible = false; return; }
    if (!built) build(dumb);
    root.visible = true;
    dumbGroup.position.set(dumb.x, gnd(dumb.x, dumb.z), dumb.z);
    // face the doors toward the map centre
    dumbGroup.rotation.y = Math.atan2(-dumb.x, -dumb.z) * 0 + 0;
    const blink = Math.sin(t * 5) > 0 ? 0.95 : 0.15;
    for (const m of masts) m.material.opacity = blink;
    beacon.material.opacity = 0.5 + 0.4 * Math.sin(t * 3);
    for (const l of lampSprites) l.material.opacity = 0.75 + 0.1 * Math.sin(t * 9 + l.position.x);

    // Predator
    const p = sim.pred;
    if (p) {
      pred.visible = true;
      pred.position.set(p.x, p.y, p.z);
      pred.rotation.y = -p.heading;
      let dh = p.heading - predPrevH;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      predPrevH = p.heading;
      predBank += (Math.max(-0.5, Math.min(0.5, dh * 12)) - predBank) * 0.1;
      pred.rotation.x = predBank;
      predProp.rotation.x = t * 40;
      for (let i = 0; i < predMissiles.length; i++) predMissiles[i].visible = p.missiles > i;
    } else if (pred) pred.visible = false;

    // Hellfires
    for (const m of mslPool.values()) m.seen = false;
    for (const h of sim.hellfires || []) {
      const m = getMsl(h.id);
      m.seen = true;
      m.g.visible = true;
      m.trail.visible = true;
      const dx = h.tx - h.x, dy = h.ty - h.y, dz = h.tz - h.z;
      const dxz = Math.hypot(dx, dz);
      m.g.position.set(h.x, h.y, h.z);
      m.g.rotation.set(0, -Math.atan2(dz, dx), Math.atan2(dy, dxz || 1e-3));
      m.hist.push(h.x, h.y, h.z);
      if (m.hist.length > 30) m.hist.splice(0, 3);
      const n = m.hist.length / 3;
      for (let i = 0; i < 10; i++) {
        const k = Math.min(i, n - 1) * 3;
        m.pos[i * 3] = m.hist[k] ?? h.x;
        m.pos[i * 3 + 1] = m.hist[k + 1] ?? h.y;
        m.pos[i * 3 + 2] = m.hist[k + 2] ?? h.z;
      }
      m.trail.geometry.attributes.position.needsUpdate = true;
    }
    for (const [id, m] of mslPool) {
      if (!m.seen) {
        root.remove(m.g); root.remove(m.trail);
        m.trail.geometry.dispose();
        mslPool.delete(id);
      }
    }

    // Bursts
    const bursts = sim.hellfireBursts || [];
    for (let i = 0; i < burstPool.length; i++) burstPool[i].visible = false;
    for (let i = 0; i < bursts.length; i++) {
      const b = bursts[i];
      const age = sim.elapsedReal - b.t0;
      if (age < 0 || age > 1.2) continue;
      const s = getBurst(i);
      s.visible = true;
      s.position.set(b.x, b.y, b.z);
      s.scale.setScalar(2 + age * 14);
      s.material.opacity = Math.max(0, 1 - age / 1.2);
    }

    // Helicopter
    const hl = sim.hullLift && sim.hullLift.helo;
    if (hl) {
      helo.visible = true;
      helo.position.set(hl.x, hl.y, hl.z);
      helo.rotation.y = -(hl.heading || 0);
      rotorA.rotation.y = t * 30;
      rotorB.rotation.y = -t * 30;
      heloBlink.material.opacity = Math.sin(t * 6) > 0 ? 0.95 : 0.1;
      const loaded = hl.state === 'home';
      crate.visible = loaded;
      sling.visible = loaded;
    } else if (helo) helo.visible = false;
  }

  return { sync };
}
