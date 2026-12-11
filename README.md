# The Night Shift

The Night Shift is a free-to-play singleplayer 3D browser game. You run a classified night-operations desk: fly drone and sensor assets over the Nevada basin, film unidentified aerial phenomena with the FLIR pod, deploy defenses, and manage a live feed of civilian sightings across an eleven-night campaign.

The game runs in a modern desktop or mobile browser (Chrome, Edge, Firefox or Safari) with WebGL support.

## Run it locally

The Night Shift is a static site with no build step. It has to be served over HTTP, because browsers will not load its JavaScript modules from a `file://` address. It also needs an internet connection to load Three.js from the jsDelivr CDN and fonts from Google Fonts.

From this folder, start a small local web server:

```bash
python3 -m http.server 8000
```

On Windows, if that command does not start, try:

```bash
py -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000) in your browser.

## Credits

**3D engine:** [Three.js](https://threejs.org/) 0.170.0, MIT License, loaded from jsDelivr.
**Fonts:** Space Mono, Inter and Share Tech Mono, served by Google Fonts.

All other game audio is synthesized in code (`src/audio.js`). Three recorded sounds are used unmodified from Freesound under CC0 1.0 (any pitch, level or length changes are made at playback, in code):

- Radar ping: "Radar" by unfa, CC0 1.0, https://freesound.org/people/unfa/sounds/584179/ (`assets/audio/unfa-radar-584179.ogg`)
- Radio static: "Radio Static" by Tesseract31246, CC0 1.0, https://freesound.org/people/Tesseract31246/sounds/766954/ (`assets/audio/tesseract31246-radio-static-766954.ogg`)
- Helicopter loop: "Helicopter loop" by qubodup, CC0 1.0, https://freesound.org/people/qubodup/sounds/187678/ (`assets/audio/qubodup-helicopter-loop-187678.ogg`). Thanks to qubodup: https://freesound.org/people/qubodup/

## License

Copyright © 2026 KermDawgENT. All rights reserved.

This repository is published for viewing only. No open-source license is granted. You may not copy, modify, redistribute or reuse the code or assets without the author's permission.
