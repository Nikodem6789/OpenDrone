# OpenDrone: browser drone simulator (design)

## Intent
A browser simulator for learning to fly a Potensic Atom 2 safely. The screen follows the
layout and behaviour of the Potensic Eve app, and the pilot flies under a chosen country's rules.

## What the user decided
- Web app. Atom 2. Looks and feels like the Eve app.
- Pick a country; that country's rules apply in flight.
- Wide open area with visible obstacles and restrictions that teach.
- Breaking a rule for too long, or too many times, forces a restart.
- First-person (camera) and third-person views, plus a switchable FPV drone.
- Any crash is game over. So is hitting a pedestrian.

## Builder's calls
- **Stack:** Vite, TypeScript, Three.js, no server. Also builds to one HTML file that opens offline.
- **Strikes:** a violation warns first, with a visible countdown. When it runs out it is one strike;
  staying in violation keeps adding strikes. Leaving and coming back counts again. 3 strikes = restart.
- **Scale:** real distances (e.g. a 5.5 km airport ring) are far larger than the map, so the airfield
  zones are drawn compressed. Height and distance-from-people limits are real size.
- **Rule set:** a sub-250 g camera drone flown for fun, in daylight. Regions: USA, UK, EU (EASA),
  Canada, Australia, Japan. Legal limits and good-practice advice are labelled differently.
- **Return to home** has no obstacle avoidance, matching the real drone's warning: set the altitude.
- **FPV drone** is a separate generic acro/angle quad, since the Atom 2 is not an FPV drone.
- Own-drawn icons, "unofficial" label, no Potensic logo.

## Flight model
Speeds from the manual: Video 6/2/2, Normal 10/4/3, Sport 16/5/4 m/s (forward/up/down).
Sport needs >30% battery and >8 m, and drops out below 4 m. Gimbal +20 to -90 degrees. Takeoff hover 1.2 m.
Beginner Mode: 30 m radius, 30 m height, Video Mode only. Battery 32 min at 5 m/s cruise.
Acceleration and tilt are tuned by feel; the manual does not give them.

## Approaches considered
- **Three.js static site (chosen):** small, runs on phones, no install.
- Unity WebGL: richer tools, but a large download and weak on mobile browsers.
- Real map tiles (Cesium): real places, but needs keys and network, and obstacles cannot be designed.

## Not in this version
AI tracking, QuickShots, panoramas, real-world maps, multiplayer, night flying.
