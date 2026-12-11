import { LEVEL } from './config.js';
// Civilian social intercept copy for THE NIGHT SHIFT.
// Pure data + a composer. No DOM, no Three.js.
//
// Platforms stay 'X' | 'IG' to match the existing sim enums
// (text intercept vs filmed/reel escalation).
//
// Placeholders in templates:
//   {town} {road} {clock} {craft} {handle}
//   {whistle} {program} {contractor} {pao}  (fictional lore canon)

export const STILLS = {
  skyOrb: 'assets/stills/sky-orb.jpg',
  crashGlow: 'assets/stills/crash-glow.jpg',
  convoy: 'assets/stills/convoy.jpg',
  roadClosure: 'assets/stills/road-closure.jpg'
};

// Fictional stand-ins only. None of these are real people, programs, or companies.
export const LORE = {
  whistle: 'Calder',
  whistleFull: 'N. Calder',
  program: 'CEDAR',
  contractor: 'Pinyon Systems',
  pao: 'RangeAffairs'
};

// ---------------------------------------------------------------------------
// Recurring local personas
// ---------------------------------------------------------------------------
export const PERSONAS = [
  {
    id: 'coyote',
    handle: 'basin_coyote',
    display: 'Coyote',
    role: 'conspiracy',
    flair: 'WATCHING THE SKY SINCE 94',
    bio: 'Ranch-road lifer with a filing cabinet of FOIA letters and a scanner that never sleeps.',
    platforms: [ 'X', 'IG' ],
    stillBias: 0.35
  },
  {
    id: 'wes',
    handle: 'westbound_wes',
    display: 'Wes',
    role: 'trucker',
    flair: 'NIGHT HAUL · US-93',
    bio: 'Long-haul driver who has seen every kind of stupid on this basin and is too tired to lie about it.',
    platforms: [ 'X' ],
    stillBias: 0.2
  },
  {
    id: 'pixie',
    handle: 'cobalt.clips',
    display: 'pixie',
    role: 'streamer',
    flair: 'LIVE FROM NOWHERE',
    bio: 'Teen with a phone, a porch, and an audience that only shows up when something is on fire.',
    platforms: [ 'IG', 'X' ],
    stillBias: 0.75
  },
  {
    id: 'helen',
    handle: 'just_the_weather',
    display: 'H. Rourke',
    role: 'skeptic',
    flair: 'AMATEUR ASTRONOMY · COBALT HS',
    bio: 'Science teacher and backyard astronomer. Will die on the hill that it is a drone, until it is not.',
    platforms: [ 'X' ],
    stillBias: 0.1
  },
  {
    id: 'desk',
    handle: 'BasinWire',
    display: 'Basin Wire Desk',
    role: 'news',
    flair: 'NIGHT DESK · UNOFFICIAL',
    bio: 'Understaffed local night reporter trying to stay professional while the comments go feral.',
    platforms: [ 'X', 'IG' ],
    stillBias: 0.25
  },
  {
    id: 'hale',
    handle: 'hale_off_duty',
    display: 'J. Hale',
    role: 'deputy',
    flair: 'PERSONAL ACCOUNT',
    bio: 'County deputy who should not be posting. Keeps posting anyway, then trying to walk it back.',
    platforms: [ 'X' ],
    stillBias: 0.05
  },
  {
    id: 'skywatch',
    handle: 'nvskywatch_log',
    display: 'NV Skywatch',
    role: 'ufologist',
    flair: 'FIELD LOG · CLASSIFICATION',
    bio: 'Serious hobbyist / cataloguer. Clinical language with the excitement barely taped down.',
    platforms: [ 'X', 'IG' ],
    stillBias: 0.4
  },
  {
    id: 'rex',
    handle: 'truth_checkout',
    display: 'Rex',
    role: 'grifter',
    flair: 'DISCLOSURE • MERCH • PDFS',
    bio: 'Sells hats, copper pyramids, and "unredacted briefings." Every crash is a checkout funnel.',
    platforms: [ 'X', 'IG' ],
    stillBias: 0.4
  },
  {
    id: 'anon',
    handle: 'replies_only',
    display: 'anon',
    role: 'reply-guy',
    flair: 'RATIO DEPARTMENT',
    bio: 'Lives in the replies. Caps lock, misspellings, glowies, and a standing accusation that everyone else is a fed.',
    platforms: [ 'X' ],
    stillBias: 0.05
  },
  {
    id: 'notes',
    handle: 'context_bot',
    display: 'Context Added',
    role: 'note',
    flair: 'READERS ADDED CONTEXT',
    bio: 'Dry, sourced-sounding corrections. Sometimes right, sometimes uselessly literal. Gets piled on either way.',
    platforms: [ 'X' ],
    stillBias: 0
  },
  {
    id: 'calder',
    handle: 'calder_memo',
    display: 'N. Calder',
    role: 'whistleblower',
    flair: 'EX-RANGE · PERSONAL',
    bio: 'Former range analyst. Already wrote it down. Will not sell a course, and will not tell you everything either.',
    platforms: [ 'X' ],
    stillBias: 0.15
  },
  {
    id: 'pao',
    handle: 'RangeAffairs',
    display: 'Joint Range Affairs',
    role: 'official',
    flair: 'OFFICIAL ACCOUNT',
    bio: 'Bland, wholesome range outreach. No unusual aerial activity. There is always a bake sale.',
    platforms: [ 'X', 'IG' ],
    stillBias: 0.2
  },
  {
    id: 'dawn',
    handle: 'gm_thebasin',
    display: 'gm basin',
    role: 'greeter',
    flair: 'GOOD MORNING',
    bio: 'Opens the club every night. Coffee, hashtags, and a standing invitation to keep your eyes on the ridge.',
    platforms: [ 'X', 'IG' ],
    stillBias: 0.35
  }
];

const byId = Object.fromEntries(PERSONAS.map(p => [p.id, p]));

// Roles preferred for each event kind (first entries more likely).
export const ROLE_FOR = {
  morning: [ 'dawn', 'coyote', 'skywatch', 'pixie', 'rex' ],
  chatter: [ 'wes', 'helen', 'pixie', 'desk', 'hale', 'dawn', 'coyote', 'pao', 'rex', 'skywatch' ],
  drone: [ 'coyote', 'wes', 'helen', 'skywatch', 'rex', 'calder', 'pao' ],
  uap: [ 'coyote', 'pixie', 'helen', 'desk', 'skywatch', 'rex', 'calder', 'pao' ],
  hover: [ 'coyote', 'wes', 'pixie', 'hale', 'skywatch', 'rex', 'calder', 'dawn' ],
  cannon: [ 'coyote', 'helen', 'desk', 'hale', 'skywatch', 'rex', 'calder', 'pao' ],
  crash: [ 'coyote', 'wes', 'pixie', 'desk', 'skywatch', 'rex', 'calder', 'pao', 'anon' ],
  landing: [ 'coyote', 'wes', 'pixie', 'hale', 'skywatch', 'rex', 'calder', 'pao' ],
  ground: [ 'coyote', 'wes', 'desk', 'hale', 'rex', 'calder', 'pao' ],
  road_closure: [ 'wes', 'helen', 'desk', 'hale', 'pao' ],
  coverup: [ 'coyote', 'helen', 'skywatch', 'rex', 'calder', 'pao', 'anon', 'dawn' ],
  reaper_crash: [ 'coyote', 'wes', 'desk', 'helen', 'rex', 'calder', 'pao', 'skywatch' ],
  abduction: [ 'coyote', 'wes', 'pixie', 'desk', 'hale', 'helen', 'rex', 'calder', 'pao', 'skywatch' ]
};

