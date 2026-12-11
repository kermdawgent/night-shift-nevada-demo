// Data-driven map: Washington DC (AO-DC — CAPITAL SCREEN).
// Compressed capital: Mall at z~18, Potomac on the west, Anacostia from the
// east, Pentagon / DCA across the river, Andrews SE as the only divert.
// P-56 and the FRZ punish loitering; airliners fly the Potomac corridor.

export const dc = {
  id: 'dc',
  feedChannel: 'CIVNET-DC-BELTWAY',
  reaperStart: { x: 165, z: 170 },
  trafficMax: 30,
  heatScale: 1.85,
  heatDecayScale: 0.55,
  lenfant: true,
  biome: {
    terrainLow: 0x121315,
    terrainMid: 0x1e1f22,
    terrainHigh: 0x2c2d30,
    river: 0x0c2230,
    riverMap: 0x1c4458,
    fog: 0x07080b,
    background: 0x04050a
  },
  terrain: { recipe: 'potomac' },
  river: { id: 'potomac', width: 14, carveWidth: 22, carve: -2.6, center: 'potomac' },
  streams: [
    {
      id: 'anacostia',
      name: 'ANACOSTIA RIVER',
      width: 5,
      points: [
        { x: 300, z: 40 }, { x: 230, z: 60 }, { x: 160, z: 80 },
        { x: 95, z: 95 }, { x: 50, z: 108 }, { x: 15, z: 120 }
      ]
    }
  ],
  lakes: [],
  airCorridors: [
    {
      id: 'AIR-POTOMAC',
      airliner: true,
      y: 32,
      speed: 34,
      points: [
        { x: -150, z: -300 }, { x: -110, z: -120 }, { x: -70, z: -20 },
        { x: -55, z: 40 }, { x: -40, z: 95 }, { x: -10, z: 150 },
        { x: 40, z: 230 }, { x: 80, z: 300 }
      ]
    }
  ],
  noFly: {
    p56: { x: 15, z: 8, radius: 48, heat: 2.4, score: 6 },
    frz: { x: 10, z: 20, radius: 125, heat: 0.7, score: 1.5 },
    airlinerHazard: { range: 10, heat: 14, hull: 12 }
  },
  specialZones: [
    { id: 'p56', name: 'P-56', kind: 'restricted', noFly: 'p56', x: 15, z: 8, radius: 48 },
    { id: 'frz', name: 'FRZ', kind: 'restricted', noFly: 'frz', x: 10, z: 20, radius: 125 },
    { id: 'andrews', name: 'JOINT BASE ANDREWS', kind: 'restricted', safeEngage: true, x: 165, z: 170, radius: 38 }
  ],
  landmarks: [
    { kind: 'monument', name: 'MONUMENT', x: 8, z: 18, h: 54 },
    { kind: 'capitol', name: 'CAPITOL', x: 58, z: 20, heading: 0, h: 9 },
    { kind: 'memorial', name: 'LINCOLN', x: -40, z: 15, heading: 0, h: 7 },
    { kind: 'whitehouse', name: 'WHITE HOUSE', x: 8, z: -10, heading: 0, h: 5 },
    { kind: 'pentagon', name: 'PENTAGON', x: -75, z: 48, h: 6, r: 14 },
    { kind: 'runway', name: 'DCA', x: -38, z: 100, heading: Math.PI / 2, length: 56, width: 5 },
    { kind: 'runway', name: 'ANDREWS FIELD', x: 165, z: 170, heading: 0.3, length: 70, width: 6 },
    { kind: 'label', name: 'POTOMAC', x: -90, z: 10, h: 3 },
    { kind: 'label', name: 'ANACOSTIA', x: 120, z: 74, h: 3 }
  ],
  airBase: {
    id: 'andrews',
    name: 'JOINT BASE ANDREWS',
    x: 165,
    z: 170,
    heading: 0.3,
    runway: 70
  },
  level: {
    name: 'AO-DC — CAPITAL SCREEN',
    superHighways: [
      { id: 'SH-A', p0: { x: 300, y: 42, z: 250 }, c: { x: 120, y: 40, z: 120 }, p1: { x: -300, y: 46, z: -120 } },
      { id: 'SH-B', p0: { x: -250, y: 44, z: 300 }, c: { x: 10, y: 46, z: 20 }, p1: { x: 200, y: 42, z: -300 } },
      { id: 'SH-C', p0: { x: 300, y: 40, z: -150 }, c: { x: 140, y: 44, z: 40 }, p1: { x: 60, y: 48, z: 300 } }
    ],
    roads: [
      {
        id: 'I-495', label: 'I-495', traffic: true, lamps: true, width: 2.4,
        points: [
          { x: 0, z: -245 }, { x: 110, z: -215 }, { x: 200, z: -140 },
          { x: 245, z: -20 }, { x: 235, z: 110 }, { x: 170, z: 215 },
          { x: 60, z: 260 }, { x: -70, z: 250 }, { x: -170, z: 190 },
          { x: -225, z: 80 }, { x: -230, z: -60 }, { x: -170, z: -170 },
          { x: -80, z: -230 }, { x: 0, z: -245 }
        ]
      },
      {
        id: 'I-395', label: 'I-395', traffic: true, lamps: true, width: 1.9,
        points: [
          { x: -60, z: 120 }, { x: -48, z: 70 }, { x: -20, z: 34 },
          { x: 10, z: 30 }, { x: 40, z: 40 }
        ]
      },
      {
        id: 'I-66', label: 'I-66', traffic: true, lamps: true, width: 1.9,
        points: [
          { x: -230, z: -20 }, { x: -150, z: -30 }, { x: -90, z: -22 },
          { x: -55, z: -2 }, { x: -22, z: 8 }
        ]
      },
      {
        id: 'I-295', label: 'I-295', traffic: true, lamps: true, width: 1.8,
        points: [
          { x: 80, z: -200 }, { x: 80, z: -90 }, { x: 78, z: 40 },
          { x: 70, z: 120 }, { x: 40, z: 200 }
        ]
      },
      {
        id: 'US-50', label: 'US-50', traffic: true, lamps: true, width: 1.6,
        points: [
          { x: 60, z: 24 }, { x: 130, z: 6 }, { x: 200, z: -4 }, { x: 245, z: -20 }
        ]
      },
      {
        id: 'ANDREWS-RD', label: 'ANDREWS RD', traffic: false, lamps: true, width: 1.3,
        points: [{ x: 165, z: 170 }, { x: 120, z: 130 }, { x: 78, z: 40 }]
      }
    ],
    populatedZones: [
      {
        id: 'mall', name: 'THE MALL', kind: 'town', pop: 90000,
        x: 15, z: 18, radius: 40, weight: 1.9, blocks: 0
      },
      {
        id: 'downtown', name: 'DOWNTOWN', kind: 'town', pop: 120000,
        x: 28, z: -32, radius: 50, weight: 1.7, blocks: 180, highrise: true,
        skyline: { high: 26, mid: 40 }
      },
      {
        id: 'capitolhill', name: 'CAPITOL HILL', kind: 'town', pop: 55000,
        x: 80, z: 30, radius: 40, weight: 1.5, blocks: 120, highrise: true,
        skyline: { high: 4, mid: 24 }
      },
      {
        id: 'rosslyn', name: 'ROSSLYN', kind: 'town', pop: 20000,
        x: -75, z: -55, radius: 30, weight: 1.4, blocks: 70, highrise: true,
        skyline: { high: 22, mid: 20 },
        mainStreet: { roadId: 'I-66', from: { x: -100, z: -26 }, to: { x: -60, z: -10 } }
      },
      {
        id: 'arlington', name: 'ARLINGTON', kind: 'town', pop: 60000,
        x: -105, z: 60, radius: 42, weight: 1.35, blocks: 110, highrise: true,
        skyline: { high: 8, mid: 30 }
      },
      {
        id: 'pentagon-area', name: 'PENTAGON', kind: 'facility', pop: 26000,
        x: -75, z: 48, radius: 26, weight: 1.2, blocks: 30
      },
      {
        id: 'dca-term', name: 'REAGAN NATIONAL', kind: 'facility', pop: 8000,
        x: -38, z: 100, radius: 34, weight: 1.5, blocks: 18
      },
      {
        id: 'anacostia-hood', name: 'ANACOSTIA', kind: 'town', pop: 40000,
        x: 70, z: 100, radius: 36, weight: 1.2, blocks: 80,
        skyline: { high: 0, mid: 14 }
      },
      {
        id: 'georgetown', name: 'GEORGETOWN', kind: 'town', pop: 18000,
        x: -28, z: -40, radius: 26, weight: 1.15, blocks: 60
      },
      {
        id: 'bethesda', name: 'BETHESDA', kind: 'town', pop: 30000,
        x: -120, z: -175, radius: 32, weight: 1.0, blocks: 55, highrise: true,
        skyline: { high: 3, mid: 10 }
      },
      {
        id: 'silverspring', name: 'SILVER SPRING', kind: 'town', pop: 35000,
        x: 40, z: -205, radius: 32, weight: 1.0, blocks: 60, highrise: true,
        skyline: { high: 3, mid: 10 }
      },
      {
        id: 'collegepark', name: 'COLLEGE PARK', kind: 'town', pop: 25000,
        x: 150, z: -150, radius: 28, weight: 0.9, blocks: 45
      },
      {
        id: 'alexandria', name: 'ALEXANDRIA', kind: 'town', pop: 40000,
        x: -40, z: 195, radius: 34, weight: 1.0, blocks: 60, highrise: true,
        skyline: { high: 2, mid: 8 }
      },
      {
        id: 'springfield', name: 'SPRINGFIELD', kind: 'town', pop: 22000,
        x: -165, z: 150, radius: 30, weight: 0.85, blocks: 45
      }
    ]
  },
  missions: [
    {
      id: 'W1',
      index: 0,
      title: 'NIGHT 1 — CAPITAL SCREEN',
      kicker: 'The hardest city on the line. Stay out of the box.',
      body: [
        'Welcome to the capital. The Mall runs east–west through the core: Lincoln at the west end, the Monument in the middle, the Capitol at the east. The White House sits north of the Mall. The Potomac is on the west side, Pentagon and Reagan National are across it, and the Anacostia comes in from the east.',
        'P-56 is a no-fly box over the White House, Monument and Capitol. The FRZ is a larger restricted ring over the core, Arlington and DCA. Both cost heat and score every second you are inside, and the heat budget here is tight. Airliners run the Potomac corridor at flight altitude; they are heat and a collision hazard, not contacts. Joint Base Andrews, south-east, is your launch point and your divert, and it sits outside the FRZ.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod.',
      threatBlurb: 'Dense civilian heat, P-56 / FRZ penalties, and airliner traffic on the Potomac.',
      airBaseBlurb: 'Joint Base Andrews is online and outside the FRZ. A lost bird can divert there.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.7 }
    },
    {
      id: 'W2',
      index: 1,
      title: 'NIGHT 2 — THE FLAP IS BACK',
      kicker: 'Lights over the capital. Scramble to Andrews.',
      body: [
        'CEDAR traffic says the flap is back: lights over the capital, the way the 1952 reports read, and every tracker in the beltway is awake for it. You are cleared to place a P3 lure during pre-shift. Put it on the Andrews side of the river, east and south of the Anacostia, well clear of the FRZ.',
        'A landing inside the ring goes straight to the feed and straight into the Hill. Do not loiter over the Mall, and do not park over DCA.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure unlocked (place in pre-shift, arm with L).',
      threatBlurb: 'Evasive and prismatic targets. Beltway traffic and airliners all night.',
      airBaseBlurb: 'Joint Base Andrews is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 13, intervalJitter: 6, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.85 }
    },
    {
      id: 'W3',
      index: 2,
      title: 'NIGHT 3 — RESTRICTED',
      kicker: 'Weapons free only at Andrews. The city will hear everything else.',
      body: [
        'Crimson-class contacts are in the AO and you have a cannon. Andrews is the only cleared engage box. A shot anywhere in the ring will trend before the round lands, and the heat budget will not forgive it.',
        'Pull them out of the P-56 and FRZ airspace, then fire. If a contact breaks for the Mall, let it go.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon unlocked (place in pre-shift, arm with F).',
      threatBlurb: 'Crimson will pursue into the capital. Safe engage is Andrews only.',
      airBaseBlurb: 'Joint Base Andrews is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 10, intervalJitter: 5, seedCount: 3, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 0.95 }
    },
    {
      id: 'W4',
      index: 3,
      title: 'NIGHT 4 — THE BELTWAY',
      kicker: 'Full incursion. Every camera in the district is on.',
      body: [
        'Full spawn table, all assets released. The ground team can secure a landing near Andrews, but a convoy down I-295 or the Beltway will be live before it reaches the gate.',
        'CEDAR wants a clean read on whatever is stacking over the capital. Keep it outside P-56, stay off the Mall and DCA, and bring the bird home to Andrews.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon. Ground team unlocked (place staging in pre-shift; the team recovers landings and wrecks on its own. G recalls them to staging).',
      threatBlurb: 'Full spawn table. Maximum civilian heat, restricted airspace, airliner traffic.',
      airBaseBlurb: 'Joint Base Andrews remains online. A lost bird can still divert, if it can get out of the ring.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 7, intervalMin: 7, intervalJitter: 4, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1.05 }
    }
  ]
};
