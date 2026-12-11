// Data-driven map: Straits of Mackinac / Mackinaw City (AO-MICHIGAN — MACKINAW).
// Compressed layout: I-75 and the Mackinac Bridge run north–south across the
// straits; Lake Michigan fills the west, Lake Huron the east; Mackinac Island
// and Bois Blanc sit in Huron; Mackinaw City is the south shore, St. Ignace
// the north. Water-heavy: UAPs can dive as USOs, and straits ice-fog blinds
// the pod over open water.

export const michigan = {
  id: 'michigan',
  feedChannel: 'CIVNET-MI-STRAITS',
  reaperStart: { x: 18, z: 90 },
  trafficMax: 14,
  usoDip: true,
  biome: {
    terrainLow: 0x0c1614,
    terrainMid: 0x16301f,
    terrainHigh: 0x2a4a38,
    river: 0x163848,
    riverMap: 0x2a5870,
    ice: 0x8aa8b8,
    fog: 0x070b10,
    background: 0x03060a
  },
  terrain: { recipe: 'mackinac' },
  river: null,
  lakes: [
    { id: 'michigan', name: 'LAKE MICHIGAN', x: -200, z: 20, rx: 200, rz: 310, bed: -1.4 },
    { id: 'huron', name: 'LAKE HURON', x: 200, z: 15, rx: 200, rz: 310, bed: -1.3 },
    { id: 'straits', name: 'STRAITS OF MACKINAC', x: 8, z: -8, rx: 95, rz: 38, bed: -0.8 }
  ],
  islands: [
    { id: 'mackinac', name: 'MACKINAC ISLAND', x: 102, z: -32, rx: 22, rz: 16, h: 7 },
    { id: 'round', name: 'ROUND ISLAND', x: 88, z: -6, rx: 6, rz: 4.5, h: 3.5 },
    { id: 'boisblanc', name: 'BOIS BLANC ISLAND', x: 215, z: 42, rx: 44, rz: 18, h: 5 }
  ],
  fogWindows: [
    { start: 22, end: 62, label: 'EVENING ICE FOG' },
    { start: 108, end: 152, label: 'MIDNIGHT ICE FOG' }
  ],
  specialZones: [
    {
      id: 'straits-box',
      name: 'STRAITS BOX',
      kind: 'water',
      safeEngage: true,
      x: 8,
      z: -8,
      radius: 70
    }
  ],
  landmarks: [
    {
      kind: 'bridge',
      name: 'MACKINAC BRIDGE',
      x: 0,
      z: -10,
      x0: 0,
      z0: 42,
      x1: 0,
      z1: -68,
      width: 6.4,
      deck: 10.5,
      h: 36
    },
  ],
  airBase: {
    id: 'pellston',
    name: 'PELLSTON REGIONAL',
    x: 40,
    z: 210,
    heading: 0.12,
    runway: 48
  },
  level: {
    name: 'AO-MICHIGAN — MACKINAW',
    superHighways: [
      // West: low over Lake Michigan, can dip
      { id: 'SH-A', p0: { x: -300, y: 18, z: 180 }, c: { x: -160, y: 16, z: 10 }, p1: { x: -280, y: 22, z: -220 } },
      // Straits hop: island to island, the USO line
      { id: 'SH-B', p0: { x: -80, y: 20, z: 300 }, c: { x: 10, y: 14, z: -10 }, p1: { x: 120, y: 18, z: -300 } },
      // East over Huron and Bois Blanc
      { id: 'SH-C', p0: { x: 80, y: 22, z: 300 }, c: { x: 200, y: 16, z: 30 }, p1: { x: 280, y: 24, z: -240 } }
    ],
    roads: [
      {
        id: 'I-75', label: 'I-75', traffic: true, lamps: true, width: 2.2,
        points: [
          { x: 22, z: 300 }, { x: 16, z: 180 }, { x: 12, z: 90 },
          { x: 8, z: 55 }, { x: 0, z: 42 }, { x: 0, z: 0 },
          { x: 0, z: -68 }, { x: -6, z: -85 }, { x: -12, z: -180 }, { x: -18, z: -300 }
        ]
      },
      {
        id: 'US-23', label: 'US-23', traffic: true, lamps: true, width: 1.5,
        points: [
          { x: 140, z: 300 }, { x: 90, z: 200 }, { x: 50, z: 110 }, { x: 22, z: 62 }
        ]
      },
      {
        id: 'I-75-BUS', label: 'I-75 BUS', traffic: false, lamps: true, width: 1.2,
        points: [
          { x: 8, z: 55 }, { x: 28, z: 58 }, { x: 40, z: 70 }
        ]
      },
      {
        id: 'FERRY-SOUTH', label: 'MACKINAW FERRY', traffic: true, ferry: true, width: 1.0,
        points: [
          { x: 28, z: 58 }, { x: 50, z: 30 }, { x: 78, z: 0 }, { x: 96, z: -22 }
        ]
      },
      {
        id: 'FERRY-NORTH', label: 'ST IGNACE FERRY', traffic: true, ferry: true, width: 1.0,
        points: [
          { x: 10, z: -78 }, { x: 40, z: -60 }, { x: 72, z: -44 }, { x: 96, z: -28 }
        ]
      }
    ],
    populatedZones: [
      {
        id: 'mackinawcity', name: 'MACKINAW CITY', kind: 'town', pop: 800,
        x: 14, z: 60, radius: 22, weight: 0.85, blocks: 28,
        mainStreet: { roadId: 'I-75-BUS', from: { x: 6, z: 54 }, to: { x: 30, z: 60 } }
      },
      {
        id: 'stignace', name: 'ST. IGNACE', kind: 'town', pop: 2300,
        x: -8, z: -88, radius: 24, weight: 0.9, blocks: 32,
        mainStreet: { roadId: 'I-75', from: { x: 0, z: -70 }, to: { x: -10, z: -110 } }
      },
      {
        id: 'mackinacisland', name: 'MACKINAC ISLAND', kind: 'town', pop: 500,
        x: 102, z: -32, radius: 16, weight: 0.7, blocks: 18
      },
      {
        id: 'pellston', name: 'PELLSTON', kind: 'town', pop: 800,
        x: 40, z: 210, radius: 14, weight: 0.4, blocks: 10,
        mainStreet: { roadId: 'US-23', from: { x: 36, z: 200 }, to: { x: 48, z: 220 } }
      }
    ]
  },
  missions: [
    {
      id: 'M1',
      index: 0,
      title: 'NIGHT 1 — STRAITS WATCH',
      kicker: 'Two lakes, one bridge, a lot of cold water.',
      body: [
        'Welcome to the Straits of Mackinac. I-75 crosses on the Mackinac Bridge — five miles of lit suspension deck, Mackinaw City on the south shore, St. Ignace on the north. Lake Michigan is the west water, Lake Huron the east. Mackinac Island and Bois Blanc sit in Huron; the ferries between the city, St. Ignace, and the island are civilian heat, same as the interstate.',
        'Tonight is eyes only. The water is the quiet, the towns and the bridge decks are not. Contacts have been dipping into the lakes — USOs. If they go under, the pod will not see them. Pellston Regional is your divert, south on the lower peninsula.'
      ],
      assetsBlurb: 'MQ-9 Reaper only. Sensor suite and FLIR pod.',
      threatBlurb: 'Quiet, cold water. Passive contacts, occasional dives. Ferries and I-75 are the heat risk.',
      airBaseBlurb: 'Pellston Regional is online south of Mackinaw City. A lost bird can divert there.',
      unlock: [],
      hasAirBase: true,
      spawn: { maxActive: 3, intervalMin: 18, intervalJitter: 8, seedCount: 2, tierTable: ['passive', 'passive', 'passive', 'evasive'], speedScale: 0.65 }
    },
    {
      id: 'M2',
      index: 1,
      title: 'NIGHT 2 — FERRY LANE',
      kicker: 'Draw them off the island run, not over the docks.',
      body: [
        'Evasive contacts are riding the ferry lanes and hugging Mackinac Island. You are cleared to place a P3 lure during pre-shift. Put it over open water or in the straits box, not over Mackinaw City or the bridge.',
        'A cooperative landing on the water stays off CIVNET if you can keep it away from the ferry wakes. A landing in view of the island hotels will not.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure unlocked (place in pre-shift, arm with L).',
      threatBlurb: 'Evasive and prismatic targets. They will dive when painted over the lakes.',
      airBaseBlurb: 'Pellston Regional is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure'],
      hasAirBase: true,
      spawn: { maxActive: 4, intervalMin: 13, intervalJitter: 6, seedCount: 2, tierTable: ['passive', 'evasive', 'evasive', 'prismatic'], speedScale: 0.8 }
    },
    {
      id: 'M3',
      index: 2,
      title: 'NIGHT 3 — ICE FOG',
      kicker: 'When the straits go white, the pod goes blind over water.',
      body: [
        'Crimson-class contacts are in the AO. You have a cannon. The straits box is a cleared engage area — but watch the console for STRAITS FOG. Lake-effect ice fog will roll in on a schedule and hide anything over the water, including a USO that just dove.',
        'Use the fog. Wait for it, or wait it out. A shot over Mackinaw City or the bridge carries either way. Do not fire across a ferry.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon unlocked (place in pre-shift, arm with F).',
      threatBlurb: 'Crimson will pursue, then dive. Ice-fog windows mask the straits from the pod.',
      airBaseBlurb: 'Pellston Regional is online. A lost bird can divert and respawn after a delay.',
      unlock: ['lure', 'cannon'],
      hasAirBase: true,
      spawn: { maxActive: 5, intervalMin: 10, intervalJitter: 5, seedCount: 3, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 0.9 }
    },
    {
      id: 'M4',
      index: 3,
      title: 'NIGHT 4 — UNDER THE DECK',
      kicker: 'Full incursion. They will live under the ice.',
      body: [
        'Full spawn table, all assets released. The ground team can stage in the woods south of Mackinaw City, but they cannot walk the water — and a convoy over the bridge will trend before you reach Pellston.',
        'Wait for the midnight fog, pull them into the straits box, and finish it while the ferries are a white smear. If you lose the bird over the island or the city, the civilians will find it first.'
      ],
      assetsBlurb: 'Reaper sensors. P3 Lure. Cannon. Ground team unlocked (place staging in pre-shift; the team recovers landings and wrecks on its own. G recalls them to staging).',
      threatBlurb: 'Full spawn table. Aggressive USO dives. Ice-fog windows still hide the water.',
      airBaseBlurb: 'Pellston Regional remains online. A lost bird can still divert — if you can get it off the water.',
      unlock: ['lure', 'cannon', 'team'],
      hasAirBase: true,
      spawn: { maxActive: 7, intervalMin: 7, intervalJitter: 4, seedCount: 4, tierTable: ['passive', 'evasive', 'prismatic', 'prismatic'], speedScale: 1 }
    }
  ]
};
