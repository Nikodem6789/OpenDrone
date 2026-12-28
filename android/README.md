# OpenDrone for Android

A small app that plays [the website](https://nikodem6789.github.io/OpenDrone/) full screen and always in landscape. Android 10 or newer.

- **With internet** it opens the website, so you always have the newest version. Meanwhile it downloads `offline.html`, the whole game in one file, if that has changed.
- **Without internet**, or when the website does not start within 12 seconds, it plays the downloaded copy. A copy also comes with the app, so it works offline from the first start.
- Settings, medals and the album are shared between both, because the copy is served at the website's own address.
- Saving from the album puts photos in Pictures/OpenDrone and videos in Movies/OpenDrone.
- Besides touch and tilt you can fly with a console controller over Bluetooth or USB, or with an RC transmitter that acts as a USB joystick. The app reads them itself (`Pads.java`), because Android's web view often does not hand them to the page. The phone or the controller shakes when you hit something.
- If the game stops by itself, the app starts it again and the game draws a little less. After the fourth stop within two minutes it asks you instead.
- The game needs Android System WebView 101 or newer. Phones update it through the Play Store. With an older one the app says so.

## Build it

You need Java 17 and the Android SDK.

```sh
npm ci && npm run build:single
cd android && gradle assembleRelease
```

The app is then in `android/app/build/outputs/apk/release/`.

To sign it, put `keystore.properties` in this folder. It is ignored by git, and so are `.jks` files. Never commit either one.

```
storeFile=/path/to/opendrone-signing.jks
storePassword=...
keyAlias=opendrone
keyPassword=...
```

## Check it

```sh
gradle assembleDebug && node check.cjs app/build/outputs/apk/debug/app-debug.apk result
```

This plays the app on a running emulator the way a person would: with two thumbs on the screen, with a virtual Xbox controller and a virtual RC transmitter, without internet, from the background, and after a crash. It writes pictures and `check.json` into the folder `result`. `.github/workflows/android.yml` does this on Android 15 after every change to this folder, and makes sure that Android 10 with its old web view gets a clear message.

## Update it

Android only installs an update that is signed with the same key as the version already on the phone, and `versionCode` in `app/build.gradle` must go up each time. New versions of the game need no new APK.
