// Game loop, input wiring, event routing, and state transitions.
//
//   fixed-step simulation -> world3d sync -> active camera render -> HUD
// Simulation modules report through events.js; this file routes those events
// to the HUD and audio so the sim stays free of DOM and sound.

import { ASSET as ASSET_CFG } from './config.js';
import { SHIFT, REAPER, POLARITIES, ZOOMS, ALTITUDES, POD, EXPOSURE, ZIP, FOLLOW, SCAN, PRED, TIERS } from './config.js';
import {
  sim, prefs, resetSim, loadPrefs, savePrefs, currentAltitude, sensorRadius, toFeet,
  writeCurrentRegionProgress, applyRegionProgress, getRegionProgress,
  awardScore, canScore, fmtMoney, renderPos, getBankroll, setBankroll, refreshBankroll, campaignCleared, markMissionCleared,
  saveBankSnapshot, clearBankSnapshot, getMissionBest, setMissionBest } from './state.js';
import { on, emit } from './events.js';
import { audio } from './audio.js';
import { seedInitialContacts, updateUaps, getNearestUapInSensor, nearestUapInfo, rebuildCorridors, forceCrimsonInbound, debugSpawn } from './uaps.js';
import { updateScan, displayName, unscannedScoreMult, forcePaint, isNevadaAO, isHostile, isIdentified, isNightClock, irNightMult, droneAltFeet } from './scan.js';
import {
  canPlaceKind, tryCharge, placeJammer, placeRoadblock, placeSam,
  remainingSupply, nightSupply, forceWave, resetCommand, feedShootdown, feedAbduction,
  feedRoadblock as postRoadblock, pickupAsset, assetAt, settleSupplyScore,
  overdraftTier, nightAllotment, nightCap, overdraftUsed, forceMissionWave, feedCrashFlavor,
  packEmpLog, packScheduleIndex, roadIsBlocked
} from './commandAssets.js';
import { nightAt, currentMissions, applyRegionCampaign, AIR_BASE, CRASH, assetUnlocked, assetUnlockNight, START_REGION } from './campaign.js';
import { setActiveMap, isPlayableMap, getActiveMapId, getActiveMap, isFireWindow, isStraitsFog, inBloom, inStorm, updateStorms } from './maps/runtime.js';
import { tickPayoffs, classifyCrashSite, debugCrashPosts, getLastCrashSet } from './feed.js';
import { airTrafficTarget } from './exposure.js';
import { publishWindowSeatPost, windowSeatUsed, forceSamMisid, samMisidInfo } from './airspace.js';
import { publishReaperCrashBurst, publishEventSighting, resetFeed, publishShiftOpen, tickFlavorFeed, publishCivilianPost, publishQuoteReaction } from './feed.js';
import { updateExposure, zoneAtPoint, rebuildExposure, debugPlaceAirliner, resetExposureAnnouncements } from './exposure.js';
import {
  updateAssets, canPlace, placeLure, toggleLure, placeCannon, aimCannon, toggleCannon,
  placeTeamStaging, setTeamPath, dispatchTeam, listTeams, pickTeamFor, rebuildAssetGraph, listCannons, onLureRemoved, downUap, paintSite
} from './assets.js';
import { canvas, resizeRenderer, syncWorld, cloudOcclusion, getTerrainHeight, rebuildMapVisuals } from './world3d.js';
import { terrainOcclusion, waterHide } from './terrain.js';
import { desertInfo } from './desertScenery.js';
import { renderMap, attachMapControls, focusMap, pickGround, pickUapAt } from './renderMap.js';
import {
  resetArsenal, installFeedInterceptor, placeRadar, placeDisinfo, deployArv, fireJammer, jammerReady, jammerAutoWants, jammerAutoWhy, jammerRingTowns,
  followUap, releaseFollow, followSteer, followTargetUap, startPaintZip, chainStep, settleArsenal, creditHulls,
  lastPlaceError, arvReadyCount, hullCount, resolveImpact, disinfoCovers, onRecovered, arvDown,
  jamSelfEmpLog
} from './arsenal.js';
import { renderFlir, markFlirStale, acquireTarget, setGimbalCursor, updateGimbal, isPointLocked, resetFlirCamera, cameraSample, setCamSmooth, trackLog, probeFlirFrame, aimAt } from './renderFlir.js';
import {
  showBanner, pushOversightEmail, pushIntelCard, hideBanner, updateBanner, renderGallery, syncHud, openDebrief, closeDebrief,
  clearSocialFeed, pushSocialPost, openBriefing, closeBriefing, isBriefingOpen, scrollBriefForKey
} from './hud.js';
import { tickAlerts, clearAlerts, cycleAlertMode } from './alerts.js';
import { setLogisticsHooks, resetLogistics, startShiftLogistics, updateLogistics, ghBusy, drainCapture, requestRtb, predOrbit, predTrack, fireHellfire, hellfireEligible, requestMq1Strike, mq1LastCue } from './logistics.js';
import { MONEY, SUPPLY as SUPPLY_CFG, LOSE_MISSION_IF_BANK_NEGATIVE } from './config.js';
import { inMap } from './mapBounds.js';
import { bindOverworld, openOverworld, closeOverworld, isOverworldOpen, unlockNextRegion } from './overworld.js';
import { updateUfoRoles, resetUfoRoles, setUfoHooks, missionGift, revealMissionGift, scheduleGift } from './ufoRoles.js';
import { eventInfo, eventLandNow, eventCrimsonNow, gridRef, nearPlace } from './ufoRoles.js';
import { eventFleetFiredOn, eventScareInfo } from './ufoRoles.js';
import { disinfoTownFor } from './arsenal.js';
import { beginBannerBatch, endBannerBatch } from './hud.js';
import { createEventSite, wreckEventCraft, teamWillRecover } from './assets.js';
import { unlockedKinds, jammerHits, jammerLog } from './commandAssets.js';
import { cashCost as cashCostOf } from './commandAssets.js';
import { bookLostGear } from './commandAssets.js';
import { LOST_GEAR_COST } from './config.js';
import { focusMapOn } from './renderMap.js';
import { updateIntel, resetIntel, setIntelHooks, grantIntel } from './intel.js';
import { tickLowStigma } from './feed.js';
import { hasTech, applyTech, groupsUnlockedBy } from './tech.js';
import { openTech, isTechOpen } from './techScreen.js';
import { updateAirspace, resetAirspace, setAirspaceHooks, settleAirspace, activateBlackout } from './airspace.js';
import { spawnForeignArv, packCraft, crimsonPauseInfo } from './uaps.js';
import { createAbducteeSite, createGiftSite, removeSiteForUap, setAssetHooks, resetLureNudge } from './assets.js';
import { resetMission, updateMission, missionEvent, missionState, missionDef, MISSION_FAIL } from './missions.js';
import { shiftRealDuration, simMinutesAt, clockHHMM, elapsedAtClock } from './shiftClock.js';
import { isClockWarped, clockWarpTag } from './state.js';
import { COVER_KINDS, coverAffordable, fmtDollars } from './state.js';
import { replayPay, projectedEndBank } from './state.js';
import { pausableTimeout } from './uiPause.js';
import { initTips, tipsQa, tipPausesGame } from './tips.js';
import { initPauseMenu, syncPauseMenu, isUserPaused, isNightFrozen, isPauseMenuOpen, setUserPaused, pauseQa } from './pauseMenu.js';
import { keyIs, toolForKey, isLiveOnlyKey, legendText } from './keybinds.js';

// order, so text / warn flag / duration / sequence are exactly what the old direct calls produced.
on('BANNER', b => showBanner(b.text, b.warn, b.dur));
on('INTEL_CARD', card => pushIntelCard(card));
initTips();

on('BANK_DRAW', d => {
  if (!d || !(d.amount > 0)) return;
  const what = d.kind === 'payoff' ? 'PAYOFF' : String(d.kind || '').toUpperCase();
  // Deferred so it lands after the caller's own "DEPLOYED" banner.
  setTimeout(() => { showBanner(`${what} — DRAWING ON CAMPAIGN BANK — ${fmtDollars(d.amount)}`, false, 2.6); syncHud(false); }, 0);
});
on('PAYOFF_REFUSED', d => {
  showBanner(`PAYOFF — NEED ${fmtMoney(d && d.cost)} (FUNDS ${fmtMoney(sim.score || 0)} + BANK ${fmtDollars(getBankroll())})`, true, 2.2);
  audio.playAlert(false);
});

setUfoHooks({
  getTerrainHeight: (x, z) => getTerrainHeight(x, z),
  createDropoff: (x, z, info, u) => createAbducteeSite(x, z, info, u),
  spawnGiftCraft: (x, z, opts) => {
    const h = 300 + 10;
    let sx = x > 0 ? -h : h, sz = (Math.random() * 2 - 1) * 200;
    if (opts && opts.near) {
      const a = Math.atan2(-z, -x) + (Math.random() - 0.5) * 1.2;
      sx = x + Math.cos(a) * 70; sz = z + Math.sin(a) * 70;
    }
    const u = debugSpawn('passive', sx, 40, sz, 0, 0);
    u.gift = true;
    u.tierKey = 'passive'; u.tier = TIERS.passive;
    u.latentHostile = false; u.paintedHostile = false; u.hostileAt = null;
    return u;
  },
  landGift: u => createGiftSite(u),
  liftGift: u => { removeSiteForUap(u.id); u.mode = 'flight'; u.vy = 6; u.vx = (u.x > 0 ? 1 : -1) * 18; },
  missionGiftDef: () => { const d = missionDef(); return d && d.gift ? d.gift : null; },
  giftSecured: g => Boolean(g.craft && (sim.sites || []).some(s => s.uapId === g.craft.id && s.secured)),
  onGiftCaptured: g => { markGiftCaptured(g); },
  onGiftLeft: g => { if (!g.captured) missionEvent('GIFT_LEFT', { gift: g }); },
  spawnForeign: (cls, x, z) => spawnForeignArv(cls, x, z),
  spawnEventCraft: (x, z) => {
    const u = debugSpawn('passive', x, 40, z, 0, 0);
    u.eventFleet = true;
    u.lureImmune = true;
    u.abductCool = 1e9;
    u.tierKey = 'passive'; u.tier = TIERS.passive;
    u.latentHostile = false; u.paintedHostile = false; u.hostileAt = null;
    return u;
  },
  spawnEventCrimson: (x, z) => {
    const u = debugSpawn('crimson', x, 40, z, 0, 0);
    u.eventCrimson = true;
    u.lureImmune = true;
    u.abductCool = 1e9;
    return u;
  },
  landEventCraft: u => createEventSite(u),
  liftEventCraft: u => {
    if ((sim.sites || []).some(s => s.uapId === u.id && s.kind === 'intact' && !s.secured)) removeSiteForUap(u.id);
  },
  wreckEventCraft: u => wreckEventCraft(u),
  onEventLanded: ({ count, label, x, z }) => {
    if (sim.phase !== 'LIVE') return;
    showBanner(`THE EVENT — ${count} CRAFT DOWN NEAR ${String(label || 'THE BASIN').toUpperCase()}`, true, 4);
    audio.playAlert(true);
    publishEventSighting({ kind: 'landing', source: 'landing', x, z, craft: 'FLEET', force: true });
    focusOn(x, z);
  },
  onEventCraftWrecked: ({ left }) => {
    if (sim.phase !== 'LIVE') return;
    showBanner(`FLEET CRAFT DESTROYED — ${left} LEFT INTACT`, true, 3);
    audio.playAlert(true);
  },
  onEventLeft: ({ count }) => {
    if (sim.phase !== 'LIVE') return;
    showBanner(`THE FLEET IS LEAVING — ${count} CRAFT LIFTING OFF UNRECOVERED`, true, 4);
    audio.playAlert(true);
  },
  onEventSpooked: ({ count, x, z, label }) => {
    if (sim.phase !== 'LIVE') return;
    showBanner(`FLEET SPOOKED — THEY'RE LEAVING${count ? ` (${count} CRAFT)` : ''}`, true, 4);
    audio.playAlert(true);
    const place = nearPlace(x, z) || label || 'the basin';
    publishCivilianPost({
      source: 'landing', kind: 'flavor', place, x, z,
      text: `Heard shots out past ${place}, then a whole formation of lights went straight up and vanished. Whatever that was, it is not coming back.`,
      penaltyMult: 0, flavor: true, force: true
    });
  }
});
function fleetFire(t, by) { if (t && t.eventFleet && sim.phase === 'LIVE') eventFleetFiredOn(t, by); }
on('CANNON_FIRE', ({ target }) => fleetFire(target, 'cannon'));
on('SAM_LAUNCH', ({ target, airliner }) => { if (!airliner) fleetFire(target, 'sam'); });
on('SAM_LAUNCH', () => audio.playRadarPing());
on('HELLFIRE_FIRED', u => fleetFire(u, 'hellfire'));
on('UAP_DOWNED', u => { if (u && u.downSource !== 'jammer' && u.downSource !== 'event') fleetFire(u, u.downSource || 'fire'); });
function focusOn(x, z) { if (typeof focusMapOn === 'function') focusMapOn(x, z); }
function giftSiteBanner(g) {
  const r = sim.reaper;
  const road = g.roadLabel ? `BESIDE ${g.roadLabel}${roadIsBlocked(g.roadId) ? '' : ' — CLOSE THE ROAD'} · ` : '';
  noRoadGiftCheck(g);
  showBanner(`GIFT SITE MARKED — ${road}${Math.round(Math.hypot(g.x - r.x, g.z - r.z))}u FROM THE GLOBAL HAWK`, false, road ? 5 : 3.5);
}
setIntelHooks({
  onIntel: card => {
    missionEvent('INTEL', { card, elapsed: sim.elapsedReal });
    if (card && card.kind === 'gift' && sim.phase === 'LIVE') {
      const g = missionGift();
      if (g && g.predicted && !g.revealFramed) { g.revealFramed = true; focusOn(g.x, g.z); giftSiteBanner(g); }
    }
  },
  onEventFix: fx => {
    if (!fx || sim.phase !== 'LIVE') return;
    showBanner(`LEGACY FIX — FLEET LANDS NEAR ${fx.grid}`, false, 4);
    focusOn(fx.x, fx.z);
  }
});
setAirspaceHooks({
  nightIndex: () => prefs.campaignLevel || 0,
  onOversightEmail: mail => pushOversightEmail(mail)
});
setAssetHooks({ // abductee intel is granted inside assets.js bankRetrieval
  lureNudge: () => { const d = missionDef(); return d && d.lureNudge ? d.lureNudge : null; }
});

const night = () => nightAt(prefs.campaignLevel);
const toolAllowed = tool => tool === 'ORBIT' || (tool === 'PRED' ? (isNevadaAO() && assetUnlocked(night(), 'pred')) : assetUnlocked(night(), tool.toLowerCase()));
let shiftSuccess = false;

const overlay = document.getElementById('hudOverlay');
const overlayCtx = overlay.getContext('2d');
const STEP = 1 / 60;

