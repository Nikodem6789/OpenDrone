# OpenDrone

A drone flight simulator that runs in your browser. You fly a Potensic Atom 2 style camera drone on a screen laid out like the Potensic Eve app, under the drone rules of a country you choose.

Unofficial. Not made or approved by Potensic.

## Run it

```
npm install
npm run dev            # open the address it prints
npm test               # flight, rules and strike tests
npm run build          # static website in dist/
npm run build:single   # one HTML file in dist-single/ that opens offline
```

## How it plays

- **Pick a country:** United States, United Kingdom, European Union, Canada, Australia or Japan. The height limit, no-fly zones, and distances from people and buildings all change.
- **Strikes:** break a rule and you have 6 seconds to fix it. Staying too long, or breaking the same rule three times, costs a strike. Three strikes and you restart.
- **Game over:** crashing, landing in water, running out of battery in the air, or hitting a person.
- **Views:** first person (drone camera) or third person.
- **Drones:** the Atom 2, with GPS hold and return to home, or a generic FPV drone with Assisted and Acro modes.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Up, down, turn | W S A D | Left stick |
| Forward, back, sideways | Arrow keys | Right stick |
| Take off or land | T | Bottom button |
| Return to home | H | Right button |
| Camera down or up | Q E | Triggers |
| Video, Normal, Sport | 1 2 3 | |
| First or third person | V | Top button |
| Assisted or Acro (FPV) | F | |
| Photo or record | Space | Left button |
| Pause | Esc | Start |

Touch screens get two on-screen sticks. Hold the screen, then swipe, to take off.

## What is real and what is not

- Speeds, Sport Mode limits, Beginner Mode, camera angles and return-to-home steps come from the Atom 2 manual. Acceleration, tilt and battery use in wind are estimates.
- Country rules are a teaching summary for a drone under 250 g, checked in December 2026. They are not legal advice. Sources are linked in `src/sim/rules.ts` and in the app.
- Distances to the airfield are shrunk to fit the map. "In sight" has no legal number, so the simulator uses 400 m.

## Code

- `src/sim`: flight, rules, strikes and the training area, with no graphics
- `src/render`: the 3D world and drones
- `src/ui`: the flight screen, menus and map
