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


// 2c. billboard flicker regressions
CV.setViewport(1280, 720);
CV.start();
const home = { x: CV.player.x, z: CV.player.z }; // spawn
function freezeTime() { CV.G.time = 10; CV.G.bob = 0; CV.player.yOff = 0; }
function isolate() {
  CV.start(); freezeTime();
  CV.enemies.forEach(e => e.alive = false);
  CV.crystals.forEach(c => c.taken = true);
  CV.trees.forEach(t => { t.x = home.x; t.z = home.z + 60; });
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
  const t = CV.trees[0];
  t.x = home.x; t.z = home.z - dist; t.y = CV.heightAt(t.x, t.z); t.s = 1.2;
  freezeTime(); CV.render();
  return diffBuf(snapBuf(), emptyFrame);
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
// depth metric: terrain stores perpendicular distance, capped at cull range
CV.setViewport(5120, 1440);
CV.start(); freezeTime(); CV.render();
let maxDepth = 0;
for (let i = 0; i < CV.depthBuf.length; i++)
  if (CV.depthBuf[i] < 1e8 && CV.depthBuf[i] > maxDepth) maxDepth = CV.depthBuf[i];
ok(maxDepth <= 135.5, 'terrain depth is perpendicular, max ' + maxDepth.toFixed(1));
ok(html.includes('depthBuf[idx]=perp'), 'terrain depth write uses perp distance');
CV.setViewport(1280, 720);

// 2c. shader settings: defaults off, persistence, fallback, source sanity
ok(html.includes('type="checkbox" id="setPost"') &&
   html.includes('type="checkbox" id="setLiving"') &&
   html.includes('type="checkbox" id="setPortal"'),
   'three shader checkboxes present');
ok(!/type="checkbox"[^>]*checked/.test(html),
   'shader checkboxes default unchecked in markup');
ok(html.includes('Hell post FX') && html.includes('Living sky and lava') &&
   html.includes('Portal menu and win'), 'shader checkbox labels present');

function bootFresh(storageData, glMode) {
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
  const storage = {};
  const b = bootFresh(storage, 'ok');
  const s0 = b.CV.settings();
  ok(!s0.post && !s0.living && !s0.portal && !s0.active,
     'shader settings default all off');
  ok(b.glCalls() === 0 && s0.glState === 'off',
     'no WebGL context created while shaders off');
  // toggle post via the real checkbox change listener
  b.els.setPost.checked = true;
  b.els.setPost.listeners.change.forEach(fn => fn());
  ok(b.CV.settings().post && b.CV.settings().active &&
     b.CV.settings().glState === 'ready',
     'checkbox enables post FX and lazy GL init');
  ok(JSON.parse(storage.crystalValeShaders).post === true,
     'shader choice persisted to localStorage');
  b.CV.start(); b.CV.render();
  ok(b.fakeGL.draws > 0 && b.fakeGL.uploads > 0,
     'GL post pass draws and uploads frame');
  ok((b.els.hud.puts || 0) > 0, 'HUD overlay drawn separately');
  b.CV.setSetting('living', true);
  b.CV.setSetting('portal', true);
  const sAll = b.CV.settings();
  ok(sAll.post && sAll.living && sAll.portal, 'all three packs on together');
  b.CV.setSetting('post', false);
  b.CV.setSetting('living', false);
  ok(b.CV.settings().portal && b.CV.settings().active,
     'portal pack works without post FX');
  // settings pause + P key toggle
  b.CV.openSettings();
  ok(b.CV.settings().open && b.CV.settings().paused,
     'opening settings pauses game');
  b.winListeners.keydown.forEach(fn => fn({ key: 'p', preventDefault() {} }));
  ok(!b.CV.settings().open && !b.CV.settings().paused,
     'P key closes settings and resumes');
  // reboot with stored choices restores them
  const b2 = bootFresh(storage, 'ok');
  const s2 = b2.CV.settings();
  ok(!s2.post && !s2.living && s2.portal && s2.active,
     'stored shader choices restored on boot');
}
{
  // WebGL unavailable: plain canvas keeps running, options disabled
  const b = bootFresh({}, 'none');
  b.CV.setSetting('post', true);
  const s = b.CV.settings();
  ok(s.glState === 'unavailable' && !s.active,
     'WebGL failure falls back, shaders inactive');
  ok(b.els.shaderNote.style.display === 'block' &&
     b.els.setPost.disabled && b.els.setLiving.disabled &&
     b.els.setPortal.disabled,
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
  textPx(px + 12, py + 28, 'ALL OFF IS THE', 1, dim);
  textPx(px + 12, py + 36, 'PLAIN GAME', 1, dim);
  const rows = [['HELL POST FX', 'HAZE GLOW FRINGE'],
    ['LIVING SKY', 'AND LAVA FLOW'],
    ['PORTAL MENU', 'AND WIN']];
  rows.forEach((row, i) => {
    const ry = py + 52 + i * 36;
    rectPx(px + 10, ry - 6, pw - 20, 1, red);
    rectPx(px + 12, ry, 12, 12, ink);
    rectPx(px + 14, ry + 2, 8, 8, packRgb(10, 6, 8));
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
