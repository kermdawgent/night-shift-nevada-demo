import { sim } from './state.js';
import { GH, PRED } from './config.js';
import { isNevadaAO, MQ1_FL } from './scan.js';
import { getActiveMap } from './maps/runtime.js';

const GREEN = '#34d399', AMBER = '#fbbf24', RED = '#ff3b30', MUTED = '#9fe8c8', BLUE = '#93c5fd';
const FONT = 'bold 9px "IBM Plex Mono", monospace';

export function drawLogisticsOverlay(ctx, api) {
  if (!isNevadaAO()) return;
  let dumb = null;
  try { dumb = getActiveMap().dumb; } catch (e) { dumb = null; }
  if (!dumb) return;
  const { project, getTerrainHeight, groundLabel, w, h, t } = api;
  const gy = (x, z) => { try { return getTerrainHeight(x, z) || 0; } catch (e) { return 0; } };

  ctx.save();
  ctx.font = FONT;
  ctx.textBaseline = 'middle';

  // DUMB
  const dp = project(dumb.x, gy(dumb.x, dumb.z), dumb.z, w, h);
  if (dp) {
    ctx.strokeStyle = GREEN;
    ctx.fillStyle = 'rgba(52,211,153,0.18)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(dp.x - 7, dp.y - 7, 14, 14);
    ctx.strokeRect(dp.x - 7, dp.y - 7, 14, 14);
    ctx.beginPath();
    ctx.moveTo(dp.x - 4, dp.y + 3);
    ctx.lineTo(dp.x, dp.y - 2);
    ctx.lineTo(dp.x + 4, dp.y + 3);
    ctx.stroke();
    const parts = [];
    const g = sim.gh, p = sim.pred;
    if (g && g.state === 'resupply') parts.push('GH RESUPPLY ' + Math.ceil(g.timer) + 's');
    if (p && p.state === 'resupply') parts.push('MQ-1 REARM ' + Math.ceil(p.timer) + 's');
    const status = parts.length ? parts.join(' · ') : 'LOGISTICS HUB';
    groundLabel(ctx, dumb.x, dumb.z, 14, [
      ['DUMB — GROOM PORTAL', GREEN, true],
      [status, parts.length ? AMBER : MUTED, false],
    ], w, h);
  }

  // Global Hawk battery
  const r = sim.reaper, g = sim.gh;
  if (r && g && !r.down) {
    const rp = project(r.x, r.y, r.z, w, h);
    if (rp) {
      const bx = rp.x - 27, by = rp.y + 42;
      const pct = Math.max(0, Math.min(100, (g.battery / GH.battery) * 100));
      const data = 100 - pct;
      const col = data < 60 ? GREEN : data < 85 ? AMBER : RED;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(bx, by, 54, 5);
      ctx.fillStyle = col;
      ctx.fillRect(bx, by, 54 * (data / 100), 5);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, 54, 5);
      ctx.textAlign = 'left';
      if (g.state === 'field') {
        ctx.fillStyle = col;
        ctx.fillText('DATA ' + Math.round(data) + '%', bx + 58, by + 3);
      } else {
        const txt = g.state === 'rtb' ? 'RTB → DUMB'
          : g.state === 'resupply' ? 'OFFLOAD ' + Math.ceil(g.timer) + 's' : 'RETURNING';
        ctx.fillStyle = AMBER;
        ctx.fillText(txt, bx + 58, by + 3);
      }
    }
  }

  // Predator
  const p = sim.pred;
  if (p) {
    const pp = project(p.x, p.y, p.z, w, h);
    const live = (id) => (sim.uaps || []).find((u) => u.id === id && u.mode !== 'falling');
    if (pp) {
      if (sim.tool === 'PRED' && (p.state === 'field' || p.state === 'return')) {
        const gp = project(p.x, gy(p.x, p.z), p.z, w, h);
        const edge = project(p.x + PRED.range, gy(p.x + PRED.range, p.z), p.z, w, h);
        if (gp && edge) {
          ctx.strokeStyle = 'rgba(147,197,253,0.35)';
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.ellipse(gp.x, gp.y, Math.abs(edge.x - gp.x), Math.abs(edge.x - gp.x) * 0.6, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      if (p.trackId != null) {
        const u = live(p.trackId);
        const up = u && project(u.x, u.y, u.z, w, h);
        if (up) {
          ctx.strokeStyle = BLUE;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(pp.x, pp.y);
          ctx.lineTo(up.x, up.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.save();
      ctx.translate(pp.x, pp.y);
      ctx.rotate(p.heading);
      ctx.fillStyle = BLUE;
      ctx.beginPath();
      ctx.moveTo(8, 0); ctx.lineTo(-6, 5); ctx.lineTo(-6, -5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      let st;
      if (p.state === 'field') st = p.trackId != null && live(p.trackId) ? 'TRACK' : 'ORBIT';
      else if (p.state === 'rtb') st = 'RTB';
      else if (p.state === 'resupply') st = 'REARM ' + Math.ceil(p.timer) + 's';
      else if (p.state === 'return') st = 'RETURNING';
      else st = 'PARKED';
      groundLabel(ctx, p.x, p.z, 0, [], w, h);
      ctx.textAlign = 'left';
      ctx.fillStyle = BLUE;
      ctx.fillText('MQ-1 PREDATOR' + (p.state === 'field' ? ` · FL${MQ1_FL}` : ''), pp.x + 12, pp.y - 6);
      ctx.fillStyle = MUTED;
      ctx.fillText('HELLFIRE ' + p.missiles + '/' + PRED.missiles + ' · ' + st, pp.x + 12, pp.y + 5);
    }
  }

  // Hellfires
  for (const m of sim.hellfires || []) {
    const mp = project(m.x, m.y, m.z, w, h);
    if (!mp) continue;
    const tp = project(m.tx, m.ty, m.tz, w, h);
    ctx.strokeStyle = 'rgba(255,200,120,0.8)';
    ctx.lineWidth = 1.5;
    if (tp) {
      const dx = tp.x - mp.x, dy = tp.y - mp.y, d = Math.hypot(dx, dy) || 1;
      ctx.beginPath();
      ctx.moveTo(mp.x - (dx / d) * 8, mp.y - (dy / d) * 8);
      ctx.lineTo(mp.x, mp.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff3d0';
    ctx.beginPath();
    ctx.arc(mp.x, mp.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hull helo and queued jobs
  const hl = sim.hullLift;
  if (hl) {
    for (const j of hl.queue) {
      const jp = project(j.x, gy(j.x, j.z), j.z, w, h);
      if (!jp) continue;
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 1;
      ctx.strokeRect(jp.x - 4, jp.y - 4, 8, 8);
      ctx.beginPath();
      ctx.moveTo(jp.x - 4, jp.y - 4); ctx.lineTo(jp.x + 4, jp.y + 4);
      ctx.moveTo(jp.x + 4, jp.y - 4); ctx.lineTo(jp.x - 4, jp.y + 4);
      ctx.stroke();
      ctx.fillStyle = AMBER;
      ctx.textAlign = 'left';
      ctx.fillText('HULL +' + j.gain, jp.x + 8, jp.y);
    }
    const o = hl.helo;
    if (o) {
      const op = project(o.x, o.y, o.z, w, h);
      if (op) {
        if (o.job && o.state !== 'home') {
          const jp = project(o.job.x, gy(o.job.x, o.job.z), o.job.z, w, h);
          if (jp) {
            ctx.strokeStyle = 'rgba(160,170,90,0.8)';
            ctx.setLineDash([2, 4]);
            ctx.beginPath();
            ctx.moveTo(op.x, op.y);
            ctx.lineTo(jp.x, jp.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
        ctx.fillStyle = '#8a9a3c';
        ctx.beginPath();
        ctx.moveTo(op.x, op.y - 6); ctx.lineTo(op.x + 6, op.y);
        ctx.lineTo(op.x, op.y + 6); ctx.lineTo(op.x - 6, op.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#c5d26a';
        ctx.textAlign = 'left';
        const n = o.job ? o.job.gain : 0;
        ctx.fillText(o.state === 'home' ? 'HULL ' + n + ' LOADED' : 'DUMB HELO · HULL PICKUP', op.x + 9, op.y);
      }
    }
  }
  ctx.restore();
}
