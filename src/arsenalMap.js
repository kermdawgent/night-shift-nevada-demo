import { sim } from './state.js';
import { ASSET, FOLLOW, ARV } from './config.js';
import { isNevadaAO } from './scan.js';
import { missionDef } from './missions.js';

const GREEN = 'rgba(52,211,153,';
const AMBER = '#fbbf24';

function pxRadius(api, x, z, r, w, h) {
  const gy = api.getTerrainHeight(x, z);
  const a = api.project(x, gy, z, w, h);
  const b = api.project(x + r, gy, z, w, h);
  if (!a || !b) return null;
  return { c: a, r: Math.hypot(b.x - a.x, b.y - a.y) };
}

function offLeft(o, now) {
  const left = Math.max(o.disabledUntil || 0, o.offlineUntil || 0) - now;
  return left > 0 ? Math.ceil(left) : 0;
}
const offColor = (t) => (Math.sin(t * 8) > 0 ? '#ff5246' : AMBER);

function groundPt(api, x, z, w, h) {
  return api.project(x, api.getTerrainHeight(x, z), z, w, h);
}

// Sits above the two-row jammer label (lift 12 -> rows at y-8 / y-20), on a dark box; never collision-skipped.
export function drawJammerHullLabels(ctx, api) {
  if (!isNevadaAO() || !sim.assets) return;
  const { w, h } = api;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `bold 11px ${api.font || 'monospace'}`;
  for (const j of (sim.assets.jammers || [])) {
    if (typeof j.hp !== 'number' || j.hp >= 4) continue;
    const p = api.project(j.x, api.getTerrainHeight(j.x, j.z) + 12, j.z, w, h);
    if (!p) continue;
    const text = `HULL ${j.hp}/4`;
    const tw = ctx.measureText(text).width + 8;
    const y = Math.max(14, p.y - 33); // keep on-screen at the top edge (phone landscape)
    ctx.fillStyle = 'rgba(8,12,16,0.82)';
    ctx.fillRect(p.x - tw / 2, y - 11, tw, 14);
    ctx.strokeStyle = j.hp <= 1 ? '#ff5246' : AMBER;
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x - tw / 2 + 0.5, y - 10.5, tw - 1, 13);
    ctx.fillStyle = j.hp <= 1 ? '#ff5246' : AMBER;
    ctx.fillText(text, p.x, y);
  }
  ctx.restore();
}

