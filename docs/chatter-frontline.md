# Chatter Frontline

An original, fictional military-style first-person 3D shooter with two game menu modes:
- Frontline Assault: three sequential waves of AI opponents.
- Last Survivor: 12 AI opponents, a shrinking safe zone, and pickups.

Controls: mobile left joystick, drag the arena to look, dedicated Fire/Aim/Jump/Reload controls; desktop WASD or arrows, mouse drag or pointer lock, click or Space to fire, R to reload, Shift to sprint, J to jump, Escape to pause. Health, armor, ammo, minimap, cover collision, reactive enemies, elimination score and local bests are included.

The earlier drone prototype remains in the repository but these new modes replace its entries in the Games picker. No real-world event, proprietary game maps or characters are reproduced. Assets are procedural, sound is synthesized, and the existing MIT-licensed Three.js r160 build is used. The game is offline-capable after static assets are cached, single-player only, and separate from Chatter's accounts, economy and public leaderboards.

Run `node scripts/frontline-smoke.mjs` at the repository root. This tests simulated movement, jump, actual Three.js raycast hits, elimination, reload, pause, progression, shrinking zone and restart with a stub renderer. A visual and physical-device test is still required, including touch, pointer lock, WebGL startup, performance, sound and Android/PWA packaging. Do not interpret this prototype as an online multiplayer battle royale or a finished photorealistic game.
