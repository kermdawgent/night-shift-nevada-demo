// Static game data: UAP classes, tiers, optics, shift timing, and level layout.
// Everything in here is read-only at runtime. Pure data: no Three.js, no DOM.

// ---------------------------------------------------------------------------
//   x = East/West   (-300 .. +300)
//   z = North/South (-300 .. +300)   north is -z (top of the RTS map)
//   y = Elevation   (0 = river level, 0..18 hills, 25..65 flight altitudes)
// ---------------------------------------------------------------------------
export const WORLD = {
  half: 300,
  flightFloor: 25,
  flightCeiling: 65,
  ftPerUnit: 400 // display conversion: y 42 -> 16,800 ft
};

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
export const SHIFT = {
  realDuration: 300,
  startHour: 21,
  simHours: 8
};

// Reserved top band (px) so canvas telemetry sits below the HTML score / mute / heat cluster.
export const HUD = {
  topInset: 108,
  highlightStillMax: 12,
  highlightStillWidth: 480, // fallback (no pod frame) title card only
  captureWidth: 1280,
  captureMaxLong: 2300, // portrait pod view: same aspect, long side capped
  podStillMax: 8        // sim.podStills entries kept (newest)
};


// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
export const UAP_CLASSES = [
  { id: 'orb', name: 'ORB', mult: 1.0, size: 1.6, spawnWeight: 6, role: 'stalker', scale: 'small' },
  { id: 'tictac', name: 'TIC-TAC', mult: 1.5, size: 2.0, spawnWeight: 5, role: 'stalker', scale: 'small' },
  { id: 'tetra', name: 'TETRA', mult: 1.3, size: 1.8, spawnWeight: 3, role: 'stalker', scale: 'small' },
  { id: 'hornet', name: 'HORNET', mult: 1.7, size: 1.6, spawnWeight: 3, role: 'stalker', scale: 'small' },
  { id: 'brightstar', name: 'BRIGHT STAR', mult: 1.1, size: 1.4, spawnWeight: 3, role: 'stalker', scale: 'small' },
  { id: 'blob', name: 'BLOB', mult: 1.8, size: 2.2, spawnWeight: 2, role: 'stalker', scale: 'small' },
  { id: 'beam', name: 'BEAM', mult: 1.6, size: 2.0, spawnWeight: 2, role: 'stalker', scale: 'small' },
  { id: 'jellyfish', name: 'JELLYFISH', mult: 2.0, size: 2.2, spawnWeight: 2, role: 'stalker', scale: 'small' },
  { id: 'egg', name: 'EGG', mult: 6.0, size: 2.2, spawnWeight: 1, role: 'wildcard', scale: 'small' },
  { id: 'disk', name: 'DISK', mult: 2.0, size: 2.6, spawnWeight: 6, role: 'abductor', scale: 'large' },
  { id: 'cube', name: 'CUBE-SPHERE', mult: 2.5, size: 2.8, spawnWeight: 3, role: 'abductor', scale: 'large' },
  { id: 'triangle', name: 'TRIANGLE', mult: 3.0, size: 3.2, spawnWeight: 4, role: 'abductor', scale: 'large' },
  { id: 'manta', name: 'MANTA', mult: 3.5, size: 3.8, spawnWeight: 2, role: 'abductor', scale: 'large' },
  { id: 'square', name: 'SQUARE', mult: 3.5, size: 3.0, spawnWeight: 2, whir: true, role: 'abductor', scale: 'large' },
  { id: 'cigar', name: 'CIGAR', mult: 5.0, size: 4.2, spawnWeight: 1, whir: true, role: 'abductor', scale: 'large' },
  // Foreign ARVs (fictional); spawned only by ufoRoles
  { id: 'arv-ru', name: 'SOKOL-K ARV (RU)', mult: 3.0, size: 3.0, spawnWeight: 0, role: 'foreign', scale: 'large' },
  { id: 'arv-cn', name: 'TIANLONG ARV (CN)', mult: 3.0, size: 3.0, spawnWeight: 0, role: 'foreign', scale: 'large' }
];

