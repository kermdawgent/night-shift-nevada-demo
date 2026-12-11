// Data-driven map: Fort Sill / Lawton, Oklahoma (AO-OKLAHOMA — FORT SILL).
// Compressed layout: Lawton south of the post, I-44 on the east, US-62 west
// to Cache, Medicine Park and Lake Lawtonka to the NW, Wichita granite knobs
// and Mount Scott beyond, artillery ranges west of the cantonment.

export const oklahoma = {
  id: 'oklahoma',
  feedChannel: 'CIVNET-OK-44',
  reaperStart: { x: 5, z: 5 },
  trafficMax: 11,
  biome: {
    terrainLow: 0x1b1a14,
    terrainMid: 0x2c291e,
    terrainHigh: 0x4a4538,
    river: 0x0a1d22,
    riverMap: 0x133a40,
    fog: 0x07080c,
    background: 0x04050a
  },
  terrain: { recipe: 'fort-sill' },
  river: { id: 'medicine', width: 5, carveWidth: 10, carve: -3.2, center: 'medicine' },
  lakes: [
    { id: 'lawtonka', name: 'LAKE LAWTONKA', x: -40, z: -150, rx: 40, rz: 34, bed: -2.3 }
  ],
  specialZones: [
    {
      id: 'west-range',
      name: 'WEST RANGE',
      kind: 'restricted',
      safeEngage: true,
      fireMask: true,
      x: -140,
      z: 10,
      radius: 95
    },
    {
      id: 'quanah-range',
      name: 'QUANAH RANGE',
      kind: 'restricted',
      safeEngage: true,
      fireMask: true,
      x: -80,
      z: -70,
      radius: 60
    }
  ],
  // Real-time windows inside the 180s shift. Briefed as scheduled fire periods.
  fireWindows: [
    { start: 18, end: 58, label: 'EVENING FIRE' },
    { start: 100, end: 148, label: 'MIDNIGHT FIRE' }
  ],
  landmarks: [
    { kind: 'peak', name: 'MOUNT SCOTT', x: -125, z: -165 }
  ],
  airBase: {
    id: 'postfield',
    name: 'HENRY POST AAF',
    x: 5,
    z: 5,
    heading: -0.2,
    runway: 50
  },
  level: {
    name: 'AO-OKLAHOMA — FORT SILL',
    superHighways: [
      // Over the west / Quanah ranges (weapons-free, fire-window mask)
      { id: 'SH-A', p0: { x: -300, y: 46, z: 200 }, c: { x: -140, y: 44, z: 0 }, p1: { x: -280, y: 50, z: -220 } },
      // Along the Wichita knobs and Mount Scott
      { id: 'SH-B', p0: { x: -300, y: 50, z: -80 }, c: { x: -130, y: 48, z: -170 }, p1: { x: 40, y: 52, z: -300 } },
      // Prairie hop that can drift over I-44 and Lawton (heat)
      { id: 'SH-C', p0: { x: 80, y: 42, z: 300 }, c: { x: 90, y: 44, z: 40 }, p1: { x: 200, y: 48, z: -300 } }
    ],
    roads: [
      {
        id: 'I-44', label: 'I-44', traffic: true, lamps: true, width: 2.1,
        points: [
          { x: 110, z: 300 }, { x: 100, z: 180 }, { x: 92, z: 90 },
          { x: 88, z: 10 }, { x: 95, z: -80 }, { x: 110, z: -200 }, { x: 130, z: -300 }
        ]
      },
      {
        id: 'US-62', label: 'US-62', traffic: true, lamps: true, width: 1.7,
        points: [
          { x: 300, z: 140 }, { x: 160, z: 130 }, { x: 50, z: 125 },
          { x: -40, z: 110 }, { x: -170, z: 85 }, { x: -300, z: 70 }
        ]
      },
      {
        id: 'SH-49', label: 'SH-49', traffic: false, lamps: true, width: 1.2,
        points: [
          { x: 88, z: 10 }, { x: 20, z: -40 }, { x: -45, z: -95 }, { x: -40, z: -150 }
        ]
      },
      {
        id: 'CACHE-RD', label: 'CACHE RD', traffic: false, width: 1.1,
        points: [{ x: -40, z: 110 }, { x: -80, z: 40 }, { x: -140, z: 10 }]
      },
      {
        id: 'POST-RD', label: 'SHERIDAN RD', traffic: false, lamps: true, width: 1.2,
        points: [{ x: 50, z: 125 }, { x: 20, z: 60 }, { x: 5, z: 5 }, { x: 0, z: -40 }]
      },
      {
        id: 'SCOTT-RD', label: 'MT SCOTT RD', traffic: false, width: 0.9,
        points: [{ x: -45, z: -95 }, { x: -90, z: -130 }, { x: -125, z: -165 }]
      }
    ],
    populatedZones: [
      {
        id: 'lawton', name: 'LAWTON', kind: 'town', pop: 16000,
        x: 50, z: 130, radius: 50, weight: 1.2, blocks: 72, highrise: true,
        skyline: { high: 10, mid: 8 },
        mainStreet: { roadId: 'US-62', from: { x: 10, z: 128 }, to: { x: 90, z: 132 } }
      },
      {
        id: 'medicinepark', name: 'MEDICINE PARK', kind: 'town', pop: 420,
        x: -45, z: -95, radius: 16, weight: 0.5, blocks: 14,
        mainStreet: { roadId: 'SH-49', from: { x: -25, z: -80 }, to: { x: -50, z: -110 } }
      },
      {
        id: 'cache', name: 'CACHE', kind: 'town', pop: 2800,
        x: -170, z: 85, radius: 22, weight: 0.75, blocks: 26,
        mainStreet: { roadId: 'US-62', from: { x: -190, z: 80 }, to: { x: -150, z: 90 } }
      },
      {
        id: 'artilleryvillage', name: 'ARTILLERY VILLAGE', kind: 'facility', pop: 80,
        x: -15, z: -20, radius: 14, weight: 0.12, blocks: 8
      }
    ]
  },
  missions: [
    {
      id: 'L1',
      index: 0,
      title: 'NIGHT 1 — POST WATCH',
      kicker: 'Lawton is the heat. The ranges are the quiet.',
      body: [
        'Welcome to Fort Sill. Lawton sits on the south edge of the post, tight against I-44 and US-62 — a real city, with the hull to match. Cache is west on 62, Medicine Park is up by Lake Lawtonka, and the Wichita knobs and Mount Scott close the north-west.',
        'Tonight is eyes only. Work the West Range and the refuge. Do not loiter over Lawton. Henry Post AAF is your divert field.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod.',
      threatBlurb: 'Quiet prairie. Passive contacts, occasional evasive. Lawton and I-44 are the heat risk.',
      airBaseBlurb: 'Henry Post AAF on Fort Sill is online. A lost bird can divert there.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.65 }
    },
    {
      id: 'L2',
      index: 1,
      title: 'NIGHT 2 — DRAW TO THE RANGE',
      kicker: 'Lure is cleared. Pull them off the interstate.',
      body: [
        'Contacts are starting to hug I-44. You are cleared to place a P3 lure during pre-shift. Put it on the West Range or in the lee of the Wichitas, not over Lawton.',
        'A cooperative landing on the range stays off CIVNET. A landing in view of Cache or Medicine Park will not.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure unlocked (place in pre-shift, arm with L).',
      threatBlurb: 'Evasive and prismatic targets. Keep the show west of the post.',
      airBaseBlurb: 'Henry Post AAF is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 13, intervalJitter: 6, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.8 }
    },
    {
      id: 'L3',
      index: 2,
      title: 'NIGHT 3 — THUNDER WINDOW',
      kicker: 'The range is scheduled hot. Let their guns cover yours.',
      body: [
        'Crimson-class contacts are in the AO. You have a cannon. West Range and Quanah Range are restricted boxes: engagement there is cleared. When a scheduled fire window is open, artillery thunder will mask a cannon shot on those ranges — Lawton will not pick it out of the noise.',
        'Outside a window, a shot still carries. Watch the console for RANGE HOT. Do not fire in view of Lawton or I-44 either way.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon unlocked (place in pre-shift, arm with F).',
      threatBlurb: 'Crimson will pursue. Fire windows mask cannon heat on the ranges only.',
      airBaseBlurb: 'Henry Post AAF is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 10, intervalJitter: 5, seedCount: 3, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 0.9 }
    },
    {
      id: 'L4',
      index: 3,
      title: 'NIGHT 4 — PRAIRIE NIGHT',
      kicker: 'The city is awake. Wait for the guns, then finish it.',
      body: [
        'Full incursion, all assets released. The ground team can secure a landing on the West Range, but a run through downtown Lawton will trend before you reach Post Field.',
        'Henry Post stays up — this is still a live Army airfield — but the interstate is packed. Use the midnight fire window. If you lose the bird over the city, the civilians will find it first.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon. Ground team unlocked (place staging in pre-shift; the team recovers landings and wrecks on its own. G recalls them to staging).',
      threatBlurb: 'Full spawn table. Heavy I-44 and Lawton traffic. Fire windows still mask range shots.',
      airBaseBlurb: 'Henry Post AAF remains online. A lost bird can still divert — if you can get it off the city.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 7, intervalMin: 7, intervalJitter: 4, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1 }
    }
  ]
};