export const TEMPLATES = {
  morning: {
    dawn: [ 'good morning, ufo twitter / basin watchers. sky is clear over {town} at {clock}.', 'coffee is hot, scanner is quiet. good morning #BasinWatch!', 'waking up and checking the feeds. good morning everyone, keep your eyes on the ridge.', 'dawn patrol checking in. good morning basin watchers. #ufoX #Nevada' ],
    coyote: [ 'sun is up. files are open. keep your eyes peeled.', 'morning. remember to check the Calder memo before posting garbage today.', 'coffee and cataloging. let us see what they try to hide today.' ],
    skywatch: [ 'Log started. 0600 hours. Visibility clear.', 'Morning checks complete. Awaiting reports from the overnight shift.' ],
    pixie: [ 'good morning besties stream is going live in 10', 'woke up and i am already exhausted. gm anyway.' ],
    rex: [ 'MORNING WATCHERS! New video dropping at noon, link in bio!', 'GOOD MORNING! Did you miss the orb network update? Subscribe now to support the research!' ]
  },
  chatter: {
    wes: [ 'need coffee. 93 is completely empty.', 'sleeper cab is freezing tonight.', 'missed the ball game for this run. radio is just static.' ],
    helen: [ 'midterms are finally graded. i need a nap.', 'bake sale at the high school today, support the marching band!', 'does anyone know why the coffee shop on {road} is closed?' ],
    pixie: [ 'stream is up! doing my makeup and talking about absolutely nothing.', 'i am so tired of this town. literally nothing happens here.', 'did anyone else hear that loud truck outside or am i losing it?' ],
    desk: [ 'City council meeting minutes have been posted on the municipal portal.', 'Reminder: property tax filings are due at the end of the month.', 'Local dog found wandering near {town}. Contact animal control.' ],
    hale: [ 'Quiet shift so far. Enjoying a terrible cup of diner coffee.', 'Please slow down on {road}. We are tired of writing tickets.' ],
    dawn: [ 'anyone hitting the diner today? i need pie.', 'love a quiet night in the basin. #BasinLife', 'good morning to everyone except the potholes on {road}.' ],
    coyote: [ 'sorting through old VHS tapes today. the truth is physical.', 'someone keeps trying to log into my archive server.' ],
    pao: [ 'Reminder: Drive safely on {road}. Wildlife is active at dusk.', 'The Cobalt Springs bake sale is today at noon! Come support the community.', 'Please ensure your dogs are leashed on all public trails in the basin.' ],
    rex: [ 'SUPPORT THE CHANNEL! Buy a TRUTH CHECKOUT hoodie today!', 'I have bills to pay too, folks. Every membership helps the research.' ],
    skywatch: [ 'Calibration of the primary lens complete. Ready for tonight.', 'Reviewing yesterday\'s weather balloon trajectories for baseline data.' ]
  },
  drone: {
    coyote: [ 'orb drone network is active tonight. they are pulsing over {town}.', 'do not let them tell you this is a quadcopter. watch the flight path.' ],
    wes: [ 'saw a weird light formation off {road}. pacing my rig.', 'headlights caught something hovering low. not a chopper.' ],
    helen: [ 'it is just a commercial drone. you people are exhausted.', 'a kid got a DJI for his birthday and half this town thinks it is aliens.' ],
    skywatch: [ 'Object sighted on a 45-degree inclination. Speed inconsistent with rotary craft.', 'Logging a continuous light source moving parallel to {road}.' ],
    rex: [ 'PHYSICAL PROOF! THEY ARE WATCHING US OVER {town}!', 'THE DRONE NETWORK IS HERE! Same phenomenon as near-death experiences?!' ],
    calder: [ 'The array pattern matches the CEDAR parameters. I wrote about this.', 'Standard surveillance does not require that much luminescence.' ],
    pao: [ 'Routine training exercises are being conducted by local authorities.', 'We remind residents that civilian drones must remain below 400 feet.' ]
  },
  uap: {
    coyote: [ 'they are testing the new drive. Pinyon is getting sloppy.', 'many roads lead back to {town}. re-read the drops, people.' ],
    pixie: [ 'flashed and changed colours over {town}, what the hell is this?!', 'literally just saw a literal ufo i am shaking right now' ],
    helen: [ 'I wasted a night chasing lights last year. It was a satellite train.', 'Please learn what Venus looks like before posting.' ],
    desk: [ 'Receiving multiple calls regarding aerial lights. Authorities say no cause for alarm.', 'We are looking into the reports of a bright flash over {town}.' ],
    skywatch: [ 'Multiple independent sightings of an erratic point source. Collating data.', 'Altitude estimated at 12,000 feet. No transponder signal detected.' ],
    rex: [ 'BEINGS OF LIGHT OR HOSTILE ENTITIES? The sky over {town} explodes!', 'SUBSCRIBE NOW! I am live streaming the {craft} phenomenon!' ],
    calder: [ 'They will call it a weather anomaly. The Calder memo warned you.', 'Pinyon Systems has the south-range hangar for a reason.' ],
    pao: [ 'There is no unusual aerial activity in the basin sector.', 'Atmospheric reflection from the local mining operation can cause visual anomalies.' ]
  },
  hover: {
    coyote: [ 'it is just hanging there. mocking the laws of physics. this is CEDAR.', 'zero rotor wash. zero sound. tell me again it is a helicopter.' ],
    wes: [ 'rig is vibrating but there is no sound. something is above me on {road}.', 'pulled over. whatever that is, it is not moving.' ],
    pixie: [ 'okay it is just sitting in the sky not moving?? chat what do i do', 'filming this from my balcony, zoom is maxed out, what is it' ],
    hale: [ 'Dispatch is getting flooded. If it is hovering, stay inside.', 'Looking at it now from the patrol car. Definitely no rotors.' ],
    skywatch: [ 'Geostationary object observed. Dead stop from high velocity.', 'Maintaining exact altitude over {town}. No thermal signature on basic IR.' ],
    rex: [ 'GRAVITY DEFYING ORB CAUGHT ON CAMERA OVER {town}!!', 'It is harvesting energy! The telescope-still footage is inside the Patreon!' ],
    calder: [ 'Station-keeping without localized thrust. Classic CEDAR signature.', 'I already detailed this propulsion method in section 4.' ],
    dawn: [ 'basin watchers, anyone else seeing this thing just parked in the sky?', '#UFO twitter, we have a live one hovering over the basin right now.' ]
  },
  cannon: {
    coyote: [ 'artillery fire in the dark. they are shooting at it.', 'you do not fire cannons at a weather balloon. the veil is lifting.' ],
    helen: [ 'it is just the base doing live fire drills. they do this every quarter.', 'everyone calm down, sonic booms happen here all the time.' ],
    desk: [ 'Loud concussive sounds reported near {town}. Reaching out to Range Affairs.', 'Police scanners indicate live-fire training may have been rescheduled to tonight.' ],
    hale: [ 'That sounded heavier than a standard drill. Windows shook at the station.', 'Keep your distance from the perimeter. Live fire is no joke.' ],
    skywatch: [ 'Acoustic shockwaves detected. Timing intervals suggest heavy munitions.', 'Correlating flash points with the concussive reports. They are tracking something.' ],
    rex: [ 'WAR IN THE SKY?! MILITARY FIRES ON UAP OVER {town}!', 'They are trying to shoot it down! Support the channel for raw audio!' ],
    calder: [ 'Standard escalation protocol against unauthorized incursions. I wrote this down.', 'They are desperate if they are using kinetic weapons over a populated basin.' ],
    pao: [ 'Scheduled live-fire exercises are underway. Thank you for your patience.', 'The loud noises are part of a routine training operation. No danger to civilians.' ]
  },
  crash: {
    coyote: [ 'something hit the dirt hard. the whole orb network is going to respond.', 'crash retrieval teams are already spooling up. Pinyon is on the move.' ],
    wes: [ 'saw a massive fireball go down behind the {road} ridge.', 'traffic is going to be hell if they lock down the crash site.' ],
    pixie: [ 'omg something just blew up in the hills??', 'chat did you see that flash? something totally crashed.' ],
    desk: [ 'Reports of a downed aircraft near {town}. Emergency services have not confirmed.', 'We are monitoring the situation following a bright flash and impact tremor.' ],
    skywatch: [ 'Trajectory ended in a rapid descent. Impact confirmed on seismic monitors.', 'Calculating exact coordinates of the debris field.' ],
    rex: [ 'UFO CRASH RETRIEVAL HAPPENING NOW! EXCLUSIVE FOOTAGE!', 'I am driving to the site! Buy a membership to fund the gas!' ],
    calder: [ 'CEDAR containment protocols are active. Do not go near the site.', 'The whistleblower memo outlines exactly how they scrub a crash scene.' ],
    pao: [ 'We are investigating reports of an incident in the remote basin area.', 'Please keep emergency channels clear. Updates will follow.' ],
    anon: [ 'glowies already scrubbing the feeds', 'tarp goes up in 3... 2... 1...' ]
  },
  abduction: {
    coyote: [ 'a truck on {road} just stopped under a light and the driver is gone. orb network is lighting up.', 'lights over {town}. something took a ride and did not bring it back.' ],
    wes: [ 'driver on {road} vanished mid-haul. rig still running, door open, nobody home.', 'my neighbor\'s truck just stopped under a light. he is not answering his phone.' ],
    pixie: [ 'chat a red light just hovered over {town} and then somebody is MISSING??', 'ok so the truck is just sitting there. engine on. no driver. i am not okay.' ],
    desk: [ 'Reports of a missing driver on {road} and unexplained lights near {town}. Authorities have not commented.', 'Residents of {town} describe a red light and an abandoned vehicle.' ],
    hale: [ 'Got a call about an empty vehicle on {road}. Keys in it. Coffee still warm.', 'No signs of struggle. Just a very bright light and a very quiet road.' ],
    helen: [ 'Lights over {town} again. Somebody check on the Hendersons.', 'Nobody tells me anything but I counted the porch lights going out one by one.' ],
    rex: [ 'ABDUCTION LIVE OVER {town}!! THEY ARE TAKING PEOPLE!! SUBSCRIBE!!', 'MISSING DRIVER, RED BEAM, I CALLED IT. LINK IN BIO.' ],
    calder: [ 'This matches the CEDAR memo on acquisition events. They always start with the roads.', 'A beam, a vacated vehicle, a denial by noon. Check the timeline.' ],
    pao: [ 'The lights observed are consistent with a training activity. No cause for alarm.', 'We are aware of reports and there is no threat to the public.' ],
    skywatch: [ 'Vertical column of red light confirmed over {town}. Thermal signature at the base.', 'Object held station, drew a beam, then climbed away carrying something.' ]
  },
  landing: {
    coyote: [ 'it didn\'t crash. it parked. cattle-country weirdness is peaking tonight.', 'Pinyon Systems just rolled out the red carpet. it landed.' ],
    wes: [ 'thing just touched down near the old ranch. killing my high beams.', 'lights went dark as soon as it hit the dirt.' ],
    pixie: [ 'literally touched down in the field out back. packing my bags.', 'it is on the ground. i repeat, the {craft} is on the ground.' ],
    hale: [ 'We are advised to hold a perimeter and let federal teams handle the landing zone.', 'I am not getting paid enough to knock on a spaceship door.' ],
    skywatch: [ 'Controlled descent confirmed. This was not a ballistic trajectory.', 'Object is currently stationary on the surface. Thermal bloom fading.' ],
    rex: [ 'FIRST CONTACT?! CRAFT LANDS IN {town}!!', 'THEY HAVE ARRIVED! Pre-order the documentary series now!' ],
    calder: [ 'A controlled landing means they called it down. Read the drops.', 'CEDAR doesn\'t just watch, they invite. I warned the committee.' ],
    pao: [ 'A military training vehicle has made a precautionary landing.', 'The area is secured. There is no threat to the community.' ]
  },
  ground: {
    coyote: [ 'unmarked trucks on the highway. Pinyon badges in the convoy.', 'they are cordoning it off. the coverup is happening right now.' ],
    wes: [ 'just got passed by six black SUVs on {road}. going way over the limit.', 'convoy nearly ran my rig off the shoulder.' ],
    desk: [ 'Heavy federal presence reported moving through {town}.', 'Local law enforcement has been asked to step down from the incident site.' ],
    hale: [ 'We have been ordered to hold traffic at the junction. Suits are taking over.', 'Never seen this many federal plates in one place.' ],
    rex: [ 'THE MEN IN BLACK ARE HERE! CONVOY SPOTTED!', 'They are stealing the evidence! I need your support to fight back!' ],
    calder: [ 'The recovery convoy is run by Pinyon Systems. Just like I said.', 'They will load it into an unmarked trailer and disappear it.' ],
    pao: [ 'Routine convoy movement passing through the basin. Please yield to official vehicles.', 'Equipment transport for the range is underway. Expect minor delays.' ]
  },
  road_closure: {
    wes: [ 'they shut down {road}. hauling hazardous materials my ass.', 'stuck at a checkpoint. guy with an assault rifle told me to turn around.' ],
    helen: [ 'I just want to get home from work. Why is {road} blocked?', 'If this is another presidential motorcade practice I am going to scream.' ],
    desk: [ 'Traffic alert: {road} is closed in both directions until further notice.', 'Authorities cite a spilled load for the closure on {road}.' ],
    hale: [ 'I am working the barricade on {road}. Please find an alternate route.', 'Do not argue with the checkpoint guards. Just turn around.' ],
    pao: [ 'Temporary road closure on {road} for emergency maintenance.', 'We appreciate the public\'s cooperation while crews clear the roadway.' ]
  },
  coverup: {
    coyote: [ 'all those cop cars for a kid fight? sure. they are lying.', 'the scrubbing has begun. save your videos offline before they vanish.' ],
    helen: [ 'honestly even I do not believe the official story this time.', 'a weather balloon? the public shouldn\'t have to wait thirty years for this.' ],
    skywatch: [ 'My data logs from 0200 just corrupted. That has never happened.', 'They are jamming the civilian frequencies. I can only get static.' ],
    rex: [ 'THEY ARE DELETING THE TRUTH! BIG TECH IS IN ON IT!', 'My last video was taken down! Buy the PDF before it is too late!' ],
    calder: [ 'They are using the exact media blackout playbook I drafted in 2018.', 'Pinyon Systems lawyers are sending takedown notices.' ],
    pao: [ 'The public has been fully briefed on the mundane nature of tonight\'s events.', 'We ask citizens to stop spreading misinformation regarding the basin.' ],
    anon: [ 'glowies working overtime tonight', 'they really think we are this stupid' ],
    dawn: [ 'good morning to everyone except the feds trying to delete our feeds.', 'keep posting, basin watchers. do not let them bury this.' ]
  },
  reaper_crash: {
    coyote: [ 'they lost one of their big toys. a reaper went down. this is Cedar.', 'tax dollars burning in the desert while Pinyon scrambles to hide it.' ],
    wes: [ 'looks like a military drone crashed out by the ridge.', 'smells like burning composite material from the highway.' ],
    desk: [ 'Sources indicate an MQ-9 Reaper may have crashed in the basin.', 'The military has not yet commented on the downed drone.' ],
    helen: [ 'it is just a military drone crash. they literally fly these out of the base all day.', 'equipment fails. not everything is an alien invasion.' ],
    rex: [ 'PHYSICAL PROOF! MILITARY DRONE DOWNED BY ORB OVER {town}?!', 'SUPPORT THE RESEARCH! Did the beings of light shoot down a Reaper?!' ],
    calder: [ 'Standard MQ-9s do not fall out of the sky without intervention. Read the memo.', 'They will blame a mechanical failure. It was the orb network.' ],
    pao: [ 'We are aware of a minor training incident involving an unmanned vehicle. No danger to the public.', 'Please avoid the area while recovery crews clear the drone debris.' ],
    skywatch: [ 'Telemetry of the Reaper showed sudden total power failure before impact.', 'I had the drone on radar. It was intercepted by a faster moving anomaly.' ]
  }
};

