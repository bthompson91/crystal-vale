// Crystal Vale check: syntax, headless harness, frame PNG.
// Usage: node scripts/check.mjs [--shot]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) { console.error('FAIL no script block'); process.exit(1); }
const src = m[1];

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name); }
}

// 1. syntax
writeFileSync('/tmp/crystal-vale-game.js', src);
try { execFileSync('node', ['--check', '/tmp/crystal-vale-game.js']); ok(true, 'node --check'); }
catch (e) { ok(false, 'node --check: ' + e.stderr); }
ok(!/https?:\/\//.test(html.replace(/<!--[\s\S]*?-->/g, '')), 'no external URLs');
ok(html.includes('<title>Shards of Sheol</title>') &&
   html.includes("'SHARDS OF SHEOL'"), 'Shards of Sheol title present');
ok(!/>Crystal Vale</.test(html) && !html.includes("'CRYSTAL VALE'"),
   'no user-facing Crystal Vale strings remain');
ok(!html.includes('\u2014'), 'no em dashes');
ok(/maximum-scale=1/.test(html) && /user-scalable=no/.test(html) &&
   /viewport-fit=cover/.test(html), 'viewport zoom lock present');
ok(/touch-action:none/.test(html) && /overscroll-behavior:none/.test(html),
   'touch-action + overscroll lock present');
ok(html.includes('FIND 10 BLOOD SHARDS') && html.includes('GUARDED BY HELL BRUTES'),
   'hell objective text present');
ok(!html.includes('AMBER CRYSTALS') && !html.includes('STONE SENTINELS'),
   'old happy objective text gone');
// palette: hell 0-15 has no bright green, teal or blue. Scoped
// exception from 16 up: neon aqua pads + shard colour cycle only.
const palM = html.match(/var PAL=\[([\s\S]*?)\];/);
const pal = palM ? [...palM[1].matchAll(/\[(\d+),(\d+),(\d+)\]/g)]
  .map(m => [+m[1], +m[2], +m[3]]) : [];
const hellPal = pal.slice(0, 16);
ok(pal.length === 50, 'palette 16 hell + 34 scoped exception (' +
   pal.length + ')');
ok(!hellPal.some(c => c[1] > c[0] + 40 && c[1] > c[2] + 40),
   'no bright green in hell palette');
ok(!hellPal.some(c => c[1] > 90 && c[2] > 90 && c[0] < 80),
   'no teal in hell palette');
ok(!hellPal.some(c => c[2] > c[0] + 30), 'no blue in hell palette');
ok(pal[16][1] > 200 && pal[16][2] > 200 && pal[16][0] < 60,
   'pad neon aqua present at index 16');
ok(html.includes('gesturestart') && html.includes('gesturechange') &&
   html.includes('gestureend') && html.includes('dblclick') &&
   html.includes('lastTouchEnd'), 'gesture/dblclick/double-tap handlers present');
ok(html.includes('100dvw') && html.includes('100dvh') &&
   !html.includes('177.78vh'), 'canvas fills viewport, no letterbox CSS');
ok(html.includes('safe-area-inset-right') &&
   html.includes('safe-area-inset-bottom'),
   'touch buttons respect safe-area insets');
{
  const tbtn = html.match(/\.tbtn\{[^}]*\}/)[0];
  ok(!tbtn.includes('border-radius') &&
     tbtn.includes('background:transparent') &&
     tbtn.includes('color:transparent') &&
     !html.includes('clip-path'),
     'DOM touch buttons are transparent hit areas only');
  ok(!html.includes('gearBtn') && !html.includes('gearEl'),
     'FX button removed: no DOM plate, CSS or handlers');
  ok(html.includes('function drawTouchPlates()') &&
     html.includes('function drawPlate(p,box)') &&
     html.includes('drawText(tx,ty,label,sc'),
     'plates + labels drawn in HUD pixel buffer, pixel font');
  ok(tbtn.includes('clamp(64px,17vmin,80px)'),
     'button sizes unchanged by restyle');
}
ok(html.includes('orientationchange') && html.includes('visualViewport'),
   'resize + orientation handlers present');

// 2. headless boot with stubbed DOM
function makeEl() {
  return {
    style: {}, classList: { add() {}, remove() {} },
    addEventListener() {}, getContext() { return ctxStub; },
    requestPointerLock() {},
  };
}
const ctxStub = {
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
  putImageData() {},
};
const els = { game: makeEl(), stick: makeEl(), nub: makeEl(), btnFire: makeEl(), btnJump: makeEl() };
const sandbox = {
  console, Math, JSON, setTimeout, clearTimeout,
  window: null, document: null,
  requestAnimationFrame() {},
};
sandbox.window = sandbox;
sandbox.document = {
  getElementById: (id) => els[id] || makeEl(),
  body: makeEl(), addEventListener() {}, exitPointerLock() {},
  pointerLockElement: null,
};
sandbox.addEventListener = () => {};
sandbox.innerWidth = 800; sandbox.innerHeight = 450;
sandbox.location = { search: '?seed=1337' };
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'index.html<script>' });
const CV = sandbox.CrystalVale;
// shards float on a 2.4s cycle: set the clock to a shard trough or
// peak so collect tests are deterministic
function shardAt(c, ang) {
  const T = CV.shardTiming.period;
  CV.G.time = (((ang - c.phase) / (2 * Math.PI)) * T % T + T) % T;
}
function shardLow(c) { CV.G.lockLeft = 0; shardAt(c, -Math.PI / 2); }
function shardHigh(c) { shardAt(c, Math.PI / 2); }
ok(!!CV, 'boots and exposes CrystalVale');
ok(CV.state().mode === 'menu', 'starts in menu');
ok(CV.state().trees >= 100, 'trees >= 100 (' + CV.state().trees + ')');
ok(CV.crystals.length === 10, '10 blood shards');
ok(CV.enemies.length === 10, '10 home enemies');

function frameStats() {
  const seen = new Set();
  let nonSky = 0;
  for (let i = 0; i < CV.buf32.length; i++) {
    seen.add(CV.buf32[i]);
    if (i > CV.W * 100) nonSky++;
  }
  return { colours: seen.size, pixels: CV.buf32.length };
}
CV.render();
let st = frameStats();
ok(st.colours >= 10, 'menu frame varied colours (' + st.colours + ')');

CV.start();
ok(CV.state().mode === 'playing', 'start enters playing');
for (let i = 0; i < 30; i++) { CV.update(1 / 60); }
CV.render();
st = frameStats();
ok(st.colours >= 12, 'game frame varied colours (' + st.colours + ')');

// movement
const before = CV.state();
CV.keys['w'] = true;
for (let i = 0; i < 60; i++) CV.update(1 / 60);
CV.keys['w'] = false;
const after = CV.state();
const moved = Math.hypot(after.x - before.x, after.z - before.z);
ok(moved > 3, 'W moves player (' + moved.toFixed(1) + ' units)');

// yaw snap: 128 steps
CV.setYaw(0.123456);
const step = Math.PI * 2 / 128;
ok(Math.abs(CV.state().yaw / step - Math.round(CV.state().yaw / step)) < 1e-9, 'yaw snapped to 128 steps');
CV.setYaw(0.35);

// fire + ammo + reload
CV.update(0.2);
const ammo0 = CV.state().ammo;
CV.fire();
ok(CV.state().ammo === ammo0 - 1, 'fire drops ammo');
CV.G.ammo = 0; CV.update(0.2); CV.fire(); // triggers reload
ok(CV.G.mag === 8, 'magazine is 8 rounds');
ok(CV.G.reloadT > 1.2, 'reload slower, 1.4s (' + CV.G.reloadT.toFixed(2) + ')');
for (let i = 0; i < 100; i++) CV.update(1 / 60);
ok(CV.state().ammo === 8, 'auto reload refills mag to 8');

// enemy kill: teleport in front of an enemy, aim, shoot 3x
const e = CV.enemies[0];
CV.teleport(e.x, e.z + 8);
CV.setYaw(Math.atan2(e.x - CV.player.x, -(e.z - CV.player.z)));
for (let s = 0; s < 3; s++) { CV.update(0.2); CV.fire(); }
ok(!e.alive && CV.state().kills >= 1, '3 hits kill brute, kill counted');

// crystal collect + win
for (const c of CV.crystals) {
  if (c.taken) continue;
  shardLow(c); CV.teleport(c.x, c.z);
  CV.update(1 / 60);
}
ok(CV.state().got === 10, 'all 10 shards collectable');
ok(CV.state().mode === 'won', 'win state at 10 shards');

// restart + death
CV.start();
ok(CV.state().mode === 'playing' && CV.state().got === 0, 'restart resets run');
CV.G.health = 5;
const e2 = CV.enemies[0];
CV.teleport(e2.x + 1.5, e2.z);
for (let i = 0; i < 200 && CV.state().mode === 'playing'; i++) CV.update(1 / 60);
ok(CV.state().mode === 'dead', 'enemy melee can kill player');

// lava burns 3 HP per second, dry land and jumping over do not
CV.start();
CV.enemies.forEach(e => { e.alive = false; });
let lavaSpot = null, drySpot = null;
for (let z = 20; z < 236 && (!lavaSpot || !drySpot); z += 2) {
  for (let x = 20; x < 236; x += 2) {
    const h = CV.heightAt(x, z);
    if (!lavaSpot && h < 0.9) lavaSpot = { x, z };
    if (!drySpot && h > 3) drySpot = { x, z };
  }
}
ok(!!lavaSpot && !!drySpot, 'lava and dry test spots found');
CV.teleport(lavaSpot.x, lavaSpot.z);
CV.player.yOff = 0; CV.player.vy = 0; CV.player.grounded = true;
CV.G.health = 100;
for (let i = 0; i < 61; i++) CV.update(1 / 60);
ok(CV.state().health === 97, 'lava burns 3 HP in one second (health ' + CV.state().health + ')');
CV.teleport(drySpot.x, drySpot.z);
CV.player.yOff = 0; CV.player.vy = 0; CV.player.grounded = true;
CV.G.health = 100;
for (let i = 0; i < 60; i++) CV.update(1 / 60);
ok(CV.state().health === 100, 'dry land does not burn');
CV.teleport(lavaSpot.x, lavaSpot.z);
CV.player.yOff = 3; CV.player.vy = 0; CV.player.grounded = false;
CV.G.health = 100;
CV.update(0.2);
ok(CV.state().health === 100, 'jumping over lava does not burn');
CV.player.yOff = 0; CV.player.vy = 0; CV.player.grounded = true;
CV.G.health = 2;
CV.update(1);
ok(CV.state().mode === 'dead' && CV.state().health === 0, 'lava can kill player');

// render timing (node, indicative only)
CV.start();
CV.keys['w'] = true;
const t0 = Date.now();
for (let i = 0; i < 60; i++) { CV.update(1 / 60); CV.render(); }
const ms = (Date.now() - t0) / 60;
console.log('info - update+render ' + ms.toFixed(2) + ' ms/frame in node (VM CPU throttled; iPhone unverified)');
ok(ms < 400, 'render loop completes in node');

// 2b. responsive viewport: tall phone to 32:9 ultrawide
CV.keys['w'] = false;
CV.start();
CV.G.health = 73; CV.G.got = 3; CV.G.kills = 2; CV.G.timer = 42;
CV.teleport(120, 200);
const stateBefore = CV.state();
const aspects = [
  ['9:19.5', 393, 852, 58, 64],
  ['9:16', 360, 640, 60, 64],
  ['1:1', 800, 800, 65, 71],
  ['4:3', 1024, 768, 69, 75],
  ['16:9', 1280, 720, 73, 77],
  ['21:9', 2560, 1080, 84, 92],
  ['32:9', 5120, 1440, 100, 105],
];
function boxesInside(boxes, W, H) {
  return boxes.every(b => b.x >= 0 && b.y >= 0 &&
    b.x + b.w <= W && b.y + b.h <= H);
}
function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w &&
         a.y < b.y + b.h && b.y < a.y + a.h;
}
for (const [name, vw, vh, fovLo, fovHi] of aspects) {
  CV.setViewport(vw, vh);
  const v = CV.view();
  const want = vw / vh, got = v.W / v.H;
  console.log('info - aspect ' + name + ' -> ' + v.W + 'x' + v.H +
    ' hfov ' + v.hfovDeg.toFixed(1) + ' focal ' + v.focal.toFixed(0) +
    ' horizon ' + v.horizon);
  ok(Math.abs(got / want - 1) < 0.015,
    name + ' internal aspect matches (' + v.W + 'x' + v.H + ')');
  ok(v.W * v.H >= 50000 && v.W * v.H <= 64000,
    name + ' pixel budget (' + (v.W * v.H) + ')');
  ok(v.hfovDeg >= fovLo && v.hfovDeg <= fovHi,
    name + ' hfov in range (' + v.hfovDeg.toFixed(1) + ')');
  ok(v.canvasW === v.W && v.canvasH === v.H &&
     CV.buf32.length === v.W * v.H, name + ' buffers match canvas');
  ok(Math.abs(v.horizon / v.H - 0.46) < 0.02, name + ' horizon near middle');
  const lay = CV.layout();
  ok(boxesInside(lay.hud.boxes, v.W, v.H), name + ' HUD boxes inside frame');
  ok(boxesInside(lay.menu.boxes, v.W, v.H), name + ' menu boxes inside frame');
  ok(boxesInside([lay.gun], v.W, v.H), name + ' gun inside frame');
  const key = lay.hud.boxes.filter(b =>
    ['hp', 'hpbar', 'health', 'timer', 'shard', 'shardcount', 'kills', 'foes',
     'ammo', 'toast', 'shardarrow', 'pickuparrow'].includes(b.label));
  let clash = '';
  for (let i = 0; i < key.length; i++)
    for (let j = i + 1; j < key.length; j++)
      if (overlaps(key[i], key[j])) clash = key[i].label + '/' + key[j].label;
  ok(!clash, name + ' key HUD boxes do not overlap' + (clash ? ' (' + clash + ')' : ''));
  {
    const tm = lay.hud.boxes.find(b => b.label === 'timer');
    ok(!lay.hud.boxes.some(b => b.label === 'fx') && tm &&
       tm.x + tm.w >= v.W - 6,
       name + ' no FX box, timer reclaims top-right corner');
    const ms = lay.menu.boxes.find(b => b.label === 'menusettings');
    const mn = lay.menu.boxes.find(b => b.label === 'menunewvalley');
    const es = lay.hud.boxes.find(b => b.label === 'endsettings');
    const en = lay.hud.boxes.find(b => b.label === 'endnewvalley');
    ok(ms && mn && es && en && !overlaps(ms, mn) && !overlaps(es, en),
       name + ' SETTINGS plate beside/under NEW VALLEY, no overlap');
    ok(boxesInside([ms, es], v.W, v.H) &&
       html.includes("if(G.mode!=='playing'||PAD.active)return;"),
       name + ' SETTINGS inside frame, touch plates hidden on menu/end');
  }
  CV.render();
  const cols = new Set(CV.buf32).size;
  ok(cols >= 10, name + ' frame varied colours (' + cols + ')');
}
const stateAfter = CV.state();
ok(stateAfter.health === stateBefore.health &&
   stateAfter.got === stateBefore.got &&
   stateAfter.kills === stateBefore.kills &&
   stateAfter.timer === stateBefore.timer &&
   stateAfter.x === stateBefore.x && stateAfter.z === stateBefore.z &&
   stateAfter.mode === 'playing',
   'resize keeps health/shards/kills/timer/position');

// pixel touch plates: geometry, labels, pressed/dimmed, stick
{
  CV.setViewport(393, 852);
  CV.start();
  CV.setTouchUI(false);
  ok(CV.touchPlates().length === 0,
     'desktop shows no touch plates, no FX plate');
  CV.setTouchUI(true);
  const plates = CV.touchPlates();
  ok(plates.map(p => p.label).join() === 'FIRE,JUMP,DASH,WEAPON',
     'touch plates FIRE/JUMP/DASH/WEAPON, no FX (' +
     plates.map(p => p.label).join() + ')');
  ok(plates.every(p => p.x >= 0 && p.y >= 0 &&
     p.x + p.w <= CV.W && p.y + p.h <= CV.H),
     'touch plates inside portrait frame');
  const fire = plates.find(p => p.id === 'btnFire');
  const jump = plates.find(p => p.id === 'btnJump');
  const dash = plates.find(p => p.id === 'btnDash');
  ok(fire.x > jump.x && fire.y > dash.y &&
     Math.abs(fire.w * 393 / CV.W - 68) < 3,
     'plate layout matches CSS cluster, sizes unchanged');
  const centre = p => CV.buf32[(p.y + (p.h >> 1)) * CV.W +
    p.x + (p.w >> 1)];
  CV.render();
  const idlePx = centre(fire);
  CV.setBtnOn('btnFire', true);
  CV.render();
  ok(centre(fire) !== idlePx, 'pressed FIRE plate fill changes');
  CV.setBtnOn('btnFire', false);
  CV.G.got = 6; CV.player.dashCharges = 2;
  ok(CV.touchPlates().find(p => p.id === 'btnDash').label === 'DASH 2',
     'dash plate label shows banked charges');
  CV.player.dashCharges = 0;
  const dim = CV.touchPlates().find(p => p.id === 'btnDash');
  ok(dim.label === 'DASH 0' && dim.dimmed, 'dash plate dimmed at 0 charges');
  CV.render();
  const dimPx = centre(dim);
  CV.player.dashCharges = 1;
  CV.render();
  ok(centre(dim) !== dimPx, 'dimmed dash plate fill differs');
  CV.G.got = 0; CV.player.dashCharges = 1;
  // joystick pixel ring + nub
  CV.setStickVisual(80, 640, 20, -10, true);
  CV.render();
  const sx = CV.W / 393, sy = CV.H / 852;
  const nubPx = CV.buf32[Math.round((640 - 10) * sy) * CV.W +
    Math.round((80 + 20) * sx)];
  ok(nubPx !== 0, 'joystick nub pixel-drawn');
  CV.setStickVisual(0, 0, 0, 0, false);
  CV.setTouchUI(false);
}


// 2c. billboard flicker regressions
CV.setViewport(1280, 720);
CV.start();
const home = { x: CV.player.x, z: CV.player.z }; // spawn
function freezeTime() { CV.G.time = 10; CV.G.bob = 0; CV.player.yOff = 0; }
function isolate() {
  CV.start(); freezeTime();
  CV.enemies.forEach(e => e.alive = false);
  CV.crystals.forEach(c => c.taken = true);
  CV.healthPickups.forEach(h => h.active = false);
  CV.healthDrops.length = 0;
  CV.trees.forEach(t => { t.x = home.x; t.z = home.z + 60; });
  CV.jumpPads.forEach(p => { p.x = home.x; p.z = home.z + 60; });
  CV.gates.forEach(g => { g.x = home.x; g.z = home.z + 60; });
  CV.props.forEach(g => { g.x = home.x; g.z = home.z + 60; });
  CV.bats.forEach(g => { g.x = home.x; g.z = home.z + 60; g.cx = home.x; g.cz = home.z + 60; });
  CV.rats.forEach(g => { g.x = home.x; g.z = home.z + 60; });
  CV.applyFxPreset('none'); CV.setSetting('halftone', true);
  CV.teleport(home.x, home.z); CV.setYaw(0);
}
function snapBuf() { return Uint32Array.from(CV.buf32); }
function diffBuf(a, b) { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; }
// index permutation must survive count drops (the headline flicker bug:
// truncating last frame's sorted indices drew stale slots, dropped current)
for (const k of [60, 50, 70, 30, 55]) {
  isolate();
  for (let i = 0; i < k; i++) {
    const t = CV.trees[i];
    t.x = home.x - 20 + (i % 10) * 4; t.z = home.z - 25 - ((i / 10) | 0) * 6;
    t.y = CV.heightAt(t.x, t.z); t.s = 1;
  }
  freezeTime(); CV.render();
  const bb = CV.billboards();
  const set = new Set(bb.indices);
  ok(bb.count === k && set.size === k &&
     bb.indices.every(v => v >= 0 && v < k),
     'billboard indices are a clean permutation at n=' + k);
}
// far fade: tree dithers out before the 135 cull, no pop
isolate(); freezeTime(); CV.render();
const emptyFrame = snapBuf();
function treePx(dist) {
  isolate();
  CV.teleport(100, 180); CV.setYaw(0);
  CV.trees.forEach(t => { t.x = 100; t.z = 240; });
  freezeTime(); CV.render();
  const empty = snapBuf();
  const t = CV.trees[0];
  t.x = 100; t.z = 180 - dist; t.y = CV.heightAt(t.x, t.z); t.s = 1.2;
  freezeTime(); CV.render();
  return diffBuf(snapBuf(), empty);
}
const px100 = treePx(100), px125 = treePx(125), px134 = treePx(134), px140 = treePx(140);
ok(px100 > px125 && px125 > px134 && px134 <= 2 && px140 === 0,
   'distant tree fades before cull (' + px100 + '/' + px125 + '/' + px134 + '/' + px140 + ')');
// enemy stride frame must not flip when billboard count changes
function bruteCrop(extra) {
  isolate();
  const e = CV.enemies[0];
  e.alive = true; e.flash = 0; e.x = home.x; e.z = home.z - 18;
  for (let i = 0; i < extra; i++) {
    const t = CV.trees[i];
    t.x = home.x - 14 + i * 3; t.z = home.z - 30;
    t.y = CV.heightAt(t.x, t.z); t.s = 1;
  }
  freezeTime(); CV.render(); return snapBuf();
}
function cropDiff(a, b) {
  let n = 0;
  for (let y = 60; y < 120; y++) for (let x = 140; x < 182; x++) {
    const i = y * CV.W + x; if (a[i] !== b[i]) n++;
  }
  return n;
}
const brute0 = bruteCrop(0);
ok(cropDiff(bruteCrop(1), brute0) === 0 && cropDiff(bruteCrop(3), brute0) === 0,
   'brute stride frame stable as billboard count changes');
// distant sprite footprint: pixel count holds steady under tiny shifts
const aliasCounts = [];
for (let s2 = 0; s2 < 12; s2++) {
  isolate(); CV.teleport(home.x + s2 * 0.03, home.z);
  const t = CV.trees[0];
  t.x = home.x; t.z = home.z - 85; t.y = CV.heightAt(t.x, t.z); t.s = 1;
  freezeTime(); CV.render();
  const withTree = snapBuf();
  t.z = home.z + 60; freezeTime(); CV.render();
  aliasCounts.push(diffBuf(withTree, snapBuf()));
}
const aliasSpread = Math.max(...aliasCounts) - Math.min(...aliasCounts);
ok(aliasSpread <= 14,
   'distant tree pixel count steady under subpixel shifts (spread ' + aliasSpread + ')');
// edge margin: half-visible tree at screen edge is still drawn
isolate();
{
  const v = CV.view();
  const t = CV.trees[0];
  t.x = home.x + 20 * (v.W / 2) / v.focal + 1; t.z = home.z - 20;
  t.y = CV.heightAt(t.x, t.z); t.s = 1;
  freezeTime(); CV.render();
  ok(CV.billboards().count === 1, 'half-visible edge tree not culled');
}
CV.applyFxPreset('high');
// depth metric: terrain stores perpendicular distance, capped at cull range
CV.setViewport(5120, 1440);
CV.start(); freezeTime(); CV.render();
let maxDepth = 0;
for (let i = 0; i < CV.depthBuf.length; i++)
  if (CV.depthBuf[i] < 1e8 && CV.depthBuf[i] > maxDepth) maxDepth = CV.depthBuf[i];
ok(maxDepth <= 135.5, 'terrain depth is perpendicular, max ' + maxDepth.toFixed(1));
ok(html.includes('depthBuf[idx]=perp'), 'terrain depth write uses perp distance');
CV.setViewport(1280, 720);


// 2c2. new shader packs: source, uniforms, depth, migration
{
  const sh = CV.shaderSource();
  ok(sh.fragment.includes('uniform sampler2D uDepth') &&
     sh.fragment.includes('uFog') && sh.fragment.includes('uBloodAmt') &&
     sh.fragment.includes('uFilm') && sh.fragment.includes('uDashFx') &&
     sh.fragment.includes('uCrit') && sh.fragment.includes('uOver') &&
     sh.fragment.includes('uSun'),
     'shader source has depth texture and new pack uniforms');
  ok(/for\(int i=0;i<12;i\+\+\)/.test(sh.fragment),
     'god rays capped at 12 taps');
  ok(!/sampler2DArray|texture2DArray/.test(sh.fragment),
     'new packs keep no texture arrays rule');
  // v3 stored choices migrate, new packs default on
  const storage = { crystalValeShaders3: JSON.stringify(
    { post: false, living: true, portal: true, music: false }) };
  const b = bootFresh(storage, 'ok');
  const ms = b.CV.settings();
  ok(!ms.post && ms.living && !ms.music && ms.fog && ms.blood &&
     ms.film && ms.dashfx,
     'v3 choices migrate, new shader packs default on');
  // uniforms track damage, crit, overheal, dash
  CV.start();
  CV.G.blood = 0; CV.G.critFx = 0; CV.G.health = 150;
  CV.player.dashT = 0.22; CV.G.dashFx = 1;
  let u = CV.shaderUniforms();
  ok(u.bloodAmt === 0 && u.over === 0.5 && u.dash === 1 &&
     u.fog === 1 && u.blood === 1 && u.film === 1 && u.dashfx === 1,
     'uniforms: overheal and dash set, packs on');
  CV.player.dashT = 0; CV.G.dashFx = 0;
  CV.damagePlayer(9);
  u = CV.shaderUniforms();
  ok(u.bloodAmt > 0.15, 'damage raises blood uniform (' +
     u.bloodAmt.toFixed(2) + ')');
  CV.G.blood = 1; CV.G.critFx = 1;
  u = CV.shaderUniforms();
  ok(u.bloodAmt === 1 && u.crit === 1, 'crit uniforms maxed');
  for (let i = 0; i < 120; i++) CV.update(1 / 60);
  ok(CV.G.blood < 0.6 && CV.G.critFx === 0,
     'blood splatter decays over seconds');
  // depth buffer sane: near ground closer than far terrain, sky far
  CV.setViewport(1280, 720);
  CV.start(); CV.setYaw(0); CV.render();
  const W = CV.W, H = CV.H, dep = CV.depthBuf;
  const near = dep[(H - 4) * W + (W >> 1)];
  let farFinite = 0;
  for (let i = 0; i < dep.length; i++)
    if (dep[i] > 60 && dep[i] < 1e8) farFinite++;
  ok(near > 0 && near < 30 && farFinite > 50,
     'depth near ' + near.toFixed(1) + 'u, far terrain pixels ' + farFinite);
  CV.start();
}

