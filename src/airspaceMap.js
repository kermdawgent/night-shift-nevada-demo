import { sim } from './state.js';
import { LEVEL } from './config.js';
import { isNevadaAO } from './scan.js';

const FONT = 'bold 9px "IBM Plex Mono", monospace';
const SKY = '#7dd3fc';
const RED = '#f87171';
const GOLD = '#f1d27a';

function gp(api, x, z) {
  return api.project(x, api.getTerrainHeight(x, z), z, api.w, api.h);
}

export function drawAirspaceOverlay(ctx, api) {
  if (!isNevadaAO() || !sim || !sim.exposure) return;
  const now = sim.elapsedReal || 0;
  ctx.save();
  ctx.font = FONT;
  ctx.lineWidth = 1;

  // Fixed jet routes (faint dashed), labelled at the first in-view vertex.
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.28)';
  ctx.fillStyle = 'rgba(125, 211, 252, 0.55)';
  ctx.setLineDash([6, 6]);
  for (const c of LEVEL.airCorridors || []) {
    if (!c.airliner || !c.points || c.points.length < 2) continue;
    ctx.beginPath();
    c.points.forEach((pt, i) => {
      const p = gp(api, pt.x, pt.z);
      if (!p) return;
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    const mid = c.points[Math.floor(c.points.length / 2)];
    const pm = gp(api, mid.x, mid.z);
    if (pm) ctx.fillText(`${c.id} · CIVIL`, pm.x + 6, pm.y - 6);
  }
  ctx.setLineDash([]);

  // Airliners in flight: small chevron along heading + squawk tag.
  ctx.lineWidth = 1.5;
  for (const a of sim.exposure.airliners || []) {
    const p = gp(api, a.x, a.z);
    if (!p) continue;
    const q = gp(api, a.x + Math.cos(a.angle || 0) * 6, a.z + Math.sin(a.angle || 0) * 6);
    const ang = q ? Math.atan2(q.y - p.y, q.x - p.x) : 0;
    const r = 6;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);
    ctx.strokeStyle = SKY;
    ctx.beginPath();
    ctx.moveTo(r, 0); ctx.lineTo(-r * 0.7, r * 0.6); ctx.lineTo(-r * 0.3, 0); ctx.lineTo(-r * 0.7, -r * 0.6); ctx.closePath();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = SKY;
    ctx.fillText(`SQK 12${String(a.id % 100).padStart(2, '0')}`, p.x + 8, p.y + 14);
  }

  // Forced-down airliner sites: pulsing red ring with mitigation checklist.
  for (const inc of sim.airIncidents || []) {
    const p = gp(api, inc.x, inc.z);
    if (!p) continue;
    const pulse = 10 + 4 * Math.sin((now - inc.at) * 4);
    ctx.strokeStyle = inc.secured ? GOLD : RED;
    ctx.setLineDash(inc.secured ? [] : [4, 3]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const marks = `${inc.secured ? '■' : '□'} TEAM  ${inc.roadblock ? '■' : '□'} ROADBLOCK  ${inc.disinfo ? '■' : '□'} DISINFO`;
    const bw = Math.max(ctx.measureText(marks).width, 150) + 8;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
    ctx.fillRect(p.x + 10, p.y - 14, bw, 27);
    ctx.fillStyle = inc.secured ? GOLD : RED;
    ctx.fillText(inc.secured ? 'AIRLINER SITE · SECURED' : 'AIRLINER DOWN · SEND TEAM', p.x + 14, p.y - 4);
    ctx.fillText(marks, p.x + 14, p.y + 8);
  }

  // Media blackout banner chip in the top-left of the map.
  if (now < (sim.blackoutUntil || 0)) {
    const txt = `MEDIA BLACKOUT ${Math.ceil(sim.blackoutUntil - now)}s · ${sim.blackoutSuppressed || 0} HELD`;
    const w = ctx.measureText(txt).width + 14;
    ctx.fillStyle = 'rgba(42, 36, 16, 0.85)';
    const bx = Math.round(api.w / 2 - w / 2), by = 92;
    ctx.fillRect(bx, by, w, 18);
    ctx.strokeStyle = GOLD;
    ctx.strokeRect(bx + 0.5, by + 0.5, w - 1, 17);
    ctx.fillStyle = GOLD;
    ctx.fillText(txt, bx + 7, by + 13);
  }
  ctx.restore();
}