export const PILEONS = [
  {
    roles: [ 'coyote' ],
    text: 'you are playing the victim while selling t-shirts. pathetic.',
    replyTo: [ 'rex' ]
  },
  {
    roles: [ 'calder' ],
    text: 'Do not sell my memo as a PDF. I released it for free.',
    replyTo: [ 'rex' ]
  },
  {
    roles: [ 'anon' ],
    text: 'grifter spotted. L + salesman.',
    replyTo: [ 'rex' ]
  },
  {
    roles: [ 'helen' ],
    text: 'you wasted the public\'s time chasing lights again.',
    replyTo: [ 'rex' ]
  },
  {
    roles: [ 'skywatch' ],
    text: 'Your bearings are completely wrong. Stay on the facts.',
    replyTo: [ 'rex' ]
  },
  {
    roles: [ 'anon' ],
    text: 'how much do they pay you to lie on main?',
    replyTo: [ 'pao' ]
  },
  {
    roles: [ 'helen' ],
    text: 'honestly even I do not believe this official story.',
    replyTo: [ 'pao' ],
    kinds: [ 'coverup', 'reaper_crash' ]
  },
  {
    roles: [ 'coyote' ],
    text: 'a bake sale? while the basin is on fire? bold.',
    replyTo: [ 'pao' ]
  },
  {
    roles: [ 'calder' ],
    text: 'This is the exact denial script I wrote for them.',
    replyTo: [ 'pao' ]
  },
  {
    roles: [ 'desk' ],
    text: 'We have submitted a FOIA request regarding this statement.',
    replyTo: [ 'pao' ]
  },
  {
    roles: [ 'anon' ],
    text: 'fed fed fed fed fed',
    replyTo: [ 'calder' ]
  },
  {
    roles: [ 'coyote' ],
    text: 'you are holding back the good stuff. drop the unredacted files.',
    replyTo: [ 'calder' ]
  },
  {
    roles: [ 'helen' ],
    text: 'so you are a whistleblower but you will not testify? ok.',
    replyTo: [ 'calder' ]
  },
  {
    roles: [ 'rex' ],
    text: 'Calder is a disinfo agent! Buy my book for the real story!',
    replyTo: [ 'calder' ]
  },
  {
    roles: [ 'coyote' ],
    text: 'open your eyes. this is clearly Program Cedar.',
    replyTo: [ 'helen' ]
  },
  {
    roles: [ 'anon' ],
    text: 'nice try glowie.',
    replyTo: [ 'helen' ]
  },
  {
    roles: [ 'pixie' ],
    text: 'boomer energy tbh',
    replyTo: [ 'helen' ]
  },
  {
    roles: [ 'anon' ],
    text: 'this checks out.'
  },
  {
    roles: [ 'anon' ],
    text: 'wow, good for you.'
  },
  {
    roles: [ 'wes' ],
    text: 'Every. Single. Time.'
  },
  {
    roles: [ 'pixie' ],
    text: 'i stopped pondering the orb to be here.'
  },
  {
    roles: [ 'anon' ],
    text: 'I didn\'t listen.'
  },
  {
    roles: [ 'wes' ],
    text: 'roads are going to be a mess tomorrow.'
  },
  {
    roles: [ 'helen' ],
    text: 'I need a stronger cup of coffee for this timeline.'
  },
  {
    roles: [ 'anon' ],
    text: 'L + ratio + glowie'
  },
  {
    roles: [ 'coyote' ],
    text: 'the bird went down and Pinyon is already moving.',
    kinds: [ 'reaper_crash' ]
  },
  {
    roles: [ 'calder' ],
    text: 'I told them the MQ-9s were vulnerable to EMP bursts from the craft.',
    kinds: [ 'reaper_crash' ]
  },
  {
    roles: [ 'rex' ],
    text: 'THE DRONE WAS DESTROYED BY THE ORB NETWORK!',
    kinds: [ 'reaper_crash' ]
  },
  {
    roles: [ 'helen' ],
    text: 'it is our tax dollars burning in the desert. nothing more.',
    kinds: [ 'reaper_crash' ]
  },
  {
    roles: [ 'anon' ],
    text: 'rip bozo drone',
    kinds: [ 'reaper_crash' ]
  },
  {
    roles: [ 'coyote' ],
    text: 'the tarps are going up. say goodbye to the evidence.',
    kinds: [ 'coverup', 'ground' ]
  },
  {
    roles: [ 'calder' ],
    text: 'Notice how fast the unmarked trucks arrived.',
    kinds: [ 'coverup', 'ground' ]
  },
  {
    roles: [ 'desk' ],
    text: 'We are trying to verify reports of military personnel threatening civilians.',
    kinds: [ 'coverup', 'ground' ]
  },
  {
    roles: [ 'wes' ],
    text: 'saw the Pinyon badges myself. they are locking it down.',
    kinds: [ 'coverup', 'ground' ]
  },
  {
    roles: [ 'anon' ],
    text: 'they scrubbed the scanner feeds completely.',
    kinds: [ 'coverup' ]
  },
  {
    roles: [ 'coyote' ],
    text: 'it landed. they invited it.',
    kinds: [ 'landing' ]
  },
  {
    roles: [ 'calder' ],
    text: 'A controlled ground event. CEDAR is initiating contact.',
    kinds: [ 'landing' ]
  },
  {
    roles: [ 'pixie' ],
    text: 'if aliens land here i am asking them for a ride out of town.',
    kinds: [ 'landing' ]
  },
  {
    roles: [ 'rex' ],
    text: 'FIRST CONTACT HAPPENING BEHIND CLOSED DOORS!',
    kinds: [ 'landing' ]
  },
  {
    roles: [ 'notes' ],
    text: 'Readers added context: The object in this video is a confirmed military flare.'
  },
  {
    roles: [ 'anon' ],
    text: 'shut up fed bot',
    replyTo: [ 'notes' ]
  },
  {
    roles: [ 'hale' ],
    text: 'Please stop calling dispatch about this.'
  },
  {
    roles: [ 'dawn' ],
    text: 'hope everyone is staying safe out there tonight. #BasinWatch'
  },
  {
    roles: [ 'skywatch' ],
    text: 'Uploading the raw sensor data to the forum now.'
  },
  {
    roles: [ 'coyote' ],
    text: 'many roads lead back to Pinyon Systems.'
  },
  {
    roles: [ 'pao' ],
    text: 'There is no unusual aerial activity in the basin at this time.',
    kinds: [ 'reaper_crash', 'uap', 'drone' ]
  },
  {
    roles: [ 'pao' ],
    text: 'Recovery crews are conducting a routine training exercise. Please remain clear of the roadway.',
    kinds: [ 'reaper_crash', 'coverup', 'ground' ]
  },
  {
    roles: [ 'pao' ],
    text: 'Thank you for your cooperation. Please do not approach unmarked vehicles.'
  },
  {
    roles: [ 'pixie' ],
    text: 'gm bestie',
    kinds: [ 'morning', 'chatter' ]
  },
  {
    roles: [ 'wes' ],
    text: 'already been up since Needles. gm.',
    kinds: [ 'morning', 'chatter' ]
  },
  {
    roles: [ 'coyote' ],
    text: 'read the {whistle} memo before you log off for coffee.',
    kinds: [ 'morning' ]
  },
  {
    roles: [ 'anon' ],
    text: 'gm',
    kinds: [ 'morning', 'chatter' ]
  },
  {
    roles: [ 'pao' ],
    text: 'Good morning from Joint Range Affairs. Drive safely tonight.',
    kinds: [ 'morning' ]
  },
  {
    roles: [ 'helen' ],
    text: 'some of us have a class to teach in the morning, {handle}.',
    replyTo: [ 'rex', 'coyote' ]
  },
  {
    roles: [ 'calder' ],
    text: 'Stop putting {program} in a thumbnail, {handle}.',
    replyTo: [ 'rex' ]
  }
];