export function drawArsenalOverlay(ctx, api) {
  if (!isNevadaAO() || !sim.assets) return;
  const { w, h, t } = api;
  const now = sim.elapsedReal || 0;

  ctx.save();
  for (const r of (sim.assets.radars || [])) {
    const pr = pxRadius(api, r.x, r.z, ASSET.radar.radius, w, h);
    if (!pr) continue;
    const dead = r.destroyed;
    ctx.strokeStyle = dead ? 'rgba(251,191,36,0.15)' : GREEN + '0.15)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(pr.c.x, pr.c.y, pr.r, 0, Math.PI * 2); ctx.stroke();
    if (!dead) {
      ctx.strokeStyle = GREEN + '0.45)';
      ctx.beginPath(); ctx.moveTo(pr.c.x, pr.c.y);
      ctx.lineTo(pr.c.x + Math.cos(r.sweep || 0) * pr.r, pr.c.y + Math.sin(r.sweep || 0) * pr.r * 0.6);
      ctx.stroke();
    }
    ctx.fillStyle = dead ? AMBER : '#34d399';
    ctx.fillRect(pr.c.x - 4, pr.c.y - 4, 8, 8);
    const off = dead ? 0 : offLeft(r, now);
    api.groundLabel(ctx, r.x, r.z, 6, [
      ['RADAR', dead ? AMBER : '#34d399', true],
      off ? [`OFFLINE ${off}s`, offColor(t), true]
        : [dead ? 'DESTROYED' : `HP ${r.hp}/${ASSET.radar.hp} · CUEING GUNS`, dead ? AMBER : '#9fe8c8', false]
    ], w, h);
  }

  for (const j of (sim.assets.jammers || [])) {
    const pr = pxRadius(api, j.x, j.z, ASSET.jammer.radius, w, h);
    if (!pr) continue;
    const ready = now >= (j.readyAt || 0);
    const left = Math.max(0, (j.readyAt || 0) - now);
    ctx.strokeStyle = ready ? GREEN + '0.55)' : 'rgba(139,147,156,0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(pr.c.x, pr.c.y, pr.r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    if (!ready) {
      const f = 1 - left / ASSET.jammer.cooldown;
      ctx.strokeStyle = 'rgba(139,147,156,0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(pr.c.x, pr.c.y, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); ctx.stroke();
    }
    ctx.fillStyle = ready ? '#34d399' : '#8b939c';
    ctx.fillRect(pr.c.x - 4, pr.c.y - 4, 8, 8);
    const off = offLeft(j, now);
    const jRows = [
      ['EW JAMMER', ready ? '#34d399' : '#8b939c', true],
      off ? [`OFFLINE ${off}s`, offColor(t), true]
        : [ready ? 'BURST READY — J' : `RECHARGE ${Math.ceil(left)}s`, ready ? '#9fe8c8' : '#8b939c', false]
    ];
    api.groundLabel(ctx, j.x, j.z, 12, jRows, w, h);
  }
  for (const b of (sim.jamBursts || [])) {
    const age = now - b.at;
    if (age < 0 || age > 0.9) continue;
    const k = age / 0.9;
    const pr = pxRadius(api, b.x, b.z, Math.max(1, b.r * k), w, h);
    if (!pr) continue;
    ctx.strokeStyle = `rgba(174,246,255,${(1 - k).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(pr.c.x, pr.c.y, pr.r, 0, Math.PI * 2); ctx.stroke();
  }

  for (const a of (sim.assets.arvs || [])) {
    const p = api.project(a.x, a.y, a.z, w, h);
    if (!p) continue;
    const falling = a.state === 'falling';
    const col = falling ? AMBER : '#34d399';
    if (!falling && a.state !== 'inbound') {
      const md = missionDef();
      const PR = md && md.arvFleet > 0 ? ARV.missionPatrolRadius : ARV.patrolRadius;
      const pr = pxRadius(api, a.homeX, a.homeZ, PR, w, h);
      if (pr) {
        ctx.strokeStyle = GREEN + '0.3)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.arc(pr.c.x, pr.c.y, pr.r, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (a.beam && now - a.beam.at < 0.25) {
      const bp = api.project(a.beam.x, a.beam.y, a.beam.z, w, h);
      if (bp) {
        ctx.strokeStyle = 'rgba(200,255,224,0.95)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(bp.x, bp.y); ctx.stroke();
      }
    }
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 4); ctx.lineTo(p.x + 3.5, p.y + 3); ctx.lineTo(p.x - 3.5, p.y + 3); ctx.closePath();
    ctx.fill();
    const gp = groundPt(api, a.x, a.z, w, h);
    if (gp) {
      api.groundLabel(ctx, a.x, a.z, Math.max(8, a.y - api.getTerrainHeight(a.x, a.z) + 6), falling
        ? [['ARV GOING DOWN', AMBER, true]]
        : [[`${a.id}`, '#34d399', true], [`${String(a.state).toUpperCase()} · HP ${Math.max(0, Math.round(a.hp))}`, '#9fe8c8', false]], w, h);
    }
  }

  for (const s of (sim.assets.disinfo || [])) {
    const pr = pxRadius(api, s.x, s.z, s.radius || 60, w, h);
    if (!pr) continue;
    ctx.strokeStyle = 'rgba(245,158,11,0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.arc(pr.c.x, pr.c.y, pr.r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    const off = now < (s.offlineUntil || 0);
    api.groundLabel(ctx, s.x, s.z, 8, [
      [s.field ? 'DISINFO FIELD' : 'DISINFO SQUAD', '#f59e0b', true],
      [off ? `INTERNET OFFLINE ${Math.ceil(s.offlineUntil - now)}s` : (s.level ? `LEVEL ${s.level}` : 'STANDING BY'), '#fcd34d', false]
    ], w, h);
  }

  if (sim.follow && sim.reaper) {
    const u = (sim.uaps || []).find((q) => q.id === sim.follow.uapId);
    if (u) {
      const a = api.project(sim.reaper.x, sim.reaper.y, sim.reaper.z, w, h);
      const b = api.project(u.x, u.y, u.z, w, h);
      if (a && b) {
        ctx.strokeStyle = GREEN + '0.7)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#34d399';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('FOLLOW · X RELEASE', b.x + 10, b.y - 10);
      }
    }
  }

  for (const u of (sim.uaps || [])) {
    const zipping = !!u.zip;
    const ret = u.zipReturnAt && now - u.zipReturnAt < 6;
    if (!zipping && !ret) continue;
    const p = api.project(u.x, u.y, u.z, w, h);
    if (!p) continue;
    const label = zipping ? 'PAINTED CRIMSON — OUT OF AO' : 'RETURNING';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(label, p.x, p.y - 22);
    ctx.fillStyle = '#ff5252';
    ctx.fillText(label, p.x, p.y - 22);
  }
  ctx.restore();
}

export function pickUapAtScreen(sx, sy, api) {
  if (!isNevadaAO()) return null;
  let best = null;
  let bd = FOLLOW.pickPx;
  for (const u of (sim.uaps || [])) {
    if (u.decoy || u.mode === 'falling' || u.mapHidden) continue;
    const p = api.project(u.x, u.y, u.z, api.w, api.h);
    if (!p) continue;
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d <= bd) { bd = d; best = u; }
  }
  return best;
}

export function arsenalToolHints() {
  return {
    RADAR: [
      'Place a radar station: identifies contacts in range and cues guns/SAMs. Crimsons will attack it',
      'Place radar mid-shift (extra supply cost): live ident coverage and gun cueing'
    ],
    DISINFO: [
      'Disinfo squad: covers the NEAREST town or homestead only (never open desert) · tap to preview, tap again to confirm',
      'Tap: covers the NEAREST town only (name + price shown) · tap again to confirm · escalates if overused'
    ],
    ARV: [
      'ARVs are built from two recovered friendly or passive hulls during the shift',
      'Deploy a ready ARV: it patrols, then hunts any painted crimson on the map to protect the drone'
    ],
    JAMMER: [
      'Place an EW jammer: one burst downs every craft in radius, friendly ARVs included',
      'Click a jammer or press J: EW burst downs every craft in radius · cooldown 40s'
    ]
  };
}
