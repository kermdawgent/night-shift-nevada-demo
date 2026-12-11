// Shared map-bounds logic (no input/UI). Used by every asset that follows or tracks a UFO so
// nothing is steered off the map and a contact that leaves the map is dropped cleanly.
import { WORLD } from './config.js';

export const LOST_CONTACT_MARGIN = 15;

// True if (x, z) is on the map, optionally shrunk by `margin` units on every side.
export function inMap(x, z, margin = 0) {
  const h = WORLD.half - margin;
  return Math.abs(x) <= h && Math.abs(z) <= h;
}

// Nearest point that sits `margin` units inside the map edge.
export function pullInside(x, z, margin = LOST_CONTACT_MARGIN) {
  const h = Math.max(0, WORLD.half - margin);
  return { x: Math.max(-h, Math.min(h, x)), z: Math.max(-h, Math.min(h, z)) };
}

// Where a drone should orbit after losing a contact: the last in-bounds contact position pulled
// inside by the margin, else the drone's own position if it is on the map, else that pulled inside.
export function lostContactOrbit(last, drone, margin = LOST_CONTACT_MARGIN) {
  if (last && Number.isFinite(last.x) && Number.isFinite(last.z)) return pullInside(last.x, last.z, margin);
  if (drone && inMap(drone.x, drone.z)) return { x: drone.x, z: drone.z };
  return pullInside(drone ? drone.x : 0, drone ? drone.z : 0, margin);
}