export const VIRAL_TAGS = [ 'thread left the county', 'someone stitched this', 'Range Affairs asked to delete', 'Pinyon legal sent a notice', 'trending in #BasinWatch', 'Calder retweeted this', 'scrubbed from the main feed', 'local scanner went dead' ];


// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
export const HYPE_LORE = {
  mockheedLine: 'my dad works for Mockheed Fartin and I can tell you this is true'
};
export const MOCKHEED_LINE = HYPE_LORE.mockheedLine;
export const QUOTE_REACTIONS = {
  hourly: [ 'BRACE YOURSELVES.', 'looking at the sky right now.', 'HERE WE GO.', 'eyes up.' ],
  cipher: [ 'my dad works for Mockheed Fartin and I can tell you this is true', 'that is classified.', 'BIG IF TRUE.' ],
  pao: [ 'my dad works for Mockheed Fartin and I can tell you this is true', 'nice try.', 'my dad works for Mockheed Fartin and I can tell you this is true' ],
  rex: [ 'I need to see it.', 'BUYING MERCH.' ],
  coyote: [ 'how long until they scrub this.', 'WOAH.' ]
};

const NEW_PERSONAS = [
  {
    id: 'hatch',
    handle: 'porch_loiter',
    display: 'Hatch',
    role: 'reactor',
    flair: 'DEAD SERIOUS',
    bio: 'Dead-serious porch watcher. Quotes the hourly updates like scripture and will not blink.',
    platforms: [ 'X' ],
    stillBias: 0.05
  },
  {
    id: 'hourly',
    handle: 'BasinHourly',
    display: 'BASIN HOURLY',
    role: 'tracker',
    flair: 'HOURLY UPDATE',
    bio: 'Breathless basin flight tracker. If a track goes dark, you hear it here first.',
    platforms: [ 'X' ],
    stillBias: 0.2
  },
  {
    id: 'cipher',
    handle: 'clearance_later',
    display: 'later.',
    role: 'insider',
    flair: 'WAIT FOR IT',
    bio: 'Hints, never details. Just got off a call. You are not ready.',
    platforms: [ 'X' ],
    stillBias: 0.05
  },
  {
    id: 'reed',
    handle: 'stay_civilian',
    display: 'Reed',
    role: 'skeptic',
    flair: 'NOT A BRIEFING',
    bio: 'Dry skeptic who wants receipts. Needles official fuzz and borrowed military credentials.',
    platforms: [ 'X' ],
    stillBias: 0.05
  },
  {
    id: 'wynn',
    handle: 'not_the_lights',
    display: 'Wynn',
    role: 'ragebait',
    flair: 'SKEPTIC DEPT',
    bio: 'Treats the basin watcher scene as a spectator sport. Dunks first, asks never.',
    platforms: [ 'X' ],
    stillBias: 0.05
  },
  {
    id: 'briggs',
    handle: 'range_geometry',
    display: 'M. Briggs',
    role: 'believer',
    flair: 'AIR DEFENSE · PERSONAL',
    bio: 'Air-defense engineer who has seen odd tracks on the range and will not pretend otherwise.',
    platforms: [ 'X' ],
    stillBias: 0.15
  }
];
for (const p of NEW_PERSONAS) {
  if (!PERSONAS.some(x => x.id === p.id)) PERSONAS.push(p);
  byId[p.id] = p;
}