export const INTEL = { whimsyBonus: 30, giftChance: 0.25, whimsyChance: 0.28, postDelay: 6 };
export const GIFT = { window: 30, shiftFrac: [0.3, 0.8], leadTime: 12 };
export const STIGMA = { start: 60, drift: 0.018, heatThreshold: 40 };
export const FOREIGN = { schedule: { 2: [], 3: [], 4: [], 5: [], 6: [], 7: [], 8: [0.5], 9: [], 10: [0.4] }, loiterTime: 20 };
export const ROLE = {
  disableTime: 30, shadowTime: [20, 35], stalkSearch: 200, cooldown: [10, 20],
  harassClear: 160, postCooldown: 15, goodAbductChance: 0.45, badAbductTime: 25
};

//   corridorChance: odds a live spawn enters along a Super Highway
//   deviationRate:  chance per second an on-corridor contact breaks off (RNG)
export const TIERS = {
  passive: { label: 'PASSIVE', hex: '#4fc3f7', speed: 11.5, corridorChance: 1.0, deviationRate: 0 },
  evasive: { label: 'EVASIVE', hex: '#ffb74d', speed: 17.5, corridorChance: 0.7, deviationRate: 0.06 },
  prismatic: { label: 'PRISMATIC', hex: '#ce93d8', speed: 22, corridorChance: 0.35, deviationRate: 0.15 },
  crimson: { label: 'CRIMSON', hex: '#ff5252', speed: 24, corridorChance: 0.4, deviationRate: 0.1 }
};
// Weighted spawn table (duplicates = higher odds)
export const TIER_SPAWN_TABLE = ['passive', 'passive', 'evasive', 'prismatic', 'crimson'];

// Tier AI steering strengths (units / s²)
export const UAP_AI = {
  evasiveFlee: 20,
  prismaticWobble: 9,
  prismaticVertical: 3,
  crimsonPursue: 18,
  crimsonBuzzRange: 16,
  crimsonHullDps: 16,        // hull points / second while a crimson contact is in buzz range
  crimsonEmitInterval: 0.85, // seconds between CRIMSON_PROXIMITY emits per contact
  crimsonScoreNick: 4,       // score lost per throttled damage tick
  maxSpeedMult: 1.45
};

// Super Highway lane behaviour
export const CORRIDOR = {
  laneSpread: 8,       // max sideways offset from the corridor centreline
  evasiveBurst: 1.6    // speed multiplier when an evasive contact breaks off
};

export const UAP_LIMITS = {
  maxActive: 7,
  spawnIntervalMin: 7.0,
  spawnIntervalJitter: 5.0,
  edgeOffset: 10,
  cullMargin: 28
};

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
export const POLARITIES = ['WHOT', 'BHOT', 'NVG', 'TV'];

export const CAPTURE = {
  photoMult: 0.35,
  photoCap: 90,
  photoRepeatWindow: 18,
  photoRepeatDecay: 1,
  repeatDecay: 0.6, maxPerUfo: 500,
  videoMult: 1.85,
  chainWindow: 16,
  chainBonus: 0,
  chainBonusCap: 1.12,
  inFrameBonus: 0.35,
  imintBonus: 0.6,
  polarityMult: { NVG: 0.7, WHOT: 0.85, BHOT: 1.0, TV: 1.4 },
  unscannedMult: 0.12
};
export const ZOOMS = [1.0, 2.5, 5.0];

export const REAPER = {
  start: { x: 20, z: -100 },
  orbitRadius: 22,
  orbitRate: 0.72,
  transitSpeed: 54,     // ~11s to cross the 600-unit AO (was 37 on the 400-unit map)
  climbRate: 7,
  waypointSpacing: 12,
  waypointArrive: 4
};

// Altitude bands (Phase 2). Lower = sharper captures but a smaller sensor
// footprint and far more audible/visible to civilians on the ground.
// `sensorRadius` is horizontal (x/z) distance.
export const ALTITUDES = [
  { id: 'LOW', y: 30, sensorRadius: 58, exposureMult: 1.7, captureMult: 1.25 },
  { id: 'MED', y: 42, sensorRadius: 70, exposureMult: 1.0, captureMult: 1.0 },
  { id: 'HIGH', y: 56, sensorRadius: 74, exposureMult: 0.4, captureMult: 0.75 }
];
export const DEFAULT_ALT_IDX = 1;