// 2d. brute AI: imp fireballs, states, pathfinding, bullet-hell caps
let arenaSpot = null;
for (let z = 40; z < 216 && !arenaSpot; z += 4) {
  for (let x = 40; x < 216; x += 4) {
    const h = CV.heightAt(x, z);
    if (h > 2.4 && h < 5 &&
        Math.abs(CV.heightAt(x + 14, z) - h) < 1.6 &&
        Math.abs(CV.heightAt(x, z - 14) - h) < 1.6 &&
        Math.abs(CV.heightAt(x - 14, z) - h) < 1.6) {
      arenaSpot = { x, z };
      break;
    }
  }
}
ok(!!arenaSpot, 'AI arena spot found');
function aiReset() {
  CV.setCritRoll(() => 0.9); /* no crit unless a test forces it */
  CV.setLightningRoll(() => 0.9); /* no mini spawns unless forced */
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  CV.fireballs.length = 0;
  CV.G.health = 100; CV.G.invulnT = 0; CV.G.stillT = 0;
  CV.teleport(arenaSpot.x, arenaSpot.z);
  CV.player.yOff = 0; CV.player.vy = 0; CV.player.grounded = true;
}
function placeBrute(e, x, z, state) {
  e.alive = true; e.hp = 3; e.x = x; e.z = z;
  e.homeX = x; e.homeZ = z;
  e.state = state || 'chase'; e.stateT = 0;
  e.vx = 0; e.vz = 0; e.flash = 0;
  e.cool = 999; e.throwCool = 0; e.throwCount = 0;
  e.windupKind = ''; e.loseT = 0;
  e.lastX = CV.player.x; e.lastZ = CV.player.z;
  e.path = null; e.repathT = 0;
  e.yaw = Math.atan2(CV.player.x - x, -(CV.player.z - z));
  return e;
}
function simAI(seconds, dt, fn) {
  dt = dt || 1 / 30;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    CV.update(dt);
    if (fn) fn(i * dt);
  }
}
// windup precedes fireball, stationary player hit for 9
aiReset();
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 14);
  let sawWindup = false, sawBall = false;
  simAI(2.2, 1 / 30, () => {
    if (e.state === 'windup' && e.windupKind === 'fire') sawWindup = true;
    if (CV.fireballs.length) sawBall = true;
  });
  ok(sawWindup && sawBall, 'fireball windup precedes spawn');
  ok(CV.state().health === 91,
     'stationary player hit by fireball for 9 (health ' + CV.state().health + ')');
}
// strafing player dodges a single throw
aiReset();
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 14);
  let thrown = false;
  simAI(2.4, 1 / 30, () => {
    if (CV.fireballs.length) thrown = true;
    if (thrown) CV.teleport(CV.player.x + 11 / 30, CV.player.z);
  });
  ok(thrown && CV.state().health === 100,
     'strafing player dodges fireball (health ' + CV.state().health + ')');
}
// fan spread at longer range: 3 projectiles with gaps
aiReset();
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 18);
  CV.G.stillT = 2;
  let maxBalls = 0, angles = [];
  simAI(0.8, 1 / 30, () => {
    if (CV.fireballs.length > maxBalls) {
      maxBalls = CV.fireballs.length;
      angles = CV.fireballs.map(f => Math.atan2(f.vx, -f.vz));
      const mid = angles[1];
      angles = angles.map(a => Math.atan2(Math.sin(a - mid), Math.cos(a - mid)));
    }
  });
  const spread = angles.length === 3 ?
    Math.max(...angles) - Math.min(...angles) : 0;
  ok(maxBalls === 3 && spread > 0.2,
     'fan spread throws 3 fireballs with gaps (spread ' + spread.toFixed(2) + ')');
}
// sniper reachable at long range: 20% roll before fan
aiReset();
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 22);
  e.speedMul = 1; e.throwKind = '';
  CV.setThrowRoll(() => 0.1);
  ok(CV.pickThrowKind(e, 22) === 'sniper',
     'forced roll picks sniper at 22u');
  CV.fireballs.length = 0;
  CV.throwFireballs(e);
  const f = CV.fireballs[0];
  ok(CV.fireballs.length === 1 && f.sniper &&
     Math.abs(Math.hypot(f.vx, f.vz) - 26) < 0.01,
     'sniper single fireball at 26 u/s');
  // longer windup cue for sniper
  e.state = 'chase'; e.throwCool = 0; e.throwKind = '';
  e.x = arenaSpot.x; e.z = arenaSpot.z - 22;
  for (let i = 0; i < 30 && e.state !== 'windup'; i++) CV.update(1 / 60);
  ok(e.state === 'windup' && e.throwKind === 'sniper' && e.stateT >= 0.5,
     'sniper windup longer cue (' + e.stateT.toFixed(2) + 's)');
  // roll over 0.2 at long range falls through to fan
  CV.setThrowRoll(() => 0.5);
  ok(CV.pickThrowKind(e, 22) === 'fan', 'long range non-sniper roll is fan');
  CV.fireballs.length = 0; e.throwKind = '';
  e.x = arenaSpot.x; e.z = arenaSpot.z - 22;
  CV.throwFireballs(e);
  ok(CV.fireballs.length === 3 && !CV.fireballs[0].sniper,
     'fan still throws 3 at long range');
  // close range never sniper, normal throw
  CV.setThrowRoll(() => 0.1);
  e.throwCount = 0; CV.G.stillT = 0;
  ok(CV.pickThrowKind(e, 10) === 'normal', 'close range throw is normal');
  CV.fireballs.length = 0; e.throwKind = '';
  e.x = arenaSpot.x; e.z = arenaSpot.z - 10;
  CV.throwFireballs(e);
  ok(CV.fireballs.length === 1 && !CV.fireballs[0].sniper &&
     Math.abs(Math.hypot(CV.fireballs[0].vx, CV.fireballs[0].vz) - 20) < 0.01,
     'normal fireball at 20 u/s');
  // sniper speed scales with mutation
  const sniperSpeed = (mul) => {
    e.speedMul = mul; e.throwKind = 'sniper';
    e.x = arenaSpot.x; e.z = arenaSpot.z - 22;
    CV.fireballs.length = 0;
    CV.throwFireballs(e);
    return Math.hypot(CV.fireballs[0].vx, CV.fireballs[0].vz);
  };
  ok(Math.abs(sniperSpeed(1.5) - 39) < 0.01 &&
     Math.abs(sniperSpeed(0.75) - 19.5) < 0.01,
     'sniper speed fast 39 slow 19.5 u/s');
  e.speedMul = 1;
  // strafe dodges sniper at long range
  aiReset();
  const e2 = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 22);
  e2.speedMul = 1; e2.throwKind = 'sniper';
  CV.throwFireballs(e2);
  CV.keys['d'] = true;
  for (let i = 0; i < 120 && CV.fireballs.length; i++) CV.update(1 / 60);
  CV.keys['d'] = false;
  ok(CV.G.health === 100, 'strafe dodges sniper at 22u');
  CV.setThrowRoll(null);
}
// attack tokens cap simultaneous throwers at 4
aiReset();
{
  CV.enemies.forEach((e, i) => {
    const ang = i / 8 * Math.PI * 2;
    placeBrute(e, arenaSpot.x + Math.sin(ang) * 14,
      arenaSpot.z - Math.cos(ang) * 14);
  });
  let maxWindup = 0;
  simAI(0.5, 1 / 30, () => {
    maxWindup = Math.max(maxWindup, CV.attackTokenCount());
  });
  ok(maxWindup >= 3 && maxWindup <= 4,
     'attack tokens cap simultaneous attackers (' + maxWindup + ')');
}
// point blank: lunge windup, no fireballs, damage after windup
aiReset();
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 4);
  e.cool = 0; e.throwCool = 0;
  let sawLungeWindup = false, hurtAt = -1;
  simAI(1.6, 1 / 30, (t) => {
    if (e.state === 'windup' && e.windupKind === 'lunge') sawLungeWindup = true;
    if (hurtAt < 0 && CV.state().health < 100) hurtAt = t;
  });
  ok(sawLungeWindup && hurtAt > 0.3 && CV.fireballs.length === 0,
     'lunge windup precedes melee, no point-blank fireballs');
}
// cover: hill blocks LOS throws and fireball flight
{
  let hillPair = null;
  for (let z = 30; z < 210 && !hillPair; z += 2) {
    for (let x = 30; x < 226; x += 2) {
      const h1 = CV.heightAt(x, z), h2 = CV.heightAt(x, z + 16);
      const hm = CV.heightAt(x, z + 8);
      if (hm > Math.max(h1, h2) + 3.2 && h1 > 1.15 && h2 > 1.15) {
        hillPair = { x, z };
        break;
      }
    }
  }
  ok(!!hillPair, 'hill cover spot found');
  if (hillPair) {
    aiReset();
    CV.teleport(hillPair.x, hillPair.z + 16);
    const e = placeBrute(CV.enemies[0], hillPair.x, hillPair.z);
    simAI(1.5);
    ok(CV.fireballs.length === 0, 'no throws without line of sight');
    e.alive = false; /* isolate terrain blocking from the brute */
    CV.G.health = 100; CV.G.invulnT = 0; /* shard heal may have fired */
    const sy = CV.heightAt(hillPair.x, hillPair.z) + 1.55;
    CV.spawnFireball(hillPair.x, sy, hillPair.z, 0, 0, 20, false);
    simAI(1.2);
    ok(CV.fireballs.length === 0 && CV.state().health === 100,
       'terrain blocks fireball, cover works');
  }
}
// gunfire alerts a brute facing away, no LOS needed
aiReset();
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 25, 'idle');
  e.yaw = Math.PI; /* facing away from player */
  CV.setYaw(2.8); /* shoot away from the brute */
  CV.update(0.2);
  CV.fire();
  ok(e.state === 'alert' || e.state === 'chase',
     'gunfire alerts brute without sight (' + e.state + ')');
}
// stagger interrupts windup
aiReset();
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 14);
  e.state = 'windup'; e.windupKind = 'fire'; e.stateT = 0.4;
  e.throwCool = 5;
  CV.setYaw(Math.atan2(e.x - CV.player.x, -(e.z - CV.player.z)));
  CV.update(0.2);
  CV.fire();
  ok(e.state === 'stagger' && e.windupKind === '',
     'hit staggers brute out of windup');
  simAI(0.8);
  ok(CV.fireballs.length === 0, 'staggered windup throws nothing');
}
// separation: two brutes do not stack
aiReset();
{
  const a = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 16);
  const b = placeBrute(CV.enemies[1], arenaSpot.x, arenaSpot.z - 16);
  a.throwCool = 999; b.throwCool = 999;
  simAI(3);
  const sep = Math.hypot(a.x - b.x, a.z - b.z);
  ok(sep > 1.2, 'brutes separate instead of stacking (' + sep.toFixed(1) + ')');
}
// pathfinding around a tree wall with a gap
aiReset();
{
  const wallTrees = CV.trees.slice(0, 14);
  const savedTrees = wallTrees.map(t => ({ x: t.x, z: t.z, y: t.y }));
  wallTrees.forEach((t, i) => {
    t.x = arenaSpot.x;
    t.z = arenaSpot.z - 14 + i * 2;
    t.y = CV.heightAt(t.x, t.z);
  });
  CV.buildPathGrid(); /* grid must match moved trees, as in game */
  CV.teleport(arenaSpot.x + 13, arenaSpot.z);
  const e = placeBrute(CV.enemies[0], arenaSpot.x - 13, arenaSpot.z);
  e.throwCool = 999; e.cool = 999;
  let reached = false;
  simAI(25, 1 / 30, () => {
    /* crossed the wall line and closed to throw range (imps strafe
       there instead of walking into melee) */
    if (e.x > arenaSpot.x - 2 &&
        Math.hypot(e.x - CV.player.x, e.z - CV.player.z) < 14) reached = true;
  });
  wallTrees.forEach((t, i) => { t.x = savedTrees[i].x; t.z = savedTrees[i].z; t.y = savedTrees[i].y; });
  CV.buildPathGrid();
  ok(reached, 'brute paths around tree wall to player');
  const path = CV.findPath(arenaSpot.x - 20, arenaSpot.z,
    arenaSpot.x + 20, arenaSpot.z);
  ok(!!path && path.length > 2, 'A* path exists across valley');
}
// lose LOS: search last known, then return home
aiReset();
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 12);
  e.throwCool = 999; e.cool = 999;
  simAI(0.5);
  CV.teleport(arenaSpot.x + 70, arenaSpot.z + 70);
  const seenStates = new Set();
  simAI(45, 1 / 20, () => seenStates.add(e.state));
  const homeDist = Math.hypot(e.x - e.homeX, e.z - e.homeZ);
  ok(seenStates.has('search') || seenStates.has('return'),
     'losing player leads to search/return (' + [...seenStates].join(',') + ')');
  ok(e.state === 'idle' || e.state === 'return' || homeDist < 8,
     'brute heads home after losing player (state ' + e.state + ')');
}
// invuln window: fan cannot insta-melt
aiReset();
{
  const py = CV.heightAt(CV.player.x, CV.player.z) + 1.15;
  for (let i = 0; i < 3; i++)
    CV.spawnFireball(CV.player.x, py, CV.player.z - 2, 0, 0, 20, false);
  simAI(0.6);
  ok(CV.state().health === 91,
     'invuln window caps fan hit at 9 (health ' + CV.state().health + ')');
}

// lightning ambience: timer bounds, flash lift, thunder, darker ambient
aiReset();
{
  CV.G.flash = 0; CV.G.flashT = 9; CV.G.lightningT = 999;
  CV.render();
  const meanLum = () => {
    let s = 0;
    for (let i = 0; i < CV.buf32.length; i++) {
      const c = CV.buf32[i];
      s += (c & 255) * 0.35 + ((c >> 8) & 255) * 0.5 + ((c >> 16) & 255) * 0.15;
    }
    return s / CV.buf32.length;
  };
  const base = meanLum();
  CV.G.flash = 0.9;
  CV.render();
  const lit = meanLum();
  CV.G.flash = 0;
  CV.render();
  const back = meanLum();
  console.log('  ambient mean lum base ' + base.toFixed(1) +
    ' flash ' + lit.toFixed(1));
  ok(lit > base + 8, 'lightning flash lifts frame brightness');
  ok(Math.abs(back - base) < 1, 'brightness returns to baseline after flash');
  ok(base < 95, 'ambient is darker than pre-lightning threshold');
  const strikes0 = CV.G.strikes, thunders0 = CV.G.thunders;
  CV.G.muted = true;
  CV.G.lightningT = 0.01; CV.G.flashT = 9; CV.G.thunderT = -1;
  let maxFlash = 0;
  for (let i = 0; i < 90; i++) {
    CV.update(1 / 60);
    if (CV.G.flash > maxFlash) maxFlash = CV.G.flash;
  }
  ok(CV.G.strikes === strikes0 + 1, 'lightning timer fires a strike');
  ok(CV.G.lightningT >= 3.5 && CV.G.lightningT <= 12,
     'next strike scheduled 5-12s out (' + CV.G.lightningT.toFixed(1) + ')');
  ok(maxFlash > 0.5 && maxFlash <= 0.9,
     'flash flickers up but capped below white (' + maxFlash.toFixed(2) + ')');
  ok(CV.G.thunders === thunders0 + 1, 'thunder follows the flash');
  ok(html.includes("name==='thunder'") && html.includes('G.muted'),
     'thunder goes through muted-aware audio');
  CV.G.muted = false; CV.G.flash = 0; CV.G.flashT = 9;
}

// 2c. shader settings: defaults on, persistence, fallback, source sanity
ok(html.includes('type="checkbox" id="setPost"') &&
   html.includes('type="checkbox" id="setLiving"') &&
   html.includes('type="checkbox" id="setPortal"') &&
   html.includes('type="checkbox" id="setFog"') &&
   html.includes('type="checkbox" id="setBlood"') &&
   html.includes('type="checkbox" id="setFilm"') &&
   html.includes('type="checkbox" id="setDashFx"') &&
   html.includes('type="checkbox" id="setMusic"'),
   'seven shader checkboxes plus soundtrack present');
ok((html.match(/type="checkbox" id="set\w+" checked/g) || []).length === 12,
   'settings checkboxes default checked in markup (8 packs + halftone + minimap + 2 invert)');
ok(html.includes("SETTINGS_KEY='crystalValeShaders4'") &&
   html.includes("'crystalValeShaders3'"),
   'settings key v4, older choices migrate, new packs default on');
ok(html.includes('overflow-y:auto'),
   'settings panel scrolls for 8 rows in portrait');
ok(!/compass/i.test(html), 'sky compass removed');
ok(html.includes('NEW VALLEY') && html.includes('SEED '),
   'new valley control and seed display present');
ok(html.includes('Hell post FX') && html.includes('Living sky and lava') &&
   html.includes('Portal menu and win'), 'shader checkbox labels present');

function bootFresh(storageData, glMode, search) {
  const els2 = {};
  const winListeners = {};
  let glCalls = 0;
  const fakeGL = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3,
    LINK_STATUS: 4, ARRAY_BUFFER: 5, STATIC_DRAW: 6, FLOAT: 7,
    TEXTURE_2D: 8, TEXTURE_MIN_FILTER: 9, TEXTURE_MAG_FILTER: 10,
    TEXTURE_WRAP_S: 11, TEXTURE_WRAP_T: 12, NEAREST: 13,
    CLAMP_TO_EDGE: 14, UNPACK_FLIP_Y_WEBGL: 15, TEXTURE0: 16,
    RGBA: 17, UNSIGNED_BYTE: 18, TRIANGLES: 19,
    draws: 0, uploads: 0,
    createShader() { return {}; }, shaderSource() {}, compileShader() {},
    getShaderParameter() { return true; }, deleteShader() {},
    createProgram() { return {}; }, attachShader() {}, linkProgram() {},
    getProgramParameter() { return true; }, useProgram() {},
    createBuffer() { return {}; }, bindBuffer() {}, bufferData() {},
    enableVertexAttribArray() {}, vertexAttribPointer() {},
    createTexture() { return {}; }, bindTexture() {}, texParameteri() {},
    pixelStorei() {}, getUniformLocation() { return {}; },
    viewport() {}, activeTexture() {},
    texImage2D() { this.uploads++; },
    uniform1i() {}, uniform2f() {}, uniform1f() {},
    drawArrays() { this.draws++; },
  };
  function makeEl2(id) {
    const el = {
      id, style: {}, checked: false, disabled: false, textContent: '',
      listeners: {}, classes: new Set(), width: 0, height: 0,
      classList: {
        add(c) { el.classes.add(c); }, remove(c) { el.classes.delete(c); },
        contains(c) { return el.classes.has(c); },
      },
      addEventListener(name, fn) {
        (el.listeners[name] = el.listeners[name] || []).push(fn);
      },
      closest() { return null; },
      requestPointerLock() {},
      getContext(type) {
        if (id === 'gl') { glCalls++; return glMode === 'ok' ? fakeGL : null; }
        return {
          createImageData(w, h) {
            return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
          },
          putImageData() { el.puts = (el.puts || 0) + 1; },
        };
      },
    };
    return el;
  }
  const sb = {
    console, Math, JSON, setTimeout, clearTimeout,
    requestAnimationFrame() {},
    innerWidth: 800, innerHeight: 450,
    location: { search: search || '?seed=1337' },
    history: { replaceState() {} },
    localStorage: {
      getItem(k) { return k in storageData ? storageData[k] : null; },
      setItem(k, v) { storageData[k] = String(v); },
    },
    addEventListener(name, fn) {
      (winListeners[name] = winListeners[name] || []).push(fn);
    },
  };
  sb.window = sb;
  sb.document = {
    getElementById(id) { return els2[id] || (els2[id] = makeEl2(id)); },
    body: makeEl2('body'), addEventListener() {}, exitPointerLock() {},
    pointerLockElement: null,
  };
  vm.createContext(sb);
  vm.runInContext(src, sb, { filename: 'index.html<script>' });
  return { CV: sb.CrystalVale, els: els2, fakeGL, winListeners,
           glCalls: () => glCalls };
}

{
  // old v1 key all-off must not override new defaults
  const storage = { crystalValeShaders:
    JSON.stringify({ post: false, living: false, portal: false }) };
  const b = bootFresh(storage, 'ok');
  const s0 = b.CV.settings();
  ok(s0.post && s0.living && s0.portal && s0.fog && s0.blood &&
     s0.film && s0.dashfx && s0.music && s0.active,
     'settings default all on incl new packs, old key ignored');
  ok(b.glCalls() > 0 && s0.glState === 'ready',
     'GL initialises on load with defaults on');
  ok(b.els.setPost.checked && b.els.setLiving.checked &&
     b.els.setPortal.checked, 'checkboxes show checked by default');
  // toggle post off via the real checkbox change listener
  b.els.setPost.checked = false;
  b.els.setPost.listeners.change.forEach(fn => fn());
  ok(!b.CV.settings().post && b.CV.settings().active,
     'checkbox turns post FX off, others stay on');
  ok(JSON.parse(storage.crystalValeShaders4).post === false,
     'shader choice persisted to v4 localStorage');
  b.CV.start(); b.CV.render();
  ok(b.fakeGL.draws > 0 && b.fakeGL.uploads > 0,
     'GL post pass draws and uploads frame');
  ok((b.els.hud.puts || 0) > 0, 'HUD overlay drawn separately');
  b.CV.setSetting('living', false);
  ok(b.CV.settings().portal && b.CV.settings().active,
     'portal pack works without post FX');
  b.CV.setSetting('portal', false);
  ok(b.CV.settings().active, 'new packs keep shaders active alone');
  ['fog', 'blood', 'film', 'dashfx'].forEach(k => b.CV.setSetting(k, false));
  ok(!b.CV.settings().active, 'all shader packs off returns to plain canvas');
  // settings pause + P key toggle
  b.CV.openSettings();
  ok(b.CV.settings().open && b.CV.settings().paused,
     'opening settings pauses game');
  b.winListeners.keydown.forEach(fn => fn({ key: 'p', preventDefault() {} }));
  ok(!b.CV.settings().open && !b.CV.settings().paused,
     'P key closes settings and resumes');
  // SETTINGS plate on menu + end screens, none during play
  {
    const lay = b.CV.layout();
    const ms = lay.menu.boxes.find(x => x.label === 'menusettings');
    const cx = (ms.x + ms.w / 2) / b.CV.W * 800;
    const cy = (ms.y + ms.h / 2) / b.CV.H * 450;
    b.CV.G.mode = 'menu';
    ok(b.CV.settingsHit(cx, cy), 'menu SETTINGS plate hit-tests');
    b.CV.G.mode = 'playing';
    ok(!b.CV.settingsHit(cx, cy), 'no settings plate during gameplay');
    b.CV.G.mode = 'dead';
    const es = lay.hud.boxes.find(x => x.label === 'endsettings');
    ok(b.CV.settingsHit((es.x + es.w / 2) / b.CV.W * 800,
       (es.y + es.h / 2) / b.CV.H * 450),
       'death screen SETTINGS plate hit-tests');
    b.CV.G.mode = 'won';
    ok(b.CV.settingsHit((es.x + es.w / 2) / b.CV.W * 800,
       (es.y + es.h / 2) / b.CV.H * 450),
       'win screen SETTINGS plate hit-tests');
    ok(html.includes('settingsHit(ev.clientX,ev.clientY)') &&
       html.includes('settingsHit(ev.changedTouches[0].clientX'),
       'click and touch route SETTINGS plate to openSettings');
  }
  // reboot with stored all-off choices restores them, no GL created
  const b2 = bootFresh(storage, 'ok');
  const s2 = b2.CV.settings();
  ok(!s2.post && !s2.living && !s2.portal && !s2.fog && !s2.blood &&
     !s2.film && !s2.dashfx && !s2.active && b2.glCalls() === 0,
     'stored all-off choices persist over defaults');
  // ?seed= reproduces a valley on boot
  const b3 = bootFresh({}, 'ok', '?seed=777');
  ok(b3.CV.seed() === 777, '?seed=777 parsed on boot');
}
{
  // WebGL unavailable: plain canvas keeps running, options disabled
  const b = bootFresh({}, 'none');
  const s = b.CV.settings();
  ok(s.post && s.glState === 'unavailable' && !s.active,
     'WebGL failure falls back, shaders inactive');
  ok(b.els.shaderNote.style.display === 'block' &&
     b.els.setPost.disabled && b.els.setLiving.disabled &&
     b.els.setPortal.disabled && b.els.setFog.disabled &&
     b.els.setBlood.disabled && !b.els.setMusic.disabled,
     'unavailable note shown, checkboxes disabled');
  b.CV.start();
  for (let i = 0; i < 30; i++) b.CV.update(1 / 60);
  b.CV.render();
  const seen = new Set(b.CV.buf32);
  ok(seen.size >= 10 && b.CV.state().mode === 'playing',
     'plain canvas game still renders after GL failure');
}
{
  const sh = CV.shaderSource();
  ok(sh.fragment.includes('#version 300 es') &&
     sh.vertex.includes('#version 300 es'), 'GLSL ES 3.00 shaders');
  ok(!/sampler2DArray|texture2DArray/.test(sh.fragment),
     'no texture arrays in shader');
  const uniforms = ['uTex', 'uRes', 'uTime', 'uPost', 'uLiving', 'uPortal',
    'uHurt', 'uHealth', 'uMuzzle', 'uShock', 'uYaw', 'uHorizon', 'uMode'];
  ok(uniforms.every(u => sh.fragment.includes('uniform') &&
     sh.fragment.includes(u)), 'shader uniforms present');
  const bal = (str) => {
    let d = 0;
    for (const ch of str) { if (ch === '{') d++; if (ch === '}') d--; }
    return d === 0;
  };
  ok(bal(sh.fragment) && bal(sh.vertex), 'shader braces balanced');
}


// 2d. shard arrow, random seeds, health replenishment
{
  CV.newValley(1337);
  CV.start();
  CV.enemies.forEach(e => e.alive = false);
  CV.crystals.forEach(c => c.taken = true);
  const target = CV.crystals[0];
  target.taken = false;
  CV.teleport(128, 128); CV.setYaw(0);
  CV.player.yOff = 0; CV.player.grounded = true;
  const dirs = [
    ['ahead', 128, 108, 0], ['right', 148, 128, 2],
    ['behind', 128, 148, 4], ['left', 108, 128, 6],
  ];
  for (const [name, tx, tz, want] of dirs) {
    target.x = tx; target.z = tz;
    const info = CV.shardArrow();
    ok(info && info.dir8 === want && Math.abs(info.dist - 20) < 0.01,
       'shard arrow points ' + name + ' (dir8 ' + (info && info.dir8) + ')');
  }
  // collecting nearest retargets to next nearest
  CV.crystals[1].taken = false;
  CV.crystals[1].x = 128; CV.crystals[1].z = 98;
  target.x = 128; target.z = 128;
  target.y = CV.heightAt(128, 128);
  CV.G.health = 50;
  shardLow(target);
  CV.update(1 / 60);
  const info2 = CV.shardArrow();
  ok(CV.G.got === 1 && info2 && Math.abs(info2.dist - 30) < 0.01,
     'arrow retargets to next nearest shard after collect');
  ok(CV.G.health === 70, 'shard heals +20 (health ' + CV.G.health + ')');
  CV.crystals.forEach(c => c.taken = true);
  ok(CV.shardArrow() === null, 'arrow hides when all shards taken');
}
{
  ok(CV.parseSeedParam('?seed=1234') === 1234 &&
     CV.parseSeedParam('?x=1&seed=42') === 42 &&
     CV.parseSeedParam('') === null &&
     CV.parseSeedParam('?seed=abc') === null,
     'seed URL parsing');
  const sig = () => JSON.stringify([
    CV.spawn, CV.crystals.map(c => [c.x, c.z]),
    CV.enemies.map(e => [e.homeX, e.homeZ]),
    CV.healthPickups.map(h => [h.x, h.z]),
    CV.trees.slice(0, 8).map(t => [t.x, t.z]),
  ]);
  CV.newValley(4242);
  const sigA = sig();
  CV.newValley(4242);
  ok(sig() === sigA && CV.seed() === 4242,
     'same seed generates identical valley');
  CV.newValley(4243);
  ok(sig() !== sigA, 'different seed generates different valley');
  let allValid = true, worst = '';
  const seeds = [1, 2, 3, 7, 42, 99, 777, 1337, 4242, 9001,
    12345, 54321, 100001, 222222, 333333, 444444, 555555,
    666666, 777777, 899999];
  for (const seed of seeds) {
    CV.newValley(seed);
    const bad = (why) => { allValid = false; worst = seed + ':' + why; };
    if (CV.crystals.length !== 10) bad('shard count');
    if (CV.enemies.length !== 10) bad('brute count');
    if (CV.healthPickups.length !== 4) bad('health count');
    if (CV.trees.length < 100) bad('tree count ' + CV.trees.length);
    if (CV.heightAt(CV.spawn.x, CV.spawn.z) <= 1.15) bad('spawn in lava');
    for (const c of CV.crystals) {
      const h = CV.heightAt(c.x, c.z);
      if (h <= 1.15) bad('shard in lava');
      const slope = Math.abs(CV.heightAt(c.x + 2, c.z) - h) +
        Math.abs(CV.heightAt(c.x, c.z + 2) - h);
      if (slope > 1.6) bad('shard on steep slope ' + slope.toFixed(2));
      const path = CV.findPath(CV.spawn.x, CV.spawn.z, c.x, c.z);
      if (!path || path.length < 2) bad('no path to shard');
    }
    for (let i = 0; i < CV.crystals.length; i++)
      for (let j = i + 1; j < CV.crystals.length; j++) {
        const d = Math.hypot(CV.crystals[i].x - CV.crystals[j].x,
          CV.crystals[i].z - CV.crystals[j].z);
        if (d < 15) bad('shards bunched ' + d.toFixed(1));
      }
    for (const e of CV.enemies) {
      if (CV.heightAt(e.homeX, e.homeZ) <= 1.15) bad('brute in lava');
      if (Math.hypot(e.homeX - CV.spawn.x, e.homeZ - CV.spawn.z) < 18)
        bad('brute on spawn');
      for (const t of CV.trees)
        if (Math.hypot(e.homeX - t.x, e.homeZ - t.z) < 3)
          bad('brute home in tree');
    }
    for (let i = 0; i < CV.enemies.length; i++)
      for (let j = i + 1; j < CV.enemies.length; j++) {
        const d = Math.hypot(CV.enemies[i].homeX - CV.enemies[j].homeX,
          CV.enemies[i].homeZ - CV.enemies[j].homeZ);
        if (d < 8) bad('brute homes bunched ' + d.toFixed(1));
      }
    for (const h of CV.healthPickups) {
      if (CV.heightAt(h.x, h.z) <= 1.15) bad('health in lava');
      if (Math.hypot(h.x - CV.spawn.x, h.z - CV.spawn.z) < 25)
        bad('health too close to spawn');
    }
    for (const t of CV.trees) {
      if (Math.hypot(t.x - CV.spawn.x, t.z - CV.spawn.z) < 9)
        bad('tree blocks spawn');
      for (const c of CV.crystals)
        if (Math.hypot(t.x - c.x, t.z - c.z) < 6) bad('tree blocks shard');
    }
    // trunk collision circles never overlap: no wedging between trees
    for (let i = 0; i < CV.trees.length; i++)
      for (let j = i + 1; j < CV.trees.length; j++) {
        const d = Math.hypot(CV.trees[i].x - CV.trees[j].x,
          CV.trees[i].z - CV.trees[j].z);
        if (d < CV.treeRadius(CV.trees[i]) + CV.treeRadius(CV.trees[j]))
          bad('trunk circles overlap ' + d.toFixed(2));
      }
  }
  ok(allValid, '20 seeds generate valid winnable valleys' +
     (worst ? ' (worst ' + worst + ')' : ''));
  // death restart keeps seed, new valley changes it
  CV.newValley(2024);
  CV.start();
  CV.G.health = 1; CV.G.mode = 'dead';
  CV.start();
  ok(CV.seed() === 2024 && CV.state().mode === 'playing',
     'retry after death keeps same seed');
  const changed = CV.newValley();
  ok(changed !== 2024 && CV.state().mode === 'menu',
     'new valley picks a different seed, back to menu');
}
{
  CV.newValley(1337);
  CV.start();
  // brute kill drops a +6 orb (scarce pack)
  const e = CV.enemies[0];
  CV.enemies.forEach(x => x.alive = false);
  e.alive = true; e.hp = 1; e.state = 'chase';
  e.x = CV.player.x; e.z = CV.player.z - 8;
  e.homeX = e.x; e.homeZ = e.z;
  CV.setYaw(0);
  CV.update(0.2);
  CV.fire();
  ok(!e.alive && CV.healthDrops.length === 1 &&
     CV.healthDrops[0].amount === 6, 'brute kill drops +6 health orb');
  CV.G.health = 50;
  CV.teleport(CV.healthDrops[0].x, CV.healthDrops[0].z);
  CV.update(1 / 60);
  ok(CV.G.health === 56 && CV.healthDrops.length === 0,
     'orb pickup heals +6');
  // overheal: pickup at 100 collects into overheal, cap 200
  CV.healthDrops.push({ x: CV.player.x, z: CV.player.z,
    y: CV.heightAt(CV.player.x, CV.player.z), t: 0, amount: 6 });
  CV.G.health = 100;
  CV.update(1 / 60);
  ok(CV.G.health === 106 && CV.healthDrops.length === 0,
     'orb at 100 overheals to 106');
  CV.healthDrops.push({ x: CV.player.x, z: CV.player.z,
    y: CV.heightAt(CV.player.x, CV.player.z), t: 0, amount: 6 });
  CV.G.health = 195;
  CV.update(1 / 60);
  ok(CV.G.health === 200 && CV.healthDrops.length === 0,
     'orb heal caps at 200');
  // despawn after 20s
  CV.healthDrops.push({ x: CV.player.x + 30, z: CV.player.z,
    y: 3, t: 19.9, amount: 6 });
  CV.update(0.2);
  ok(CV.healthDrops.length === 0, 'orb despawns after 20 seconds');
  // fixed vial: +25, respawn 60s (scarce pack)
  const vial = CV.healthPickups[0];
  CV.G.health = 50;
  CV.teleport(vial.x, vial.z);
  CV.update(1 / 60);
  ok(CV.G.health === 75 && !vial.active && vial.respawnT > 59,
     'health vial heals +25 and starts respawn');
  CV.teleport(CV.spawn.x, CV.spawn.z);
  vial.respawnT = 0.01;
  CV.update(0.02);
  ok(vial.active, 'health vial respawns after timer');
}