const DC_PERSONAS = [
  {
    id: 'dc_staffer',
    handle: 'hill_staffer_9',
    display: 'Marisol V.',
    role: 'insider',
    flair: 'HILL STAFF · PERSONAL',
    bio: 'Junior Hill staffer. Posts after the late vote about the lights over the Mall.',
    platforms: [ 'X' ],
    stillBias: 0.1
  },
  {
    id: 'dc_journalist',
    handle: 'beltway_desk',
    display: 'Tom Okafor',
    role: 'tracker',
    flair: 'METRO DESK',
    bio: 'Beltway reporter chasing a rumor he cannot print yet.',
    platforms: [ 'X' ],
    stillBias: 0.2
  },
  {
    id: 'dc_tourist',
    handle: 'nats_and_nachos',
    display: 'Dana from Dayton',
    role: 'reactor',
    flair: 'ON VACATION',
    bio: 'First trip to DC. Did not expect the show.',
    platforms: [ 'X', 'IG' ],
    stillBias: 0.3
  }
];
for (const p of DC_PERSONAS) {
  if (!PERSONAS.some(x => x.id === p.id)) PERSONAS.push(p);
  byId[p.id] = p;
}
const DC_ROLE_FOR = {
  uap: [ 'dc_staffer', 'dc_journalist', 'dc_tourist' ],
  hover: [ 'dc_tourist', 'dc_journalist', 'dc_staffer' ],
  drone: [ 'dc_journalist', 'dc_staffer', 'dc_tourist' ],
  chatter: [ 'dc_staffer', 'dc_journalist', 'dc_tourist' ],
  crash: [ 'dc_journalist', 'dc_staffer', 'dc_tourist' ]
};
const DC_TEMPLATES = {
  uap: {
    dc_staffer: [ 'not supposed to post this but something is hovering over the Mall near {town}. staff group chat is lit.', 'three of us on the Hill steps watching lights over {road}. nobody is talking.' ],
    dc_journalist: [ 'multiple calls to the desk about lights over {town} at {clock}. checking with the FAA. no answer.', 'source says restricted airspace near {town} just got busier. verifying.' ],
    dc_tourist: [ 'ok is this a normal thing in DC?? lights over {town} not moving. @ us if you know', 'we thought it was a plane. it is not a plane. #{town}' ]
  },
  hover: {
    dc_staffer: [ 'it is just sitting there over {town}. committee staff are filming from the windows.' ],
    dc_journalist: [ 'object holding position near {town} for several minutes. no transponder that anyone will confirm.' ],
    dc_tourist: [ 'hotel window view: glowing thing hovering above {town}. kids are asking questions.' ]
  },
  drone: {
    dc_staffer: [ 'drone over restricted airspace near {town} and nobody is scrambling? weird.' ],
    dc_journalist: [ 'drone sighting near {town} inside the FRZ. calling the Park Police.' ],
    dc_tourist: [ 'tiny drone buzzing the Mall at {clock}. thought those were illegal here.' ]
  },
  chatter: {
    dc_staffer: [ 'reminder: 1952 flap, same airspace. everyone is quoting it today. also the {whistle} memo.', 'CEDAR chatter on the hill is back. i said nothing.' ],
    dc_journalist: [ 'filing late. Calder keeps coming up in every conversation i have tonight.' ],
    dc_tourist: [ 'traffic on {road} is insane at {clock}. is this normal?' ]
  },
  crash: {
    dc_staffer: [ 'something came down near {town}. sirens. do not ask me.' ],
    dc_journalist: [ 'reports of a crash near {town}. cordons going up. no statement yet.' ],
    dc_tourist: [ 'big flash and then sirens near {town}. we are fine. staying in.' ]
  }
};
const _dcCh = () => LEVEL.feedChannel === 'CIVNET-DC-BELTWAY';
for (const [k, ids] of Object.entries(DC_ROLE_FOR)) {
  if (!ROLE_FOR[k]) ROLE_FOR[k] = [];
  for (const id of ids) if (!ROLE_FOR[k].includes(id)) ROLE_FOR[k].push(id);
}
for (const [k, byPersona] of Object.entries(DC_TEMPLATES)) {
  if (!TEMPLATES[k]) TEMPLATES[k] = {};
  Object.assign(TEMPLATES[k], byPersona);
}

const NEW_ROLE_FOR = {
  hype: [ 'hourly', 'hatch' ],
  vague: [ 'cipher', 'hatch' ],
  drone: [ 'hourly', 'reed', 'wynn', 'briggs' ],
  uap: [ 'cipher', 'wynn', 'briggs', 'reed' ],
  hover: [ 'hourly', 'briggs', 'wynn' ],
  crash: [ 'hatch', 'hourly', 'cipher', 'reed', 'wynn', 'briggs' ],
  landing: [ 'hourly', 'briggs' ],
  ground: [ 'wynn', 'briggs' ],
  coverup: [ 'hatch', 'cipher', 'reed', 'wynn', 'briggs' ],
  reaper_crash: [ 'hatch', 'hourly', 'cipher', 'reed', 'wynn', 'briggs' ],
  denial: [ 'hatch', 'reed', 'wynn', 'briggs' ]
};
for (const [k, ids] of Object.entries(NEW_ROLE_FOR)) {
  if (!ROLE_FOR[k]) ROLE_FOR[k] = ids.slice();
  else {
    for (const id of ids) if (!ROLE_FOR[k].includes(id)) ROLE_FOR[k].push(id);
  }
}

const NEW_TEMPLATES = {
  hype: {
    hourly: [ 'HOURLY UPDATE: heavy rotary traffic near {town} at {clock}.', 'HOURLY UPDATE: unknown track paralleling {road}. no squawk.', 'HOURLY UPDATE: multiple fast movers cleared into the basin at {clock}.', 'HOURLY UPDATE: visual on a {craft} loitering above the ridge.' ],
    hatch: [ 'BRACE YOURSELVES.', 'this is the big one.' ]
  },
  vague: {
    cipher: [ 'I just got off a call.', 'You are not ready.', 'Watch the ridge tonight.', 'The clearance levels involved here are unprecedented.' ],
    hatch: [ 'my dad works for Mockheed Fartin and I can tell you this is true' ]
  },
  drone: {
    hourly: [ 'HOURLY UPDATE: loitering drone track near {town} just went dark.' ],
    reed: [ 'it is a standard group 3 uas, calm down.' ],
    wynn: [ 'lol you guys think every drone is an alien.' ],
    briggs: [ 'Kinematics match an MQ-9, but the IR signature is running way too cold.' ]
  },
  uap: {
    cipher: [ 'They do not want you looking at the lights.' ],
    wynn: [ 'not the lights again. get a new hobby.' ],
    briggs: [ 'Look at the radar fade at the end of the track. No conventional airframe does that.' ],
    reed: [ 'show me the unedited raw video or quit posting.' ]
  },
  hover: {
    hourly: [ 'HOURLY UPDATE: stationary radar contact over {road}.' ],
    briggs: [ 'Holding a zero-knot ground speed in these thermals requires serious thrust vectoring.' ],
    wynn: [ 'it is called a helicopter. they invented them a while ago.' ]
  },
  crash: {
    hatch: [ 'my dad works for Mockheed Fartin and I can tell you this is true', 'NOT GOOD.' ],
    hourly: [ 'HOURLY UPDATE: multiple emergency squawks out of {town}. possible downed {craft}.' ],
    cipher: [ 'Recovery teams were mobilized before it even hit the ground.' ],
    reed: [ 'if something crashed, where is the smoke plume?' ],
    wynn: [ 'grifters about to sell literal dirt from the crash site lol.' ],
    briggs: [ 'If a CEDAR test article went down, expect a hard perimeter within the hour.' ]
  },
  reaper_crash: {
    hatch: [ 'my dad works for Mockheed Fartin and I can tell you this is true', 'RIP TO THE EYE IN THE SKY.' ],
    hourly: [ 'HOURLY UPDATE: confirmed mq-9 loss near {road}.' ],
    cipher: [ 'That drone saw something it was not supposed to.' ],
    reed: [ 'reapers go down all the time due to mechanical failure. read a book.' ],
    wynn: [ 'alien believers crying over a military drone right now.' ],
    briggs: [ 'An MQ-9 falling out of the sky without a mayday means a catastrophic structural failure.' ]
  },
  landing: {
    hourly: [ 'HOURLY UPDATE: unscheduled landing at the airstrip near {town}.' ],
    briggs: [ 'Approach angle was way too steep for a fixed-wing. Pinyon is testing something new.' ]
  },
  ground: {
    wynn: [ 'wow some trucks driving on dirt, very paranormal.' ],
    briggs: [ 'Security patrols are doubling up. They are moving something sensitive.' ]
  },
  coverup: {
    hatch: [ 'my dad works for Mockheed Fartin and I can tell you this is true', 'THEY ARE HIDING IT.' ],
    cipher: [ 'The official story is already changing.' ],
    reed: [ 'it is not a coverup if there was nothing to cover up.' ],
    wynn: [ 'the only coverup is how much money you guys waste on this.' ],
    briggs: [ 'Joint Range Affairs just restricted the airspace over the debris field. Standard containment.' ]
  },
  denial: {
    hatch: [ 'my dad works for Mockheed Fartin and I can tell you this is true', 'my dad works for Mockheed Fartin and I can tell you this is true', 'SURE THING FEDS.' ],
    reed: [ 'a rare moment of honesty from the pao.' ],
    wynn: [ 'lol the base officially called you all idiots. love to see it.' ],
    briggs: [ 'The denial uses very specific wording. They denied a missile test, not a drone loss.' ]
  }
};
for (const [kind, byP] of Object.entries(NEW_TEMPLATES)) {
  if (!TEMPLATES[kind]) TEMPLATES[kind] = {};
  for (const [pid, lines] of Object.entries(byP)) {
    TEMPLATES[kind][pid] = (TEMPLATES[kind][pid] || []).concat(lines);
  }
}
const EXTRA_TEMPLATES = {
  landing: {
    hatch: [ 'THEY PUT IT DOWN IN THE BASIN.' ],
    reed: [ 'an unscheduled landing is still just a landing.' ]
  },
  ground: {
    hatch: [ 'CONVOY. DEAD SERIOUS.' ],
    reed: [ 'unmarked trucks use this road every Thursday.' ]
  },
  drone: {
    hatch: [ 'THE TRACK JUST VANISHED.' ]
  }
};
for (const [kind, byP] of Object.entries(EXTRA_TEMPLATES)) {
  if (!TEMPLATES[kind]) TEMPLATES[kind] = {};
  for (const [pid, lines] of Object.entries(byP)) {
    TEMPLATES[kind][pid] = (TEMPLATES[kind][pid] || []).concat(lines);
  }
}

