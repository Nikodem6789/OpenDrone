# OpenDrone for Windows

The game as a normal Windows program, for Windows 10 and 11 (64 bit). It has its own window, starts from the desktop, and uses the fast graphics chip on laptops that have two.

- **With internet** it plays [the website](https://nikodem6789.github.io/OpenDrone/), so you always have the newest version. Meanwhile it downloads `offline.html`, the whole game in one file, if that has changed.
- **Without internet**, or when the website does not start within 12 seconds, it plays the downloaded copy. A copy also comes with the program, so it works offline from the first start.
- Settings, medals and the album are the same in both.
- **F11** or Alt + Enter switches full screen. Escape pauses the game.
- Xbox, PlayStation and Switch controllers and RC transmitters work when you plug them in. DJI remotes with a cable are under Settings, Control.
- On a touch screen the sticks appear as soon as you touch it.
- If the game stops by itself, the program starts it again and the game draws a little less. After the fourth stop within two minutes it asks you instead.

The installer has no paid certificate, so Windows shows "Windows protected your PC" the first time. Choose More info, then Run anyway. It installs only for you, without administrator rights, and you can remove it under Settings, Apps.

## Build it

```sh
npm ci && npm run build:single && cp dist-single/index.html windows/offline.html
cd windows && npm ci && npm run build
```

The installer is then in `windows/dist/`. This also works on Linux.

`OpenDrone.exe --check=folder` starts the game, flies for a few seconds without anyone touching it, and writes two pictures and `check.json` into that folder. `.github/workflows/windows.yml` does this on a real Windows computer after every change to this folder. `--offline` always plays the saved copy.