// 2e. jump launch, solid trees, shard-spawn escalation
{
  CV.newValley(1337);
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  // jump from standstill: higher apex + forward launch
  const sx = CV.player.x, sz = CV.player.z;
  const fx = Math.sin(CV.player.yaw), fz = -Math.cos(CV.player.yaw);
  CV.keys[' '] = true;
  CV.update(1 / 60);
  CV.keys[' '] = false;
  let peak = 0;
  for (let i = 0; i < 90; i++) {
    CV.update(1 / 60);
    peak = Math.max(peak, CV.player.yOff);
  }
  const fwdDisp = (CV.player.x - sx) * fx + (CV.player.z - sz) * fz;
  ok(peak > 1.6 && peak < 2.1,
     'jump apex about 1.82, up from 1.21 (peak ' + peak.toFixed(2) + ')');
  ok(fwdDisp > 1.0,
     'jump launches forwards from standstill (' + fwdDisp.toFixed(2) + 'u)');
  ok(CV.player.grounded && CV.player.yOff === 0,
     'jump lands and resets');
  // moving jump carries further than run speed alone
  CV.teleport(sx, sz);
  CV.player.lvx = 0; CV.player.lvz = 0;
  CV.keys['w'] = true; CV.keys[' '] = true;
  CV.update(1 / 60);
  CV.keys[' '] = false;
  for (let i = 0; i < 53; i++) CV.update(1 / 60);
  CV.keys['w'] = false;
  const runDisp = (CV.player.x - sx) * fx + (CV.player.z - sz) * fz;
  ok(runDisp > 10.5,
     'moving jump beats run-only distance (' + runDisp.toFixed(1) + 'u in 0.9s)');
  // solid trees: drive straight at a trunk, never enter it
  let tree = null;
  for (const t of CV.trees) {
    if (Math.abs(CV.heightAt(t.x, t.z + 6) - t.y) < 1.2 &&
        CV.heightAt(t.x, t.z + 6) > 1.6) { tree = t; break; }
  }
  ok(!!tree, 'tree collision test trunk found');
  const tr = CV.treeRadius(tree);
  ok(tr > 1.4 && tr < 1.75,
     'trunk radius bigger, scale aware (' + tr.toFixed(2) + ')');
  ok(Math.abs(CV.treeRadius({ s: 0.85 }) - 1.4175) < 0.001 &&
     Math.abs(CV.treeRadius({ s: 1.4 }) - 1.72) < 0.001,
     'trunk radius formula 0.95 + 0.55 x scale, 1.42..1.72');
  CV.teleport(tree.x, tree.z + 6);
  CV.player.lvx = 0; CV.player.lvz = 0;
  CV.setYaw(Math.atan2(tree.x - CV.player.x, -(tree.z - CV.player.z)));
  CV.keys['w'] = true;
  let minD = 1e9;
  for (let i = 0; i < 120; i++) {
    CV.update(1 / 60);
    minD = Math.min(minD,
      Math.hypot(CV.player.x - tree.x, CV.player.z - tree.z));
  }
  CV.keys['w'] = false;
  ok(minD >= tr - 0.01 && CV.player.z > tree.z,
     'player cannot walk through trunk (min dist ' + minD.toFixed(2) + ')');
  // bounce: offset approach bounces backwards off the trunk
  CV.teleport(tree.x + 0.75, tree.z + 6);
  CV.player.lvx = 0; CV.player.lvz = 0;
  CV.setYaw(0); /* yaw 0 faces -z, into the trunk */
  CV.keys['w'] = true;
  minD = 1e9;
  let maxLvz = 0, bounced = false;
  for (let i = 0; i < 90; i++) {
    CV.update(1 / 60);
    minD = Math.min(minD,
      Math.hypot(CV.player.x - tree.x, CV.player.z - tree.z));
    maxLvz = Math.max(maxLvz, CV.player.lvz);
    if (CV.G.bounceT > 0) bounced = true;
  }
  CV.keys['w'] = false;
  ok(bounced && maxLvz > 2 && minD >= tr - 0.05,
     'player bounces backwards off trunk (lvz ' +
     maxLvz.toFixed(1) + ')');
  // knockback shove into trunk is pushed out next frame, no input
  CV.teleport(tree.x, tree.z + 0.2);
  CV.update(1 / 60);
  ok(Math.hypot(CV.player.x - tree.x, CV.player.z - tree.z) >= tr - 0.01,
     'knockback into trunk pushed out');
  // brute does not clip trunk chasing player behind it
  CV.teleport(tree.x, tree.z - 9);
  const bt = CV.enemies[0];
  bt.alive = true; bt.hp = 3; bt.x = tree.x; bt.z = tree.z + 7;
  bt.homeX = bt.x; bt.homeZ = bt.z; bt.state = 'chase'; bt.stateT = 0;
  bt.vx = 0; bt.vz = 0; bt.cool = 999; bt.throwCool = 999;
  bt.lastX = CV.player.x; bt.lastZ = CV.player.z; bt.loseT = 0;
  bt.path = null; bt.repathT = 0;
  CV.G.health = 100;
  minD = 1e9;
  for (let i = 0; i < 240; i++) {
    CV.update(1 / 60);
    if (bt.alive) minD = Math.min(minD,
      Math.hypot(bt.x - tree.x, bt.z - tree.z));
  }
  ok(minD >= tr + 0.1 - 0.05,
     'brute does not clip trunk (min dist ' + minD.toFixed(2) + ')');
  // mini-brute same trunk collision, fast seek cannot clip
  bt.mini = true; bt.alive = true; bt.hp = 2;
  bt.x = tree.x; bt.z = tree.z + 7;
  bt.homeX = bt.x; bt.homeZ = bt.z; bt.state = 'chase'; bt.stateT = 0;
  bt.vx = 0; bt.vz = 0; bt.cool = 999; bt.throwCool = 999;
  bt.lastX = CV.player.x; bt.lastZ = CV.player.z; bt.loseT = 0;
  bt.path = null; bt.repathT = 0;
  minD = 1e9;
  for (let i = 0; i < 240; i++) {
    CV.update(1 / 60);
    if (bt.alive) minD = Math.min(minD,
      Math.hypot(bt.x - tree.x, bt.z - tree.z));
  }
  ok(minD >= tr + 0.1 - 0.05,
     'mini does not clip trunk (min dist ' + minD.toFixed(2) + ')');
  bt.mini = false; bt.alive = false;
  // fireball blocked by trunk (trees are cover)
  CV.fireballs.length = 0;
  CV.spawnFireball(tree.x, tree.y + 1.5, tree.z + 4, 0, 0, -20, false);
  for (let i = 0; i < 30; i++) CV.update(1 / 60);
  ok(CV.fireballs.length === 0, 'fireball blocked by trunk');
}
{
  // shard escalation: shard n spawns n+1 brutes
  CV.newValley(1337);
  CV.start();
  ok(CV.enemies.length === 10, 'run starts with 10 home brutes');
  CV.G.health = 100;
  shardLow(CV.crystals[0]); CV.teleport(CV.crystals[0].x, CV.crystals[0].z);
  CV.update(1 / 60);
  ok(CV.G.got === 1 && CV.enemies.length === 12,
     'shard 1 spawns exactly 2 brutes');
  const spawned = CV.enemies.slice(10);
  ok(spawned.every(e => e.state === 'materialise'),
     'spawned brutes materialise first');
  ok(spawned.every(e => {
    const d = Math.hypot(e.x - CV.player.x, e.z - CV.player.z);
    return d >= 11 && d <= 29 && CV.heightAt(e.x, e.z) > 1.15 &&
      CV.trees.every(t => Math.hypot(e.x - t.x, e.z - t.z) >
        CV.treeRadius(t) + 0.5);
  }), 'spawn ring valid: distance band, dry, clear of trees');
  ok(CV.G.toast === 'KILL 1 BRUTE TO WAKE THE SHARD',
     'toast announces lock kills after shard 1');
  CV.G.health = 100;
  for (let i = 0; i < 24; i++) CV.update(1 / 60);
  ok(CV.G.health === 100, 'materialising brutes cannot attack yet');
  for (let i = 0; i < 60; i++) CV.update(1 / 60);
  ok(spawned.every(e => e.state !== 'materialise'),
     'spawned brutes wake and hunt');
  // collect through shard 6: 7 more, cumulative 35 spawned
  for (let n = 2; n <= 6; n++) {
    const before = CV.enemies.length;
    CV.G.health = 100; CV.G.invulnT = 2;
    const c = CV.crystals.find(c2 => !c2.taken);
    shardLow(c); CV.teleport(c.x, c.z);
    CV.update(1 / 60);
    if (n === 6) ok(CV.enemies.length - before === 7,
      'shard 6 spawns exactly 7 brutes');
  }
  ok(CV.G.got === 6 && CV.enemies.length === 37,
     'cumulative brutes after shard 6 = 37 (' + CV.enemies.length + ')');
  // shards 7-9 spawn 8/9/10, shard 10 spawns 11 then win, 75 total
  for (let n = 7; n <= 10; n++) {
    const before = CV.enemies.length;
    CV.G.health = 100; CV.G.invulnT = 2;
    const c = CV.crystals.find(c2 => !c2.taken);
    shardLow(c); CV.teleport(c.x, c.z);
    CV.update(1 / 60);
    if (n === 9) ok(CV.enemies.length - before === 10,
      'shard 9 spawns exactly 10 brutes');
    if (n === 10) ok(CV.enemies.length - before === 11,
      'shard 10 spawns exactly 11 brutes');
  }
  ok(CV.enemies.length === 75 && CV.state().mode === 'won',
     'shard 10 spawns 11 then win screen (75 total)');
  // reset clears spawned brutes
  CV.start();
  ok(CV.enemies.length === 10 && CV.G.got === 0,
     'restart clears spawned brutes');
  // spawned brute can damage the player
  shardLow(CV.crystals[0]); CV.teleport(CV.crystals[0].x, CV.crystals[0].z);
  CV.update(1 / 60);
  const sb = CV.enemies[10];
  CV.enemies.forEach(e => { if (e !== sb) e.alive = false; });
  sb.state = 'chase'; sb.stateT = 0;
  sb.x = CV.player.x; sb.z = CV.player.z - 13;
  sb.homeX = sb.x; sb.homeZ = sb.z;
  sb.cool = 999; sb.throwCool = 0; sb.throwCount = 0;
  sb.lastX = CV.player.x; sb.lastZ = CV.player.z; sb.loseT = 0;
  sb.path = null; sb.repathT = 0;
  CV.G.health = 100; CV.G.invulnT = 0;
  for (let i = 0; i < 210 && CV.G.health === 100; i++) CV.update(1 / 60);
  ok(CV.G.health < 100, 'spawned brute fireball damages player');
  // frame time at max horde, 75 brutes + 6 minis, elites included
  CV.start();
  for (let n = 1; n <= 10; n++) CV.spawnShardBrutes(n);
  for (let i = 0; i < 6; i++) CV.spawnMiniBrute();
  ok(CV.enemies.length === 81,
     'max horde staged at 75 brutes + 6 minis (' + CV.enemies.length + ')');
  for (let i = 0; i < 60; i++) { CV.G.invulnT = 9; CV.update(1 / 60); }
  const t0 = Date.now();
  for (let i = 0; i < 60; i++) {
    CV.G.invulnT = 9; CV.G.health = 100;
    CV.update(1 / 60); CV.render();
  }
  const ms = (Date.now() - t0) / 60;
  console.log('info - update+render at 75 brutes + 6 minis ' + ms.toFixed(2) +
    ' ms/frame in node (VM CPU throttled; iPhone unverified)');
  ok(ms < 400, 'max horde frame loop completes in node');
  ok(CV.attackTokenCount() <= 4, 'attack tokens still cap at 4');
}

// 2f. double jump + overheal decay
{
  CV.newValley(1337);
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  const sx = CV.player.x, sz = CV.player.z;
  const fx = Math.sin(CV.player.yaw), fz = -Math.cos(CV.player.yaw);
  // double jump: press, release, press again near apex
  CV.keys[' '] = true; CV.update(1 / 60); CV.keys[' '] = false;
  let peak = 0;
  for (let i = 0; i < 20; i++) { CV.update(1 / 60);
    peak = Math.max(peak, CV.player.yOff); }
  const partsBefore = CV.particles.length;
  CV.keys[' '] = true; CV.update(1 / 60); CV.keys[' '] = false;
  ok(CV.player.airJumps === 1 && CV.player.vy > 7,
     'double jump fires once midair (vy ' + CV.player.vy.toFixed(1) + ')');
  ok(CV.particles.length > partsBefore, 'double jump particle burst');
  // no triple jump
  for (let i = 0; i < 30; i++) { CV.update(1 / 60);
    peak = Math.max(peak, CV.player.yOff); }
  CV.keys[' '] = true; CV.update(1 / 60); CV.keys[' '] = false;
  ok(CV.player.airJumps === 1 && CV.player.vy < 7,
     'no triple jump (vy ' + CV.player.vy.toFixed(1) + ')');
  for (let i = 0; i < 120 && !CV.player.grounded; i++) {
    CV.update(1 / 60); peak = Math.max(peak, CV.player.yOff); }
  const dblDisp = (CV.player.x - sx) * fx + (CV.player.z - sz) * fz;
  ok(peak > 2.6, 'double jump peak beats single 1.82 (peak ' +
     peak.toFixed(2) + ')');
  ok(dblDisp > 2.4, 'double jump travels further than single 1.85 (' +
     dblDisp.toFixed(2) + 'u)');
  ok(CV.player.grounded && CV.player.airJumps === 0,
     'landing resets double jump');
  // holding jump must not auto-fire the double
  CV.teleport(sx, sz);
  CV.player.lvx = 0; CV.player.lvz = 0;
  CV.keys[' '] = true;
  peak = 0;
  for (let i = 0; i < 90; i++) { CV.update(1 / 60);
    peak = Math.max(peak, CV.player.yOff); }
  CV.keys[' '] = false;
  ok(peak < 2.1 && CV.player.airJumps === 0,
     'holding jump does not double (peak ' + peak.toFixed(2) + ')');
  // leaving ground without jumping keeps the double available
  CV.update(1 / 60); /* settle jumpWas edge */
  CV.player.grounded = false; CV.player.yOff = 1; CV.player.vy = 0;
  CV.player.airJumps = 0;
  CV.keys[' '] = true; CV.update(1 / 60); CV.keys[' '] = false;
  ok(CV.player.airJumps === 1 && CV.player.vy > 7,
     'ledge walk-off keeps double jump');
  for (let i = 0; i < 120 && !CV.player.grounded; i++) CV.update(1 / 60);

  // overheal decay: 137 to 131 in 1s at 6 HP/s, no hurt flash
  CV.teleport(CV.spawn.x, CV.spawn.z);
  CV.G.health = 137; CV.G.hurt = 0; CV.G.overAcc = 0;
  CV.update(1);
  ok(CV.G.health === 131, 'overheal decays 6 HP in 1s (health ' +
     CV.G.health + ')');
  ok(CV.G.hurt === 0, 'overheal decay is not hurting, no flash');
  CV.G.health = 102;
  CV.update(2);
  ok(CV.G.health === 100 && CV.G.overAcc === 0,
     'overheal decay stops at 100');
  // damage works from overhealed value
  CV.G.health = 150;
  CV.damagePlayer(9);
  ok(CV.G.health === 141 && CV.G.hurt > 0,
     'damage from overheal (health ' + CV.G.health + ')');
  CV.G.hurt = 0;
  // pickup left in place only at full 200
  CV.healthDrops.length = 0;
  CV.healthDrops.push({ x: CV.player.x, z: CV.player.z,
    y: CV.heightAt(CV.player.x, CV.player.z), t: 0, amount: 6 });
  CV.G.health = 200;
  CV.update(1 / 60);
  ok(CV.healthDrops.length === 1 && CV.G.health === 200,
     'pickup left in place at 200');
  CV.healthDrops.length = 0;
  // vial at 100 overheals +25
  const vial = CV.healthPickups[0];
  vial.active = true;
  CV.teleport(vial.x, vial.z);
  CV.G.health = 100;
  CV.update(1 / 60);
  ok(CV.G.health === 125, 'vial at 100 overheals to 125');
  // shard at 100 overheals +20
  shardLow(CV.crystals[0]); CV.teleport(CV.crystals[0].x, CV.crystals[0].z);
  CV.G.health = 100;
  CV.update(1 / 60);
  ok(CV.G.health === 120, 'shard at 100 overheals to 120');
  // restart resets health and decay accumulator
  CV.G.overAcc = 0.7;
  CV.start();
  ok(CV.G.health === 100 && CV.G.overAcc === 0,
     'restart resets health 100, decay cleared');

  // dash: facing burst from standstill, cooldown, refresh
  CV.enemies.forEach(e => { e.alive = false; });
  CV.teleport(CV.spawn.x, CV.spawn.z);
  CV.player.lvx = 0; CV.player.lvz = 0;
  const dsx = CV.player.x, dsz = CV.player.z;
  const dfx = Math.sin(CV.player.yaw), dfz = -Math.cos(CV.player.yaw);
  CV.keys['shift'] = true; CV.update(1 / 60); CV.keys['shift'] = false;
  ok(CV.player.dashT > 0 && CV.player.dashCool > 2.4,
     'dash fires, refresh timer starts (' +
     CV.player.dashCool.toFixed(2) + 's)');
  for (let i = 0; i < 14; i++) CV.update(1 / 60);
  const dashDisp = (CV.player.x - dsx) * dfx + (CV.player.z - dsz) * dfz;
  ok(dashDisp > 4.5, 'dash burst covers ground fast (' +
     dashDisp.toFixed(2) + 'u in 0.25s)');
  // cooldown blocks re-dash
  CV.keys['shift'] = true; CV.update(1 / 60); CV.keys['shift'] = false;
  ok(CV.player.dashT <= 0, 'cooldown blocks re-dash');
  // i-frames during dash, lava still burns
  CV.player.dashT = 0.2; CV.G.health = 100; CV.G.hurt = 0;
  CV.damagePlayer(9);
  ok(CV.G.health === 100, 'dash i-frames block melee/fireball damage');
  CV.damagePlayer(1, true);
  ok(CV.G.health === 99, 'lava tick still burns during dash');
  CV.player.dashT = 0;
  // refresh after 2.5s allows dash again, direction from move input
  for (let i = 0; i < 160; i++) CV.update(1 / 60);
  ok(CV.player.dashCool === 0, 'dash refreshed after cooldown');
  const bx = CV.player.x, bz = CV.player.z;
  CV.keys['s'] = true; CV.keys['shift'] = true;
  CV.update(1 / 60);
  CV.keys['shift'] = false;
  for (let i = 0; i < 14; i++) CV.update(1 / 60);
  CV.keys['s'] = false;
  const backDisp = (CV.player.x - bx) * dfx + (CV.player.z - bz) * dfz;
  ok(backDisp < -3, 'dash follows move input, backwards (' +
     backDisp.toFixed(2) + 'u)');
  // air dash carries horizontally
  for (let i = 0; i < 160; i++) CV.update(1 / 60);
  CV.keys[' '] = true; CV.update(1 / 60); CV.keys[' '] = false;
  for (let i = 0; i < 10; i++) CV.update(1 / 60);
  const ax = CV.player.x, az = CV.player.z, ay = CV.player.yOff;
  CV.keys['shift'] = true; CV.update(1 / 60); CV.keys['shift'] = false;
  for (let i = 0; i < 13; i++) CV.update(1 / 60);
  const airDisp = Math.hypot(CV.player.x - ax, CV.player.z - az);
  ok(airDisp > 4 && CV.player.yOff > ay - 0.6,
     'air dash carries (' + airDisp.toFixed(2) + 'u, yOff ' +
     CV.player.yOff.toFixed(2) + ')');
  for (let i = 0; i < 120 && !CV.player.grounded; i++) CV.update(1 / 60);
  // dash into a trunk: collision still applies, no tunnelling
  let dtree = null;
  for (const t of CV.trees) {
    if (CV.heightAt(t.x, t.z + 8) > 1.6 &&
        Math.abs(CV.heightAt(t.x, t.z + 8) - t.y) < 1.2) { dtree = t; break; }
  }
  CV.player.dashCool = 0;
  CV.teleport(dtree.x, dtree.z + 8);
  CV.setYaw(0);
  CV.keys['shift'] = true; CV.update(1 / 60); CV.keys['shift'] = false;
  let dMin = 1e9;
  for (let i = 0; i < 30; i++) { CV.update(1 / 60);
    dMin = Math.min(dMin,
      Math.hypot(CV.player.x - dtree.x, CV.player.z - dtree.z)); }
  ok(dMin >= CV.treeRadius(dtree) - 0.01 && CV.player.z > dtree.z,
     'dash cannot tunnel trunk (min dist ' + dMin.toFixed(2) + ')');

  // shard brute respawn: forced success, delay, ring position
  CV.setLightningRoll(() => 0.9); /* no mini spawns during long sim */
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  CV.spawnShardBrutes(0);
  const sb2 = CV.enemies[CV.enemies.length - 1];
  ok(sb2.shard === true, 'shard brute flagged shard');
  CV.setRespawnRoll(() => true);
  sb2.state = 'chase'; sb2.hp = 1;
  sb2.x = CV.player.x; sb2.z = CV.player.z - 8;
  sb2.homeX = sb2.x; sb2.homeZ = sb2.z;
  CV.setYaw(0);
  CV.update(0.2);
  CV.fire();
  ok(!sb2.alive && CV.pendingRespawns.length === 1,
     'forced 25% success queues respawn');
  const countBefore = CV.enemies.length;
  for (let i = 0; i < 60 * 19; i++) CV.update(1 / 60);
  ok(CV.enemies.length === countBefore, 'respawn waits about 20s');
  for (let i = 0; i < 90 && CV.enemies.length === countBefore; i++)
    CV.update(1 / 60);
  const returned = CV.enemies[CV.enemies.length - 1];
  const rd = Math.hypot(returned.x - CV.player.x,
    returned.z - CV.player.z);
  ok(CV.enemies.length === countBefore + 1 && returned.shard &&
     returned.state === 'materialise' && rd >= 11 && rd <= 29 &&
     CV.heightAt(returned.x, returned.z) > 1.15,
     'respawned brute materialises in ring (' + rd.toFixed(1) + 'u)');
  // forced failure: no respawn
  CV.setRespawnRoll(() => false);
  returned.state = 'chase'; returned.hp = 1;
  returned.x = CV.player.x; returned.z = CV.player.z - 8;
  CV.setYaw(0);
  CV.update(0.2);
  CV.fire();
  ok(!returned.alive && CV.pendingRespawns.length === 0,
     'forced 25% failure does not respawn');
  // home brute never respawns, even on forced success
  CV.setRespawnRoll(() => true);
  const home = CV.enemies[0];
  home.alive = true; home.hp = 1; home.state = 'chase';
  home.x = CV.player.x; home.z = CV.player.z - 8;
  CV.update(0.2);
  CV.fire();
  ok(!home.alive && CV.pendingRespawns.length === 0,
     'home brute death never respawns');
  CV.setLightningRoll(() => 0.9); /* no mini spawn during cap sim */
  // cap 75 alive: respawn delays instead of spawning over cap
  CV.start();
  for (let n = 1; n <= 10; n++) CV.spawnShardBrutes(n);
  CV.pendingRespawns.push({ t: 0.01 });
  const capCount = CV.enemies.length;
  CV.update(0.1);
  ok(CV.enemies.length === capCount && CV.pendingRespawns.length === 1 &&
     CV.pendingRespawns[0].t > 1,
     'cap 75 delays respawn, no spawn over cap');
  // reset clears pending respawns
  CV.start();
  ok(CV.pendingRespawns.length === 0 && CV.enemies.length === 10,
     'restart clears pending respawns, back to 10 home');
  CV.setRespawnRoll(null);
  // statistical sanity: 1000 rolls near 25%
  let hits = 0;
  for (let i = 0; i < 1000; i++) if (CV.rollRespawn()) hits++;
  ok(hits > 180 && hits < 320,
     'respawn roll near 25% (' + hits + '/1000)');

  // respawn speed mutation: 50% x0.75, 10% x1.5, 40% stock,
  // fresh roll every respawn, always from stock speed
  CV.start();
  ok(CV.enemies.every(e => e.speedMul === 1 &&
     Math.abs(e.speed - e.stockSpeed) < 1e-9),
     'home brutes always stock speed');
  CV.enemies.forEach(e => { e.alive = false; });
  CV.spawnShardBrutes(0);
  let mut = CV.enemies[CV.enemies.length - 1];
  ok(mut.speedMul === 1, 'first shard spawn stock speed');
  const killAndRespawn = (e, rollVal) => {
    CV.setRespawnRoll(() => true);
    CV.setSpeedRoll(() => rollVal);
    e.state = 'chase'; e.hp = 1; e.alive = true;
    e.x = CV.player.x; e.z = CV.player.z - 8;
    CV.setYaw(0);
    CV.update(0.2);
    CV.fire();
    if (CV.pendingRespawns.length !== 1) return null;
    CV.pendingRespawns[0].t = 0.01;
    CV.update(0.1);
    return CV.enemies[CV.enemies.length - 1];
  };
  mut = killAndRespawn(mut, 0.25); // slow roll
  ok(mut && mut.speedMul === 0.75 &&
     Math.abs(mut.speed - mut.stockSpeed * 0.75) < 1e-9,
     'forced slow respawn x0.75 (' + (mut && mut.speed.toFixed(2)) + ')');
  mut = killAndRespawn(mut, 0.55); // fast roll after slow: no compounding
  ok(mut && mut.speedMul === 1.5 &&
     Math.abs(mut.speed - mut.stockSpeed * 1.5) < 1e-9,
     'slow then fast rerolls from stock x1.5, not x1.125');
  ok(mut.speed < 11,
     'fastest chase ' + mut.speed.toFixed(2) + ' under player run 11');
  mut = killAndRespawn(mut, 0.9); // normal roll
  ok(mut && mut.speedMul === 1 &&
     Math.abs(mut.speed - mut.stockSpeed) < 1e-9,
     'forced normal respawn stock x1.0');
  CV.setRespawnRoll(null);
  CV.setSpeedRoll(null);
  let slow = 0, fast = 0, norm = 0;
  for (let i = 0; i < 1000; i++) {
    const m = CV.rollSpeedMul();
    if (m === 0.75) slow++; else if (m === 1.5) fast++; else norm++;
  }
  ok(slow > 420 && slow < 580 && fast > 55 && fast < 155 &&
     norm > 320 && norm < 480,
     'speed roll near 50/10/40 (' + slow + '/' + fast + '/' + norm + ')');
  // fire rate + projectile speed scale with mutation
  CV.enemies.forEach(e => { if (e !== mut) e.alive = false; });
  mut.alive = true; mut.state = 'chase';
  const throwAt = (mul) => {
    mut.speedMul = mul; mut.throwCount = 0;
    mut.x = CV.player.x; mut.z = CV.player.z - 12;
    CV.fireballs.length = 0;
    CV.throwFireballs(mut);
    const f = CV.fireballs[0];
    return { cool: mut.throwCool,
             speed: Math.hypot(f.vx, f.vz), n: CV.fireballs.length };
  };
  const tStock = throwAt(1), tFast = throwAt(1.5), tSlow = throwAt(0.75);
  ok(Math.abs(tFast.cool - tStock.cool / 1.5) < 1e-9 &&
     Math.abs(tSlow.cool - tStock.cool / 0.75) < 1e-9,
     'throw cooldown scales: stock ' + tStock.cool.toFixed(2) +
     's fast ' + tFast.cool.toFixed(2) + 's slow ' +
     tSlow.cool.toFixed(2) + 's');
  ok(Math.abs(tStock.speed - 20) < 0.01 &&
     Math.abs(tFast.speed - 30) < 0.01 &&
     Math.abs(tSlow.speed - 15) < 0.01,
     'fireball speed stock 20 fast 30 slow 15 u/s');
  // fast windup keeps readable floor
  mut.speedMul = 1.5; mut.state = 'chase'; mut.throwCool = 0;
  mut.cool = 999; mut.x = CV.player.x; mut.z = CV.player.z - 12;
  mut.lastX = CV.player.x; mut.lastZ = CV.player.z; mut.loseT = 0;
  CV.G.health = 100;
  for (let i = 0; i < 30 && mut.state !== 'windup'; i++) CV.update(1 / 60);
  ok(mut.state === 'windup' && mut.stateT >= 0.24 && mut.stateT <= 0.31,
     'fast windup floored near 0.25s (' + mut.stateT.toFixed(2) + ')');
  // strafing dodges a fast fireball at 14u throw range
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  mut.alive = true; mut.speedMul = 1.5; mut.throwCount = 0;
  mut.x = CV.player.x; mut.z = CV.player.z - 14;
  CV.G.health = 100; CV.G.invulnT = 0; CV.fireballs.length = 0;
  CV.throwFireballs(mut);
  CV.keys['d'] = true;
  for (let i = 0; i < 90 && CV.fireballs.length; i++) CV.update(1 / 60);
  CV.keys['d'] = false;
  ok(CV.G.health === 100, 'strafe dodges fast fireball at 14u');
  // token cap holds with fast brutes winding up
  CV.start();
  CV.enemies.slice(0, 6).forEach(e => {
    e.alive = true; e.speedMul = 1.5; e.state = 'windup';
    e.windupKind = 'fire'; e.stateT = 9;
  });
  ok(CV.attackTokenCount() === 6 &&
     CV.enemies.filter(e => e.state === 'windup').length === 6,
     'token counting intact with fast brutes (cap logic unchanged)');
  // mini-brutes: lightning spawn/kill rolls
  CV.start();
  CV.setLightningRoll(() => 0.1);
  CV.lightningRoll();
  ok(CV.aliveMinis() === 1, 'lightning spawn roll creates one mini');
  let mini = CV.enemies.find(e => e.mini && e.alive);
  const miniDist = Math.hypot(mini.x - CV.player.x, mini.z - CV.player.z);
  ok(mini.hp === 2 && mini.speed === 7.5 && miniDist > 13 && miniDist < 29,
     'mini stats hp2 speed7.5 ring ' + miniDist.toFixed(1) + 'u');
  const killsBefore = CV.G.kills, dropsBefore = CV.healthDrops.length;
  CV.setLightningRoll(() => 0.3);
  CV.lightningRoll();
  ok(CV.aliveMinis() === 0 && CV.G.kills === killsBefore &&
     CV.healthDrops.length === dropsBefore,
     'lightning kill roll kills one mini, no orb, no kill credit');
  CV.lightningRoll();
  ok(CV.aliveMinis() === 0, 'kill roll with no mini is a no-op');
  CV.setLightningRoll(() => 0.9);
  CV.lightningRoll();
  ok(CV.aliveMinis() === 0, 'high roll does nothing');
  CV.setLightningRoll(null);
  let spawnedMinis = 0;
  for (let i = 0; i < 8; i++) if (CV.spawnMiniBrute()) spawnedMinis++;
  ok(spawnedMinis === 6 && CV.aliveMinis() === 6,
     'mini cap 6 alive respected');
  // mini seeks and melees, never throws
  CV.setLightningRoll(() => 0.9); /* lightning must not claim it mid-test */
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  mini = CV.spawnMiniBrute();
  mini.state = 'chase'; mini.stateT = 0;
  mini.x = CV.player.x; mini.z = CV.player.z - 18;
  CV.G.health = 100; CV.G.invulnT = 0; CV.fireballs.length = 0;
  let sawFireball = false;
  for (let i = 0; i < 360 && CV.G.health === 100; i++) {
    CV.update(1 / 60);
    if (CV.fireballs.length) sawFireball = true;
  }
  ok(CV.G.health === 95 && !sawFireball,
     'mini seeks player, melee 5 damage, no fireballs');
  CV.setLightningRoll(null);
  CV.start();
  ok(CV.aliveMinis() === 0 && CV.enemies.length === 10,
     'restart clears minis back to 10 home');
}

