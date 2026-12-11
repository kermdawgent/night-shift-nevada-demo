// Campaign nights, air-base layout, Reaper-loss rules, and the
// continental overworld scaffold. Pure data + helpers: no Three.js, no DOM.

import { MAPS, getActiveMap } from './maps/runtime.js';


export const AIR_BASE = {
  id: 'healy',
  name: 'CAMP HEALY',
  x: -210,
  z: 240,
  heading: 0.15,    // runway yaw (radians), roughly along Healy Rd
  runway: 40        // length in world units
};

export const CRASH = {
  crimsonCollide: 5,       // true 3D range: crimson rams or "shoots down"
  prismaticCollide: 3.5,   // erratic prismatic mid-air collision
  shotRange: 10,           // crimson inside this can fire a downing pulse
  shotCharge: 2.2,         // seconds of close pursuit before the shot
  scorePenalty: 800,
  heatSpike: 32,
  respawnDelay: 12,
  postBurst: 3             // civilian posts immediately after a Reaper wreck
};

export const NIGHTS = MAPS.nevada.missions;

export function currentMissions() {
  return getActiveMap()?.missions || NIGHTS;
}

export function assetUnlockNight(kind) {
  const i = NIGHTS.findIndex(n => (n.unlock || []).includes(kind));
  return i >= 0 ? i + 1 : NIGHTS.length;
}
export function arvUnlockNight() {
  return assetUnlockNight('arv');
}

export const nightAt = i => {
  const nights = currentMissions();
  return nights[Math.max(0, Math.min(nights.length - 1, i | 0))];
};

export function applyRegionCampaign(id) {
  const map = (id && MAPS[id]) || getActiveMap();
  if (map?.airBase) Object.assign(AIR_BASE, map.airBase);
  return map;
}


export function assetUnlocked(night, name) {
  return night.unlock.includes(name);
}


// ---------------------------------------------------------------------------
// Overworld theater: west-to-east region nodes. Playable maps: Nevada
// (Mercury), New Mexico (T or C), Colorado (San Luis), Oklahoma (Fort Sill),
// Michigan (Mackinaw), Indiana (Crane), Ohio (Dayton). Utah is an optional
// teaser spur, not on the unlock chain. Other nodes remain teasers.
// ---------------------------------------------------------------------------
export const START_REGION = 'nevada';

