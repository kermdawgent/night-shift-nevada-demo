// Data-driven map: Hickory, North Carolina (AO-NORTH CAROLINA — HICKORY).
// Blue Ridge foothills: Grandfather Mountain and Linville Gorge in the west,
// Brown Mountain ridge, and the Catawba through Lake Hickory. Twist: Brown
// Mountain Lights are decoys, worth nothing and sometimes traps.

export const northcarolina = {
  id: 'northcarolina',
  feedChannel: 'CIVNET-NC-I40',
  reaperStart: { x: 0, z: 28 },
  trafficMax: 12,
  thinAir: true,
  ridgeHide: true,
  climbScale: 0.8,
  heatScale: 1.1,
  biome: {
    terrainLow: 0x1a2013,
    terrainMid: 0x30371f,
    terrainHigh: 0x50543c,
    snow: 0x8a95a5,
    snowHeight: 40,
    river: 0x0a1c26,
    riverMap: 0x123642,
    fog: 0x07090c,
    background: 0x04060a
  },
  terrain: { recipe: 'blue-ridge' },
  river: { id: 'catawba', width: 8, carveWidth: 16, carve: -3.4, center: 'catawba' },
  lakes: [
    { id: 'hickory', name: 'LAKE HICKORY', x: 85, z: -75, rx: 90, rz: 34, bed: -3.6 }
  ],
  streams: [],
  decoys: {
    count: 4,
    x: -150,
    z: 50,
    radius: 42,
    scoreHeat: 8,
    trapHeat: 12
  },
  specialZones: [],
  landmarks: [
    { kind: 'peak', name: 'GRANDFATHER MOUNTAIN', x: -205, z: -145 },
    { kind: 'peak', name: 'BROWN MOUNTAIN LIGHTS', x: -150, z: 50 },
    { kind: 'label', name: 'LINVILLE GORGE', x: -185, z: -20, h: 3 },
    { kind: 'label', name: 'LAKE HICKORY', x: 80, z: -70, h: 3 },
    { kind: 'label', name: 'CATAWBA RIVER', x: 40, z: -30, h: 3 },
    { kind: 'runway', name: 'HICKORY REGIONAL', x: 0, z: 28, heading: 0.1, length: 44, width: 5 }
  ],
  airBase: {
    id: 'hickory-regional',
    name: 'HICKORY REGIONAL',
    x: 0,
    z: 28,
    heading: 0.1,
    runway: 44
  },
  level: {
    name: 'AO-NORTH CAROLINA — HICKORY',
    superHighways: [
      { id: 'SH-A', p0: { x: -280, y: 50, z: -280 }, c: { x: -180, y: 52, z: 0 }, p1: { x: -240, y: 54, z: 280 } },
      { id: 'SH-B', p0: { x: -120, y: 44, z: -300 }, c: { x: -40, y: 42, z: 40 }, p1: { x: 80, y: 44, z: 300 } },
      { id: 'SH-C', p0: { x: 300, y: 40, z: -120 }, c: { x: 90, y: 42, z: 40 }, p1: { x: -200, y: 48, z: 120 } }
    ],
    roads: [
      {
        id: 'I-40', label: 'I-40', traffic: true, lamps: true, width: 2.2,
        points: [
          { x: -300, z: 120 }, { x: -190, z: 100 }, { x: -90, z: 95 },
          { x: -30, z: 62 }, { x: 40, z: 45 }, { x: 110, z: 40 },
          { x: 200, z: 28 }, { x: 300, z: 20 }
        ]
      },
      {
        id: 'US-321', label: 'US-321', traffic: true, lamps: true, width: 1.6,
        points: [
          { x: 0, z: -300 }, { x: 0, z: -165 }, { x: 22, z: -60 },
          { x: 40, z: 45 }, { x: 80, z: 90 }, { x: 125, z: 105 }, { x: 140, z: 300 }
        ]
      },
      {
        id: 'US-64', label: 'US-64', traffic: false, lamps: true, width: 1.3,
        points: [{ x: -90, z: 95 }, { x: -150, z: 50 }, { x: -185, z: -20 }]
      },
      {
        id: 'NC-16', label: 'NC-16', traffic: false, lamps: true, width: 1.3,
        points: [{ x: 40, z: 45 }, { x: 100, z: -20 }, { x: 145, z: -60 }, { x: 150, z: -160 }]
      },
      {
        id: 'FIELD-RD', label: 'AIRPORT RD', traffic: false, width: 1.0,
        points: [{ x: 0, z: 28 }, { x: 20, z: 38 }, { x: 40, z: 45 }]
      }
    ],
    populatedZones: [
      {
        id: 'hickory', name: 'HICKORY', kind: 'town', pop: 43000,
        x: 40, z: 45, radius: 42, weight: 1.3, blocks: 110, highrise: true,
        skyline: { high: 2, mid: 8 },
        mainStreet: { roadId: 'I-40', from: { x: 5, z: 55 }, to: { x: 80, z: 42 } }
      },
      {
        id: 'morganton', name: 'MORGANTON', kind: 'town', pop: 17000,
        x: -90, z: 95, radius: 30, weight: 1.0, blocks: 50,
        mainStreet: { roadId: 'I-40', from: { x: -112, z: 98 }, to: { x: -68, z: 90 } }
      },
      {
        id: 'lenoir', name: 'LENOIR', kind: 'town', pop: 18000,
        x: 0, z: -165, radius: 30, weight: 1.0, blocks: 50,
        mainStreet: { roadId: 'US-321', from: { x: 0, z: -185 }, to: { x: 0, z: -145 } }
      },
      {
        id: 'conover', name: 'CONOVER', kind: 'town', pop: 8400,
        x: 145, z: 28, radius: 22, weight: 0.8, blocks: 24
      },
      {
        id: 'newton', name: 'NEWTON', kind: 'town', pop: 13000,
        x: 125, z: 105, radius: 24, weight: 0.85, blocks: 30,
        mainStreet: { roadId: 'US-321', from: { x: 115, z: 100 }, to: { x: 135, z: 112 } }
      },
      { id: 'granite', name: 'GRANITE FALLS', kind: 'homestead', pop: 4800, x: -10, z: -105, radius: 14, weight: 0.4, blocks: 8 },
      { id: 'linville', name: 'LINVILLE', kind: 'homestead', pop: 250, x: -170, z: -75, radius: 11, weight: 0.28, blocks: 4 }
    ]
  },
  missions: [
    {
      id: 'H1',
      index: 0,
      title: 'NIGHT 1 — FOOTHILLS',
      kicker: 'Work the valley. Keep Hickory dark.',
      body: [
        'Welcome to the Catawba valley. The Blue Ridge wall is on the west: Grandfather Mountain high in the north-west, Linville Gorge cut below it, and the Brown Mountain ridge to the south-west. Hickory sits on I-40 with Lake Hickory to the north-east, Morganton to the west, Lenoir north, Conover and Newton east and south-east.',
        'Tonight is eyes only. The contacts hide in the western ridges and the FLIR will not see through a mountain. Do not light up Hickory or I-40.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod. Climb rate slightly reduced.',
      threatBlurb: 'Quiet valley. Contacts hug the ridges and the gorge. Terrain masks line of sight.',
      airBaseBlurb: 'Hickory Regional is online west of town. A lost bird can divert there.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.7 }
    },
    {
      id: 'H2',
      index: 1,
      title: 'NIGHT 2 — BROWN MOUNTAIN',
      kicker: 'Not every light on the ridge is a contact.',
      body: [
        'The Brown Mountain Lights are back on the ridge south-west of Linville. They look like contacts and they are worth nothing. Do not waste time or heat on them. You are cleared to place a P3 lure; put it in the valley, not on the ridge.',
        'A real landing in view of Hickory or Morganton still goes straight to the feed. Draw the real contacts down into the foothills, away from I-40.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure unlocked (place in pre-shift, arm with L).',
      threatBlurb: 'Evasive and prismatic targets, plus Brown Mountain decoys that look like contacts.',
      airBaseBlurb: 'Hickory Regional is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 13, intervalJitter: 6, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.85 }
    },
    {
      id: 'H3',
      index: 2,
      title: 'NIGHT 3 — DECOY TRAP',
      kicker: 'Weapons free. Do not waste the gun on the lights.',
      body: [
        'Crimson-class contacts are in the AO and you have a cannon. A shot near Hickory or along I-40 will carry for miles. Shooting the Brown Mountain Lights is worse: the locals see you firing at the ridge and the feed will run it.',
        'The lights can also lure you into a ridge shadow. If the track goes dark, climb out and let the real contacts come to you.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon unlocked (place in pre-shift, arm with F).',
      threatBlurb: 'Crimson contacts will pursue and hide. Decoys cost heat if you engage them.',
      airBaseBlurb: 'Hickory Regional is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 10, intervalJitter: 5, seedCount: 3, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 0.95 }
    },
    {
      id: 'H4',
      index: 3,
      title: 'NIGHT 4 — BLUE RIDGE',
      kicker: 'Full incursion. They live in the western ridges.',
      body: [
        'Full spawn table, all assets released. The ground team can secure a landing in the foothills, but a convoy down I-40 or through Hickory will be live before it reaches the gate.',
        'Keep the lure and the gun for the real contacts. The lights on Brown Mountain will keep drifting; ignore them, and bring the bird home to Hickory Regional.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon. Ground team unlocked (place staging in pre-shift; the team recovers landings and wrecks on its own. G recalls them to staging).',
      threatBlurb: 'Full spawn table. Aggressive ridge-hiding. Brown Mountain decoys remain active.',
      airBaseBlurb: 'Hickory Regional remains online. A lost bird can still divert if it gets off the mountain.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 7, intervalMin: 7, intervalJitter: 4, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1.05 }
    }
  ]
};