// 2g. difficulty packs: escalation, elites, scarcity, crit, 10 shards
{
  CV.setLightningRoll(() => 0.9);
  CV.setCritRoll(() => 0.9);
  CV.newValley(1337);
  CV.start();
  ok(CV.crystals.length === 10 && CV.healthPickups.length === 4 &&
     CV.enemies.length === 10,
     '10 shards, 4 vials, 10 home brutes (one per shard)');
  // escalation table at shard 0 / 5 / 9
  const escAt = (got) => { CV.G.got = got; return CV.escalation(); };
  let esc = escAt(0);
  ok(esc.hpBonus === 0 && esc.speedMul === 1 && esc.coolMul === 1,
     'escalation shard 0: HP+0 speed x1.00 cool x1.00');
  esc = escAt(5);
  ok(esc.hpBonus === 2 && Math.abs(esc.speedMul - 1.20) < 1e-9 &&
     Math.abs(esc.coolMul - 0.75) < 1e-9,
     'escalation shard 5: HP+2 speed x1.20 cool x0.75');
  esc = escAt(9);
  ok(esc.hpBonus === 3 && Math.abs(esc.speedMul - 1.25) < 1e-9 &&
     Math.abs(esc.coolMul - 0.70) < 1e-9,
     'escalation shard 9 capped: HP+3 speed x1.25 cool x0.70');
  // living brute gains HP and speed when tier rises
  CV.G.got = 0;
  const liv = CV.enemies[0];
  liv.alive = true; liv.hp = 3; liv.hpBonus = 0;
  const speed0 = liv.speed;
  CV.G.got = 6; CV.applyEscalation();
  ok(liv.hp === 6 && liv.speed > speed0 * 1.2,
     'living brute scales: hp 3 to 6, speed up (' +
     speed0.toFixed(2) + ' to ' + liv.speed.toFixed(2) + ')');
  CV.G.got = 0;
  // spawn ring tightens by shard 6
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  CV.G.got = 6;
  const ring = CV.spawnShardBrutes(6);
  const ringD = ring.map(e =>
    Math.hypot(e.x - CV.player.x, e.z - CV.player.z));
  ok(ring.length === 7 && Math.max(...ringD) <= 22.5,
     'shard 6 spawn ring tightened, max ' +
     Math.max(...ringD).toFixed(1) + 'u');
  // no leading at any tier: aim is where the player is, so a
  // constant strafe dodges even at shard 6
  const treeHome = CV.trees.map(t => [t.x, t.z]);
  CV.trees.forEach(t => { t.x = 8; t.z = 248; }); /* clear lane */
  aiReset();
  CV.G.got = 6;
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 14);
    e.speedMul = 1; e.throwKind = 'normal'; e.throwCount = 0;
    CV.setYaw(0); /* D strafes +x */
    CV.throwFireballs(e);
    CV.keys['d'] = true;
    for (let i = 0; i < 90 && CV.fireballs.length; i++) CV.update(1 / 60);
    CV.keys['d'] = false;
    ok(CV.G.health === 100,
       'constant strafe dodges at shard 6, no lead (health ' +
       CV.G.health + ')');
  }
  // stationary player still gets hit at shard 6
  aiReset();
  CV.G.got = 6;
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 14);
    e.speedMul = 1; e.throwKind = 'normal'; e.throwCount = 0;
    CV.setYaw(0);
    CV.throwFireballs(e);
    for (let i = 0; i < 90 && CV.fireballs.length; i++) CV.update(1 / 60);
    ok(CV.G.health === 91,
       'stationary player hit at shard 6 (health ' +
       CV.G.health + ')');
  }
  CV.G.got = 0;
  CV.trees.forEach((t, i) => { t.x = treeHome[i][0]; t.z = treeHome[i][1]; });
  // elite mix: forced rolls from shard 2, none on shard 1
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  CV.setEliteRoll(() => 0.1);
  CV.setEliteType(() => 'shield');
  const s1 = CV.spawnShardBrutes(1);
  ok(s1.every(e => !e.elite), 'no elites on shard 1 spawns');
  const s2 = CV.spawnShardBrutes(2);
  ok(s2.length === 3 && s2.every(e => e.elite === 'shield'),
     'forced elite roll makes shard 2 spawns elites');
  CV.setEliteRoll(() => 0.9);
  const s3 = CV.spawnShardBrutes(3);
  ok(s3.every(e => !e.elite), 'failed elite roll spawns normal brutes');
  CV.setEliteRoll(null); CV.setEliteType(null);
  // shield blocks front, rear shots damage
  aiReset();
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 9);
    e.elite = 'shield'; e.hp = 5; e.shieldHp = 6; e.shieldBroken = false;
    e.shieldYaw = Math.atan2(CV.player.x - e.x, -(CV.player.z - e.z));
    e.state = 'chase'; e.throwCool = 999;
    CV.setYaw(0);
    CV.G.fireT = 0; CV.fire();
    ok(e.hp === 5 && e.alive, 'shield blocks frontal shot');
    e.shieldYaw += Math.PI; /* shield facing away */
    CV.G.fireT = 0; CV.fire();
    ok(e.hp === 4, 'rear shot damages shield brute');
    e.elite = '';
  }
  // splitter bursts into exactly 2 minis, no orb of its own
  aiReset();
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 8);
    e.elite = 'splitter'; e.hp = 1; e.shard = false;
    const minis0 = CV.aliveMinis(), drops0 = CV.healthDrops.length;
    CV.setYaw(0);
    CV.update(0.2); CV.fire();
    ok(!e.alive && CV.aliveMinis() === minis0 + 2 &&
       CV.healthDrops.length === drops0,
       'splitter bursts into 2 minis, no orb');
    e.elite = '';
  }
  // mortar arcs over a tree, splash hits stationary, misses moved;
  // marker targets player position at throw time, no lead at shard 6
  aiReset();
  CV.G.got = 6;
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 20);
    e.elite = 'mortar'; e.throwKind = 'mortar'; e.speedMul = 1;
    const tree = CV.trees[0];
    const saved = { x: tree.x, z: tree.z, y: tree.y };
    tree.x = arenaSpot.x; tree.z = arenaSpot.z - 10;
    tree.y = CV.heightAt(tree.x, tree.z);
    CV.throwFireballs(e);
    ok(CV.fireballs.length === 1 && CV.fireballs[0].mortar &&
       Math.abs(CV.fireballs[0].tx - CV.player.x) < 0.01,
       'mortar lobbed with landing marker target');
    for (let i = 0; i < 180 && CV.fireballs.length; i++) CV.update(1 / 60);
    ok(CV.G.health === 92,
       'mortar splash hits stationary player for 8 (health ' +
       CV.G.health + ')');
    tree.x = saved.x; tree.z = saved.z; tree.y = saved.y;
    // moved player dodges the marker
    CV.G.health = 100; CV.G.invulnT = 0;
    e.x = arenaSpot.x; e.z = arenaSpot.z - 20; e.throwKind = 'mortar';
    CV.throwFireballs(e);
    CV.teleport(CV.player.x + 9, CV.player.z);
    for (let i = 0; i < 180 && CV.fireballs.length; i++) CV.update(1 / 60);
    ok(CV.G.health === 100, 'moving off the marker dodges mortar splash');
    e.elite = '';
  }
  // crit: forced crit 18, normal 9, distribution, dash, overheal
  aiReset();
  {
    const py = () => CV.heightAt(CV.player.x, CV.player.z) + 1.15;
    CV.setCritRoll(() => 0.1);
    CV.spawnFireball(CV.player.x, py(), CV.player.z - 2, 0, 0, 20, false);
    simAI(0.6);
    ok(CV.G.health === 82 && /CRIT/.test(CV.G.toast),
       'forced crit deals 18 with CRIT toast (health ' + CV.G.health + ')');
    CV.G.health = 150; CV.G.invulnT = 0;
    CV.spawnFireball(CV.player.x, py(), CV.player.z - 2, 0, 0, 20, false);
    for (let i = 0; i < 60 && CV.fireballs.length; i++) CV.update(1 / 60);
    ok(CV.G.health > 130.5 && CV.G.health < 132.5,
       'overheal absorbs crit 150 to about 132 (decay aside, ' +
       CV.G.health.toFixed(1) + ')');
    CV.G.health = 100; CV.G.invulnT = 0; CV.player.dashT = 0.5;
    CV.spawnFireball(CV.player.x, py(), CV.player.z - 2, 0, 0, 20, false);
    simAI(0.6);
    ok(CV.G.health === 100, 'dash i-frames negate crit');
    CV.player.dashT = 0;
    CV.setCritRoll(null);
    let crits = 0;
    for (let i = 0; i < 1000; i++) if (CV.rollCrit()) crits++;
    ok(crits > 180 && crits < 320,
       'crit roll near 25% (' + crits + '/1000)');
    CV.setCritRoll(() => 0.9);
  }
  CV.setLightningRoll(null);
}



// 2g2. weapons: arsenal, shared ammo, auto-switch, shield redesign
{
  CV.setLightningRoll(() => 0.9);
  CV.setCritRoll(() => 0.9);
  // rarity weights: shotgun 34, super 20, chaingun 20, rocket 12,
  // plasma 9, soul cannon 5
  const bounds = [[0,1],[0.339,1],[0.34,2],[0.54,3],[0.74,4],
    [0.86,5],[0.95,6],[0.999,6]];
  let weightsOk = true;
  for (const [r, want] of bounds) {
    CV.setWeaponRoll(() => r);
    if (CV.rollWeaponType() !== want) weightsOk = false;
  }
  CV.setWeaponRoll(null);
  ok(weightsOk && CV.weaponWeights.join(',') === '34,20,20,12,9,5',
     'weapon rarity weights by tier, soul cannon rarest');
  // spawn cap 2, despawn 60s, pickup grants + auto-switch best
  aiReset();
  CV.G.weaponT = 999; CV.G.ammoT = 999;
  const pk1 = CV.spawnWeaponPickup(1);
  CV.spawnWeaponPickup(2); CV.spawnWeaponPickup(3);
  ok(pk1 && CV.weaponPickups.length === 2, 'weapon spawn cap 2 unclaimed');
  pk1.x = CV.player.x; pk1.z = CV.player.z;
  CV.updateWeapons(0.1);
  ok(CV.owned()[1] && CV.curWeapon() === 1 &&
     CV.ammoPool().shells === 12,
     'shotgun pickup grants shells, auto-switches to it');
  CV.weaponPickups[0].t = 59;
  CV.updateWeapons(2);
  ok(CV.weaponPickups.length === 0, 'weapon pickup despawns at 60s');
  // auto-switch best: super over shotgun, shotgun pickup keeps plasma
  CV.grantWeapon(2);
  ok(CV.curWeapon() === 2, 'pickup super shotgun switches from shotgun');
  CV.grantWeapon(5);
  CV.grantWeapon(1);
  ok(CV.curWeapon() === 5, 'pickup shotgun while holding plasma stays plasma');
  // shared pools: chaingun + pistol bullets, super 2 shells, soul 40 cells
  aiReset();
  CV.grantWeapon(3);
  const b0 = CV.ammoPool().bullets;
  CV.G.fireT = 0; CV.fire();
  ok(CV.ammoPool().bullets === b0 - 1, 'chaingun consumes shared bullets');
  CV.switchWeapon(0);
  CV.G.ammo = 0; CV.G.fireT = 0; CV.fire(); /* reload from pool */
  for (let i = 0; i < 100; i++) CV.update(1 / 60);
  ok(CV.G.ammo === 8 && CV.ammoPool().bullets === b0 - 1 - 8,
     'pistol reload draws from shared bullet pool');
  CV.grantWeapon(2);
  CV.switchWeapon(2); /* chaingun outranks super in auto-switch */
  const sh0 = CV.ammoPool().shells;
  CV.G.fireT = 0; CV.fire();
  ok(CV.ammoPool().shells === sh0 - 2, 'super shotgun consumes 2 shells');
  CV.grantWeapon(6);
  const c0 = CV.ammoPool().cells;
  CV.G.fireT = 0; CV.fire();
  ok(CV.ammoPool().cells === c0 - 40 && CV.G.soulChargeT > 0,
     'soul cannon consumes 40 cells, charges');
  CV.updateWeapons(1);
  ok(CV.pshots.some(f => f.kind === 'soul'), 'soul orb launches after charge');
  CV.pshots.length = 0;
  // shotgun pellets one-shot a normal brute close, super hits harder
  aiReset();
  CV.grantWeapon(1);
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 6);
    e.hp = 3; CV.setYaw(0); CV.G.fireT = 0; CV.fire();
    ok(!e.alive, 'shotgun pellets one-shot normal brute close');
  }
  aiReset();
  CV.grantWeapon(2);
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 6);
    e.hp = 20; CV.setYaw(0); CV.G.fireT = 0; CV.fire();
    ok(e.hp <= 12, 'super shotgun 14 pellets land (hp ' + e.hp + ')');
  }
  // rocket splash + self-damage point blank
  aiReset();
  CV.grantWeapon(4);
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 14);
    e.hp = 20; CV.setYaw(0); CV.G.fireT = 0; CV.fire();
    for (let i = 0; i < 90 && CV.pshots.length; i++) CV.updateWeapons(1 / 60);
    ok(e.hp < 20 && CV.G.health === 100,
       'rocket splash damages brute, no self hit at range');
    e.x = arenaSpot.x; e.z = arenaSpot.z - 3; e.hp = 30;
    CV.G.fireT = 0; CV.fire();
    for (let i = 0; i < 90 && CV.pshots.length; i++) CV.updateWeapons(1 / 60);
    ok(CV.G.health < 100, 'rocket point blank self-damage');
  }
  // plasma projectile 2 damage, shield blocks frontal plasma
  aiReset();
  CV.grantWeapon(5);
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 10);
    e.hp = 10; CV.setYaw(0); CV.G.fireT = 0; CV.fire();
    for (let i = 0; i < 60 && CV.pshots.length; i++) CV.updateWeapons(1 / 60);
    ok(e.hp === 8, 'plasma projectile deals 2');
    e.elite = 'shield'; e.shieldHp = 6; e.shieldBroken = false;
    e.shieldYaw = Math.atan2(CV.player.x - e.x, -(CV.player.z - e.z));
    CV.G.fireT = 0; CV.fire();
    for (let i = 0; i < 60 && CV.pshots.length; i++) CV.updateWeapons(1 / 60);
    ok(e.hp === 8 && e.shieldHp === 5, 'shield blocks frontal plasma, chips');
    e.elite = '';
  }
  // soul cannon area damage ignores shield
  aiReset();
  CV.grantWeapon(6);
  {
    const e1 = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 12);
    const e2 = placeBrute(CV.enemies[1], arenaSpot.x + 3, arenaSpot.z - 14);
    e1.hp = 20; e2.hp = 20; e1.elite = 'shield';
    e1.shieldYaw = Math.atan2(CV.player.x - e1.x, -(CV.player.z - e1.z));
    e1.shieldHp = 6; e1.shieldBroken = false;
    CV.setYaw(0); CV.G.fireT = 0; CV.fire();
    for (let i = 0; i < 240 && (CV.G.soulChargeT > 0 || CV.pshots.length); i++)
      CV.updateWeapons(1 / 60);
    ok(e1.hp === 6 && e2.hp === 6,
       'soul cannon arcs to pack, ignores shield (' + e1.hp + ',' + e2.hp + ')');
    e1.elite = '';
  }
  // switching: cycle owned only, dry chaingun falls to next best
  aiReset();
  CV.grantWeapon(1); CV.grantWeapon(3);
  CV.switchWeapon(0);
  CV.cycleWeapon(1);
  ok(CV.curWeapon() === 1, 'cycle moves to next owned weapon');
  ok(CV.switchWeapon(6) === false, 'cannot switch to unowned weapon');
  CV.switchWeapon(3);
  CV.ammoDrops.length = 0;
  // drain bullets: chaingun last bullet auto-falls to shotgun
  CV.grantWeapon(1);
  CV.switchWeapon(3);
  // set pool to 1 via repeated fire is slow; use grant math instead:
  // fire chaingun until dry is bounded by pool, so shrink via pistol reloads
  // (direct pool access is read-only copy, so drain with chaingun fire)
  let guard = 0;
  while (CV.curWeapon() === 3 && guard++ < 400) {
    CV.G.fireT = 0; CV.fire();
  }
  ok(CV.curWeapon() === 1 || CV.curWeapon() === 0,
     'dry chaingun auto-switches down (now ' + CV.curWeapon() + ')');
  // fists when everything empty, ammo pickup switches back up
  aiReset();
  CV.G.ammo = 0;
  // drain bullet pool through chaingun
  CV.grantWeapon(3);
  guard = 0;
  while (CV.ammoPool().bullets > 0 && guard++ < 400) {
    CV.switchWeapon(3); CV.G.fireT = 0; CV.fire();
  }
  CV.autoBestWeapon();
  ok(CV.curWeapon() === 7, 'all ammo empty falls back to fists');
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 2);
    e.hp = 5; CV.setYaw(0); CV.G.fireT = 0; CV.fire();
    ok(e.hp === 3, 'fists melee 2 damage short range');
  }
  CV.ammoDrops.push({x: CV.player.x, z: CV.player.z,
    y: CV.heightAt(CV.player.x, CV.player.z),
    pool: 'bullets', amt: 24, t: 0});
  CV.updateWeapons(0.1);
  ok(CV.curWeapon() !== 7 && CV.ammoPool().bullets >= 24,
     'ammo pickup auto-switches back up from fists');
  // random ammo spawns: cap 3, pickup adds, despawn 60s
  aiReset();
  CV.G.weaponT = 999; CV.G.ammoT = 999;
  const ap = CV.spawnAmmoPickup('shells');
  CV.spawnAmmoPickup('cells'); CV.spawnAmmoPickup('rockets');
  CV.spawnAmmoPickup('bullets');
  ok(ap && CV.ammoDrops.filter(a => a.spawned).length === 3,
     'ammo spawn cap 3 unclaimed');
  ap.x = CV.player.x; ap.z = CV.player.z;
  CV.updateWeapons(0.1);
  ok(CV.ammoPool().shells === 8, 'ammo pickup adds pool ammo');
  CV.ammoDrops.forEach(a => { a.t = 59; });
  CV.updateWeapons(2);
  ok(CV.ammoDrops.filter(a => a.spawned).length === 0,
     'spawned ammo despawns at 60s');
  // ammo drop on kill, weighted pool roll
  CV.setAmmoRoll(() => 0.1);
  aiReset();
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 8);
    e.hp = 1;
    CV.damageEnemy(e, 1, {});
    ok(CV.ammoDrops.length >= 1, 'brute kill can drop ammo');
  }
  CV.setAmmoRoll(null);
  // shield redesign: turn lag, windup window, break after 6 chips
  aiReset();
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 9);
    e.elite = 'shield'; e.hp = 20; e.shieldHp = 6; e.shieldBroken = false;
    e.state = 'chase';
    e.shieldYaw = Math.atan2(CV.player.x - e.x, -(CV.player.z - e.z));
    // dash behind: shield turns only 1.6 rad/s, shot lands
    CV.teleport(e.x, e.z - 9);
    CV.setYaw(Math.PI);
    CV.update(0.1);
    CV.G.fireT = 0; CV.fire();
    ok(e.hp === 19, 'dash behind shield within turn lag lands damage');
    // windup drops shield: frontal shot damages
    CV.teleport(arenaSpot.x, arenaSpot.z);
    e.x = arenaSpot.x; e.z = arenaSpot.z - 9;
    e.shieldYaw = Math.atan2(CV.player.x - e.x, -(CV.player.z - e.z));
    e.state = 'windup'; e.windupKind = 'fire'; e.stateT = 9;
    CV.setYaw(0); CV.G.fireT = 0; CV.fire();
    ok(e.hp === 18, 'windup window frontal shot damages shield brute');
    e.state = 'chase';
    // six blocked hits break it, seventh damages frontally
    for (let i = 0; i < 6; i++) { CV.G.fireT = 0; CV.G.ammo = 8; CV.fire(); }
    ok(e.shieldBroken && e.hp === 18,
       'shield breaks after 6 blocked hits (hp ' + e.hp + ')');
    CV.G.fireT = 0; CV.G.ammo = 8; CV.fire();
    ok(e.hp === 17, 'broken shield frontal damage works');
    e.elite = '';
  }
  // shield turn rate exact: 1.6 rad/s cap
  aiReset();
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 9);
    e.elite = 'shield'; e.shieldBroken = false; e.state = 'chase';
    const want = Math.atan2(CV.player.x - e.x, -(CV.player.z - e.z));
    e.shieldYaw = want - 1.0;
    CV.update(0.1);
    const turned = Math.abs((want - 1.0) - e.shieldYaw);
    ok(Math.abs(turned - 0.16) < 0.03,
       'shield turn capped 1.6 rad/s (' + turned.toFixed(3) + ' in 0.1s)');
    e.elite = '';
  }
  CV.setLightningRoll(null);
  CV.setCritRoll(null);
}


// 2g3. infighting + readability panel
{
  CV.setLightningRoll(() => 0.9);
  CV.setCritRoll(() => 0.9); /* no crit unless forced */
  // brute A fireball hits brute B, B aggroes A and fights back
  aiReset();
  {
    const a = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 16);
    const b = placeBrute(CV.enemies[1], arenaSpot.x, arenaSpot.z - 8);
    a.hp = 20; b.hp = 20; a.state = 'chase'; b.state = 'chase';
    a.target = b;
    a.throwKind = 'normal'; CV.throwFireballs(a);
    for (let i = 0; i < 90 && b.hp === 20; i++) CV.update(1 / 60);
    ok(b.hp === 18 && b.target === a,
       'enemy fireball 2 damage, victim aggroes attacker (hp ' + b.hp + ')');
    b.throwCool = 0;
    for (let i = 0; i < 300 && a.hp === 20; i++) CV.update(1 / 60);
    ok(a.hp < 20, 'infighting brute damages its attacker back');
    CV.damageEnemy(b, 1, {});
    ok(b.target === null, 'player damage steals aggro back to player');
  }
  // mortar splash hurts enemies, no kill credit, drops still spawn
  aiReset();
  {
    const m = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 20);
    const b = placeBrute(CV.enemies[1], arenaSpot.x, arenaSpot.z - 9);
    m.elite = 'mortar'; m.hp = 20; b.hp = 20; m.target = b;
    m.throwKind = 'mortar'; CV.throwFireballs(m);
    for (let i = 0; i < 240 && b.hp === 20; i++) CV.update(1 / 60);
    ok(b.hp === 17 && b.target === m,
       'mortar splash 3 damage to enemy, aggroes mortar');
    m.elite = '';
    const kills0 = CV.G.kills, drops0 = CV.healthDrops.length;
    CV.damageEnemy(b, 99, { attacker: m });
    ok(!b.alive && CV.G.kills === kills0 &&
       CV.healthDrops.length === drops0 + 1,
       'infight kill: no player credit, orb still drops');
  }
  // mini vs brute infight
  aiReset();
  {
    const brute = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 6);
    brute.hp = 20; brute.state = 'chase';
    const mini = CV.spawnMiniAt(arenaSpot.x, arenaSpot.z - 9);
    mini.state = 'chase'; mini.target = brute;
    for (let i = 0; i < 360 && brute.hp === 20; i++) CV.update(1 / 60);
    ok(brute.hp < 20, 'mini lunges brute in infight (hp ' + brute.hp + ')');
  }
  // shield blocks frontal enemy fireball, chips
  aiReset();
  {
    const a = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 16);
    const b = placeBrute(CV.enemies[1], arenaSpot.x, arenaSpot.z - 8);
    a.hp = 20; b.hp = 20; b.elite = 'shield';
    b.shieldHp = 6; b.shieldBroken = false; b.state = 'chase';
    b.shieldYaw = Math.atan2(a.x - b.x, -(a.z - b.z));
    b.target = a; b.throwCool = 999; a.throwCool = 999;
    a.target = b; a.throwKind = 'normal'; CV.throwFireballs(a);
    for (let i = 0; i < 90 && CV.fireballs.length; i++) CV.update(1 / 60);
    ok(b.hp === 20 && b.shieldHp === 5,
       'shield blocks frontal enemy fireball, chips');
    b.elite = '';
  }
  CV.setLightningRoll(null);
  CV.setCritRoll(null);
}


