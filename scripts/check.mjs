// Crystal Vale check: syntax, headless harness, frame PNG.
// Usage: node scripts/check.mjs [--shot]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import vm from 'node:vm';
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
ok(html.includes('<title>Crystal Vale</title>'), 'title present');
ok(!html.includes('\u2014'), 'no em dashes');
ok(/maximum-scale=1/.test(html) && /user-scalable=no/.test(html) &&
   /viewport-fit=cover/.test(html), 'viewport zoom lock present');
ok(/touch-action:none/.test(html) && /overscroll-behavior:none/.test(html),
   'touch-action + overscroll lock present');
ok(html.includes('FIND 7 BLOOD SHARDS') && html.includes('GUARDED BY HELL BRUTES'),
   'hell objective text present');
ok(!html.includes('AMBER CRYSTALS') && !html.includes('STONE SENTINELS'),
   'old happy objective text gone');
// palette: no bright green, no teal, no blue sky left
const palM = html.match(/var PAL=\[([\s\S]*?)\];/);
const pal = palM ? [...palM[1].matchAll(/\[(\d+),(\d+),(\d+)\]/g)]
  .map(m => [+m[1], +m[2], +m[3]]) : [];
ok(pal.length === 16, 'palette has 16 colours (' + pal.length + ')');
ok(!pal.some(c => c[1] > c[0] + 40 && c[1] > c[2] + 40), 'no bright green in palette');
ok(!pal.some(c => c[1] > 90 && c[2] > 90 && c[0] < 80), 'no teal in palette');
ok(!pal.some(c => c[2] > c[0] + 30), 'no blue sky in palette');
ok(html.includes('gesturestart') && html.includes('gesturechange') &&
   html.includes('gestureend') && html.includes('dblclick') &&
   html.includes('lastTouchEnd'), 'gesture/dblclick/double-tap handlers present');
ok(html.includes('100dvw') && html.includes('100dvh') &&
   !html.includes('177.78vh'), 'canvas fills viewport, no letterbox CSS');
ok(html.includes('safe-area-inset-right') &&
   html.includes('safe-area-inset-bottom'),
   'touch buttons respect safe-area insets');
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
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'index.html<script>' });
const CV = sandbox.CrystalVale;
ok(!!CV, 'boots and exposes CrystalVale');
ok(CV.state().mode === 'menu', 'starts in menu');
ok(CV.state().trees >= 100, 'trees >= 100 (' + CV.state().trees + ')');
ok(CV.crystals.length === 7, '7 blood shards');
ok(CV.enemies.length === 8, '8 enemies');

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
for (let i = 0; i < 70; i++) CV.update(1 / 60);
ok(CV.state().ammo === 12, 'auto reload refills mag');

// enemy kill: teleport in front of an enemy, aim, shoot 3x
const e = CV.enemies[0];
CV.teleport(e.x, e.z + 8);
CV.setYaw(Math.atan2(e.x - CV.player.x, -(e.z - CV.player.z)));
for (let s = 0; s < 3; s++) { CV.update(0.2); CV.fire(); }
ok(!e.alive && CV.state().kills >= 1, '3 hits kill brute, kill counted');

// crystal collect + win
for (const c of CV.crystals) {
  if (c.taken) continue;
  CV.teleport(c.x, c.z);
  CV.update(1 / 60);
}
ok(CV.state().got === 7, 'all shards collectable');
ok(CV.state().mode === 'won', 'win state at 7 shards');

// restart + death
CV.start();
ok(CV.state().mode === 'playing' && CV.state().got === 0, 'restart resets run');
CV.G.health = 5;
const e2 = CV.enemies[0];
CV.teleport(e2.x + 1.5, e2.z);
for (let i = 0; i < 200 && CV.state().mode === 'playing'; i++) CV.update(1 / 60);
ok(CV.state().mode === 'dead', 'enemy melee can kill player');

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
    ['hp', 'hpbar', 'health', 'timer', 'shard', 'shardcount', 'kills',
     'ammo', 'toast'].includes(b.label));
  let clash = '';
  for (let i = 0; i < key.length; i++)
    for (let j = i + 1; j < key.length; j++)
      if (overlaps(key[i], key[j])) clash = key[i].label + '/' + key[j].label;
  ok(!clash, name + ' key HUD boxes do not overlap' + (clash ? ' (' + clash + ')' : ''));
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
// tall phone gameplay + menu, ultrawide gameplay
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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
