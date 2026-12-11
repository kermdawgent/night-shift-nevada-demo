// Data-driven map: San Luis Valley, Colorado (AO-COLORADO — SAN LUIS).
// Compressed but relatively faithful: a high, wide valley floor, the Sangre de
// Cristo wall on the east, Blanca Peak to the north-east, dunes piled against
// the mountains, the Rio Grande on the west side of the valley.

export const colorado = {
  id: 'colorado',
  feedChannel: 'CIVNET-CO-159',
  reaperStart: { x: -210, z: 50 },
  trafficMax: 8,
  thinAir: true,
  ridgeHide: true,
  climbScale: 0.6,
  transitScale: 0.8,
  biome: {
    terrainLow: 0x1a1c16,
    terrainMid: 0x2c2a22,
    terrainHigh: 0x4a463c,
    snow: 0x8a95a5,
    snowHeight: 32,
    sand: 0x8a7350,
    river: 0x0a1c26,
    riverMap: 0x123642,
    fog: 0x07090e,
    background: 0x04060a
  },
  terrain: { recipe: 'san-luis' },
  river: { id: 'riogrande', width: 9, carveWidth: 18, carve: -4.8, center: 'slv-rio' },
  lakes: [],
  streams: [
    {
      id: 'culebra', name: 'CULEBRA CREEK', width: 2.6,
      // Ribbon and terrain carve share CULEBRA_POINTS from terrain.js.
      points: [
        { x: 185, z: 86 }, { x: 130, z: 90 }, { x: 70, z: 96 },
        { x: 10, z: 100 }, { x: -50, z: 102 }
      ]
    }
  ],
  sandFields: [
    { id: 'dunes', name: 'GREAT SAND DUNES', x: 100, z: -175, rx: 58, rz: 52 }
  ],
  specialZones: [],
  landmarks: [
    { kind: 'tower', name: 'UFO WATCHTOWER', x: -120, z: -220, h: 8 },
    { kind: 'peak', name: 'BLANCA PEAK', x: 175, z: -155 },
    { kind: 'peak', name: 'SANGRE DE CRISTO', x: 210, z: -20 }
  ],
  airBase: {
    id: 'costilla',
    name: 'COSTILLA FIELD',
    x: -210,
    z: 50,
    heading: 0.1,
    runway: 44
  },
  level: {
    name: 'AO-COLORADO — SAN LUIS',
    superHighways: [
      // Behind / along the Sangre de Cristo wall
      { id: 'SH-A', p0: { x: 240, y: 48, z: 300 }, c: { x: 230, y: 52, z: 0 }, p1: { x: 220, y: 58, z: -300 } },
      // Over the dunes and the Blanca approaches
      { id: 'SH-B', p0: { x: 40, y: 44, z: -300 }, c: { x: 110, y: 40, z: -160 }, p1: { x: 200, y: 55, z: -40 } },
      // Valley hop that can drift over US-160 / Alamosa (heat)
      { id: 'SH-C', p0: { x: -220, y: 42, z: 300 }, c: { x: -90, y: 46, z: -20 }, p1: { x: -200, y: 48, z: -300 } }
    ],
    roads: [
      {
        id: 'US-160', label: 'US-160', traffic: true, lamps: true, width: 1.7,
        points: [
          { x: -300, z: -110 }, { x: -200, z: -118 }, { x: -95, z: -125 },
          { x: -20, z: -70 }, { x: 30, z: -35 }, { x: 90, z: -30 },
          { x: 180, z: -20 }, { x: 300, z: -10 }
        ]
      },
      {
        id: 'CO-159', label: 'CO-159', traffic: true, lamps: true, width: 1.4,
        points: [
          { x: 30, z: -35 }, { x: 22, z: 30 }, { x: 15, z: 95 }, { x: 18, z: 180 }, { x: 22, z: 300 }
        ]
      },
      {
        id: 'CO-142', label: 'CO-142', traffic: false, lamps: true, width: 1.2,
        points: [
          { x: 120, z: 85 }, { x: 15, z: 95 }, { x: -70, z: 110 }, { x: -150, z: 100 }, { x: -220, z: 80 }
        ]
      },
      {
        id: 'CO-17', label: 'CO-17', traffic: false, width: 1.2,
        points: [
          { x: -95, z: -125 }, { x: -88, z: -180 }, { x: -80, z: -230 }, { x: -75, z: -300 }
        ]
      },
      {
        id: 'LANE-6', label: 'LANE 6', traffic: false, width: 1.0,
        points: [{ x: -80, z: -180 }, { x: 20, z: -185 }, { x: 90, z: -175 }]
      },
      {
        id: 'FIELD-RD', label: 'COSTILLA RD', traffic: false, width: 1.0,
        points: [{ x: -210, z: 50 }, { x: -150, z: 100 }, { x: -95, z: -125 }]
      }
    ],
    populatedZones: [
      {
        id: 'sanluis', name: 'SAN LUIS', kind: 'town', pop: 630,
        x: 15, z: 95, radius: 22, weight: 0.7, blocks: 24,
        mainStreet: { roadId: 'CO-142', from: { x: -10, z: 98 }, to: { x: 40, z: 90 } }
      },
      {
        id: 'fortgarland', name: 'FORT GARLAND', kind: 'town', pop: 430,
        x: 30, z: -35, radius: 16, weight: 0.5, blocks: 14,
        mainStreet: { roadId: 'US-160', from: { x: 10, z: -38 }, to: { x: 50, z: -32 } }
      },
      {
        id: 'alamosa', name: 'ALAMOSA', kind: 'town', pop: 9500,
        x: -95, z: -125, radius: 36, weight: 1.1, blocks: 56, highrise: true,
        skyline: { high: 4, mid: 6 },
        mainStreet: { roadId: 'US-160', from: { x: -120, z: -122 }, to: { x: -70, z: -128 } }
      },
      {
        id: 'hooper', name: 'HOOPER', kind: 'town', pop: 100,
        x: -80, z: -230, radius: 12, weight: 0.32, blocks: 8,
        mainStreet: { roadId: 'CO-17', from: { x: -82, z: -218 }, to: { x: -78, z: -242 } }
      },
      { id: 'sanacacio', name: 'SAN ACACIO', kind: 'homestead', pop: 40, x: -70, z: 110, radius: 11, weight: 0.28, blocks: 4 },
      { id: 'blanca', name: 'BLANCA', kind: 'homestead', pop: 380, x: 75, z: -40, radius: 13, weight: 0.35, blocks: 8 },
      { id: 'chama', name: 'CHAMA', kind: 'homestead', pop: 50, x: 20, z: 230, radius: 11, weight: 0.26, blocks: 3 }
    ]
  },
  missions: [
    {
      id: 'L1',
      index: 0,
      title: 'NIGHT 1 — HIGH VALLEY',
      kicker: 'Thin air. A mountain wall. Stay off Alamosa.',
      body: [
        'Welcome to the San Luis Valley. The floor is high and wide; the Sangre de Cristo range rises hard on the east, with Blanca Peak to the north-east and the Great Sand Dunes piled against the wall. The Rio Grande runs the west side of the valley. Alamosa is the heat. San Luis, Fort Garland, and Hooper are smaller, but they still have eyes.',
        'Tonight is eyes only. Contacts like the ridges. The FLIR will not see through a mountain, and in this thin air the Reaper climbs slowly — do not get caught low on the wrong side of Blanca.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod. Climb rate reduced (thin air).',
      threatBlurb: 'Quiet valley. Contacts will hug the Sangres and the dunes. Terrain masks line of sight.',
      airBaseBlurb: 'Costilla Field is online in the west valley. A lost bird can divert there.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.7 }
    },
    {
      id: 'L2',
      index: 1,
      title: 'NIGHT 2 — DUNE LINE',
      kicker: 'Draw them onto the sand, not over the highway.',
      body: [
        'Evasive contacts are using the Sangre wall as cover. You are cleared to place a P3 lure during pre-shift. Put it on the dunes or the east slope, not along US-160 or over Alamosa.',
        'A landing in the open sand stays off CIVNET. A landing in view of Fort Garland or the watchtower crowd near Hooper will not.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure unlocked (place in pre-shift, arm with L). Thin-air climb.',
      threatBlurb: 'Evasive and prismatic targets. They will break for the ridge if painted.',
      airBaseBlurb: 'Costilla Field is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 13, intervalJitter: 6, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.85 }
    },
    {
      id: 'L3',
      index: 2,
      title: 'NIGHT 3 — EAST OF THE WALL',
      kicker: 'Weapons free. Fire where the valley cannot see.',
      body: [
        'Crimson-class contacts are in the AO and will try to duck behind Blanca. You have a cannon. A shot on the valley floor carries; Alamosa and US-160 will hear it.',
        'Pull them east of the Sangre wall or down onto the dunes, then fire. The mountain is cover for you as much as it is for them — if you can get the angle before the thin air leaves you low.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon unlocked (place in pre-shift, arm with F).',
      threatBlurb: 'Crimson will pursue, then hide. Ridge shadows break FLIR lock.',
      airBaseBlurb: 'Costilla Field is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 10, intervalJitter: 5, seedCount: 3, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 0.95 }
    },
    {
      id: 'L4',
      index: 3,
      title: 'NIGHT 4 — BLANCA SHADOW',
      kicker: 'Full incursion. They will live in the lee of the peak.',
      body: [
        'Full spawn table, all assets released. The ground team can secure a landing on the dunes or in the west valley, but a climb over Blanca in this air is slow, and a convoy through Alamosa will trend before you reach Costilla.',
        'Costilla Field stays up. If you lose the angle behind the peak, do not chase low — go high and wait, or the civilians in the valley will see the wreck first.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon. Ground team unlocked (place staging in pre-shift; the team recovers landings and wrecks on its own. G recalls them to staging).',
      threatBlurb: 'Full spawn table. Aggressive ridge-hiding. Thin-air climb still in effect.',
      airBaseBlurb: 'Costilla Field remains online. A lost bird can still divert — if you can get it off the mountain.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 7, intervalMin: 7, intervalJitter: 4, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1.05 }
    }
  ]
};