// ---------------------------------------------------------------------------
// Simulation events -> HUD / audio
// ---------------------------------------------------------------------------
on('X_POST', post => { pushSocialPost(post); audio.playSocialPing(false); });
on('IG_POST', post => { pushSocialPost(post); audio.playSocialPing(true); });
on('EXPOSURE_TICK', level => audio.playExposureTick(level));
on('CATASTROPHIC_BREACH', reason => {
  audio.playGameOver();
  showBanner('CATASTROPHIC BREACH — OPERATION COMPROMISED', true, 4);
  // MISSION_FAILED handler won't re-trigger; the existing breach reason stays on the fail card.
  if (sim.cityCrash && !sim.cityCrash.contained) missionEvent('TOWN_CRASH', { place: sim.cityCrash.town });
  // missions.fail() is a no-op if already failed; failShift() skips since phase is GAME_OVER.
  else missionEvent('SHIFT_FAILED', { reason: reason || sim.gameOverReason });
  endShift();
});
on('CONTACT_PAINTED', u => {
  if (!u || sim.phase !== 'LIVE' || !isNevadaAO()) return;
  if (u.paintSource === 'drone') {
    startPaintZip(u);
    showBanner('CONTACT PAINTED — CRIMSON CONFIRMED · BREAK!', true, 3.5);
  }
});
on('CONTACT_IDENTIFIED', u => {
  // radar IDs are free intel; only drone / ARV IDs start a scoring chain
  if (u && isNevadaAO() && u.identSource !== 'radar') chainStep(u.id, 'ident', Math.round(SCAN.identBase * ((u.cls && u.cls.mult) || 1)), u.cls && u.cls.name);
  if (u && isNevadaAO()) missionEvent('CONTACT_IDENTIFIED', { uap: u, inPod: sim.view === 'POD' });
  if (u && u.identSource === 'radar') audio.playRadarPing();
});
on('SITE_IDENTIFIED', s => {
  if (s && isNevadaAO() && s.caseId != null) chainStep(s.caseId, 'ident', Math.round(SCAN.identBase * ((s.cls && s.cls.mult) || 1)), s.cls && s.cls.name);
});
on('CORRIDOR_BREAK', u => {
  if (sim.banner.timer <= 0) showBanner(`${u.cls.name} BREAKING CORRIDOR — ${u.tier.label}`, false, 1.8);
});
on('CRIMSON_PROXIMITY', () => {
  const hull = Math.round(sim.reaper.hull ?? 100);
  showBanner(`CRIMSON PASS — HULL ${hull}%`, true, 1.6);
  audio.playAlert(true);
});
const CAUSE_TXT = { collision: 'RAMMED', shot: 'SHOT DOWN', hull: 'HULL FAILURE' };
on('REAPER_DOWN', ({ cause, x, z, y }) => {
  const r = sim.reaper;
  if (sim.view === 'POD') exitPod();
  audio.playImpact();
  const m1Loss = isNevadaAO() && !night().hasAirBase;
  if (canScore() && !m1Loss) awardScore(-Math.min(CRASH.scorePenalty, sim.score + 99999), { kind: 'loss', label: 'GLOBAL HAWK LOST' });
  const e = sim.exposure;
  e.heat = Math.min(EXPOSURE.heatMax, e.heat + CRASH.heatSpike);
  e.peakHeat = Math.max(e.peakHeat, e.heat);
  let ty = 0;
  try { ty = getTerrainHeight(x, z); } catch (_) { /* ignore */ }
  sim.reaperWrecks.push({ id: sim.wreckSeq++, x, z, y: ty, age: 0 });
  r.losses += 1;
  showBanner(`GLOBAL HAWK DOWN — ${CAUSE_TXT[cause] || 'LOST'}`, true, 4);
  if (sim.phase === 'LIVE') publishReaperCrashBurst({ x, z });
  if (night().hasAirBase) {
    r.respawnAt = sim.elapsedReal + CRASH.respawnDelay;
    // (LOST_GEAR_COST.gh; one token per loss so a second crash is charged again).
    const gear = canScore() ? bookLostGear('gh', { id: `GH-${r.losses}` }, null, true) : 0;
    if (gear) showBanner(`GLOBAL HAWK DOWN — ${CAUSE_TXT[cause] || 'LOST'} — REPLACEMENT ${fmtDollars(gear)} CHARGED`, true, 4);
  } else {
    if (m1Loss && canScore()) bookLostGear('gh', { id: `GH-${r.losses}` }, null, true);
    sim.gameOverReason = night().droneLossText || `GLOBAL HAWK LOST — NO DIVERT FIELD (${CAUSE_TXT[cause] || 'DOWN'})`;
    sim.phase = 'GAME_OVER';
    shiftSuccess = false;
    audio.playGameOver();
    missionEvent('REAPER_LOST', { reason: sim.gameOverReason });
    endShift();
  }
});
on('STALKER_INBOUND', () => {
  showBanner('AGGRESSIVE CONTACT INBOUND — IT IS HUNTING YOUR DRONES', true, 3.5);
  audio.playAlert(true);
  if (!assetUnlocked(night(), 'pred')) pushIntelCard({ kind: 'tip', title: 'HARASSER: ID IT, WATCH IT', text: 'It makes passes at the Global Hawk but cannot bring it down tonight. Identify it with the camera (T) and keep the bird flying until 05:00; you have nothing that shoots tonight.' });
  else if (assetUnlocked(night(), 'cannon')) pushIntelCard({ kind: 'tip', title: 'STALKER: BAIT IT INTO THE GUNS', text: 'It makes passes at the nearer drone. Identify it with the Global Hawk camera, then fly the Global Hawk (or the MQ-1) over your cannon arc so the guns get a clean shot, or call an MQ-1 Hellfire on it. Keep any shootdown away from the towns.' });
  else pushIntelCard({ kind: 'tip', title: 'HARASSER: ID IT, THEN HELLFIRE IT', text: 'It makes passes at the nearer drone. Identify it with the Global Hawk camera (T), then call the MQ-1 to Hellfire it over open desert; if the MQ-1 is out of range it will fly closer. Keep the Global Hawk moving and away from the towns.' });
});
on('STALKER_PASS', ({ target, hull, harmless }) => {
  const mq1Tip = unlockedKinds().includes('cannon') ? 'LEAD IT TO THE CANNONS' : 'HELLFIRE IT OR BREAK OFF';
  const ghText = harmless ? 'AGGRESSIVE PASS — NO DAMAGE' : `AGGRESSIVE PASS — HULL ${hull}%`;
  showBanner(target === 'gh' ? ghText : `AGGRESSIVE PASS ON THE MQ-1 — ${mq1Tip}`, true, 1.8);
  audio.playAlert(true);
});
on('REAPER_LOST', reason => {
  audio.playGameOver();
  showBanner(reason, true, 4);
  endShift();
});

// Phase 3 asset events
on('CRIMSON_INBOUND', ({ town }) => {
  showBanner(`CRIMSON INBOUND — ${String(town).toUpperCase()}`, true, 3.2);
  audio.playAlert(true);
});
on('UAP_LURED', u => showBanner(`P3 CONTACT: ${u.cls.name} DIVERTING TO LURE`, false, 2.4));
on('ABDUCTED', u => {
  showBanner(`CRIMSON ABDUCTION — ${u.cls.name} CARRYING ABDUCTEE`, true, 2.8);
  audio.playAlert(true);
  publishEventSighting({ kind: 'abduction', source: 'abduction', x: u.x, z: u.z, craft: u.cls?.name, force: true });
  feedAbduction(u.x, u.z, u.abductee?.place);
});
on('UAP_LANDED', s => {
  noteInteracted(s, 'landed');
  const landPts = Math.round(__LURE.landingPts * s.cls.mult);
  awardScore(landPts, { kind: 'landing', label: 'LANDINGS — CRAFT SET DOWN' });
  showBanner(`P3 LANDING: ${s.cls.name} (${fmtMoney(landPts, true)}) — ${recoverTail(s)}`, false, 3);
  audio.playAlert(false);
  publishEventSighting({ kind: 'landing', source: 'landing', x: s.x, z: s.z, craft: s.cls?.name, force: true });
});
on('CANNON_FIRE', ({ hit, target, cannon }) => {
  audio.playCannon(hit);
  if (target?.decoy) {
    sim.exposure.heat += LEVEL.decoys?.trapHeat ?? 12;
    showBanner('DECOY TRAP', true, 2.4);
  } else if (!hit) showBanner(`CANNON MISS — ${target.cls.name}`, false, 1.4);
  const c = cannon || (sim.assets.cannons && sim.assets.cannons[0]) || sim.assets.cannon;
  if (c && !zoneAtPoint(c.x, c.z)) {
    publishEventSighting({ kind: 'cannon', source: 'cannon', x: c.x, z: c.z, craft: target.cls?.name });
  }
  if (hit && target && !target.decoy) feedShootdown(target.x, target.z, target.cls?.name);
});
on('HELO_INBOUND', () => showBanner('HELO INBOUND — REPLACEMENT SQUAD', false, 2.8));
on('TEAM_LOST', () => { /* banner is raised in helo.js */ });
const RECOVER_TAIL = {
  team: 'GROUND TEAM WILL RECOVER',
  range: 'OUT OF TEAM RANGE: PAINT IT WITH THE DRONE CAMERA',
  unidentified: 'IDENTIFY OR PAINT IT BEFORE THE TEAM WILL GO',
  none: 'NO GROUND TEAM STAGED'
};
function recoverTail(site) { return RECOVER_TAIL[teamWillRecover(site)] || RECOVER_TAIL.range; }
on('UAP_DOWNED', u => {
  if (u && u.eventCrimson && sim.phase === 'LIVE') missionEvent('EVENT_CRIMSON_DOWN', { uap: u });
  if (u.decoy) {
    sim.exposure.heat += LEVEL.decoys?.trapHeat ?? 12;
    showBanner('DECOY TRAP', true, 2.4);
    return;
  }
  noteInteracted(u, 'downed');
  showBanner(`SPLASH — ${u.cls.name} DOWN`, false, 2);
  if (sim.phase === 'LIVE') missionEvent('UAP_DOWN', { uap: u, cause: u.downSource || null, inTown: false });
  if (sim.phase === 'LIVE' && u.missionWave) missionEvent('WAVE_CRAFT_DOWN', { uap: u });
});
on('AIRLINER_DOWN', inc => missionEvent('AIRLINER_DOWN', { cause: inc && inc.cause }));
on('PACK_PASS', ({ target, hull, rtb }) => {
  if (target === 'gh') showBanner(`PACK PASS ON THE GLOBAL HAWK — HULL ${hull}%`, true, 1.8);
  else if (!rtb) showBanner(`PACK PASS ON THE MQ-1 — AIRFRAME ${hull}%`, true, 1.8);
  audio.playAlert(true);
});
on('JAMMER_UNDER_ATTACK', () => audio.playAlert(true));
on('GIFT_LANDED', g => {
  if (!g || !g.mission || g.hidden || sim.phase !== 'LIVE') return;
  focusOn(g.x, g.z);
  giftSiteBanner(g);
});
on('MISSION_WAVE_SPAWNED', ({ uaps }) => missionEvent('WAVE_SPAWNED', { uaps }));
const revealedRoadGift = () => {
  const d = missionDef();
  if (!d || !d.gift || !d.gift.nearRoad) return null;
  const g = missionGift();
  return g && g.roadId && !g.hidden ? g : null;
};
on('ROADBLOCK_POSTED', ({ roadId }) => {
  if (sim.phase !== 'LIVE') return;
  const g = revealedRoadGift();
  missionEvent('ROADBLOCK_POSTED', { roadId, giftRoadId: g ? g.roadId : null, giftRevealed: Boolean(g) });
});
const giftRoadBlocked = () => { const g = revealedRoadGift(); return Boolean(g && roadIsBlocked(g.roadId)); };
// auto-completes blockGiftRoad at reveal so the night is never unwinnable.
function noRoadGiftCheck(g) {
  const d = missionDef();
  if (g && g.mission && !g.hidden && !g.roadId && d && d.gift && d.gift.nearRoad) missionEvent('GIFT_NO_ROAD', {});
}
on('MISSION_WAVE_ESCAPED', u => {
  if (sim.phase === 'LIVE') missionEvent('WAVE_CRAFT_ESCAPED', { uap: u });
});

// nothing banked); all primaries done just raises a banner and the shift continues.
let endingShift = false;
function failShift(reason) {
  if (sim.phase !== 'LIVE') return; // already over (e.g. town crash / no-replacement drone loss)
  sim.gameOverReason = reason || 'NIGHT FAILED';
  sim.phase = 'GAME_OVER';
  shiftSuccess = false;
  audio.playGameOver();
  showBanner(`NIGHT FAILED — ${sim.gameOverReason}`, true, 4);
  endShift();
}
on('MISSION_FAILED', ({ reason }) => failShift(reason));
on('MISSION_CRIMSON_PAUSE_BANNER', () => {
  if (sim.phase === 'LIVE') showBanner('INTEL IN — CRIMSON TRAFFIC PAUSED', false, 3);
});
on('MISSION_CRIMSON_RESUME', () => {
  if (sim.phase !== 'LIVE') return;
  showBanner('CRIMSON TRAFFIC RESUMING', true, 3);
  audio.playAlert(true);
});
on('MISSION_PRIMARY_COMPLETE', () => {
  if (sim.phase !== 'LIVE' || endingShift) return;
  showBanner('OBJECTIVE COMPLETE — END SHIFT WHEN READY', false, 4);
  audio.playAlert(false);
});
function countCargoInHand() {
  const d = missionDef();
  if (!d || d.rule !== 'recover') return;
  for (const t of listTeams()) {
    const c = t && t.carrying;
    if (!c || c.inHandCounted) continue;
    c.inHandCounted = true;
    missionEvent('RECOVERED', { retrieval: { kind: c.kind, className: c.cls && c.cls.name, inHand: true } });
  }
}
let recoverHintShown = false;
function tickRecoverHint() {
  if (recoverHintShown) return;
  const d = missionDef();
  if (!d || d.rule !== 'recover' || !d.recoverHintAt) return;
  if (sim.elapsedReal < elapsedAtClock(d.recoverHintAt)) return;
  recoverHintShown = true;
  const ms = missionState();
  if (!ms || ms.recovered !== 0) return;
  showBanner('CASE FILE STILL EMPTY — RECOVERY TAKES ~1 H; GET A KILL DOWN NOW', true, 4);
  audio.playAlert(true);
  pushIntelCard({ kind: 'tip', title: 'CASE FILE STILL EMPTY', text: 'A ground team needs about an hour of shift clock to drive out, secure a wreck and bring it home. Down a craft near a staged team now, or paint a far crash with the drone camera so the team will go.' });
}
// End Shift button (timeout=false) or 05:00 (timeout=true): the mission decides pass/fail.
function requestEndShift(timeout = false) {
  if (sim.phase !== 'LIVE') return;
  endingShift = true;
  let res;
  try {
    if (timeout) countCargoInHand();
    res = missionEvent(timeout ? 'SHIFT_TIMEOUT' : 'SHIFT_END_REQUESTED');
  } finally { endingShift = false; }
  if (res && !res.pass) { failShift(res.reason || MISSION_FAIL.endedEarly); return; }
  endShift();
}
on('NOFLY_ENTER', z => showBanner(z === 'p56' ? 'P-56 PROHIBITED AIRSPACE — LEAVE NOW' : 'FRZ — RESTRICTED AIRSPACE', true, 2.6));
on('AIRLINER_PROXIMITY', () => showBanner('AIRLINER PROXIMITY', true, 2.2));
on('UAP_CRASHED', s => {
  audio.playImpact();
  const eventWreck = s && s.eventFleet && s.downSource === 'event';
  if (sim.phase === 'LIVE' && !eventWreck) showBanner(`CRASH SITE MARKED — ${recoverTail(s)}`, false, 3);
  if (s && !s.arvId) publishEventSighting({ kind: 'crash', source: 'crash', x: s.x, z: s.z, craft: s.cls?.name, force: true, penaltyScale: (s.downSource === 'jammer' || eventWreck) ? 0 : 1 });
  if (s && !s.arvId && s.kind === 'wreck') feedCrashFlavor(s);
});
on('SECURING_STARTED', s => showBanner(`TEAM ON SITE — SECURING ${s.cls.name}`, false, 2));
on('SITE_SECURED', s => showBanner(`${s.cls.name} SECURED — EXFIL TO STAGING`, false, 2.4));
on('RETRIEVAL_COMPLETE', r => {
  if (sim.phase === 'LIVE') missionEvent('RECOVERED', { retrieval: r });
  if (r.kind === 'intact' && isNevadaAO()) grantIntel('recovered');
  showBanner(`RETRIEVAL COMPLETE: ${r.kind.toUpperCase()} ${r.className} (${fmtMoney(r.pts, true)})${r.kind === 'intact' ? ' · RECOVERY BONUS' : ''}${r.abductee ? ' · ABDUCTEE RECOVERED' : ''}`, false, 3);
  audio.playSocialPing(false);
});
on('SITE_LOST', s => {
  showBanner(`${s.cls.name} LIFTED OFF — RETRIEVAL WINDOW LOST`, true, 2.6);
  audio.playAlert(true);
});
on('TEAM_SUPPRESSED', () => {
  showBanner('GROUND TEAM SUPPRESSED — CRIMSON CONTACT OVERHEAD', true, 2.4);
  audio.playAlert(true);
});

// ---------------------------------------------------------------------------
// State transitions
// ---------------------------------------------------------------------------

function applyWorldForRegion(id) {
  const mapId = isPlayableMap(id) ? id : 'nevada';
  setActiveMap(mapId);
  applyRegionCampaign(mapId);
  rebuildExposure();
  rebuildAssetGraph();
  rebuildCorridors();
  rebuildMapVisuals();
  return mapId;
}

function enterRegion(id, index) {
  closeOverworld(true);
  writeCurrentRegionProgress();
  const mapId = applyWorldForRegion(id);
  applyRegionProgress(mapId);
  if (Number.isInteger(index)) {
    const last = currentMissions().length - 1;
    const unlocked = getRegionProgress(mapId).unlocked;
    prefs.campaignLevel = Math.max(0, Math.min(unlocked, last, index));
    writeCurrentRegionProgress();
  }
  savePrefs();
  newShift({ brief: true });
}

function commenceShift() {
  closeBriefing();
  resetMission(night().mission || null);
  refreshBankroll();
  if (isNevadaAO()) {
    sim.bankSnapshot = getBankroll(); // post-purchase: wins keep the buy (replayPay uses this)
    const supplyCost = Math.max(0, Math.round(Number(sim.supplyBought) || 0));
    // Persist the pre-purchase bank: a tab close mid-shift restores BANK_SNAP_KEY, and supplyBought would be lost.
    saveBankSnapshot(sim.bankSnapshot + supplyCost);
  }
  sim.phase = 'LIVE';
  publishShiftOpen();
  if (isNevadaAO() && assetUnlocked(night(), 'pred')) startShiftLogistics(); else sim.pred = null;
  showBanner('SHIFT COMMENCED — 21:00 Z PATROL ACTIVE', false, 2.2);
  const tip = isNevadaAO() && night().tip;
  if (tip) pushIntelCard({ kind: 'tip', title: tip.title, text: tip.text });
  for (const b of (sim.assets.roadblocks || [])) {
    if (!b.posted) { b.posted = true; postRoadblock(b); }
  }
  emit('SHIFT_COMMENCED', { night: prefs.campaignLevel || 0 });
}