export const POD = {
  mountDrop: 1.5,       // belly gimbal sits this far below the airframe
  fovAt1x: 30,          // vertical FOV (deg) at 1.0x; divided by zoom
  slewRate: 8,          // gimbal servo response (1/s); lag ≈ target angular rate / slewRate
  cursorReach: 0.6,     // mouse at screen edge offsets gimbal by this × half-FOV
  lockGate: 0.25,       // point-lock when target error < this × half-FOV
  videoHoldSeconds: 1.4,
  shortClickSeconds: 0.35,
  aoExitTolerance: 1.06,
  maxCaptures: 8,
  advanceDelay: 1.0,    // s pause so the result is seen first
  advanceCueSecs: 1.4,  // 'NEXT UNKNOWN →' cue
  noUnknownSecs: 1.8    // 'NO UNKNOWNS IN VIEW' hint
};

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
export const LURE = {
  attractRadius: 62,        // horizontal pull range of the P3 beacon
  hoverAlt: 12,             // hover height above terrain while coaxing a landing
  hoverRadius: 4,
  energyMax: 100,
  energyDrainPerSec: 4,
  energyRegenPerSec: 3,
  landingPts: 200,
  recoverBonus: 400,
  approachSpeedMult: 0.7,   // lured craft fly in at this × tier speed
  // Chance per second a contact in range is drawn in (crimson can't be lured)
  captureRate: { passive: 0.6, evasive: 0.25, prismatic: 0.35, crimson: 0 },
  // Seconds of hovering before the craft settles and lands intact
  landTime: { passive: 8, evasive: 12, prismatic: 15, crimson: Infinity },
  // After a landed craft lifts off it climbs out slowly, then flies on (immune to lures)
  climboutTime: 9,
  climboutSpeedMult: 0.4,
  climboutVy: 3
};

export const CANNON = {
  range: 100,               // horizontal engagement range
  arcHalfDeg: 16,           // half-width of the firing cone
  traverseDegPerSec: 10,
  dwell: 1.0,               // seconds a target must stay in the cone before firing
  cooldown: 4.5,
  hitChance: { passive: 0.85, evasive: 0.5, prismatic: 0.4, crimson: 0.6 },
  noiseExposure: 2.5,       // witness-seconds added per shot to a zone the cannon sits in
  viewRadiusMult: 1.8       // a shootdown within town radius × this is "in view of a town"
};

export const CASE = {
  fileBonus: 20000,
  abducteeBonus: 4000,
  highlightChainMin: 2,
  abductionRange: 16,
  abductionCharge: 2.2,
  abductionCooldown: 20,
  townAbductRadius: 24
};

export const FALL = {
  gravity: 6,               // units / s²
  drag: 0.6                 // horizontal velocity decay per second
};

export const TEAM = {
  roadSpeed: 13.2,
  offroadSpeed: 5.1,
  fordSpeedMult: 0.35,      // crossing the river channel off-road
  onRoadDist: 2.5,          // within this of a road = driving on it
  arriveDist: 3,
  exposureWeight: 2.2,      // ground team in a town is far more noticeable than the drone
  routePenalty: 12,         // auto-router cost multiplier inside sighting radii (being filmed is expensive)
  crimsonThreatRange: 14,   // crimson contact this close suppresses securing
  autoRadius: 105
};

export const RETRIEVAL = {
  intactBase: 1200,         // × class multiplier, on exfil to staging
  wreckBase: 500,
  identifiedMult: 1.65,     // identified recoveries pay more
  secureTime: { intact: 16.7, wreck: 11.7 },
  intactLiftoff: 60         // an unsecured landed craft leaves after this long
};

