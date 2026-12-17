# Crystal Vale

Voxel-space browser FPS prototype. One scorched valley, one lava flow,
7 blood shards, horned hell brutes guarding them.

Built on the principles of
[monteslu/retro-3d-ridge](https://github.com/monteslu/retro-3d-ridge):
baked heightfield world, finite camera angles (yaw snapped to 128 steps),
locked 16-colour palette with ordered dithering, and depth-buffer occlusion
for billboard sprites. No WebGL, no external assets, no build step.
Sprites are hand-coded pixel maps in the source. The hell look is original
art, no borrowed game assets.

## Play

Open `index.html`, or play the GitHub Pages build.

- Desktop: WASD or arrows to move, mouse to look, click to fire,
  Space to jump, R to reload, M to mute.
- Touch: left stick to move, drag right side to look, FIRE and JUMP buttons.
- Wading through lava slows you down. Steep slopes slow or block you.
- Collect all 7 blood shards. Brutes take 3 hits and hit back up close.
- Page zoom is locked: no pinch zoom, no double-tap zoom.

## Tech

- Single self-contained `index.html` (320x180 software renderer,
  CSS-upscaled with `image-rendering: pixelated`).
- Procedural 256x256 heightfield + colour map baked at load from a fixed seed.
- Comanche-style voxel terrain, front to back per column.
- Animated lava, floating embers, procedural WebAudio bleeps, no audio files.

## Check

```sh
node scripts/check.mjs
```

Syntax check, headless harness (boot, move, fire, reload, kill, collect,
win, death, zoom-lock and palette assertions), and rendered frames at
`screenshots/frame-hell.png` and `screenshots/frame-hell-menu.png`.
