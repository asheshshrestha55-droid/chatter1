# Chatter RC · Jungle 4×4

Original Ridgeback expedition truck and closed-loop jungle track, built specifically for Chatter. The live game is public/games/chatter-rc.html. The Blender scene is assets/rc/ridgeback.blend (Blender 4.3.2); the scripts in tools/ rebuild the full and reduced-detail browser meshes. The actual game uses the packed, indexed model and animated wheels; the native Blender file also includes editable wheels for inspection.

From the repository root, regenerate the model with:

```sh
blender -b -t 2 -P tools/ridgeback_blender.py -- ridgeback.json assets/rc/ridgeback.blend
blender -b -t 2 -P tools/ridgeback_lod.py -- ridgeback_lod.json
python tools/ridgeback_pack.py
python tools/ridgeback_lod_pack.py
```

Replace the modelData and softwareModelData JSON literals in the HTML with the resulting packed files. The game uses WebGL when available and a lower-detail software perspective renderer otherwise. Keyboard: WASD/arrows, Space for a stunt, Shift for nitro, C for camera and P for pause. Touch controls are also included. All scenery and meshes are original procedural assets; the supplied references inform only the general environment and vehicle category.
