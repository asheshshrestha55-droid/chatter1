# Chatter Frontline

An original, fictional military-style third-person and first-person 3D shooter with two game menu modes:
- Frontline Assault: three sequential waves of AI opponents.
- Last Survivor: 12 AI opponents, a shrinking safe zone, and pickups.

Controls: mobile left joystick, drag the arena to look, dedicated Fire/Aim/Crouch/Jump/Reload controls and camera view toggle; desktop WASD or arrows, mouse drag or pointer lock, click or Space to fire, R to reload, Shift to sprint, J to jump, C to crouch, V to switch camera, Escape to pause. Health, armor, ammo, minimap, cover collision, reactive enemies, elimination score and local bests are included.

The earlier drone prototype remains in the repository but these new modes replace its entries in the Games picker. No real-world event, proprietary game maps or characters are reproduced. Assets are procedural, sound is synthesized, and the existing MIT-licensed Three.js r160 build is used. The game is offline-capable after static assets are cached, single-player only, and separate from Chatter's accounts, economy and public leaderboards.

Run `node scripts/frontline-smoke.mjs` at the repository root. This tests simulated movement, jump, actual Three.js raycast hits, elimination, reload, pause, progression, shrinking zone and restart with a stub renderer. A visual and physical-device test is still required, including touch, pointer lock, WebGL startup, performance, sound and Android/PWA packaging. Do not interpret this prototype as an online multiplayer battle royale or a finished photorealistic game.

## Advanced character model

The game uses an original Blender 4.x modeled soldier: anatomical head, articulated knee and elbow joints, helmet, face, armor vest, webbing, gloves, boots, backpack, and three uniform/skin variants. The exported shared indexed high detail geometry has 22,692 triangles and the distance LOD has 7,204 triangles; compact quantized buffers and shared material/geometry keep the asset below 450 KB. Both modes use the same visual character system. Collision uses a stable independent hull, with animated locomotion, recoil, flinch, and non-graphic fall/removal. First-person hands and sleeves use rounded geometry with a reload pose.

Regenerate the self-contained asset with Blender: `blender -b -P scripts/build_frontline_character.py -- public/games/frontline-character.js`. Run `node scripts/frontline-smoke.mjs` for game logic, model/LOD, and collision regression checks. Rendered Blender preview verified; physical mobile visual and FPS validation are still required. The model is stylized, not photorealistic or a motion-captured skinned rig.

## Third-person combat upgrade

Third-person over-the-shoulder view is the default, with the articulated player model, recoil, closer aiming camera, cover-aware camera clipping, and first-person fallback in tight spaces. V or the view button switches to first-person. C or Crouch lowers the player's line of sight and movement speed, allowing low cover to block enemy fire. Shot rays converge on the camera reticle from the player's eye so nearby cover still obstructs shots. Enemy hits emit bounded, brief stylized red particles (non-graphic), with an optional persistent Blood effects On/Off setting on the start/pause screen. The existing hit marker remains available when effects are off. Both modes share these mechanics. Smoke tests cover view switching, camera collision, crouch height, blood generation and suppression, and existing gameplay; visual WebGL/mobile testing is still needed.
