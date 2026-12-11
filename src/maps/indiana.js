// Data-driven map: NSWC Crane / southern Indiana (AO-INDIANA — CRANE).
// Compressed layout: a huge forested inland naval base around Lake Greenwood,
// Hoosier National Forest to the south, rolling hills, farm grids outside the
// fence, small towns on US-231 and IN-37. Twist: the electronic-warfare range
// jams the Reaper's sensors, and radar-test beacons pull contacts in.

export const indiana = {
  id: 'indiana',
  feedChannel: 'CIVNET-IN-231',
  reaperStart: { x: -95, z: -22 },
  trafficMax: 11,
  heatScale: 0.9,
  biome: {
    terrainLow: 0x14180f,
    terrainMid: 0x24321c,
    terrainHigh: 0x3a4a2e,
    river: 0x0a1c20,
    riverMap: 0x154048,
    fog: 0x07090c,
    background: 0x04060a
  },
  terrain: { recipe: 'crane' },
  river: null,
  lakes: [
    { id: 'greenwood', name: 'LAKE GREENWOOD', x: 18, z: 48, rx: 38, rz: 22, bed: -1.6 }
  ],
  farmGrid: {
    step: 22,
    x0: -300,
    x1: 300,
    z0: -300,
    z1: 300,
    skipRadius: 145
  },
  specialZones: [
    {
      id: 'nswc-crane',
      name: 'NSWC CRANE',
      kind: 'restricted',
      safeEngage: true,
      x: 10,
      z: 10,
      radius: 125
    },
    {
      id: 'ew-west',
      name: 'EW RANGE WEST',
      kind: 'restricted',
      safeEngage: true,
      jam: true,
      jamStrength: 0.68,
      x: -25,
      z: 48,
      radius: 42
    },
    {
      id: 'ew-east',
      name: 'EW RANGE EAST',
      kind: 'restricted',
      safeEngage: true,
      jam: true,
      jamStrength: 0.62,
      x: 70,
      z: -20,
      radius: 42
    },
    {
      id: 'hoosier',
      name: 'HOOSIER N.F.',
      kind: 'forest',
      x: 40,
      z: 180,
      radius: 110
    }
  ],
  landmarks: [
    { kind: 'radar', name: 'TEST BEACON WEST', x: -25, z: 48, h: 14, attract: true },
    { kind: 'radar', name: 'TEST BEACON EAST', x: 70, z: -20, h: 14, attract: true }
  ],
  airBase: {
    id: 'crane-field',
    name: 'CRANE ARMY AIRFIELD',
    x: -40,
    z: -15,
    heading: -0.35,
    runway: 46
  },
  level: {
    name: 'AO-INDIANA — CRANE',
    superHighways: [
      // Across the EW ranges and the depot
      { id: 'SH-A', p0: { x: -300, y: 42, z: 80 }, c: { x: -40, y: 40, z: 10 }, p1: { x: 80, y: 44, z: -300 } },
      // South through Hoosier forest
      { id: 'SH-B', p0: { x: -120, y: 40, z: 300 }, c: { x: 30, y: 38, z: 170 }, p1: { x: 220, y: 46, z: 200 } },
      // Farm-grid hop that can drift over US-231 and the towns (heat)
      { id: 'SH-C', p0: { x: -280, y: 38, z: -200 }, c: { x: -160, y: 40, z: 20 }, p1: { x: -200, y: 42, z: 300 } }
    ],
    roads: [
      {
        id: 'US-231', label: 'US-231', traffic: true, lamps: true, width: 1.8,
        points: [
          { x: -175, z: -300 }, { x: -168, z: -160 }, { x: -170, z: 0 },
          { x: -160, z: 120 }, { x: -150, z: 220 }, { x: -155, z: 300 }
        ]
      },
      {
        id: 'IN-37', label: 'IN-37', traffic: true, lamps: true, width: 1.8,
        points: [
          { x: 175, z: -300 }, { x: 168, z: -140 }, { x: 185, z: 20 },
          { x: 170, z: 150 }, { x: 160, z: 300 }
        ]
      },
      {
        id: 'IN-58', label: 'IN-58', traffic: true, lamps: false, width: 1.3,
        points: [
          { x: -170, z: 0 }, { x: -95, z: -15 }, { x: -40, z: -15 },
          { x: 20, z: 0 }, { x: 100, z: 10 }, { x: 185, z: 20 }
        ]
      },
      {
        id: 'IN-54', label: 'IN-54', traffic: false, lamps: false, width: 1.2,
        points: [
          { x: -80, z: -300 }, { x: 10, z: -170 }, { x: 90, z: -160 }, { x: 168, z: -140 }
        ]
      },
      {
        id: 'BASE-RD', label: 'A-AVE', traffic: false, lamps: true, width: 1.2,
        points: [
          { x: -40, z: -15 }, { x: -10, z: 10 }, { x: 18, z: 40 }, { x: 18, z: 55 }
        ]
      }
    ],
    populatedZones: [
      {
        id: 'crane', name: 'CRANE', kind: 'town', pop: 180,
        x: -95, z: -18, radius: 16, weight: 0.55, blocks: 14,
        mainStreet: { roadId: 'IN-58', from: { x: -110, z: -16 }, to: { x: -80, z: -16 } }
      },
      {
        id: 'odon', name: 'ODON', kind: 'town', pop: 1400,
        x: -175, z: 8, radius: 20, weight: 0.75, blocks: 22,
        mainStreet: { roadId: 'US-231', from: { x: -172, z: -10 }, to: { x: -168, z: 25 } }
      },
      {
        id: 'loogootee', name: 'LOOGOOTEE', kind: 'town', pop: 2700,
        x: -152, z: 150, radius: 22, weight: 0.8, blocks: 26,
        mainStreet: { roadId: 'US-231', from: { x: -158, z: 135 }, to: { x: -150, z: 165 } }
      },
      {
        id: 'bloomfield', name: 'BLOOMFIELD', kind: 'town', pop: 2400,
        x: 8, z: -175, radius: 20, weight: 0.72, blocks: 22,
        mainStreet: { roadId: 'IN-54', from: { x: -16, z: -172 }, to: { x: 30, z: -168 } }
      },
      {
        id: 'bedford', name: 'BEDFORD', kind: 'town', pop: 13000,
        x: 190, z: 22, radius: 36, weight: 1.15, blocks: 58, highrise: true,
        skyline: { high: 6, mid: 8 },
        mainStreet: { roadId: 'IN-37', from: { x: 182, z: 0 }, to: { x: 188, z: 40 } }
      }
    ]
  },
  missions: [
    {
      id: 'C1',
      index: 0,
      title: 'NIGHT 1 — FENCE LINE',
      kicker: 'A navy base in the woods. The farms are the heat.',
      body: [
        'Welcome to Crane. NSWC Crane is a huge forested naval support depot inland, with Lake Greenwood inside the fence. The town of Crane sits on the west gate; Odon and Loogootee are on US-231, Bloomfield is north on IN-54, and Bedford is the real city to the east on IN-37. South of the post is Hoosier National Forest. Outside the trees, it is farm grid all the way to the horizon.',
        'Tonight is eyes only. The depot and the ranges are the quiet. Do not loiter over Bedford or the highways. Crane Army Airfield, just inside the west gate, is your divert.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod.',
      threatBlurb: 'Quiet woods. Passive contacts over the depot. Bedford and US-231 are the heat risk.',
      airBaseBlurb: 'Crane Army Airfield is online on the depot. A lost bird can divert there.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.65 }
    },
    {
      id: 'C2',
      index: 1,
      title: 'NIGHT 2 — BEACON PULL',
      kicker: 'Their radar-test beacons will do the luring if you let them.',
      body: [
        'The EW ranges inside the depot are running radar-test beacons tonight, and contacts are already drifting toward them. You are cleared to place a P3 lure during pre-shift — or just put the fight near a beacon and let the range do the work.',
        'A landing inside the fence stays off CIVNET. A landing in view of Odon, Loogootee, or Bedford will not.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure unlocked (place in pre-shift, arm with L).',
      threatBlurb: 'Evasive and prismatic targets. Radar-test beacons attract contacts into the depot.',
      airBaseBlurb: 'Crane Army Airfield is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 13, intervalJitter: 6, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.8 }
    },
    {
      id: 'C3',
      index: 2,
      title: 'NIGHT 3 — JAM WINDOW',
      kicker: 'The EW range will eat your sensors. Fight from the edge.',
      body: [
        'Crimson-class contacts are in the AO. You have a cannon. The depot is a cleared engage box — but the west and east EW ranges will jam the pod if you fly into them. Sensor radius collapses, the picture goes noisy, and a lock will drop. Watch the console for SENSOR JAM.',
        'Work the fence line. Let the beacons pull them, then shoot from outside the jam. A shot over Bedford or US-231 carries.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon unlocked (place in pre-shift, arm with F).',
      threatBlurb: 'Crimson will pursue. EW jam zones degrade the pod inside the ranges.',
      airBaseBlurb: 'Crane Army Airfield is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 10, intervalJitter: 5, seedCount: 3, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 0.9 }
    },
    {
      id: 'C4',
      index: 3,
      title: 'NIGHT 4 — HOOSIER NIGHT',
      kicker: 'Full incursion. Stay in the trees, off the grid.',
      body: [
        'Full spawn table, all assets released. The ground team can secure a landing inside the fence or in the Hoosier, but a run through Bedford or down US-231 will trend before you reach the airfield.',
        'The beacons are still hot and the jam is still up. Pull them into the depot, shoot from the clear, and do not chase a contact through an EW range with a dead picture.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon. Ground team unlocked (place staging in pre-shift; the team recovers landings and wrecks on its own. G recalls them to staging).',
      threatBlurb: 'Full spawn table. Beacons still attract. Jam zones still blind the pod.',
      airBaseBlurb: 'Crane Army Airfield remains online. A lost bird can still divert — if you can get it off the farms.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 7, intervalMin: 7, intervalJitter: 4, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1 }
    }
  ]
};
