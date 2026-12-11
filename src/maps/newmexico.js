// Data-driven map: Truth or Consequences / Rio Grande valley (AO-NEW MEXICO).
// Geography is compressed and simplified, but the relative layout is meant to
// feel familiar: river and I-25 north-south, Elephant Butte north of town,
// Caballo and Hatch to the south, Jornada and White Sands to the east.

export const newmexico = {
  id: 'newmexico',
  feedChannel: 'CIVNET-NM-25',
  reaperStart: { x: 255, z: 30 },
  trafficMax: 10,
  biome: {
    terrainLow: 0x1c1814,
    terrainMid: 0x2e2720,
    terrainHigh: 0x4a4338,
    river: 0x0c2830,
    riverMap: 0x1a5560,
    fog: 0x06080c,
    background: 0x04060a
  },
  terrain: { recipe: 'rio-grande' },
  river: {
    id: 'riogrande',
    width: 10,
    carveWidth: 20,
    carve: -5.0,
    // Mostly N-S, east of I-25
    centerX: 'rio'
  },
  lakes: [
    // Elephant Butte Lake, elongated N-S, north of T or C
    { id: 'elephantbutte', name: 'ELEPHANT BUTTE LAKE', x: 70, z: -110, rx: 48, rz: 115, bed: -2.4 },
    // Caballo Lake, smaller, south along the river
    { id: 'caballo', name: 'CABALLO LAKE', x: 42, z: 175, rx: 30, rz: 58, bed: -2.2 }
  ],
  specialZones: [
    {
      id: 'wsmr',
      name: 'WHITE SANDS MISSILE RANGE',
      kind: 'restricted',
      safeEngage: true,
      x: 250,
      z: 50,
      radius: 95
    }
  ],
  landmarks: [
    { kind: 'runway', name: 'SPACEPORT AMERICA', x: 175, z: 95, heading: 0.35, length: 52, width: 5 }
  ],
  airBase: {
    id: 'wsmr-aux',
    name: 'RANGE AUX-3',
    x: 255,
    z: 30,
    heading: 0.05,
    runway: 48
  },
  level: {
    name: 'AO-NEW MEXICO — T OR C',
    superHighways: [
      // Jornada del Muerto, quiet desert east of the river
      { id: 'SH-A', p0: { x: 150, y: 48, z: 300 }, c: { x: 170, y: 44, z: 20 }, p1: { x: 130, y: 52, z: -300 } },
      // Over the missile range (weapons-free airspace)
      { id: 'SH-B', p0: { x: 300, y: 50, z: -200 }, c: { x: 240, y: 46, z: 40 }, p1: { x: 300, y: 55, z: 280 } },
      // Valley-adjacent, can drift toward I-25 (heat)
      { id: 'SH-C', p0: { x: -80, y: 42, z: -300 }, c: { x: -20, y: 48, z: 10 }, p1: { x: -60, y: 50, z: 300 } }
    ],
    roads: [
      {
        id: 'I-25', label: 'I-25', traffic: true, lamps: true, width: 2.0,
        points: [
          { x: -6, z: -300 }, { x: -10, z: -180 }, { x: -14, z: -80 },
          { x: -18, z: 20 }, { x: -16, z: 80 }, { x: -12, z: 170 },
          { x: -18, z: 255 }, { x: -14, z: 300 }
        ]
      },
      {
        id: 'NM-51', label: 'NM-51', traffic: false, lamps: false, width: 1.2,
        points: [
          { x: -40, z: 20 }, { x: 30, z: 16 }, { x: 110, z: 20 },
          { x: 155, z: 50 }, { x: 175, z: 95 }
        ]
      },
      {
        id: 'NM-179', label: 'NM-179', traffic: false, width: 1.0,
        points: [{ x: -18, z: -20 }, { x: 15, z: -70 }, { x: 40, z: -90 }]
      },
      {
        id: 'NM-187', label: 'NM-187', traffic: false, width: 1.0,
        points: [{ x: -12, z: 170 }, { x: 20, z: 175 }, { x: 42, z: 200 }]
      },
      {
        id: 'NM-152', label: 'NM-152', traffic: false, width: 1.0,
        points: [{ x: -16, z: 80 }, { x: -90, z: 110 }, { x: -180, z: 140 }]
      },
      {
        id: 'DATE-ST', label: 'DATE ST', traffic: false, lamps: true, width: 1.1,
        points: [{ x: -18, z: 20 }, { x: -40, z: 22 }, { x: -70, z: 18 }]
      }
    ],
    populatedZones: [
      {
        id: 'torc', name: 'TRUTH OR CONSEQUENCES', kind: 'town', pop: 6050,
        x: -40, z: 20, radius: 34, weight: 1.05, blocks: 52,
        mainStreet: { roadId: 'DATE-ST', from: { x: -20, z: 21 }, to: { x: -65, z: 19 } }
      },
      {
        id: 'elephantbutte', name: 'ELEPHANT BUTTE', kind: 'town', pop: 1450,
        x: 15, z: -70, radius: 22, weight: 0.7, blocks: 24,
        mainStreet: { roadId: 'NM-179', from: { x: 0, z: -60 }, to: { x: 30, z: -80 } }
      },
      {
        id: 'williamsburg', name: 'WILLIAMSBURG', kind: 'town', pop: 430,
        x: -35, z: 58, radius: 16, weight: 0.5, blocks: 12,
        mainStreet: { roadId: 'I-25', from: { x: -18, z: 48 }, to: { x: -16, z: 70 } }
      },
      {
        id: 'hatch', name: 'HATCH', kind: 'town', pop: 1640,
        x: -22, z: 255, radius: 22, weight: 0.72, blocks: 26,
        mainStreet: { roadId: 'I-25', from: { x: -18, z: 242 }, to: { x: -16, z: 270 } }
      },
      { id: 'engle', name: 'ENGLE', kind: 'homestead', pop: 22, x: 110, z: 20, radius: 12, weight: 0.28, blocks: 3 },
      { id: 'hillsboro', name: 'HILLSBORO', kind: 'homestead', pop: 80, x: -180, z: 140, radius: 13, weight: 0.32, blocks: 4 },
      {
        id: 'spaceport', name: 'SPACEPORT AMERICA', kind: 'facility', pop: 40,
        x: 175, z: 95, radius: 16, weight: 0.12, blocks: 6
      }
    ]
  },
  missions: [
    {
      id: 'L1',
      index: 0,
      title: 'NIGHT 1 — VALLEY WATCH',
      kicker: 'Learn the river. Stay off the interstate.',
      body: [
        'Welcome to the Truth or Consequences sector. The Rio Grande runs the valley; I-25 follows it, and civilian traffic on that highway will light you up. Elephant Butte sits north of town, Hatch is down-valley, and the Jornada del Muerto opens to the east.',
        'Tonight is eyes only. Loiter over the empty desert or the White Sands range if you can. Do not linger over T or C, Williamsburg, or the interstate.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod.',
      threatBlurb: 'Quiet valley. Passive contacts, occasional evasive. I-25 is the heat risk.',
      airBaseBlurb: 'Range Aux-3 on White Sands Missile Range is online. A lost bird can divert there.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.65 }
    },
    {
      id: 'L2',
      index: 1,
      title: 'NIGHT 2 — DRAW THEM EAST',
      kicker: 'Lure is cleared. Pull contacts off the highway.',
      body: [
        'Contacts are starting to hug the valley. You are cleared to place a P3 lure during pre-shift. Put it over the Jornada or inside the missile range, not along I-25.',
        'A cooperative landing on the range stays off CIVNET. A landing in view of Hatch or Truth or Consequences will not.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure unlocked (place in pre-shift, arm with L).',
      threatBlurb: 'Evasive and prismatic targets. Keep the show east of the river.',
      airBaseBlurb: 'Range Aux-3 is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 13, intervalJitter: 6, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.8 }
    },
    {
      id: 'L3',
      index: 2,
      title: 'NIGHT 3 — WEAPONS FREE',
      kicker: 'The range is a safe engagement box. The interstate is not.',
      body: [
        'Crimson-class contacts are in the AO. You have a cannon. White Sands Missile Range is a restricted box: engagement there is cleared and will not, by itself, raise civilian heat.',
        'I-25 still carries civilian traffic. A shot in view of the highway, Truth or Consequences, or Hatch is a leak. Pull them over the range, then fire.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon unlocked (place in pre-shift, arm with F).',
      threatBlurb: 'Crimson will pursue. Weapons free on the range only.',
      airBaseBlurb: 'Range Aux-3 is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 10, intervalJitter: 5, seedCount: 3, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 0.9 }
    },
    {
      id: 'L4',
      index: 3,
      title: 'NIGHT 4 — INTERSTATE NIGHT',
      kicker: 'The valley is busy. Keep the fight on the range.',
      body: [
        'Full incursion, all assets released. The ground team can secure a landing or a wreck, but a convoy on I-25 or a stroll through downtown T or C will trend before you reach Aux-3.',
        'Range Aux-3 stays up tonight — this is still a live missile range — but the interstate is packed. If you lose the bird off-range, the civilians will find it first.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon. Ground team unlocked (place staging in pre-shift; the team recovers landings and wrecks on its own. G recalls them to staging).',
      threatBlurb: 'Full spawn table. Heavy I-25 traffic. Divert field remains online.',
      airBaseBlurb: 'Range Aux-3 remains online. A lost bird can still divert — if you can get it to the range.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 7, intervalMin: 7, intervalJitter: 4, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1 }
    }
  ]
};
