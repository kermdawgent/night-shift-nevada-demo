// Tiny synchronous event bus. Simulation modules emit; main.js wires the
// events to HUD and audio, so state/uaps/exposure never touch DOM or sound.
//
// Event types:
//   X_POST, IG_POST          (post)        civilian social post fired
//   EXPOSURE_TICK            (level 0..1)  exposure meter crossed a whole unit
//   CATASTROPHIC_BREACH      (reason)      instant Game Over
//   CORRIDOR_BREAK           (uap)         contact left its Super Highway in sensor range
//   CRIMSON_PROXIMITY        (uap)         hostile buzzing the Reaper (throttled; hull is draining)
//   REAPER_DOWN             ({cause,x,z,y,uap?})  bird rammed/shot/hull-failed
//   REAPER_LOST              (reason)      no divert field: Game Over
//
//   BANNER                   ({text, warn, dur})  -> hud.showBanner(text, warn, dur)
//   INTEL_CARD               (card)               -> hud.pushIntelCard(card)
//
// Payloads are small and DOM-free. Emitted from:
//   NIGHT_RESET              ({night})            main.js newShift (every fresh / retried night, before the briefing)
//   NIGHT_READY              ({night, newUnlocks:[kinds]})  main.js, briefing acknowledged while PRE_SHIFT (once per night)
//   ASSET_PLACED             ({kind})             main.js placeAsset / placeCommand / RADAR / DISINFO success (after the charge)
//   ASSET_REMOVED            ({kind, refund})     main.js doPickupAt success (right-click / Delete pick-up)
//   SHIFT_COMMENCED          ({night})            main.js commenceShift, after phase = LIVE
//   DRONE_TASKED             ({kind:'gh'|'pred', mode:'orbit'|'follow'})  main.js ORBIT click (gh orbit),
//                                                 arsenal.js followUap (gh follow), logistics.js predOrbit / predTrack
//   UNKNOWN_LOCKED           ({id})               main.js enterPod / nextUnknown: camera locked an unidentified contact
//   POD_OPENED / POD_CLOSED  ({})                 main.js enterPod (view -> POD) / exitPod (view POD -> COMMAND)
//   CAMERA_MODE              ({polarity} | {zoom}) main.js cyclePolarity / cycleZoom
//   LANDING_SEEN             ({id})               a craft sets down while LIVE: assets.js (lure landing),
//                                                 ufoRoles.js (visible gift landing, Mission 6 fleet craft)
//   CANNON_AIMED             ({id})               main.js pointer-up after a pre-shift click-and-drag cannon aim (id = cannon index)
//   SUPPLY_SPENT             ({spent, budget})    commandAssets.js chargeSupply: first supply spent pre-shift this night
//   SUPPLY_LOW               ({spent, budget})    commandAssets.js chargeSupply: pre-shift allotment used up (first time this night)
//   HELLFIRE_FIRED           (uap)                logistics.js fireHellfire (pre-existing; reused)
//   MQ1_SUMMONED             ({mode:'strike'|'orbit', id?, outcome?})  logistics.js requestMq1Strike / predOrbit
//   HEAT_HIGH                ({heat})             exposure.js updateExposure: Heat crosses 90% upward (once per shift; only while < 100%, re-armed by newShift)

const listeners = new Map();

export function on(type, fn) {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(fn);
  return () => listeners.get(type).delete(fn);
}

export function emit(type, payload) {
  const set = listeners.get(type);
  if (set) for (const fn of set) fn(payload);
}
