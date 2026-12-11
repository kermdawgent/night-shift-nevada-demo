import { sim } from './state.js';
import { isNevadaAO, isIdentified } from './scan.js';

const FONT = 'bold 9px "IBM Plex Mono", monospace';
const AMBER = '#fbbf24';
const RED = '#f87171';

function gp(api, x, z) {
  return api.project(x, api.getTerrainHeight(x, z), z, api.w, api.h);
}

function ring(ctx, p, r, dashed) {
  ctx.setLineDash(dashed ? [4, 4] : []);
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function diamond(ctx, p, r) {
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - r);
  ctx.lineTo(p.x + r, p.y);
  ctx.lineTo(p.x, p.y + r);
  ctx.lineTo(p.x - r, p.y);
  ctx.closePath();
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// stays hidden until the craft is identified or painted, so the marker cannot leak it.
// ---------------------------------------------------------------------------
export const HOSTILE_HEX = '#ff2d2d';

export function isRevealedHostile(u) {
  if (!u || u.decoy || u.gift) return false;
  if (!isIdentified(u)) return false;
  return u.tierKey === 'crimson' || !!u.paintedHostile;
}

// 'P1·2' style pack tag for an identified pack member (packId / member index are 0-based numbers
// or preformatted labels). Returns '' for solo craft.
export function packTag(u) {
  if (!u || u.packId == null) return '';
  const num = v => (typeof v === 'number' ? String(v + 1) : String(v));
  const idx = u.packIndex ?? u.packSlot ?? u.packMember;
  return 'P' + num(u.packId) + (idx != null ? '·' + num(idx) : '');
}

// Spiked diamond + inverted chevron + pulsing ring + HOSTILE tag, centred on screen point p.
// t = seconds (any monotonic clock), ph = per-contact phase so a pack doesn't pulse in lockstep.
export function drawHostileMarker(ctx, p, t, ph = 0) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 6 + ph);
  ctx.save();
  ctx.lineJoin = 'miter';
  // Pulsing threat rings
  ctx.strokeStyle = `rgba(255,45,45,${0.35 + 0.45 * pulse})`;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 13 + pulse * 5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,45,45,${0.25 * (1 - pulse)})`;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 20 + pulse * 7, 0, Math.PI * 2);
  ctx.stroke();
  // Spiked diamond: 4 long points + 4 short notches
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 10 : 4.5;
    const x = p.x + Math.cos(a) * r;
    const y = p.y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(70,0,0,0.85)';
  ctx.fill();
  ctx.strokeStyle = HOSTILE_HEX;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // Inverted chevron (hostile 'V')
  ctx.strokeStyle = pulse > 0.5 ? '#ffd2c8' : '#ff6a5a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(p.x - 4, p.y - 2.5);
  ctx.lineTo(p.x, p.y + 2.5);
  ctx.lineTo(p.x + 4, p.y - 2.5);
  ctx.stroke();
  // HOSTILE tag above the glyph
  ctx.font = 'bold 9px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  const tw = ctx.measureText('HOSTILE').width + 6;
  ctx.fillStyle = 'rgba(120,0,0,0.85)';
  ctx.fillRect(p.x - tw / 2, p.y - 27, tw, 11);
  ctx.fillStyle = '#ffe0da';
  ctx.fillText('HOSTILE', p.x, p.y - 18.5);
  ctx.restore();
}

// Minimap variant: small red inverted triangle with a blink.
export function drawHostileMini(ctx, x, y, t) {
  ctx.save();
  ctx.fillStyle = Math.sin(t * 8) > -0.3 ? HOSTILE_HEX : '#7a0000';
  ctx.beginPath();
  ctx.moveTo(x - 3.2, y - 2.4);
  ctx.lineTo(x + 3.2, y - 2.4);
  ctx.lineTo(x, y + 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawUfoOverlay(ctx, api) {
  if (!isNevadaAO() || !sim) return;
  const { w, h, t } = api;
  const now = sim.elapsedReal || 0;
  ctx.save();
  ctx.font = FONT;
  ctx.lineWidth = 1.5;

  // Gifts
  for (const g of sim.gifts || []) {
    if (g.hidden) continue;
    const p = gp(api, g.x, g.z);
    if (!p) continue;
    if (g.state === 'landed') {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      ctx.strokeStyle = `rgba(52,211,153,${0.5 + 0.5 * pulse})`;
      diamond(ctx, p, 8 + pulse * 4);
      ring(ctx, p, 14 + pulse * 3, false);
      const left = Math.max(0, Math.ceil(g.until - now));
      api.groundLabel(ctx, g.x, g.z, 22, [
        ['GIFT — CAPTURE WINDOW', '#34d399', true],
        [`${left}s · GROUND TEAM: +2 HULL`, '#9fe8c8', false]
      ], w, h);
    } else if (g.state === 'pending' && g.predicted) {
      ctx.strokeStyle = 'rgba(251,191,36,0.5)';
      ring(ctx, p, 12, true);
      const s = Math.max(0, Math.ceil((g.at || 0) - now));
      api.groundLabel(ctx, g.x, g.z, 20, [
        ['PREDICTED GIFT', AMBER, true],
        [`T-${s}s`, AMBER, false]
      ], w, h);
    }
  }

  // Stalkers and foreign ARVs
  for (const u of sim.uaps || []) {
    if (!isIdentified(u) || u.mapHidden) continue;
    const cp = api.project(u.x, u.y, u.z, w, h);
    if (!cp) continue;
    if (u.stalk && u.stalk.ref) {
      const r = u.stalk.ref;
      const tp = gp(api, r.x, r.z);
      if (tp) {
        ctx.strokeStyle = 'rgba(248,113,113,0.8)';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(cp.x, cp.y);
        ctx.lineTo(tp.x, tp.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = RED;
      ctx.fillText('STALKING ' + String(u.stalk.kind || '').toUpperCase(), cp.x + 8, cp.y - 8);
    }
    if (u.foreign) {
      ctx.fillStyle = RED;
      ctx.fillText('FOREIGN ARV', cp.x + 8, cp.y + (u.stalk && u.stalk.ref ? 4 : -8));
    }
  }

  // OFFLINE Ns text lives in each asset's own status line (renderMap / arsenalMap), so only ARVs
  // (no status-line hook) get a separate label here.
  const A = sim.assets;
  if (A) {
    const blink = Math.sin(t * 8) > 0;
    for (const key of ['cannons', 'radars', 'lures', 'sams', 'jammers', 'teams', 'arvs']) {
      const list = A[key];
      if (!Array.isArray(list)) continue;
      for (const o of list) {
        if (!o) continue;
        const until = Math.max(o.disabledUntil || 0, o.offlineUntil || 0);
        if (!(until > now)) continue;
        const p = gp(api, o.x, o.z);
        if (!p) continue;
        ctx.strokeStyle = blink ? RED : AMBER;
        ctx.beginPath();
        ctx.moveTo(p.x - 6, p.y - 6); ctx.lineTo(p.x + 6, p.y + 6);
        ctx.moveTo(p.x + 6, p.y - 6); ctx.lineTo(p.x - 6, p.y + 6);
        ctx.stroke();
        if (key === 'arvs') api.groundLabel(ctx, o.x, o.z, 14, [[`OFFLINE ${Math.ceil(until - now)}s`, blink ? RED : AMBER, true]], w, h);
      }
    }
  }

  // Abductee drop-off sites
  for (const s of sim.sites || []) {
    if (!s || s.kind !== 'abductee') continue;
    const p = gp(api, s.x, s.z);
    if (!p) continue;
    ctx.strokeStyle = '#5eead4';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 8, 2.5, 0, Math.PI * 2);
    ctx.moveTo(p.x, p.y - 5); ctx.lineTo(p.x, p.y + 3);
    ctx.moveTo(p.x - 4, p.y - 2); ctx.lineTo(p.x + 4, p.y - 2);
    ctx.moveTo(p.x, p.y + 3); ctx.lineTo(p.x - 3, p.y + 8);
    ctx.moveTo(p.x, p.y + 3); ctx.lineTo(p.x + 3, p.y + 8);
    ctx.stroke();
    api.groundLabel(ctx, s.x, s.z, 18, [['ABDUCTEE — RECOVER', '#5eead4', true]], w, h);
  }

  ctx.restore();
}