const NEW_PILEONS = [
  {
    roles: [ 'hatch' ],
    text: 'my dad works for Mockheed Fartin and I can tell you this is true',
    kinds: [ 'coverup', 'crash' ],
    replyTo: [ 'pao' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'my dad works for Mockheed Fartin and I can tell you this is true',
    kinds: [ 'reaper_crash', 'denial' ],
    replyTo: [ 'cipher' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'BIG IF TRUE.',
    replyTo: [ 'pao' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'they are not telling us everything.',
    replyTo: [ 'cipher' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'DEAD SERIOUS.',
    replyTo: [ 'hourly' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'THIS IS NOT A DRILL.',
    replyTo: [ 'hourly' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'that is classified.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'ABSOLUTELY MASSIVE.',
    replyTo: [ 'hourly' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'they are watching us right now.',
    replyTo: [ 'cipher' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'I AM SHAKING.',
    replyTo: [ 'coyote' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'BRACE FOR IMPACT.',
    replyTo: [ 'hourly' ]
  },
  {
    roles: [ 'briggs' ],
    text: 'You are ignoring the radar cross-section data, Wynn.',
    replyTo: [ 'wynn' ]
  },
  {
    roles: [ 'wynn' ],
    text: 'lol radar cross-section. you sound like a wikipedia article.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'briggs' ],
    text: 'Look at the descent rate. No weather balloon drops that fast.',
    replyTo: [ 'reed' ]
  },
  {
    roles: [ 'reed' ],
    text: 'post the raw sensor logs or admit you made it up.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'briggs' ],
    text: 'The IR track clearly shows a localized heat bloom before the fade.',
    replyTo: [ 'wynn' ]
  },
  {
    roles: [ 'wynn' ],
    text: 'a localized heat bloom lol. you mean a lens flare.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'briggs' ],
    text: 'CEDAR is known for testing advanced signatures. The geometry fits.',
    replyTo: [ 'reed' ]
  },
  {
    roles: [ 'reed' ],
    text: 'rumors about cedar do not equal proof of a crash.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'briggs' ],
    text: 'You clearly have no background in aerospace kinetics.',
    replyTo: [ 'wynn' ]
  },
  {
    roles: [ 'wynn' ],
    text: 'and you clearly have no background in reality.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'briggs' ],
    text: 'The restricted airspace polygon matches standard Pinyon protocol.',
    replyTo: [ 'reed' ]
  },
  {
    roles: [ 'reed' ],
    text: 'wow they closed an airspace over a military base. mind blowing.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'briggs' ],
    text: 'Explain the zero-doppler shift then.',
    replyTo: [ 'wynn' ]
  },
  {
    roles: [ 'wynn' ],
    text: 'explain why you get no engagement on these long boring posts.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'reed' ],
    text: 'your dad does not work there.',
    replyTo: [ 'hatch' ]
  },
  {
    roles: [ 'reed' ],
    text: 'if your dad works there, post a badge number.',
    replyTo: [ 'hatch' ]
  },
  {
    roles: [ 'wynn' ],
    text: 'lol another all-caps checkout funnel.',
    replyTo: [ 'rex' ]
  },
  {
    roles: [ 'wynn' ],
    text: 'the filing cabinet people are out tonight.',
    replyTo: [ 'coyote' ]
  },
  {
    roles: [ 'briggs' ],
    text: 'I have seen this fade signature on the range. It is not a flare.',
    replyTo: [ 'wynn' ],
    kinds: [ 'uap', 'hover', 'reaper_crash' ]
  },
  {
    roles: [ 'wynn' ],
    text: 'range guy in the replies, everyone stay calm lol.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'reed' ],
    text: 'Joint Range Affairs already posted. That should be the end of it.',
    replyTo: [ 'pao', 'briggs' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'FACTS.',
    replyTo: [ 'briggs' ]
  },
  {
    roles: [ 'hatch' ],
    text: 'I will allow it.',
    replyTo: [ 'hourly', 'cipher' ]
  }
];
const _pileonTexts = new Set(PILEONS.map(p => p.text));
for (const item of NEW_PILEONS) {
  if (!_pileonTexts.has(item.text) || item.text === MOCKHEED_LINE) {
    PILEONS.push(item);
    _pileonTexts.add(item.text);
  }
}

const STILL_FOR = {
  uap: ['skyOrb'],
  hover: ['skyOrb'],
  crash: ['crashGlow'],
  reaper_crash: ['crashGlow', 'convoy'],
  landing: ['crashGlow', 'skyOrb'],
  abduction: ['skyOrb'],
  cannon: ['crashGlow'],
  drone: ['skyOrb'],
  ground: ['convoy'],
  abduction: ['skyOrb'],
  road_closure: ['roadClosure'],
  coverup: ['convoy', 'roadClosure'],
  hype: ['skyOrb'],
  denial: ['roadClosure', 'convoy']
};

// ---------------------------------------------------------------------------
// Composer
// ---------------------------------------------------------------------------
const fill = (s, ctx) => s
  .replaceAll('{town}', ctx.town || 'the basin')
  .replaceAll('{road}', ctx.road || 'the highway')
  .replaceAll('{clock}', ctx.clock || '')
  .replaceAll('{craft}', ctx.craft || 'unknown-class')
  .replaceAll('{handle}', ctx.handle || 'someone')
  .replaceAll('{whistle}', ctx.whistle || LORE.whistle)
  .replaceAll('{program}', ctx.program || LORE.program)
  .replaceAll('{contractor}', ctx.contractor || LORE.contractor)
  .replaceAll('{pao}', ctx.pao || LORE.pao);

function pick(rng, arr) {
  if (!arr || !arr.length) return null;
  return arr[Math.floor(rng() * arr.length)];
}

function shuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function personaById(id) {
  return byId[id] || PERSONAS[0];
}

function pickPersona(kind, platform, usedIds, rng) {
  const dc = _dcCh();
  const isDcP = p => p && p.id.startsWith('dc_');
  const allow = p => p && (!platform || !p.platforms.length || p.platforms.includes(platform)) && (dc || !isDcP(p));
  let preferred = (ROLE_FOR[kind] || ROLE_FOR.uap || []).filter(id => allow(byId[id]));
  if (dc) {
    const dcPref = preferred.filter(id => id.startsWith('dc_'));
    if (dcPref.length && rng() < 0.6) preferred = dcPref;
  }
  const any = PERSONAS.filter(allow).map(p => p.id);
  const freshPref = preferred.filter(id => !usedIds.has(id));
  const freshAny = any.filter(id => !usedIds.has(id));
  const pool = freshPref.length ? freshPref : (freshAny.length ? freshAny : (preferred.length ? preferred : any));
  return personaById(pick(rng, pool) || 'coyote');
}

function templatesFor(kind, persona, usedTexts) {
  const group = TEMPLATES[kind] || TEMPLATES.uap;
  const list = group[persona.id] || group[persona.role] || Object.values(group).flat();
  const fresh = usedTexts && usedTexts.size ? list.filter(s => !usedTexts.has(s)) : list;
  return fresh.length ? fresh : list;
}

const REPLY_COOLDOWN_N = 24;
const replyCooldown = [];

export function resetComposerMemory() {
  replyCooldown.length = 0;
}

function rememberReply(text) {
  if (!text) return;
  replyCooldown.push(text);
  while (replyCooldown.length > REPLY_COOLDOWN_N) replyCooldown.shift();
}

function pileonScore(item, parent, kind) {
  const flavor = kind === 'morning' || kind === 'chatter';
  let s = 1;
  if (item.kinds && item.kinds.length) {
    if (kind && item.kinds.includes(kind)) s += 4;
    else s -= 3;
  }
  if (item.replyTo && item.replyTo.length) {
    if (parent && item.replyTo.includes(parent.personaId)) s += 5;
    else s -= 1;
  }
  if (flavor && item.kinds && item.kinds.some(k => k !== 'morning' && k !== 'chatter')) s -= 8;
  return s;
}

/**
 * Map a sim source + optional extra flag to a content kind.
 * source: 'drone' | 'ground' | 'uap' | 'cannon' | 'crash' | 'landing' | 'coverup' | 'road_closure' | 'reaper_crash' | 'morning' | 'chatter'
 */
export function kindFromSource(source, extra = {}) {
  if (extra.kind) return extra.kind;
  if (source === 'uap' && extra.hovering) return 'hover';
  if (source === 'ground' && extra.roadClosed) return 'road_closure';
  return source || 'drone';
}

/**
 * Compose a civilian intercept.
 *
 * ctx: {
 *   source, kind?, platform: 'X'|'IG', personaId?,
 *   place, road?, zoneId, zoneKind?,
 *   clock, heat: 0..100, craft?, hovering?,
 *   recentPosts?: array of prior posts,
 *   wantStill?, rng?: () => number
 * }
 */
export function composeCivilianPost(ctx = {}) {
  const rng = ctx.rng || Math.random;
  const kind = kindFromSource(ctx.source, ctx);
  const platform = ctx.platform === 'IG' ? 'IG' : 'X';
  const recent = ctx.recentPosts || [];
  const used = new Set(recent.slice(-8).map(p => p.personaId || p.handle));
  const usedTexts = new Set(recent.slice(-12).map(p => p._template || p.text));

  const persona = ctx.personaId ? personaById(ctx.personaId) : pickPersona(kind, platform, used, rng);
  const tmpl = ctx.text || pick(rng, templatesFor(kind, persona, usedTexts)) || 'something is happening near {town}.';
  const text = ctx.text || fill(tmpl, {
    town: ctx.place,
    road: ctx.road,
    clock: ctx.clock,
    craft: ctx.craft,
    handle: ''
  });

  const draft = {
    _template: tmpl,
    personaId: persona.id,
    handle: persona.handle,
    display: persona.display,
    flair: persona.flair,
    role: persona.role,
    text,
    kind,
    platform,
    still: null,
    place: ctx.place,
    road: ctx.road || null,
    clock: ctx.clock,
    quote: ctx.quote || null
  };

  const stillChance = platform === 'IG'
    ? Math.max(0.55, persona.stillBias)
    : (ctx.wantStill ? 0.8 : persona.stillBias * 0.45);
  const stillIds = STILL_FOR[kind];
  if (stillIds && rng() < stillChance) {
    draft.still = STILLS[pick(rng, stillIds)];
  }

  return draft;
}

/**
 * Build quote-post / reply pile-ons once heat is up or a post goes wide.
 * Texts are unique within a call and across a shared usedReplyTexts set
 * (plus a short cooldown) so a crash burst does not repeat the same line.
 */
export function composePileons(parent, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const heat = ctx.heat || 0;
  const max = ctx.count != null ? ctx.count : (heat >= 70 ? 3 : heat >= 40 ? 2 : 1);
  const kind = ctx.kind || parent.kind || 'uap';
  const recentIds = new Set([parent.personaId, ...((ctx.recentPosts || []).map(p => p.personaId))]);
  const usedTexts = ctx.usedReplyTexts || new Set();
  for (const p of ctx.recentPosts || []) {
    for (const r of p.replies || []) {
      if (r.text) usedTexts.add(r.text);
    }
  }
  for (const t of replyCooldown) usedTexts.add(t);

  const fillCtx = {
    town: parent.place || ctx.place,
    road: parent.road || ctx.road,
    clock: parent.clock || ctx.clock,
    craft: ctx.craft,
    handle: parent.handle
  };

  const candidates = shuffle(rng, PILEONS)
    .filter(item => !(item.roles || []).some(id => id === parent.personaId))
    .map(item => ({ item, score: pileonScore(item, parent, kind) }))
    .filter(row => row.score > -2);

  const out = [];
  const usedRole = new Set();
  const taken = new Set();

  function slotBoost(item, slot) {
    const hasKind = item.kinds && kind && item.kinds.includes(kind);
    const hasFeud = item.replyTo && parent && item.replyTo.includes(parent.personaId);
    if (slot === 0 && hasKind) return 8;
    if (slot === 1 && hasFeud) return 8;
    return 0;
  }

  function pickRole(item) {
    return (item.roles || []).find(id => !usedRole.has(id) && !recentIds.has(id))
      || (item.roles || []).find(id => !usedRole.has(id));
  }

  for (let slot = 0; slot < max; slot++) {
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      if (taken.has(i)) continue;
      const item = candidates[i].item;
      const roleId = pickRole(item);
      if (!roleId || usedRole.has(roleId)) continue;
      const text = fill(item.text, fillCtx);
      if (usedTexts.has(text) || usedTexts.has(item.text)) continue;
      const s = candidates[i].score + slotBoost(item, slot);
      if (s > bestScore) {
        bestScore = s;
        best = { i, item, roleId, text };
      }
    }
    if (!best) continue;
    taken.add(best.i);
    usedRole.add(best.roleId);
    usedTexts.add(best.text);
    usedTexts.add(best.item.text);
    rememberReply(best.text);
    const persona = byId[best.roleId] || personaById(best.roleId);
    out.push({
      personaId: persona.id,
      handle: persona.handle,
      display: persona.display,
      flair: persona.flair,
      role: persona.role,
      text: best.text,
      kind: 'pileon',
      platform: 'X',
      still: null
    });
  }

  if (heat >= 55 && rng() < 0.7) {
    const tag = fill(pick(rng, VIRAL_TAGS), fillCtx);
    if (out[0]) out[0].viralNote = tag;
    else draftViralOnParent(parent, tag);
  }
  return out;
}

function draftViralOnParent(parent, tag) {
  parent.viralNote = tag;
}

export function roadLabelForZone(zone, levelRoads) {
  if (!zone) return null;
  if (zone.mainStreet && zone.mainStreet.roadId) return zone.mainStreet.roadId;
  if (levelRoads) {
    const road = levelRoads.find(r => r.id === zone.id);
    if (road) return road.label || road.id;
  }
  return zone.id && String(zone.id).includes('-') ? zone.id : null;
}

const MOCKHEED_KINDS = new Set(['coverup', 'crash', 'reaper_crash', 'denial']);
const MOCKHEED_TARGETS = new Set(['pao', 'cipher']);

export function pickQuoteReaction(quotedPersona, kind, rng = Math.random) {
  if (MOCKHEED_KINDS.has(kind) || MOCKHEED_TARGETS.has(quotedPersona)) {
    if (rng() < 0.78) return MOCKHEED_LINE;
  }
  const fromQuote = QUOTE_REACTIONS[quotedPersona] || [];
  const fromKind = (TEMPLATES[kind] && TEMPLATES[kind].hatch) || [];
  const pool = fromQuote.concat(fromKind);
  const filtered = (MOCKHEED_KINDS.has(kind) || MOCKHEED_TARGETS.has(quotedPersona))
    ? pool
    : pool.filter(s => s !== MOCKHEED_LINE);
  return pick(rng, filtered.length ? filtered : pool) || MOCKHEED_LINE;
}

export function quotedKindFor(quotedPersona, kind) {
  if (quotedPersona === 'cipher') return 'vague';
  if (quotedPersona === 'hourly') {
    return ['reaper_crash', 'crash', 'drone', 'hover', 'landing', 'ground', 'hype'].includes(kind) ? kind : 'hype';
  }
  if (quotedPersona === 'pao') {
    if (kind === 'denial') return TEMPLATES.coverup && TEMPLATES.coverup.pao ? 'coverup' : kind;
    return kind;
  }
  return kind || 'uap';
}

/**
 * Compose a quote-post: the quoter's short reaction embedding another persona's post.
 */
export function composeQuotePost(ctx = {}) {
  const rng = ctx.rng || Math.random;
  const quoterId = ctx.quoterId || 'hatch';
  const quotedPersona = ctx.quotedPersona || 'hourly';
  const kind = ctx.kind || ctx.source || 'hype';
  const quotedKind = ctx.quotedKind || quotedKindFor(quotedPersona, kind);

  let quotedText = ctx.quotedText;
  let quotedDraft = null;
  if (!quotedText) {
    quotedDraft = composeCivilianPost({
      source: quotedKind,
      kind: quotedKind,
      personaId: quotedPersona,
      platform: 'X',
      place: ctx.place,
      road: ctx.road,
      clock: ctx.clock,
      craft: ctx.craft,
      wantStill: false,
      recentPosts: ctx.recentPosts,
      rng
    });
    quotedText = quotedDraft.text;
  }
  const quotedPersonaObj = personaById(quotedPersona);
  const text = ctx.text || pickQuoteReaction(quotedPersona, kind, rng);
  const draft = composeCivilianPost({
    source: kind,
    kind,
    personaId: quoterId,
    platform: 'X',
    place: ctx.place,
    road: ctx.road,
    clock: ctx.clock,
    craft: ctx.craft,
    wantStill: false,
    recentPosts: ctx.recentPosts,
    rng
  });
  draft.text = text;
  draft._template = text;
  draft.quote = {
    personaId: quotedPersonaObj.id,
    handle: quotedPersonaObj.handle,
    display: quotedPersonaObj.display,
    flair: quotedPersonaObj.flair,
    text: quotedText,
    kind: quotedKind,
    platform: 'X',
    place: ctx.place || null
  };
  return draft;
}

// ---------------------------------------------------------------------------
// every handle here is fictional.
//   tone:   null | 'serious' | 'crude'
//           serious threads only surface around crash events (feed.js);
//           crude threads are rare in the flavor rotation and held off right after a crash.
//   nv:     Nevada-specific copy, skipped on the DC channel.
//   zinger: a reply held back until the player pays the post's cheap BOOST REPLY.
// ---------------------------------------------------------------------------
const voice = (handle, display, flair, role = 'local') => ({ handle, display, flair, role });

export const THREAD_PACK = [
  {
    id: 'rachel_lights', nv: true,
    author: voice('et_hwy_insomniac', 'Lorna', 'RACHEL · CAN\'T SLEEP'),
    text: 'Weird orange lights over Rachel again, third night in a row',
    replies: [
      { personaId: 'helen', text: "it's the Air Force testing stuff" },
      { ...voice('dale_at_the_diner', 'Dale', 'PIE · COFFEE · OPINIONS'), text: "it's my neighbor's drone, he's been weird since the divorce" }
    ]
  },
  {
    id: 'nuthrop_dad',
    author: voice('gravel_kid_07', 'Tyler', 'BORED · GRADE 10'),
    text: 'I think my dad works at Nuthrop Grummy',
    replies: [
      { personaId: 'wynn', text: 'Nuthrop Grummy? sounds like a vitamin for dads' },
      { personaId: 'reed', text: 'big fan of their automated mail trucks and hypersonic missiles' }
    ]
  },
  {
    id: 'slaytheon_contract',
    author: voice('bid_watch_nv', 'Bid Watch', 'PROCUREMENT NERD'),
    text: 'Slaytheon just won another contract',
    replies: [
      { ...voice('its_giving_classified', 'jaz', 'MAIN CHARACTER'), text: 'PERIODT!!' },
      { personaId: 'pixie', text: "she can't keep getting away with it" }
    ]
  },
  {
    id: 'boing_1017_down', tone: 'serious',
    author: voice('teresa_m_prays', 'Teresa M.', 'PERSONAL'),
    text: 'Boing 1017 went down south of the city, praying for everyone on board',
    replies: [
      { ...voice('hillside_ray', 'Ray', 'PERSONAL'), text: 'my cousin was on that route, still waiting to hear' },
      { personaId: 'wes', text: 'why is there so much military traffic out there tonight?' }
    ]
  },
  {
    id: 'boing_1017_rollout', tone: 'crude',
    author: voice('avgeek_brayden', 'Brayden', 'PLANE SPOTTER'),
    text: 'Boing just rolled out the new 1017',
    replies: [
      { personaId: 'anon', text: 'BOING BOING BOING' },
      { ...voice('ratio_goblin', 'gob', 'SHITPOST DIVISION'), text: 'my wee wee go boing' }
    ]
  },
  {
    id: 'tonopah_maintenance', nv: true,
    author: voice('tonopah_tina', 'Tina', 'TONOPAH · NIGHT SHIFT'),
    text: "Road to Tonopah closed for 'maintenance' at 2am lol",
    replies: [
      { personaId: 'coyote', text: 'maintenance of the coverup' },
      { ...voice('pothole_poet', 'pothole poet', 'ROAD REVIEWS'), text: "they're paving it with secrets" }
    ]
  },
  {
    id: 'mockheed_smell', tone: 'crude',
    author: voice('gate4_sal', 'Sal', 'SWING SHIFT · GATE 4'),
    text: 'Mockheed Fartin plant smells funny tonight',
    replies: [
      { personaId: 'anon', text: 'silent but classified 💨' }
    ]
  },
  {
    id: 'coyote_bomb',
    author: voice('WAKE_UP_DUSTY', 'Dusty', 'DO YOUR OWN RESEARCH', 'loudmouth'),
    text: 'THE GAY BOMB IS TURNING THE COYOTES 🐺',
    replies: [],
    zinger: { personaId: 'wynn', text: "bro you've posted about coyotes 300 times, the coyotes aren't the ones questioning things" },
    payLabel: 'BOOST REPLY',
    paidLabel: 'BOOSTED'
  },
  {
    id: 'tictac_no_filter',
    author: voice('no_filter_nadia', 'Nadia', 'SHOT ON PHONE'),
    text: 'Saw a tic-tac thing outrun a jet, no filter',
    replies: [
      { ...voice('kevin_checks_facts', 'Kevin', 'ACTUALLY,'), text: "that's a lens flare" },
      { ...voice('no_filter_nadia', 'Nadia', 'SHOT ON PHONE'), text: "lens flares don't do 90 degree turns Kevin" }
    ]
  },
  {
    id: 'buttell_hiring', nv: true,
    author: voice('basin_jobs_board', 'Basin Jobs', 'NOW HIRING'),
    text: 'Buttell lab out by the test site is hiring night techs',
    replies: [
      { ...voice('mesquite_marcus', 'Marcus', 'BETWEEN JOBS'), text: 'Buttell? hard pass' },
      { personaId: 'helen', text: "they research things, that's literally all the website says" }
    ]
  }
];

function threadVoice(r) {
  const p = r && r.personaId ? byId[r.personaId] : null;
  return {
    personaId: p ? p.id : null,
    handle: p ? p.handle : r.handle,
    display: p ? p.display : r.display,
    flair: p ? p.flair : r.flair,
    role: p ? p.role : (r.role || 'local'),
    text: r.text,
    kind: 'pileon',
    platform: 'X',
    still: null
  };
}

export function threadAuthor(thread) {
  const v = threadVoice(thread.author);
  return { handle: v.handle, display: v.display, flair: v.flair, role: v.role, personaId: v.personaId };
}
export function threadReplies(thread) {
  return (thread.replies || []).map(threadVoice);
}
export function threadZinger(thread) {
  return thread.zinger ? { ...threadVoice(thread.zinger), zinger: true } : null;
}

/**
 * Pick an unused thread. opts: { serious?: bool, allowCrude?: bool, exclude?: Set<id>, dc?: bool }
 * Non-serious picks only land on a crude thread about 1 time in 5.
 */
export function pickThread(rng = Math.random, opts = {}) {
  const exclude = opts.exclude || new Set();
  const pool = THREAD_PACK.filter(t => !exclude.has(t.id)
    && !(opts.dc && t.nv)
    && (opts.serious ? t.tone === 'serious' : t.tone !== 'serious'));
  if (opts.serious) return pick(rng, pool);
  const clean = pool.filter(t => t.tone !== 'crude');
  const crude = opts.allowCrude === false ? [] : pool.filter(t => t.tone === 'crude');
  if (crude.length && (!clean.length || rng() < 0.2)) return pick(rng, crude);
  return pick(rng, clean);
}