// True when banking this shift (Nevada mission) would leave the campaign bank below $0.
function overBudgetAtEnd() {
  if (!isNevadaAO() || sim.banked || !missionState()) return false;
  return projectedEndBank() < 0;
}
// when LOSE_MISSION_IF_BANK_NEGATIVE is on. Returns the fail reason, or null.
function overBudgetReason() {
  if (!overBudgetAtEnd()) return null;
  const owed = fmtDollars(Math.abs(projectedEndBank()));
  const md = missionDef();
  if (md && md.final === true) return `OVER BUDGET — THE CAMPAIGN BANK WOULD END AT -${owed}. THE PROGRAM IS SHUT DOWN.`;
  if (LOSE_MISSION_IF_BANK_NEGATIVE) return `OVER BUDGET — THE CAMPAIGN BANK WOULD END AT -${owed}. THE SHIFT IS A LOSS.`;
  return null;
}
function endShift() {
  if (sim.view === 'POD') exitPod();
  releaseFollow();
  if (sim.phase === 'LIVE') settleArsenal();
  if (sim.phase === 'LIVE') for (const f of (sim.arvFleet || [])) if (f.state === 'down' && f.keepDown) bookLostGear('arv', f, f.id, true);
  if (sim.phase === 'LIVE' || sim.phase === 'GAME_OVER') settleAirspace();
  if (sim.phase === 'LIVE' || sim.phase === 'GAME_OVER') settleSupplyScore();
  // Checked after settlements so the delta is final. Settlements already ran, so we switch to GAME_OVER
  // in place (same shape as failShift) instead of re-entering endShift.
  const overBudget = sim.phase === 'LIVE' ? overBudgetReason() : null;
  if (overBudget) {
    sim.gameOverReason = overBudget;
    sim.phase = 'GAME_OVER';
    shiftSuccess = false;
    audio.playGameOver();
    const label = /PROGRAM IS SHUT DOWN/.test(overBudget) ? 'CAMPAIGN FAILED' : 'NIGHT FAILED';
    showBanner(`${label} — ${sim.gameOverReason}`, true, 4);
    missionEvent('SHIFT_FAILED', { reason: sim.gameOverReason }); // records failReason; failShift no-ops (not LIVE)
  }
  bankShift();
  if (sim.phase === 'LIVE') {
    sim.phase = 'DEBRIEF';
    shiftSuccess = true;
  }
  // report R&D groups whose gating mission this was (first clear only).
  let rdUnlocked = [];
  if (shiftSuccess && sim.phase === 'DEBRIEF' && isNevadaAO()) {
    const before = campaignCleared();
    markMissionCleared(prefs.campaignLevel);
    if (prefs.campaignLevel > before) rdUnlocked = groupsUnlockedBy(prefs.campaignLevel);
    savePrefs();
  }
  if (shiftSuccess && sim.phase === 'DEBRIEF' && prefs.campaignLevel < currentMissions().length - 1) {
    prefs.campaignUnlocked = Math.max(prefs.campaignUnlocked, prefs.campaignLevel + 1);
    writeCurrentRegionProgress();
    savePrefs();
  }
  if (shiftSuccess && sim.phase === 'DEBRIEF' && prefs.campaignLevel >= currentMissions().length - 1) {
    unlockNextRegion(prefs.regionId || START_REGION);
  }
  openDebrief({
    success: shiftSuccess,
    canNext: shiftSuccess && prefs.campaignUnlocked > prefs.campaignLevel,
    lastNight: prefs.campaignLevel >= currentMissions().length - 1,
    rdUnlocked
  });
}

function nextNight() {
  if (prefs.campaignUnlocked > prefs.campaignLevel) {
    prefs.campaignLevel += 1;
    writeCurrentRegionProgress();
    savePrefs();
    newShift();
    return;
  }
  if (prefs.campaignLevel >= currentMissions().length - 1 && shiftSuccess) {
    closeDebrief();
    openOverworld();
    return;
  }
  savePrefs();
  newShift();
}

function setNight(i) {
  prefs.campaignLevel = Math.max(0, Math.min(prefs.campaignUnlocked, i | 0));
  writeCurrentRegionProgress();
  savePrefs();
  newShift();
}

function newShift(opts = {}) {
  shiftSuccess = false;
  autoJamAcc = 0;
  recoverHintShown = false;
  resetReticle();
  resetMission(night().mission || null);
  if (!sim.banked) restoreFailedNightBank();
  resetSim();
  pruneShots();
  resetExposureAnnouncements();
  refreshBankroll();
  resetLogistics();
  resetUfoRoles();
  resetLureNudge();
  resetIntel();
  resetAirspace();
  sim.banked = false;
  if (!(isNevadaAO() && assetUnlocked(night(), 'pred'))) sim.pred = null;
  resetCommand();
  resetArsenal();
  clearAlerts();
  if (night().hasAirBase) {
    const r = sim.reaper;
    r.x = AIR_BASE.x;
    r.z = AIR_BASE.z;
    r.orbitCenter = { x: AIR_BASE.x, z: AIR_BASE.z };
  }
  resetFeed();
  seedInitialContacts();
  hideBanner();
  clearSocialFeed();
  closeDebrief();
  renderGallery();
  if (MID_SHIFT_TOOLS.has(sim.tool)) sim.tool = 'ORBIT';
  syncHud(false); // re-enable console buttons immediately, not next frame
  nightReadySent = false;
  emit('NIGHT_RESET', { night: prefs.campaignLevel || 0 });
  if (opts.brief !== false) openBriefing();
}
const MID_SHIFT_TOOLS = new Set(['ROADBLOCK', 'DISINFO', 'ARV', 'PRED']);
let nightReadySent = false;
// this night adds over the previous one (same rule as the briefing's NEW ASSETS line).
function announceNightReady() {
  if (nightReadySent || sim.phase !== 'PRE_SHIFT') return;
  nightReadySent = true;
  const list = currentMissions() || [];
  const i = prefs.campaignLevel || 0;
  const cur = (list[i] && list[i].unlock) || [];
  const prev = i > 0 ? ((list[i - 1] && list[i - 1].unlock) || []) : [];
  emit('NIGHT_READY', { night: i, newUnlocks: cur.filter(k => !prev.includes(k)) });
}

const paintableSite = s => s && !s.secured && !s.mapHidden && (s.kind === 'wreck' || s.kind === 'intact');
function nearestSiteInSensor() {
  const r = sim.reaper;
  const range = sensorRadius();
  let best = null; let bd = Infinity;
  for (const s of sim.sites || []) {
    if (!paintableSite(s)) continue;
    const d = Math.hypot(s.x - r.x, s.z - r.z);
    if (d <= range && d < bd) { bd = d; best = s; }
  }
  return best;
}
function lockedPodSite() {
  const id = sim.pod.lockedSiteId;
  return id == null ? null : (sim.sites || []).find(s => s.id === id && !s.secured) || null;
}
// Paint a site and show the banner; returns the bonus paid (or -1 if not painted now).
function groundCoordinates(site, silent = false) {
  const pay = paintSite(site);
  if (pay < 0) return pay;
  if (!silent) showBanner(`GROUND COORDINATES — SITE PAINTED ${fmtMoney(pay, true)}`, false, 2.8);
  return pay;
}
// `sites`; shows the banner for the first. Returns true when a banner went up.
function siteIdentCallout(sites) {
  let first = null;
  for (const s of sites) {
    if (!s || s.identCalled || s.arvId) continue;
    s.identCalled = true;
    if (!first) first = s;
  }
  if (!first) return false;
  const cn = first.cls && first.cls.id !== 'arv' ? first.cls.name : null;
  const what = first.identified !== false && cn ? cn : (first.kind === 'intact' ? 'LANDING' : 'WRECK');
  const place = nearPlace(first.x, first.z);
  showBanner(`SITE IDENTIFIED — ${what} · ${place ? 'NEAR ' + String(place).toUpperCase() : gridRef(first.x, first.z)}`, false, 2.4);
  return true;
}
// Show a banner after a short delay (so a SITE IDENTIFIED callout stays readable first).
function laterBanner(text, danger, dur, delay = 1.2) {
  pausableTimeout(() => { if (sim.phase === 'LIVE') showBanner(text, danger, dur); }, delay * 1000);
}
const paintMsg = (n, paid) => (n > 1 ? `GROUND COORDINATES — ${n} SITES PAINTED ${fmtMoney(paid, true)}` : `GROUND COORDINATES — SITE PAINTED ${fmtMoney(paid, true)}`);
// Sites the pod is imaging on this capture: the locked site, the landed target's intact site,
// and any wreck/intact site in frame inside the sensor footprint.
function podImagedSites(target, aspect) {
  const out = new Set();
  const ls = lockedPodSite();
  if (ls) out.add(ls);
  if (target && target.mode === 'landed') {
    const s = (sim.sites || []).find(q => q.uapId === target.id && q.kind === 'intact');
    if (s) out.add(s);
  }
  const r = sim.reaper;
  const range = sensorRadius();
  const near = (sim.sites || []).filter(s => paintableSite(s) && Math.hypot(s.x - r.x, s.z - r.z) <= range);
  for (const s of uapsInFrame(near, aspect)) out.add(s);
  return [...out].filter(paintableSite);
}

function enterPod() {
  if (sim.phase === 'DEBRIEF' || sim.phase === 'GAME_OVER') return;
  resetFlirCamera();
  if (sim.reaper.down) {
    showBanner('BIRD IS DOWN', true, 1.6);
    return;
  }
  if (ghBusy()) {
    showBanner('GLOBAL HAWK RTB — POD OFFLINE UNTIL RESUPPLY', true, 1.8);
    return;
  }
  const target = getNearestUapInSensor();
  const site = target ? null : nearestSiteInSensor();
  if (!target && !site) {
    showBanner('NO CONTACT IN SENSOR FOOTPRINT', false, 1.8);
    audio.playAlert(false);
    return;
  }
  sim.view = 'POD';
  sim.pod.recording = false;
  sim.pod.recordHoldTime = 0;
  if (site) {
    sim.pod.lockedUapId = null;
    sim.pod.lockedSiteId = site.id;
    acquireTarget(site);
    const podMsg = site.painted ? 'POD ON CRASH SITE — ALREADY PAINTED' : 'POD ON CRASH SITE — CAPTURE TO PAINT GROUND COORDINATES';
    if (sim.phase === 'LIVE' && siteIdentCallout([site])) laterBanner(podMsg, false, 2);
    else showBanner(podMsg, false, 2);
    reticle.watch = null;
    nightIrNudge();
    emit('POD_OPENED', {});
    return;
  }
  sim.pod.lockedSiteId = null;
  sim.pod.lockedUapId = target.id;
  sim.pod.recording = false;
  sim.pod.recordHoldTime = 0;
  acquireTarget(target);
  reticle.watch = null;
  nightIrNudge();
  emit('POD_OPENED', {});
  if (!isIdentified(target)) emit('UNKNOWN_LOCKED', { id: target.id });
}

function exitPod(reason, danger = false) {
  const wasPod = sim.view === 'POD';
  sim.view = 'COMMAND';
  sim.pod.lockedSiteId = null;
  sim.pod.recording = false;
  sim.pod.recordHoldTime = 0;
  if (reason) {
    showBanner(reason, danger, 2.6);
    audio.playAlert(danger);
  }
  if (wasPod) emit('POD_CLOSED', {});
}

function cycleAltitude() {
  sim.reaper.altIdx = (sim.reaper.altIdx + 1) % ALTITUDES.length;
  const alt = currentAltitude();
  showBanner(`ALTITUDE ${alt.id} — FL${Math.round(droneAltFeet(alt.y) / 100)} · SENSOR ${alt.sensorRadius} · NOISE ×${alt.exposureMult}`, false, 1.8);
}

function cyclePolarity() {
  prefs.polarity = POLARITIES[(POLARITIES.indexOf(prefs.polarity) + 1) % POLARITIES.length];
  savePrefs();
  emit('CAMERA_MODE', { polarity: prefs.polarity });
}

