# OpenDrone


A project that was made with AI out of boredom
A drone flight simulator that runs in your browser. Fly eight drones over seven maps with no rules at all or under the drone rules of a country you choose.

Unofficial. Not made or approved by Potensic or DJI.

**Play it:** [in the browser](https://nikodem6789.github.io/OpenDrone/), as a [Windows program](windows/README.md) or as an [Android app](android/README.md).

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

- **Career:** seven cups with 21 race tracks. You race laps against up to four other pilots, each with their own style, through gates, rings, dive gates and around flags. Rivals follow how fast you fly, or you pick Easy, Normal or Hard. First place wins three stars, and stars open the next cup. After a crash you go on from the last gate.
- **Flying school:** twelve lessons, from the first stick movement to a combo of three tricks. A teacher flies each trick in front of you with real physics while you see the sticks move, and then it is your turn.
- **Jobs:** sixteen jobs with their own stars. Film a rally car, a speedboat and a skier, carry parcels on a swinging rope, find lost hikers with a thermal camera, photograph turbines and bridges, catch rogue drones with a net, drop water on a forest fire, and pop runaway balloons, also in every room of a house.
- **Track of the day:** a new race track every day, the same for everyone in the world. 366 of them, one for each date: loops, sprints down the mountain, and routes through the rooms of the house. A calendar keeps your places, and flying every day earns more XP. A program drew the tracks, and an autopilot with the real physics flew each one before it was allowed in (`tools/draw-days.test.ts`).
- **Party mode:** two to six people take turns on one device. Everybody flies the same track against the ghosts of those who went before, and the fastest wins the round.
- **Gap hunt:** every map has openings to fly through, from bridges to a hula hoop. The mini map marks the ones you have not found yet.
- **Your own tracks:** build a race track by flying it. Wherever you want a gate, ring, dive gate or flag, you place one. Then test it and keep it.
- **Challenge a friend:** after any race the game makes a link. Whoever opens it races your ghost in the browser, on any track, also on one you built. The track and the flight are in the link itself, so nothing is stored on a server.
- **Games:** fly free, race through the rings against the ghost of your best run, score tricks for 90 seconds, or collect stars before time runs out. Each has bronze, silver and gold.
- **Drones:** Potensic Atom 2, DJI Mini 4 Pro, Mavic 4 Pro, Neo and Avata 2, plus a freestyle FPV drone, a racer and a tiny whoop.
- **Maps:** Training Valley, Dusk City, Red Canyon, Coral Island, Frost Peak, and two places built for FPV. **The Old Works** is an empty factory: fly through the hall, up inside a conveyor bridge, along the top of the silos and straight down a cooling tower. **The House** is made for the Tiny Whoop: ten furnished rooms, an attic and a garden, with open windows, stairs, a shelf you can fly through and a secret passage. The mini map shows the plan of the floor you are on.
- **Daily challenge and levels:** after the track of the day there is a smaller challenge, with rings, tricks or stars. Flying and medals earn XP, and levels unlock paint.
- **No rules or country rules:** fly anywhere, or pick the United States, United Kingdom, European Union, Canada, Australia or Japan. The height limit, no-fly zones, and distances from people and buildings all change.
- **Instant replay:** watch the last 3 to 60 seconds at any time, also after a crash. Choose the camera and speed, and save it as a video without playing it again. Saved replays and photos are sharp also where the game itself draws fewer pixels to stay smooth.
- **Workshop:** change motors, propellers and battery, add propeller guards, and tune speed, climb, acceleration, turning and flight time. Every part has a price in weight or flight time. A tuned drone wins no medals, so games use the factory setup unless you say otherwise.
- **Propeller guards:** they take a knock against a wall up to about 5 m/s, wear down, and break when you hit something harder. Without them the blades hit first.
- **Damage and repairs:** a crash breaks the parts that were hit, and you feel it in the air: vibration, drifting, less power, a cracked lens. After a crash in free flight you can fix the drone on the workbench: find the damage, bend arms straight, solder motors, screw on propellers, clean the camera, set the compass and test the motors.
- **Sensors and warnings:** satellites, radio signal, wind, light and obstacles are worked out from where the drone really is. Towers and canyon walls hide satellites and block the signal, so you get warnings like "Low GNSS: fly with caution", and the drone really drifts, loses its picture or flies home.
- **Sky:** clouds are solid things you can fly into, and their shadows move over the ground. Planes cross the sky, and in Training Valley some of them land at the airport and take off again. Stay out of their way.
- **Graphics:** the game looks at your device and picks one of four levels. While you fly it watches the frame rate and adjusts the picture, but it does not blame your device for a battery saver or a slow screen. You can also choose a level yourself.
- **Unbreakable:** bounce off things instead of crashing. No medals while it is on.
- **Battery drain:** a slider from off to 10 times real speed.
- **Optional training:** off by default. Turn it on before a flight for tasks and tips about obstacles.
- **Strikes:** break a rule and you have 6 seconds to fix it. Staying too long, or breaking the same rule three times, costs a strike. Three strikes and you restart.
- **Game over:** crashing, landing in water, running out of battery in the air, or hitting a person. When the battery runs out the motors stop and the drone falls, and the game over screen shows the last moment you could still have flown home.
- **Views:** first person (the drone's camera), second person (what the pilot sees, look down for the controller in your hands) or third person.
- **Motor lock:** hold both sticks down and inwards (left stick to the bottom right, right stick to the bottom left) for a second to unlock the motors before you take off.
- **Phones:** works held either way up. Small windows get their own layout. To turn the picture sideways on an upright phone, switch on Turn sideways under Settings, Display.
- **Without internet:** after the first visit the website keeps a copy of itself in the browser, so it opens on a train or a field too. Install it from the browser menu, or on an iPhone with Share, Add to Home Screen.
- **Dark mode:** light, dark or the same as your device.

## FPV tricks

- **The drone has weight.** Four motors need a moment to follow, the drone has to get turning and stop turning, propellers push less the faster it flies, and the battery sags when you punch the throttle. Sink into your own air and it shakes, as real ones do.
- **Assisted** levels itself and holds height. **Acro** is full manual. Set your turn rates with the same three numbers as "Actual" rates in Betaflight and watch the curve change. Camera angle and width of view are adjustable too.
- **Goggles display:** cell voltage, throttle, speed, height, horizon and warnings are drawn into the picture, the way FPV pilots see it. You can switch it off.
- **Turtle mode:** a small FPV drone survives light crashes. It tumbles, lies on its back, and you push the right stick to flip it over and fly on. Hard crashes still end the flight.
- One-button flips and rolls work in both. Press again near the end for a double. They score half of what the same trick scores by hand.
- The simulator recognises flips, rolls, 360 spins, power loops, split-S, Immelmann, inverted flight, and gaps through rings, arches, footbridges, the concrete building and the containers.
- Chain tricks within 4 seconds for up to 5 times the points.

## Controls

| Action | Keyboard | Xbox controller |
|---|---|---|
| Up, down, turn | W S A D | Left stick |
| Forward, back, sideways | Arrow keys | Right stick |
| Unlock the motors | Hold S, D, Down and Left | Both sticks down and inwards |
| Take off or land | T | A |
| Return to home | H | B |
| Camera down or up | Q E | Triggers |
| Slow, Normal, Sport | 1 2 3 | LB, RB |
| First, second or third person | V | Y |
| Look at the controller | L | Press the left stick |
| Camera ahead or down | C | Press the right stick |
| Flip or roll (FPV) | Shift + arrow key | D-pad |
| Assisted or Acro (FPV) | F | LB |
| Instant replay | P | D-pad left, RB with FPV |
| Restart | R | D-pad right, B with FPV |
| Zoom | | D-pad up and down |
| Photo or record | Space | X |
| Map size | M | View |
| Pause | Esc | Menu |

- **Console controllers:** Xbox, PlayStation and Switch, by cable or Bluetooth. They also work in every menu and on the workbench, and they shake when you hit something. If one disconnects in flight, the game pauses. Settings, Control lists the buttons with their own names.
- **RC transmitters:** radios with EdgeTX or OpenTX over USB (choose USB Joystick), and other radios that act as a joystick. The setup under Settings, Control learns the channels, reversed or not, and a switch to unlock the motors.
- **DJI remotes with a cable**, such as the RC-N1: in Chrome, Edge and the Windows program, under Settings, Control. Written from public descriptions of how they talk and not yet tried on a real one. Potensic remotes cannot be connected, because nobody has published how they talk.
- **Touch screens:** two on-screen sticks, 80 to 120 percent in size, a Take off button, and flip buttons for FPV drones.
- **Tilt:** steer by tilting the phone. Switch it on under Settings, Control.

The full screen button is on the home screen and at the left of the flight screen. iPhones do not allow it on web pages; there, open the page in Safari and choose Share, then Add to Home Screen.

## What is real and what is not

- Sport Mode limits, Beginner Mode, camera angles and return-to-home steps come from the Atom 2 manual. Weights, flight times and top speeds of the Potensic and DJI drones come from the makers. Some slower-mode speeds, acceleration, tilt and battery use in wind are estimates, and so is all FPV handling. The freestyle, racer and whoop drones are generic.
- Country rules are a teaching summary for a drone under 250 g, so real rules for the heavier drones are stricter. They were checked in December 2026. They are not legal advice. Sources are linked in `src/sim/rules.ts` and in the app.
- Distances to the airfield are shrunk to fit the map. "In sight" has no legal number, so the simulator uses 400 m.

## Code

- `src/sim`: flight, rules, strikes and the training area, with no graphics
- `src/render`: the 3D world and drones
- `src/ui`: the flight screen, menus and map
