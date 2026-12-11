// Data-driven map: Dayton / Wright-Patterson (AO-OHIO — DAYTON).
// Compressed layout: Dayton metro on the Great Miami, Mad River joining from
// the north-east, I-75 north–south and I-70 east–west, Wright-Patterson AFB
// to the north-east with Hangar 18 as the lore landmark, suburbs around the
// belt, flat farmland beyond. First big-urban mission: heavy civilian density
// and heat, a step toward DC. Twist: the Wright-Patt flightline is the only
// quiet divert in a metro that never really goes dark.

export const ohio = {
  id: 'ohio',
  feedChannel: 'CIVNET-OH-75',
  reaperStart: { x: 70, z: -70 },
  trafficMax: 24,
  heatScale: 1.45,
  biome: {
    terrainLow: 0x161410,
    terrainMid: 0x2a261e,
    terrainHigh: 0x3e3a30,
    river: 0x0a1c24,
    riverMap: 0x163844,
    fog: 0x08090c,
    background: 0x04050a
  },
  terrain: { recipe: 'dayton' },
  river: { id: 'miami', width: 7, carveWidth: 12, carve: -2.8, center: 'miami' },
  streams: [
    {
      id: 'mad',
      name: 'MAD RIVER',
      width: 4.2,
      points: [
        { x: 90, z: -300 }, { x: 72, z: -200 }, { x: 50, z: -110 },
        { x: 18, z: -20 }, { x: -30, z: 22 }, { x: -52, z: 40 }
      ]
    }
  ],
  lakes: [],
  specialZones: [
    {
      id: 'wright-patt',
      name: 'WRIGHT-PATTERSON AFB',
      kind: 'restricted',
      safeEngage: true,
      x: 90,
      z: -50,
      radius: 72
    },
    {
      id: 'flightline',
      name: 'WPAFB FLIGHTLINE',
      kind: 'restricted',
      safeEngage: true,
      x: 70,
      z: -72,
      radius: 32
    }
  ],
  landmarks: [
    {
      kind: 'hangar',
      name: 'HANGAR 18',
      x: 102,
      z: -38,
      heading: -0.4,
      length: 18,
      width: 10,
      h: 7
    },
    {
      kind: 'runway',
      name: 'WPAFB FIELD',
      x: 70,
      z: -72,
      heading: -0.35,
      length: 70,
      width: 6
    },
    { kind: 'label', name: 'GREAT MIAMI RIVER', x: -70, z: 80, h: 3 },
    { kind: 'label', name: 'MAD RIVER', x: 40, z: -90, h: 3 }
  ],
  airBase: {
    id: 'wpafb',
    name: 'WRIGHT-PATTERSON AFB',
    x: 70,
    z: -72,
    heading: -0.35,
    runway: 70
  },
  level: {
    name: 'AO-OHIO — DAYTON',
    superHighways: [
      // Along the Mad River toward Wright-Patt (the quiet box)
      { id: 'SH-A', p0: { x: 200, y: 42, z: -300 }, c: { x: 90, y: 40, z: -50 }, p1: { x: -40, y: 44, z: 40 } },
      // Over downtown and I-75 (heat)
      { id: 'SH-B', p0: { x: -80, y: 40, z: 300 }, c: { x: -25, y: 42, z: 40 }, p1: { x: -40, y: 46, z: -300 } },
      // East suburbs and Xenia, then the farm grid
      { id: 'SH-C', p0: { x: 300, y: 40, z: 160 }, c: { x: 170, y: 40, z: 100 }, p1: { x: 80, y: 44, z: -300 } }
    ],
    roads: [
      {
        id: 'I-75', label: 'I-75', traffic: true, lamps: true, width: 2.3,
        points: [
          { x: -18, z: 300 }, { x: -22, z: 180 }, { x: -28, z: 50 },
          { x: -30, z: -40 }, { x: -28, z: -140 }, { x: -20, z: -300 }
        ]
      },
      {
        id: 'I-70', label: 'I-70', traffic: true, lamps: true, width: 2.3,
        points: [
          { x: -300, z: -95 }, { x: -140, z: -92 }, { x: -30, z: -90 },
          { x: 80, z: -88 }, { x: 200, z: -85 }, { x: 300, z: -80 }
        ]
      },
      {
        id: 'US-35', label: 'US-35', traffic: true, lamps: true, width: 1.7,
        points: [
          { x: -80, z: 70 }, { x: -10, z: 85 }, { x: 80, z: 100 },
          { x: 170, z: 118 }, { x: 260, z: 140 }
        ]
      },
      {
        id: 'OH-4', label: 'OH-4', traffic: true, lamps: true, width: 1.5,
        points: [
          { x: -28, z: 50 }, { x: 20, z: 10 }, { x: 70, z: -40 }, { x: 130, z: -50 }
        ]
      },
      {
        id: 'OH-235', label: 'OH-235', traffic: false, lamps: true, width: 1.3,
        points: [
          { x: -28, z: -140 }, { x: 30, z: -115 }, { x: 90, z: -55 }, { x: 160, z: -38 }
        ]
      }
    ],
    populatedZones: [
      {
        id: 'dayton', name: 'DAYTON', kind: 'town', pop: 137000,
        x: -22, z: 48, radius: 72, weight: 1.55, blocks: 220, highrise: true,
        skyline: { high: 56, mid: 34 },
        mainStreet: { roadId: 'I-75', from: { x: -28, z: 10 }, to: { x: -22, z: 90 } }
      },
      {
        id: 'kettering', name: 'KETTERING', kind: 'town', pop: 57000,
        x: 8, z: 130, radius: 42, weight: 1.2, blocks: 90, highrise: true,
        skyline: { high: 10, mid: 20 },
        mainStreet: { roadId: 'US-35', from: { x: -20, z: 120 }, to: { x: 40, z: 138 } }
      },
      {
        id: 'huberheights', name: 'HUBER HEIGHTS', kind: 'town', pop: 43000,
        x: 28, z: -118, radius: 38, weight: 1.15, blocks: 70, highrise: true,
        skyline: { high: 6, mid: 16 },
        mainStreet: { roadId: 'I-70', from: { x: 0, z: -92 }, to: { x: 55, z: -90 } }
      },
      {
        id: 'fairborn', name: 'FAIRBORN', kind: 'town', pop: 34000,
        x: 160, z: -38, radius: 34, weight: 1.05, blocks: 64, highrise: true,
        skyline: { high: 6, mid: 12 },
        mainStreet: { roadId: 'OH-235', from: { x: 140, z: -42 }, to: { x: 175, z: -34 } }
      },
      {
        id: 'xenia', name: 'XENIA', kind: 'town', pop: 25000,
        x: 175, z: 120, radius: 28, weight: 0.95, blocks: 40,
        mainStreet: { roadId: 'US-35', from: { x: 155, z: 112 }, to: { x: 195, z: 126 } }
      },
      {
        id: 'wpafb-housing', name: 'AREA B HOUSING', kind: 'facility', pop: 400,
        x: 115, z: -20, radius: 18, weight: 0.2, blocks: 12
      }
    ]
  },
  missions: [
    {
      id: 'D1',
      index: 0,
      title: 'NIGHT 1 — METRO WATCH',
      kicker: 'The first real city. Heat everywhere but the flightline.',
      body: [
        'Welcome to Dayton. The metro sits on the Great Miami, with the Mad River joining from the north-east. I-75 runs the city north–south; I-70 crosses north of downtown. Kettering is south, Huber Heights is north, Fairborn sits against the east fence of Wright-Patterson, and Xenia is out on US-35. This is a real city — highrises, night traffic, a lot of eyes.',
        'Tonight is eyes only. Wright-Patterson, north-east of downtown, is your only quiet box, and the flightline is your divert. Do not loiter over Dayton or the interstates. Hangar 18 is on the depot — a landmark, not a playground.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod.',
      threatBlurb: 'Dense civilian heat. Passive contacts will drift over the metro if you let them.',
      airBaseBlurb: 'Wright-Patterson AFB is online. A lost bird can divert to the flightline.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.7 }
    },
    {
      id: 'D2',
      index: 1,
      title: 'NIGHT 2 — PATTERN PULL',
      kicker: 'Draw them onto the field, not over Fifth Street.',
      body: [
        'Contacts are starting to hug I-75 and the riverfront. You are cleared to place a P3 lure during pre-shift. Put it on the Wright-Patt flightline or along the Mad River inside the fence, not over Dayton or Kettering.',
        'A cooperative landing on the field stays off CIVNET. A landing in view of Huber Heights or Fairborn will not — those suburbs look straight at the base.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure unlocked (place in pre-shift, arm with L).',
      threatBlurb: 'Evasive and prismatic targets. Heavy I-75 and I-70 traffic all night.',
      airBaseBlurb: 'Wright-Patterson AFB is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 13, intervalJitter: 6, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.85 }
    },
    {
      id: 'D3',
      index: 2,
      title: 'NIGHT 3 — URBAN HEAT',
      kicker: 'Weapons free only over the field. The city will hear everything else.',
      body: [
        'Crimson-class contacts are in the AO. You have a cannon. Wright-Patterson and the flightline are the only cleared engage boxes — a shot over Dayton, Kettering, or the interstates will trend immediately. This is the heat you will see again in DC, just smaller.',
        'Pull them onto the pattern, then fire. If a contact breaks for downtown, do not chase with the gun hot.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon unlocked (place in pre-shift, arm with F).',
      threatBlurb: 'Crimson will pursue into the metro. Safe engage is the field only.',
      airBaseBlurb: 'Wright-Patterson AFB is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 10, intervalJitter: 5, seedCount: 3, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 0.95 }
    },
    {
      id: 'D4',
      index: 3,
      title: 'NIGHT 4 — HANGAR NIGHT',
      kicker: 'Full incursion. The city does not sleep, and neither do they.',
      body: [
        'Full spawn table, all assets released. The ground team can secure a landing on the flightline, but a convoy through Dayton or down I-75 will be on CIVNET before you reach the gate. Hangar 18 will be in every other post if you give them a show next to it.',
        'Wright-Patt stays up — this is a live air force field — but the sprawl goes in every direction. Keep the fight on the pattern. If you lose the bird over the city, the civilians will find it first.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon. Ground team unlocked (place staging in pre-shift; the team recovers landings and wrecks on its own. G recalls them to staging).',
      threatBlurb: 'Full spawn table. Heavy metro traffic and sightlines. Flightline is still the only quiet box.',
      airBaseBlurb: 'Wright-Patterson AFB remains online. A lost bird can still divert — if you can get it off the city.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 7, intervalMin: 7, intervalJitter: 4, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1.05 }
    }
  ]
};