export const REGIONS = [
  {
    id: 'california',
    name: 'California',
    short: 'CA',
    title: 'AO-CALIFORNIA — PALMDALE',
    teaser: 'Palmdale approaches stay a western teaser for now. CEDAR listening posts report anomalous signatures along the high-desert transit routes.',
    playable: false,
    map: null,
    missions: [],
    // Approximate CONUS placement in 0..1000 x 0..620 theater space
    x: 108, y: 318
  },
  {
    id: 'nevada',
    name: 'Nevada',
    short: 'NV',
    title: 'AO-NEVADA — MERCURY',
    teaser: 'The Nevada Wave: eleven nights of a UFO flap over the Mercury sector. Secure Camp Healy, watch US-95 through Indian Springs, and monitor the Super Highways for unsanctioned Pinyon Systems cargo.',
    briefing: 'Welcome to the Program. Your tasking is to provide clandestine overwatch of Indian Springs, just south of the Nevada Test Range. You are managing Program assets while keeping operations outside of populated areas. Any suspicious activity by us or them will blow our cover; security of these operations is absolutely critical.',
    playable: true,
    map: 'nevada',
    missions: 'MAP',
    x: 172, y: 259
  },
  {
    id: 'newmexico',
    name: 'New Mexico',
    short: 'NM',
    title: 'AO-NEW MEXICO — T OR C',
    teaser: 'Truth or Consequences sits on I-25 along the Rio Grande. White Sands is a weapons-free box; civilians on the interstate are still heat. Range Aux-3 is online.',
    briefing: 'Work the valley without lighting up I-25. Pull contacts east onto White Sands Missile Range, where engagement is cleared, and keep T or C, Williamsburg, and Hatch off the feed.',
    playable: true,
    map: 'newmexico',
    missions: 'MAP',
    x: 341, y: 371
  },
  {
    id: 'utah',
    name: 'Utah',
    short: 'UT',
    title: 'AO-UTAH — SALT GRID',
    teaser: 'Salt-grid package is still pending. The main line now runs from the Rio Grande valley up to San Luis; this dossier stays optional until the user assigns an anchor.',
    playable: false,
    map: null,
    missions: [],
    x: 253, y: 263
  },
  {
    id: 'colorado',
    name: 'Colorado',
    short: 'CO',
    title: 'AO-COLORADO — SAN LUIS',
    teaser: 'The San Luis Valley is high, wide, and walled in by the Sangre de Cristos. Thin air, ridge shadows, and a lot of empty floor between Alamosa and the dunes.',
    briefing: 'Work the valley without lighting up Alamosa or US-160. Contacts will hide behind Blanca and the Sangre wall — the FLIR will not see through a mountain, and the Reaper climbs slowly in this air.',
    playable: true,
    map: 'colorado',
    missions: 'MAP',
    x: 351, y: 270
  },
  {
    id: 'oklahoma',
    name: 'Oklahoma',
    short: 'OK',
    title: 'AO-OKLAHOMA — FORT SILL',
    teaser: 'Lawton sits on the south edge of the post. The West Range is a weapons-free box; scheduled artillery fire will mask a cannon shot if you wait for the window.',
    briefing: 'Keep the fight on the West and Quanah ranges. Lawton and I-44 are heat. When the console reads RANGE HOT, artillery thunder will cover a cannon shot on the ranges.',
    playable: true,
    map: 'oklahoma',
    missions: 'MAP',
    x: 479, y: 345
  },
  {
    id: 'michigan',
    name: 'Michigan',
    short: 'MI',
    title: 'AO-MICHIGAN — MACKINAW',
    teaser: 'The Straits of Mackinac is a tight water corridor under the Mackinac Bridge. Contacts have been dipping into the lakes; ice fog will blind the pod when it rolls in.',
    briefing: 'Work the water, not the towns. I-75 and the ferries are heat. USOs dive under the lakes, and scheduled ice fog hides anything over the straits. Pellston is your divert.',
    playable: true,
    map: 'michigan',
    missions: 'MAP',
    x: 675, y: 168
  },
  {
    id: 'indiana',
    name: 'Indiana',
    short: 'IN',
    title: 'AO-INDIANA — CRANE',
    teaser: 'NSWC Crane is a forested inland navy depot ringed by farm grids. The EW range will jam your sensors; radar-test beacons pull contacts into the fence.',
    briefing: 'Keep the fight inside the depot. Bedford and US-231 are heat. EW jam zones collapse the pod if you fly into them — work the fence and let the beacons do the pulling.',
    playable: true,
    map: 'indiana',
    missions: 'MAP',
    x: 654, y: 250
  },
  {
    id: 'ohio',
    name: 'Ohio',
    short: 'OH',
    title: 'AO-OHIO — DAYTON',
    teaser: 'Dayton is the first real metro on the line: highrises, two interstates, and heat in every suburb. Wright-Patterson is the only quiet box, and Hangar 18 is already a local myth.',
    briefing: 'Stay off downtown and the interstates. Pull contacts onto the Wright-Patt flightline — the only safe divert and the only cleared engage box in a metro that never really goes dark.',
    playable: true,
    map: 'ohio',
    missions: 'MAP',
    x: 708, y: 244
  },
  {
    id: 'dc',
    name: 'Washington DC',
    short: 'DC',
    title: 'AO-DC — CAPITAL SCREEN',
    teaser: 'DC proper is a hard mission: dense urban, P-56 and the FRZ, airliners on the Potomac. CEDAR says the flap is back, and N. Calder wants a read on unexplained loiter over the capital.',
    briefing: 'Stay out of P-56 and the FRZ. Do not loiter over the Mall or Reagan National, and watch the airliner corridor on the Potomac. Joint Base Andrews is your only launch and divert, outside the ring.',
    playable: true,
    map: 'dc',
    missions: 'MAP',
    x: 800, y: 272
  },
  {
    id: 'northcarolina',
    name: 'North Carolina',
    short: 'NC',
    title: 'AO-NORTH CAROLINA — HICKORY',
    teaser: 'Hickory sits against the Blue Ridge. Mountain corridors are masking low-level hops inland, and the Brown Mountain Lights are drawing eyes the wrong way.',
    briefing: 'Work the valley and keep Hickory and I-40 dark. Real contacts hide in the western ridges. The Brown Mountain Lights are decoys worth nothing, so do not waste the pod or the gun on them.',
    playable: true,
    map: 'northcarolina',
    missions: 'MAP',
    x: 763, y: 345
  },
  {
    id: 'tennessee',
    name: 'Tennessee',
    short: 'TN',
    title: 'AO-TENNESSEE — OAK RIDGE',
    teaser: 'Oak Ridge and the surrounding ridges provide natural radar shadows. Joint Range Affairs has flagged three unauthorized access points in the mountains.',
    playable: true,
    map: 'tennessee',
    missions: [],
    x: 651, y: 338
  },
  {
    id: 'alabama',
    name: 'Alabama',
    short: 'AL',
    title: 'AO-ALABAMA — HUNTSVILLE',
    teaser: 'Huntsville transit networks show heavy encryption. Monitor the arsenal corridors for components matching the Calder specifications.',
    playable: true,
    map: 'alabama',
    missions: [],
    x: 646, y: 407
  },
  {
    id: 'florida',
    name: 'Florida',
    short: 'FL',
    title: 'AO-FLORIDA — JACKSONVILLE',
    teaser: 'Jacksonville and the littoral approaches report persistent airspace violations. Intercept telemetry from unidentified craft breaching the atmosphere.',
    playable: true,
    map: 'florida',
    missions: [],
    x: 727, y: 511
  },
  {
    id: 'ocean',
    name: 'The Shelf',
    short: 'OCEAN',
    title: 'AO-SHELF — MOTHERSHIP',
    teaser: "COMING SOON. Jacksonville staging ends here: the mothership file is sealed, CEDAR holds the Shelf. Deep-water ISR deploys only after the continental chain is complete.",
    playable: false,
    map: null,
    missions: [],
    final: true,
    x: 817, y: 528
  }
];

