// Civilian intercept publisher. Pure simulation + events: no Three.js, no DOM.
// Copy comes from feedContent.js; scoring/heat stay here so exposure.js can
// stay focused on witness-seconds while crash/landing/dispatch also post.

import { LEVEL, EXPOSURE, PAYOFF, SOCIAL_HEAT, MONEY, viralRatio } from './config.js';
import { sim, formatShiftClock, awardScore, spendCover } from './state.js';
import { getActiveMapId } from './maps/runtime.js';
import { emit, on } from './events.js';
import { CRASH } from './campaign.js';
import { composeCivilianPost, composePileons, kindFromSource, resetComposerMemory, composeQuotePost, quotedKindFor, pickThread, threadAuthor, threadReplies, threadZinger } from './feedContent.js';

const titleCase = s => String(s || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

function distToSegment(p, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lenSq)) : 0;
  const x = a.x + dx * t;
  const z = a.z + dz * t;
  return { dist: Math.hypot(p.x - x, p.z - z), x, z };
}

export function nearestPlace(x, z) {
  let best = null;
  let bestD = Infinity;
  for (const zone of LEVEL.populatedZones) {
    const d = Math.hypot(x - zone.x, z - zone.z);
    if (d < bestD) {
      bestD = d;
      best = {
        type: 'zone',
        zoneId: zone.id,
        place: titleCase(zone.name),
        road: zone.mainStreet ? zone.mainStreet.roadId : null,
        x: zone.x,
        z: zone.z,
        dist: d,
        kind: zone.kind,
        weight: zone.weight
      };
    }
  }
  for (const road of LEVEL.roads) {
    for (let i = 1; i < road.points.length; i++) {
      const hit = distToSegment({ x, z }, road.points[i - 1], road.points[i]);
      if (hit.dist < bestD) {
        bestD = hit.dist;
        best = {
          type: 'road',
          zoneId: road.id,
          place: road.label,
          road: road.label,
          x: hit.x,
          z: hit.z,
          dist: hit.dist,
          kind: 'highway',
          weight: EXPOSURE.vehicle.weight
        };
      }
    }
  }
  return best;
}

export function zoneContaining(x, z) {
  for (const zone of LEVEL.populatedZones) {
    const zs = sim.exposure.zones[zone.id];
    const radius = zs ? zs.radius : zone.radius;
    if (Math.hypot(x - zone.x, z - zone.z) < radius) {
      return { ...zone, place: titleCase(zone.name) };
    }
  }
  return null;
}

function zoneWeight(zoneId) {
  const z = LEVEL.populatedZones.find(p => p.id === zoneId);
  return z ? z.weight : EXPOSURE.vehicle.weight;
}

const lastKindAt = {}; // `${kind}:${place}` -> elapsedReal
const sessionReplyTexts = new Set(); // filled reply lines used this shift
let lastChatterAt = 0;

function randomTownPlace() {
  const towns = LEVEL.populatedZones.filter(z => z.kind === 'town');
  const pool = towns.length ? towns : LEVEL.populatedZones;
  const z = pool[Math.floor(Math.random() * pool.length)];
  if (!z) return { place: 'the basin', road: 'US-93', zoneId: null, x: 0, z: 0, weight: 0.4 };
  return {
    place: titleCase(z.name),
    road: z.mainStreet ? z.mainStreet.roadId : null,
    zoneId: z.id,
    x: z.x,
    z: z.z,
    weight: z.weight
  };
}


/**
 * Publish a civilian intercept: compose copy, apply score/heat, emit X_POST/IG_POST.
 *
 * opts: {
 *   source, kind?, platform?,
 *   place, road?, zoneId?, x, z,
 *   craft?, hovering?, wantStill?,
 *   penaltyMult?,  // 1 default; desert events ~0.45
 *   remote?,
 *   force?         // skip cooldown
 * }
 */
let postInterceptor = null;

export const PAYABLE_KINDS = new Set(['sighting', 'drone', 'uap', 'hover', 'crash', 'landing', 'ground', 'abduction', 'reaper_crash', 'airliner', 'coverup']);
const PAYABLE_SOURCES = new Set(['abduction', 'crash', 'landing', 'uap']);
export function isPayableKind(kind, source, flavor) {
  if (flavor) return false;
  return PAYABLE_KINDS.has(kind) || PAYABLE_SOURCES.has(source);
}
export function setPostInterceptor(fn) { postInterceptor = typeof fn === 'function' ? fn : null; }

