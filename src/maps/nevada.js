// Data-driven map: Mercury / Nevada Test Site area (AO-NEVADA — MERCURY).

import { applyRoadSmoothing } from '../roadSmooth.js';

export const nevada = {
  id: 'nevada',
  feedChannel: 'CIVNET-NV-95',
  campaign: { name: 'THE NEVADA WAVE', days: 11 },
  reaperStart: { x: 20, z: -100 },
  biome: {
    terrainLow: 0x1a1c18,
    terrainMid: 0x2a2722,
    terrainHigh: 0x3d3b33,
    river: 0x0d2430,
    riverMap: 0x1e4a5c,
    fog: 0x04080c,
    background: 0x03060a
  },
  terrain: { recipe: 'nevada-basin' },
  river: { id: 'amargosa', width: 9, carveWidth: 18, carve: -4.5 },
  lakes: [],
  airCorridors: [
    { id: 'AIR-J92', airliner: true, y: 80, speed: 30, points: [{ x: 300, z: 270 }, { x: 60, z: 120 }, { x: -120, z: -10 }, { x: -300, z: -140 }] },
    { id: 'AIR-V105', airliner: true, y: 84, speed: 28, points: [{ x: -300, z: 175 }, { x: -60, z: 205 }, { x: 140, z: 175 }, { x: 300, z: 150 }] },
    { id: 'AIR-Q11', airliner: true, y: 88, speed: 32, points: [{ x: -300, z: -285 }, { x: 0, z: -270 }, { x: 300, z: -290 }] }
  ],
  specialZones: [],
  landmarks: [],
  dumb: { id: 'groom-portal', name: 'DUMB', label: 'GROOM PORTAL', x: -70, z: 150 },
  airBase: {
    id: 'healy',
    name: 'CAMP HEALY',
    x: -210,
    z: 240,
    heading: 0.15,
    runway: 40
  },
  level: {
    name: 'AO-NEVADA — MERCURY',
    superHighways: [
      { id: 'SH-A', p0: { x: -300, y: 50, z: -195 }, c: { x: 0, y: 40, z: -90 }, p1: { x: 300, y: 55, z: -255 } },
      { id: 'SH-B', p0: { x: -180, y: 35, z: 300 }, c: { x: 30, y: 48, z: 0 }, p1: { x: 165, y: 60, z: -300 } },
      { id: 'SH-C', p0: { x: -300, y: 48, z: 200 }, c: { x: -20, y: 44, z: 250 }, p1: { x: 300, y: 56, z: 140 } }
    ],
    roads: [
      {
        id: 'US-95', label: 'US-95', traffic: true, lamps: true, width: 1.6,
        points: [
          { x: -300, z: -220 }, { x: -200, z: -150 }, { x: -120, z: -90 },
          { x: -70, z: -20 }, { x: 0, z: 40 }, { x: 80, z: 110 },
          { x: 140, z: 200 }, { x: 220, z: 260 }, { x: 260, z: 300 }
        ]
      },
      {
        id: 'NV-160', label: 'NV-160', traffic: true, lamps: true, width: 1.6,
        points: [
          { x: -300, z: 40 }, { x: -200, z: 20 }, { x: -130, z: 5 },
          { x: -70, z: -20 }, { x: 10, z: -45 }, { x: 90, z: -60 },
          { x: 130, z: -75 }, { x: 200, z: -90 }, { x: 300, z: -110 }
        ]
      },
      {
        id: 'NV-373', label: 'NV-373', traffic: true, lamps: true, width: 1.5,
        points: [
          { x: 240, z: -300 }, { x: 230, z: -120 }, { x: 220, z: 40 },
          { x: 210, z: 180 }, { x: 200, z: 300 }
        ]
      },
      {
        id: 'RANCH-RD', label: 'RANCH RD', traffic: false, width: 1.0, surface: 'dirt',
        points: [{ x: 130, z: -75 }, { x: 150, z: -140 }, { x: 165, z: -200 }, { x: 180, z: -300 }]
      },
      {
        id: 'MERCURY-HWY', label: 'MERCURY HWY', traffic: false, width: 1.0,
        points: [{ x: -200, z: -150 }, { x: -207, z: -190 }, { x: -210, z: -210 }, { x: -213, z: -230 }, { x: -300, z: -260 }]
      },
      {
        id: 'HEALY-RD', label: 'HEALY RD', traffic: false, width: 1.1,
        points: [{ x: -300, z: 250 }, { x: -210, z: 240 }, { x: -80, z: 200 }, { x: 0, z: 140 }, { x: 80, z: 110 }]
      },
      {
        id: 'SOLACE-RD', label: 'COLD CREEK RD', traffic: false, width: 0.9, surface: 'dirt',
        points: [{ x: -200, z: 20 }, { x: -250, z: 80 }]
      },
      {
        id: 'BITTERBRUSH-RD', label: 'SPECTER RD', traffic: false, width: 0.9, surface: 'dirt',
        points: [{ x: 80, z: 110 }, { x: 50, z: 180 }, { x: 50, z: 250 }]
      },
      {
        id: 'TWOTRACK-RD', label: 'POINT OF ROCKS', traffic: false, width: 0.9, surface: 'dirt',
        points: [{ x: 230, z: -120 }, { x: 250, z: -230 }]
      },
      {
        id: 'KESSLER-RD', label: 'CRYSTAL RD', traffic: false, width: 0.9, surface: 'dirt',
        points: [{ x: 10, z: -45 }, { x: 60, z: -135 }]
      }
    ],
    populatedZones: [
      {
        id: 'indiansprings', name: 'INDIAN SPRINGS', kind: 'town', pop: 2400,
        x: -70, z: -20, radius: 34, weight: 1.0, blocks: 46, highrise: true,
        skyline: { high: 8, mid: 6 },
        mainStreet: { roadId: 'NV-160', from: { x: -95, z: -9.6 }, to: { x: -45, z: -27.8 } }
      },
      {
        id: 'amargosa', name: 'AMARGOSA VALLEY', kind: 'town', pop: 1100,
        x: 130, z: -75, radius: 27, weight: 0.8, blocks: 28, highrise: true,
        skyline: { high: 5, mid: 3 },
        mainStreet: { roadId: 'NV-160', from: { x: 110, z: -67.5 }, to: { x: 150, z: -77.9 } }
      },
      {
        id: 'mercury', name: 'MERCURY', kind: 'town', pop: 780,
        x: -210, z: -210, radius: 24, weight: 0.7, blocks: 22,
        mainStreet: { roadId: 'MERCURY-HWY', from: { x: -207, z: -190 }, to: { x: -213, z: -230 } }
      },
      {
        id: 'beatty', name: 'BEATTY', kind: 'town', pop: 1600,
        x: 210, z: 180, radius: 30, weight: 0.85, blocks: 32, highrise: true,
        skyline: { high: 6, mid: 4 },
        mainStreet: { roadId: 'NV-373', from: { x: 212, z: 158 }, to: { x: 208, z: 202 } }
      },
      { id: 'cactus', name: 'CACTUS SPRINGS', kind: 'homestead', pop: 6, x: 60, z: 120, radius: 12.5, weight: 0.35, blocks: 3 },
      { id: 'crystal', name: 'CRYSTAL', kind: 'homestead', pop: 4, x: 60, z: -135, radius: 12, weight: 0.3, blocks: 3 },
      { id: 'lathrop', name: 'LATHROP WELLS', kind: 'homestead', pop: 9, x: 165, z: -150, radius: 13, weight: 0.35, blocks: 4 },
      { id: 'coldcreek', name: 'COLD CREEK', kind: 'homestead', pop: 5, x: -150, z: -60, radius: 12, weight: 0.3, blocks: 2 },
      { id: 'solace', name: 'SOLACE RANCH', kind: 'homestead', pop: 7, x: -250, z: 80, radius: 12.5, weight: 0.32, blocks: 3 },
      { id: 'bitterbrush', name: 'SPECTER CAMP', kind: 'homestead', pop: 5, x: 50, z: 250, radius: 12, weight: 0.3, blocks: 3 },
      { id: 'twotrack', name: 'POINT OF ROCKS', kind: 'homestead', pop: 4, x: 250, z: -230, radius: 11.5, weight: 0.28, blocks: 2 }
    ]
  },
  missions: null // filled below so nights can reference the map id
};

