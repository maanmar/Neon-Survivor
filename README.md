# Neon Survivor

A fast-paced top-down neon arcade survival shooter built for **Android** and **Web**, featuring custom cyberpunk sprites, downloaded CC0 sound effects, a seamless synthwave soundtrack loop, and automated APK builds via GitHub Actions.

## Features
- **Controls:** Touch/drag anywhere (floating virtual joystick) or `WASD` / Arrow keys on desktop. Auto-aims and fires automatically! Press `Space` / `Shift` or tap **NOVA** for an EMP shockwave blast.
- **4 Enemy Archetypes:** Swarm Drones, laser-telegraphed Interceptor Chargers, plasma-firing Hex Juggernauts, and the **Dreadnought Core** boss every 3 waves.
- **11 Roguelite Upgrades:** Multi-shot volleys, rapid fire, plasma damage, rail pierce, orbital guard blades, homing seeker missiles, crit capacitor, gravity magnet, thruster boost, EMP overdrive, and nano hull repair.
- **Tactical Pickups:** Medkit cells, Magnet Pulse vacuum, and Overcharge rapid-fire boost.
- **Assets:** Custom generated transparent PNG sprites, dark circuit arena background, square & round Android launcher icons (`mdpi`–`xxxhdpi`), 10 CC0 Kenney `.ogg` SFX, and an original 120 BPM dark synthwave loop (`synthwave_loop.wav`). See [ASSETS_CREDITS.md](ASSETS_CREDITS.md).

## Download the Android APK
Every push to `main` triggers **Build Neon Survivor APK** in GitHub Actions. Open the **Actions** tab, click the latest green run, and download **`NeonSurvivor-APK`**.

## Play on Web
Serve `app/src/main/assets/www/` with any static HTTP server (e.g., `python3 -m http.server 8080`) and open it in a browser.