export function publishCivilianPost(opts = {}) {
  if (sim.phase !== 'LIVE') return null;
  if (sim.blackoutUntil && sim.elapsedReal < sim.blackoutUntil && !opts.unpayable && !opts.ignoreBlackout) {
    sim.blackoutSuppressed = (sim.blackoutSuppressed || 0) + 1;
    return null;
  }
  const e = sim.exposure;
  const kind = kindFromSource(opts.source, opts);
  let icpt = null;
  if (postInterceptor) {
    try { icpt = postInterceptor({ ...opts, kind }); } catch (err) { icpt = null; }
  }
  if (icpt && icpt.suppress) {
    const zsup = opts.zoneId && e.zones ? e.zones[opts.zoneId] : null;
    if (zsup) zsup.exposure = 0;
    return null;
  }
  const place = opts.place || 'the basin';
  const key = `${kind}:${opts.zoneId || place}`;
  if (!opts.force && lastKindAt[key] != null && sim.elapsedReal - lastKindAt[key] < 8) {
    return null;
  }

  const zs = opts.zoneId ? e.zones[opts.zoneId] : null;
  const flavor = Boolean(opts.flavor) || kind === 'morning' || kind === 'chatter';
  const preferIg = !flavor && (['crash', 'landing', 'hover', 'ground', 'reaper_crash'].includes(kind) || opts.wantStill || opts.source === 'ground');
  const recentInZone = zs && (sim.elapsedReal - zs.lastPostAt <= EXPOSURE.escalationWindow);
  const escalated = !flavor && (preferIg || opts.source === 'ground' || recentInZone || opts.platform === 'IG');
  const platform = opts.platform === 'X' || opts.platform === 'IG'
    ? opts.platform
    : (escalated ? 'IG' : 'X');
  const cfg = escalated ? EXPOSURE.igPost : EXPOSURE.xPost;
  const weight = opts.weight != null ? opts.weight : (opts.zoneId ? zoneWeight(opts.zoneId) : 0.45);
  const penaltyMult = (opts.penaltyMult != null ? opts.penaltyMult : 1) * (icpt && icpt.penaltyMult != null ? icpt.penaltyMult : 1);
  let penalty = 0;
  let heatGain = 0;
  if (!flavor) {
    penalty = Math.round(cfg.basePenalty * weight * (1 + e.heat / 200) * penaltyMult);
    heatGain = cfg.heat * (0.5 + 0.5 * weight) * (opts.remote ? 0.22 : 1) * (icpt && icpt.heatMult != null ? icpt.heatMult : 1) * (opts.heatMult != null ? opts.heatMult : 1);
    // Homesteads and desert wrecks should smear the feed, not cap heat by themselves.
    const sparse = Boolean(opts.remote) || weight < 0.5;
    if (sparse && (kind === 'crash' || kind === 'landing' || kind === 'coverup' || kind === 'cannon')) {
      heatGain *= 0.4;
    }
    if (zs) {
      zs.posts += 1;
      zs.lastPostAt = sim.elapsedReal;
      zs.exposure = 0;
    }
    if (typeof sim.stigma === 'number') {
      const sm = sim.stigmaMult ?? 1;
      penalty = Math.round(penalty * sm);
      heatGain *= sm;
    }
    e.heat = Math.min(EXPOSURE.heatMax, e.heat + heatGain);
    e.peakHeat = Math.max(e.peakHeat, e.heat);
  }

  const draft = composeCivilianPost({
    source: opts.source,
    kind,
    platform,
    personaId: opts.personaId,
    place,
    road: opts.road,
    zoneId: opts.zoneId,
    clock: formatShiftClock(sim.elapsedReal),
    heat: e.heat,
    craft: opts.craft,
    hovering: opts.hovering || kind === 'hover',
    wantStill: !flavor && (opts.wantStill || platform === 'IG'),
    recentPosts: e.posts,
    text: opts.text,
    quote: opts.quote || null
  });

  if (opts.author) {
    draft.handle = opts.author.handle;
    draft.display = opts.author.display;
    draft.flair = opts.author.flair;
    draft.role = opts.author.role || 'local';
    draft.personaId = opts.author.personaId || ('thread:' + opts.author.handle);
  }

  const reach = Math.round((escalated ? 4000 : 300) * (0.5 + Math.random()) * (1 + e.heat / 25));
  const payable = !opts.unpayable && isPayableKind(kind, opts.source, flavor) && (penalty > 0 || heatGain > 0);
  const post = {
    id: e.posts.length + 1,
    packet: `PKT-${String(e.posts.length + 1).padStart(4, '0')}`,
    platform,
    handle: draft.handle,
    display: draft.display,
    flair: draft.flair,
    role: draft.role,
    personaId: draft.personaId,
    tone: opts.tone || null,
    threadId: opts.threadId || null,
    zinger: opts.zinger || null,
    payLabel: opts.payLabel || null,
    paidLabel: opts.paidLabel || null,
    text: draft.text,
    kind: draft.kind,
    still: draft.still,
    place,
    road: opts.road || draft.road || null,
    zoneId: opts.zoneId || null,
    source: opts.source || kind,
    penalty,
    heatGain: Math.round(heatGain),
    clock: formatShiftClock(sim.elapsedReal),
    reach,
    x: opts.x,
    z: opts.z,
    remote: Boolean(opts.remote),
    at: sim.elapsedReal,
    replies: [],
    viralNote: null,
    flavor,
    unpayable: Boolean(opts.unpayable),
    payoffCost: payable ? Math.max(PAYOFF.minCost, Math.round(penalty * PAYOFF.costMult)) : 0,
    viralRisk: Boolean(opts.unpayable) || payable && (platform === 'IG' || escalated || ['crash', 'landing', 'hover', 'ground', 'abduction', 'reaper_crash', 'airliner'].includes(kind)),
    viralAt: null,
    payState: (payable || opts.unpayable) ? 'open' : 'none',
    _template: draft._template || null,
    quote: draft.quote || opts.quote || null
  };

  let pileonCount = flavor
    ? (opts.pileonCount != null ? opts.pileonCount : (kind === 'morning' ? 2 : 0))
    : (e.heat >= 70 ? 3 : e.heat >= 40 ? 2 : (escalated ? 1 : 0));
  if (!flavor && kind === 'reaper_crash') pileonCount = Math.max(3, pileonCount);
  if (opts.pileonCount != null) pileonCount = opts.pileonCount;
  if (pileonCount > 0) {
    post.replies = composePileons(post, {
      heat: flavor ? 0 : e.heat,
      count: pileonCount,
      kind: draft.kind,
      craft: opts.craft,
      place,
      road: post.road,
      clock: post.clock,
      recentPosts: e.posts,
      usedReplyTexts: sessionReplyTexts
    });
    post.viralNote = post.replies[0]?.viralNote || post.viralNote;
  }

  if (Array.isArray(opts.extraReplies) && opts.extraReplies.length) {
    post.replies = [...opts.extraReplies, ...(post.replies || [])];
  }
  if (!payable && post.zinger) {
    post.replies = [post.zinger, ...(post.replies || [])];
    post.zinger = null;
  }
  if (icpt && Array.isArray(icpt.replies) && icpt.replies.length) {
    post.replies = [...icpt.replies, ...(post.replies || [])];
    post.disinfo = icpt.level || 1;
  }

  if (post.viralRisk) post.viralAt = sim.elapsedReal + (opts.viralIn != null ? opts.viralIn : PAYOFF.window);
  lastKindAt[key] = sim.elapsedReal;
  e.posts.push(post);
  emit(escalated ? 'IG_POST' : 'X_POST', post);
  return post;
}

