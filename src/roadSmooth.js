//
// Cubic Hermite through every authored vertex, so endpoints and shared junction
// vertices stay exactly where they are. Tangent at a vertex = bisector of its two
// chords (end vertices follow their chord). The tension backs off until the curve
// stays within LIMIT world units of the authored polyline, so roadblock snapping,
// road-distance checks and landing estimates keep working.
// Pure math: no imports, deterministic.

const LIMIT = 6;
const TENSIONS = [1, 0.85, 0.7, 0.55, 0.4, 0.25];

function segDist(px, pz, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / l2)) : 0;
  return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
}

function polyDist(px, pz, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, segDist(px, pz, pts[i - 1], pts[i]));
  return best;
}

function chordDirs(pts) {
  const dirs = [];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dz = pts[i].z - pts[i - 1].z;
    const l = Math.hypot(dx, dz) || 1;
    dirs.push({ x: dx / l, z: dz / l });
  }
  return dirs;
}

function tangents(pts, dirs) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = dirs[Math.max(0, i - 1)];
    const b = dirs[Math.min(dirs.length - 1, i)];
    let x = a.x + b.x;
    let z = a.z + b.z;
    const l = Math.hypot(x, z);
    if (l < 0.2) { x = b.x; z = b.z; } else { x /= l; z /= l; }
    out.push({ x, z });
  }
  return out;
}

function hermite(a, b, ta, tb, m, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return {
    x: h00 * a.x + h10 * m * ta.x + h01 * b.x + h11 * m * tb.x,
    z: h00 * a.z + h10 * m * ta.z + h01 * b.z + h11 * m * tb.z
  };
}

function build(pts, tan, k, piecesFor) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = piecesFor(i);
    out.push({ x: a.x, z: a.z }); // authored vertex, exact
    for (let j = 1; j < n; j++) {
      const p = hermite(a, b, tan[i], tan[i + 1], len * k, j / n);
      out.push({ x: Math.round(p.x * 1000) / 1000, z: Math.round(p.z * 1000) / 1000 });
    }
  }
  const last = pts[pts.length - 1];
  out.push({ x: last.x, z: last.z });
  return out;
}

const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.z * b.z)));

// -> { points, tension, maxDev }. Every input vertex appears in `points`, in order.
export function smoothPolyline(points, limit = LIMIT) {
  const pts = points.map(p => ({ x: p.x, z: p.z }));
  if (pts.length < 3) return { points: pts, tension: 0, maxDev: 0 };
  const dirs = chordDirs(pts);
  const tan = tangents(pts, dirs);
  let tension = 0;
  let maxDev = 0;
  for (const k of TENSIONS) {
    const probe = build(pts, tan, k, () => 16);
    let dev = 0;
    for (const p of probe) dev = Math.max(dev, polyDist(p.x, p.z, pts));
    if (dev <= limit) { tension = k; maxDev = dev; break; }
  }
  if (!tension) return { points: pts, tension: 0, maxDev: 0 };
  // Adaptive density: ~3 degrees of heading change per piece, straights stay single segments.
  const pieces = i => {
    const turn = (angleBetween(tan[i], dirs[i]) + angleBetween(tan[i + 1], dirs[i])) * 180 / Math.PI;
    return Math.max(1, Math.min(14, Math.ceil((turn * tension) / 3)));
  };
  return { points: build(pts, tan, tension, pieces), tension, maxDev };
}

// Mutates each road: `ctrl` keeps the authored vertices, `points` becomes the smoothed
// centreline every consumer (traffic, snapping, distance checks, rendering) reads.
export function applyRoadSmoothing(roads, limit = LIMIT) {
  for (const road of roads || []) {
    if (!road || road.ctrl || road.ferry || !Array.isArray(road.points) || road.points.length < 2) continue;
    const res = smoothPolyline(road.points, limit);
    road.ctrl = road.points;
    road.points = res.points;
    road.smooth = { tension: res.tension, maxDev: Math.round(res.maxDev * 100) / 100 };
  }
  return roads;
}