function cycleZoom(dir = 1) {
  prefs.zoomIdx = (prefs.zoomIdx + dir + ZOOMS.length) % ZOOMS.length;
  savePrefs();
  emit('CAMERA_MODE', { zoom: ZOOMS[prefs.zoomIdx] });
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// watch = snapshot of the current lock; when it resolves (identified, captured, or a site painted)
// the reticle moves to the nearest-to-aim unknown in view after POD.advanceDelay s.
const reticle = { watch: null, pendingAt: null, clock: 0, lastAdvanceAt: null, advances: 0, nvgHint: false };
function resetReticle() {
  reticle.watch = null; reticle.pendingAt = null; reticle.lastAdvanceAt = null;
  reticle.advances = 0; reticle.nvgHint = false;
  if (sim.pod) sim.pod.cue = null;
}
function reticleCue(text, secs) { sim.pod.cue = { text, t: secs }; }
function currentLock() {
  const pod = sim.pod;
  if (pod.lockedUapId != null) {
    const u = sim.uaps.find(q => q.id === pod.lockedUapId);
    return u ? { kind: 'uap', obj: u } : null;
  }
  const s = lockedPodSite();
  return s ? { kind: 'site', obj: s } : null;
}
const lockKey = l => (l ? `${l.kind}:${l.obj.id}` : null);
function snapWatch(l) {
  reticle.pendingAt = null;
  reticle.watch = l
    ? { key: lockKey(l), ident0: l.kind === 'uap' ? isIdentified(l.obj) : true, capN0: l.obj.capN || 0, painted0: l.obj.painted === true, done: false }
    : { key: null, done: true };
}
function lockResolved(w, l) {
  if (l.kind === 'uap') return (!w.ident0 && isIdentified(l.obj)) || (l.obj.capN || 0) > w.capN0;
  return !w.painted0 && l.obj.painted === true;
}
const isUnknownUap = u => u && !u.mapHidden && !u.decoy && u.mode !== 'falling' && !isIdentified(u);
const isUnknownSite = s => paintableSite(s) && (s.painted !== true || s.identified === false);
// Unknown contacts + unpainted sites in the camera view (and sensor range), nearest to the aim first.
function unknownsInView() {
  const r = sim.reaper;
  const pod = sim.pod;
  const range = sensorRadius();
  const near = o => Math.hypot(o.x - r.x, o.z - r.z) <= range;
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const uaps = sim.uaps.filter(u => isUnknownUap(u) && near(u) && u.id !== pod.lockedUapId);
  const sites = (sim.sites || []).filter(s => isUnknownSite(s) && near(s) && !(pod.lockedUapId == null && s.id === pod.lockedSiteId));
  const out = [
    ...uapsInFrame(uaps, aspect).map(o => ({ kind: 'uap', obj: o })),
    ...uapsInFrame(sites, aspect).map(o => ({ kind: 'site', obj: o }))
  ];
  for (const c of out) c.err = boresightError(c.obj);
  return out.sort((a, b) => a.err - b.err);
}
// Lock the next unknown in view (N key / button / auto). Returns true when the reticle moved.
function nextUnknown(auto = false) {
  if (sim.view !== 'POD') return false;
  const pod = sim.pod;
  const c = unknownsInView()[0];
  reticle.pendingAt = null;
  if (!c) {
    reticleCue('NO UNKNOWNS IN VIEW', POD.noUnknownSecs ?? 1.8);
    return false;
  }
  pod.recording = false;
  pod.recordHoldTime = 0;
  if (c.kind === 'uap') { pod.lockedSiteId = null; pod.lockedUapId = c.obj.id; }
  else { pod.lockedUapId = null; pod.lockedSiteId = c.obj.id; }
  if (c.kind === 'uap') emit('UNKNOWN_LOCKED', { id: c.obj.id });
  aimAt(c.obj);
  snapWatch(c);
  reticle.lastAdvanceAt = sim.elapsedReal;
  reticle.advances++;
  reticle.lastAuto = auto;
  reticleCue('NEXT UNKNOWN →', POD.advanceCueSecs ?? 1.4);
  return true;
}
// Locked contact is gone but left a crash/landing site in range: hold the camera on the site.
function relockOnDownSite(ds) {
  const pod = sim.pod;
  pod.lockedUapId = null;
  pod.lockedSiteId = ds.id;
  const what = ds.kind === 'intact' ? 'TARGET LANDED — SITE MARKED' : 'TARGET DOWN — CRASH SITE MARKED';
  showBanner(ds.painted === true ? what : `${what} · CAPTURE TO PAINT`, false, 2.4);
  snapWatch({ kind: 'site', obj: ds });
  if (ds.painted === true) { // already painted = resolved; move on after the pause
    reticle.watch.done = true;
    reticle.pendingAt = reticle.clock + (POD.advanceDelay ?? 1);
  }
}
function tickReticle(dt) {
  const pod = sim.pod;
  reticle.clock += dt;
  if (pod.cue && pod.cue.t > 0) pod.cue.t = Math.max(0, pod.cue.t - dt);
  const l = currentLock();
  if (!reticle.watch || reticle.watch.key !== lockKey(l)) snapWatch(l);
  const w = reticle.watch;
  if (!w.done && l && lockResolved(w, l)) {
    w.done = true;
    reticle.pendingAt = reticle.clock + (POD.advanceDelay ?? 1);
  }
  if (reticle.pendingAt != null && reticle.clock >= reticle.pendingAt && !pod.recording) nextUnknown(true);
}
const touchUi = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
// One hint per shift when the camera opens in CCTV at night.
function nightIrNudge() {
  if (reticle.nvgHint || prefs.polarity !== 'TV' || sim.phase !== 'LIVE' || !isNightClock()) return;
  reticle.nvgHint = true;
  const msg = `IR/NVG IDENTIFIES FASTER AT NIGHT — ${touchUi() ? 'TAP CCTV' : 'PRESS C'}`;
  if (sim.banner.timer > 0) laterBanner(msg, false, 3, 2.2);
  else showBanner(msg, false, 3);
}

// ---------------------------------------------------------------------------
// FLIR capture
// ---------------------------------------------------------------------------
// by the gallery thumb, the reel still, the pod still and any highlight of the same capture.
import { LEVEL as __LEVEL, CAPTURE as __CAPTURE, LURE as __LURE, CASE } from './config.js';
import { noteFilmed, noteInteracted, pushHighlight } from './cases.js';
import { rememberPodStill, takeShot, shareShot, pruneShots, onShotReady, shotStats } from './highlightShot.js';
import { uapsInFrame, boresightError, captureInfo } from './renderFlir.js';
onShotReady(shot => { if ((sim.captures || []).some(c => c.shot === shot)) renderGallery(); });
const LEVEL = __LEVEL;
const CAPTURE = __CAPTURE;
const LURE_CFG = __LURE;

const LANDING_BONUS_PTS = 60;   // $6,000
const GIFT_FILM_BONUS_PTS = 100; // $10,000

function markGiftCaptured(g) {
  if (!g || g.captured) return false;
  g.captured = true;
  missionEvent('GIFT_CAPTURED', { gift: g });
  const bonus = awardScore(GIFT_FILM_BONUS_PTS, { kind: 'intel', label: 'GIFT FILM BONUS' });
  g.filmBonusPaid = bonus > 0;
  g.filmBonusMsg = bonus ? `GIFT FILM BONUS  ${fmtMoney(bonus, true)}` : null;
  if (bonus) showBanner(g.filmBonusMsg, false, 2.4);
  return true;
}

// line, SITE IDENTIFIED, intel card / LEGACY FIX, IMINT bonus, paint, gift) is collected and collapsed
// into one by priority, with the capture's total pay and an INTEL tag appended. A higher-priority
// capture banner still on screen is not replaced by a lower-priority one for CAP_HOLD s.
let lastCapBanner = null;
const CAP_HOLD = 2.2;
const CAP_PRIO = [[/^GIFT FILM BONUS/, 1], [/^LEGACY FIX/, 2], [/^GIFT SITE MARKED/, 2], [/^SITE IDENTIFIED/, 3], [/^INTEL ACQUIRED/, 4], [/^GROUND COORDINATES/, 5], [/^LANDING IMINT BONUS/, 6]];
const capPrio = b => (b.danger ? 0 : (CAP_PRIO.find(([re]) => re.test(b.text)) || [null, 7])[1]);
function captureEvidence(isVideo) {
  const score0 = sim.score || 0;
  beginBannerBatch();
  try { captureEvidenceInner(isVideo); } finally {
    const list = endBannerBatch();
    if (list.length) {
      const sorted = list.slice().sort((a, b) => capPrio(a) - capPrio(b));
      const top = sorted[0];
      let text = top.text;
      if (list.length > 1 && !top.danger) {
        const intel = list.some(b => /^(INTEL ACQUIRED|LEGACY FIX)/.test(b.text));
        if (intel && !/^(INTEL ACQUIRED|LEGACY FIX)/.test(text)) text += ' · +INTEL';
        const earned = (sim.score || 0) - score0;
        if (earned > 0 && !text.includes('$')) text += ` · ${fmtMoney(earned, true)}`;
      }
      const prio = capPrio(top);
      const t = sim.elapsedReal;
      const prev = lastCapBanner;
      const held = prev && sim.banner.timer > 0 && sim.banner.text === prev.text && t - prev.at < CAP_HOLD && prev.prio < prio;
      if (!held) {
        showBanner(text, top.danger, Math.min(3.6, Math.max(2.4, ...list.map(b => b.duration || 0))));
        lastCapBanner = { text, prio, at: t, from: list.map(b => b.text) };
      }
    }
  }
}
function captureEvidenceInner(isVideo) {
  if (sim.view !== 'POD') return;
  if (!canScore()) {
    showBanner('SHIFT HAS NOT COMMENCED', false, 1.6);
    return;
  }
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const inFrame = uapsInFrame(sim.uaps, aspect);
  const tvMode = prefs.polarity === 'TV';
  let target = null;
  if (!tvMode) {
    const lk = sim.uaps.find(u => u.id === sim.pod.lockedUapId);
    if (lk) target = lk;
  }
  if (!target) {
    let be = Infinity;
    for (const c of inFrame) {
      const e = boresightError(c);
      if (e < be) { be = e; target = c; }
    }
  }
  const imagedSites = podImagedSites(target, aspect);
  if (!target) {
    if (!imagedSites.length) {
      showBanner('NO CONTACT IN FRAME', false, 1.6);
      return;
    }
    const identNow = siteIdentCallout(imagedSites);
    let paid = 0; let painted = 0;
    for (const s of imagedSites) {
      const p = groundCoordinates(s, true);
      if (p >= 0) { paid += p; painted++; }
    }
    const msg = painted ? paintMsg(painted, paid) : 'CRASH SITE IMAGED — COORDINATES ALREADY PAINTED';
    if (!identNow) showBanner(msg, false, painted ? 2.8 : 2);
    drainCapture(isVideo);
    sim.pod.shutterFlash = 1;
    audio.playShutter(isVideo);
    return;
  }
  const extra =Math.max(0, inFrame.filter(c => c.id !== target.id && !c.decoy).length);
  const halfFov = ((POD.fovAt1x / ZOOMS[prefs.zoomIdx]) * Math.PI / 180) / 2;
  const closeness = Math.max(0.5, Math.min(1, 1 - boresightError(target) / halfFov));
  const nowT = sim.elapsedReal;
  const pod = sim.pod;

  const alt = currentAltitude();
  const zoom = 1 + prefs.zoomIdx * 0.25;
  const r = sim.reaper;
  const occ = cloudOcclusion(r.x, r.y - POD.mountDrop, r.z, target.x, target.y, target.z);
  let ridge = Math.max(
    terrainOcclusion(r.x, r.y - POD.mountDrop, r.z, target.x, target.y, target.z),
    waterHide(target.x, target.y, target.z, !!isStraitsFog(sim.elapsedReal))
  );
  if (inBloom(target.x, target.z, sim.elapsedReal) || inBloom(r.x, r.z, sim.elapsedReal)) ridge = Math.max(ridge, 0.9);
  if (inStorm(target.x, target.z) || inStorm(r.x, r.z)) ridge = Math.max(ridge, 0.5);

  const cloudMult = 1 - 0.65 * occ;
  const ridgeMult = 1 - 0.95 * ridge;
  const airMult = (getActiveMap()?.thinAir && ridge < 0.15 && occ < 0.15) ? 1.12 : 1;
  const landed = target.mode === 'landed';
  const polMult = CAPTURE.polarityMult[prefs.polarity] ?? 1;
  let chainN = 1;
  let pts = 0;
  if (!target.decoy) {
    let chainMult = 1;
    let decay = 1;
    let typeMult = CAPTURE.photoMult;
    if (isVideo) {
      typeMult = CAPTURE.videoMult;
      if (pod.chainId === target.id && nowT - pod.chainTime <= CAPTURE.chainWindow) chainN = pod.chainCount + 1;
      pod.chainId = target.id;
      pod.chainTime = nowT;
      pod.chainCount = chainN;
      chainMult = 1 + Math.min(CAPTURE.chainBonusCap, (chainN - 1) * CAPTURE.chainBonus);
    } else {
      pod.stillLog = pod.stillLog.filter(e => nowT - e.t <= CAPTURE.photoRepeatWindow);
      const prior = pod.stillLog.filter(e => e.id === target.id).length;
      decay = Math.pow(CAPTURE.photoRepeatDecay, prior);
      pod.stillLog.push({ id: target.id, t: nowT });
    }
    const raw = 100 * target.cls.mult * closeness * typeMult * polMult * zoom * alt.captureMult *
      cloudMult * ridgeMult * airMult * (1 + CAPTURE.inFrameBonus * extra) *
      (1 + (landed ? CAPTURE.imintBonus : 0)) * chainMult;
    pts = isVideo ? Math.max(1, Math.round(raw)) : Math.max(1, Math.min(CAPTURE.photoCap, Math.round(raw * decay)));
    pts = Math.max(1, Math.round(pts * unscannedScoreMult(target)));
    const capMax = Math.round(__CAPTURE.maxPerUfo * ((target.cls && target.cls.mult) || 1));
    const nCap = target.capN || 0;
    pts = pts * Math.pow(__CAPTURE.repeatDecay, nCap);
    pts = pts < 1.5 ? 0 : Math.round(pts);
    pts = Math.max(0, Math.min(pts, capMax - (target.capPaid || 0)));
    target.capN = nCap + 1;
    target.capPaid = (target.capPaid || 0) + pts;
  }

  awardScore(pts, { kind: 'capture', label: landed ? 'CAPTURES — LANDED CRAFT' : 'CAPTURES — IN FLIGHT' });
  const cardAlreadyGiven = !!target.intelGiven;
  if (target.mode === 'landed' && !target.intelGiven && !target.decoy && isNevadaAO()) { target.intelGiven = true; grantIntel('landing'); }
  // Pays on a landed scan of an already-identified craft, or on any landed scan after the card grant.
  if (target.mode === 'landed' && !target.decoy && isNevadaAO() && !target.landingBonusPaid &&
      (target.identified === true || cardAlreadyGiven)) {
    target.landingBonusPaid = true;
    const bonus = awardScore(LANDING_BONUS_PTS, { kind: 'intel', label: 'LANDING IMINT BONUS', className: target.cls && target.cls.name });
    if (bonus) showBanner(`LANDING IMINT BONUS  ${fmtMoney(bonus, true)}`, false, 2.4);
  }
  let giftMsg = null;
  if (target.mode === 'landed' && target.gift && !target.decoy) {
    const g = (sim.gifts || []).find(q => q.craft === target && q.state === 'landed');
    if (g && markGiftCaptured(g) && g.filmBonusMsg) giftMsg = g.filmBonusMsg;
  }
  drainCapture(isVideo);
  if (!target.decoy && isNevadaAO()) chainStep(target.id, 'capture', pts, target.cls && target.cls.name);
  const shot = takeShot();
  if (shot) rememberPodStill(target.id, shot);
  if (!target.decoy) {
    noteFilmed(target);
    if (target.mode === 'landed') pushHighlight({ type: 'imint', points: pts, x: target.x, z: target.z, className: target.cls.name, uapId: target.id });
    if (isVideo && chainN >= CASE.highlightChainMin) pushHighlight({ type: 'chain', points: pts, x: target.x, z: target.z, className: target.cls.name, uapId: target.id });
  }
  sim.pod.shutterFlash = 1;
  audio.playShutter(isVideo);
  if (target.decoy) showBanner('DECOY — BROWN MOUNTAIN LIGHTS', true, 2.2);

  const cap = {
    uapId: target.id,
    className: displayName(target),
    tierLabel: target.tier.label,
    polarity: prefs.polarity === 'TV' ? 'CCTV' : prefs.polarity,
    altitude: alt.id,
    type: isVideo ? 'VID' : 'IMG',
    pts,
    n: (sim.captureSeq = (sim.captureSeq || 0) + 1), // SAVE file number (per shift)
    thumbUrl: '',
    stillUrl: ''
  };
  if (shot) shareShot(cap, shot, 'thumbUrl', 'stillUrl'); // one encode: thumb and still are the same image
  sim.captures.unshift(cap);
  if (sim.captures.length > POD.maxCaptures) sim.captures.pop();
  pruneShots(); // a dropped capture's image is revoked unless a pod still / highlight still shares it

  const cloudNote = ridge > 0.35 ? ' · RIDGE OCCLUDED' : occ > 0.25 ? ' · CLOUD OBSCURED' : '';
  const chainTag = isVideo && chainN >= 2 ? `  CHAIN x${chainN}` : '';
  const frameTag = extra >= 1 ? ` · +${extra} IN FRAME` : '';
  const imintTag = landed ? ' · IMINT' : '';
  if (!target.decoy && pts === 0) showBanner(`${isVideo ? 'FMV CLIP' : 'STILL FRAME'} LOGGED: ${displayName(target)} — FILE FULL, NO FURTHER PAYOUT`, false, 2.0);
  else if (!target.decoy) showBanner(`${isVideo ? 'FMV CLIP' : 'STILL FRAME'} LOGGED: ${displayName(target)}${chainTag} (${fmtMoney(pts, true)})${frameTag}${imintTag}${cloudNote}`, false, 2.0);
  // follows after a short delay; on a gift capture painting is silent and the gift banner goes last.
  const identSites = [...imagedSites];
  if (landed && !target.decoy) {
    const ls = (sim.sites || []).find(q => q.uapId === target.id && q.kind === 'intact');
    if (ls && !identSites.includes(ls)) identSites.unshift(ls);
  }
  const identNow = siteIdentCallout(identSites);
  let paid = 0; let painted = 0;
  for (const s of imagedSites) {
    const p = groundCoordinates(s, true);
    if (p >= 0) { paid += p; painted++; }
  }
  void identNow;
  if (giftMsg) showBanner(giftMsg, false, 2.4);
  else if (painted) showBanner(paintMsg(painted, paid), false, 2.8);
  renderGallery();
}

// ---------------------------------------------------------------------------
// Simulation step
// ---------------------------------------------------------------------------
function updateReaper(dt) {
  const r = sim.reaper;

  if (r.down) {
    let g = 0;
    try { g = getTerrainHeight(r.x, r.z); } catch (_) { /* ignore */ }
    r.y = Math.max(g, r.y - 40 * dt);
    if (sim.phase === 'LIVE' && night().hasAirBase && sim.elapsedReal >= r.respawnAt) {
      r.down = false;
      r.hull = 100;
      const dumb = isNevadaAO() && getActiveMap()?.dumb;
      const home = dumb || AIR_BASE;
      r.x = home.x;
      r.z = home.z;
      r.y = 0;
      r.waypoints = [];
      r.orbitCenter = { x: home.x, z: home.z };
      showBanner(dumb ? 'REPLACEMENT GLOBAL HAWK LAUNCHED FROM THE DUMB' : `${AIR_BASE.name} DIVERT — BIRD BACK ON STATION`, false, 3);
    }
    return;
  }
  if (ghBusy()) return;

  // Climb / descend toward the selected altitude band (thin air slows the climb).
  const map = getActiveMap();
  const climb = REAPER.climbRate * (map?.climbScale ?? 1);
  const transit = REAPER.transitSpeed * (map?.transitScale ?? 1);
  let floor = 0;
  try { floor = getTerrainHeight(r.x, r.z) + 8; } catch (_) { floor = 0; }
  const wantY = Math.max(currentAltitude().y, floor);
  const dy = wantY - r.y;
  r.y += Math.sign(dy) * Math.min(Math.abs(dy), climb * dt);
  if (r.y < floor) r.y = floor;

  const fs = (sim.follow && sim.phase === 'LIVE') ? followSteer() : null;
  if (fs) {
    // own velocity plus a gentle, capped correction toward the trailing-quarter slot, and its velocity
    // eases toward that with an exponential response, so speed never surges and brakes around the target.
    const f = sim.follow;
    if (!f.v) f.v = { x: Math.cos(r.heading || 0) * transit * 0.5, z: Math.sin(r.heading || 0) * transit * 0.5 };
    const vmax = transit * FOLLOW.speedMult;
    const ex = fs.x - r.x, ez = fs.z - r.z;
    const ed = Math.hypot(ex, ez);
    const corr = Math.min(ed * FOLLOW.gain, vmax);
    let wx = (fs.vx || 0) + (ed > 1e-4 ? ex / ed * corr : 0);
    let wz = (fs.vz || 0) + (ed > 1e-4 ? ez / ed * corr : 0);
    const ws = Math.hypot(wx, wz);
    if (ws > vmax) { wx *= vmax / ws; wz *= vmax / ws; }
    const k = 1 - Math.exp(-FOLLOW.response * dt);
    f.v.x += (wx - f.v.x) * k;
    f.v.z += (wz - f.v.z) * k;
    // Never carry the bird past the map edge on momentum: drop outward velocity (no position snap).
    if (!inMap(r.x + f.v.x * dt, 0) && f.v.x * r.x > 0) f.v.x = 0;
    if (!inMap(0, r.z + f.v.z * dt) && f.v.z * r.z > 0) f.v.z = 0;
    r.x += f.v.x * dt;
    r.z += f.v.z * dt;
    const sp = Math.hypot(f.v.x, f.v.z);
    if (sp > 0.6) {
      const want = Math.atan2(f.v.z, f.v.x);
      const dh = Math.atan2(Math.sin(want - r.heading), Math.cos(want - r.heading));
      r.heading += dh * (1 - Math.exp(-4 * dt));
    }
    r.orbitCenter = { x: r.x, z: r.z };
    return;
  }
  if (r.waypoints.length > 0) {
    const wp = r.waypoints[0];
    const dx = wp.x - r.x;
    const dz = wp.z - r.z;
    if (Math.hypot(dx, dz) < REAPER.waypointArrive) {
      r.orbitCenter = { x: wp.x, z: wp.z };
      r.waypoints.shift();
    } else {
      r.heading = Math.atan2(dz, dx);
      r.x += Math.cos(r.heading) * transit * dt;
      r.z += Math.sin(r.heading) * transit * dt;
    }
  } else {
    r.orbitAngle = (r.orbitAngle + dt * REAPER.orbitRate) % (Math.PI * 2);
    const tx = r.orbitCenter.x + Math.cos(r.orbitAngle) * r.orbitRadius;
    const tz = r.orbitCenter.z + Math.sin(r.orbitAngle) * r.orbitRadius;
    const dx = tx - r.x;
    const dz = tz - r.z;
    const dd = Math.hypot(dx, dz);
    if (dd > 0.01) r.heading = Math.atan2(dz, dx);
    // Ease onto the orbit, but cap the step at transit speed so a far-away new orbit centre
    // (e.g. after CONTACT LOST) is flown to, not lurched/snapped to.
    const step = Math.min(dd * Math.min(1, dt * 3.5), transit * dt);
    if (dd > 1e-4) { r.x += (dx / dd) * step; r.z += (dz / dd) * step; }
  }
}

function updatePod(dt) {
  const pod = sim.pod;
  if (sim.view !== 'POD') {
    audio.updateServo(0, false);
    return;
  }
  const r = sim.reaper;
  const tvMode = prefs.polarity === 'TV';
  const target = sim.uaps.find(u => u.id === pod.lockedUapId);
  if (target && target.zip && target.zip.t >= ZIP.ejectAt) {
    exitPod('CRIMSON PAINTED — BREAK! MOVE THE BIRD OR LEAD IT INTO THE NET', true);
    return;
  }
  if (!target && pod.lockedUapId != null) {
    const ds = (sim.sites || []).find(s => s.uapId === pod.lockedUapId && paintableSite(s));
    if (ds && Math.hypot(ds.x - r.x, ds.z - r.z) <= sensorRadius() * POD.aoExitTolerance) {
      relockOnDownSite(ds);
      return;
    }
  }
  const podSite = !target && pod.lockedUapId == null ? lockedPodSite() : null;
  if (pod.lockedSiteId != null && !target && pod.lockedUapId == null && !podSite) {
    exitPod('CRASH SITE CLEARED', false);
    return;
  }
  if (podSite && Math.hypot(podSite.x - r.x, podSite.z - r.z) > sensorRadius() * POD.aoExitTolerance) {
    exitPod('CRASH SITE OUT OF SENSOR RANGE', true);
    return;
  }
  if (!tvMode && !podSite) {
    if (!target) {
      const site = sim.sites.find(s => s.uapId === pod.lockedUapId);
      exitPod(site ? (site.kind === 'intact' ? 'TARGET LANDED — SITE MARKED' : 'TARGET DOWN — CRASH SITE MARKED') : 'TARGET HAS LEFT AO', !site);
      return;
    }
    if (Math.hypot(target.x - r.x, target.z - r.z) > sensorRadius() * POD.aoExitTolerance) {
      exitPod('TARGET HAS LEFT AO', true);
      return;
    }
  }

  const slewDegPerSec = updateGimbal(dt, canvas.clientWidth / Math.max(1, canvas.clientHeight));
  audio.updateServo(slewDegPerSec * 10, true);
  tickReticle(dt);

  pod.videoHold = POD.videoHoldSeconds / irNightMult();
  if (pod.recording) {
    pod.recordHoldTime += dt;
    if (pod.recordHoldTime >= pod.videoHold) {
      pod.recording = false;
      pod.recordHoldTime = 0;
      captureEvidence(true);
    }
  }
}

function snapshotMotion() {
  const r = sim.reaper;
  if (r) { r._px = r.x; r._py = r.y; r._pz = r.z; }
  const pd = sim.pod; if (pd) { pd._pyaw = pd.yaw; pd._ppitch = pd.pitch; }
  for (const u of sim.uaps) { u._px = u.x; u._py = u.y; u._pz = u.z; }
}

function step(dt) {
  snapshotMotion();
  sim.radarAngle = (sim.radarAngle + dt * 1.35) % (Math.PI * 2);
  updateBanner(dt);

  if (sim.phase === 'LIVE') {
    sim.elapsedReal += dt;
    const shiftEnd = shiftRealDuration();
    if (sim.elapsedReal >= shiftEnd) {
      sim.elapsedReal = shiftEnd;
      requestEndShift(true);
      return;
    }
    updateMission(dt, { elapsed: sim.elapsedReal, giftRoadBlocked });
    if (sim.phase !== 'LIVE') return; // a time-based mission fail ended the night
    tickRecoverHint();
  }

  updateReaper(dt);
  updateLogistics(dt);
  updateScan(dt);
  updateUaps(dt);
  updateUfoRoles(dt);
  updateIntel(dt);
  tickLowStigma(dt);
  const briefingOpen = document.getElementById('briefingModal')?.classList.contains('is-open');
  const silent = isOverworldOpen() || briefingOpen || sim.phase === 'DEBRIEF' || sim.phase === 'GAME_OVER';
  const scene = isOverworldOpen() ? 'theater'
    : briefingOpen ? 'briefing'
    : (sim.phase === 'DEBRIEF' || sim.phase === 'GAME_OVER') ? 'debrief'
    : (sim.view === 'POD' ? 'pod' : 'map');
  audio.setScene(scene);
  if (sim.phase === 'LIVE') cueNewContacts();
  audio.updateProp({ flying: !sim.reaper.down, throttle: sim.reaper.waypoints.length ? 0.9 : 0.5 });
  audio.updateUapProximity(sim.reaper.down ? null : nearestUapInfo());
  updateAssets(dt);
  if (sim.phase === 'GAME_OVER') return;
  updateExposure(dt);
  if (sim.phase === 'LIVE') tickPayoffs();
  if (sim.phase === 'LIVE') updateAirspace(dt);
  if (sim.phase === 'LIVE') updateAgStrikes();
  if (sim.phase === 'LIVE') tickAutoJammers(dt);
  updateStorms(dt);
  if (sim.phase === 'GAME_OVER') return;
  if (sim.phase === 'LIVE') tickFlavorFeed();
  updatePod(dt);

  if (sim.pod.shutterFlash > 0) sim.pod.shutterFlash = Math.max(0, sim.pod.shutterFlash - dt * 3.8);
}

// once (cueSeen); a non-decoy, non-foreign UAP gets the UFO cue. audio.playContactCue throttles.
function cueNewContacts() {
  let ufo = false, other = false;
  for (const u of sim.uaps) {
    if (u.cueSeen || u.mapHidden) continue;
    u.cueSeen = true;
    if (isIdentified(u) || u.mode === 'falling') continue;
    if (u.decoy || u.foreign) other = true;
    else ufo = true;
  }
  if (ufo || other) audio.playContactCue(ufo);
}

// ---------------------------------------------------------------------------
// Fixed-timestep loop
// ---------------------------------------------------------------------------
let last = performance.now();
let acc = 0;

function sizeOverlay(w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.floor(w * dpr);
  const ph = Math.floor(h * dpr);
  if (overlay.width !== pw || overlay.height !== ph) {
    overlay.width = pw;
    overlay.height = ph;
  }
  overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  overlayCtx.clearRect(0, 0, w, h);
}

function frame(now) {
  const frameDt = Math.min(0.25, (now - last) / 1000);
  acc += frameDt;
  last = now;
  try {
    // it ends the moment the card is hidden or the phase leaves LIVE). No sim steps while paused and no
    // backlog kept, so resuming never bursts; render / HUD / tips UI below still run every frame.
    // live tip pauses OR the user paused; it drives the step skip, acc = 0, the audio-loop silence and
    // body.is-tip-paused (so uiPause's toast / banner / CIVNET timers freeze exactly as for a tip). The class
    // follows the combined state every frame, so resuming one while the other is still up stays frozen.
    syncPauseMenu(); // drops the user pause if the phase left LIVE; body.is-live / is-user-paused; PAUSE button
    sim.tipPaused = tipPausesGame();
    sim.userPaused = isUserPaused();
    const frozen = isNightFrozen();
    if (document.body.classList.contains('is-tip-paused') !== frozen) document.body.classList.toggle('is-tip-paused', frozen);
    if (frozen) {
      acc = 0;
      audio.updateServo(0, false);
      audio.updateProp({ flying: false, throttle: 0 });
      audio.updateUapProximity(null);
      audio.stopSamples();
    }
    audio.updateHeloLoop(!frozen && sim.phase === 'LIVE' && Boolean(sim.helo));
    let steps = 0;
    while (!frozen && acc >= STEP && steps < 8) {
      step(STEP);
      acc -= STEP;
      steps++;
    }
    // the interpolated drone/UFO/camera overshot. Drop the backlog and keep alpha in [0, 1].
    if (acc > STEP) acc = STEP;
    sim.renderAlpha = Math.min(1, acc / STEP);
    sim.frameDt = frameDt;
    const { w, h } = resizeRenderer();
    sizeOverlay(w, h);
    syncWorld(frameDt);
    if (sim.view === 'COMMAND') { renderMap(frameDt, w, h, overlayCtx); markFlirStale(); }
    else renderFlir(frameDt, w, h, overlayCtx);
    if (trackLog.droneOn) { const rp = renderPos(sim.reaper); trackLog.drone.push({ t: now, x: rp.x, z: rp.z }); }
    syncHud(Boolean(getNearestUapInSensor() || nearestSiteInSensor()));
    tickAlerts();
    // refund newShift({ brief:false }) ...): once per night, only when no briefing / Theater / R&D is up.
    // (DEBRIEF / GAME_OVER are excluded by the phase check; newShift closes the debrief.)
    if (sim.phase === 'PRE_SHIFT' && !nightReadySent && !isBriefingOpen() && !isOverworldOpen() && !isTechOpen()) {
      announceNightReady();
    }
  } catch (err) {
    console.error('Frame error:', err, err && err.stack);
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
const interactive = () => sim.phase === 'PRE_SHIFT' || sim.phase === 'LIVE';

let audioPrimed = false;
function primeAudio() {
  if (!audio.unlock()) return;
  if (audioPrimed) {
    if (prefs.audioEnabled && audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
    return;
  }
  audioPrimed = true;
  if (prefs.audioEnabled) audio.setEnabled(true);
}
window.addEventListener('pointerdown', primeAudio, { capture: true });
window.addEventListener('touchend', primeAudio, { capture: true });
window.addEventListener('click', primeAudio, { capture: true });
window.addEventListener('keydown', primeAudio, { capture: true });

// Command map: camera controls + ground picking live in renderMap; the
// meaning of a ground click depends on the active deploy tool.
let drag = null;
let cannonAimed = false;
let aimDownAt = null;

function warnIfSightline(p, what) {
  const zone = zoneAtPoint(p.x, p.z);
  if (zone) showBanner(`CAUTION: ${what} INSIDE ${zone.name} SIGHTING RADIUS`, true, 1.8);
}

function placeAsset(p, place, label, kind) {
  if (!canPlace(p.x, p.z)) {
    showBanner('INVALID POSITION — RIVER CHANNEL / AO EDGE', true, 1.6);
    audio.playAlert(false);
    return false;
  }
  // Validate first, place second, charge LAST: a failed placement must never cost supply.
  if (kind && !canPlaceKind(kind)) {
    const cap = ASSET_CFG[kind] && ASSET_CFG[kind].max;
    showBanner(isNevadaAO() && remainingSupply() < 1 ? 'NO SUPPLY REMAINING'
      : cap ? `CANNOT PLACE — ${label} CAP (${cap}) REACHED, LOCKED, OR UNDERFUNDED` : 'CANNOT PLACE — LOCKED, CAPPED, OR UNDERFUNDED', true, 1.8);
    audio.playAlert(false);
    return false;
  }
  const obj = place(p.x, p.z);
  if (!obj) {
    showBanner(`CANNOT PLACE ${label} HERE`, true, 1.6);
    audio.playAlert(false);
    return false;
  }
  if (kind && isNevadaAO() && !tryCharge(kind)) {
    pickupAsset({ kind, ref: obj, cost: 0 }); // could not pay: roll the placement back, no charge
    showBanner('NO SUPPLY REMAINING', true, 1.6);
    return false;
  }
  showBanner(`${label} DEPLOYED`, false, 1.4);
  warnIfSightline(p, label);
  emit('ASSET_PLACED', { kind: kind || String(label).toLowerCase() });
  return true;
}

function fundsShortMsg(kind) {
  if (!isNevadaAO()) return null;
  const cash = cashCostOf(kind, sim.phase === 'LIVE');
  if (!cash) return null;
  const funds = sim.score || 0;
  if (COVER_KINDS.has(kind)) {
    if (coverAffordable(cash, (MONEY && MONEY.creditLine) || 0)) return null;
    return `NEED ${fmtMoney(cash)} (FUNDS ${fmtMoney(funds)} + BANK ${fmtDollars(getBankroll())})`;
  }
  if (funds - cash >= -((MONEY && MONEY.creditLine) || 0)) return null;
  return `NEED ${fmtMoney(cash)} IN PROGRAM FUNDS (HAVE ${fmtMoney(funds)})`;
}

const SAM_EVENT_PAD = 30;
function samNearEvent(x, z) {
  const e = sim.eventEstimate;
  return !!(e && isNevadaAO() && Math.hypot(x - e.x, z - e.z) <= (e.r || 70) + SAM_EVENT_PAD);
}
function warnSamNearEvent(x, z) {
  if (!samNearEvent(x, z)) return false;
  showBanner('SAM NEAR THE LANDING ZONE — IT WILL HOLD FIRE ON THE FLEET, BUT WATCH THE AIRLINERS', true, 3.5);
  return true;
}

function placeCommand(p, fn, kind, label) {
  if (!canPlace(p.x, p.z) && kind !== 'roadblock') {
    showBanner('INVALID POSITION — RIVER CHANNEL / AO EDGE', true, 1.6);
    return false;
  }
  const obj = fn(p.x, p.z);
  if (!obj) {
    const poor = fundsShortMsg(kind);
    showBanner(poor ? `${label} — ${poor}` : kind === 'roadblock' ? 'ROADBLOCK MUST SNAP TO A ROAD' : 'CANNOT PLACE — CHECK SUPPLY AND UNLOCKS', true, 1.8);
    audio.playAlert(false);
    return false;
  }
  showBanner(kind === 'roadblock' && obj.label ? `${label} DEPLOYED — ${obj.label}` : `${label} DEPLOYED`, false, 1.4);
  warnIfSightline(p, label);
  if (kind === 'sam') warnSamNearEvent(obj.x !== undefined ? obj.x : p.x, obj.z !== undefined ? obj.z : p.z);
  if (kind === 'jammer') {
    const towns = jammerRingTowns(obj.x !== undefined ? obj.x : p.x, obj.z !== undefined ? obj.z : p.z);
    if (towns.length) showBanner(`CAUTION: JAMMER RING OVERLAPS ${towns.join(' / ').toUpperCase()} — AUTO-BURST WILL HOLD OVER TOWNS`, true, 3.5);
  }
  emit('ASSET_PLACED', { kind });
  return true;
}

function canLivePlace(kind) {
  return isNevadaAO() && (sim.phase === 'PRE_SHIFT' || sim.phase === 'LIVE') && canPlaceKind(kind);
}

const isLiveNv = () => sim.phase === 'LIVE' && isNevadaAO();
function preShiftOnly(label) {
  showBanner(`${label} IS PRE-SHIFT ONLY — PLACE IT BEFORE COMMENCE SHIFT`, false, 2);
  audio.playAlert(false);
}
function tryAgStrike(p) {
  const pr = sim.pred;
  let site = null; let bd = 14;
  for (const s of sim.sites || []) {
    if (s.arvId || (s.kind !== 'wreck' && s.kind !== 'intact')) continue;
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (d < bd) { bd = d; site = s; }
  }
  if (!site) return false;
  if (!pr || pr.state !== 'field') { showBanner('PREDATOR NOT ON STATION', true, 1.6); return true; }
  if (pr.missiles <= 0) { showBanner('NO HELLFIRES LEFT', true, 1.6); return true; }
  const d = Math.hypot(site.x - pr.x, site.z - pr.z);
  if (d > PRED.range) { showBanner('SITE OUT OF HELLFIRE RANGE', true, 1.6); return true; }
  if (zoneAtPoint(site.x, site.z)) { showBanner('AG STRIKE DENIED — SITE IS INSIDE A TOWN', true, 2); return true; }
  pr.missiles -= 1;
  if (!sim.agStrikes) sim.agStrikes = [];
  sim.agStrikes.push({ siteId: site.id, x: site.x, z: site.z, at: sim.elapsedReal + Math.max(0.6, d / PRED.missileSpeed) });
  showBanner('HELLFIRE AG AWAY — NEUTRALIZING SITE', false, 2);
  audio.playAlert(false);
  if (site.eventFleet) eventFleetFiredOn(site, 'hellfire-ag');
  return true;
}
function updateAgStrikes() {
  const list = sim.agStrikes;
  if (!list || !list.length) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const k = list[i];
    if (sim.elapsedReal < k.at) continue;
    list.splice(i, 1);
    const idx = (sim.sites || []).findIndex(s => s.id === k.siteId);
    let y = 0;
    try { y = getTerrainHeight(k.x, k.z); } catch (_) { /* ignore */ }
    sim.hellfireBursts.push({ x: k.x, y, z: k.z, t0: sim.elapsedReal });
    if (idx < 0) continue;
    const site = sim.sites[idx];
    sim.sites.splice(idx, 1);
    if (site.uapId != null) sim.uaps = sim.uaps.filter(u => u.id !== site.uapId);
    const e = sim.exposure;
    e.heat = Math.max(0, e.heat - 4);
    awardScore(150, { kind: 'neutralize', label: 'SITE NEUTRALIZED — AG HELLFIRE', className: site.cls && site.cls.name });
    showBanner('SITE NEUTRALIZED — NOTHING LEFT TO PHOTOGRAPH', false, 2.4);
  }
}
function doBlackout() {
  if (isNevadaAO() && !assetUnlocked(night(), 'blackout')) {
    showBanner(`MEDIA BLACKOUT — LOCKED UNTIL NIGHT ${assetUnlockNight('blackout')}`, false, 1.8);
    return { ok: false, reason: 'LOCKED' };
  }
  const res = activateBlackout();
  if (!res.ok) showBanner(`MEDIA BLACKOUT — ${res.reason}`, false, 1.8);
  else audio.playAlert(false);
  return res;
}
function doJammerBurst(j) {
  const res = fireJammer(j || null);
  if (!res.ok) showBanner(`EW BURST — ${res.reason}`, false, 1.8);
  else { audio.playAlert(true); audio.playStatic(); }
  return res;
}
// airliners, friendly ARVs and towns (see arsenal.js jammerAutoWhy). 4 Hz check.
const AUTO_JAM_EVERY = 0.25;
let autoJamAcc = 0;
function tickAutoJammers(dt) {
  autoJamAcc += dt;
  if (autoJamAcc < AUTO_JAM_EVERY) return;
  autoJamAcc = 0;
  if (sim.phase !== 'LIVE' || !isNevadaAO()) return;
  for (const j of (sim.assets.jammers || [])) {
    if (!jammerAutoWants(j)) continue;
    const res = fireJammer(j);
    if (!res.ok) continue;
    audio.playAlert(true);
    audio.playStatic();
    showBanner(`EW JAMMER AUTO-BURST — ${res.downed} DOWN${res.selfEmp || ''}`, !!res.selfEmp, 2.5);
    sim.lastAutoJam = { id: j.id || null, at: sim.elapsedReal, downed: res.downed };
  }
}

let disinfoPending = null;
const DISINFO_CONFIRM = 4;
const groundDown = {
  PRED(p, ev) {
    if (sim.phase !== 'LIVE' || !sim.pred) { showBanner('MQ-1 PREDATOR LAUNCHES FROM THE DUMB AT SHIFT START', false, 1.8); return; }
    const u = ev ? pickUapAt(ev.clientX, ev.clientY) : null;
    if (u) { requestMq1Strike(u, displayName(u)); return; }
    if (hasTech('dr_hfag') && tryAgStrike(p)) return;
    if (predOrbit(p.x, p.z)) showBanner('MQ-1 ORBIT SET', false, 1.2);
    else showBanner('MQ-1 NOT ON STATION', true, 1.4);
  },
  ORBIT(p, ev) {
    const r = sim.reaper;
    if (ev && sim.phase === 'LIVE' && isNevadaAO()) {
      const u = pickUapAt(ev.clientX, ev.clientY);
      if (u && !u.zip) { followUap(u); drag = null; return; }
    }
    if (sim.follow) releaseFollow('FOLLOW RELEASED — ORBIT');
    r.dragging = true;
    r.waypoints = [p];
    r.orbitCenter = { ...p };
    drag = 'orbit';
    warnIfSightline(p, 'ORBIT');
    emit('DRONE_TASKED', { kind: 'gh', mode: 'orbit' });
  },
  LURE(p) {
    if (isLiveNv()) { preShiftOnly('P3 BEACON'); return; }
    if (sim.phase === 'PRE_SHIFT' || canLivePlace('lure')) placeAsset(p, placeLure, 'P3 BEACON', 'lure');
    else showBanner('P3 POSITION LOCKED — L TOGGLES THE BEACON', false, 1.8);
  },
  JAMMER(p) {
    if (isLiveNv()) {
      const js = sim.assets.jammers || [];
      let best = null; let bd = 18;
      for (const j of js) { const d = Math.hypot(j.x - p.x, j.z - p.z); if (d < bd) { bd = d; best = j; } }
      if (best) doJammerBurst(best);
      else if (js.length) showBanner('CLICK A JAMMER (OR PRESS J) TO FIRE THE EW BURST', false, 1.8);
      else preShiftOnly('EW JAMMER');
      return;
    }
    placeCommand(p, placeJammer, 'jammer', 'EW JAMMER');
  },
  ROADBLOCK(p) { placeCommand(p, placeRoadblock, 'roadblock', 'ROADBLOCK'); },
  SAM(p) {
    if (isLiveNv()) { preShiftOnly('SAM SITE'); return; }
    placeCommand(p, placeSam, 'sam', 'SAM SITE');
  },
  RADAR(p) {
    if (isLiveNv()) { preShiftOnly('RADAR STATION'); return; }
    if (!canPlace(p.x, p.z)) { showBanner('INVALID POSITION — RIVER CHANNEL / AO EDGE', true, 1.6); return; }
    const r = placeRadar(p.x, p.z);
    if (!r) { showBanner(`RADAR — ${lastPlaceError() || 'CANNOT PLACE'}`, true, 1.8); audio.playAlert(false); return; }
    showBanner('RADAR STATION DEPLOYED — IDS AND CUES GUNS', false, 1.6);
    warnIfSightline(p, 'RADAR');
    emit('ASSET_PLACED', { kind: 'radar' });
  },
  DISINFO(p) {
    // tap resolving to the same town within DISINFO_CONFIRM s deploys. Off-reach taps say it covers the
    // nearest town instead of snapping silently.
    const t = disinfoTownFor(p.x, p.z);
    if (!t) { showBanner('DISINFO — NO TOWN ON THIS MAP', true, 1.8); audio.playAlert(false); return; }
    const town = String(t.name || 'TOWN').toUpperCase();
    if (t.taken) { disinfoPending = null; showBanner(`DISINFO — SQUAD ALREADY ON ${town}`, true, 1.8); audio.playAlert(false); return; }
    const tNow = performance.now() / 1000;
    const pend = disinfoPending;
    if (!pend || pend.zoneId !== t.zone.id || tNow - pend.at > DISINFO_CONFIRM) {
      disinfoPending = { zoneId: t.zone.id, at: tNow };
      const cash = cashCostOf('disinfo', sim.phase === 'LIVE');
      const cost = cash ? fmtMoney(cash) : `${ASSET_CFG.disinfo.cost} SUPPLY`;
      const lead = t.inReach ? '' : 'TOWNS ONLY — COVERS NEAREST: ';
      showBanner(`${lead}DISINFO → ${town} (${cost}) · TAP AGAIN TO CONFIRM`, false, DISINFO_CONFIRM);
      return;
    }
    disinfoPending = null;
    const s = placeDisinfo(p.x, p.z, t.zone.id);
    if (!s) {
      const err = lastPlaceError() || 'CANNOT PLACE';
      const poor = (err === 'NO TOWN IN RANGE' || err === 'SQUAD ALREADY HERE') ? null : fundsShortMsg('disinfo');
      showBanner(poor ? `DISINFO — ${poor}` : err === 'NO TOWN IN RANGE' ? `DISINFO — ${err} (CLICK A TOWN)` : `DISINFO — ${err}`, true, 1.8);
      audio.playAlert(false); return;
    }
    showBanner(`DISINFO SQUAD ON ${String(s.name).toUpperCase()} — COVERS THIS TOWN ONLY`, false, 2);
    emit('ASSET_PLACED', { kind: 'disinfo' });
  },
  ARV(p) {
    if (sim.phase !== 'LIVE') { showBanner('ARVS LAUNCH MID-SHIFT — 3 HULL POINTS = 1 ARV', false, 2); return; }
    const a = deployArv(p.x, p.z);
    if (!a) { showBanner(`ARV — ${lastPlaceError() || 'NOT READY'} · HULLS ${hullCount()}/3`, false, 2); audio.playAlert(false); }
  },
  CANNON(p) {
    if (sim.phase === 'PRE_SHIFT') {
      // stacking a second one on top of it. Empty ground still places a new cannon.
      const hit = assetAt(p.x, p.z, 14);
      let mine = hit && hit.kind === 'cannon' ? hit.ref : null;
      if (!mine) {
        let bd = 14;
        for (const c of listCannons()) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d <= bd) { bd = d; mine = c; } }
      }
      if (mine) {
        sim.selectedAsset = { kind: 'cannon', ref: mine };
        drag = 'cannonAim';
        return;
      }
      if (placeAsset(p, placeCannon, 'CANNON', 'cannon')) drag = 'cannonAim';
    } else if (sim.phase === 'LIVE' && !isLiveNv() && canLivePlace('cannon')) {
      placeAsset(p, placeCannon, 'CANNON', 'cannon');
    } else if (listCannons().length) {
      cannonsLocked();
    } else {
      showBanner('NO CANNON DEPLOYED', false, 1.4);
    }
  },
  TEAM(p) {
    if (sim.phase === 'PRE_SHIFT') {
      placeAsset(p, placeTeamStaging, 'GROUND TEAM STAGING', 'team');
    } else if (listTeams().length) {
      showBanner('TEAMS ARE AUTOMATIC — AUTO-RECOVERS INSIDE ITS RING; PAINT A CRASH WITH THE CAMERA TO SEND IT FURTHER', false, 2.6);
    } else {
      showBanner('NO GROUND TEAM STAGED', false, 1.4);
    }
  }
};

function doPickupAt(x, z) {
  const item = assetAt(x, z, 14);
  if (!item) return false;
  if (item.kind === 'cannon' && sim.phase === 'LIVE') { cannonsLocked(); return true; }
  const res = pickupAsset(item);
  if (!res.ok) return false;
  if (res.kind === 'lure') onLureRemoved(item.ref);
  const phase = sim.phase === 'LIVE' ? '50%' : 'FULL';
  showBanner(`ASSET RECOVERED — ${String(res.kind).toUpperCase()}  ${phase} REFUND +${res.refund}`, false, 2);
  emit('ASSET_REMOVED', { kind: res.kind, refund: res.refund });
  return true;
}

attachMapControls(canvas, {
  isActive: () => sim.view === 'COMMAND' && !isBriefingOpen() && !isTechOpen() && !isOverworldOpen() && !tipPausesGame() && !isUserPaused(),
  onGroundRight(p) {
    if (!interactive()) return false;
    return doPickupAt(p.x, p.z);
  },
  onGroundDown(p, ev) {
    canvas.focus();
    if (!interactive()) return;
    if (sim.phase === 'PRE_SHIFT' && MID_SHIFT_TOOLS.has(sim.tool)) sim.tool = 'ORBIT';
    cannonAimed = false;
    aimDownAt = { x: p.x, z: p.z };
    if (groundDown[sim.tool]) groundDown[sim.tool](p, ev);
  },
  onGroundDrag(p) {
    if (drag === 'orbit') {
      const r = sim.reaper;
      const lastWp = r.waypoints[r.waypoints.length - 1];
      if (!lastWp || Math.hypot(p.x - lastWp.x, p.z - lastWp.z) > REAPER.waypointSpacing) {
        r.waypoints.push(p);
        r.orbitCenter = { ...p };
      }
    } else if (drag === 'cannonAim') {
      if (sim.phase === 'PRE_SHIFT') {
        const changed = aimCannon(p.x, p.z, true) === true;
        if (changed && aimDownAt && Math.hypot(p.x - aimDownAt.x, p.z - aimDownAt.z) >= 1) cannonAimed = true;
      }
    }
  },
  onGroundUp() {
    if (drag === 'cannonAim' && cannonAimed && sim.phase === 'PRE_SHIFT') {
      const sel = sim.selectedAsset && sim.selectedAsset.kind === 'cannon' ? sim.selectedAsset.ref : null;
      emit('CANNON_AIMED', { id: sel ? listCannons().indexOf(sel) : null });
    }
    cannonAimed = false;
    aimDownAt = null;
    sim.reaper.dragging = false;
    drag = null;
  }
});

function setTool(tool) {
  if (sim.phase === 'PRE_SHIFT' && MID_SHIFT_TOOLS.has(tool)) return;
  if (!toolAllowed(tool)) {
    showBanner('ASSET NOT RELEASED FOR THIS NIGHT', false, 1.4);
    return;
  }
  sim.tool = tool;
}

function doToggleLure() {
  const on = toggleLure();
  if (on === null) showBanner('NO P3 LURE DEPLOYED', false, 1.4);
  else showBanner(on ? 'P3 BEACON ACTIVE' : 'P3 BEACON OFF — CONTACTS RELEASED', false, 1.6);
}

function cannonsLocked() {
  sim.cannonLockBannerAt = sim.elapsedReal;
  showBanner('CANNONS ARE LOCKED FOR THE SHIFT', false, 1.6);
}
function doToggleCannon() {
  const armed = toggleCannon();
  if (armed === null) showBanner('NO CANNON DEPLOYED', false, 1.4);
  else showBanner('CANNONS ON AUTO — AUTO-ENGAGE IDENTIFIED HOSTILES IN ARC', false, 1.6);
}

function doDispatch() {
  if (sim.phase !== 'LIVE') {
    showBanner('RECALL AVAILABLE DURING LIVE SHIFT', false, 1.4);
    return;
  }
  const res = dispatchTeam();
  showBanner(res.ok ? `GROUND TEAM ${res.reason}` : res.reason, false, 1.8);

}

for (const btn of document.querySelectorAll('.btn.tool')) {
  btn.addEventListener('click', () => { if (!isUserPaused()) setTool(btn.dataset.tool); });
}

let dragTool = null;
for (const slot of document.querySelectorAll('.deploy-slot')) {
  slot.addEventListener('dragstart', e => {
    if (isUserPaused()) { e.preventDefault(); return; }
    dragTool = slot.dataset.tool;
    slot.classList.add('is-dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'copy';
      try { e.dataTransfer.setData('text/plain', dragTool || ''); } catch (err) { /* ignore */ }
    }
  });
  slot.addEventListener('dragend', () => {
    slot.classList.remove('is-dragging');
    dragTool = null;
  });
}
for (const zone of [canvas, document.getElementById('viewport-zone')]) {
  if (!zone) continue;
  zone.addEventListener('dragover', e => {
    if (dragTool) e.preventDefault();
  });
  zone.addEventListener('drop', e => {
    e.preventDefault();
    const tool = dragTool;
    dragTool = null;
    document.querySelectorAll('.deploy-slot.is-dragging').forEach(s => s.classList.remove('is-dragging'));
    if (!tool || sim.view !== 'COMMAND' || !interactive() || isUserPaused()) return;
    if (sim.phase === 'PRE_SHIFT' && MID_SHIFT_TOOLS.has(tool)) return;
    if (!toolAllowed(tool)) {
      showBanner('ASSET NOT RELEASED FOR THIS NIGHT', false, 1.4);
      return;
    }
    const p = pickGround(e.clientX, e.clientY);
    if (!p || !groundDown[tool]) return;
    sim.tool = tool;
    groundDown[tool](p);
    sim.reaper.dragging = false;
    drag = null;
  });
}

document.getElementById('musicToggleBtn')?.addEventListener('click', () => {
  prefs.musicEnabled = !prefs.musicEnabled;
  savePrefs();
  audio.refreshTheme();
});
document.getElementById('lureBtn').addEventListener('click', doToggleLure);
document.getElementById('cannonBtn').addEventListener('click', doToggleCannon);
document.getElementById('dispatchBtn').addEventListener('click', doDispatch);
document.getElementById('jammerBtn')?.addEventListener('click', () => doJammerBurst(null));
document.getElementById('blackoutBtn')?.addEventListener('click', () => doBlackout());
document.getElementById('debriefTechBtn')?.addEventListener('click', () => openTech({ onChange: () => syncHud(false) }));
document.getElementById('followBtn')?.addEventListener('click', () => {
  if (sim.follow) releaseFollow('FOLLOW RELEASED — ORBIT');
  else showBanner('GLOBAL HAWK TOOL: CLICK A CONTACT TO FOLLOW IT', false, 1.8);
});
function doRtb(which) {
  if (sim.phase !== 'LIVE') return;
  const r = requestRtb(which);
  if (!r.ok) showBanner(r.msg, false, 1.6);
}
function doHellfire() {
  if (sim.phase !== 'LIVE' || !sim.pred) return;
  let u = null;
  if (sim.view === 'POD') u = sim.uaps.find(x => x.id === sim.pod.lockedUapId) || null;
  if (!u && sim.pred.trackId != null) u = sim.uaps.find(x => x.id === sim.pred.trackId) || null;
  if (!u) { showBanner('NO HELLFIRE TARGET — LOCK AN IDENTIFIED CONTACT IN THE GLOBAL HAWK CAMERA', false, 1.8); return; }
  requestMq1Strike(u, displayName(u));
}
// Single helper so bankShift (GAME_OVER) and newShift (Retry / leave) cannot double-refund.
// Wins never call this. supplyBought is only incremented by the PRE_SHIFT buy button; after a refund
// both the snapshot and supplyBought are cleared, so a second call is a no-op. Buying and failing
// on purpose returns the pre-buy bank and zero bonus supply — no extra money, no kept packs.
function restoreFailedNightBank() {
  const cost = Math.max(0, Math.round(Number(sim.supplyBought) || 0));
  if (sim.bankSnapshot != null) {
    // Snapshot is the post-purchase Commence bank; add the recorded pre-Commence supply cost back.
    setBankroll(sim.bankSnapshot + cost);
    sim.bankSnapshot = null;
    clearBankSnapshot();
  } else if (cost && (sim.phase === 'PRE_SHIFT' || sim.phase === 'LIVE')) {
    // Left PRE_SHIFT without commencing (Theater / Retry): no snapshot was taken, still refund the buy.
    setBankroll(getBankroll() + cost);
    clearBankSnapshot();
  } else {
    return;
  }
  sim.supplyBought = 0;
  sim.supplyBonus = 0;
}

function bankShift() {
  if (!isNevadaAO() || sim.banked) return;
  sim.banked = true;
  // supply bought before Commence (money and count). Wins keep the purchase.
  if (sim.phase === 'GAME_OVER') {
    sim.bankDelta = 0;
    sim.bankDiscarded = Math.round((sim.score || 0) * MONEY.perPoint);
    const before = refreshBankroll();
    restoreFailedNightBank();
    sim.bankroll = refreshBankroll();
    sim.bankRefunded = Math.max(0, sim.bankroll - before);
    return;
  }
  sim.bankDiscarded = 0;
  const pay = replayPay();
  const before = refreshBankroll();
  sim.bankBest = pay.best;
  sim.bankPaid = pay.paid;
  sim.bankReplayCut = Math.max(0, pay.profit - pay.paid);
  sim.bankroll = setBankroll(pay.end);
  sim.bankDelta = sim.bankroll - before; // first win: = net (unchanged); replay: paid + draws repaid
  setMissionBest(prefs.campaignLevel, pay.best == null ? pay.profit : Math.max(pay.best, pay.profit));
  clearBankSnapshot();
}
document.getElementById('buySupplyBtn')?.addEventListener('click', () => {
  if (sim.phase !== 'PRE_SHIFT' || !isNevadaAO()) return;
  const cost = SUPPLY_CFG.buyCost * SUPPLY_CFG.buyPack;
  if ((sim.supplyBonus || 0) >= SUPPLY_CFG.buyMax) { showBanner('SUPPLY PURCHASE CAP REACHED FOR TONIGHT', false, 1.8); return; }
  if (getBankroll() < cost) { showBanner('CAMPAIGN BANK TOO LOW', true, 1.8); return; }
  setBankroll(getBankroll() - cost);
  sim.supplyBonus = (sim.supplyBonus || 0) + SUPPLY_CFG.buyPack;
  sim.supplyBought = (sim.supplyBought || 0) + cost;
  saveBankSnapshot(getBankroll() + (sim.supplyBought || 0));
  showBanner(`+${SUPPLY_CFG.buyPack} SUPPLY ON THE BOOKS — PAID FROM THE CAMPAIGN BANK`, false, 2.2);
  syncHud(false);
});
document.getElementById('rtbGhBtn')?.addEventListener('click', () => doRtb('gh'));
document.getElementById('rtbPredBtn')?.addEventListener('click', () => doRtb('pred'));
document.getElementById('hellfireBtn')?.addEventListener('click', doHellfire);
on('GH_RTB', () => {
  if (sim.view === 'POD') exitPod('GLOBAL HAWK RTB — CAMERA OFFLINE', true);
  if (sim.follow) releaseFollow();
});

// FLIR pod: cursor steers the gimbal, click = still, hold = video
canvas.addEventListener('pointerdown', e => {
  if (sim.view !== 'POD' || e.button !== 0 || !interactive() || isUserPaused()) return;
  canvas.focus();
  sim.pod.recording = true;
  sim.pod.recordHoldTime = 0;
});

let samHoverIn = false, samHoverAt = 0;
canvas.addEventListener('pointermove', e => {
  if (sim.view !== 'COMMAND' || sim.tool !== 'SAM' || sim.phase !== 'PRE_SHIFT' || !sim.eventEstimate) { samHoverIn = false; return; }
  const t = performance.now();
  if (t - samHoverAt < 200) return;
  samHoverAt = t;
  const p = pickGround(e.clientX, e.clientY);
  const inside = !!(p && samNearEvent(p.x, p.z));
  if (inside && !samHoverIn) warnSamNearEvent(p.x, p.z);
  samHoverIn = inside;
});

canvas.addEventListener('pointermove', e => {
  if (sim.view !== 'POD' || isUserPaused()) return;
  const rect = canvas.getBoundingClientRect();
  setGimbalCursor(((e.clientX - rect.left) / rect.width) * 2 - 1, ((e.clientY - rect.top) / rect.height) * 2 - 1);
});

window.addEventListener('pointerup', e => {
  if (sim.view !== 'POD' || e.button !== 0 || !sim.pod.recording) return;
  if (isUserPaused()) { sim.pod.recording = false; sim.pod.recordHoldTime = 0; return; }
  const shortClick = sim.pod.recordHoldTime < POD.shortClickSeconds;
  sim.pod.recording = false;
  sim.pod.recordHoldTime = 0;
  if (shortClick) captureEvidence(false);
});

canvas.addEventListener('wheel', e => {
  if (sim.view !== 'POD' || isUserPaused()) return;
  e.preventDefault();
  cycleZoom(e.deltaY > 0 ? 1 : -1);
}, { passive: false });

document.getElementById('shiftActionBtn').addEventListener('click', () => {
  if (sim.phase === 'PRE_SHIFT' && isBriefingOpen()) {
    showBanner('ACKNOWLEDGE THE BRIEFING FIRST', false, 1.6);
    return;
  }
  if (sim.phase === 'PRE_SHIFT') commenceShift();
  else if (sim.phase === 'LIVE') requestEndShift(false);
});
document.getElementById('restartShiftBtn').addEventListener('click', newShift);
document.getElementById('nextNightBtn').addEventListener('click', nextNight);
document.getElementById('briefBtn').addEventListener('click', openBriefing);
document.getElementById('briefCommenceBtn').addEventListener('click', () => {
  closeBriefing();
  announceNightReady();
});
document.getElementById('podToggleBtn').addEventListener('click', () => (sim.view === 'COMMAND' ? enterPod() : exitPod()));
document.getElementById('polarityBtn').addEventListener('click', cyclePolarity);
document.getElementById('zoomBtn').addEventListener('click', () => cycleZoom(1));
document.getElementById('nextUnknownBtn')?.addEventListener('click', () => nextUnknown(false));
document.getElementById('altitudeBtn').addEventListener('click', cycleAltitude);
document.getElementById('audioToggleBtn').addEventListener('click', () => {
  prefs.audioEnabled = !prefs.audioEnabled;
  audio.unlock();
  audio.setEnabled(prefs.audioEnabled);
  savePrefs();
});
document.getElementById('alertModeBtn')?.addEventListener('click', () => {
  cycleAlertMode();
  syncHud(false);
});

// recall G, follow release X, camera T (+ Space), next unknown N, polarity C, zoom Z.
// is matched through keyIs(e, id) / toolForKey(e) against that table, in the same order as before.
// tip up (those return earlier or are checked here). In the pod Escape keeps exiting the pod.
function stillLightboxOpen() {
  const lb = document.getElementById('stillLightbox');
  return Boolean(lb && !lb.hidden);
}
// hud.js closes the still lightbox on Escape in its own (earlier) bubble listener, so by the time the handler
// below runs the lightbox is already hidden. Snapshot it in the capture phase so that Escape only closes it.
let lightboxAtKeydown = false;
window.addEventListener('keydown', () => { lightboxAtKeydown = stillLightboxOpen(); }, true);
initPauseMenu({
  isBlocked: () => isBriefingOpen() || isTechOpen() || isOverworldOpen() || stillLightboxOpen(),
  // Entering the pause: drop any pod recording / pending deck drag so nothing completes on resume.
  onPause: () => {
    sim.pod.recording = false;
    sim.pod.recordHoldTime = 0;
    dragTool = null;
    document.querySelectorAll('.deploy-slot.is-dragging').forEach(s => s.classList.remove('is-dragging'));
  }
});
{
  const hint = document.querySelector('.legend .hint');
  if (hint) hint.textContent = legendText();
}
// WASD / arrows are map panning (renderMap); everything else is here.
window.addEventListener('keydown', e => {
  if (isTechOpen()) return;
  // focused GOT IT / SKIP / TURN OFF button keep their native click, and returning here (also for keys
  // inside #tipCard) means Space on that button never doubles as the capture hotkey.
  if (tipPausesGame()) return;
  // native here (pauseMenu.js traps Tab inside the menu and blocks Space / Enter on anything outside it).
  if (isUserPaused()) {
    if (keyIs(e, 'pause') && !e.repeat && isPauseMenuOpen()) {
      e.preventDefault();
      setUserPaused(false);
    }
    return;
  }
  // modal keydown (scroll, or native Space/Enter on an enabled briefing button). Keys from outside
  // (body / canvas focus) that scroll are routed to #briefScroll; Tab is left native so it can
  // reach #briefScroll; Escape falls through only to hud's own lightbox listener.
  if (isBriefingOpen()) {
    const modal = document.getElementById('briefingModal');
    if (!e.defaultPrevented && !(modal && modal.contains(e.target)) && scrollBriefForKey(e)) e.preventDefault();
    return;
  }
  // Only Escape is handled here (closes the Theater); everything else stays native for its buttons.
  if (isOverworldOpen()) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeOverworld();
    }
    return;
  }
  if (['Space', 'Tab'].includes(e.code) && document.activeElement === canvas) e.preventDefault();
  // #shiftActionBtn keeps focus after Commence Shift and relabels to End Shift; native Space
  // activation would end the shift. Space is a documented game hotkey, so suppress the button
  // activation (Enter/click still work) and drop focus so the hotkey below handles it.
  if (e.code === 'Space' && e.target instanceof HTMLButtonElement && e.target.id === 'shiftActionBtn') {
    e.preventDefault();
    e.target.blur();
  } else if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.key === 'Enter')) return;
  // silent no-ops in PRE_SHIFT. Still live pre-shift: 1-7, R, Delete/Backspace, Escape/Tab, WASD/arrows.
  if (sim.phase === 'PRE_SHIFT' && isLiveOnlyKey(e)) return;
  const tool = toolForKey(e);
  if (keyIs(e, 'capture')) {
    if (sim.view === 'COMMAND') enterPod();
    else if (e.code === 'Space') captureEvidence(false);
  } else if (keyIs(e, 'polarity')) {
    cyclePolarity();
  } else if (keyIs(e, 'zoom')) {
    cycleZoom(1);
  } else if (keyIs(e, 'nextUnknown')) {
    if (sim.view === 'POD') nextUnknown(false);
  } else if (keyIs(e, 'altitude')) {
    cycleAltitude();
  } else if (tool) {
    setTool(tool);
  } else if (keyIs(e, 'hellfire')) {
    doHellfire();
  } else if (keyIs(e, 'rtb')) {
    doRtb(e.shiftKey ? 'pred' : 'gh');
  } else if (keyIs(e, 'jammer')) {
    if (interactive() && isNevadaAO()) doJammerBurst(null);
  } else if (keyIs(e, 'blackout')) {
    if (interactive() && isNevadaAO()) doBlackout();
  } else if (keyIs(e, 'releaseFollow')) {
    if (sim.follow) releaseFollow('FOLLOW RELEASED — ORBIT');
  } else if (keyIs(e, 'pickup')) {
    if (!interactive() || sim.view !== 'COMMAND') return;
    e.preventDefault();
    const sel = sim.selectedAsset;
    if (sel && doPickupAt(sel.x != null ? sel.x : sel.ref.x, sel.z != null ? sel.z : sel.ref.z)) return;
    showBanner('SELECT AN ASSET, THEN DELETE — OR RIGHT-CLICK IT', false, 1.8);
  } else if (keyIs(e, 'lure')) {
    doToggleLure();
  } else if (keyIs(e, 'cannon')) {
    doToggleCannon();
  } else if (keyIs(e, 'recall')) {
    doDispatch();
  } else if (keyIs(e, 'pause') || keyIs(e, 'exitPod')) {
    if (sim.view === 'POD') {
      e.preventDefault();
      exitPod();
    } else if (keyIs(e, 'pause') && !e.repeat && sim.phase === 'LIVE' && sim.view === 'COMMAND' && !lightboxAtKeydown && !stillLightboxOpen()) {
      e.preventDefault();
      setUserPaused(true);
    }
  }
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
setLogisticsHooks({ downUap, getTerrainHeight, creditHulls });
loadPrefs();
if (prefs.regionId && isPlayableMap(prefs.regionId)) {
  applyWorldForRegion(prefs.regionId);
  applyRegionProgress(prefs.regionId);
} else {
  applyRegionCampaign('nevada');
}
bindOverworld({
  onEnterMission: ({ region, index }) => {
    enterRegion((region && region.id) || prefs.regionId || START_REGION, index);
  },
  // If PRE_SHIFT had a supply buy, newShift also clears placements / supplySpent so Close Theater
  onAbandonNight: () => {
    if (sim.banked) return;
    if (sim.phase === 'PRE_SHIFT' && (sim.supplyBought || 0) > 0) {
      newShift({ brief: false });
      showBanner('SUPPLY REFUNDED — PLACEMENTS CLEARED', false, 3);
    } else {
      restoreFailedNightBank();
      syncHud(false);
    }
  }
});
installFeedInterceptor();
newShift({ brief: false });
openOverworld();
requestAnimationFrame(frame);