export function payOffPost(id) {
  if (sim.phase !== 'LIVE') return false;
  const e = sim.exposure;
  const post = e.posts.find(p => p.id === id);
  if (!post || post.payState !== 'open' || post.unpayable) return false;
  const cost = post.payoffCost;
  const meta = { kind: 'payoff', label: 'PAYOFF — ' + (post.place || 'POST').toUpperCase(), className: post.platform };
  if (getActiveMapId() === 'nevada') {
    const r = spendCover('payoff', cost, meta, (MONEY && MONEY.creditLine) || 0);
    if (!r.ok) {
      emit('PAYOFF_REFUSED', { id: post.id, cost });
      return false;
    }
    post.bankDraw = r.draw;
    if (r.draw > 0) emit('BANK_DRAW', { kind: 'payoff', amount: r.draw });
  } else {
    awardScore(-cost, meta);
  }
  post.payState = 'paid';
  e.heat = Math.max(0, e.heat - post.heatGain * PAYOFF.heatRefund * (sim.stigmaMult ?? 1));
  const money = '$' + (cost * 100).toLocaleString('en-US');
  if (post.zinger) {
    landZinger(post);
  } else {
    post.replies = [{ handle: '@desert_licensing_llc', text: 'DM sent. ' + money + ' licensing offer for the clip if it comes down tonight.' }, ...(post.replies || [])];
  }
  if (typeof sim.stigma === 'number') sim.stigma = Math.min(100, sim.stigma + 1);
  emit('POST_UPDATED', post);
  return true;
}