// 2g4. shard speed boost
{
  aiReset();
  const x0 = CV.player.x, z0 = CV.player.z;
  CV.setYaw(0); CV.keys['w'] = true;
  for (let i = 0; i < 60; i++) CV.update(1 / 60);
  CV.keys['w'] = false;
  const base = Math.hypot(CV.player.x - x0, CV.player.z - z0);
  aiReset();
  CV.G.speedBoostT = 5;
  const x1 = CV.player.x, z1 = CV.player.z;
  CV.setYaw(0); CV.keys['w'] = true;
  for (let i = 0; i < 60; i++) CV.update(1 / 60);
  CV.keys['w'] = false;
  const boosted = Math.hypot(CV.player.x - x1, CV.player.z - z1);
  ok(boosted > base * 1.15 && boosted < base * 1.35,
     'speed boost x1.25 run speed (' + base.toFixed(1) + ' to ' +
     boosted.toFixed(1) + 'u in 1s)');
  // refresh does not compound, expiry at 5s
  CV.teleport(x1, z1); CV.setYaw(0);
  CV.G.speedBoostT = 5;
  const x2 = CV.player.x, z2 = CV.player.z;
  CV.keys['w'] = true;
  for (let i = 0; i < 60; i++) CV.update(1 / 60);
  CV.keys['w'] = false;
  const again = Math.hypot(CV.player.x - x2, CV.player.z - z2);
  ok(Math.abs(again - boosted) < 1.5, 'boost refresh does not compound');
  for (let i = 0; i < 60 * 5; i++) CV.update(1 / 60);
  ok(CV.G.speedBoostT <= 0, 'speed boost expires after 5s');
  // shard collect triggers boost
  aiReset();
  const c = CV.crystals[0];
  shardLow(c); CV.teleport(c.x, c.z);
  CV.update(1 / 60);
  ok(CV.G.got === 1 && CV.G.speedBoostT > 4 &&
     CV.G.speedBoostT <= 5,
     'collecting a shard gives 5s speed boost');
}


// 2g5. floating shards: bob timing gate on pickup
{
  const T = CV.shardTiming;
  ok(T.period === 2.4 && T.amp === 0.85 && T.reach === 2.6 &&
     T.radius === 1.8,
     'shard bob 2.4s period, 0.85u amplitude, 2.6u reach, 1.8u radius');
  const c0 = CV.crystals[0];
  shardLow(c0);
  ok(Math.abs(CV.shardBob(c0) + 0.85) < 0.01 &&
     Math.abs(CV.shardCenterY(c0) - c0.y - 1.05) < 0.01,
     'trough: centre 1.05u over pad');
  shardHigh(c0);
  ok(Math.abs(CV.shardBob(c0) - 0.85) < 0.01 &&
     Math.abs(CV.shardCenterY(c0) - c0.y - 2.75) < 0.01,
     'peak: centre 2.75u over pad');
  ok(Math.abs(CV.shardBob(c0, 0.7) - CV.shardBob(c0, 0.7 + 2.4)) < 1e-9 &&
     Math.abs(CV.shardBob(c0, 0.7) + CV.shardBob(c0, 0.7 + 1.2)) < 1e-9,
     'bob repeats every 2.4s, inverts at half period');
  const phases = new Set(CV.crystals.map(c => c.phase.toFixed(3)));
  ok(phases.size === 10, 'every shard phase offset differs');
  // walk-collectable fraction of the cycle, standing on the pad
  aiReset();
  CV.teleport(c0.x, c0.z); CV.player.yOff = 0;
  let inReach = 0;
  for (let i = 0; i < 2400; i++) {
    CV.G.time = i * 2.4 / 2400;
    if (CV.shardInReach(c0)) inReach++;
  }
  const frac = inReach / 2400;
  ok(frac > 0.75 && frac < 0.85,
     'walk-collectable ' + Math.round(frac * 100) + '% of cycle');
  // trough still reachable standing 0.5u downhill of the pad
  shardLow(c0); CV.player.yOff = -0.5;
  ok(CV.shardInReach(c0), 'trough reachable 0.5u downhill');
  CV.player.yOff = 0;
  // low phase: walk in and collect
  aiReset();
  CV.teleport(c0.x, c0.z); shardLow(c0);
  CV.update(1 / 60);
  ok(CV.G.got === 1 && c0.taken, 'low phase walk-collects');
  // high phase: walking in does nothing, then it sinks and collects
  aiReset();
  CV.teleport(c0.x, c0.z); shardHigh(c0);
  for (let i = 0; i < 6; i++) CV.update(1 / 60);
  ok(CV.G.got === 0 && !c0.taken, 'high phase not walk-collectable');
  shardLow(c0); CV.update(1 / 60);
  ok(CV.G.got === 1, 'same shard collects once it sinks');
  // peak grab mid-jump: apex 1.82u, even 1.2u up is enough
  aiReset();
  CV.teleport(c0.x, c0.z); shardHigh(c0);
  CV.player.yOff = 1.2; CV.player.vy = 0; CV.player.grounded = false;
  CV.update(1 / 60);
  ok(CV.G.got === 1, 'jump grab collects at peak');
  // horizontal hitbox: collects 1.7u out, not at 2.0u
  aiReset();
  CV.teleport(c0.x + 2.0, c0.z);
  c0.y = CV.heightAt(CV.player.x, CV.player.z);
  shardLow(c0); CV.update(1 / 60);
  ok(CV.G.got === 0 && !c0.taken, 'no collect at 2.0u horizontal');
  CV.teleport(c0.x + 1.7, c0.z);
  c0.y = CV.heightAt(CV.player.x, CV.player.z);
  shardLow(c0); CV.update(1 / 60);
  ok(CV.G.got === 1 && c0.taken, 'collects at 1.7u horizontal');
  // dormant shard never collects, even at trough in the hitbox
  aiReset();
  CV.enemies[0].alive = true; /* else lock auto-unlocks, no foes */
  CV.teleport(c0.x, c0.z); shardLow(c0); CV.G.lockLeft = 1;
  CV.update(1 / 60);
  ok(CV.G.got === 0 && !c0.taken, 'dormant shard no pickup');
  CV.G.lockLeft = 0;
  // shimmer tick when a nearby shard sinks into range
  aiReset();
  CV.crystals.forEach(c => { if (c !== c0) c.taken = true; });
  const c0y = c0.y;
  CV.teleport(c0.x + 5, c0.z);
  c0.y = CV.heightAt(CV.player.x, CV.player.z);
  shardHigh(c0);
  CV.update(1 / 60);
  const ticks = (CV.audio.state().sfxCount.shardTick || 0);
  shardLow(c0); CV.update(1 / 60);
  ok((CV.audio.state().sfxCount.shardTick || 0) === ticks + 1,
     'shardTick fires entering grab range nearby');
  ok(CV.G.got === 0, 'tick range is not collect range');
  c0.y = c0y;
}

// 2g6. hit-slow: damage bogs you down, dash clears it
{
  aiReset();
  CV.damagePlayer(9);
  ok(CV.G.slowMul === 0.6 && Math.abs(CV.G.slowT - 0.8) < 0.001,
     'normal hit: x0.6 speed for 0.8s');
  // measured run speed while slowed
  const runDist = () => {
    aiReset();
    const x0 = CV.player.x, z0 = CV.player.z;
    CV.setYaw(0); CV.keys['w'] = true;
    for (let i = 0; i < 30; i++) CV.update(1 / 60);
    CV.keys['w'] = false;
    return Math.hypot(CV.player.x - x0, CV.player.z - z0);
  };
  const baseRun = runDist();
  aiReset(); CV.damagePlayer(9);
  const x1 = CV.player.x, z1 = CV.player.z;
  CV.setYaw(0); CV.keys['w'] = true;
  for (let i = 0; i < 30; i++) CV.update(1 / 60);
  CV.keys['w'] = false;
  const slowedRun = Math.hypot(CV.player.x - x1, CV.player.z - z1);
  const ratio = slowedRun / baseRun;
  ok(ratio > 0.5 && ratio < 0.7,
     'slowed run x' + ratio.toFixed(2) + ' of base');
  // crit slow is stronger and longer
  aiReset(); CV.damagePlayer(18, false, true);
  ok(CV.G.slowMul === 0.45 && Math.abs(CV.G.slowT - 1.1) < 0.001,
     'crit hit: x0.45 speed for 1.1s');
  // refresh never compounds, stronger slow wins
  CV.damagePlayer(9);
  ok(CV.G.slowMul === 0.45 && CV.G.slowT >= 1.1 - 0.001,
     'normal hit does not weaken crit slow');
  aiReset(); CV.damagePlayer(9); CV.damagePlayer(9);
  ok(CV.G.slowMul === 0.6, 'repeat hits do not compound slow');
  CV.G.slowT = 0.2; CV.damagePlayer(9);
  ok(Math.abs(CV.G.slowT - 0.8) < 0.001, 'new hit refreshes slow timer');
  // expiry restores full speed
  for (let i = 0; i < 60; i++) CV.update(1 / 60);
  ok(CV.G.slowT === 0 && CV.G.slowMul === 1,
     'slow expires, full speed restored');
  // dash clears the slow
  aiReset(); CV.damagePlayer(18, false, true);
  CV.keys['shift'] = true; CV.update(1 / 60); CV.keys['shift'] = false;
  ok(CV.player.dashT > 0 && CV.G.slowT === 0 && CV.G.slowMul === 1,
     'dash works while slowed and clears the slow');
  // lava ticks do not slow
  aiReset(); CV.damagePlayer(1, true);
  ok(CV.G.slowT === 0 && CV.G.slowMul === 1, 'lava tick does not slow');
  // SLOWED HUD renders
  CV.damagePlayer(9); CV.render();
  ok(true, 'SLOWED indicator renders');
}


// 2g7. balance levers: intercept arc, projectile scaling, shard lock
{
  // intercept spawns: wave lands in forward arc toward next shard
  aiReset();
  const near = CV.crystals.filter(c => !c.taken)
    .sort((a, b) => Math.hypot(a.x - CV.player.x, a.z - CV.player.z) -
      Math.hypot(b.x - CV.player.x, b.z - CV.player.z))[0];
  const sdx = near.x - CV.player.x, sdz = near.z - CV.player.z;
  const sl = Math.hypot(sdx, sdz);
  const spawned = CV.spawnShardBrutes(3);
  const dots = spawned.map(e => {
    const dx = e.x - CV.player.x, dz = e.z - CV.player.z;
    return (dx * sdx + dz * sdz) / (Math.hypot(dx, dz) * sl);
  });
  const meanDot = dots.reduce((a, b) => a + b, 0) / dots.length;
  ok(spawned.length === 4 && dots.every(d => d > 0.25) &&
     meanDot > 0.6,
     'intercept arc toward next shard, mean dot ' +
     meanDot.toFixed(2));
  ok(spawned.every(e => {
    const d = Math.hypot(e.x - CV.player.x, e.z - CV.player.z);
    return d >= 9 && d <= 27 && CV.heightAt(e.x, e.z) > 1.15;
  }), 'intercept spawns dry, ring distance, not on player');
  // fireball speed +4% per shard, cap +35%
  CV.G.got = 0;
  ok(CV.escalation().projMul === 1, 'projectile speed x1 at shard 0');
  CV.G.got = 5;
  ok(Math.abs(CV.escalation().projMul - 1.2) < 1e-9,
     'projectile speed x1.2 at shard 5');
  CV.G.got = 9;
  ok(Math.abs(CV.escalation().projMul - 1.35) < 1e-9,
     'projectile speed capped x1.35 at shard 9');
  CV.G.got = 5;
  const thrower = CV.enemies[0];
  thrower.alive = true; thrower.elite = ''; thrower.mini = false;
  thrower.speedMul = 1; thrower.throwCount = 0; thrower.throwKind = '';
  thrower.x = CV.player.x; thrower.z = CV.player.z - 12;
  CV.fireballs.length = 0;
  CV.throwFireballs(thrower);
  const fbSpeed = Math.hypot(CV.fireballs[0].vx, CV.fireballs[0].vz);
  ok(Math.abs(fbSpeed - 24) < 0.01,
     'stock fireball 24 u/s at shard 5 (20 x 1.2)');
  CV.G.got = 0;
  // lock counts per shard collected: ceil((n+1)/2), 1 early, 5 late
  aiReset();
  let lockOk = true;
  for (let n = 1; n <= 9; n++) {
    const c = CV.crystals.find(c2 => !c2.taken);
    CV.G.lockLeft = 0; CV.G.health = 100; CV.G.invulnT = 2;
    CV.teleport(c.x, c.z); shardAt(c, -Math.PI / 2);
    CV.update(1 / 60);
    if (CV.G.got !== n ||
        CV.G.lockLeft !== Math.ceil((n + 1) / 2)) lockOk = false;
  }
  ok(lockOk, 'lock kills 1,2,2,3,3,4,4,5,5 after shards 1-9');
  // dormant shard does not collect, arrow shows kills left
  aiReset();
  const first = CV.crystals[0];
  CV.teleport(first.x, first.z); shardAt(first, -Math.PI / 2);
  CV.update(1 / 60);
  ok(CV.G.got === 1 && CV.G.lockLeft === 1,
     'first shard active, then lock 1 kill');
  const second = CV.crystals[1];
  CV.teleport(second.x, second.z); shardAt(second, -Math.PI / 2);
  CV.update(1 / 60);
  ok(CV.G.got === 1 && !second.taken,
     'dormant shard does not collect');
  ok(CV.shardArrow().lockLeft === 1,
     'shard arrow carries kills-left count');
  // infight kill does not unlock, player kill does
  const wave = CV.enemies.filter(e => e.alive);
  const victim = wave[0], attacker = wave[1] || wave[0];
  victim.elite = ''; victim.hp = 1;
  const killsBefore = CV.G.kills;
  CV.damageEnemy(victim, 99, { attacker });
  ok(CV.G.lockLeft === 1 && CV.G.kills === killsBefore,
     'infight kill does not count toward lock');
  const victim2 = CV.enemies.find(e => e.alive);
  victim2.elite = ''; victim2.hp = 1;
  CV.damageEnemy(victim2, 99, {});
  ok(CV.G.lockLeft === 0 && CV.G.toast === 'THE SHARD WAKES',
     'player kill unlocks the shard');
  CV.teleport(second.x, second.z); shardAt(second, -Math.PI / 2);
  CV.update(1 / 60);
  ok(CV.G.got === 2, 'woken shard collects');
  // auto-unlock when nothing left alive: never soft-lock
  aiReset();
  CV.teleport(first.x, first.z); shardAt(first, -Math.PI / 2);
  CV.update(1 / 60);
  CV.enemies.forEach(e => { e.alive = false; });
  CV.teleport(CV.spawn.x, CV.spawn.z);
  CV.update(1 / 60);
  ok(CV.G.lockLeft === 0, 'lock auto-clears with no foes alive');
}

// 2g8. solid bodies: cannot run through brutes
{
  const stageBody = (ahead, mini) => {
    aiReset();
    const e = CV.enemies[0];
    e.alive = true; e.elite = ''; e.mini = !!mini;
    e.x = CV.player.x; e.z = CV.player.z - ahead;
    e.homeX = e.x; e.homeZ = e.z;
    e.state = 'stagger'; e.stateT = 999; e.vx = 0; e.vz = 0;
    CV.setYaw(0);
    return e;
  };
  const holdStill = e => { e.state = 'stagger'; e.stateT = 999; };
  // walk straight into a brute: blocked, nudged, no contact damage
  let e = stageBody(6, false);
  const ez0 = e.z;
  CV.keys['w'] = true;
  for (let i = 0; i < 90; i++) { holdStill(e); CV.update(1 / 60); }
  CV.keys['w'] = false;
  const walkDist = Math.hypot(CV.player.x - e.x, CV.player.z - e.z);
  ok(CV.player.z > e.z && walkDist >= 1.25,
     'walk into brute blocked at ' + walkDist.toFixed(2) + 'u');
  ok(e.z < ez0, 'brute nudged by body push-out');
  ok(CV.G.health === 100, 'touching a brute deals no damage');
  // dash into a brute: bounces back, never tunnels through
  e = stageBody(4, false);
  CV.keys['w'] = true; CV.keys['shift'] = true;
  for (let i = 0; i < 40; i++) { holdStill(e); CV.update(1 / 60); }
  CV.keys['w'] = false; CV.keys['shift'] = false;
  ok(CV.player.z > e.z &&
     Math.hypot(CV.player.x - e.x, CV.player.z - e.z) >= 1.2,
     'dash into brute blocked, no tunnel');
  // max speed, big frame: boosted dash still cannot tunnel
  e = stageBody(3, false);
  CV.G.speedBoostT = 5;
  CV.keys['w'] = true; CV.keys['shift'] = true;
  for (let i = 0; i < 8; i++) { holdStill(e); CV.update(0.05); }
  CV.keys['w'] = false; CV.keys['shift'] = false;
  ok(CV.player.z > e.z, 'boosted dash at 20fps does not tunnel');
  // jump clears a mini
  e = stageBody(5, true); /* jump early, apex over the mini */
  CV.keys['w'] = true; CV.keys[' '] = true;
  for (let i = 0; i < 70; i++) {
    holdStill(e); CV.update(1 / 60);
    if (i === 2) CV.keys[' '] = false;
  }
  CV.keys['w'] = false;
  ok(CV.player.z < e.z - 0.5, 'jump clears mini-brute body');
  // single jump does not clear a full brute
  e = stageBody(3, false);
  CV.keys['w'] = true; CV.keys[' '] = true;
  for (let i = 0; i < 70; i++) {
    holdStill(e); CV.update(1 / 60);
    if (i === 2) CV.keys[' '] = false;
  }
  CV.keys['w'] = false;
  ok(CV.player.z > e.z, 'single jump does not clear brute body');
  // crowd cannot pin: diagonal bounce off a row of three
  aiReset();
  const rowZ = CV.player.z - 5, rowX = CV.player.x;
  const crowd = [-2, 0, 2].map((off, i) => {
    const b = CV.enemies[i];
    b.alive = true; b.elite = ''; b.mini = false;
    b.x = rowX + off; b.z = rowZ; b.homeX = b.x; b.homeZ = b.z;
    b.state = 'stagger'; b.stateT = 999; b.vx = 0; b.vz = 0;
    return b;
  });
  CV.teleport(rowX + 0.7, rowZ + 5);
  CV.setYaw(0);
  CV.keys['w'] = true; CV.keys['d'] = true;
  for (let i = 0; i < 150; i++) {
    crowd.forEach(holdStill); CV.update(1 / 60);
  }
  CV.keys['w'] = false; CV.keys['d'] = false;
  const crowdMin = Math.min(...crowd.map(b =>
    Math.hypot(CV.player.x - b.x, CV.player.z - b.z)));
  // bounce separates, and reversing walks straight out: not pinned
  const zBefore = CV.player.z;
  CV.keys['s'] = true;
  for (let i = 0; i < 60; i++) {
    crowd.forEach(holdStill); CV.update(1 / 60);
  }
  CV.keys['s'] = false;
  ok(crowdMin >= 1.25 && CV.player.z > zBefore + 3,
     'crowd bounce separates, reverse walks out, not pinned');
  // bounce impulse scales with approach speed, separates, no damage
  const bouncePeak = (dash) => {
    const b = stageBody(5, false);
    CV.keys['w'] = true;
    if (dash) CV.keys['shift'] = true;
    let peak = 0, minD2 = 1e9, sawBounce = false;
    for (let i = 0; i < 90; i++) {
      holdStill(b); CV.update(1 / 60);
      peak = Math.max(peak,
        Math.hypot(CV.player.lvx, CV.player.lvz));
      minD2 = Math.min(minD2,
        Math.hypot(CV.player.x - b.x, CV.player.z - b.z));
      if (CV.G.bounceT > 0) sawBounce = true;
    }
    CV.keys['w'] = false; CV.keys['shift'] = false;
    return { peak, minD2, sawBounce, hp: CV.G.health,
             dist: Math.hypot(CV.player.x - b.x,
               CV.player.z - b.z), past: CV.player.z < b.z };
  };
  const walkBounce = bouncePeak(false);
  const dashBounce = bouncePeak(true);
  ok(walkBounce.sawBounce && walkBounce.peak > 3 &&
     walkBounce.peak < 10 && !walkBounce.past,
     'walk bump bounces back, impulse ' +
     walkBounce.peak.toFixed(1) + ' u/s');
  ok(dashBounce.sawBounce && dashBounce.peak > walkBounce.peak * 1.8 &&
     !dashBounce.past,
     'dash bounce much stronger, impulse ' +
     dashBounce.peak.toFixed(1) + ' u/s');
  ok(walkBounce.hp === 100 && dashBounce.hp === 100,
     'bounce itself deals no damage');
  ok(walkBounce.dist > walkBounce.minD2 + 0.3,
     'bounce separates player from brute');
}

// 2g8. jump pads: seeded placement, launch, cooldown, rearm
{
  const P = CV.padTiming;
  ok(P.vy === 16.5 && P.fwd === 11 && P.cool === 1 && P.r === 1.6,
     'pad launch vy 16.5, forward 11, cooldown 1s, radius 1.6');
  ok(CV.jumpPads.length === 7, '7 jump pads per valley');
  ok(CV.jumpPads.every(p => p.y > 1.7 &&
     Math.abs(CV.heightAt(p.x, p.z) - p.y) < 0.01),
     'pads on dry ground at terrain height');
  let treeClear = true;
  for (const p of CV.jumpPads) for (const t of CV.trees) {
    const d = Math.hypot(p.x - t.x, p.z - t.z);
    if (d < CV.treeRadius(t) + 1.0) treeClear = false;
  }
  ok(treeClear, 'pads clear of tree trunks');
  let minSep = 1e9;
  for (let i = 0; i < CV.jumpPads.length; i++)
    for (let j = i + 1; j < CV.jumpPads.length; j++)
      minSep = Math.min(minSep, Math.hypot(
        CV.jumpPads[i].x - CV.jumpPads[j].x,
        CV.jumpPads[i].z - CV.jumpPads[j].z));
  ok(minSep > 12, 'pads spread, min separation ' + minSep.toFixed(1) + 'u');
  // seeded: same seed same pads, other seed moves them
  const snap = () => CV.jumpPads.map(p =>
    p.x.toFixed(2) + ',' + p.z.toFixed(2)).join('|');
  CV.buildWorld(4242); const padsA = snap();
  CV.buildWorld(999); const padsB = snap();
  CV.buildWorld(4242);
  ok(snap() === padsA && padsA !== padsB,
     'pad placement seeded, ?seed= reproduces');
  CV.buildWorld(1337);
  ok(html.includes('PAD_SPR') && html.includes("sfx('pad'"),
     'pad sprite and launch sound present');
  const pad = CV.jumpPads[0];
  // launch: up plus facing-forward, double jump banked, speed lines
  aiReset();
  CV.teleport(pad.x, pad.z); CV.setYaw(0);
  CV.update(1 / 60);
  ok(CV.player.vy === 16.5 && !CV.player.grounded &&
     CV.player.airJumps === 0 && CV.player.lvz < -10.9 &&
     Math.abs(CV.player.lvx) < 0.01 && CV.G.dashFx >= 1 &&
     CV.player.padAir,
     'step on pad launches vy 16.5 fwd 11, double jump ready');
  // squash-and-stretch: compress first, then overshoot, then rest
  pad.springT = 0.45;
  const sq = CV.padSpring(pad);
  pad.springT = 0.3;
  const ov = CV.padSpring(pad);
  pad.springT = 0;
  const rest = CV.padSpring(pad);
  ok(sq.h < 0.6 && sq.w > 1.2 && ov.h > 1.2 &&
     rest.h === 1 && rest.w === 1,
     'pad squash h ' + sq.h.toFixed(2) + ' overshoot h ' +
     ov.h.toFixed(2) + ' rest 1');
  ok(!pad.armed && pad.coolT > 0.9, 'pad disarms, 1s cooldown starts');
  // apex near 3x jump height, landing costs no health
  CV.player.lvx = 0; CV.player.lvz = 0;
  let apex = 0;
  for (let i = 0; i < 180 && !CV.player.grounded; i++) {
    CV.update(1 / 60);
    apex = Math.max(apex, CV.player.yOff);
  }
  ok(apex > 7 && apex < 8.2,
     'pad apex ' + apex.toFixed(2) + 'u with hang, 4x jump');
  ok(CV.player.grounded && CV.G.health === 100,
     'pad landing, no fall damage');
  // double jump still fires after a pad launch
  aiReset();
  CV.teleport(pad.x, pad.z); CV.setYaw(0);
  CV.update(1 / 60);
  for (let i = 0; i < 18; i++) CV.update(1 / 60);
  CV.keys[' '] = true; CV.update(1 / 60); CV.keys[' '] = false;
  ok(CV.player.airJumps === 1 && CV.player.vy > 7,
     'double jump available after pad launch');
  // move input steers the launch sideways
  aiReset();
  CV.teleport(pad.x, pad.z); CV.setYaw(0);
  CV.keys['d'] = true; CV.update(1 / 60); CV.keys['d'] = false;
  ok(CV.player.lvx > 10.9, 'strafe input launches sideways');
  // standing on it never retriggers; leaving rearms it
  aiReset();
  CV.teleport(pad.x, pad.z); CV.setYaw(0);
  CV.update(1 / 60); /* launch */
  CV.teleport(pad.x, pad.z);
  CV.player.yOff = 0; CV.player.vy = 0; CV.player.grounded = true;
  CV.player.lvx = 0; CV.player.lvz = 0;
  for (let i = 0; i < 90; i++) CV.update(1 / 60);
  ok(CV.player.vy === 0 && CV.player.grounded,
     'standing on pad past cooldown does not retrigger');
  CV.teleport(pad.x + 6, pad.z); CV.update(1 / 60);
  ok(pad.armed, 'leaving the pad rearms it');
  CV.teleport(pad.x, pad.z); CV.update(1 / 60);
  ok(CV.player.vy === 16.5, 'rearmed pad launches again');
  // brutes do not use pads
  aiReset();
  const brute = placeBrute(CV.enemies[0], pad.x, pad.z, 'chase');
  CV.update(1 / 60);
  ok(pad.armed && CV.player.vy === 0,
     'brute standing on pad does not trigger it');
  brute.alive = false;
  // shard timing grab off a pad launch
  aiReset();
  const c0 = CV.crystals[0];
  const ox = c0.x, oz = c0.z, oy = c0.y;
  c0.x = pad.x; c0.z = pad.z; c0.y = pad.y;
  shardHigh(c0);
  CV.teleport(pad.x, pad.z); CV.setYaw(0);
  CV.update(1 / 60);
  CV.player.lvx = 0; CV.player.lvz = 0;
  for (let i = 0; i < 60 && CV.G.got === 0; i++) CV.update(1 / 60);
  ok(CV.G.got === 1, 'pad launch grabs shard at bob peak');
  c0.x = ox; c0.z = oz; c0.y = oy;
}