// Debug handle for the browser console: nightShift.advance(10) fast-forwards
// the simulation by 10 seconds of fixed steps (handy for balancing exposure).
function virtualFrames(n, hz, flir) {
  const dt = 1 / hz;
  let vacc = 0; let t = 0;
  for (let f = 0; f < n; f++) {
    vacc += dt; t += dt * 1000;
    let steps = 0;
    while (vacc >= STEP && steps < 8) { step(STEP); vacc -= STEP; steps++; }
    if (vacc > STEP) vacc = STEP;
    sim.renderAlpha = Math.min(1, vacc / STEP);
    sim.frameDt = dt;
    if (flir) probeFlirFrame(dt, 1600, 900, t);
    if (trackLog.droneOn) { const rp = renderPos(sim.reaper); trackLog.drone.push({ t, x: rp.x, z: rp.z }); }
  }
  sim.renderAlpha = 0;
}

window.nightShift = {
  sim,
  prefs,
  pause: pauseQa,
  captureInfo,
  captureShots: shotStats,
  // failed, fallback ('silent' on failure), error, channels (1 after downmix), duration, peak, playing, instances,
  // started, skipped, gain, detune, currentGain } (+ helo.highpass / helo.duck, static.segment, radar.minGapMs).
  get audioSamples() { return audio.sampleQa(); },
  audioSamplePlay(name) { return name === 'radar' ? audio.playRadarPing() : name === 'static' ? audio.playStatic() : false; },
  tips: tipsQa,
  virtualFrames,
  cameraSample,
  setCamSmooth,
  trackLog,
  STEP,
  get campaign() { return { level: prefs.campaignLevel, unlocked: prefs.campaignUnlocked, night: night(), region: prefs.regionId, regions: prefs.regionsUnlocked, progress: prefs.regionProgress, map: getActiveMapId() }; },
  setNight,
  enterRegion,
  setRegion(id, index = 0) { enterRegion(id, index); },
  focusMap,
  openOverworld,
  closeOverworld,
  commenceShift,
  enterPod,
  exitPod,
  cyclePolarity,
  captureEvidence,
  forceAbduct(u, vehicle) {
    if (!u) return false;
    if (vehicle) {
      const road = (LEVEL.roads || []).find(rd => rd.id === vehicle.roadId);
      u.abductTarget = { x: vehicle.x, z: vehicle.z, vehicleId: vehicle.id, place: road?.label || 'the highway', source: 'vehicle' };
    } else {
      const zs = (LEVEL.populatedZones || []).filter(z => z.kind === 'town' || z.kind === 'homestead');
      const zp = zs[0];
      if (!zp) return false;
      u.abductTarget = { x: zp.x, z: zp.z, zoneId: zp.id, place: zp.name || 'town', source: 'town' };
    }
    u.abductCool = 0;
    return true;
  },
  forceDown() {
    const r = sim.reaper;
    if (r.down) return;
    r.hull = 0;
    r.down = true;
    r.waypoints = [];
    emit('REAPER_DOWN', { cause: 'collision', x: r.x, z: r.z, y: r.y });
  },
  groundClick(tool, x, z, ev) {
    sim.tool = tool;
    if (groundDown[tool]) groundDown[tool]({ x, z, y: getTerrainHeight(x, z) }, ev || null);
    return sim.tool;
  },
  endShift: () => requestEndShift(false),
  forceEndShift: endShift,
  get missionState() { return missionState(); },
  missionDef,
  missionEvent: (type, data) => missionEvent(type, data),
  forceMissionFail(reason) { if (sim.phase === 'LIVE') failShift(reason || 'DEBUG FAIL'); },
  timeoutShift() { requestEndShift(true); },
  get shiftClock() { return { hhmm: clockHHMM(sim.elapsedReal), simMinutes: simMinutesAt(sim.elapsedReal), realDuration: shiftRealDuration(), warped: isClockWarped(sim.elapsedReal), tag: clockWarpTag(sim.elapsedReal) }; },
  isClockWarped: () => isClockWarped(sim.elapsedReal),
  debugMission: {
    bankDraws: () => (sim.bankDraws || []).map(d => ({ t: d.t, kind: d.kind, amount: d.amount })),
    lostGear: () => ({
      table: { ...LOST_GEAR_COST },
      charges: (sim.lostGear || []).map(c => ({ type: c.type, id: c.id, cost: c.cost, at: c.at })),
      fines: { n: (sim.noFlyFines && sim.noFlyFines.n) || 0, total: Math.round(((sim.noFlyFines && sim.noFlyFines.total) || 0) * MONEY.perPoint) }
    }),
    // Grant an intel card now (LIVE only). In Mission 2 the first one is the gift reveal.
    forceIntel: () => grantIntel('debug'),
    // Jump the shift clock to 'HH:MM' (forward or back). Schedules due before then fire on the next frame.
    jumpTo(hhmm) { sim.elapsedReal = Math.max(0, Math.min(shiftRealDuration() - 0.05, elapsedAtClock(hhmm))); return clockHHMM(sim.elapsedReal); },
    // The Mission 2 gift { x, z, at, leaveAt, state, hidden, predicted, craft, captured } (schedules it if needed).
    gift: () => missionGift(),
    revealGift: () => revealMissionGift(),
    // Film the landed gift craft (same path as a pod capture on it).
    captureGift() {
      const g = missionGift();
      if (!g || g.state !== 'landed') return false;
      markGiftCaptured(g);
      return true;
    },
    // Landed craft still in sim.uaps (P3-lured or gift): film one with the pod for 'landing' intel.
    landedCraft: () => sim.uaps.filter(u => u.mode === 'landed').map(u => ({ id: u.id, x: u.x, z: u.z, gift: !!u.gift, identified: u.identified === true, intelGiven: !!u.intelGiven, landingBonusPaid: !!u.landingBonusPaid })),
    recovered: () => { const ms = missionState(); return ms ? ms.recovered : 0; },
    forceRecover(className = 'QA DEBRIS') {
      if (sim.phase !== 'LIVE') return false;
      emit('RETRIEVAL_COMPLETE', { kind: 'wreck', className, pts: 0, abductee: false, debug: true });
      const ms = missionState();
      return ms ? ms.recovered : 0;
    },
    crimsonPause: () => crimsonPauseInfo(),
    // Fire the mission wave now (LIVE, mission with a `wave` block, not yet fired). Returns the craft.
    spawnWaveNow: (i = 0) => forceMissionWave(i),
    // ('form'|'pass'|'break'|'crimson'), identified, paintedHostile, emp, passes }].
    packs: () => packCraft(),
    // Fire pack i (def.packs order) now; returns the spawned craft ([] if missing / already fired).
    firePack(i = 0) { const s = packScheduleIndex(i); return s >= 0 ? forceMissionWave(s) : []; },
    // EMP hits this shift: [{ at, kind, uapId, packId, x, z, until }].
    packEmpLog: () => packEmpLog(),
    // Live mission-wave craft: { id, x, z, mode, identified, inMap }.
    waveCraft: () => sim.uaps.filter(u => u.missionWave).map(u => ({ id: u.id, x: Math.round(u.x), z: Math.round(u.z), mode: u.mode, identified: !!u.identified, inMap: Math.abs(u.x) <= 300 && Math.abs(u.z) <= 300 })),
    // Put a slow airliner sprite on top of a placed jammer (index into sim.assets.jammers), then fire J.
    airlinerInJammer(i = 0, opts) {
      const j = (sim.assets.jammers || [])[i];
      return j ? debugPlaceAirliner(j.x, j.z, opts) : null;
    },
    // Put a slow airliner sprite at any (x, z).
    placeAirliner: (x, z, opts) => debugPlaceAirliner(x, z, opts),
    // null = random. Only eligible while the SAM engages a UFO with a jet near it / in its line of fire.
    // Cleared by every newShift (retry / mission switch): set it after the briefing opens (PRE_SHIFT or LIVE).
    forceSamMisid: (v = true) => forceSamMisid(v),
    samMisid: () => samMisidInfo(),
    // Current airliners: { id, route, x, z }.
    airliners: () => (sim.exposure.airliners || []).map(a => ({ id: a.id, route: a.corId, x: Math.round(a.x), z: Math.round(a.z), speed: Math.round(a.speed), airline: a.airline || null, flight: a.flight || null, spotRolled: !!a.spotRolled, landRolled: !!a.landRolled })),
    crashSite: (x, z) => { const s = classifyCrashSite(x, z); return { cls: s.cls, zone: s.zone ? s.zone.id : null, road: s.road ? s.road.id : null, dist: Math.round(s.dist) }; },
    roadSmooth: () => (LEVEL.roads || []).map(r => ({
      id: r.id, authored: (r.ctrl || r.points).length, points: r.points.length,
      tension: r.smooth ? r.smooth.tension : 0, maxDev: r.smooth ? r.smooth.maxDev : 0,
      junctionsKept: (r.ctrl || r.points).every(c => r.points.some(p => p.x === c.x && p.z === c.z))
    })),
    desert: () => desertInfo(),
    // { cls, payable, rolled, posts: [payable ids], flavor: [flavor ids], x, z }; payable = open bribe posts.
    crashPosts: (x, z) => debugCrashPosts(x, z),
    lastCrashSet: () => getLastCrashSet(),
    feedCounts: () => { const ps = sim.exposure.posts || []; return { total: ps.length, flavor: ps.filter(p => p.flavor).length, payableOpen: ps.filter(p => !p.flavor && !p.unpayable && p.payState === 'open').length }; },
    airTraffic: () => airTrafficTarget(),
    windowSeatUsed: () => windowSeatUsed(),
    windowSeatPost: (i = 0, kind = 'near') => { const a = (sim.exposure.airliners || [])[i]; return a ? publishWindowSeatPost(a, kind) : null; },
    // Publish the crash news-flavor post for a fake crash at (x, z) (town -> Congress, else weather balloon).
    crashNews: (x, z) => feedCrashFlavor({ x, z, kind: 'wreck' }),
    // Eligibility { ok, reason, msg, dist, range } without side effects.
    mq1Eligible(u) { const c = typeof u === 'object' ? u : sim.uaps.find(x => x.id === u); return hellfireEligible(c || null); },
    // Same path as clicking the contact with the MQ-1 tool (fires, summons when out of range, or cues).
    mq1Strike(u) { const c = typeof u === 'object' ? u : sim.uaps.find(x => x.id === u); return c ? requestMq1Strike(c, displayName(c)) : null; },
    // Last MQ-1 cue banner { msg, warn, reason, at } (e.g. the out-of-range banner with its numbers).
    mq1LastCue: () => mq1LastCue(),
    // MQ-1 snapshot: { x, z, state, missiles, trackId, orbitCenter }.
    mq1: () => (sim.pred ? { x: Math.round(sim.pred.x), z: Math.round(sim.pred.z), state: sim.pred.state, missiles: sim.pred.missiles, trackId: sim.pred.trackId, orbitCenter: sim.pred.orbitCenter } : null),
    sites: () => (sim.sites || []).map(s => ({ id: s.id, kind: s.kind, painted: s.painted === true, secured: !!s.secured, x: Math.round(s.x), z: Math.round(s.z) })),
    teams: () => listTeams().map(t => ({ id: t.id, state: t.state, x: Math.round(t.x), z: Math.round(t.z), stageX: Math.round(t.stageX), stageZ: Math.round(t.stageZ), siteId: t.siteId ?? null, carrying: t.carrying ? t.carrying.kind : null })),
    jamSelfEmpLog: () => jamSelfEmpLog(),
    // Paint sim.sites[i] through the same path as a pod image. Returns the bonus paid, or -1 (not paintable / already painted).
    paintSite: (i = 0) => groundCoordinates((sim.sites || [])[i] || null),
    giftCraft: () => sim.uaps.filter(u => u.gift).map(u => ({ id: u.id, tierKey: u.tierKey, latentHostile: !!u.latentHostile, paintedHostile: !!u.paintedHostile, hostile: isHostile(u) })),
    spawnGiftAt(x = 0, z = 0) { const g = scheduleGift(sim.elapsedReal, x, z, false); return g; },
    jammerAutoWants: (i = 0) => jammerAutoWants((sim.assets.jammers || [])[i] || null),
    jammerAutoWhy: (i = 0) => jammerAutoWhy((sim.assets.jammers || [])[i] || null),
    jammerRingTowns: (x = 0, z = 0) => jammerRingTowns(x, z),
    lastAutoJam: () => sim.lastAutoJam || null,
    autoJamTick: () => { autoJamAcc = AUTO_JAM_EVERY; tickAutoJammers(0); return sim.lastAutoJam || null; },
    cannonLockProbe(i = 0) {
      const c = (sim.assets.cannons || [])[i]; if (!c) return null;
      const before = { n: sim.assets.cannons.length, az: c.targetAzimuth, x: c.x, z: c.z };
      doPickupAt(c.x, c.z); aimCannon(c.x + 30, c.z + 30, false);
      return { locked: sim.phase === 'LIVE', cannons: sim.assets.cannons.length, moved: sim.assets.cannons.length !== before.n || c.targetAzimuth !== before.az, bannerAt: sim.cannonLockBannerAt ?? null };
    },
    cannonsArmed: () => (sim.assets.cannons || []).map(c => ({ armed: !!c.armed, auto: c.auto !== false })),
    bank: () => refreshBankroll(),
    overBudgetRule: () => ({ loseMissionIfBankNegative: LOSE_MISSION_IF_BANK_NEGATIVE, finalCheck: true, wouldFail: sim.phase === 'LIVE' ? overBudgetReason() : null }),
    projectedBank: () => { const p = replayPay(); return { bank: getBankroll(), delta: p.net, drawn: p.drawn, profit: p.profit, best: p.best, paid: p.paid, base: p.base, projected: p.end, overBudget: Boolean(isNevadaAO() && missionState() && p.end < 0) }; },
    bankSnapshot: () => ({ snapshot: sim.bankSnapshot ?? null, refunded: sim.bankRefunded || 0, paid: sim.bankPaid ?? null, best: sim.bankBest ?? null, replayCut: sim.bankReplayCut || 0, delta: sim.banked ? (sim.bankDelta ?? null) : null }),
    missionBest: () => ({ ...getMissionBest() }),
    radars: () => ((sim.assets && sim.assets.radars) || []).map(r => ({ id: r.id, x: Math.round(r.x), z: Math.round(r.z), hp: r.hp, destroyed: !!r.destroyed, trackId: r.trackId ?? null, coolUntil: r.coolUntil || 0 })),
    packPrey: () => {
      const out = new Map();
      for (const u of sim.uaps) {
        if (!u.pack || u.mode === 'falling' || out.has(u.packId)) continue;
        const p = u.packPreyInfo;
        out.set(u.packId, { packId: u.packId, kind: p ? p.kind : null, x: p ? p.x : null, z: p ? p.z : null });
      }
      return [...out.values()];
    },
    disinfo: () => ((sim.assets && sim.assets.disinfo) || []).map(s => ({ id: s.id, field: !!s.field, zoneId: s.zoneId, name: s.name, x: Math.round(s.x), z: Math.round(s.z), radius: s.radius, level: s.level, contained: s.contained })),
    arvs: () => ({ fleet: (sim.arvFleet || []).map(f => ({ id: f.id, state: f.state, mission: !!f.mission })), airborne: ((sim.assets && sim.assets.arvs) || []).filter(a => a.state !== 'falling').length }),
    event: () => eventInfo(),
    eventLandNow: () => eventLandNow(),
    eventCrimsonNow: () => eventCrimsonNow(),
    siteIdentCalls: () => (sim.sites || []).filter(s => s.identCalled).length,
    jammerHits: () => jammerHits(),
    jammerLog: () => jammerLog(),
    eventScare: () => eventScareInfo(),
    // landedAt, heatStartAt, covered, nearRoad, rate }] } (also in event()).
    eventHeat: () => { const e = eventInfo(); return e ? { heat: e.heat, heatRate: e.heatRate, graceSec: e.graceSec, heatPerSec: e.heatPerSec, sites: e.sites, now: Math.round(sim.elapsedReal * 10) / 10 } : null; },
    disinfoPreview: (x, z) => { const t = disinfoTownFor(x, z); return t ? { name: t.name, zoneId: t.zone.id, dist: Math.round(t.dist), inReach: t.inReach, taken: t.taken, pending: disinfoPending ? { ...disinfoPending } : null } : null; },
    packKnobs: () => { const m = new Map(); for (const u of sim.uaps) if (u.pack && !m.has(u.packId)) m.set(u.packId, { packId: u.packId, preyFirst: u.packPreyFirst || null, passMult: u.packPassMult || 1 }); return [...m.values()]; },
    lastCaptureBanner: () => (lastCapBanner ? { ...lastCapBanner, from: lastCapBanner.from.slice() } : null),
    reticle: () => { const l = currentLock(); return { view: sim.view, lockId: l ? l.obj.id : null, lockKind: l ? l.kind : null, lastAdvanceAt: reticle.lastAdvanceAt, advances: reticle.advances }; },
    nextUnknown: () => nextUnknown(false)
  },
  debugSpawn,
  advance(seconds) {
    for (let t = 0; t < seconds && sim.phase !== 'DEBRIEF' && sim.phase !== 'GAME_OVER'; t += STEP) step(STEP);
  },
  publishCivilianPost,
  publishQuoteReaction,
  forceCrimsonInbound,
  forcePaint,
  forceWave,
  placeJammer,
  placeRadar,
  placeDisinfo,
  deployArv,
  fireJammer,
  followUap,
  releaseFollow,
  startPaintZip,
  chainStep,
  onRecovered,
  resolveImpact,
  disinfoCovers,
  arvDown,
  settleArsenal,
  pickUapAt,
  placeRoadblock,
  placeSam,
  placeCannon,
  placeLure,
  pickupAsset,
  assetAt,
  settleSupplyScore,
  overdraftTier,
  nightAllotment,
  nightCap,
  overdraftUsed,
  tryCharge,
  downUap,
  listCannons,
  remainingSupply,
  nightSupply,
  updateScan
};