// thread (seen in the full log) and posts as a quote-reply so it shows live.
function landZinger(post) {
  const z = post.zinger;
  post.zinger = null;
  post.replies = [{ ...z, boosted: true }, ...(post.replies || [])];
  publishCivilianPost({
    source: 'chatter', kind: 'chatter', flavor: true, force: true, ignoreBlackout: true, platform: 'X',
    personaId: z.personaId || undefined,
    author: z.personaId ? null : z,
    text: z.text,
    quote: { personaId: post.personaId, handle: post.handle, display: post.display, flair: post.flair, text: post.text, kind: post.kind, platform: 'X', place: post.place || null },
    place: post.place, road: post.road, zoneId: post.zoneId, x: post.x, z: post.z,
    pileonCount: 0
  });
}

const usedThreads = new Set();
let lastCrashAt = -Infinity;

function publishThread(thread, loc) {
  if (!thread) return null;
  const zinger = threadZinger(thread);
  const post = publishCivilianPost({
    source: 'chatter', kind: 'chatter', flavor: true, force: true, platform: 'X',
    author: threadAuthor(thread),
    text: thread.text,
    tone: thread.tone || null,
    threadId: thread.id,
    zinger,
    payLabel: thread.payLabel || null,
    paidLabel: thread.paidLabel || null,
    place: loc.place, road: loc.road, zoneId: loc.zoneId, x: loc.x, z: loc.z, weight: loc.weight,
    pileonCount: 0,
    extraReplies: threadReplies(thread)
  });
  if (post) usedThreads.add(thread.id);
  return post;
}

function maybePublishSeriousThread(loc) {
  if (Math.random() > 0.6) return null;
  const t = pickThread(Math.random, { serious: true, exclude: usedThreads, dc: LEVEL.feedChannel === 'CIVNET-DC-BELTWAY' });
  return t ? publishThread(t, loc) : null;
}

on('PAYOFF_REQUEST', id => payOffPost(id));

// Called every sim step while LIVE: resolves viral timers and closed windows.
let lowStigmaT = 0;
export function tickLowStigma(dt) {
  if (typeof sim.stigma !== 'number' || sim.phase !== 'LIVE' || sim.stigma >= 50) return;
  lowStigmaT += dt;
  if (lowStigmaT >= 12) {
    lowStigmaT = 0;
    if (Math.random() < (50 - sim.stigma) / 50) {
      publishCivilianPost({ source: 'chatter', kind: 'chatter', flavor: true, force: true, place: 'the basin',
        text: ['okay schizo', 'ratio + touch grass', 'it is a drone bro'][Math.floor(Math.random() * 3)] });
    }
  }
}

export function viralCostOf(post) {
  if (!post) return 0;
  const pay = post.payoffCost > 0 ? post.payoffCost
    : Math.max(PAYOFF.minCost, Math.round((post.penalty || 0) * PAYOFF.costMult));
  return Math.round(pay * viralRatio());
}

export function tickPayoffs() {
  const e = sim.exposure;
  if (!e || !e.posts) return;
  for (const post of e.posts) {
    if (post.payState !== 'open') continue;
    if (post.viralRisk) {
      if (sim.elapsedReal < post.viralAt) continue;
      post.payState = 'viral';
      const pen = viralCostOf(post);
      awardScore(-pen, { kind: 'viral', label: 'WENT VIRAL — ' + (post.place || 'POST').toUpperCase(), className: post.platform });
      e.heat = Math.min(EXPOSURE.heatMax, e.heat + post.heatGain * PAYOFF.viralHeat);
      e.peakHeat = Math.max(e.peakHeat, e.heat);
      post.viralPenalty = pen;
      post.viralNote = post.viralNote || 'WENT VIRAL — THE PROGRAM IS TRENDING';
      post.reach *= 8;
      if (typeof sim.stigma === 'number') sim.stigma = Math.max(0, sim.stigma - 4);
      emit('POST_UPDATED', post);
      emit('POST_VIRAL', post);
    } else if (sim.elapsedReal >= post.at + PAYOFF.window) {
      post.payState = 'safe';
      emit('POST_UPDATED', post);
    }
  }
}