// Scheduled aggressive crimsons (terror runs on towns / highways)
export const CRIMSON = {
  // mission index -> fractions of SHIFT.realDuration when a crimson arrives
  // regions' AO branch (uaps.js updateCrimsonSchedule) does, so S1's clearing removed their Night 2–4 arrivals.
  schedule: { 1: [0.35], 2: [0.30], 3: [0.22, 0.62], 4: [], 5: [], 6: [] },
  timeJitter: 0.03,
  circleRadius: 38,
  circleRate: 0.38,         // rad/s around the town
  accel: 36,
  strafeEvery: [14, 22],
  strafeMax: 6,
  huntRange: 120,
  baitRange: 90,            // Reaper this close pulls it off the town
  lureBaitRange: 70,        // active lure this close pulls it off the town
  baitResume: [12, 18]      // seconds with the bait far away before resuming
};

export const UAP_WITNESS = {
  radiusMult: 1.5,          // a hovering/landing craft is visible beyond the zone radius
  weight: 0.5
};

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
export const SCAN = {
  hold: 2.0,                // targeted scan (closest contact)
  passiveHold: 3.5,         // auto-ident inside the sensor radius
  rangeMult: 0.85,          // × current sensor radius
  unscannedMult: 0.12,      // capture points if the contact is still UNKNOWN
  identBase: 280,           // identification bonus × class.mult (photo not required)
  irNightMult: 1.3,
  nightFromMin: 19 * 60,    // clock minutes of day: night = [from, 24:00) ∪ [00:00, to)
  nightToMin: 6 * 60,
  paintChance: { 0: 0, 1: 0.25, 2: 0.18, 3: 0.14, 4: 0.14, 5: 0.12, 6: 0.12, 7: 0.12, 8: 0.12, 9: 0.12, 10: 0.12 }
};

export const PAINT = {
  grace: 2.0,               // seconds after "CONTACT PAINTED — HOSTILE" before it hunts
  harassDps: 5,
  harassRange: 34,
  harassPass: 14,           // hull damage per close pass (Nevada)
  warnRange: 90,            // WARNING: OBJECT APPROACHING DRONE
  pursueRange: 140
};

export const SUPPLY = {
  // night index -> no-questions-asked allotment (Nevada only)
  // MQ-1/ARV are free, roadblock/disinfo are cash): N1 0, N2 0 (MQ-1 only), N3 team 4, N4 +cannon 8, N5 +lure 11,
  // N6 11 (roadblock is cash), N7 +jammer 15. Was 8, 14, 22, 28, 34, 38, 44. Nights 8-11 unchanged.
  budget: { 0: 0, 1: 0, 2: 4, 3: 8, 4: 11, 5: 11, 6: 15, 7: 48, 8: 52, 9: 56, 10: 60 },
  frugalBudget: { 0: 8, 1: 14, 2: 22, 3: 28, 4: 34, 5: 38, 6: 44 },
  cap:    { 0: 16, 1: 26, 2: 38, 3: 44, 4: 52, 5: 58, 6: 66, 7: 72, 8: 78, 9: 84, 10: 90 }, // hard max, including overdraft
  frugalShare: 0.25,
  frugalPer: 40,
  buyCost: 250000, buyPack: 2, buyMax: 10,
  odSmallFrac: 0.25,        // first ~25% of the overdraft zone: contained leak
  odMediumFrac: 0.65,       // up to ~65%: viral thread
  whistleSmallPer: 20,      // tiny (often near-zero) contained-leak penalty
  whistleMediumPer: 120,    // moderate viral-thread penalty
  whistleLargePer: 220,     // full whistleblower / Daily Post penalty
  liveSurcharge: 1,         // extra cost to (re)place during LIVE
  clusterRange: 28,         // assets this close share heat and lose effectiveness
  clusterEff: 0.72,
  clusterHeat: 1.45,
  standingNearTown: 22,     // horizontal distance that counts as "near a town"
  standingNearRoad: 14,
  standingHeatPerSec: 0.21,
  crimsonAoE: 32,           // a crimson strike/abduct in this radius hits the whole cluster
  refundLive: 0.5           // pick-up refund during LIVE (full refund in PRE_SHIFT)
};