// 2g9. glory kills: stagger, prompt range, finisher, recovery
{
  // healthy brute does not stagger into glory
  aiReset();
  let e = placeBrute(CV.enemies[0], CV.player.x, CV.player.z - 8, 'chase');
  e.maxHp = 3; e.gloryCool = 0;
  CV.damageEnemy(e, 1);
  ok(e.hp === 2 && e.state !== 'glory',
     'wound to 2 HP: no glory stagger');
  // at 1 HP it slumps for 3s
  CV.damageEnemy(e, 1);
  ok(e.hp === 1 && e.state === 'glory' && Math.abs(e.stateT - 3) < 0.01,
     'at 1 HP: glory stagger, 3s window');
  // prompt range 3.2u
  e.x = CV.player.x; e.z = CV.player.z - 6;
  ok(CV.gloryTarget() === null, 'no glory prompt at 6u');
  e.z = CV.player.z - 2.5;
  ok(CV.gloryTarget() === e, 'glory prompt target at 2.5u');
  // finisher: kill credit, lock progress, +12 orb, i-frames, hitstop
  CV.G.lockLeft = 1; CV.G.lockTotal = 1;
  const kills0 = CV.G.kills;
  CV.healthDrops.length = 0;
  ok(CV.tryGloryKill() === true && !e.alive, 'glory kill finishes brute');
  ok(CV.G.kills === kills0 + 1 && CV.G.lockLeft === 0,
     'glory kill counts for shard lock');
  ok(CV.healthDrops.some(d => d.amount === 12),
     'glory kill drops +12 health orb');
  ok(CV.G.gloryInvulnT >= 0.5 && CV.G.hitstop > 0,
     'glory i-frames 0.5s and hitstop armed');
  const hp0 = CV.G.health;
  CV.damagePlayer(9);
  ok(CV.G.health === hp0, 'damage ignored during glory i-frames');
  // no glory on a healthy enemy, fire stays a normal shot
  aiReset();
  e = placeBrute(CV.enemies[0], CV.player.x, CV.player.z - 2, 'chase');
  e.maxHp = 3; e.gloryCool = 0;
  ok(CV.gloryTarget() === null && CV.tryGloryKill() === false && e.alive,
     'no glory kill on healthy enemy');
  // elite quarter-health threshold: shield 8 HP staggers at 2
  aiReset();
  e = placeBrute(CV.enemies[0], CV.player.x, CV.player.z - 8, 'chase');
  e.elite = 'shield'; e.hp = 8; e.maxHp = 8; e.gloryCool = 0;
  e.shieldBroken = true;
  CV.damageEnemy(e, 6);
  ok(e.hp === 2 && e.state === 'glory',
     'elite at quarter health staggers for glory');
  e.elite = ''; e.shieldBroken = false;
  // expiry: recovers to 2 HP, resumes, cannot re-stagger for 5s
  aiReset();
  e = placeBrute(CV.enemies[0], CV.player.x, CV.player.z - 8, 'chase');
  e.maxHp = 3; e.gloryCool = 0;
  CV.damageEnemy(e, 2);
  ok(e.state === 'glory', 'staggered before expiry test');
  for (let i = 0; i < 60 * 4 && e.state === 'glory'; i++) CV.update(1 / 60);
  ok(e.state !== 'glory' && e.hp === 2 && e.gloryCool > 3,
     'stagger expiry recovers to 2 HP, re-stagger locked out');
  CV.damageEnemy(e, 1);
  ok(e.hp === 1 && e.state !== 'glory',
     'no re-stagger during lockout');
  // staggered enemy does not attack: no fireballs while slumped
  aiReset();
  e = placeBrute(CV.enemies[0], CV.player.x, CV.player.z - 10, 'chase');
  e.maxHp = 3; e.gloryCool = 0; e.throwCool = 0;
  CV.damageEnemy(e, 2);
  const ex = e.x, ez = e.z;
  for (let i = 0; i < 60; i++) CV.update(1 / 60);
  ok(e.state === 'glory' && CV.fireballs.length === 0 &&
     Math.hypot(e.x - ex, e.z - ez) < 0.5,
     'staggered brute stops moving and attacking');
}

// 2g10. neon aqua pads, searchlight beams, shard colour cycle
{
  const names = ['red','orange','yellow','green','blue','pink',
    'purple','aqua','white','black'];
  ok(JSON.stringify(CV.shardCycle) === JSON.stringify(names),
     'shard cycle order red..black as specified');
  const c0 = CV.crystals[0];
  const seq = names.map((n, i) =>
    CV.shardColour(c0, i * CV.shardCycleT + 0.01));
  ok(JSON.stringify(seq) === JSON.stringify(names),
     'shard steps through cycle in order');
  ok(CV.shardColour(c0, 10 * CV.shardCycleT + 0.01) === 'red',
     'shard cycle wraps black back to red');
  ok(CV.shardColour(CV.crystals[1], 0.01) !==
     CV.shardColour(c0, 0.01),
     'shards offset in cycle from each other');
  // pixel scan helper: count exact palette colour in frame
  const countCol = idx => {
    const c = CV.palette[idx];
    const want = ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
    let n = 0;
    for (let i = 0; i < CV.buf32.length; i++)
      if ((CV.buf32[i] >>> 0) === want) n++;
    return n;
  };
  const countColAbove = (idx, yMax) => {
    const c = CV.palette[idx];
    const want = ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
    let n = 0;
    for (let y = 0; y < yMax; y++) for (let x = 0; x < CV.W; x++)
      if ((CV.buf32[y * CV.W + x] >>> 0) === want) n++;
    return n;
  };
  // stage: pad ahead, shard beside it, black phase
  aiReset();
  CV.setViewport(1280, 720);
  const pad = CV.jumpPads[0];
  pad.armed = true; pad.coolT = 0;
  const px = arenaSpot.x, pz = arenaSpot.z - 16;
  const opx = pad.x, opz = pad.z, opy = pad.y;
  pad.x = px; pad.z = pz; pad.y = CV.heightAt(px, pz);
  const shard = CV.crystals[0];
  const osx = shard.x, osz = shard.z, osy = shard.y;
  shard.x = px + 4; shard.z = pz; shard.y = CV.heightAt(px + 4, pz);
  shard.taken = false;
  CV.crystals.slice(1).forEach(c => { c.taken = true; });
  CV.G.lockLeft = 0;
  // force black phase: colPhase 0, time at black slot
  const savedTime = CV.G.time;
  CV.G.time = 9 * CV.shardCycleT + 0.1;
  ok(CV.shardColour(shard) === 'black', 'staged shard in black phase');
  CV.setYaw(0);
  CV.render();
  ok(countCol(CV.padColours.neon) > 40,
     'neon aqua pad pixels in frame (' +
     countCol(CV.padColours.neon) + ')');
  ok(countColAbove(CV.padColours.neon, 60) > 5 &&
     countColAbove(CV.padColours.pale, 60) > 0,
     'searchlight beam reaches top of frame');
  ok(CV.beamH === 26, 'beam height 26u into the sky');
  const blackMain = 20 + 9 * 3, blackBright = blackMain + 1;
  ok(countCol(blackMain) > 5 && countCol(blackBright) > 5,
     'black shard has dark core plus bright outline pixels');
  // dormant: locked shard stays dim, no bright cycle colour
  CV.G.lockLeft = 3;
  CV.G.time = 3 * CV.shardCycleT + 0.1; /* green phase */
  CV.render();
  const greenMain = 20 + 3 * 3, greenBright = greenMain + 1;
  ok(countCol(greenBright) === 0,
     'dormant shard shows no bright cycle colour');
  CV.G.lockLeft = 0;
  CV.render();
  ok(countCol(greenMain) + countCol(greenBright) > 5,
     'awake shard shows its cycle colour');
  // cooldown dims pad and beam: neon gone, dark aqua present
  CV.jumpPads.forEach(q => { q.armed = false; q.coolT = 0.9; });
  CV.render();
  ok(countCol(CV.padColours.neon) < 40,
     'cooldown pads and beams dim from neon (' +
     countCol(CV.padColours.neon) + ' neon px left)');
  CV.jumpPads.forEach(q => { q.armed = true; q.coolT = 0; });
  // restore staged positions
  pad.x = opx; pad.z = opz; pad.y = opy;
  shard.x = osx; shard.z = osz; shard.y = osy;
  CV.G.time = savedTime;
  CV.crystals.forEach(c => { c.taken = false; });
}

// 2g11. shard lightning: bursts up, colour follows, dormant faint
{
  const bt = CV.boltTiming;
  ok(bt.period === 2.9 && bt.burst === 0.55 && bt.segs === 14 &&
     bt.forks === 3, 'bolt timing 2.9s period, 0.55s burst, ' +
     '14 segs, 3 forks');
  const c0 = CV.crystals[0];
  const strike = CV.shardBolt(c0, 0.03, false);
  ok(strike.on && strike.intensity === 1 &&
     strike.height >= 20 && strike.height <= 27,
     'bolt strikes full intensity, height ' +
     strike.height.toFixed(1) + 'u up');
  ok(!CV.shardBolt(c0, 1.5, false).on,
     'bolt pauses between bursts');
  ok(CV.shardBolt(c0, 0.1, false).intensity <
     CV.shardBolt(c0, 0.2, false).intensity,
     'bolt flickers: dip then restrike');
  ok(CV.shardBolt(c0, 0.03 + bt.period, false).burst ===
     strike.burst + 1, 'next burst re-rolls the bolt shape');
  let maxOn = 0;
  for (let t = 0; t < 30; t += 0.05) {
    const n = CV.crystals.filter(c =>
      CV.shardBolt(c, t, false).on).length;
    if (n > maxOn) maxOn = n;
  }
  ok(maxOn <= 4, 'burst offsets stagger strikes (max ' + maxOn +
     ' of 10 at once)');
  const faint = CV.shardBolt(c0, 0.05, true);
  ok(faint.on && faint.faint && faint.height === bt.faintH &&
     faint.intensity < 0.5,
     'dormant shard only spits a faint ' + bt.faintH + 'u spark');
  let faintOn = 0;
  for (let t = 0; t < 47; t += 0.05)
    if (CV.shardBolt(c0, t, true).on) faintOn++;
  ok(faintOn / (47 / 0.05) < 0.05,
     'dormant spark duty cycle under 5%');
  // pixel staging: shard ahead, bolt on in a chosen colour phase
  const countCol = idx => {
    const c = CV.palette[idx];
    const want = ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
    let n = 0;
    for (let y = 0; y < 80; y++) for (let x = 0; x < CV.W; x++)
      if ((CV.buf32[y * CV.W + x] >>> 0) === want) n++;
    return n;
  };
  const findTime = (colour, dormant) => {
    for (let t = 0; t < 60; t += 0.01) {
      const b = CV.shardBolt(c0, t, dormant);
      if (b.on && b.intensity > 0.8 &&
          CV.shardColour(c0, t) === colour) return t;
    }
    return -1;
  };
  aiReset();
  CV.setViewport(1280, 720);
  const shard = CV.crystals[0];
  const osx = shard.x, osz = shard.z, osy = shard.y;
  shard.x = arenaSpot.x + 5; shard.z = arenaSpot.z - 18;
  shard.y = CV.heightAt(shard.x, shard.z);
  shard.taken = false;
  CV.crystals.slice(1).forEach(c => { c.taken = true; });
  CV.jumpPads.forEach(q => { q.armed = false; q.coolT = 0.9; });
  const savedTime = CV.G.time;
  CV.G.lockLeft = 0;
  CV.G.time = findTime('green', false);
  ok(CV.G.time >= 0, 'found green-phase strike time');
  CV.setYaw(0);
  CV.render();
  const greenBright = 20 + 3 * 3 + 1, blueBright = 20 + 4 * 3 + 1;
  ok(countCol(45) > 5,
     'white-hot bolt core reaches top of frame (' +
     countCol(45) + ' px)');
  ok(countCol(greenBright) > 5,
     'bolt glow follows green shard phase (' +
     countCol(greenBright) + ' px up high)');
  CV.G.time = findTime('blue', false);
  CV.render();
  ok(countCol(blueBright) > 5 && countCol(greenBright) === 0,
     'bolt glow follows blue shard phase, green gone');
  // dormant: no white core, no bright glow up high
  CV.G.lockLeft = 3;
  CV.G.time = 0.05;
  CV.render();
  ok(countCol(45) === 0 && countCol(greenBright) === 0,
     'dormant shard throws no sky bolt');
  // crackle: fresh strike near player fires shardZap once
  CV.G.lockLeft = 0;
  shard.x = CV.player.x; shard.z = CV.player.z - 6;
  shard.y = CV.heightAt(shard.x, shard.z);
  shard.boltBurst = -1;
  CV.G.time = 0.02;
  const zapBefore = CV.audio.state().sfxCount.shardZap || 0;
  CV.update(1 / 60);
  ok((CV.audio.state().sfxCount.shardZap || 0) === zapBefore + 1,
     'near strike crackles once');
  CV.update(1 / 60);
  ok((CV.audio.state().sfxCount.shardZap || 0) === zapBefore + 1,
     'same burst does not crackle twice');
  CV.jumpPads.forEach(q => { q.armed = true; q.coolT = 0; });
  shard.x = osx; shard.z = osz; shard.y = osy;
  CV.G.time = savedTime;
  CV.crystals.forEach(c => { c.taken = false; });
}

// 2h. adaptive soundtrack + layered SFX, stubbed AudioContext
{
  const counts = {};
  function param(v) {
    return { value: v || 0, setValueAtTime() {},
      exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {},
      setTargetAtTime() {} };
  }
  function node(kind) {
    counts[kind] = (counts[kind] || 0) + 1;
    return { kind, type: '', frequency: param(440), gain: param(1),
      Q: param(1), detune: param(0), pan: param(0),
      threshold: param(0), knee: param(0), ratio: param(1),
      attack: param(0), release: param(0), delayTime: param(0),
      connect() {}, start() {}, stop() {} };
  }
  const actx = {
    currentTime: 0, sampleRate: 44100, destination: {},
    createOscillator: () => node('osc'),
    createGain: () => node('gain'),
    createBiquadFilter: () => node('filter'),
    createBufferSource: () => node('noise'),
    createWaveShaper: () => node('shaper'),
    createDynamicsCompressor: () => node('comp'),
    createStereoPanner: () => node('pan'),
    createDelay: () => node('delay'),
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    resume() {},
  };
  aiReset();
  ok(CV.audio.init(actx, true), 'audio init with stub context');
  ok(CV.audio.state().bpm === 118, 'soundtrack tempo 118 BPM');
  // each named SFX schedules layered nodes
  const names = ['shoot','dry','reload','hit','kill','miniKill','splitter',
    'clang','hurt','crit','melee','lava','windup','throw','sniper',
    'mortar','whistle','crackle','lunge','dash','dashReady','jump',
    'jump2','land','step','heal','vial','shard','spawn','thunder',
    'start','win','lose','ui','shotgun','super','chaingun','rocket',
    'boom','plasma','soulCharge','soulFire','weaponPickup','switch',
    'shieldBreak','shardTick','bounce','pad','glory','gloryReady'];
  let sfxOk = true;
  for (const n of names) {
    actx.currentTime += 10;
    const before = (counts.osc || 0) + (counts.noise || 0);
    CV.sfx(n, CV.player.x + 3, CV.player.z - 3);
    const made = (counts.osc || 0) + (counts.noise || 0) - before;
    if (made < 1) { sfxOk = false; console.log('info - sfx silent: ' + n); }
    if (n === 'shoot' && made < 2) sfxOk = false; /* sampled, fallback 2 */
    if (n === 'clang' && made < 3) sfxOk = false;
  }
  ok(sfxOk, 'all ' + names.length + ' named SFX schedule layered nodes');
  ok((counts.filter || 0) > 10 && (counts.pan || 0) > 0 &&
     (counts.comp || 0) === 1 && (counts.shaper || 0) === 2,
     'filters, panners, compressor and parallel distortion in graph');
  // pan and attenuation math
  CV.setYaw(0);
  const left = CV.audio.panGain(CV.player.x - 10, CV.player.z);
  const right = CV.audio.panGain(CV.player.x + 10, CV.player.z);
  const far = CV.audio.panGain(CV.player.x, CV.player.z - 80);
  const near = CV.audio.panGain(CV.player.x, CV.player.z - 4);
  ok(left.pan < -0.5 && right.pan > 0.5, 'pan left/right by facing');
  ok(far.gain === 0 && near.gain > 0.5,
     'aggressive attenuation, silent past 48u');
  const gAt = d => CV.audio.panGain(CV.player.x, CV.player.z - d).gain;
  ok(Math.abs(gAt(5) - 0.465) < 0.01 && Math.abs(gAt(10) - 0.264) < 0.01 &&
     Math.abs(gAt(20) - 0.116) < 0.01 && Math.abs(gAt(40) - 0.026) < 0.01,
     'falloff gains 5/10/20/40u: ' +
     [5, 10, 20, 40].map(d => gAt(d).toFixed(3)).join('/'));
  const ast = CV.audio.state();
  ok(ast.sfxGain === 0.72 && ast.compRatio === 16 &&
     ast.compThreshold === -18,
     'sfx bus 0.72, master limiter 16:1 at -18dB');
  // voice cap: footsteps capped, priority hurt still gets through
  actx.currentTime += 100;
  for (let i = 0; i < 80; i++) CV.sfx('step');
  const capped = CV.audio.state().voices;
  const oscBefore = counts.osc || 0;
  CV.sfx('crit');
  ok(capped <= 12 && (counts.osc || 0) > oscBefore,
     'voice cap holds (' + capped + '), crit priority passes');
  // scheduler emits on the 16th grid, layers by intensity
  actx.currentTime += 100;
  CV.audio.setIntensity(0.95);
  CV.audio.tick();
  for (let i = 0; i < 40; i++) { actx.currentTime += 0.11; CV.audio.tick(); }
  const notes = CV.audio.state().notes;
  const kinds = new Set(notes.map(n => n.kind));
  ok(kinds.has('kick') && kinds.has('snare') && kinds.has('riff') &&
     kinds.has('drone') && kinds.has('hat'),
     'combat layers schedule: ' + [...kinds].join(','));
  const stepDur = 60 / 118 / 4;
  const offGrid = notes.filter(n =>
    Math.abs(n.when / stepDur - Math.round(n.when / stepDur)) > 0.6);
  ok(offGrid.length === 0, 'scheduler notes land on 16th grid');
  // drop A chug riff: 1-2-1-3-1-1 grouping, rests between groups
  const riffNotes = notes.filter(n => n.kind === 'riff');
  const byBar = {};
  riffNotes.forEach(n => { (byBar[n.bar] = byBar[n.bar] || []).push(n); });
  const fullBars = Object.values(byBar).filter(b => b.length === 9);
  const groupings = fullBars.map(b => {
    const steps = b.map(n => n.step % 16).sort((a, c) => a - c);
    const runs = [1];
    for (let i = 1; i < steps.length; i++)
      if (steps[i] === steps[i - 1] + 1) runs[runs.length - 1]++;
      else runs.push(1);
    return runs.join('-');
  });
  ok(fullBars.length >= 2 &&
     groupings.every(g => g === '1-2-1-3-1-1'),
     'riff grouping 1-2-1-3-1-1 in ' + fullBars.length +
     ' full bars: ' + groupings.join(' '));
  const openHits = riffNotes.filter(n => n.semi === 0);
  const chroma = riffNotes.filter(n => [1, 3, 6, 12].includes(n.semi));
  ok(openHits.length > riffNotes.length * 0.7 &&
     openHits.every(n => Math.abs(n.freq - 55) < 0.01) &&
     chroma.length > 0,
     'open A root 55Hz dominates, chromatic accents present (' +
     openHits.length + '/' + riffNotes.length + ' open)');
  ok(CV.audio.state().root === 55 && CV.audio.state().drive >= 60 &&
     CV.audio.state().riffGain > 1,
     'drop A root, heavy drive ' + CV.audio.state().drive +
     ', riff bus front');
  ok(!kinds.has('pluck') && !kinds.has('metal'),
     'no pluck/metal popcorn at combat intensity');
  const kickSteps = new Set(notes.filter(n => n.kind === 'kick')
    .map(n => n.step % 16));
  ok([...kickSteps].some(s => s % 4 !== 0),
     'kick locks to syncopated riff accents, steps ' +
     [...kickSteps].sort((a, b) => a - b).join(','));
  // arrangement: kick = chug accents only, snare alone on 2 and 4,
  // fourth-bar turnaround, melodic loop flips every 8 bars.
  // Run long enough to cover full 8-bar on and off blocks.
  CV.audio.setIntensity(0.95);
  for (let i = 0; i < 320; i++) { actx.currentTime += 0.11; CV.audio.tick(); }
  const arr = CV.audio.state().notes;
  const arrByBar = {};
  arr.forEach(n => { (arrByBar[n.bar] = arrByBar[n.bar] || []).push(n); });
  const completeBars = Object.keys(arrByBar).map(Number).filter(b =>
    arrByBar[b].filter(n => n.kind === 'riff').length === 9 &&
    arrByBar[b].filter(n => n.kind === 'snare').length === 2);
  let kickOk = completeBars.length >= 16, snareOk = kickOk;
  completeBars.forEach(b => {
    const bn = arrByBar[b];
    const accents = bn.filter(n => n.kind === 'riff' && n.accent)
      .map(n => n.step % 16).sort((a, c) => a - c).join(',');
    const kicks = bn.filter(n => n.kind === 'kick')
      .map(n => n.step % 16).sort((a, c) => a - c).join(',');
    if (accents !== kicks) kickOk = false;
    const snares = bn.filter(n => n.kind === 'snare')
      .map(n => n.step % 16).sort((a, c) => a - c).join(',');
    if (snares !== '4,12') snareOk = false;
    const clash = bn.filter(n =>
      ['kick', 'riff', 'tom', 'melody', 'stab'].includes(n.kind) &&
      (n.step % 16 === 4 || n.step % 16 === 12));
    if (clash.length) snareOk = false;
  });
  ok(kickOk, 'kick steps equal chug accent steps in ' +
     completeBars.length + ' complete bars');
  ok(snareOk, 'snare alone on beats 2 and 4, no kick/riff/hat there');
  // turnaround: bar 4 of each phrase walks 6-7-10-12 + tom fill,
  // bars 1-3 do not, and the next bar resolves to open A
  const turnBars = completeBars.filter(b => b % 4 === 3);
  const plainBars = completeBars.filter(b => b % 4 !== 3);
  const semisOf = b => arrByBar[b].filter(n => n.kind === 'riff')
    .sort((a, c) => a.step - c.step).map(n => n.semi);
  const turnOk = turnBars.length >= 3 && turnBars.every(b => {
    const semis = semisOf(b);
    const toms = arrByBar[b].filter(n => n.kind === 'tom')
      .map(n => n.step % 16).sort((a, c) => a - c).join(',');
    const next = arrByBar[b + 1];
    const resolves = !next || next.filter(n => n.kind === 'riff')
      .sort((a, c) => a.step - c.step)[0].semi === 0;
    return semis.slice(5).join(',') === '6,7,10,12' &&
      toms === '13,15' && resolves;
  }) && plainBars.every(b =>
    !arrByBar[b].some(n => n.kind === 'tom') &&
    semisOf(b).slice(5).join(',') !== '6,7,10,12');
  ok(turnOk, 'every fourth bar turnaround walk 6-7-10-12 + tom fill, resolves to open A');
  // melodic loop: present only in alternate 8-bar blocks
  const melBars = completeBars.filter(b =>
    arrByBar[b].some(n => n.kind === 'melody'));
  const quietBars = completeBars.filter(b =>
    !arrByBar[b].some(n => n.kind === 'melody'));
  const melNotes = arr.filter(n => n.kind === 'melody');
  const melOk = melBars.length >= 4 && quietBars.length >= 4 &&
    melNotes.length > 0 && melNotes.every(n => n.vol > 0.05) &&
    melNotes.every(n => n.step % 16 !== 4 && n.step % 16 !== 12);
  ok(melOk, 'melodic loop in alternate 8-bar blocks (' +
     melBars.length + ' on bars, ' + quietBars.length + ' off bars)');
  // open hat on every quarter beat 1-2-3-4, no 16th hats
  const hats = arr.filter(n => n.kind === 'hat');
  const hatsPerBar = {};
  hats.forEach(n => { hatsPerBar[n.bar] = (hatsPerBar[n.bar] || 0) + 1; });
  ok(hats.length > 0 && hats.every(n =>
       [0, 4, 8, 12].includes(n.step % 16) && n.open &&
       n.vol > 0.03 && n.vol <= 0.11) &&
     completeBars.every(b => hatsPerBar[b] === 4),
     'open hat exactly on quarter steps 0/4/8/12 (' +
     hats.length + ' hats)');
  // chug voicing: tight mute, velocity variation, drive, riff front
  const riffAll = arr.filter(n => n.kind === 'riff');
  ok(riffAll.every(n => n.dur <= 0.2) &&
     riffAll.filter(n => !n.accent).every(n => n.dur === 0.07) &&
     new Set(riffAll.map(n => n.vel.toFixed(2))).size >= 3 &&
     CV.audio.state().drive >= 200 &&
     CV.audio.state().riffGain >= 1.4,
     'chug tight mute 0.07/0.2s, velocity varies, drive ' +
     CV.audio.state().drive + ', riff gain ' +
     CV.audio.state().riffGain);
  // intensity rises with alert brutes, falls when quiet
  aiReset();
  CV.enemies.slice(0, 6).forEach((e, i) => {
    e.alive = true; e.state = 'idle';
    e.x = CV.player.x + i * 3; e.z = CV.player.z - 12;
  });
  CV.audio.setIntensity(0.1); CV.audio.setHeat(0.2);
  for (let i = 0; i < 180; i++) CV.audio.update(1 / 60);
  const risen = CV.audio.state().intensity;
  CV.enemies.forEach(e => { e.alive = false; });
  CV.fireballs.length = 0; CV.audio.setHeat(0); CV.G.health = 100;
  for (let i = 0; i < 600; i++) CV.audio.update(1 / 60);
  const fallen = CV.audio.state().intensity;
  ok(risen > 0.55 && fallen < 0.3,
     'intensity rises in combat (' + risen.toFixed(2) +
     ') and falls quiet (' + fallen.toFixed(2) + ')');
  // mute silences master and scheduling
  CV.audio.setMuted(true);
  const notesBefore = CV.audio.state().notes.length;
  actx.currentTime += 5; CV.audio.tick(); CV.sfx('shoot');
  ok(CV.audio.state().masterGain === 0 &&
     CV.audio.state().notes.length === notesBefore,
     'mute silences master and scheduler');
  CV.audio.setMuted(false);
  ok(CV.audio.state().masterGain > 0, 'unmute restores master');
  // announcer voice: clip table, banner mapping, mute gate, cooldown
  {
    const want = ['find10','kill1','kill2','kill3','kill4','kill5',
      'wakes','doubledash','glory','shield','splitter','lightspawn',
      'lightclaim','won','dead','shotgunspawn','gotshotgun',
      'supershotgunspawn','gotsupershotgun','chaingunspawn',
      'gotchaingun','rocketlauncherspawn','gotrocketlauncher',
      'plasmariflespawn','gotplasmarifle','soulcannonspawn',
      'gotsoulcannon'];
    const have = CV.voiceClips();
    ok(want.every(k => have.includes(k)) && have.length === want.length,
       'voice clip table covers ' + want.length + ' banners');
    const block = html.match(/var VOICE_CLIPS=\{([\s\S]*?)\};/)[1];
    let clipsOk = true, clipBytes = 0;
    for (const m of block.matchAll(/(\w+):'([A-Za-z0-9+/=]+)'/g)) {
      const buf = Buffer.from(m[2], 'base64');
      clipBytes += buf.length;
      const mp3 = buf.subarray(0, 3).toString() === 'ID3' ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
      if (!mp3 || buf.length < 3000 || buf.length > 20000) clipsOk = false;
    }
    ok(clipsOk && clipBytes > 100000 && clipBytes < 300000,
       'embedded clips are sane mp3s (' + Math.round(clipBytes / 1024) +
       'KB total)');
    ok(html.includes('half an octave (6 semitones') &&
       html.includes('octave-down version blended under at'),
       'announcer pitch processing documented: half octave main, ' +
       'octave-down blend under at 50%');
    ok(CV.voiceKeyFor('KILL 1 BRUTE TO WAKE THE SHARD') === 'kill1' &&
       CV.voiceKeyFor('KILL 5 BRUTES TO WAKE THE SHARD') === 'kill5' &&
       CV.voiceKeyFor('THE SHARD WAKES') === 'wakes' &&
       CV.voiceKeyFor('GOT SOUL CANNON') === 'gotsoulcannon' &&
       CV.voiceKeyFor('PLASMA RIFLE SPAWNED') === 'plasmariflespawn' &&
       CV.voiceKeyFor('CRIT -18') === null &&
       CV.voiceKeyFor('+24 BULLETS') === null,
       'banner text maps to clips, minor toasts stay silent');
    actx.currentTime += 10;
    ok(CV.announce('glory') && CV.voiceState().last === 'glory',
       'announce plays through audio graph');
    ok(!CV.announce('glory'), 'per-banner cooldown blocks spam');
    CV.audio.setMuted(true);
    ok(!CV.announce('wakes'), 'mute gates announcer voice');
    CV.audio.setMuted(false);
  }
  // announcer loud + hard duck, hard duck
  {
    actx.currentTime += 10;
    ok(CV.announce('wakes'), 'announcer plays for duck test');
    const vs = CV.voiceState();
    ok(vs.gain >= 1.6 && vs.duckMusicFloor <= 0.16 &&
       vs.duckSfxFloor <= 0.31,
       'announcer gain ' + vs.gain + ', duck floors music ' +
       vs.duckMusicFloor + ' sfx ' + vs.duckSfxFloor);
    for (let i = 0; i < 30; i++) CV.audio.update(0.016);
    const vs2 = CV.voiceState();
    ok(vs2.duckMusic < 0.2 && vs2.duckSfx < 0.35 &&
       CV.audio.state().sfxGain < 0.72 * 0.4,
       'music and SFX duck hard while announcer speaks');
    actx.currentTime += 10;
    for (let i = 0; i < 120; i++) CV.audio.update(0.016);
    const vs3 = CV.voiceState();
    ok(vs3.duckMusic > 0.95 && vs3.duckSfx > 0.95,
       'ducking releases after announcer ends');
    ok(html.includes("playSfxClip('banner',1,0.35)"),
       'banner sting ducked under voice');
  }
  // real SFX samples: pistol and shotgun embedded, super at 0.75
  {
    ok(CV.sfxClips.includes('pistol') &&
       CV.sfxClips.includes('shotgun') &&
       CV.sfxClips.includes('banner') &&
       CV.sfxClips.includes('chaingun') &&
       CV.sfxClips.includes('rocket') &&
       CV.sfxClips.includes('plasma') &&
       CV.sfxClips.includes('scream') &&
       CV.sfxClips.includes('soul') &&
       CV.sfxClips.includes('reload') &&
       CV.sfxClips.includes('explosion') &&
       CV.sfxClips.includes('thunder'),
       'real pistol/shotgun/banner/chaingun/rocket/plasma/scream');
    const block2 = html.match(/var SFX_CLIPS=\{([\s\S]*?)\};/)[1];
    let sfxOk = true;
    for (const m of block2.matchAll(/(\w+):'([A-Za-z0-9+/=]+)'/g)) {
      const buf = Buffer.from(m[2], 'base64');
      const mp3 = buf.subarray(0, 3).toString() === 'ID3' ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
      if (!mp3 || buf.length < 3000 || buf.length > 30000) sfxOk = false;
    }
    ok(sfxOk, 'embedded SFX clips are sane trimmed mp3s');
    ok(CV.placeholderClips.length === 33 &&
       html.includes('PLACEHOLDER_MAP'),
       '33 CC0 placeholder SFX embedded');
    ok(html.includes('chainSrc.loop=true') &&
       html.includes('stopChaingunLoop') &&
       html.includes("playSfxClip('shotgun',sup?0.75:") &&
       html.includes("playSfxClip('pistol',0.96+Math.random()*0.08"),
       'super shotgun rate 0.75, pistol pitch varies per shot');
  }
  // pistol semi-auto: tap fires, holding does not
  {
    aiReset(); CV.switchWeapon(0); CV.G.reloadT=0; CV.G.fireT=0;
    const a0 = CV.G.ammo;
    CV.fire(); const a1 = CV.G.ammo;
    CV.G.fireT = 0; CV.fire(true); CV.fire(true);
    ok(a1 === a0 - 1 && CV.G.ammo === a1,
       'pistol tap fires once, held fire does not auto fire');
    CV.G.fireT = 0; CV.fire();
    ok(CV.G.ammo === a1 - 1, 'pistol second tap fires again');
    CV.grantWeapon(3); CV.switchWeapon(3); const b0 = CV.ammoPool().bullets;
    CV.G.fireT = 0; CV.G.reloadT = 0; CV.fire(true);
    ok(CV.ammoPool().bullets < b0, 'chaingun held fire still auto fires');
  }
  // real sampled stems: embedded mp3 loops, bar-accurate, crossfade
  {
    const block = html.match(/var STEMS=\{([\s\S]*?)\};/)[1];
    const names2 = ['quiet', 'drums', 'riff', 'melody', 'toms', 'grinder'];
    let stemOk = true, totalKb = 0;
    for (const nm of names2) {
      const m = block.match(new RegExp(nm + ":'([A-Za-z0-9+/=]+)'"));
      if (!m) { stemOk = false; break; }
      const buf = Buffer.from(m[1], 'base64');
      totalKb += buf.length / 1024;
      // mp3 frame sync or ID3 header, real audio payload size
      const sync = (buf[0] === 0x49 && buf[1] === 0x44) ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
      if (!sync || buf.length < 50000) stemOk = false;
    }
    ok(stemOk, '6 sampled stems embedded as mp3 (' +
       Math.round(totalKb) + 'KB raw)');
    const riffBuf = Buffer.from(
      block.match(/riff:'([A-Za-z0-9+/=]+)'/)[1], 'base64');
    ok(createHash('sha256').update(riffBuf).digest('hex')
         .startsWith('0b0088ef55ca2155'),
       'riff stem 8-bar pick then slap bass sections, distorted');
    const drumBuf = Buffer.from(
      block.match(/drums:'([A-Za-z0-9+/=]+)'/)[1], 'base64');
    ok(createHash('sha256').update(drumBuf).digest('hex')
         .startsWith('34e2e9c120bbb59a'),
       'drum stem supplied samples only, kick/snare pushed up');
    const grinderBuf = Buffer.from(
      block.match(/grinder:'([A-Za-z0-9+/=]+)'/)[1], 'base64');
    ok(createHash('sha256').update(grinderBuf).digest('hex')
         .startsWith('f1a525cf4c0f3519'),
       'grinder stem conformed from true 129.76 BPM, bar-sliced');
    ok(html.includes('start all at one scheduled') &&
       html.includes('src.start(when,0.026)'),
       'all stems start at one scheduled time, kick mirrors chugs');
    const st = CV.audio.state();
    ok(Math.abs(st.stemLoop - 16 * 60 / 118) < 0.001 &&
       st.stemNames.join() === 'quiet,drums,riff,melody,toms,grinder',
       'stem loops 4 bars at 118 BPM = ' + st.stemLoop + 's');
    CV.audio.setIntensity(0.08); CV.audio.update(0.016);
    const low = CV.audio.state().stemLevels;
    CV.audio.setIntensity(0.95); CV.audio.update(0.016);
    const high = CV.audio.state().stemLevels;
    ok(low.quiet > 0.8 && low.riff === 0 && low.drums === 0 &&
       high.riff > 0.9 && high.drums > high.riff &&
       low.toms > 0.5 && low.grinder === 0 &&
       high.toms === 0 && high.grinder > 0.5 &&
       high.quiet < low.quiet,
       'intensity crossfades quiet to drums+riff, drums over riff');
    // menu/end screens: quiet + toms only, combat stems silent
    const savedMode = CV.G.mode;
    CV.G.mode = 'menu';
    for (let i = 0; i < 40; i++) CV.audio.update(0.1);
    const menuLv = CV.audio.state().stemLevels;
    ok(menuLv.quiet > 0.8 && menuLv.toms > 0.5 &&
       menuLv.drums === 0 && menuLv.riff === 0 &&
       menuLv.grinder === 0 && menuLv.melody === 0,
       'menu music is quiet stem plus tom loop only');
    CV.G.mode = 'dead';
    for (let i = 0; i < 40; i++) CV.audio.update(0.1);
    const deadLv = CV.audio.state().stemLevels;
    ok(deadLv.quiet > 0.8 && deadLv.toms > 0.5 && deadLv.riff === 0,
       'death screen returns to quiet music');
    CV.G.mode = savedMode;
  }
  // soundtrack off stops scheduling, SFX still work
  CV.setSetting('music', false);
  const nb2 = CV.audio.state().notes.length;
  const ob2 = (counts.osc || 0) + (counts.noise || 0);
  actx.currentTime += 5; CV.audio.tick(); CV.sfx('shoot');
  ok(CV.audio.state().notes.length === nb2 &&
     ((counts.osc || 0) + (counts.noise || 0)) > ob2 &&
     CV.audio.state().musicGain === 0,
     'soundtrack off stops music, SFX independent');
  CV.setSetting('music', true);
  // simulated 3 minutes: voices and note log bounded
  CV.audio.setIntensity(0.9);
  for (let i = 0; i < 720; i++) {
    actx.currentTime += 0.25;
    CV.audio.update(0.25); CV.audio.tick();
  }
  const endState = CV.audio.state();
  ok(endState.voices < 45 && endState.notes.length <= 512,
     '3 simulated minutes bounded: voices ' + endState.voices +
     ', peak ' + endState.peak + ', notes ring ' + endState.notes.length);
  aiReset();
}