/** Crash, landing, distant boom, dispatch — pin at the event, label with nearest place. */
export function publishEventSighting({ kind, source, x, z, craft, force, penaltyScale = 1 } = {}) {
  if (sim.phase !== 'LIVE' || x == null || z == null) return null;
  const inside = zoneContaining(x, z);
  const near = nearestPlace(x, z);
  if (!near && !inside) return null;
  const loc = inside
    ? { place: inside.place, road: inside.mainStreet ? inside.mainStreet.roadId : null, zoneId: inside.id, x: inside.x, z: inside.z, weight: inside.weight, remote: false }
    : { place: near.place, road: near.road, zoneId: near.type === 'zone' ? near.zoneId : near.zoneId, x, z, weight: Math.max(0.3, (near.weight || 0.4) * 0.7), remote: true };
  const crashRework = kind === 'crash' && penaltyScale !== 0;
  if (crashRework) return publishCrashSet({ kind, source, x, z, craft, force, loc, inside });
  if (kind === 'landing' && penaltyScale !== 0) {
    const site = classifyCrashSite(x, z);
    const chance = SOCIAL_HEAT.landingPostChance[site.cls] ?? 1;
    if (Math.random() >= chance) {
      publishNonsense(loc, 1, site.cls);
      return null;
    }
  }
  const post = publishCivilianPost({
    source: source || kind,
    kind,
    place: loc.place,
    road: loc.road,
    zoneId: loc.zoneId,
    x: loc.x,
    z: loc.z,
    craft,
    remote: loc.remote,
    penaltyMult: (loc.remote ? 0.45 : 1) * penaltyScale,
    ...(penaltyScale === 0 ? { heatMult: 0, pileonCount: 0 } : {}),
    weight: loc.weight,
    wantStill: kind === 'crash' || kind === 'landing' || kind === 'hover',
    force
  });
  if (penaltyScale === 0) return post;
  if (post && sim.exposure.heat >= 50 && sim.exposure.heat < 72 && (kind === 'crash' || kind === 'landing')) {
    publishCivilianPost({
      source: 'coverup',
      kind: 'coverup',
      place: loc.place,
      road: loc.road,
      zoneId: loc.zoneId,
      x: loc.x,
      z: loc.z,
      craft,
      remote: loc.remote,
      penaltyMult: loc.remote ? 0.15 : 0.2,
      weight: loc.weight,
      force: true
    });
  }
  if (post && (kind === 'crash' || kind === 'landing' || kind === 'coverup')) {
    const qPersona = kind === 'coverup' ? 'pao' : (kind === 'landing' ? 'cipher' : 'hourly');
    const qKind = kind === 'coverup' ? 'denial' : kind;
    publishQuoteReaction({
      kind: qKind,
      quotedPersona: qPersona,
      place: loc.place,
      road: loc.road,
      zoneId: loc.zoneId,
      x: loc.x,
      z: loc.z,
      craft,
      weight: loc.weight,
      remote: loc.remote,
      publishQuoted: true,
      flavorQuoted: qPersona !== 'pao',
      penaltyMult: loc.remote ? 0.3 : 0.5,
      pileonCount: 3
    });
  }
  return post;
}

export function crashHeatMult(x, z) {
  let pop = 0;
  for (const zn of LEVEL.populatedZones || []) {
    const d = Math.hypot(zn.x - x, zn.z - z) - zn.radius;
    if (d <= 60) pop = Math.max(pop, (zn.pop || 0) * (d <= 0 ? 1 : 1 - d / 120));
  }
  const cars = (sim.exposure.vehicles || []).filter(v => !v.airliner && Math.hypot(v.x - x, v.z - z) < 50).length;
  const jets = (sim.exposure.airliners || []).filter(a => Math.hypot(a.x - x, a.z - z) < 60).length;
  const popF = pop > 50 ? 0.75 + Math.min(0.75, pop / 2400 * 0.75) : 0.55;
  return Math.min(1.8, popF + cars * 0.08 + jets * 0.15);
}

//   'town'     inside a town radius                      -> SOCIAL_HEAT.payable.town  (many; heat can end the night)
//   'edge'     outside a town but within radius x 1.6     -> 2-3
//   'roadside' within roadNear of any road, or near a homestead -> 1
//   'open'     open desert                                -> 0 (nonsense only)
export function classifyCrashSite(x, z) {
  const S = SOCIAL_HEAT;
  let edge = null;
  for (const zn of LEVEL.populatedZones || []) {
    if (zn.kind !== 'town') continue;
    const d = Math.hypot(zn.x - x, zn.z - z);
    if (d < zn.radius) return { cls: 'town', zone: zn, dist: d };
    if (d < zn.radius * S.townEdgeMult && (!edge || d - zn.radius < edge.dist - edge.zone.radius)) edge = { cls: 'edge', zone: zn, dist: d };
  }
  if (edge) return edge;
  let roadD = Infinity, road = null;
  for (const r of LEVEL.roads || []) {
    for (let i = 1; i < r.points.length; i++) {
      const d = distToSegment({ x, z }, r.points[i - 1], r.points[i]).dist;
      if (d < roadD) { roadD = d; road = r; }
    }
  }
  if (roadD <= S.roadNear) return { cls: 'roadside', road, dist: roadD };
  for (const zn of LEVEL.populatedZones || []) {
    if (zn.kind === 'town') continue;
    const d = Math.hypot(zn.x - x, zn.z - z);
    if (d < zn.radius * S.townEdgeMult) return { cls: 'roadside', zone: zn, dist: d };
  }
  return { cls: 'open', road, dist: roadD };
}

