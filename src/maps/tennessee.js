// AO-TENNESSEE — OAK RIDGE. Ridge-and-valley, Y-12 restricted, valley fog.
export const tennessee = {
  id: 'tennessee',
  feedChannel: 'CIVNET-TN-RIDGE',
  reaperStart: { x: 90, z: 120 },
  trafficMax: 14,
  heatScale: 1.1,
  thinAir: true,
  ridgeHide: true,
  valleyFog: true,
  biome: {
    terrainLow: 0x121a12, terrainMid: 0x22301f, terrainHigh: 0x3a4630,
    river: 0x0a1c24, riverMap: 0x163844, fog: 0x080b0c, background: 0x04060a
  },
  terrain: { recipe: 'ridge-valley' },
  river: null,
  streams: [
    {
      id: 'clinch', name: 'CLINCH RIVER', width: 4.2,
      points: [
        { x: -230, z: -120 }, { x: -170, z: -40 }, { x: -120, z: 30 },
        { x: -60, z: 70 }, { x: 0, z: 85 }, { x: 50, z: 70 }, { x: 80, z: 55 }
      ]
    }
  ],
  lakes: [{ id: 'melton', name: 'MELTON HILL LAKE', x: 80, z: 55, rx: 38, rz: 16, bed: -5 }],
  fogWindows: [
    { start: 20, end: 60, label: 'HOLLOW FOG' },
    { start: 105, end: 150, label: 'HOLLOW FOG' }
  ],
  specialZones: [
    { id: 'y12', name: 'Y-12 RESTRICTED', x: 25, z: -15, radius: 22, noFly: 'y12', heatPerSec: 0.9, scorePerSec: 2 },
    { id: 'ornl', name: 'ORNL', x: -25, z: 25, radius: 16 },
    { id: 'k25', name: 'K-25 / ETTP', x: -95, z: 45, radius: 18 },
    { id: 'tn-forest', kind: 'forest', x: 10, z: -60, radius: 50 }
  ],
  landmarks: [
    { kind: 'plant', x: 25, z: -15, name: 'Y-12', h: 6 },
    { kind: 'plant', x: -25, z: 25, name: 'ORNL', h: 5 },
    { kind: 'plant', x: -95, z: 45, name: 'K-25', h: 5 },
    { kind: 'tower', x: 140, z: 155, name: 'KNOXVILLE', h: 14 },
    { kind: 'peak', x: 250, z: 90, name: 'THE SMOKIES', h: 30 },
    { kind: 'runway', x: 90, z: 120, length: 56, width: 5, heading: 0.5, name: 'MCGHEE TYSON' },
    { kind: 'runway', x: -10, z: -10, length: 28, width: 3, heading: 0.3, name: 'OAK RIDGE ARPT' }
  ],
  airBase: { id: 'mcghee', name: 'MCGHEE TYSON ANGB', x: 90, z: 120, heading: 0.5, runway: 56 },
  level: {
    name: 'AO-TENNESSEE — OAK RIDGE',
    superHighways: [
      { id: 'SH-A', p0: { x: -300, y: 42, z: -120 }, c: { x: -60, y: 40, z: 0 }, p1: { x: 40, y: 44, z: -20 } },
      { id: 'SH-B', p0: { x: 60, y: 40, z: -300 }, c: { x: 90, y: 42, z: 60 }, p1: { x: 150, y: 46, z: 300 } },
      { id: 'SH-C', p0: { x: 300, y: 40, z: 40 }, c: { x: 160, y: 44, z: 120 }, p1: { x: -50, y: 42, z: 160 } }
    ],
    roads: [
      {
        id: 'I-40', label: 'I-40', traffic: true, lamps: true, width: 1.8,
        points: [{ x: -300, z: 20 }, { x: -100, z: 60 }, { x: 80, z: 110 }, { x: 140, z: 150 }, { x: 300, z: 170 }]
      },
      {
        id: 'I-75', label: 'I-75', traffic: true, lamps: true, width: 1.8,
        points: [{ x: 60, z: -300 }, { x: 40, z: -80 }, { x: 80, z: 60 }, { x: 140, z: 150 }, { x: 200, z: 300 }]
      },
      {
        id: 'TN-61', label: 'TN-61', traffic: true, lamps: true, width: 1.2,
        points: [{ x: -100, z: 45 }, { x: -25, z: 25 }, { x: 10, z: 0 }, { x: 25, z: -15 }]
      },
      {
        id: 'TN-95', label: 'TN-95', traffic: false, lamps: true, width: 1.1,
        points: [{ x: 10, z: 0 }, { x: 40, z: 40 }, { x: 60, z: 100 }]
      }
    ],
    populatedZones: [
      {
        id: 'knoxville', name: 'KNOXVILLE', kind: 'town', pop: 190000,
        x: 140, z: 155, radius: 52, weight: 1.35, blocks: 150, highrise: true,
        skyline: { high: 8, mid: 18 },
        mainStreet: { roadId: 'I-40', from: { x: 110, z: 142 }, to: { x: 175, z: 158 } }
      },
      {
        id: 'oakridge', name: 'OAK RIDGE', kind: 'town', pop: 31000,
        x: 10, z: 0, radius: 22, weight: 0.8, blocks: 36,
        mainStreet: { roadId: 'TN-61', from: { x: -25, z: 25 }, to: { x: 25, z: -15 } }
      },
      {
        id: 'clinton', name: 'CLINTON', kind: 'town', pop: 10000,
        x: 45, z: -45, radius: 12, weight: 0.6, blocks: 18
      }
    ]
  },
  missions: [
    {
      id: 'T1', index: 0,
      title: 'NIGHT 1 — RIDGE WATCH',
      kicker: 'Hollows hide contacts. Y-12 is off limits.',
      body: [
        'Welcome to Oak Ridge. The Clinch River bends below the ridges; I-40 and I-75 meet at Knoxville to the south-east. Y-12, ORNL and K-25 sit in the valley, and the ridge-and-valley terrain hides heat from your pod.',
        'N. Calder of CEDAR wants stills from Black Oak Ridge. Pinyon says stay out of Y-12: the no-fly box bleeds heat and score every second you linger. Eyes only tonight.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod.',
      threatBlurb: 'Sparse contacts, ridgeline masking. Y-12 airspace is restricted.',
      airBaseBlurb: 'McGhee Tyson ANGB is online as your divert.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.7 }
    },
    {
      id: 'T2', index: 1,
      title: 'NIGHT 2 — HOLLOW FOG',
      kicker: 'Fog fills the valleys on a schedule.',
      body: [
        'CEDAR wants K-25 footage. Valley fog rolls in on a timetable and blinds the pod; contacts use it. The lure is now yours to deploy.',
        'Climb above the fog when the window opens and work the ridge edges. Calder asks that nothing touches the Y-12 fence.'
      ],
      assetsBlurb: 'Reaper plus the signal lure.',
      threatBlurb: 'Evasive contacts hide in fog windows.',
      airBaseBlurb: 'McGhee Tyson ANGB remains your divert.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 16, intervalJitter: 8, seedCount: 3, tierTable: ['passive', 'passive', 'evasive', 'evasive'], speedScale: 0.85 }
    },
    {
      id: 'T3', index: 2,
      title: 'NIGHT 3 — Y-12 PERIMETER',
      kicker: 'Cannon discipline near the plant.',
      body: [
        'RangeAffairs flags three ridge access points around Y-12. Contacts probe the perimeter and then fade into the trees.',
        'The cannon is cleared tonight, but any burst inside the no-fly box costs you heavily. Pinyon is watching the log.'
      ],
      assetsBlurb: 'Reaper, lure and wing cannon.',
      threatBlurb: 'Faster contacts probing the restricted perimeter.',
      airBaseBlurb: 'McGhee Tyson ANGB remains your divert.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 14, intervalJitter: 7, seedCount: 3, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 1.0 }
    },
    {
      id: 'T4', index: 3,
      title: 'NIGHT 4 — SMOKIES WALL',
      kicker: 'Full team tasking along the Smokies shadow.',
      body: [
        'Everything CEDAR has is on the table. Contacts stage along the Smokies wall with Knoxville glow at your back and fog on the valley floor.',
        'Run the full team package. Calder wants the whole chain documented before dawn, and Y-12 still does not exist for you.'
      ],
      assetsBlurb: 'Reaper, lure, cannon and autonomous ground team (place staging in pre-shift; G recalls them).',
      threatBlurb: 'Full density. Fog and ridges favor the contacts.',
      airBaseBlurb: 'McGhee Tyson ANGB remains your divert.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 6, intervalMin: 12, intervalJitter: 6, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1.15 }
    }
  ]
};