export const ASSET = {
  cannon:    { cost: 4, heat: 0.8, live: false, unique: false, max: 5, ammo: 10, auto: true },
  lure:      { cost: 3, heat: 0.6, live: false, unique: false, max: 3 },
  team:      { cost: 4, heat: 0.9, live: false, unique: false, max: 3 },
  jammer:    { cost: 4, heat: 0.5, live: false, unique: false, max: 3, radius: 46, cooldown: 40 },
  sam:       { cost: 6, heat: 0.7, live: false, unique: false, max: 1, radius: 125, reload: 16, flight: 2.4 },
  radar:     { cost: 5, heat: 0.6, live: false, unique: false, max: 3, radius: 125, identHold: 2.5, hp: 3 },
  // Mid-shift deployables
  roadblock: { cash: 1500, cost: 2, heat: 0.3, live: true,  unique: false, max: 4, snap: 16, cutRadius: 16 },
  disinfo:   { cash: 3000, cost: 3, heat: 0,   live: true,  unique: false, max: 2, snap: 40, pad: 10 },
  arv:       { cost: 0, heat: 0,   live: true,  unique: false, max: 1 }
};

export const ARV = {
  hullsPerArv: 3, hullIntact: 2, hullWreck: 1, crimsonHulls: true, maxPerShift: 2, speed: 38, alt: 34, patrolRadius: 42, patrolRate: 0.5,
  scanRadius: 60, identHold: 2.2, engageRange: 62, fireEvery: 3.2, hitChance: 0.7,
  missionPatrolRadius: 80, missionScanRadius: 95,
  huntSpeed: 64, hp: 100, hostileDps: 28, hostileRange: 12, kickback: 3000,
  salvageIntact: 900, salvageWreck: 400,
  cls: { id: 'arv', name: 'ARV', mult: 2.0, size: 3.0 }
};
// radiusFrac x jammer ring offline for `seconds` (lure, teams, drones, ARVs unaffected).
export const JAMMER_SELF_EMP = { radiusFrac: 0.7, seconds: 4 };
export const RADAR = { cueDwellMult: 0.5, cueSamReloadMult: 0.75, hitRange: 16, hitEvery: 1.5,
  singleCooldown: 6 };
export const DISINFO = {
  levels: [{ pen: 150, mult: 0.3 }, { pen: 250, mult: 0.15 }, { pen: 400, offline: 30 }],
  escalateWindow: 45, crashPenalty: 6000, abductPenalty: 300,
  fieldRadius: 60
};
// of a road; a roadblock within coverRoadblock (or a disinfo squad) covers it; crimson attacks every attackEvery s.
export const EVENT = { heatPerSec: 0.24, graceSec: 10, roadMult: 2, roadRange: 40, coverRoadblock: 60, attackEvery: 9 };
export const ZIP = { approach: 0.55, exit: 1.1, exitDist: 125, graceAfter: 2.0, ejectAt: 0.6, passOffset: 3.5 };
export const FOLLOW = { offset: 18, trailAngle: 45, pickPx: 26, speedMult: 1.05, gain: 0.7, response: 2.2 };
export const AIRSPACE = {
  jammerHitChance: 0.35,
  // the SAM->UFO line of fire (within iffLineWidth, between them): 1.5%. M6 chance x iffErrM6Mult.
  iffErrNearUfo: 0.12, iffErrLineOfFire: 0.015, iffNearUfo: 40, iffLineWidth: 15, iffErrM6Mult: 1,
  shootdownPenalty: 2500, shootdownHeat: 15, settlementBase: 4000,
  mitigateTeam: 0.4, mitigateDisinfo: 0.25, mitigateRoadblock: 0.15, mitigateMax: 0.8,
  teamSecureRadius: 25, roadblockRadius: 80,
  citySightingPerSec: 0.004, citySightingMinNight: 1,
  driveByEvery: [92, 158], driveByMinNight: 5,
  driveByViralIn: 12,
  witnessChance: 0.3, witnessPenalty: 150, witnessHeat: 3,
  blackoutCost: 4000, blackoutDuration: 20, blackoutCooldown: 60,
  // ~2.5x the fastest UFO tier (crimson 24), count/spawn rate loosely tied to how many craft are up.
  traffic: {
    speed: 60, speedJitter: 0.06,
    maxQuiet: 1, maxBusy: 3,          // concurrent jets with 0 craft up / with busyAt+ craft up
    busyAt: 4,                        // active craft count that counts as "busy"
    gapQuiet: [30, 50], gapBusy: [10, 17],
    requiredBonus: 1                  // Mission 3 (airlinersRequired): +1 jet allowed
  },
  planeSpotRadius: 45, planeSpotChance: 0.22,   // plane passes near a flying craft
  planeLandRadius: 100, planeLandChance: 0.4    // plane passes over a landed craft
};