// Kept for older callers: a town (inside or at its edge) near the point, else null.
export function crashNearTown(x, z) {
  const s = classifyCrashSite(x, z);
  return s.cls === 'town' || s.cls === 'edge' ? s.zone : null;
}

const rollRange = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));

const NOISE_LINES = [
  (p) => `Did anyone near ${p} hear that? Like a fridge falling down a very long staircase.`,
  (p) => `Weird low hum out past ${p} and then a thump. Coyotes went quiet. Probably nothing.`,
  (p) => `Windows rattled in ${p}. My aunt says sonic boom, my uncle says aliens, the cat says nothing.`,
  (p) => `Strange whistle then a pop somewhere out by ${p}. Anyone? No? Okay.`
];

const NONSENSE_LINES = [
  (p) => `Something bright fell out past ${p} and my horoscope said "expect a visitor." Coincidence? Yes, probably.`,
  (p) => `ok who launched a disco ball over ${p}. be honest`,
  (p) => `Saw a flash near ${p}. Mercury is in retrograde and so, apparently, is the sky.`,
  (p) => `My smart fridge just rebooted itself out here by ${p}. Connecting dots. Dots not connecting.`,
  (p) => `Breaking: local man near ${p} sees light, tells wife, wife says "go to bed." Developing.`,
  (p) => `the meteor shower is not scheduled until next month so whatever that was by ${p} is EARLY and RUDE`,
  (p) => `Not saying it was aliens out by ${p}. Saying my dog barked at the sky in a new, more specific way.`,
  (p) => `Huge boom near ${p}. Checked the news. The news is about a raccoon in a vending machine. Good for him.`,
  (p) => `if you heard a bang by ${p} tonight that was not me. different bang. I was microwaving soup.`,
  (p) => `Drone show over ${p}? At 2am? For whom? Respectfully, who is the audience`,
  (p) => `There is a glow on the horizon past ${p} and my uncle is already saying "Roswell 2" with his whole chest.`,
  (p) => `Every time something lights up near ${p} my group chat turns into a podcast nobody asked for.`,
  (p) => `Heard a thump past ${p}. Going back to sleep. If it's aliens they can leave a note.`,
  (p) => `pretty sure that was a weather balloon out by ${p}. a very confident, very fast weather balloon`
];

function publishNonsense(loc, count, cls) {
  const lines = NONSENSE_LINES.slice();
  const out = [];
  for (let i = 0; i < count && lines.length; i++) {
    const idx = Math.floor(Math.random() * lines.length);
    const text = lines.splice(idx, 1)[0](loc.place);
    const p = publishCivilianPost({
      source: 'chatter', kind: 'chatter', flavor: true, force: true, platform: 'X',
      place: loc.place, road: loc.road, zoneId: loc.zoneId, x: loc.x, z: loc.z,
      text, pileonCount: Math.random() < 0.3 ? 1 : 0
    });
    if (p) { p.crashClass = cls || null; out.push(p); }
  }
  return out;
}

let lastCrashSet = null;
export function getLastCrashSet() { return lastCrashSet; }

// { cls, payable, rolled, posts, flavor, x, z } or null when not LIVE / blackout swallowed everything.
export function debugCrashPosts(x, z, craft = 'DEBUG') {
  lastCrashSet = null;
  publishEventSighting({ kind: 'crash', source: 'crash', x, z, craft, force: true });
  return lastCrashSet;
}

