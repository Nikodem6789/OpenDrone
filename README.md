# OpenDrone


A project that was made with AI out of boredom
A drone flight simulator that runs in your browser. Fly eight drones over five maps with no rules at all or under the drone rules of a country you choose.

Unofficial. Not made or approved by Potensic or DJI.

## Run it

```
npm install
npm run dev            # open the address it prints
npm test               # flight, trick, rules and strike tests
npm run build          # static website in dist/
npm run build:single   # one HTML file in dist-single/ that opens offline
```

## Put it on GitHub Pages

`.github/workflows/pages.yml` tests, builds and publishes the site on every push to `main`. In the repository settings, open Pages and set Source to "GitHub Actions". Free GitHub plans need the repository to be public.

## How it plays:

- **Games:** fly free, race through the rings against the ghost of your best run, score tricks for 90 seconds, or collect stars before time runs out. Each has bronze, silver and gold.
- **Drones:** Potensic Atom 2, DJI Mini 4 Pro, Mavic 4 Pro, Neo and Avata 2, plus a freestyle FPV drone, a racer and a tiny whoop.
- **Maps:** Training Valley, Dusk City, Red Canyon, Coral Island and Frost Peak.
- **Daily challenge and levels:** a new challenge every day. Flying and medals earn XP, and levels unlock paint.
- **No rules or country rules:** fly anywhere, or pick the United States, United Kingdom, European Union, Canada, Australia or Japan. The height limit, no-fly zones, and distances from people and buildings all change.
- **Instant replay:** watch the last 3 to 60 seconds at any time, also after a crash. Choose the camera and speed, and save it as a video without playing it again.
- **Unbreakable:** bounce off things instead of crashing. No medals while it is on.
- **Battery drain:** a slider from off to 10 times real speed.
- **Optional training:** off by default. Turn it on before a flight for tasks and tips about obstacles.
- **Strikes:** break a rule and you have 6 seconds to fix it. Staying too long, or breaking the same rule three times, costs a strike. Three strikes and you restart.
- **Game over:** crashing, landing in water, running out of battery in the air, or hitting a person. When the battery runs out the motors stop and the drone falls, and the game over screen shows the last moment you could still have flown home.
- **Views:** first person (the drone's camera), second person (what the pilot sees, look down for the controller in your hands) or third person.
- **Motor lock:** hold both sticks down and inwards (left stick to the bottom right, right stick to the bottom left) for a second to unlock the motors before you take off.
- **Phones:** works held either way up. Small windows get their own layout. To turn the picture sideways on an upright phone, switch on Turn sideways under Settings, Display.
- **Dark mode:** light, dark or the same as your device.

## FPV tricks

- **Assisted** levels itself and holds height. **Acro** is full manual, like a real FPV drone. Turn rate and camera angle are adjustable.
- One-button flips and rolls work in both. Press again near the end for a double. They score half of what the same trick scores by hand.
- The simulator recognises flips, rolls, 360 spins, power loops, split-S, Immelmann, inverted flight, and gaps through rings, arches, footbridges, the concrete building and the containers.
- Chain tricks within 4 seconds for up to 5 times the points.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Up, down, turn | W S A D | Left stick |
| Forward, back, sideways | Arrow keys | Right stick |
| Unlock the motors | Hold S, D, Down and Left | Both sticks down and inwards |
| Take off or land | T | Bottom button |
| Return to home | H | Right button |
| Camera down or up | Q E | Triggers |
| Slow, Normal, Sport | 1 2 3 | |
| First, second or third person | V | Top button |
| Look at the controller | L | Press the left stick |
| Flip or roll (FPV) | Shift + arrow key | D-pad |
| Assisted or Acro (FPV) | F | |
| Instant replay | P | |
| Restart | R | |
| Photo or record | Space | Left button |
| Pause | Esc | Start |

Touch screens get two on-screen sticks, a Take off button, and flip buttons for the FPV drone.

The full screen button is on the home screen and at the left of the flight screen. iPhones do not allow it on web pages; there, open the page in Safari and choose Share, then Add to Home Screen.

## What is real and what is not

- Sport Mode limits, Beginner Mode, camera angles and return-to-home steps come from the Atom 2 manual. Weights, flight times and top speeds of the Potensic and DJI drones come from the makers. Some slower-mode speeds, acceleration, tilt and battery use in wind are estimates, and so is all FPV handling. The freestyle, racer and whoop drones are generic.
- Country rules are a teaching summary for a drone under 250 g, so real rules for the heavier drones are stricter. They were checked in December 2026. They are not legal advice. Sources are linked in `src/sim/rules.ts` and in the app.
- Distances to the airfield are shrunk to fit the map. "In sight" has no legal number, so the simulator uses 400 m.

## Code

- `src/sim`: flight, rules, strikes and the training area, with no graphics
- `src/render`: the 3D world and drones
- `src/ui`: the flight screen, menus and map