// Authored vertices (endpoints, junctions) stay exact and are kept on `road.ctrl`.
applyRoadSmoothing(nevada.level.roads);

nevada.missions = [
  {
    id: 'L1',
    index: 0,
    day: 1,
    title: 'NIGHT 1 OF 11 — FIRST LOOK',
    kicker: 'Night 1: something is flying over Mercury. Get a camera on it and keep the bird alive.',
    body: [
      'Night 1, Operator. Lights over Mercury and Indian Springs. You have the Global Hawk and nothing else.',
      'Only the Global Hawk camera (T) can identify a contact. Identify 1 UFO and keep the Global Hawk flying until 05:00. A failed night banks nothing.'
    ],
    assetsBlurb: 'RQ-4 Global Hawk (identifies, films). Nothing else tonight.',
    threatBlurb: 'Light passive traffic, plus one harasser that makes passes but cannot bring the bird down.',
    airBaseBlurb: 'No replacement tonight: losing the Global Hawk fails the night.',
    unlock: [],
    hasAirBase: false,
    droneLossText: 'GLOBAL HAWK LOST — NO REPLACEMENT ON NIGHT 1. Retry the night.',
    tip: { title: 'NIGHT 1: LOOK, THEN KEEP FLYING', text: 'Open the Global Hawk camera (T) on a contact to identify it. Then keep the Global Hawk flying until 05:00. A failed night banks nothing.' },
    spawn: { maxActive: 3, intervalMin: 55, intervalJitter: 22, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'passive'], speedScale: 0.65, stalker: { at: 30 } },
    mission: {
      code: 'NIGHT 1',
      name: 'FIRST LOOK',
      rule: 'survive',
      briefing: 'The folks at the Range gave us the heads-up that we\'d see an increase in unknown activity here over the next few days, and apparently some with hostile intent. Your mission is to monitor, identify, and catalogue every unknown that enters this airspace over the next few weeks. They will appear as UNKNOWN on your mission map. Tonight, you only have a Global Hawk drone on-loan from Nellis Air Force Base. You will use this drone to take images and videos. Press C or use the buttons in the HUD to flip through image filters (BHOT, WHOT, NVG, CCTV) The Program will award funds to our operations based on data collected, the images and videos. This AO operates out of Camp Healy. Your drone will fly to the DUMB (Groom Portal) to offload its data bank when it\'s full. You can also make your drone return to base early by pressing the RTB button (B). Your goal tonight is to identify at least 1 Unknown and to make it to the end of your shift.',
      objectives: [
        { id: 'identOne', kind: 'primary', text: 'Identify at least 1 UFO with the Global Hawk camera.' },
        { id: 'surviveShift', kind: 'primary', text: 'Keep the Global Hawk flying until 05:00.' }
      ],
      fails: [
        'The Global Hawk is destroyed (no replacement).',
        'No UFO identified by the Global Hawk camera by 05:00.',
        'The shift is ended early.'
      ],
      // Mission-scoped stalker lethality (other nights keep STALKER.damage / STALKER.hullFloor).
      stalker: { at: 30, damage: 0, hullFloor: 0 },
      failOnReaperLost: true
    }
  },
  {
    id: 'L2',
    index: 1,
    day: 2,
    title: 'NIGHT 2 OF 11 — FIRST STRIKE',
    kicker: 'Night 2 of the flap: a pair is coming for the drones, and tonight you can shoot back.',
    body: [
      'Night 2 of the flap. Two crimsons come into the AO together about a third of the way into the shift, and they hunt drones.',
      'NEW: the MQ-1 PREDATOR launches from the DUMB at shift start. It strikes; it does not identify. Press P for its tool: click ground to orbit, click an identified contact to call a strike. In range it fires one of its 2 Hellfires; out of range it closes and you click again (or press H at the camera lock). It rearms at the DUMB.',
      'STANDING RULES: the Global Hawk camera identifies each craft on its own. The MQ-1 only fires on identified craft.',
      'Losing the Global Hawk no longer fails the night: a replacement launches from the DUMB after a delay, at a heavy cost. A pack craft that leaves the map alive, or is still flying at 05:00, fails the night. So does anything dropped inside a town.'
    ],
    assetsBlurb: 'Global Hawk, plus NEW: MQ-1 Predator (2 Hellfires, rearms at the DUMB).',
    threatBlurb: 'Passive and evasive traffic. One crimson pack of 2 that hunts the drones.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 2: IDENTIFY, THEN HELLFIRE', text: 'Identify each pack craft with the Global Hawk camera, then call the MQ-1 on it over open desert. Two Hellfires per trip: make them count, and send it back to the DUMB to rearm.' },
    spawn: { maxActive: 4, intervalMin: 42, intervalJitter: 16, seedCount: 2, tierTable: ['passive', 'passive', 'evasive', 'evasive'], speedScale: 0.75 },
    mission: {
      code: 'NIGHT 2',
      name: 'FIRST STRIKE',
      rule: 'packs',
      briefing: 'Program intel indicates multiple hostiles tonight including a small \'pack\'. We are now giving you access to an offensive asset: the MQ-1 Predator drone. Select MQ-1 from the HUD menu after you Commence Shift. It launches itself from the DUMB; click a hostile unknown with the MQ-1 equipped to launch a hellfire missile. The MQ-1 carries two missiles, and no upgrade adds more (R&D tech at the end of the mission, if you haven\'t seen it yet, can improve the MQ-1 but never adds missiles). Identify Unknowns first before engaging. The MQ-1 needs a target identified using the Global Hawk  before it can fire. Your goal tonight is to bring down the hostile \'pack\' before they terrorize our assets. If something goes down near a populated area (tan town outlines on the map), you will need to pay off the usual conspiracy theorists and grifters that inhabit social media. A live OSINT feed will enable your monitoring of civilian chatter. Pay off the posters before they go viral, or else our cover is completely blown.',
      objectives: [
        { id: 'downPacks', kind: 'primary', text: 'Down both craft of the crimson pack.' }
      ],
      fails: [
        'A pack craft leaves the map alive.',
        'A pack craft is still flying at 05:00.',
        'Any craft crashes inside a populated area.'
      ],
      packs: [{ at: 0.30, count: 2, edge: 'random', hunt: 'drone', emp: false }],
      failOnReaperLost: false
    }
  },
  {
    id: 'L3',
    index: 2,
    day: 3,
    title: 'NIGHT 3 OF 11 — FIRST CASE FILE',
    kicker: 'Night 3 of the flap: something has to come down and come home, so bring it in.',
    body: [
      'Night 3 of the flap. The case file has your name on it and nothing inside. Tonight you put something inside.',
      'NEW: the GROUND TEAM (pre-shift). Post it in open desert; it recovers anything that comes down inside its green ring. Paint a crash with the Global Hawk camera and the team rolls out to it on its own, ring or no ring.',
      'Somewhere around 30 seconds in, a HARASSER will find the drones and start making passes. Identify it, Hellfire it with the MQ-1 over open desert, and recover the wreck.',
      'MIND THE CLOCK: a recovery takes the ground team about an hour of shift time. A kill after about 03:00 will not be home by 05:00, so get it done early.',
      'Reach 05:00 with nothing recovered, or end the shift early, and the night fails. So does anything dropped inside a town.'
    ],
    assetsBlurb: 'Global Hawk, MQ-1 Predator, plus NEW: one ground team (pre-shift).',
    threatBlurb: 'Light traffic, plus one harasser that makes passes at the drones.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred', 'team'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 3: CAMERA, STRIKE, RECOVER', text: 'Identify the harasser with the Global Hawk camera, Hellfire it with the MQ-1 over open desert, then paint the wreck with the camera so the ground team goes and gets it. Get the kill in before 03:00.' },
    spawn: { maxActive: 3, intervalMin: 60, intervalJitter: 24, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.7, stalker: { at: 30 } },
    mission: {
      code: 'NIGHT 3',
      name: 'FIRST CASE FILE',
      rule: 'recover',
      briefing: 'Management was impressed with operations last night, so they have authorized a ground team for deployment. You will place the ground team in the AO before you Commence Shift. Target a crash site using the Global Hawk drone camera to relay site coordinates to the ground team. They will automatically recover crashes and landings within the radius of their Staging Area. Your goal tonight is at least one crash recovery using the ground team by 05:00, and to make it to the end of the shift. A recovery takes about an hour, so get your kill in early. Ensure our operations stay away from populated areas; social media is starting to catch wind of this flap. The last thing we need is some nut job filming us hauling away a disk. Management is confident you can get this done.',
      objectives: [
        { id: 'recoverOne', kind: 'primary', text: 'Recover at least 1 downed object by 05:00 (a recovery takes about an hour of shift time — get your kill in early).' },
        { id: 'surviveShift', kind: 'primary', text: 'Keep the shift running until 05:00.' }
      ],
      fails: [
        'Any craft crashes inside a populated area.',
        'Nothing recovered by 05:00.',
        'The shift is ended early.'
      ],
      recoverCount: 1,
      teamSpeedMult: 1.5,
      secureMult: 1.5,
      recoverHintAt: '02:30',
      failOnReaperLost: false
    }
  },
  {
    id: 'L4',
    index: 3,
    day: 4,
    title: 'NIGHT 4 OF 11 — PACK OF TWO',
    kicker: 'Night 4 of the flap: they travel in pairs and have noticed the drones, so lead them somewhere unpleasant.',
    body: [
      'Night 4 of the flap. A pair hung over Tikaboo Peak on the 375 approach to Groom this evening. Overheard on CIVNET: "Two lights, tight line, twenty minutes over Tikaboo. Gate watch just sat there." Tonight two crimsons come into the AO together, and they hunt drones.',
      'STANDING RULES: the Global Hawk camera is still the only way to identify a contact, and each craft is identified on its own. The MQ-1 has 2 Hellfires and a long walk back to the DUMB to rearm.',
      'NEW: the DIRECTED-ENERGY CANNON (pre-shift) covers an arc and fires on identified hostile craft. The pair goes for the nearest drone, so you choose where they go. Put the cannon over open desert and fly the Global Hawk past it.',
      'The pair arrives about a third of the way into the shift from an edge we will not know until it happens. Down both. A pack craft that leaves the map alive fails the night. So does one still flying at 05:00, and anything dropped inside a town.'
    ],
    assetsBlurb: 'Global Hawk, MQ-1 Predator, ground team, plus NEW: directed-energy cannon (pre-shift).',
    threatBlurb: 'Passive and evasive traffic. One crimson pack of 2 that hunts the drones.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred', 'team', 'cannon'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 4: BRING THEM TO THE GUN', text: 'Identify each pack craft with the Global Hawk camera, then drag them over the cannon: they chase the nearest drone. Hellfires are a bonus, not a plan. The team auto-recovers wrecks inside its ring; paint the others with the camera to send it further.' },
    spawn: { maxActive: 4, intervalMin: 33, intervalJitter: 12, seedCount: 2, tierTable: ['passive', 'passive', 'evasive', 'evasive'], speedScale: 0.75 },
    mission: {
      code: 'NIGHT 4',
      name: 'PACK OF TWO',
      rule: 'packs',
      briefing: '[REDACTED] site at the Range was overrun last night while you were conducting ground operations. Program management is concerned the hostiles will move south from [REDACTED] to your AO, so they have authorized deployment of a fixed-place directed energy weapon, dubbed \'CANNON\'. Place CANNON in the AO before you Commence Shift. The CANNON will automatically target identified hostiles within its line of fire. You can change the direction of the cannon pre-shift by holding and dragging the mouse/finger, but it will automatically rotate as well. Your mission tonight is to bring down both craft of the hostile pack before the night ends. Make sure the word doesn\'t get out about our operations.',
      objectives: [
        { id: 'downPacks', kind: 'primary', text: 'Down both craft of the crimson pack.' }
      ],
      fails: [
        'A pack craft leaves the map alive.',
        'A pack craft is still flying at 05:00.',
        'Any craft crashes inside a populated area.'
      ],
      packs: [{ at: 0.30, count: 2, edge: 'random', hunt: 'drone', emp: false }],
      failOnReaperLost: false
    }
  },
  {
    id: 'L5',
    index: 4,
    day: 5,
    title: 'NIGHT 5 OF 11 — ASK NICELY',
    kicker: 'Night 5 of the flap: some of them will talk if you ask nicely, so give one somewhere to land.',
    body: [
      'Night 5 of the flap. The craft have started sitting still. Some of them will talk to the program if we ask properly.',
      'NEW: the P3 BEACON (pre-shift). Post it in open desert; cooperative craft come down for an intact landing near it (crimsons ignore it). Paint a landed craft with the Global Hawk camera and it gives up an intel card. Get one by 03:15.',
      'STANDING RULES: a few single crimsons come through tonight. The first intel card buys about 40 seconds of quiet from them.',
      'Get an intel card by 03:15 and keep the shift running until 05:00. Once the card is in, crimson traffic eases off for a while.'
    ],
    assetsBlurb: 'Global Hawk, MQ-1 Predator, ground team, cannon, plus NEW: P3 beacon (pre-shift).',
    threatBlurb: 'Passive, evasive and prismatic traffic. A few single crimsons.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred', 'team', 'cannon', 'lure'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 5: ASK NICELY', text: 'Put the P3 beacon in open desert, wait for a craft to set down near it, then paint it with the Global Hawk camera for an intel card before 03:15. Keep the shift running to 05:00.' },
    spawn: { maxActive: 4, intervalMin: 30, intervalJitter: 12, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.8 },
    mission: {
      code: 'NIGHT 5',
      name: 'ASK NICELY',
      rule: 'intel',
      briefing: 'Management needs intel tonight from the friendly types, but not entirely sure why. You are now authorized deployment of a psionic (P3) beacon. Place P3 in the AO before Commence Shift, and non-hostile unknowns will land near it if they fly over the P3\'s effective radius. Scanning a landed Unknown with the drone camera or recovering it with the ground team rewards Intel. Management is apparently confident that the intel will give more clues about this particular flap\'s intentions. Hostile contacts will still be in the AO.',
      objectives: [
        { id: 'getIntel', kind: 'primary', text: 'Recover an intel card with the P3 beacon and the Global Hawk camera before 03:15.' },
        { id: 'surviveShift', kind: 'primary', text: 'Keep the shift running until 05:00.' }
      ],
      fails: [
        'No intel by 03:15.',
        'Any craft crashes inside a populated area.',
        'The shift is ended early.'
      ],
      intelBy: '03:15',
      crimsonSchedule: [0.20, 0.45, 0.70],
      crimsonPauseAfterIntel: 40,
      laterIntel: 'whimsy',
      // First P3 beacon with nothing drawn in after `after` s pulls the nearest lure-able contact
      // within `radius` straight down (short hover) so the intended path lands a craft in ~20 s.
      lureNudge: { after: 4, radius: 260, landTime: 5 },
      failOnReaperLost: false
    }
  },
  {
    id: 'L6',
    index: 5,
    day: 6,
    title: 'NIGHT 6 OF 11 — ROADSIDE GIFT',
    kicker: 'Night 6 of the flap: something wants to leave us a gift, right beside a highway.',
    body: [
      'Night 6 of the flap. A craft will set down at 03:00 somewhere beside a highway and leave at 03:30. We do not know where yet.',
      'Land a craft with the P3 beacon and paint it with the Global Hawk camera before 02:45. The first intel card tells you which road and where.',
      'NEW mid-shift: ROADBLOCKS ($150,000) cut traffic on a road. Close the road beside the gift so no civilian drives up on it, then film the gift with the camera while it is down.',
      'STANDING RULES: single crimsons come through all evening. Anything dropped inside a town fails the night.'
    ],
    assetsBlurb: 'Global Hawk, MQ-1 Predator, ground team, cannon, P3 beacon, plus NEW: roadblocks (mid-shift).',
    threatBlurb: 'Passive, evasive and prismatic traffic. Single crimsons all evening. One gift landing beside a highway, 03:00–03:30.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred', 'team', 'cannon', 'lure', 'roadblock'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 6: FIND IT, CLOSE IT, FILM IT', text: 'Get an intel card early with the P3 beacon and the camera: it names the road. Put a roadblock on that road before 03:30, then film the gift with the Global Hawk camera between 03:00 and 03:30.' },
    spawn: { maxActive: 4, intervalMin: 30, intervalJitter: 12, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.8 },
    mission: {
      code: 'NIGHT 6',
      name: 'ROADSIDE GIFT',
      rule: 'gift',
      briefing: 'Program intel indicates a landing will occur near a major civilian highway. You are now authorized deployment of the ROADBLOCK. Place your pre-shift assets then Commence Shift. When the landing site is identified, place the Roadblocks to ensure traffic never gets close to the site. Your goals tonight: get an intel card (P3 beacon and Global Hawk camera) before 02:45 to learn where the craft will land, close that road with a Roadblock before the craft leaves at 03:30, and film it while it is down (03:00-03:30). Ensure a ground team is placed to recover the landing site for higher awards. While secrecy might be impossible at this point, management expressed rabid confidence in your ability to quickly handle the situation. ',
      objectives: [
        { id: 'getIntel', kind: 'primary', text: 'Recover an intel card with the P3 beacon and the Global Hawk camera before 02:45 — it reveals where the gift lands.' },
        { id: 'blockGiftRoad', kind: 'primary', text: 'Close the road beside the gift with a roadblock before it leaves (03:30).' },
        { id: 'captureGift', kind: 'primary', text: 'Film the gift craft while it is down (03:00–03:30).' }
      ],
      fails: [
        'No intel by 02:45.',
        'The road beside the gift is still open when it leaves.',
        'The gift leaves unfilmed.',
        'Any craft crashes inside a populated area.'
      ],
      intelBy: '02:45',
      gift: { at: '03:00', leaves: '03:30', nearRoad: true },
      firstIntelRevealsGift: true,
      laterIntel: 'whimsy',
      crimsonSchedule: [0.12, 0.30, 0.50, 0.70],
      crimsonPauseAfterIntel: 40,
      clockWarp: { from: '03:00', to: '03:30', realSeconds: 40, tag: 'MISSING TIME' },
      lureNudge: { after: 4, radius: 260, landTime: 5 },
      failOnReaperLost: false
    }
  },
  {
    id: 'L7',
    index: 6,
    day: 7,
    title: 'NIGHT 7 OF 11 — THE BIG WAVE',
    kicker: 'Night 7 of the flap: four of them at three in the morning, and they brought something that turns our equipment off.',
    body: [
      'Night 7 of the flap. The pairs were a scouting party. Tonight the big wave, a pack of four, arrives at 03:00 and hunts the drones like the earlier packs did. Expected on CIVNET by sunrise: "Four at 3 a.m. and every radio on 375 went dead. Creech says weather." There is no radar in this sector yet. The Global Hawk camera is the only identifier you have, and you will need it four separate times.',
      'STANDING RULES: pack members are identified one at a time. A pack that hunts the drone brings itself to the drone, so use the Global Hawk as bait and fly it over the cannon. Hellfires and the cannon only fire on what the camera has identified.',
      'NEW: this pack carries EMP. When a pack craft passes close to a cannon, beacon, jammer or ground team, that asset drops offline for a few seconds. It comes back. Plan for the gap.',
      'NEW: the EW JAMMER (pre-shift). It is a last resort. It drops every craft in its ring at once, airliners included, then recharges. It auto-bursts only on identified hostiles and holds over towns or with an airliner in the ring; manual J overrides that hold and an airliner down fails the night. Place it over open desert, off the jet routes.',
      'P3 landings tonight may give advance intel: a WAVE WARNING with the edge and the time. Worth a detour before 03:00. Between 02:45 and 04:30 the clock runs slow.',
      'The Global Hawk can be replaced at heavy cost. A pack craft that escapes, or is still flying at 05:00, fails the night. So does anything dropped inside a town.'
    ],
    assetsBlurb: 'Global Hawk, MQ-1 Predator, ground team, cannon, P3 beacon, roadblocks, plus NEW: EW jammer (pre-shift).',
    threatBlurb: 'Busier traffic. One crimson pack of 4 at 03:00 that hunts the drones and knocks assets offline with EMP. Civilian airliners all night.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred', 'team', 'cannon', 'lure', 'roadblock', 'jammer'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 7: BAIT, IDENTIFY, ONE AT A TIME', text: 'Use the Global Hawk as bait and drag the pack over the cannon, identifying each craft with the camera as it closes. EMP passes knock assets out briefly. The jammer is a last resort: open desert, off the jet routes.' },
    spawn: { maxActive: 5, intervalMin: 13, intervalJitter: 7, seedCount: 3, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.9 },
    mission: {
      code: 'NIGHT 7',
      name: 'THE BIG WAVE',
      rule: 'packs',
      briefing: 'Investigations into the attack on the [REDACTED] site indicate the hostiles can operate in larger formations and can disable our assets. Program R&D has made available an experimental Electronic Warfare jammer that can disrupt their power systems: the "Jammer". Place the Jammer before Commence Shift. It will automatically engage multiple identified hostiles within its attack radius. However, the head of R&D noted the jammer can also inadvertently bring down civilian airliners. Strategic placement of this asset is therefore critical. Place ground teams nearby to ensure quick recoveries.',
      objectives: [
        { id: 'downPacks', kind: 'primary', text: 'Down all 4 craft of the crimson pack.' }
      ],
      fails: [
        'A pack craft leaves the map alive.',
        'A pack craft is still flying at 05:00.',
        'The EW jammer downs a civilian airliner.',
        'Any craft crashes inside a populated area.'
      ],
      packs: [{ at: '03:00', count: 4, edge: 'random', hunt: 'drone', emp: true }],
      clockWarp: { from: '02:45', to: '04:30', realSeconds: 80, tag: 'PACK INBOUND' },
      jammerHitsAirliners: true,
      airlinersRequired: true,
      failOnReaperLost: false
    }
  },
  {
    id: 'L8',
    index: 7,
    day: 8,
    title: 'NIGHT 8 OF 11 — THREE PACKS',
    kicker: 'Night 8 of the flap: three packs, one after another, and finally something that sees them coming.',
    body: [
      'Night 8 of the flap. Three packs of three, about 75 minutes apart, from the north, east and west: the NORTH pack at 00:15, the EAST pack at 01:30, the WEST pack at 02:45. All of them hunt the drones. No EMP tonight.',
      'NEW: the RADAR (pre-shift) is your early warning. It identifies ONE contact at a time, then needs a few seconds to cycle. With three craft overhead some will stay grey, and grey craft do not get shot at by the guns. Back it up with the Global Hawk camera.',
      'STANDING RULES: cannons and Hellfires only fire on identified craft. The jammer still downs airliners, and that still fails the night.',
      'A pack craft that leaves the map alive, or is still flying at 05:00, fails the night. So does anything dropped inside a town.'
    ],
    assetsBlurb: 'Global Hawk, MQ-1 Predator, ground team, cannon, P3 beacon, roadblocks, EW jammer, plus NEW: radar (pre-shift).',
    threatBlurb: 'Busy traffic. Three crimson packs of three, about 75 minutes apart (00:15, 01:30, 02:45), from the north, east and west, all hunting the drones. Civilian airliners all night.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred', 'team', 'cannon', 'lure', 'roadblock', 'jammer', 'radar'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 8: THREE PACKS', text: 'Put the radar where the packs will pass and the cannon covers it. It names one craft at a time: use the Global Hawk camera on the rest, and bait each pack over the cannon before the next one arrives (00:15, 01:30, 02:45).' },
    spawn: { maxActive: 5, intervalMin: 15, intervalJitter: 8, seedCount: 3, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.9 },
    mission: {
      code: 'NIGHT 8',
      name: 'THREE PACKS',
      rule: 'packs',
      briefing: 'Management expects this flap to only get worse. Early intel suggests multiple waves, the drone won\'t be able to cover the field. You are now authorized deployment of a Radar site. Place the Radar before Commence Shift. It will automatically identify Unknowns within its effective radius. Previous intel suggests the hostiles will go after our drones tonight, not our ground assets. Ensure the drones are protected.',
      objectives: [
        { id: 'downPacks', kind: 'primary', text: 'Down all 9 craft of the three crimson packs.' }
      ],
      fails: [
        'A pack craft leaves the map alive.',
        'A pack craft is still flying at 05:00.',
        'The EW jammer downs a civilian airliner.',
        'Any craft crashes inside a populated area.'
      ],
      packs: [
        { at: '00:15', count: 3, edge: 'N', hunt: 'drone', emp: false },
        { at: '01:30', count: 3, edge: 'E', hunt: 'drone', emp: false },
        { at: '02:45', count: 3, edge: 'W', hunt: 'drone', emp: false }
      ],
      radarSingle: true,     // radar IDs one contact, then RADAR.singleCooldown
      jammerHitsAirliners: true,
      airlinersRequired: true,
      failOnReaperLost: false
    }
  },
  {
    id: 'L9',
    index: 8,
    day: 9,
    title: 'NIGHT 9 OF 11 — GUARD THE GUARDS',
    kicker: 'Night 9 of the flap: two packs that come for the ground net first, and a missile battery to meet them.',
    body: [
      'Night 9 of the flap. Two packs of four tonight, at 23:30 and 02:45; the 02:45 pack carries EMP. Both have learned that the drone is bait.',
      'NEW (pre-shift): the SAM site. It fires at HOSTILES and ANYTHING UNIDENTIFIED in its range, and it can mistake a jet right beside its target (small chance) or one crossing its line of fire (smaller still) for the UFO. It never fires at an airliner on its own. Identify first, and keep the SAM well away from the airliner lanes.',
      'Both packs HUNT GROUND ASSETS FIRST: the RADAR you already know, then the SAM, then the CANNONS, and only then the drone. Each pass knocks an asset out for a while, and a few passes destroy it. Put the radar where the guns can cover it.',
      'A pack craft that leaves the map alive, or is still flying at 05:00, fails the night. So does an airliner downed by the jammer, and anything dropped inside a town.'
    ],
    assetsBlurb: 'Global Hawk, MQ-1 Predator, ground team, cannon, P3 beacon, roadblocks, EW jammer, radar, plus NEW: SAM site, pre-shift (fires on hostiles and unidentified contacts; can mistake a jet beside its target, small chance, or crossing its line of fire, smaller still; never fires at an airliner alone).',
    threatBlurb: 'Busy traffic. Two crimson packs of 4, at 23:30 and 02:45 (02:45 with EMP), that hunt radar, then SAM, then cannons before the drone. Civilian airliners all night.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred', 'team', 'cannon', 'lure', 'roadblock', 'jammer', 'radar', 'sam'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 9: GUARD THE GUARDS', text: 'Place the new SAM pre-shift. Both packs (23:30, and 02:45 with EMP) go radar first, then SAM, then cannons. Cluster the guns around the radar in open desert so every pass flies into fire. SAMs fire at hostiles and anything unidentified in range, and can mistake a jet right beside their target (small chance) or one crossing their line of fire (smaller still): keep the SAM away from the airliner lanes. A SAM never fires at an airliner on its own.' },
    spawn: { maxActive: 5, intervalMin: 20, intervalJitter: 9, seedCount: 3, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.92 },
    mission: {
      code: 'NIGHT 9',
      name: 'GUARD THE GUARDS',
      rule: 'packs',
      briefing: 'The hostiles show no signs of slowing down their appearance in this AO, and management has now authorized all kinetic assets for deployment. You now have a SAM battery. Unfortunately, the Program\'s SAM battery model is not authorized to connect on civilian networks. There is a small chance a SAM missile can destroy a civilian airliner if it is near a UFO being targeted. No upgrade reduces these chances, so ensure the SAM site placement leaves minimal chance for collateral damage. Management is particularly concerned about tonight\'s hostile wave.',
      objectives: [
        { id: 'downPacks', kind: 'primary', text: 'Down all 8 craft of both crimson packs.' }
      ],
      fails: [
        'A pack craft leaves the map alive.',
        'A pack craft is still flying at 05:00.',
        'The EW jammer downs a civilian airliner.',
        'Any craft crashes inside a populated area.'
      ],
      packs: [
        { at: '23:30', count: 4, edge: 'random', hunt: 'assets', emp: false, passMult: 0.85 },
        { at: '02:45', count: 4, edge: 'random', hunt: 'assets', emp: true, passMult: 0.85 }
      ],
      radarSingle: true,
      jammerHitsAirliners: true,
      airlinersRequired: true,
      failOnReaperLost: false
    }
  },
  {
    id: 'L10',
    index: 9,
    day: 10,
    title: 'NIGHT 10 OF 11 — THE EVENT',
    kicker: 'Night 10 of the flap: Rachel is awake, the old files say something big sets down in this valley tonight, and the old files are not very precise.',
    body: [
      'LEGACY PROGRAM FILE, RE-OPENED. Night 10 of the flap: Rachel is awake and the Little Ale-Inn lot is filling. Records older than anyone in this building say that on this night, in this valley, a fleet sets down. The file has been right before. It has never been specific.',
      'The estimate is a circle on a map drawn by someone with a ruler and a hunch: a stretch of road, a few miles of desert, give or take. It is marked on your pre-shift map as a dashed LEGACY ESTIMATE. The real spot is somewhere inside it, or near enough.',
      'Whoever drew the circle also noted that the fleet does not land alone for long. Something follows it down, and it is not friendly.',
      'If it sets down near a road, people will notice. Five large craft on a highway shoulder is not a weather balloon. Expected on CIVNET by sunrise: "Five of them sat down off the Extraterrestrial Highway. Little Ale-Inn lot is full and nobody\'s going home." Each craft gives you a few seconds after touchdown, then the talk starts. Roadblocks near the road sites keep it quiet; leave them open and the event goes public.',
      'DO NOT SHOOT THE FLEET. The file is very clear on this one point: gunfire spooks them, and the rest of the fleet leaves on the spot. Cannon, SAM, Hellfire, all of it. Lure, jam, and let the ground teams collect. The crimson that follows them down is fair game.',
      'Mind the SAM: it has been told to hold fire on the fleet, but it still fires at hostiles and anything else unidentified in range, and can mistake a jet right beside its target (small chance) or one crossing its line of fire (smaller still). Near the estimate, watch the airliner lanes.',
      'NEW mid-shift: town DISINFO squads cover TOWNS only: each one sits on the nearest town and buries the posts there.',
      'NEW mid-shift: MEDIA BLACKOUT (M) holds civilian posts for a while when Heat climbs.',
      'The program would like the fleet in a hangar by morning. Most of it, anyway.'
    ],
    assetsBlurb: 'Global Hawk, MQ-1 Predator, ground team, cannon, P3 beacon, roadblocks, EW jammer, radar, SAM (holds fire on the fleet; fires on hostiles and other unknowns), plus NEW: town disinfo squads (mid-shift), and MEDIA BLACKOUT (M).',
    threatBlurb: 'A fleet of 5 lands around 00:30 and leaves at 04:15. Shooting at it spooks the whole fleet. A crimson hits the landing shortly after touchdown. Normal traffic and airliners all night.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred', 'team', 'cannon', 'lure', 'roadblock', 'jammer', 'radar', 'sam', 'disinfo', 'blackout'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 10: HOLD YOUR FIRE', text: 'Do not shoot the fleet — gunfire spooks them. Lure, jam, let the ground teams collect. Stage teams and a jammer near the legacy estimate and land a P3 craft early for the exact spot. The SAM holds fire on the fleet but still fires on hostiles and other unknowns, and can mistake a jet beside its target (small chance) or crossing its line of fire (smaller still). Once the fleet is down, roadblocks on the road sites and the drones on the crimson.' },
    spawn: { maxActive: 5, intervalMin: 17, intervalJitter: 8, seedCount: 3, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.9 },
    mission: {
      code: 'NIGHT 10',
      name: 'THE EVENT',
      rule: 'event',
      briefing: 'An entity known as [REDACTED] held at [REDACTED] facility outside D.C. communicated to Program diplomats details of a so-called "Event". Management believes this to be a fleet landing of multiple passive UFOs, and they want to recover at least 3 of the 5 landed ones. [REDACTED] told our communicators this would occur outside a populated area in your AO, and to make matters worse, the fleet will be followed by a hostile Unknown. Heightened activity outside a population center will blow our cover. Management therefore has authorized your personal deployment of the Program\'s counterintelligence assets. Mid-shift, deploy a Disinformation Squad in a populated area to suppress media posts and coverage. If this comes down inside a populated area, you are also authorized to enforce a media blackout for a temporary period. Deploy this by pressing M or using the button in the HUD. Ensure you keep the heat off the retrieval operations tonight.',
      objectives: [
        { id: 'secureFleet', kind: 'primary', text: 'Recover at least 3 of the 5 landed craft (intact or wrecked) by 05:00. Do not fire on the fleet.' },
        { id: 'downEventCrimson', kind: 'bonus', text: 'Down the crimson that hits the landing.' }
      ],
      fails: [
        'Fewer than 3 landed craft recovered by 05:00.',
        'Firing on the fleet spooks it and too few craft are left to recover.',
        'Event heat reaches 100 (THE EVENT WENT PUBLIC).',
        'Any craft crashes inside a populated area.'
      ],
      // One zone picked per attempt; landing within `scatter` of its centre, kept out of towns.
      event: {
        at: '00:30', fleet: 5, leaves: '04:15',
        zones: [
          { id: 'nv160-east', label: 'NV-160, east of the river', x: 150, z: -40 },
          { id: 'ranches-south', label: 'the ranches south of Indian Springs', x: -80, z: -110 },
          { id: 'us95-south', label: 'US-95, south of the junction', x: -170, z: -125 }
        ],
        estimateRadius: 70, scatter: 45, attackDelay: 15, recoverNeeded: 3, heatFail: 100
      },
      legacyHint: true,      // pre-shift map shows the dashed LEGACY ESTIMATE circle
      jammerHitsAirliners: true,
      airlinersRequired: true,
      failOnReaperLost: false
    }
  },
  {
    id: 'L11',
    index: 10,
    day: 11,
    title: 'NIGHT 11 OF 11 — ALL SYSTEMS GO',
    kicker: 'Night 11, the last night of the flap: everything we have against everything they have, and the program calls it a stress test.',
    body: [
      'ALL SYSTEMS GO. Night 11, the last night of the flap. Three crimson wave-packs tonight, twelve craft, all carrying EMP. The recovery trucks are staged at Groom Portal and Camp Healy. Every asset in the program is released to you, plus one the program has been keeping in the garage.',
      'STANDING RULES: identify before you shoot. The radar names one craft at a time with a cooldown; the Global Hawk camera fills the gaps. The SAM fires on hostiles and unknowns, and can mistake a jet beside its target (small chance) or crossing its line of fire (smaller still). The first two packs (22:30 and 00:45) hunt ground assets: radar, then SAM, then cannons. The last pack at 03:30 hunts the drone.',
      'NEW: two ARVs (Armored Recovery Vehicles) are fueled and ready, no hull salvage required. Deploy them mid-shift. They operate themselves: they patrol a large work area, identify and fight what comes in, and recover what comes down.',
      'THREAT: the 00:45 pack has read about the ARVs and goes for them FIRST, before the radar. A few passes wreck an ARV. Deploy them where your guns and the SAM cover them, or expect to lose one.',
      'Town disinfo squads, roadblocks, the jammer, the beacon: all on the table. So are the airliners, which still must not fall out of the sky. Overheard on CIVNET: "Third wave and the recovery trucks are already on the hardpan. Janice is stacked until dawn."',
      'A pack craft that escapes or is still flying at 05:00 fails the night. So does anything dropped inside a town. Finish this and the Mercury file closes, and so does the flap.'
    ],
    assetsBlurb: 'Everything: Global Hawk, MQ-1 Predator, ground team, cannon, P3 beacon, roadblocks, EW jammer, radar, SAM, town disinfo, plus NEW: 2 ready ARVs (mid-shift).',
    threatBlurb: 'Heavy traffic. Three EMP crimson packs: 4 at 22:30 hunting ground assets, 4 at 00:45 hunting the ARVs first, 4 at 03:30 hunting the drone. Civilian airliners all night.',
    airBaseBlurb: 'A lost Global Hawk is replaced from the DUMB after a delay, at a heavy cost.',
    unlock: ['pred', 'team', 'cannon', 'lure', 'roadblock', 'jammer', 'radar', 'sam', 'disinfo', 'blackout', 'arv'],
    hasAirBase: true,
    droneLossCost: 1200,
    tip: { title: 'NIGHT 11: LAYERED DEFENSE', text: 'Ring the radar with cannons and the SAM for the first two packs, then switch to baiting with the Global Hawk for the third. The 00:45 pack hunts the ARVs first: park them inside your gun and SAM cover, not out alone, or you will be recovering ARV wrecks.' },
    spawn: { maxActive: 6, intervalMin: 13, intervalJitter: 7, seedCount: 3, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 0.95 },
    mission: {
      code: 'NIGHT 11',
      name: 'ALL SYSTEMS GO',
      rule: 'packs',
      briefing: 'Camp Healy is the last Program holdout between these hostiles and Las Vegas, and waves will be the most violent. Management is still unsure about why they keep popping up here so much, but they\'re impressed by the number of hull recoveries over the past week. You are therefore authorized deployment of the crown jewel asset: the Advanced Reproduction Vehicle (ARV). You start the shift with 2 ARVs ready; deploy them mid-shift over a specific area. They will automatically identify nearby Unknowns, and engage hostile ones. Your goal tonight is to bring down all 12 craft of the three hostile waves. They will be particularly useful in the event your other assets are overrun, which is certainly possible tonight.',
      objectives: [
        { id: 'downPacks', kind: 'primary', text: 'Down all 12 craft of the three crimson wave-packs.' }
      ],
      fails: [
        'A pack craft leaves the map alive.',
        'A pack craft is still flying at 05:00.',
        'The EW jammer downs a civilian airliner.',
        'Any craft crashes inside a populated area.'
      ],
      packs: [
        { at: '22:30', count: 4, edge: 'random', hunt: 'assets', emp: true, passMult: 0.85 },
        { at: '00:45', count: 4, edge: 'random', hunt: 'assets', emp: true, preyFirst: 'arv', passMult: 0.85 },
        { at: '03:30', count: 4, edge: 'random', hunt: 'drone', emp: true }
      ],
      arvFleet: 2,           // ARVs ready mid-shift without hull salvage
      radarSingle: true,
      final: true,
      jammerHitsAirliners: true,
      airlinersRequired: true,
      failOnReaperLost: false
    }
  }
];