function publishCrashSet({ kind, source, x, z, craft, force, loc }) {
  lastCrashAt = sim.elapsedReal;
  const S = SOCIAL_HEAT;
  const site = classifyCrashSite(x, z);
  const cls = site.cls;
  const payable = rollRange(S.payable[cls] || [0, 0]);
  const heatMult = crashHeatMult(x, z) * (S.heatMult[cls] ?? 1);
  const pay = [];
  // Town and town-edge crashes are pinned on the town and count as local (full heat, not "remote").
  if ((cls === 'town' || cls === 'edge') && site.zone && loc.zoneId !== site.zone.id) {
    loc = { ...loc, place: titleCase(site.zone.name), road: site.zone.mainStreet ? site.zone.mainStreet.roadId : loc.road, zoneId: site.zone.id, weight: site.zone.weight };
  }
  const remote = (cls === 'town' || cls === 'edge') ? false : loc.remote;
  const base = { place: loc.place, road: loc.road, zoneId: loc.zoneId, x: loc.x, z: loc.z, craft, remote, weight: cls === 'town' ? Math.max(loc.weight, 0.8) : loc.weight };
  const keep = p => { if (p && !p.flavor) { p.crashClass = cls; pay.push(p); } return p; };

  // 1: the lead crash post (photo).
  if (payable >= 1) {
    keep(publishCivilianPost({ ...base, source: source || kind, kind, penaltyMult: remote ? 0.45 : 1, heatMult, wantStill: true, force }));
  }
  // 2: quote-post amplifier (the quoted card is flavor, the quoter is payable).
  if (payable >= 2) {
    keep(publishQuoteReaction({ ...base, kind, quotedPersona: 'hourly', publishQuoted: true, flavorQuoted: true, penaltyMult: remote ? 0.3 : 0.5, heatMult, pileonCount: 3 }));
  }
  // 3: "they're already covering it up".
  if (payable >= 3) {
    keep(publishCivilianPost({ ...base, source: 'coverup', kind: 'coverup', penaltyMult: 0.25, heatMult, force: true }));
  }
  // 4+: inside a town everyone has a phone.
  for (let i = 3; i < payable; i++) {
    keep(publishCivilianPost({ ...base, source: source || kind, kind, penaltyMult: 0.8, heatMult, wantStill: true, force: true, pileonCount: 2 }));
  }

  // Everything else is nonsense: a noise report, then the feed being the feed.
  const flavor = [];
  const noise = publishCivilianPost({
    source: 'chatter', kind: 'chatter', flavor: true, force: true, place: loc.place, zoneId: loc.zoneId, x: loc.x, z: loc.z,
    text: NOISE_LINES[Math.floor(Math.random() * NOISE_LINES.length)](loc.place), pileonCount: 0
  });
  if (noise) flavor.push(noise);
  flavor.push(...publishNonsense(loc, rollRange(S.nonsense[cls] || [2, 3]), cls));
  if (payable <= 1) {
    // Circular reporting that only quotes other posts (all flavor).
    const q = publishQuoteReaction({
      ...base, kind, quotedPersona: 'hourly', publishQuoted: true, flavorQuoted: true, flavorQuote: true, pileonCount: 2
    });
    if (q) flavor.push(q);
  }
  maybePublishSeriousThread(loc);
  lastCrashSet = { cls, payable: pay.length, rolled: payable, posts: pay.map(p => p.id), flavor: flavor.map(p => p.id), x: Math.round(x), z: Math.round(z) };
  return pay[0] || flavor[0] || null;
}

export function publishReaperCrashBurst({ x, z } = {}) {
  if (x == null || z == null) return [];
  const inside = zoneContaining(x, z);
  const near = nearestPlace(x, z);
  if (!near && !inside) return [];
  const loc = inside
    ? { place: inside.place, road: inside.mainStreet ? inside.mainStreet.roadId : null, zoneId: inside.id, weight: inside.weight, remote: false }
    : { place: near.place, road: near.road, zoneId: near.zoneId, weight: Math.max(0.3, (near.weight || 0.4) * 0.7), remote: true };
  const out = [];
  for (let i = 0; i < CRASH.postBurst; i++) {
    const p = publishCivilianPost({
      source: 'reaper_crash',
      kind: 'reaper_crash',
      place: loc.place,
      road: loc.road,
      zoneId: loc.zoneId,
      x, z,
      craft: 'MQ-9',
      remote: loc.remote,
      penaltyMult: loc.remote ? 0.4 : 0.8,
      weight: loc.weight,
      wantStill: true,
      force: true
    });
    if (p) out.push(p);
  }
  const q = publishQuoteReaction({
    kind: 'reaper_crash',
    quotedPersona: 'hourly',
    place: loc.place,
    road: loc.road,
    zoneId: loc.zoneId,
    x, z,
    craft: 'MQ-9',
    weight: loc.weight,
    remote: loc.remote,
    publishQuoted: true,
    flavorQuoted: true,
    penaltyMult: loc.remote ? 0.3 : 0.5,
    pileonCount: 3
  });
  if (q) out.push(q);
  return out;
}