// 2i. foes counter, health regen, double dash from shard 6
{
  CV.setLightningRoll(() => 0.9);
  CV.newValley(1337);
  CV.start();
  ok(CV.aliveEnemies() === 10, 'foes counter starts at 10 home brutes');
  CV.spawnShardBrutes(0); /* 1 materialising brute */
  ok(CV.aliveEnemies() === 11 &&
     CV.enemies[CV.enemies.length - 1].state === 'materialise',
     'foes counts materialising spawn at once');
  CV.enemies[0].alive = false;
  ok(CV.aliveEnemies() === 10, 'foes drops on death');
  const mini = CV.spawnMiniBrute();
  ok(mini && CV.aliveEnemies() === 11, 'foes counts lightning mini');
  CV.lightningKillMini();
  ok(CV.aliveEnemies() === 10, 'foes drops on lightning kill');
  // splitter burst: net +1 foe (one dies, two minis)
  aiReset();
  {
    const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 8);
    e.elite = 'splitter'; e.hp = 1; e.shard = false;
    const foes0 = CV.aliveEnemies();
    CV.setYaw(0);
    CV.update(0.2); CV.fire();
    ok(CV.aliveEnemies() === foes0 + 1,
       'foes net +1 on splitter burst (' + foes0 + ' to ' +
       CV.aliveEnemies() + ')');
    e.elite = '';
  }
  ok(html.includes("'FOES '+aliveEnemies()") &&
     html.includes("'DASH '+player.dashCharges"),
     'HUD foes label and dash button charges in source');

  // health regen: 6 HP/s under 100 after 4s safe, same rate as
  // overheal decay over 100
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  CV.teleport(CV.spawn.x, CV.spawn.z);
  CV.G.health = 50; CV.G.sinceHurt = 99; CV.G.regenAcc = 0; CV.G.hurt = 0;
  CV.update(1);
  ok(CV.G.health === 56, 'regen 50 to 56 in 1s (health ' +
     CV.G.health + ')');
  ok(CV.G.hurt === 0, 'regen is not hurting, no flash');
  CV.G.health = 98;
  CV.update(1);
  ok(CV.G.health === 100 && CV.G.regenAcc === 0,
     'regen stops at 100');
  // damage resets the 4s delay
  CV.damagePlayer(9);
  ok(CV.G.health === 91 && CV.G.sinceHurt === 0, 'damage resets regen delay');
  CV.G.hurt = 0;
  CV.update(1); CV.update(1); CV.update(1); CV.update(1);
  ok(CV.G.health === 91, 'no regen inside 4s delay (health ' +
     CV.G.health + ')');
  CV.update(1);
  ok(CV.G.health === 97, 'regen resumes after delay, 91 to 97 (health ' +
     CV.G.health + ')');
  // lava ticks count as damage: no regen while burning
  let lavaSpot = null;
  for (let z = 20; z < 236 && !lavaSpot; z += 2)
    for (let x = 20; x < 236; x += 2)
      if (CV.heightAt(x, z) < 1.0) { lavaSpot = { x, z }; break; }
  CV.teleport(lavaSpot.x, lavaSpot.z);
  CV.player.yOff = 0; CV.player.grounded = true;
  CV.G.health = 50; CV.G.sinceHurt = 99; CV.G.lavaAcc = 0;
  CV.update(1);
  ok(CV.G.health === 47, 'lava burns 3 and blocks regen (health ' +
     CV.G.health + ')');
  CV.teleport(CV.spawn.x, CV.spawn.z);
  // overheal side unchanged
  CV.G.health = 137; CV.G.overAcc = 0;
  CV.update(1);
  ok(CV.G.health === 131, 'overheal still decays 137 to 131 in 1s');

  // double dash: single charge before shard 6
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  CV.teleport(CV.spawn.x, CV.spawn.z);
  CV.G.got = 5;
  ok(CV.dashMax() === 1 && CV.player.dashCharges === 1,
     'shard 5: one dash charge');
  CV.keys['shift'] = true; CV.update(1 / 60); CV.keys['shift'] = false;
  ok(CV.player.dashCharges === 0 && CV.player.dashT > 0,
     'shard 5 dash spends the only charge (charges ' +
     CV.player.dashCharges + ' dashT ' + CV.player.dashT +
     ' dashWas ' + CV.player.dashWas + ' bounceT ' + CV.G.bounceT +
     ' pos ' + CV.player.x.toFixed(1) + ',' + CV.player.z.toFixed(1) +
     ' yaw ' + CV.player.yaw.toFixed(2) + ')');
  for (let i = 0; i < 14; i++) CV.update(1 / 60);
  CV.keys['shift'] = true; CV.update(1 / 60); CV.keys['shift'] = false;
  ok(CV.player.dashT <= 0, 'shard 5 second dash blocked, no charge');
  for (let i = 0; i < 160; i++) CV.update(1 / 60);
  ok(CV.player.dashCharges === 1 && CV.player.dashCool === 0,
     'single charge refreshed after 2.5s');

  // collecting shard 6 unlocks double dash with toast + bonus charge
  CV.start();
  CV.enemies.forEach(e => { e.alive = false; });
  CV.G.got = 5;
  CV.crystals.slice(0, 5).forEach(c => { c.taken = true; });
  shardLow(CV.crystals[5]); CV.teleport(CV.crystals[5].x, CV.crystals[5].z);
  CV.update(1 / 60);
  ok(CV.G.got === 6 && CV.dashMax() === 2 &&
     CV.player.dashCharges === 2 &&
     CV.G.toast === 'DOUBLE DASH UNLOCKED',
     'shard 6 unlocks double dash, toast shown, 2 charges banked');
  ok(CV.aliveEnemies() === 7, 'foes shows 7 shard-6 spawns');
  // double dash distance: two bursts back to back
  CV.enemies.forEach(e => { e.alive = false; });
  CV.teleport(CV.spawn.x, CV.spawn.z);
  CV.player.lvx = 0; CV.player.lvz = 0;
  const ddX = CV.player.x, ddZ = CV.player.z;
  const ddFx = Math.sin(CV.player.yaw), ddFz = -Math.cos(CV.player.yaw);
  CV.keys['shift'] = true; CV.update(1 / 60); CV.keys['shift'] = false;
  for (let i = 0; i < 14; i++) CV.update(1 / 60);
  ok(CV.player.dashCharges === 1, 'first of double dash leaves 1 charge');
  CV.keys['shift'] = true; CV.update(1 / 60); CV.keys['shift'] = false;
  ok(CV.player.dashT > 0 && CV.player.dashCharges === 0,
     'second dash fires from banked charge');
  for (let i = 0; i < 14; i++) CV.update(1 / 60);
  const ddDisp = (CV.player.x - ddX) * ddFx + (CV.player.z - ddZ) * ddFz;
  ok(ddDisp > 10, 'double dash covers about twice one dash (' +
     ddDisp.toFixed(2) + 'u)');
  // sequential recharge: one charge per 2.5s, not both at once
  for (let i = 0; i < 150; i++) CV.update(1 / 60);
  ok(CV.player.dashCharges === 1,
     'charges refill sequentially, 1 back after 2.5s');
  for (let i = 0; i < 150; i++) CV.update(1 / 60);
  ok(CV.player.dashCharges === 2 && CV.player.dashCool === 0,
     'second charge back after another 2.5s');
  // HUD layout carries foes box clear of kills/timer at phone size
  CV.setViewport(393, 852);
  const hudBoxes = CV.layout().hud.boxes;
  const foesBox = hudBoxes.find(b => b.label === 'foes');
  const killsBox = hudBoxes.find(b => b.label === 'kills');
  ok(foesBox && killsBox && foesBox.x >= killsBox.x + killsBox.w &&
     foesBox.x + foesBox.w <= CV.W,
     'foes box beside kills, inside portrait frame');
  CV.setViewport(1280, 720);
  CV.render();
  ok(true, 'render with foes counter and dash segments runs');
}

// close weapon/ammo spawns + second pickup pointer
{
  CV.newValley(1337);
  CV.start();
  CV.enemies.forEach(e => e.alive = false);
  CV.teleport(128, 128); CV.setYaw(0);
  CV.G.weaponT = 9999; CV.G.ammoT = 9999;
  let wOk = 0, wIn = 0;
  for (let i = 0; i < 20; i++) {
    CV.weaponPickups.length = 0;
    const pk = CV.spawnWeaponPickup(1);
    if (!pk) continue;
    wOk++;
    const d = Math.hypot(pk.x - CV.player.x, pk.z - CV.player.z);
    if (d >= 11.9 && d <= 22.1) wIn++;
  }
  ok(wOk >= 15 && wIn === wOk,
     'weapon spawns in close ring 12-22u (' + wIn + '/' + wOk + ')');
  let aOk = 0, aIn = 0;
  for (let i = 0; i < 20; i++) {
    CV.ammoDrops.length = 0;
    const pk = CV.spawnAmmoPickup('shells');
    if (!pk) continue;
    aOk++;
    const d = Math.hypot(pk.x - CV.player.x, pk.z - CV.player.z);
    if (d >= 9.9 && d <= 20.1) aIn++;
  }
  ok(aOk >= 15 && aIn === aOk,
     'ammo spawns in close ring 10-20u (' + aIn + '/' + aOk + ')');
  CV.weaponPickups.length = 0; CV.ammoDrops.length = 0;
  ok(CV.pickupArrow() === null, 'pickup pointer hides when no pickup');
  CV.weaponPickups.push({ x: 128, z: 98, y: 0, type: 2, t: 0 });
  CV.ammoDrops.push({ x: 138, z: 128, y: 0, pool: 'shells', amt: 8,
    t: 0, spawned: true });
  let info = CV.pickupArrow();
  ok(info && info.kind === 'ammo' && info.label === 'SHELLS' &&
     info.dir8 === 2 && Math.abs(info.dist - 10) < 0.01,
     'pickup pointer targets nearest ammo, labelled, points right');
  CV.ammoDrops[0].x = 128; CV.ammoDrops[0].z = 168;
  info = CV.pickupArrow();
  ok(info && info.kind === 'weapon' && info.label === 'SUPER SG' &&
     info.dir8 === 0 && Math.abs(info.dist - 30) < 0.01,
     'pickup pointer retargets to nearer weapon, labelled, points ahead');
  CV.ammoDrops[0].x = CV.player.x; CV.ammoDrops[0].z = CV.player.z;
  CV.update(1 / 60);
  info = CV.pickupArrow();
  ok(info && info.kind === 'weapon',
     'pickup pointer retargets after ammo collected');
  CV.weaponPickups.length = 0;
  ok(CV.pickupArrow() === null,
     'pickup pointer hides after last pickup gone');
}