// payoff cost and heat on ignore; everything else a crash produces is nonsense flavor (no heat/penalty).
export const SOCIAL_HEAT = {
  roadNear: 20,             // within this of any road = roadside (homestead radius x townEdgeMult too)
  townEdgeMult: 1.6,        // outside a town radius but within radius x this = town edge
  payable: { open: [0, 0], roadside: [1, 1], edge: [2, 3], town: [4, 5] }, // [min, max] payable crash posts
  heatMult: { open: 0, roadside: 0.8, edge: 1, town: 1.5 },               // x crashHeatMult on payable posts
  nonsense: { open: [2, 3], roadside: [2, 3], edge: [3, 4], town: [3, 4] }, // flavor nonsense posts per crash
  // Landings: chance the landing makes a real (payable) post; otherwise a nonsense flavor post.
  landingPostChance: { open: 0.15, roadside: 0.85, edge: 1, town: 1 },
  // Landed craft near a traffic road builds witness-seconds on that road (exposure.js).
  landedRoadGain: 0.55,     // base gain / s inside roadNear x 1.5
  landedCarBonus: 0.5       // +50% per car within 40 units
};
export const STALKER = { orbit: 55, speed: 20, passSpeed: 34, passRange: 6, passEvery: [16, 24], damage: 6, hullFloor: 30, passTimeout: 8 };
// passEvery = real seconds between passes by the pack (one member at a time); passDamage = GH hull per
// pass; predDamage = MQ-1 hull per pass (it RTBs when that runs out); emp* = asset knock-out (range in
// world units, empTime / empRearm in real seconds); speed / passSpeed = cruise / pass speed.
export const PACK = { formation: 14, passEvery: [9, 14], passDamage: 12, predDamage: 25, empRange: 24, empTime: 8, empRearm: 10, speed: 22, passSpeed: 36, orbit: 38, passRange: 6, passTimeout: 8, empSweep: 90,
  assetPassDisable: 10, assetHitsToKill: 3 };
export const JUKE = { enabled: true, every: [5, 10], dur: [0.9, 1.5], dist: [9, 16] };
export const CHAIN = { step: 0.5, maxMult: 2.5, fullBonus: 1500 };

export const KILL = {
  base: 500,
  crimson: 3200,
  identifiedBonus: 900
};

export const HELO = {
  delay: 28,
  speed: 55,
  alt: 22,
  wipePenalty: 2500
};

export const WAVE = {
  // Nevada night index -> waves { at: fraction of SHIFT.realDuration, count }
  schedule: {
    0: [],
    1: [],
    // live; it was never reached before (the gift night overrode it). Cleared to keep that night a stub.
    2: [],
    3: [],
    4: [], 5: [], 6: [],
    7: [], 8: [], 9: [], 10: []
  },
  timeJitter: 0.10
};

export const FAIL = {
  abductionCap: { 0: 2, 1: 3, 2: 3, 3: 4, 4: 4, 5: 4, 6: 5, 7: 5, 8: 5, 9: 5, 10: 6 },
  reasonHeat: 'PROGRAM EXPOSED — the feed went nuclear and the cover is blown.',
  reasonAbduct: 'PROGRAM EXPOSED — too many civilians vanished off the roads tonight.'
};

