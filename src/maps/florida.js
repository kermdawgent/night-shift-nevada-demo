// AO-FLORIDA — JACKSONVILLE. Coastal staging, storms, offshore teaser.
export const florida = {
  id: 'florida',
  feedChannel: 'CIVNET-FL-95',
  reaperStart: { x: -160, z: 35 },
  trafficMax: 22,
  heatScale: 1.4,
  usoDip: true,
  biome: {
    terrainLow: 0x1a1a12, terrainMid: 0x2e2c1e, terrainHigh: 0x4a4430,
    river: 0x0a1c24, riverMap: 0x163844, fog: 0x090a0c, background: 0x04060a
  },
  terrain: { recipe: 'st-johns' },
  river: null,
  streams: [
    {
      id: 'stjohns', name: 'ST. JOHNS RIVER', width: 7,
      points: [
        { x: -30, z: 300 }, { x: -20, z: 200 }, { x: -25, z: 120 }, { x: -5, z: 60 },
        { x: 0, z: 25 }, { x: 40, z: 5 }, { x: 90, z: -15 }, { x: 140, z: -25 }, { x: 170, z: -30 }
      ]
    }
  ],
  lakes: [{ id: 'marsh', name: 'TIMUCUAN MARSH', x: 120, z: -90, rx: 48, rz: 26, bed: -1 }],
  sandFields: [
    {
      id: 'beach-strip', name: 'ATLANTIC BEACH', color: 0xd8cfa8,
      points: [{ x: 200, z: -250 }, { x: 204, z: -100 }, { x: 202, z: 50 }, { x: 205, z: 200 }, { x: 205, z: 300 }],
      width: 14
    }
  ],
  storms: [
    { x: 150, z: -40, radius: 42, vx: -1.2, vz: 0.6 },
    { x: 40, z: 120, radius: 36, vx: 0.8, vz: -0.5 },
    { x: -80, z: -60, radius: 48, vx: 1.0, vz: 0.7 }
  ],
  specialZones: [
    { id: 'nasjax', name: 'NAS JACKSONVILLE', x: -30, z: 90, radius: 26 },
    { id: 'mayport', name: 'NS MAYPORT', x: 175, z: -15, radius: 20 }
  ],
  landmarks: [
    { kind: 'runway', x: -30, z: 90, length: 60, width: 5, heading: 0.8, name: 'NAS JAX' },
    { kind: 'runway', x: -160, z: 35, length: 60, width: 5, heading: 0.3, name: 'CECIL FIELD' },
    { kind: 'plant', x: 175, z: -15, name: 'MAYPORT', h: 5 },
    { kind: 'bridge', x: 0, z: 30, length: 30, name: 'MAIN ST BRIDGE' },
    { kind: 'bridge', x: 28, z: 12, length: 28, name: 'MATHEWS BRIDGE' }
  ],
  airBase: { id: 'cecil', name: 'CECIL FIELD', x: -160, z: 35, heading: 0.3, runway: 60 },
  level: {
    name: 'AO-FLORIDA — JACKSONVILLE',
    superHighways: [
      { id: 'SH-A', p0: { x: -300, y: 42, z: -120 }, c: { x: -20, y: 40, z: 20 }, p1: { x: 190, y: 44, z: 40 } },
      { id: 'SH-B', p0: { x: 300, y: 40, z: -200 }, c: { x: 120, y: 44, z: -30 }, p1: { x: -40, y: 46, z: 300 } },
      { id: 'SH-C', p0: { x: -10, y: 40, z: -300 }, c: { x: 0, y: 42, z: 40 }, p1: { x: 20, y: 44, z: 300 } }
    ],
    roads: [
      {
        id: 'I-95', label: 'I-95', traffic: true, lamps: true, width: 1.8,
        points: [{ x: -10, z: -300 }, { x: -5, z: 0 }, { x: 0, z: 100 }, { x: 10, z: 300 }]
      },
      {
        id: 'I-10', label: 'I-10', traffic: true, lamps: true, width: 1.8,
        points: [{ x: -300, z: 55 }, { x: -120, z: 60 }, { x: -5, z: 50 }, { x: 120, z: 55 }]
      },
      {
        id: 'A1A', label: 'A1A', traffic: true, lamps: true, width: 1.2,
        points: [{ x: 195, z: -250 }, { x: 190, z: -40 }, { x: 195, z: 150 }]
      },
      {
        id: 'BEACH-BLVD', label: 'BEACH BLVD', traffic: true, lamps: true, width: 1.3,
        points: [{ x: 0, z: 40 }, { x: 100, z: 50 }, { x: 190, z: 55 }]
      }
    ],
    populatedZones: [
      {
        id: 'downtown', name: 'DOWNTOWN JACKSONVILLE', kind: 'town', pop: 950000,
        x: 0, z: 25, radius: 62, weight: 1.6, blocks: 230, highrise: true,
        skyline: { high: 40, mid: 30 },
        mainStreet: { roadId: 'I-95', from: { x: -5, z: -10 }, to: { x: 0, z: 70 } }
      },
      {
        id: 'beaches', name: 'JACKSONVILLE BEACH', kind: 'town', pop: 23000,
        x: 188, z: 55, radius: 28, weight: 1.1, blocks: 44,
        mainStreet: { roadId: 'BEACH-BLVD', from: { x: 150, z: 52 }, to: { x: 190, z: 55 } }
      },
      {
        id: 'orangepark', name: 'ORANGE PARK', kind: 'town', pop: 9000,
        x: -50, z: 130, radius: 22, weight: 0.8, blocks: 28
      }
    ]
  },
  missions: [
    {
      id: 'F1', index: 0,
      title: 'NIGHT 1 — RIVER CITY STILLS',
      kicker: 'Bridges, highrises and contacts over water.',
      body: [
        'Welcome to Jacksonville. The St. Johns wraps the downtown core under the Main Street and Mathews bridges, and I-95 and I-10 cross at the heart of the city. The Atlantic beaches run along A1A to the east.',
        'N. Calder wants contacts over the water on tape. Eyes only tonight. Keep the pod off downtown and use the river as your lane.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod.',
      threatBlurb: 'Light contact traffic over a very bright city.',
      airBaseBlurb: 'Cecil Field is online as your divert.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.7 }
    },
    {
      id: 'F2', index: 1,
      title: 'NIGHT 2 — STORM LINE',
      kicker: 'Thunderstorm cells drift through.',
      body: [
        'Cells roll in from the Atlantic and wash the pod in rain. Contacts use the weather. The lure is now available.',
        'Fly around the cells when you can and work the clear lanes between them.'
      ],
      assetsBlurb: 'Reaper plus the signal lure.',
      threatBlurb: 'Contacts hide in storm cells.',
      airBaseBlurb: 'Cecil Field remains your divert.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 16, intervalJitter: 8, seedCount: 3, tierTable: ['passive', 'passive', 'evasive', 'evasive'], speedScale: 0.85 }
    },
    {
      id: 'F3', index: 2,
      title: 'NIGHT 3 — MAYPORT APPROACH',
      kicker: 'Naval traffic, beaches and marsh shallows.',
      body: [
        'Contacts shadow the naval traffic into Mayport and dive offshore when pressed. The cannon is cleared tonight.',
        'Beach crowds and the marsh make a messy backdrop. RangeAffairs wants zero collateral near A1A.'
      ],
      assetsBlurb: 'Reaper, lure and wing cannon.',
      threatBlurb: 'Faster contacts diving toward open water.',
      airBaseBlurb: 'Cecil Field remains your divert.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 14, intervalJitter: 7, seedCount: 3, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 1.0 }
    },
    {
      id: 'F4', index: 3,
      title: 'NIGHT 4 — LITTORAL STAGING',
      kicker: 'Something large sits offshore.',
      body: [
        'Everything CEDAR has is on the table. Sonar returns offshore show something very large holding below the surface line, and contacts keep staging toward it. Calder will not say what it is.',
        'CEDAR says the Shelf file is still sealed. Finish the chain first, then ask again.'
      ],
      assetsBlurb: 'Reaper, lure, cannon and autonomous ground team (place staging in pre-shift; G recalls them).',
      threatBlurb: 'Full density along the coast. An unidentified mass lies offshore.',
      airBaseBlurb: 'Cecil Field remains your divert.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 7, intervalMin: 11, intervalJitter: 6, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1.2 }
    }
  ]
};
