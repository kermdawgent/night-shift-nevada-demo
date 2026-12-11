// AO-ALABAMA — HUNTSVILLE. Saturn V, Redstone test stands.
export const alabama = {
  id: 'alabama',
  feedChannel: 'CIVNET-AL-565',
  reaperStart: { x: -35, z: 18 },
  trafficMax: 16,
  heatScale: 1.2,
  flirBloom: true,
  biome: {
    terrainLow: 0x16180f, terrainMid: 0x2a2c1c, terrainHigh: 0x3e3e2c,
    river: 0x0a1c24, riverMap: 0x163844, fog: 0x08090a, background: 0x04050a
  },
  terrain: { recipe: 'huntsville' },
  river: null,
  streams: [
    {
      id: 'tnriver', name: 'TENNESSEE RIVER', width: 8,
      points: [
        { x: 300, z: -150 }, { x: 180, z: -120 }, { x: 60, z: -60 }, { x: -60, z: 40 },
        { x: -150, z: 95 }, { x: -230, z: 120 }, { x: -300, z: 150 }
      ]
    }
  ],
  lakes: [{ id: 'wheeler', name: 'WHEELER LAKE', x: -190, z: 110, rx: 120, rz: 50, bed: -6 }],
  fireWindows: [
    { start: 22, end: 60, label: 'ENGINE TEST' },
    { start: 105, end: 145, label: 'STATIC FIRE' }
  ],
  specialZones: [
    { id: 'redstone', name: 'REDSTONE ARSENAL', x: 25, z: 85, radius: 36, fireMask: true },
    { id: 'msfc', name: 'MARSHALL SFC', x: 50, z: 75, radius: 20, fireMask: true },
    { id: 'stand-a', name: 'TEST STAND 4670', x: 15, z: 95, radius: 10, fireMask: true },
    { id: 'stand-b', name: 'TEST STAND 4697', x: 45, z: 90, radius: 10, fireMask: true }
  ],
  landmarks: [
    { kind: 'rocket', x: 10, z: 40, h: 40, name: 'SATURN V' },
    { kind: 'plant', x: 25, z: 85, name: 'REDSTONE', h: 5 },
    { kind: 'plant', x: 50, z: 75, name: 'MSFC', h: 5 },
    { kind: 'peak', x: 85, z: 10, name: 'MONTE SANO', h: 22 },
    { kind: 'runway', x: -35, z: 18, length: 56, width: 5, heading: 0.1, name: 'HSV' }
  ],
  airBase: { id: 'hsv', name: 'HUNTSVILLE INTL', x: -35, z: 18, heading: 0.1, runway: 56 },
  level: {
    name: 'AO-ALABAMA — HUNTSVILLE',
    superHighways: [
      { id: 'SH-A', p0: { x: -300, y: 42, z: 100 }, c: { x: -60, y: 40, z: 60 }, p1: { x: 40, y: 44, z: 85 } },
      { id: 'SH-B', p0: { x: 30, y: 40, z: -300 }, c: { x: 25, y: 44, z: 20 }, p1: { x: 35, y: 46, z: 300 } },
      { id: 'SH-C', p0: { x: 300, y: 40, z: -60 }, c: { x: 140, y: 42, z: 30 }, p1: { x: -80, y: 44, z: -10 } }
    ],
    roads: [
      {
        id: 'I-565', label: 'I-565', traffic: true, lamps: true, width: 1.8,
        points: [{ x: -300, z: 40 }, { x: -190, z: 45 }, { x: -70, z: 5 }, { x: 25, z: 5 }, { x: 140, z: -5 }, { x: 300, z: -10 }]
      },
      {
        id: 'US-231', label: 'US-231', traffic: true, lamps: true, width: 1.3,
        points: [{ x: 25, z: -300 }, { x: 25, z: 5 }, { x: 25, z: 85 }, { x: 30, z: 300 }]
      },
      {
        id: 'US-72', label: 'US-72', traffic: true, lamps: true, width: 1.2,
        points: [{ x: -190, z: 45 }, { x: -70, z: 0 }, { x: 25, z: 5 }]
      }
    ],
    populatedZones: [
      {
        id: 'huntsville', name: 'HUNTSVILLE', kind: 'town', pop: 215000,
        x: 25, z: 5, radius: 60, weight: 1.45, blocks: 190, highrise: true,
        skyline: { high: 14, mid: 28 },
        mainStreet: { roadId: 'I-565', from: { x: -15, z: 5 }, to: { x: 70, z: 0 } }
      },
      {
        id: 'madison', name: 'MADISON', kind: 'town', pop: 57000,
        x: -70, z: 0, radius: 36, weight: 1.05, blocks: 70,
        mainStreet: { roadId: 'US-72', from: { x: -95, z: 10 }, to: { x: -45, z: 2 } }
      },
      {
        id: 'decatur', name: 'DECATUR', kind: 'town', pop: 57000,
        x: -190, z: 45, radius: 38, weight: 1.0, blocks: 66,
        mainStreet: { roadId: 'I-565', from: { x: -215, z: 45 }, to: { x: -165, z: 45 } }
      }
    ]
  },
  missions: [
    {
      id: 'A1', index: 0,
      title: 'NIGHT 1 — ROCKET CITY STILLS',
      kicker: 'Saturn V reads from any altitude.',
      body: [
        'Welcome to Huntsville. The Tennessee River runs west through Wheeler Lake to Decatur; I-565 ties the city to the interstate grid. Redstone Arsenal and Marshall sit south, and the Saturn V is the tallest thing on your scope.',
        'N. Calder wants the Redstone fence line on tape. Eyes only tonight. Huntsville is dense and bright, so keep the pod off the downtown grid.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod.',
      threatBlurb: 'Light contact traffic. Heavy civilian heat over Huntsville.',
      airBaseBlurb: 'Huntsville International is online as your divert.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.7 }
    },
    {
      id: 'A2', index: 1,
      title: 'NIGHT 2 — TEST STAND GLARE',
      kicker: 'Engine tests wash the FLIR on schedule.',
      body: [
        'Static fires at the Redstone stands bloom the FLIR white for minutes at a time. CEDAR knows the schedule, and so do the contacts. The lure is now available.',
        'Work the edges of each fire window and let contacts reveal themselves against the glare.'
      ],
      assetsBlurb: 'Reaper plus the signal lure.',
      threatBlurb: 'Evasive contacts slip into test-stand glare.',
      airBaseBlurb: 'Huntsville International remains your divert.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 16, intervalJitter: 8, seedCount: 3, tierTable: ['passive', 'passive', 'evasive', 'evasive'], speedScale: 0.85 }
    },
    {
      id: 'A3', index: 2,
      title: 'NIGHT 3 — ARSENAL CORRIDOR',
      kicker: 'Cannon heat is masked near the stands.',
      body: [
        'RangeAffairs clears the cannon tonight. Near the stands during a fire, your muzzle heat hides inside the blaze, and CEDAR knows exactly that.',
        'Do not let the arsenal fence become the target range. Calder wants clean footage, not craters.'
      ],
      assetsBlurb: 'Reaper, lure and wing cannon.',
      threatBlurb: 'Faster contacts using the arsenal corridor.',
      airBaseBlurb: 'Huntsville International remains your divert.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 14, intervalJitter: 7, seedCount: 3, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 1.0 }
    },
    {
      id: 'A4', index: 3,
      title: 'NIGHT 4 — MONTE SANO OVERWATCH',
      kicker: 'Full team tasking from the east ridge.',
      body: [
        'Everything CEDAR has is on the table. From Monte Sano you can see the arsenal, the river and downtown at once. Contacts match components Calder has already catalogued.',
        'Run the full team package and document the chain before the next test fire washes the scope.'
      ],
      assetsBlurb: 'Reaper, lure, cannon and autonomous ground team (place staging in pre-shift; G recalls them).',
      threatBlurb: 'Full density across the whole valley.',
      airBaseBlurb: 'Huntsville International remains your divert.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 6, intervalMin: 12, intervalJitter: 6, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1.15 }
    }
  ]
};