// ---------------------------------------------------------------------------
// Level config (mutable). Filled by src/maps/runtime.js from the active map.
// Do not treat LEVEL as a frozen constant; region switches overwrite arrays.
// ---------------------------------------------------------------------------
export const LEVEL = {
  name: '',
  superHighways: [],
  roads: [],
  populatedZones: [],
  specialZones: [],
  lakes: [],
  landmarks: [],
  feedChannel: 'CIVNET',
  biome: null,
  river: null,
  terrain: null,
  trafficMax: 8
};

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
export const EXPOSURE = {
  // Witness-seconds needed in one zone before someone posts.
  postThreshold: 6,
  // Exposure bleeds off when the Reaper leaves a zone.
  decayPerSec: 0.6,
  // A second threshold crossing in the same zone within this window escalates
  // from an X post to an Instagram video (someone started filming).
  escalationWindow: 30,
  // Reaper within this horizontal distance of a main street = busier crowd.
  mainStreetWidth: 8,

  xPost: { basePenalty: 150, heat: 14 },
  igPost: { basePenalty: 400, heat: 26 },

  heatMax: 100,
  heatDecayPerSec: 0.5,
  heatDecayDelay: 4, // seconds clear of all witnesses before heat cools

  // Each vehicle on a traffic road carries a small moving sighting radius.
  vehicle: { radius: 8, weight: 0.3, speedMin: 16, speedJitter: 9, maxCount: 7 }
};

// Civilian activity curve over the shift (sim hour offset from 21:00 -> 0..8).
// Scales every sighting radius and the volume of highway traffic.
export const ACTIVITY_CURVE = [
  { h: 0, v: 1.0 },   // 21:00 evening, everyone up
  { h: 2, v: 0.85 },  // 23:00
  { h: 4, v: 0.55 },  // 01:00
  { h: 6, v: 0.4 },   // 03:00 dead of night
  { h: 7, v: 0.55 },  // 04:00 early risers
  { h: 8, v: 0.75 }   // 05:00
];

export const LOGI = { resupply: 20, rtbSpeed: 60, arriveDist: 5, padAlt: 3 };
export const GH = { battery: 100, drainPerSec: 0, photoCost: 5, videoCost: 9, lowAt: 0.01, passiveHold: 15, offload: 20 };
export const PRED = {
  missiles: 2, speed: 46, alt: 38, orbitRadius: 18, orbitRate: 0.8, followOffset: 14,
  range: 150, missileSpeed: 110, hitChance: 0.85, crimsonHitChance: 0.75, meshScale: 1,
  startOffset: { x: 40, z: -60 }, rearm: 20
};
export const HULL_LIFT = { speed: 48, alt: 26, loadTime: 3 };
export const MONEY = { perPoint: 100, bankKey: 'nightShift.bankroll.v1', creditLine: 250 };

export const PAYOFF = { window: 25, costMult: 4.2, flavorCost: 15, minCost: 140, viralHeat: 1.0, heatRefund: 0.5,
  viralOfPayoff: 1.5, viralFloor: 1.1 };
export function viralRatio(ofPayoff = PAYOFF.viralOfPayoff) {
  return Math.max(PAYOFF.viralFloor || 1.1, ofPayoff || 1.5);
}
export const SPIN_STEP = 0.88;
export const LOSE_MISSION_IF_BANK_NEGATIVE = true;
// Pre-shift assets = their supply cost x $125,000 (SUPPLY.buyCost / buyPack). Placeholders: gh (= the old
// per-mission droneLossCost $120,000), mq1 (cannot be destroyed yet), arv (= ARV kickback scale).
export const LOST_GEAR_COST = {
  gh: 120000,     // Global Hawk replacement from the DUMB (missions with an air base)
  mq1: 400000,    // placeholder; the MQ-1 is forced home, never shot down
  cannon: 500000, // 4 supply
  sam: 750000,    // 6 supply
  jammer: 500000, // 4 supply
  radar: 625000,  // 5 supply
  arv: 300000,    // placeholder (built from hulls, no price)
  team: 500000    // 4 supply; on top of the existing TEAM LOST penalty
};
