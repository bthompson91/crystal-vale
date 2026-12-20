# Shards of Sheol

Voxel-space browser FPS prototype. One scorched valley, one lava flow,
10 blood shards, 10 horned hell brutes guarding them, one per shard.

Built on the principles of
[monteslu/retro-3d-ridge](https://github.com/monteslu/retro-3d-ridge):
baked heightfield world, finite camera angles (yaw snapped to 128 steps),
locked 16-colour hell palette with ordered dithering (neon aqua jump
pads and colour-cycling shards are the scoped exception), and depth-buffer occlusion
for billboard sprites. No external assets, no build step. Optional shader
packs sit on top as a post layer, on by default (see Settings).
Sprites are hand-coded pixel maps in the source. The hell look is original
art, no borrowed game assets.

## Play

Open `index.html`, or play the GitHub Pages build.

- Desktop: WASD or arrows to move, mouse to look, click to fire,
  Space to jump (twice for double jump), Shift to dash, R to reload,
  F or V to melee, 1-7 to switch guns, Q/E or mouse wheel to cycle,
  M to mute.
- Touch: left stick to move, drag right side to look, FIRE, JUMP, DASH
  and WEAPON buttons.
- Controller (Bluetooth on phone, or desktop): left stick move, right
  stick look, RT fire, LT or B dash, A jump, X reload, Y or LB/RB
  cycle weapons, dpad cycle, Start settings, Back new valley. A or
  Start begins from the menu. Touch plates hide while a controller
  is active. Look sensitivity and deadzone are in Settings.
  Invert look is separate per input in Settings: right stick and
  touch drag default inverted, mouse defaults normal. Mouse
  sensitivity has its own slider, separate from stick.
- Stick and touch look pitch is limited to 10 degrees up or down
  and recentres to level fast as soon as you stop pushing up or
  down. Mouse look pitch is near-unlimited (85 degrees) and stays
  where you leave it. Rockets, plasma
  and Soul Cannon shots seek up or down to enemy height, so hills
  do not eat your shots. No sideways homing.
- Jumping goes higher and launches you forwards a little, even from
  a standstill. Strafe as you jump and the launch carries sideways
  too. Press jump again in midair to double jump, with its own
  launch. Holding jump does not fire the double; release and press
  again. Wide lava crossings are jumpable.
- Dash (Shift or the DASH button) bursts you in your move direction,
  or facing if standing still, on the ground or in the air. One
  charge, refreshing in 2.5 seconds; from shard 6 onwards double
  dash unlocks and you bank two charges, refilling one at a time
  every 2.5 seconds. The HUD bar shows one segment per charge and
  the touch button shows the banked count. You are briefly
  untouchable mid-dash. Tree trunks are solid:
  you bounce backwards off them, harder the faster you hit, and
  they block fireballs,
  so trees are cover.
- Wading through lava slows you down and burns 3 HP per second. Steep slopes slow or block you.
- Glory kills: a brute, elite or mini at 1 HP or under a quarter
  health slumps flashing for 3 seconds, defenceless. Get within
  about 3 metres (GLORY KILL prompt) and press fire, F/V, or the
  FIRE button to lunge in and finish it: brief hitstop, gore burst,
  half a second untouchable, counts toward the shard lock, and it
  drops a +12 health orb instead of the usual +6. Let the stagger
  expire and it recovers to 2 HP and cannot stagger again for
  5 seconds.
- Seven jump pads sit spread up the valley: neon aqua rings with
  glowing runes and a searchlight beam straight up into the sky,
  so you can spot one across the valley. The beam dims while the
  pad cools down. Step on one and it squashes, then launches you up about 7.6 units
  (over four times jump height, with a hang at the top) and
  forwards fast in your move
  direction, or facing if standing still. Air control and your
  double jump stay live, landing costs nothing, and the pad only
  rearms once you step off it. Brutes do not use them. Handy for
  snatching a shard at the top of its bob, or escaping a wave.
- Two pairs of hell gates portal you across the valley, facing and
  speed preserved, with a short cooldown. A fog-of-war minimap
  (Settings toggle, on by default) reveals terrain as you explore,
  marks pads, seen gates and the awake shard. Brutes show
  8-direction sprites, bones and rocks litter the valley, bats
  circle overhead and rats swarm mini brutes.
- Collect all 10 blood shards. Shards cycle through red, orange,
  yellow, green, blue, pink, purple, aqua, white and black, each
  shard offset from the others; a sleeping shard stays dim.
  An awake shard throws lightning straight up into the sky in
  bursts, jagged forks with a white-hot core in the shard's current
  colour, then pauses, so you can spot one across the valley and
  tell it apart from the steady aqua pad beams. Sleeping shards
  only spit a faint short spark. Up close a strike crackles.
  Shards float up and down on a 2.4
  second cycle, each out of phase with the others: grab one any time it is
  in reach, most of the cycle (it glows bright and shimmers), or
  jump to snatch it at the brief top of its arc. Taking a hit slows you 40% for 0.8
  seconds (a crit slows you 55% for 1.1 seconds); dashing clears
  the slow, so dash is the escape. Lava does not slow you further.
  Every shard escalates twice over.
  Collecting shard number n spawns n+1 fresh brutes in an arc
  between you and the next shard, so the 1st shard spawns 2, the
  6th spawns 7 and the 10th spawns 11 (65 spawned across a run,
  75 with the home 10). The arc tightens from 14-24m early to
  10-18m by shard 6. The remaining shards then sleep, dim, until
  you kill part of the wave: 1 kill after shard 1, rising to 5
  late. The arrow shows KILL n while they sleep. Only your kills
  count, infighting does not, and if nothing is left alive they
  wake on their own. Brutes are solid: you cannot run through
  one, you bounce backwards off the body (dashing in bounces you
  hard), and a jump clears a
  mini-brute but not a full brute. They
  materialise glowing for half a second, then hunt you. Each shard
  also scales every brute: HP 3 rising to 6 by shard 6, speed +4%
  per shard capped at +25%, throw cooldown -5% per shard capped
  at -30%, fireball speed +4% per shard capped at +35%. Brutes always aim at where you are when they throw,
  never where you will be, so keep strafing. From shard 2,
  about 1 in 4 spawned brutes is an elite: shield brutes block
  frontal shots (the shield turns at 1.6 rad/s and lags, drops
  during windup, and breaks after 6 blocked hits, so flank, dash
  behind, or shoot the windup), splitters burst into two mini-brutes
  on death, and mortar brutes lob arcing fireballs over tree cover
  onto a marked landing spot (splash 8, move off the marker). Shard brutes have a 25% chance of respawning about
  20 seconds after you kill them, and the roll repeats each death.
  Collecting a shard also gives a 5 second speed boost (x1.25 run
  speed, SPEED bar in the HUD, refreshes on the next shard, never
  stacks).
  A respawned brute rolls speed fresh from stock: 50% chance 25%
  slower (bulkier, darker), 10% chance 50% faster (leaner, ember
  trail), otherwise stock. Fire rate, windup and fireball speed
  scale with the same multiplier, so fast brutes throw faster
  fireballs more often and slow brutes lob lazy orbs.
  The 10 home brutes stay dead. Lightning has a 25% chance to
  spawn a mini-brute (half height, fast, melee only, hunts you)
  and a 15% chance to kill one instead, up to 6 minis alive. The arrow at the
  top of the HUD points toward the nearest remaining shard, with its
  distance in metres. Up is ahead, down is behind you.
- Every load is a new random valley: terrain, lava river, trees,
  shards, brutes and health vials all move. The seed shows on the
  menu. Add `?seed=1234` to the URL to replay that exact valley, or
  tap NEW VALLEY (or press N on the menu and end screens) for another
  one. Dying and retrying keeps the same valley.
- Health and ammo are scarce. Killing a brute drops a glowing orb
  worth +6 HP, gone after 20 seconds (splitters drop none, their
  minis do). Four health vials (+25 HP) sit in each valley and
  respawn 60 seconds after pickup. Each blood shard also heals
  +20 HP. Healing can overheal past 100, up to 200. Health drifts
  back to 100 at 6 HP per second either way: overheal trickles
  down to 100, and wounds regenerate up to 100 once you have gone
  4 seconds without taking damage (lava ticks reset that delay).
  Only a full 200 leaves pickups in place. The FOES counter beside
  KILLS in the HUD shows every living enemy, brutes, elites and
  minis, materialising spawns included.
- Guns spawn in randomly close to you (12-22m ring), higher tiers
  rarer: a weapon pickup every
  45-75 seconds (max 2 unclaimed, gone after 60s) plus a 50% chance
  on each shard. A second bone-white HUD pointer under the shard
  arrow points to the closest weapon or ammo pickup, labelled with
  the gun or ammo pool and distance. Weights: shotgun 34%, super shotgun 20%, chaingun
  20%, rocket launcher 12%, plasma rifle 9%, soul cannon 5%.
  Picking one up auto-switches to the best gun you own with ammo;
  a dry gun falls to the next best. Manual switching (1-7, Q/E,
  wheel, WEAPON button) sticks until the next pickup or dry gun.
  Ammo is shared Doom style: bullets feed pistol and chaingun
  (start with 120, pistol mag 8, reload 1.4s from the pool), shells
  feed both shotguns (super uses 2 per shot, 7 and 14 pellets),
  rockets splash 12 and hurt you point blank, cells feed plasma
  (1 per shot, 2 damage) and the soul cannon (40 per shot, slow
  charge, arcing damage to a whole pack, ignores shields).
  Random ammo pickups spawn close (10-20m ring) every 30-50 seconds (max 3, weighted
  bullets over shells over rockets over cells, biased to guns you
  own) and brutes drop ammo on kills. If every pool runs dry you
  fall back to fists (2 damage, short range) until ammo turns up,
  so a run can never dead-end.
- Brutes patrol near their shard, chase on sight or gunfire, and throw
  imp-style fireballs at mid range: claw glow windup, then a glowing
  orb for 9 damage with a 25% crit chance for 18 (CRIT toast,
  bigger flash). They aim at where you stand when they throw, so
  keep strafing. Fans of three and
  faster sniper shots mix in at long range (20% of throws past 18m,
  longer windup), up to four throwers at once, but every
  throw is telegraphed, nothing homes, and terrain blocks fireballs,
  so cover works. Up close they lunge instead. Lose them and they
  search your last known spot, then head home. Brutes infight:
  fireballs, mortar splash and lunges hurt other enemies too, and
  the victim turns on its attacker until one dies or you damage it
  (your damage steals aggro back). Infight kills give you no kill
  credit, but orbs and ammo still drop, so baiting crossfire pays.
  They path around
  slopes, trees and lava instead of getting stuck.
- The sky is a clear blood-orange gradient with light smoke. The
  valley sits dark, and periodic lightning flickers and lifts
  everything for a moment, thunder rumbling after. Always on, not a
  shader setting.
- Page zoom is locked: no pinch zoom, no double-tap zoom.
- Announcer voice reads the major banners (shard lock counts, shard
  wakes, double dash, glory kill, weapon spawns and pickups, win and
  death) pitched down half an octave with the octave-down voice
  blended under at 50% and a silly big reverb. Generated
  offline with Piper TTS, embedded in the page, mute-aware.
  The voice sits on its own loud bus and ducks music and SFX
  hard while it speaks, so it never gets lost in the mix.
- Settings (SETTINGS plate on the start and end screens, Esc, or P) has a
  Visual effects preset (None, Low, Medium, High; manual pack toggles
  switch it to Custom), seven shader checkboxes plus a Soundtrack
  toggle, all on by default, choices remembered on the device.
  The panel scrolls internally with sticky CLOSE buttons top and
  bottom, and tapping outside it closes it:
  Hell post FX (heat haze, glow, damage fringe, low-health vignette),
  Living sky and lava (smoke sky, flowing lava),
  Portal menu and win (portal backdrop, shard shockwave),
  Depth fog and god rays (distance fog from a depth texture, denser
  low in the lava basin, lightning lifts it, 12-tap sun streaks),
  Blood screen FX (procedural splatter on hits, harder on crits,
  decaying over seconds, low-health edge pulse, overheal glow),
  Film grain and grade (animated grain, slight barrel, contrast),
  Dash speed lines (radial streaks on dash and double jump),
  Halftone grid (ordered dot shading in sky and terrain; off gives
  solid bands), Double resolution (internal frame doubled each way,
  HUD scales with it, heavier on battery, off by default; every
  sprite asset also doubles with finer detail - bevelled outlines,
  rim light, texture and corner smoothing, not a plain upscale),
  and
  Soundtrack (adaptive score, below). Each pack toggles on its own;
  HUD and crosshair stay crisp on the overlay.
  Opening settings pauses the game. With all three off the game is the
  plain 2D canvas version. If WebGL2
  is unavailable or a shader fails to compile, the game falls back to
  plain canvas and the checkboxes disable with a note. HUD and menu
  text always draw on a crisp overlay above the shader pass.
  Shaders are original compact GLSL written for this game, in the
  spirit of gokayfem/glsl-studies (MIT).
- The view adapts to the screen: tall phone, square, widescreen and
  ultrawide all fill the display with no letterbox bars. Rotating or
  resizing mid-run keeps your health, shards, kills and timer.

## Tech

- Single self-contained `index.html`, software renderer CSS-upscaled
  with `image-rendering: pixelated`.
- Internal resolution follows the window aspect at a fixed pixel
  budget (about 57,600 pixels, capped at 64,000), so frame cost stays
  flat: 163x353 on a 9:19.5 phone, 180x320 at 9:16, 240x240 square,
  320x180 at 16:9, 370x156 at 21:9, 453x127 at 32:9.
- Horizontal FOV follows aspect too, about 61 degrees tall, 75 at
  16:9, 103 at 32:9, so portrait is not a tunnel and ultrawide does
  not fisheye. HUD, menu and gun scale with the frame.
- Procedural 256x256 heightfield + colour map baked at load from the
  valley seed. Shard, brute and health placement uses spread bands
  with flattened dry pads, minimum separations, and a rebuilt A*
  pathfinding cost grid per seed, so every valley is winnable.
- Comanche-style voxel terrain, front to back per column. Billboard
  sprites depth-test against perpendicular terrain distance, use
  precomputed mip levels when distant, and dither out before the far
  cull, so items do not flicker or pop in and out of view.
- Animated lava, floating embers, and a WebAudio soundtrack made of
  real sampled stems rendered offline (GeneralUser GS sampled
  distortion guitar, pick bass, strings, choir,
  concert choir, tubular bells and synthesized gongs prominent
  in quiet sections, no harps, amp and room processing baked in;
  drums are supplied kick, metal snare, open hat, monster snare
  and metal hit samples only, no MIDI kit or MIDI hats anywhere,
  parallel compressed with big room, kick and snare pushed up,
kick on chug accents;
  supplied tom loop conformed from 72 BPM plays only in quiet
  sections, supplied grinder loop conformed from its true
  129.76 BPM, bar-sliced to the grid, comes in only in heavy
  sections; all stems start at one scheduled time so they
  stay sample-aligned),
  embedded in the file as loops crossfaded by intensity, riff
  stem 8 bars alternating pick bass and slap bass sections,
  both distorted, melody with light distortion and slow phaser.
  Layered sound effects stay procedural. Original composition. The score adapts: quiet running gets a sparse
  drop A drone, heartbeat kick, distant metal and quiet delay plucks;
  combat is a distorted guitar/bass chug riff in drop A, rhythm
  guitar dropped an octave onto the 55 Hz root with bass tucked under,
  open-string hits grouped 1-2-1-3-1-1 with rests between groups,
  palm-muted double-tracked with chromatic accents at 118 BPM,
open hi-hat on every quarter beat, hella distorted parallel blend. Kick hits exactly
  on chug group accents, snare sits alone on beats 2 and 4 with no
  riff or kick on those steps, every fourth bar turns around
  with a chromatic walk and tom fill, and a sustained melodic loop
  enters and leaves every 8 bars. Plucks and metal leave
  once combat starts. Intensity follows alert brutes, fireballs
  in flight, recent damage and low health, crossfading over bars.
  Menu is a low drone; win and death have stingers. M mutes
  everything, the Soundtrack checkbox turns music off only. Enemy
  sounds pan and fade hard with distance (silent past 48 units),
  so far fights stay quiet on a phone speaker. A master limiter
  and a lower SFX bus keep stacked sounds in check.

## Check

```sh
node scripts/check.mjs
```

Syntax check, headless harness (boot, move, fire, reload, kill, collect,
win, death, zoom-lock and palette assertions, plus aspect/FOV/layout
checks from 9:19.5 to 32:9, resize state survival, and billboard
flicker regressions), and rendered
frames in `screenshots/`, including tall and ultrawide views.

Latest: shard lightning bursts skyward in the shard's cycle colour,
neon aqua jump pads with searchlight beams, colour-cycling shards.
Before that: glory kills and jump pads, seven seeded launch rings
per valley. Before
that: balance pack, floating timing shards, hit-slow, intercept
spawns, shard kill-lock, bounce off brutes and trees. Before that:
touch buttons and joystick drawn as pixel plates in the HUD
buffer, same pixel font and stepped edges as the HUD, DOM buttons are
transparent hit areas. Before that: weapons and ammo spawn close to
the player with a second pointer to the nearest pickup. Before that:
soundtrack rework, drop A distorted chug riff grouped
1-2-1-3-1-1 in combat, plucks only in quiet moments, weapon label
readability fix. Before that: FOES enemy counter beside KILLS, health regenerates 6 HP/s under 100 after 2s without damage (same rate overheal decays), double dash unlocks at shard 6 with two banked charges refilling sequentially. Before that: four new shader packs (depth fog and god rays, blood screen, film grain, dash speed lines). Before that: renamed Shards of Sheol; adaptive procedural soundtrack and layered SFX overhaul; FX button beside the timer. Before that: 10 shards, per-shard escalation, elite brutes, scarce health and ammo, crit fireballs.
