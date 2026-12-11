//
// main.js's keydown handler matches keys through keyIs(e, id) against this table (no inline key literals),
// main.js derives the pre-shift dead keys from `liveOnly`, the pause menu (pauseMenu.js) lists every row, and
// the footer legend (index.html .legend .hint) is rebuilt from it at boot. Change a key here and the handler,
// the pause menu and the legend all follow.
//
// Key strings: 'Space' matches e.code === 'Space'; anything else matches e.key case-insensitively
// ('T' matches t / T, 'Escape' matches Escape). WASD / arrow panning is handled in renderMap.js (its own
// PAN_KEYS); the `pan` row here documents it for the menu and legend.
//
// No DOM, no game state: safe to import from anywhere.

export const KEYBINDS = [
  { id: 'tool-ORBIT', tool: 'ORBIT', keys: ['1'], label: 'Global Hawk tool (click ground: orbit; click a contact: follow)', group: 'tools' },
  { id: 'tool-CANNON', tool: 'CANNON', keys: ['2'], label: 'Cannon (pre-shift)', group: 'tools' },
  { id: 'tool-SAM', tool: 'SAM', keys: ['3'], label: 'SAM site (pre-shift)', group: 'tools' },
  { id: 'tool-RADAR', tool: 'RADAR', keys: ['4'], label: 'Radar station (pre-shift)', group: 'tools' },
  { id: 'tool-LURE', tool: 'LURE', keys: ['5'], label: 'P3 beacon (pre-shift)', group: 'tools' },
  { id: 'tool-JAMMER', tool: 'JAMMER', keys: ['6'], label: 'EW jammer (pre-shift)', group: 'tools' },
  { id: 'tool-TEAM', tool: 'TEAM', keys: ['7'], label: 'Ground team post (pre-shift)', group: 'tools' },
  { id: 'tool-ROADBLOCK', tool: 'ROADBLOCK', keys: ['8'], label: 'Roadblock (mid-shift)', group: 'tools', liveOnly: true },
  { id: 'tool-DISINFO', tool: 'DISINFO', keys: ['9'], label: 'Disinformation squad (mid-shift)', group: 'tools', liveOnly: true },
  { id: 'tool-ARV', tool: 'ARV', keys: ['0'], label: 'ARV (mid-shift)', group: 'tools', liveOnly: true },
  { id: 'tool-PRED', tool: 'PRED', keys: ['P'], label: 'MQ-1 Predator strike tool (mid-shift)', group: 'tools', liveOnly: true },
  { id: 'capture', keys: ['T', 'Space'], label: 'T / Space: open camera (command); Space: capture still (pod)', group: 'keyboard', liveOnly: true },
  { id: 'polarity', keys: ['C'], label: 'Camera polarity', group: 'keyboard', liveOnly: true },
  { id: 'zoom', keys: ['Z'], label: 'Camera zoom', group: 'keyboard', liveOnly: true },
  { id: 'nextUnknown', keys: ['N'], label: 'Pod: lock the next UNKNOWN', group: 'keyboard', liveOnly: true },
  { id: 'altitude', keys: ['R'], label: 'Global Hawk altitude', group: 'keyboard' },
  { id: 'hellfire', keys: ['H'], label: 'Hellfire at the pod lock / MQ-1 track', group: 'keyboard', liveOnly: true },
  { id: 'rtb', keys: ['B'], label: 'Global Hawk RTB (Shift+B: MQ-1 RTB)', group: 'keyboard', liveOnly: true },
  { id: 'jammer', keys: ['J'], label: 'EW jammer burst', group: 'keyboard', liveOnly: true },
  { id: 'blackout', keys: ['M'], label: 'Media blackout', group: 'keyboard', liveOnly: true },
  { id: 'releaseFollow', keys: ['X'], label: 'Release follow (back to orbit)', group: 'keyboard', liveOnly: true },
  { id: 'pickup', keys: ['Delete', 'Backspace'], label: 'Pick up the selected asset (command view)', group: 'keyboard' },
  { id: 'lure', keys: ['L'], label: 'P3 beacon on / off', group: 'keyboard', liveOnly: true },
  { id: 'cannon', keys: ['F'], label: 'Cannon status', group: 'keyboard', liveOnly: true },
  { id: 'recall', keys: ['G'], label: 'Recall ground team', group: 'keyboard', liveOnly: true },
  { id: 'pause', keys: ['Escape'], label: 'Pause / resume (command view, mid-shift); in the pod: exit to command', group: 'keyboard' },
  { id: 'exitPod', keys: ['Tab'], label: 'Pod: exit to command', group: 'keyboard' },
  { id: 'pan', keys: ['W', 'A', 'S', 'D', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'], label: 'Pan the map (command view)', group: 'keyboard', handledBy: 'renderMap' }
];

// Pointer controls (mouse and touch). Display only: the handlers live in renderMap.js / main.js.
export const MOUSE_TOUCH = [
  { id: 'click', input: 'Left click / tap ground', label: 'Use the selected tool' },
  { id: 'drag', input: 'Click-drag / touch-drag', label: 'Draw a flight path / aim (pre-shift cannon)' },
  { id: 'deploy', input: 'Drag a deck slot onto the map', label: 'Deploy that asset there' },
  { id: 'orbit', input: 'Right-drag', label: 'Orbit the camera' },
  { id: 'zoom', input: 'Wheel', label: 'Zoom (map or pod)' },
  { id: 'pickup', input: 'Right-click an asset', label: 'Pick it up (refund)' },
  { id: 'pod', input: 'Pod: move / click / hold', label: 'Steer the gimbal / capture a still / record video' },
  { id: 'pauseBtn', input: 'PAUSE button', label: 'Pause the night (mid-shift, also from the pod)' }
];

const BY_ID = new Map(KEYBINDS.map(b => [b.id, b]));

export function keybind(id) {
  return BY_ID.get(id) || null;
}

function matchKey(k, e) {
  if (k === 'Space') return e.code === 'Space';
  return typeof e.key === 'string' && e.key.toLowerCase() === k.toLowerCase();
}

// True if the keyboard event matches any key of binding `id`.
export function keyIs(e, id) {
  const b = BY_ID.get(id);
  return Boolean(b) && b.keys.some(k => matchKey(k, e));
}

// The tool binding the event selects (1-9, 0, P), or null.
export function toolForKey(e) {
  for (const b of KEYBINDS) if (b.tool && b.keys.some(k => matchKey(k, e))) return b.tool;
  return null;
}

export function isLiveOnlyKey(e) {
  return KEYBINDS.some(b => b.liveOnly && b.keys.some(k => matchKey(k, e)));
}

const KEY_LABEL = { Escape: 'Esc', Delete: 'Del', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
export function keyLabel(k) {
  return KEY_LABEL[k] || k;
}
// Display string for a binding's keys, e.g. 'T / Space', 'Shift+B' handled in the label.
export function keysLabel(b) {
  if (b.id === 'pan') return 'WASD / Arrows';
  return b.keys.map(keyLabel).join(' / ');
}

// Footer legend (index.html .legend .hint). Same order and wording as the pre-U2 hard-coded line.
export function legendText() {
  const tools = KEYBINDS.filter(b => b.tool && /^[0-9]$/.test(b.keys[0]) && b.keys[0] !== '0').map(b => b.keys[0]);
  const k = id => keybind(id).keys.map(keyLabel).join('/');
  const toolRange = tools.length ? `${tools[0]}–${tools[tools.length - 1]}` : '';
  const head = `${toolRange} Tool · ${k('tool-ARV')} ARV · ${k('tool-PRED')} MQ-1 / Drag to Deploy`;
  const rest = [
    'WASD Pan',
    'RMB Orbit',
    `${k('altitude')} Alt`,
    `${k('lure')} Beacon`,
    `${k('cannon')} Cannon`,
    `${k('jammer')} EW Burst`,
    `${k('recall')} Recall`,
    `${k('capture')} Pod`,
    `${k('nextUnknown')} Next Unknown`,
    `${k('polarity')} Polarity`,
    `${k('zoom')} Zoom`,
    `${k('pause')} Pause/Exit`
  ];
  return [head, ...rest].join(' · ');
}