/** Hatch (or another quoter) quote-posts a hype/vague/official card. */
export function publishQuoteReaction(opts = {}) {
  if (sim.phase !== 'LIVE') return null;
  const quotedPersona = opts.quotedPersona || 'hourly';
  const quoterId = opts.quoterId || 'hatch';
  const kind = kindFromSource(opts.source, opts) || opts.kind || 'hype';
  const quotedKind = opts.quotedKind || quotedKindFor(quotedPersona, kind);
  const loc = (opts.place || opts.x != null)
    ? {
        place: opts.place || 'the basin',
        road: opts.road || null,
        zoneId: opts.zoneId || null,
        x: opts.x, z: opts.z,
        weight: opts.weight != null ? opts.weight : 0.45
      }
    : randomTownPlace();

  let quotedPost = null;
  if (opts.publishQuoted !== false) {
    quotedPost = publishCivilianPost({
      source: quotedKind,
      kind: quotedKind,
      personaId: quotedPersona,
      platform: 'X',
      force: true,
      flavor: Boolean(opts.flavorQuoted),
      pileonCount: 0,
      place: loc.place,
      road: loc.road,
      zoneId: loc.zoneId,
      x: loc.x,
      z: loc.z,
      craft: opts.craft,
      weight: loc.weight,
      remote: opts.remote,
      penaltyMult: opts.flavorQuoted ? 0 : (opts.penaltyMult != null ? opts.penaltyMult * 0.5 : 0.3)
    });
  }

  const draft = composeQuotePost({
    kind,
    source: kind,
    quoterId,
    quotedPersona,
    quotedKind,
    place: loc.place,
    road: loc.road,
    clock: formatShiftClock(sim.elapsedReal),
    craft: opts.craft,
    recentPosts: sim.exposure.posts,
    quotedText: quotedPost && quotedPost.text,
    text: opts.text
  });

  return publishCivilianPost({
    source: kind,
    kind,
    personaId: quoterId,
    platform: 'X',
    force: true,
    text: draft.text,
    quote: draft.quote,
    place: loc.place,
    road: loc.road,
    zoneId: loc.zoneId,
    x: loc.x,
    z: loc.z,
    craft: opts.craft,
    weight: loc.weight,
    remote: opts.remote,
    penaltyMult: opts.flavorQuote ? 0 : (opts.penaltyMult != null ? opts.penaltyMult : 0.55),
    heatMult: opts.heatMult,
    flavor: Boolean(opts.flavorQuote),
    wantStill: false,
    pileonCount: opts.pileonCount != null ? opts.pileonCount : 3
  });
}

export function resetFeed() {
  for (const k of Object.keys(lastKindAt)) delete lastKindAt[k];
  sessionReplyTexts.clear();
  lastChatterAt = 0;
  usedThreads.clear();
  lastCrashAt = -Infinity;
  lastCrashSet = null;
  resetComposerMemory();
  sim.exposure.hoveredPostId = null;
}

/** Daily "good morning, ufo twitter" ritual plus one off-topic post. No score or heat. */
export function publishShiftOpen() {
  if (sim.phase !== 'LIVE') return [];
  lastChatterAt = sim.elapsedReal;
  const loc2 = randomTownPlace();
  const chatter = publishCivilianPost({
    source: 'chatter',
    kind: 'chatter',
    flavor: true,
    force: true,
    platform: 'X',
    place: loc2.place,
    road: loc2.road,
    zoneId: loc2.zoneId,
    x: loc2.x,
    z: loc2.z,
    weight: loc2.weight,
    pileonCount: 0
  });
  const loc = randomTownPlace();
  const morning = publishCivilianPost({
    source: 'morning',
    kind: 'morning',
    flavor: true,
    force: true,
    personaId: 'dawn',
    platform: 'X',
    place: loc.place,
    road: loc.road,
    zoneId: loc.zoneId,
    x: loc.x,
    z: loc.z,
    weight: loc.weight,
    pileonCount: 2
  });
  return [morning, chatter].filter(Boolean);
}

/** Occasional off-topic chatter so sightings punch through a mixed feed. */
export function tickFlavorFeed() {
  if (sim.phase !== 'LIVE') return null;
  if (sim.elapsedReal - lastChatterAt < 48) return null;
  lastChatterAt = sim.elapsedReal;
  if (Math.random() > 0.4) return null;
  const loc = randomTownPlace();
  if (Math.random() < 0.6) {
    const t = pickThread(Math.random, {
      exclude: usedThreads,
      allowCrude: sim.elapsedReal - lastCrashAt > 90,
      dc: LEVEL.feedChannel === 'CIVNET-DC-BELTWAY'
    });
    if (t) return publishThread(t, loc);
  }
  return publishCivilianPost({
    source: 'chatter',
    kind: 'chatter',
    flavor: true,
    force: true,
    platform: 'X',
    place: loc.place,
    road: loc.road,
    zoneId: loc.zoneId,
    x: loc.x,
    z: loc.z,
    weight: loc.weight,
    pileonCount: Math.random() < 0.35 ? 1 : 0
  });
}