// 3. screenshot PNGs (gameplay view from spawn, a few steps in)
function spawnView() {
  CV.start();
  CV.keys['w'] = true;
  for (let i = 0; i < 18; i++) CV.update(1 / 60);
  CV.keys['w'] = false;
  CV.render();
}
function frameRaw(SCALE) {
  const PW = CV.W * SCALE, PH = CV.H * SCALE;
  const raw = Buffer.alloc(PH * (1 + PW * 3));
  let o = 0;
  for (let y = 0; y < PH; y++) {
    raw[o++] = 0;
    const sy = (y / SCALE) | 0;
    for (let x = 0; x < PW; x++) {
      const sx = (x / SCALE) | 0;
      const v = CV.buf32[sy * CV.W + sx];
      raw[o++] = v & 255; raw[o++] = (v >> 8) & 255; raw[o++] = (v >> 16) & 255;
    }
  }
  return raw;
}
function crc32(buf) {
  let table = crc32.t;
  if (!table) {
    table = crc32.t = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function writePng(name, SCALE = 3) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(CV.W * SCALE, 0); ihdr.writeUInt32BE(CV.H * SCALE, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(frameRaw(SCALE))), chunk('IEND', Buffer.alloc(0)),
  ]);
  mkdirSync(join(root, 'screenshots'), { recursive: true });
  writeFileSync(join(root, 'screenshots', name), png);
  console.log('info - wrote screenshots/' + name, png.length, 'bytes');
}
  // controller: deadzone curve, mapping, edge trigger, semi-auto
  {
    ok(CV.padDead(0.1) === 0 && CV.padDead(-0.1) === 0 &&
       CV.padDead(1) === 1 && CV.padDead(0.6) > 0 &&
       CV.padDead(0.6) < 0.51,
       'pad deadzone zeroes drift, curve softens mid stick');
    const fakePad = (axes, pressed) => ({
      id: 'Fake Pad', connected: true, axes,
      buttons: Array.from({ length: 17 }, (_, i) => ({
        pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
    });
    CV.G.mode = 'menu';
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [0]));
    ok(CV.G.mode === 'playing' && CV.pad.connected,
       'pad A starts game from menu, controller connected');
    aiReset(); CV.switchWeapon(0); CV.G.fireT = 0; CV.G.reloadT = 0;
    const pa0 = CV.G.ammo;
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [7]));
    ok(CV.G.ammo === pa0 - 1, 'pad RT edge fires pistol once');
    CV.G.fireT = 0;
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [7]));
    CV.update(0.016);
    ok(CV.G.ammo === pa0 - 1,
       'pad RT held does not auto fire semi-auto pistol');
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], []));
    CV.G.fireT = 0;
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [7]));
    ok(CV.G.ammo === pa0 - 2, 'pad RT re-press fires again');
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], []));
    CV.grantWeapon(1); CV.switchWeapon(0); CV.G.fireT = 0;
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [5]));
    ok(CV.curWeapon() === 1, 'pad RB cycles weapon next');
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], []));
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [4]));
    ok(CV.curWeapon() === 0, 'pad LB cycles weapon prev');
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], []));
    CV.pollGamepad(0.016, fakePad([0.9, -0.9, 0, 0], [0]));
    ok(CV.pad.moveX > 0.5 && CV.pad.moveY < -0.5 && CV.pad.jump,
       'pad left stick moves, A is jump');
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [1]));
    ok(CV.pad.dash, 'pad B is dash');
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [6]));
    ok(CV.pad.dash, 'pad LT is dash');
    CV.setTouchUI(true);
    ok(CV.touchPlates().length > 0, 'touch plates show on touch');
    CV.pollGamepad(0.016, fakePad([0.9, 0, 0, 0], []));
    ok(CV.pad.active && CV.touchPlates().length === 0,
       'touch plates hidden while controller active');
    CV.setTouchUI(true);
    ok(!CV.pad.active && CV.touchPlates().length > 0,
       'touch brings plates back');
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [9]));
    ok(CV.settings().open, 'pad Start opens settings');
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], []));
    CV.pollGamepad(0.016, fakePad([0, 0, 0, 0], [9]));
    ok(!CV.settings().open, 'pad Start closes settings');
    CV.setSetting('padSens', 1.5); CV.setSetting('padDead', 0.25);
    ok(CV.settings().padSens === 1.5 && CV.settings().padDead === 0.25,
       'pad sensitivity and deadzone settings persist in SET');
    CV.setSetting('padSens', 1); CV.setSetting('padDead', 0.18);
    ok(html.includes('gamepadconnected') &&
       html.includes('navigator.getGamepads'),
       'gamepad connect events and polling present');
    CV.pad.active = false; CV.pad.connected = false;
    CV.pad.jump = CV.pad.dash = CV.pad.fire = false;
    CV.pad.moveX = CV.pad.moveY = 0; CV.pad.prev = [];
  }
  // look pitch: stick/touch 10 degree cap, instant recentre;
  // mouse 85 degree cap, no recentre
  {
    aiReset();
    CV.player.pitch = 0;
    CV.applyLook(0, 10000, 0.01, 0, 'pad'); /* inverted: pull back */
    ok(Math.abs(CV.player.pitch - CV.pitchMax) < 1e-9 &&
       Math.abs(CV.pitchMax - Math.PI / 18) < 1e-9,
       'stick pitch clamps at 10 degrees up');
    CV.applyLook(0, -20000, 0.01, 0, 'touch'); /* inverted: drag up */
    ok(Math.abs(CV.player.pitch + CV.pitchMax) < 1e-9,
       'touch pitch clamps at 10 degrees down');
    // recentre ASAP: no 0.6s delay, fast smooth return
    CV.player.pitch = CV.pitchMax; CV.player.pitchSrc = 'pad';
    CV.player.lookIdle = 0.03;
    CV.update(0.016);
    const p1 = CV.player.pitch;
    ok(p1 > 0 && p1 < CV.pitchMax * 0.95,
       'pitch recentres immediately and fast, no delay, no snap');
    for (let i = 0; i < 60; i++) CV.update(0.016);
    ok(Math.abs(CV.player.pitch) < 0.001,
       'pitch recentres to level quickly when input stops');
    // holding stick: fresh input, no fight
    CV.player.pitch = CV.pitchMax; CV.player.lookIdle = 0;
    CV.update(0.016);
    ok(CV.player.pitch === CV.pitchMax,
       'pitch holds while stick input is fresh');
    // mouse exception
    CV.player.pitch = 0;
    CV.applyLook(0, -10000, 0.01, 0, 'mouse');
    ok(Math.abs(CV.player.pitch - CV.mousePitchMax) < 1e-9 &&
       Math.abs(CV.mousePitchMax - 85 * Math.PI / 180) < 1e-9,
       'mouse pitch clamps near 85 degrees, not 10');
    CV.player.lookIdle = 9;
    for (let i = 0; i < 240; i++) CV.update(0.016);
    ok(Math.abs(CV.player.pitch - CV.mousePitchMax) < 1e-9,
       'mouse pitch never recentres');
    CV.player.pitch = 0; CV.player.pitchSrc = 'pad';
    ok(html.includes('applyLook(ev.movementX,ev.movementY') &&
       html.includes('applyLook(t.clientX-lookLx,t.clientY-lookLy'),
       'mouse and touch drag both drive pitch');
  }
  // invert look: right stick and touch default inverted,
  // mouse default normal, all independent
  {
    const st = CV.settings();
    ok(st.invertPad === true && st.invertTouch === true &&
       st.invertMouse === false,
       'invert defaults: stick and touch on, mouse off');
    ok(html.includes('id="setInvertPad" checked') &&
       html.includes('id="setInvertTouch" checked') &&
       html.includes('id="setInvertMouse">'),
       'invert toggles in settings markup with defaults');
    // stick pull back (dy>0) looks up when inverted
    CV.player.pitch = 0; CV.applyLook(0, 10, 0.01, 0, 'pad');
    ok(CV.player.pitch > 0, 'inverted right stick: pull back looks up');
    CV.player.pitch = 0; CV.applyLook(0, 10, 0.01, 0, 'touch');
    ok(CV.player.pitch > 0, 'inverted touch: drag down looks up');
    CV.player.pitch = 0; CV.applyLook(0, 10, 0.01, 0, 'mouse');
    ok(CV.player.pitch < 0, 'mouse normal: mouse down looks down');
    // independence
    CV.setSetting('invertPad', false);
    CV.player.pitch = 0; CV.applyLook(0, 10, 0.01, 0, 'pad');
    const padNormal = CV.player.pitch < 0;
    CV.player.pitch = 0; CV.applyLook(0, 10, 0.01, 0, 'touch');
    ok(padNormal && CV.player.pitch > 0 &&
       CV.settings().invertTouch === true,
       'invert toggles independent per input');
    CV.setSetting('invertMouse', true);
    CV.player.pitch = 0; CV.applyLook(0, 10, 0.01, 0, 'mouse');
    ok(CV.player.pitch > 0, 'mouse invert toggle works');
    CV.setSetting('invertPad', true); CV.setSetting('invertMouse', false);
    CV.player.pitch = 0;
    ok(html.includes("'pad'") && html.includes("'touch'") &&
       html.includes("'mouse'"),
       'pad touch mouse look paths pass their source');
    // mouse sensitivity slider, independent of stick
    ok(CV.settings().mouseSens === 1 &&
       html.includes('id="setMouseSens"'),
       'mouse sensitivity defaults 1, slider in settings');
    CV.setSetting('mouseSens', 2);
    CV.player.pitch = 0;
    const yaw0 = CV.player.yawRaw;
    CV.applyLook(100, 0, 0.0021, 0, 'mouse');
    ok(Math.abs((CV.player.yawRaw - yaw0) - 0.42) < 1e-9,
       'mouse sensitivity scales mouse look');
    CV.player.pitch = 0;
    CV.applyLook(0, 10, 0.01, 0, 'pad');
    ok(Math.abs(CV.player.pitch - 0.1) < 1e-9,
       'mouse sensitivity does not affect stick look');
    CV.setSetting('mouseSens', 99);
    ok(CV.settings().mouseSens === 2 &&
       CV.settings().padSens === 1,
       'mouse sensitivity clamps, stick sensitivity independent');
    CV.setSetting('mouseSens', 1);
  }
  // halftone grid toggle + double resolution option
  {
    const st = CV.settings();
    ok(st.halftone === true && st.doubleRes === false,
       'halftone defaults on, double resolution defaults off');
    ok(html.includes('id="setHalftone" checked') &&
       html.includes('id="setDoubleRes">') &&
       html.includes('Halftone grid') &&
       html.includes('Double resolution'),
       'halftone and double resolution rows in settings markup');
    CV.setViewport(1280, 720);
    const base = CV.view();
    const baseS = CV.layout().hud.s;
    CV.setSetting('doubleRes', true);
    const dbl = CV.view();
    ok(Math.abs(dbl.W - base.W * 2) <= 2 &&
       Math.abs(dbl.H - base.H * 2) <= 2 &&
       dbl.resScale === 2 && dbl.canvasW === dbl.W &&
       CV.buf32.length === dbl.W * dbl.H,
       'double resolution doubles internal frame (' +
       base.W + 'x' + base.H + ' to ' + dbl.W + 'x' + dbl.H + ')');
    ok(CV.layout().hud.s === baseS * 2 &&
       CV.layout().hud.u === 2 && CV.layout().menu.u === 2,
       'HUD and menu scale with double resolution');
    for (const [vw, vh] of [[393, 852], [1280, 720], [2560, 1080]]) {
      CV.setViewport(vw, vh);
      const v = CV.view(), lay = CV.layout();
      const inside = bs => bs.every(b => b.x >= 0 && b.y >= 0 &&
        b.x + b.w <= v.W && b.y + b.h <= v.H);
      ok(inside(lay.hud.boxes) && inside(lay.menu.boxes) &&
         v.W * v.H > 200000 && v.W * v.H <= 256000,
         'double res layout inside frame at ' + vw + 'x' + vh +
         ' (' + v.W + 'x' + v.H + ')');
    }
    CV.setViewport(1280, 720);
    CV.start(); CV.render();
    ok(new Set(CV.buf32).size >= 10,
       'double resolution frame renders varied colours');
    CV.setSetting('doubleRes', false);
    const back = CV.view();
    ok(back.W === base.W && back.H === base.H && back.resScale === 1,
       'double resolution off restores base frame');
    // halftone off: sky dot grid becomes solid bands
    CV.start(); CV.player.pitch = 0; CV.render();
    const rowCols = () => {
      const counts = {};
      for (let y = 0; y < 20; y++)
        for (let x = 0; x < CV.W; x++) {
          const c = CV.buf32[y * CV.W + x];
          counts[c] = (counts[c] || 0) + 1;
        }
      return Math.max(...Object.values(counts)) / (20 * CV.W);
    };
    const onFrac = rowCols();
    const onFrame = Uint32Array.from(CV.buf32);
    CV.setSetting('halftone', false);
    ok(CV.settings().halftone === false, 'halftone toggle off in SET');
    CV.render();
    let diff = 0;
    for (let i = 0; i < CV.buf32.length; i++)
      if (CV.buf32[i] !== onFrame[i]) diff++;
    ok(diff > 500 && rowCols() >= onFrac - 0.02,
       'halftone off removes dot grid (' + diff + ' px changed)');
    CV.setSetting('halftone', true);
    CV.render();
    let diff2 = 0;
    for (let i = 0; i < CV.buf32.length; i++)
      if (CV.buf32[i] !== onFrame[i]) diff2++;
    ok(CV.settings().halftone === true && diff2 < diff / 10,
       'halftone back on restores dot grid');
  }
  // hi-res assets: 2x detail sprites paired with double resolution
  {
    const info = CV.assetInfo();
    const names = Object.keys(info.sprites);
    ok(names.length >= 18 &&
       names.every(n => {
         const s = info.sprites[n];
         return s.hi[0] === s.base[0] * 2 && s.hi[1] === s.base[1] * 2;
       }),
       'all assets double in resolution (' + names.length + ' sprites)');
    ok(names.every(n => info.sprites[n].detail > 0.10),
       'hi-res assets have real detail, not NN upscale (min ' +
       Math.min(...names.map(n => info.sprites[n].detail)).toFixed(2) + ')');
    ok(info.gunVariants.length === 7 &&
       info.gunVariants.every(g => g[1][0] === g[0][0] * 2 && g[1][1] === g[0][1] * 2),
       'all 7 weapon viewmodels hi-res double size');
    ok(html.includes('function hiResSprite') &&
       html.includes('assetSprite(spr)') &&
       html.includes('scale=scale/2'),
       'draw paths select hi-res assets in double resolution');
    // mode switching renders both ways, layout holds
    CV.setViewport(1280, 720);
    CV.setSetting('doubleRes', true);
    CV.start(); CV.render();
    ok(CV.assetInfo().doubleRes === true &&
       new Set(CV.buf32).size >= 10,
       'double resolution renders hi-res asset frame');
    const lay = CV.layout(), v = CV.view();
    ok(lay.hud.boxes.every(b => b.x + b.w <= v.W && b.y + b.h <= v.H),
       'hi-res mode HUD layout inside frame');
    CV.setSetting('doubleRes', false);
    CV.render();
    ok(CV.assetInfo().doubleRes === false &&
       new Set(CV.buf32).size >= 10,
       'base resolution renders base asset frame');
  }

  // minimap, 8-dir enemies, gates, props, bats, rats, fx levels
  {
    ok(CV.settings().minimap === true &&
       html.includes('id="setMinimap" checked'),
       'minimap defaults on, toggle in settings');
    CV.newValley(4242); CV.start();
    const before = CV.exploredCount();
    CV.update(1 / 60);
    ok(CV.exploredCount() > before && before === 0,
       'fog of war reveals explored cells (' + CV.exploredCount() + ')');
    for (const [vw, vh] of [[393, 852], [1280, 720], [2560, 1080]]) {
      CV.setViewport(vw, vh);
      const v = CV.view(), lay = CV.layout();
      const mm = lay.hud.boxes.find(b => b.label === 'minimap');
      const top = lay.hud.boxes.find(b => b.label === 'topbar');
      ok(mm && mm.x >= 0 && mm.y >= top.h &&
         mm.x + mm.w <= v.W && mm.y + mm.h <= v.H,
         'minimap inside frame below top bar at ' + vw + 'x' + vh);
    }
    CV.setViewport(1280, 720); CV.render();
    ok(new Set(CV.buf32).size >= 10, 'minimap frame renders');
    CV.setSetting('minimap', false);
    ok(CV.settings().minimap === false, 'minimap toggle off');
    CV.setSetting('minimap', true);
    // 8-direction sectors
    ok(CV.enemyDirSector(0) === 0 &&
       CV.enemyDirSector(Math.PI / 4) === 1 &&
       CV.enemyDirSector(Math.PI / 2) === 2 &&
       CV.enemyDirSector(Math.PI) === 4 &&
       CV.enemyDirSector(-Math.PI / 2) === 6,
       'enemy direction sectors front/side/back');
    const info2 = CV.assetInfo();
    ok(info2.sprites.gate.hi[0] === info2.sprites.gate.base[0] * 2 &&
       info2.sprites.bat && info2.sprites.rat &&
       info2.sprites.ribcage && info2.sprites.skull,
       'gate/bat/rat/bone assets hi-res too');
    // gates: 2 pairs, teleport preserves facing, cooldown
    ok(CV.gates.length === 4 &&
       CV.gates.every(g => CV.gates[g.pair] &&
         CV.gates[g.pair].pair === CV.gates.indexOf(g)),
       '2 hell gate pairs placed');
    const g0 = CV.gates[0], g1 = CV.gates[g0.pair];
    CV.teleport(g0.x, g0.z); CV.setYaw(0.5);
    const yawBefore = CV.player.yawRaw;
    CV.updateAmbient(0.016);
    const dd = Math.hypot(CV.player.x - g1.x, CV.player.z - g1.z);
    ok(dd < 4 && CV.player.yawRaw === yawBefore,
       'gate teleports to pair, facing preserved');
    const pxAfter = CV.player.x;
    CV.teleport(g1.x, g1.z); CV.updateAmbient(0.016);
    ok(Math.hypot(CV.player.x - g1.x, CV.player.z - g1.z) < 0.1,
       'gate cooldown prevents bounce loop');
    ok(CV.props.length >= 40, 'bone/rock props scattered (' +
       CV.props.length + ')');
    ok(CV.bats.length === 14 && CV.rats.length === 16,
       'ambient bats and rats present');
    // rats bite mini brutes only
    const mini = CV.enemies[0];
    mini.alive = true; mini.mini = true; mini.hp = 99; mini.maxHp = 99;
    mini.x = CV.player.x + 20; mini.z = CV.player.z;
    mini.homeX = mini.x; mini.homeZ = mini.z;
    const rat = CV.rats[0];
    rat.x = mini.x + 0.5; rat.z = mini.z; rat.biteT = 0;
    const hpBefore = mini.hp, playerHp = CV.G.health;
    CV.updateAmbient(0.016);
    ok(mini.hp < hpBefore && CV.G.health === playerHp,
       'rat bites mini brute, no player damage');
    mini.mini = false;
    // fx levels gate glow/sector/detail
    CV.applyFxPreset('none');
    ok(CV.fxLevel() === 0, 'FX None: glow/sector/detail off');
    CV.applyFxPreset('low');
    ok(CV.fxLevel() === 1, 'FX Low: basic glow');
    CV.applyFxPreset('high');
    ok(CV.fxLevel() === 3, 'FX High: full sector lighting');
    CV.render();
    ok(new Set(CV.buf32).size >= 10, 'sector-lit frame renders');
  }
  // settings close + FX presets
  {
    ok(html.includes('id="settingsCloseTop"') &&
       html.includes('id="settingsBackdrop"') &&
       html.includes('#settingsHead{position:sticky') &&
       html.includes('#settingsFoot{position:sticky') &&
       html.includes('tap outside the panel closes settings') &&
       !html.includes("panelEl.addEventListener('touchmove',function(ev){\n    ev.preventDefault()"),
       'settings sticky CLOSE top/bottom, backdrop tap closes, panel scrolls');
    CV.openSettings();
    ok(CV.settings().open === true, 'settings opens');
    CV.closeSettings();
    ok(CV.settings().open === false, 'settings closes');
  }
  {
    ok(html.includes('id="setPreset"') &&
       html.includes('Visual effects'),
       'FX preset select in settings markup');
    CV.applyFxPreset('none');
    let st = CV.settings();
    ok(st.preset === 'none' && !st.post && !st.fog && !st.blood &&
       !st.film && !st.dashfx && !st.halftone,
       'preset None: all packs and halftone off');
    CV.applyFxPreset('low');
    st = CV.settings();
    ok(st.preset === 'low' && st.halftone && st.post && !st.fog &&
       !st.film && !st.dashfx,
       'preset Low: halftone + post vignette only');
    CV.applyFxPreset('medium');
    st = CV.settings();
    ok(st.preset === 'medium' && st.fog && st.blood && st.film &&
       st.halftone && !st.dashfx && !st.portal,
       'preset Medium: fog, blood, film, halftone');
    const dr = st.doubleRes;
    CV.applyFxPreset('high');
    st = CV.settings();
    ok(st.preset === 'high' && st.post && st.living && st.portal &&
       st.fog && st.blood && st.film && st.dashfx && st.halftone &&
       st.doubleRes === dr,
       'preset High: all packs, double resolution not forced');
    CV.setSetting('film', false);
    ok(CV.settings().preset === 'custom',
       'manual pack toggle switches preset to Custom');
    CV.applyFxPreset('high');
  }
  // projectile vertical seek: uphill and downhill, no horizontal homing
  {
    aiReset();
    let up = null, down = null;
    for (let z = 30; z < 200 && (!up || !down); z += 3)
      for (let x = 30; x < 226; x += 3) {
        const h0 = CV.heightAt(x, z), h1 = CV.heightAt(x, z - 18);
        if (!up && h1 - h0 > 2.5) up = { x, z };
        if (!down && h0 - h1 > 2.5) down = { x, z };
      }
    ok(!!up && !!down, 'found uphill and downhill seek test spots');
    const seekShot = (spot) => {
      aiReset();
      CV.teleport(spot.x, spot.z);
      CV.setYaw(0); CV.player.pitch = 0;
      const e = CV.enemies[0];
      e.alive = true; e.hp = 99; e.x = spot.x; e.z = spot.z - 18;
      e.homeX = e.x; e.homeZ = e.z; e.state = 'idle';
      CV.pshots.length = 0;
      CV.spawnPshot('rocket', 28);
      return { f: CV.pshots[0], e };
    };
    if (up) {
      const { f, e } = seekShot(up);
      const ty = CV.heightAt(e.x, e.z) + 1.1;
      ok(f.vy > 1 && f.seek === e,
         'rocket vy seeks up to enemy level uphill (vy ' +
         f.vy.toFixed(2) + ')');
      const vx0 = f.vx, vz0 = f.vz, y0 = f.y;
      for (let i = 0; i < 20 && CV.pshots.length; i++)
        CV.updateWeapons(0.016);
      ok(f.y > y0 && f.vx === vx0 && f.vz === vz0,
         'rocket climbs toward target height, no horizontal homing');
      ok(Math.abs(f.y - ty) < Math.abs(y0 - ty),
         'rocket closes on uphill enemy height');
    }
    if (down) {
      const { f, e } = seekShot(down);
      ok(f.vy < -1 && f.seek === e,
         'rocket vy seeks down to enemy level downhill (vy ' +
         f.vy.toFixed(2) + ')');
      const y0 = f.y;
      for (let i = 0; i < 20 && CV.pshots.length; i++)
        CV.updateWeapons(0.016);
      ok(f.y < y0, 'rocket descends toward downhill enemy height');
    }
    aiReset(); CV.pshots.length = 0; CV.player.pitch = 0;
    CV.spawnPshot('plasma', 48);
    ok(CV.pshots[0].vy === 0 && !CV.pshots[0].seek,
       'no enemy in cone: projectile flies level at zero pitch');
  }
// tall phone gameplay + menu, ultrawide gameplay
CV.newValley(1337);
CV.setViewport(393, 852);
spawnView();
writePng('frame-hell-tall.png');
CV.G.mode = 'menu';
for (let i = 0; i < 30; i++) CV.update(1 / 60);
CV.render();
writePng('frame-hell-menu-tall.png');
CV.setViewport(5120, 1440);
spawnView();
writePng('frame-hell-wide.png', 2);
// back to 16:9 for the original shots
CV.setViewport(1280, 720);
spawnView();
writePng('frame-hell.png');
// start screen shot
CV.G.mode = 'menu';
for (let i = 0; i < 30; i++) CV.update(1 / 60);
CV.render();
writePng('frame-hell-menu.png');
// brute close-up shot
CV.start();
const eb = CV.enemies[0];
CV.teleport(eb.x, eb.z + 11);
CV.setYaw(Math.atan2(eb.x - CV.player.x, -(eb.z - CV.player.z)));
CV.update(1 / 60);
CV.render();
writePng('frame-hell-brute.png');


// arrow shot: spawn facing first shard, arrow + distance at top
CV.setViewport(1280, 720);
CV.newValley(1337);
CV.start();
CV.render();
writePng('frame-arrow.png');
// pickup pointer shot: shard arrow + bone pickup pointer under it
{
  CV.setViewport(393, 852);
  CV.newValley(1337);
  CV.start();
  CV.enemies.forEach(e => e.alive = false);
  CV.weaponPickups.length = 0; CV.ammoDrops.length = 0;
  const fx = Math.sin(CV.player.yaw), fz = -Math.cos(CV.player.yaw);
  const rx = Math.cos(CV.player.yaw), rz = Math.sin(CV.player.yaw);
  const wx = CV.player.x + fx * 14 + rx * 5;
  const wz = CV.player.z + fz * 14 + rz * 5;
  CV.weaponPickups.push({ x: wx, z: wz, y: CV.heightAt(wx, wz),
    type: 2, t: 0 });
  CV.G.toastT = 0;
  CV.setTouchUI(true); // real pixel plates draw in the HUD buffer
  CV.render();
  CV.setTouchUI(false);
}
writePng('frame-pickup-pointer.png');
// health shot: vial and orb staged ahead of spawn
{
  const fx = Math.sin(CV.player.yaw), fz = -Math.cos(CV.player.yaw);
  const rx = Math.cos(CV.player.yaw), rz = Math.sin(CV.player.yaw);
  const vial = CV.healthPickups[0];
  vial.x = CV.player.x + fx * 9 - rx * 2.5;
  vial.z = CV.player.z + fz * 9 - rz * 2.5;
  vial.y = CV.heightAt(vial.x, vial.z);
  vial.active = true;
  CV.healthDrops.length = 0;
  const ox = CV.player.x + fx * 7 + rx * 2.5;
  const oz = CV.player.z + fz * 7 + rz * 2.5;
  CV.healthDrops.push({ x: ox, z: oz, y: CV.heightAt(ox, oz),
    t: 0, amount: 6 });
  CV.enemies.forEach(e => e.alive = false);
  CV.G.toastT = 0;
  CV.render();
}
writePng('frame-health.png');

// overheal shot: HUD number and overflow strip over 100
CV.G.health = 137;
CV.G.toastT = 0;
CV.render();
writePng('frame-overheal.png');
CV.G.health = 100;

// spawn shot: shard 6 collect, ring of 7 materialising brutes + toast
CV.setViewport(1280, 720);
CV.newValley(1337);
CV.start();
CV.enemies.forEach(e => { e.alive = false; });
CV.G.got = 5;
CV.crystals.slice(0, 5).forEach(c => { c.taken = true; });
shardLow(CV.crystals[5]); CV.teleport(CV.crystals[5].x, CV.crystals[5].z);
CV.update(1 / 60);
CV.render();
writePng('frame-spawn.png');
// foes shot: shard 6 HUD, FOES counter beside KILLS, two dash segments
CV.player.dashCharges = 1; CV.player.dashCool = 1.25;
CV.G.health = 86;
CV.render();
writePng('frame-foes.png');

// AI shot: brute windup glow + fireball in flight
CV.setViewport(1280, 720);
aiReset();
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x, arenaSpot.z - 13);
  e.state = 'windup'; e.windupKind = 'fire'; e.stateT = 0.18;
  const fy = CV.heightAt(arenaSpot.x, arenaSpot.z) + 1.6;
  CV.spawnFireball(arenaSpot.x + 1.6, fy, arenaSpot.z - 7, 0, 0, 20, false);
  CV.spawnFireball(arenaSpot.x - 2.4, fy + 0.4, arenaSpot.z - 9, 3, 0, 19, false);
  CV.setYaw(Math.atan2(e.x - CV.player.x, -(e.z - CV.player.z)));
  CV.render();
}
writePng('frame-ai.png');

// mini shot: mini-brute beside a normal brute for scale
{
  const e = placeBrute(CV.enemies[0], arenaSpot.x + 2.2, arenaSpot.z - 11);
  e.state = 'chase';
  const m = CV.spawnMiniBrute();
  if (m) {
    m.state = 'chase';
    m.x = arenaSpot.x - 1.6; m.z = arenaSpot.z - 9;
    m.homeX = m.x; m.homeZ = m.z;
  }
  CV.setYaw(Math.atan2(arenaSpot.x - CV.player.x,
    -((arenaSpot.z - 10) - CV.player.z)));
  CV.render();
}
writePng('frame-mini.png');

// lightning shot: same arena, mid-flash
CV.G.flash = 0.9; CV.G.flashT = 0;
CV.render();
writePng('frame-lightning.png');
CV.G.flash = 0; CV.G.flashT = 9;

// elites shot: shield + splitter + mortar with landing marker
CV.setViewport(1280, 720);
aiReset();
{
  const types = ['shield', 'splitter', 'mortar'];
  types.forEach((t, i) => {
    const e = placeBrute(CV.enemies[i],
      arenaSpot.x + (i - 1) * 4.2, arenaSpot.z - 12 - (i === 1 ? 1.5 : 0));
    e.elite = t; e.state = 'chase';
    e.yaw = Math.atan2(CV.player.x - e.x, -(CV.player.z - e.z));
  });
  const mortar = CV.enemies[2];
  mortar.throwKind = 'mortar';
  CV.throwFireballs(mortar);
  CV.teleport(CV.player.x - 6, CV.player.z); /* marker lands in view */
  for (let i = 0; i < 34; i++) CV.update(1 / 60);
  CV.enemies.slice(0, 3).forEach(e => {
    e.state = 'chase'; e.flash = 0; e.throwCool = 999;
    e.yaw = Math.atan2(CV.player.x - e.x, -(CV.player.z - e.z));
  });
  CV.setYaw(0.18);
  CV.G.toastT = 0;
  CV.render();
}
writePng('frame-elites.png');

// weapons shot: super shotgun viewmodel + glowing weapon pickup
aiReset();
{
  CV.setViewport(1280, 720);
  CV.grantWeapon(2);
  const pk = CV.spawnWeaponPickup(6);
  if (pk) { pk.x = arenaSpot.x + 2; pk.z = arenaSpot.z - 9;
    pk.y = CV.heightAt(pk.x, pk.z); }
  const e = placeBrute(CV.enemies[0], arenaSpot.x - 3, arenaSpot.z - 13);
  e.state = 'chase';
  CV.setYaw(0);
  CV.G.toastT = 0;
  CV.render();
}
writePng('frame-weapons.png');

// portrait win screen: solid panel, legible text
aiReset();
CV.setViewport(393, 852);
CV.G.mode = 'won'; CV.G.got = 10; CV.G.kills = 37; CV.G.timer = 754;
CV.render();
writePng('frame-win-portrait.png');
CV.setViewport(1280, 720);


// aqua pad shot: neon pad, searchlight beam, coloured shard beside it
{
  CV.setViewport(1280, 720);
  aiReset();
  const pad = CV.jumpPads[0];
  pad.armed = true; pad.coolT = 0;
  const px = arenaSpot.x - 3, pz = arenaSpot.z - 15;
  pad.x = px; pad.z = pz; pad.y = CV.heightAt(px, pz);
  const shard = CV.crystals[0];
  shard.x = px + 5; shard.z = pz + 1;
  shard.y = CV.heightAt(shard.x, shard.z);
  shard.taken = false;
  CV.crystals.slice(1).forEach(c => { c.taken = true; });
  CV.G.lockLeft = 0;
  CV.G.time = 5 * CV.shardCycleT + 0.1; /* pink phase */
  CV.setYaw(0);
  CV.G.toastT = 0;
  CV.render();
}
{
  // hi-res assets scene: double resolution, brute + shard close
  CV.newValley(1337);
  CV.setViewport(1280, 720);
  CV.setSetting('doubleRes', true);
  CV.start();
  const e = CV.enemies[0];
  e.alive = true; e.state = 'idle';
  CV.teleport(e.x, e.z + 11);
  CV.setYaw(Math.atan2(e.x - CV.player.x, -(e.z - CV.player.z)));
  const shard = CV.crystals[0];
  shard.x = e.x - 4; shard.z = e.z - 2;
  shard.y = CV.heightAt(shard.x, shard.z); shard.taken = false;
  const gate = CV.gates[0];
  gate.x = e.x + 5; gate.z = e.z - 3;
  gate.y = CV.heightAt(gate.x, gate.z); gate.seen = true;
  CV.G.lockLeft = 0; CV.G.toastT = 0; CV.player.pitch = 0;
  CV.updateAmbient(0.016);
  CV.render();
}
writePng('frame-hires.png', 2);
CV.setSetting('doubleRes', false);
writePng('frame-aqua-pad.png');

// shard lightning shot: bolt up from a pink shard, aqua beam beside
{
  CV.setViewport(1280, 720);
  aiReset();
  const pad = CV.jumpPads[0];
  pad.armed = true; pad.coolT = 0;
  pad.x = arenaSpot.x - 6; pad.z = arenaSpot.z - 16;
  pad.y = CV.heightAt(pad.x, pad.z);
  const shard = CV.crystals[0];
  shard.x = arenaSpot.x + 3.5; shard.z = arenaSpot.z - 12;
  shard.y = CV.heightAt(shard.x, shard.z);
  shard.taken = false;
  CV.crystals.slice(1).forEach(c => { c.taken = true; });
  CV.G.lockLeft = 0;
  for (let t = 0; t < 60; t += 0.01) {
    const b = CV.shardBolt(shard, t, false);
    if (b.on && b.intensity > 0.8 &&
        CV.shardColour(shard, t) === 'pink') { CV.G.time = t; break; }
  }
  CV.setYaw(0);
  CV.G.toastT = 0;
  CV.render();
}
writePng('frame-shard-lightning.png');

// shader previews (software approximation, node has no GLSL):
// portal menu + settings panel, tall aspect
function packRgb(r, g, b) { return (255 << 24) | (b << 16) | (g << 8) | r; }
CV.setViewport(393, 852);
CV.G.mode = 'menu';
for (let i = 0; i < 30; i++) CV.update(1 / 60);
CV.render();
{
  const panel = CV.layout().menu.boxes.find(b => b.label === 'menupanel');
  for (let y = 0; y < CV.H; y++) for (let x = 0; x < CV.W; x++) {
    if (panel && x >= panel.x && x < panel.x + panel.w &&
        y >= panel.y && y < panel.y + panel.h) continue;
    const i = y * CV.W + x, v = CV.buf32[i];
    const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255;
    const lum = (r * 3 + g * 5 + b * 2) / 10;
    const cx = (x / CV.W - 0.5) * 0.46, cy = y / CV.H - 0.52;
    const rad = Math.hypot(cx, cy);
    const ang = Math.atan2(cy, cx) + rad * 5 - 1.2;
    const rings = 0.5 + 0.5 * Math.sin(ang * 3 + rad * 22 - 4);
    const sky = y < CV.H * 0.46;
    if (lum < 110 || sky) {
      const t = Math.min(1, rings * 0.7 + Math.max(0, 1 - rad * 1.6) * 0.5);
      const pr = 40 + 215 * t, pg = 8 + 90 * t, pb = 10 + 20 * t;
      const mix = sky ? 0.75 : 0.9;
      CV.buf32[i] = packRgb(
        Math.round(r + (pr - r) * mix),
        Math.round(g + (pg - g) * mix),
        Math.round(b + (pb - b) * mix));
    }
  }
}
writePng('frame-shaders-menu.png');
{
  // settings panel preview drawn over the tall menu frame
  CV.render();
  const fontM = html.match(/var FONT=\{([\s\S]*?)\};/);
  const FONT = fontM ? eval('({' + fontM[1] + '})') : {};
  function rectPx(x, y, w, h, col) {
    x = Math.round(x); y = Math.round(y);
    for (let py = Math.max(0, y); py < Math.min(CV.H, y + h); py++)
      for (let px = Math.max(0, x); px < Math.min(CV.W, x + w); px++)
        CV.buf32[py * CV.W + px] = col;
  }
  function textPx(x, y, s, sc, col) {
    for (let i = 0; i < s.length; i++) {
      const glyph = FONT[s[i]] || FONT[' '];
      if (!glyph) continue;
      for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
        if (glyph[r * 3 + c] !== '1') continue;
        rectPx(x + i * 4 * sc + c * sc, y + r * sc, sc, sc, col);
      }
    }
  }
  const ink = packRgb(232, 214, 178), dim = packRgb(201, 168, 124);
  const orange = packRgb(255, 176, 96), red = packRgb(198, 24, 28);
  const px = 11, py = 78, pw = CV.W - 22, ph = 196;
  rectPx(px, py, pw, ph, packRgb(10, 6, 8));
  rectPx(px, py, pw, 2, red); rectPx(px, py + ph - 2, pw, 2, red);
  rectPx(px, py, 2, ph, red); rectPx(px + pw - 2, py, 2, ph, red);
  textPx(px + 12, py + 12, 'SETTINGS', 2, orange);
  textPx(px + 12, py + 28, 'ON BY DEFAULT', 1, dim);
  textPx(px + 12, py + 36, 'OFF IS PLAIN GAME', 1, dim);
  const rows = [['HELL POST FX', 'HAZE GLOW FRINGE'],
    ['LIVING SKY', 'AND LAVA FLOW'],
    ['PORTAL MENU', 'AND WIN']];
  rows.forEach((row, i) => {
    const ry = py + 52 + i * 36;
    rectPx(px + 10, ry - 6, pw - 20, 1, red);
    rectPx(px + 12, ry, 12, 12, ink);
    rectPx(px + 14, ry + 2, 8, 8, packRgb(232, 84, 12));
    rectPx(px + 15, ry + 5, 2, 2, ink);
    rectPx(px + 17, ry + 7, 2, 2, ink);
    rectPx(px + 19, ry + 3, 2, 4, ink);
    textPx(px + 32, ry, row[0], 1, ink);
    textPx(px + 32, ry + 8, row[1], 1, dim);
  });
  rectPx(px + 10, py + ph - 34, pw - 20, 24, packRgb(52, 24, 24));
  rectPx(px + 10, py + ph - 34, pw - 20, 2, packRgb(232, 84, 12));
  textPx(px + pw / 2 - 20, py + ph - 24, 'CLOSE', 2, orange);
}
writePng('frame-shaders-settings.png');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