export const THEATER = {
  title: 'CEDAR THEATER COMMAND: CONTINENTAL OPERATIONS',
  classification: 'CLASSIFIED // ORCON // CEDAR EYES ONLY'
};

export const regionById = id => REGIONS.find(r => r.id === id) || REGIONS.find(r => r.id === START_REGION);

export function regionMissions(region) {
  const r = typeof region === 'string' ? regionById(region) : region;
  if (!r) return [];
  if (MAPS[r.id]) return MAPS[r.id].missions || [];
  if (r.missions === 'NIGHTS' || r.missions === 'MAP') return NIGHTS;
  return r.missions || [];
}

/** Eastward unlock chain after the starting desert AO (Nevada). California stays a western teaser. */
export const UNLOCK_CHAIN = [
  'nevada', 'newmexico', 'colorado', 'oklahoma',
  'michigan', 'indiana', 'ohio', 'dc', 'northcarolina',
  'tennessee', 'alabama', 'florida', 'ocean'
];

/** Midpoints so long hops (Oklahoma → Michigan) stay clear of other nodes. */
export const ROUTE_VIA = {
  oklahoma: [{ x: 532, y: 205 }]
};

/** Visual-only spurs, not on the unlock chain. California west of Nevada; Utah hangs west of Colorado as a skippable teaser. */
export const ROUTE_SPURS = [
  { from: 'nevada', to: 'california' },
  { from: 'colorado', to: 'utah' }
];

export const REGION_IDS = new Set(REGIONS.map(r => r.id));

/** Load-time cleanup for nightshift.prefs.v1 region lists. */
export function migrateRegionsUnlocked(ids) {
  const out = [];
  for (const id of ids || []) {
    if (REGION_IDS.has(id) && !out.includes(id)) out.push(id);
  }
  if (!out.includes('nevada')) out.unshift('nevada');
  // The first hop is now New Mexico; grant it so that progress is not lost.
  if (out.includes('utah') && !out.includes('newmexico')) {
    const i = out.indexOf('utah');
    out.splice(i, 0, 'newmexico');
  }
  // NM unlocked Utah. The main line now skips Utah and goes to Colorado.
  if ((out.includes('utah') || out.includes('newmexico') && out.includes('utah')) && !out.includes('colorado')) {
    const i = out.indexOf('newmexico');
    const at = i >= 0 ? i + 1 : out.length;
    if (!out.includes('colorado')) out.splice(at, 0, 'colorado');
  }
  // Utah is granted as an optional teaser once Colorado is on the list.
  if (out.includes('colorado') && !out.includes('utah')) out.push('utah');
  return out;
}

export function nextRegionInChain(id) {
  const i = UNLOCK_CHAIN.indexOf(id);
  return i >= 0 && i < UNLOCK_CHAIN.length - 1 ? UNLOCK_CHAIN[i + 1] : null;
}
