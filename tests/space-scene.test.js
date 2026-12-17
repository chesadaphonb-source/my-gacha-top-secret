'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const Space = require('../space-scene.js');

function rig({ reduced = false, width = 1280, height = 800 } = {}) {
  const frames = new Map(), listeners = new Map(), mediaListeners = new Set(); let id = 0, draws = 0, allocations = 0;
  const gradient = { addColorStop(offset) { assert.ok(offset >= 0 && offset <= 1); } };
  function canvas() {
    allocations++;
    const methods = ['setTransform', 'fillRect', 'save', 'restore', 'beginPath', 'arc', 'ellipse', 'clip', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'stroke', 'fill', 'closePath', 'translate', 'rotate', 'scale', 'clearRect'];
    const ctx = { createLinearGradient: () => gradient, createRadialGradient: () => gradient, drawImage() { draws++; } };
    methods.forEach(name => { ctx[name] = (...values) => { values.filter(x => typeof x === 'number').forEach(x => assert.ok(Number.isFinite(x), name + ' received a non-finite number')); }; });
    return { width: 0, height: 0, getContext: () => ctx };
  }
  const media = { matches: reduced, addEventListener(type, callback) { mediaListeners.add(callback); }, removeEventListener(type, callback) { mediaListeners.delete(callback); } };
  const env = { innerWidth: width, innerHeight: height, devicePixelRatio: 2, document: { hidden: false, createElement: canvas }, matchMedia: () => media,
    requestAnimationFrame(callback) { frames.set(++id, callback); return id; }, cancelAnimationFrame(frame) { frames.delete(frame); },
    addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback); },
    removeEventListener(type, callback) { listeners.get(type)?.delete(callback); }
  };
  return { env, canvas: canvas(), listeners, frames, get draws() { return draws; }, get allocations() { return allocations; },
    frame(now) { const active = [...frames.values()]; frames.clear(); active.forEach(callback => callback(now)); },
    motion(value) { media.matches = value; mediaListeners.forEach(callback => callback({ matches: value })); },
    countListeners() { return [...listeners.values()].reduce((count, set) => count + set.size, 0) + mediaListeners.size; }
  };
}
test('space flight renders five planets, depth stars and asteroids without adding objects per frame', () => {
  const r = rig(), scene = Space.create(r.canvas, { environment: r.env });
  const initial = scene.getStats(), allocations = r.allocations;
  assert.equal(initial.planets, 5); assert.ok(initial.stars >= 350); assert.equal(initial.asteroids, 34);
  for (let i = 0; i < 1200; i++) scene.paint(.05);
  const later = scene.getStats();
  assert.ok(later.distance > initial.distance); assert.equal(later.planets, initial.planets); assert.equal(later.stars, initial.stars); assert.equal(later.asteroids, initial.asteroids);
  assert.equal(r.allocations, allocations); assert.ok(r.draws > 1000); scene.destroy();
});
test('pausing cancels animation and resuming does not jump after time away', () => {
  const r = rig(), scene = Space.create(r.canvas, { environment: r.env });
  r.frame(0); r.frame(40); assert.ok(scene.getStats().distance > 0);
  scene.pause(); const distance = scene.getStats().distance; assert.equal(r.frames.size, 0); assert.equal(scene.getStats().running, false);
  r.frame(100000); assert.equal(scene.getStats().distance, distance);
  scene.start(); r.frame(100000); assert.equal(scene.getStats().distance, distance); r.frame(100040); assert.ok(scene.getStats().distance - distance < 10); scene.destroy();
});
test('reduced motion keeps a still universe and preserves a manual pause', () => {
  const r = rig({ reduced: true }), scene = Space.create(r.canvas, { environment: r.env });
  scene.paint(1); assert.equal(scene.getStats().distance, 0); assert.equal(r.frames.size, 0);
  r.motion(false); assert.equal(scene.getStats().running, true);
  scene.pause(); r.motion(true); r.motion(false); assert.equal(scene.getStats().running, false); scene.destroy();
});
test('mobile uses fewer asteroids; resize and destruction clean up every listener and frame', () => {
  const r = rig({ width: 390, height: 844 }), scene = Space.create(r.canvas, { environment: r.env });
  assert.equal(scene.getStats().asteroids, 18); assert.equal(r.canvas.width, 585);
  r.env.innerWidth = 1440; r.listeners.get('resize').forEach(callback => callback()); assert.equal(scene.getStats().asteroids, 34);
  assert.ok(r.countListeners() > 0); scene.destroy(); scene.destroy(); assert.equal(r.frames.size, 0); assert.equal(r.countListeners(), 0);
});
test('a hidden document does not start an animation loop', () => {
  const r = rig(); r.env.document.hidden = true;
  const scene = Space.create(r.canvas, { environment: r.env }); assert.equal(scene.getStats().running, false); assert.equal(r.frames.size, 0);
  r.env.document.hidden = false; scene.start(); assert.equal(scene.getStats().running, true); scene.destroy();
});
test('Canvas unavailable is a supported fallback', () => {
  const scene = Space.create({ getContext: () => null }); assert.equal(scene.available, false); scene.start(); scene.pause(); scene.paint(); scene.destroy();
});
test('pause, reduced motion and hidden tabs stop pilot motion together with the scene', () => {
  const source = fs.readFileSync(path.join(__dirname, '../script.js'), 'utf8');
  const code = source.slice(source.indexOf('  function refreshVoyage('), source.indexOf('  function setScenicView(')).trim();
  const elements = new Map(); let cssPaused = false, stops = 0, starts = 0, reduced = false;
  const context = {
    ambientScene: { available: true, getStats: () => ({ reduced }), start() { starts++; }, pause() { stops++; } },
    voyagePaused: false, showing: false, sound: null, refreshHuntControls() {}, refreshNightControls() {},
    document: { hidden: false, body: { classList: { toggle(name, value) { assert.equal(name, 'motion-paused'); cssPaused = value; } } } },
    $: id => { if (!elements.has(id)) elements.set(id, { setAttribute() {} }); return elements.get(id); }
  };
  vm.createContext(context); vm.runInContext('this.refresh = (' + code + ')', context);
  context.refresh(); assert.equal(cssPaused, false); assert.equal(starts, 1);
  context.voyagePaused = true; context.refresh(); assert.equal(cssPaused, true); assert.equal(stops, 1);
  context.voyagePaused = false; reduced = true; context.refresh(); assert.equal(cssPaused, true);
  reduced = false; context.document.hidden = true; context.refresh(); assert.equal(cssPaused, true);
  context.document.hidden = false; context.refresh(); assert.equal(cssPaused, false);
});
test('warp sequence integrates the flight scene, reveals once and releases both renderers', () => {
  const r = rig(); let frame, revealed = false, reveals = 0;
  const elements = new Map(), $ = id => { if (!elements.has(id)) elements.set(id, { style: {}, getContext: r.canvas.getContext }); return elements.get(id); };
  const source = fs.readFileSync(path.join(__dirname, '../script.js'), 'utf8');
  const code = source.slice(source.indexOf('  function animateUniverse('), source.indexOf('  async function pinHash(')).trim();
  const sandbox = { $, window: { ...r.env, CosmicSpace: { create: (canvas, options) => Space.create(canvas, { ...options, environment: r.env }) } },
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, performance: { now: () => 1000 }, matchMedia: () => ({ matches: false }),
    requestAnimationFrame(callback) { frame = callback; return 1; }, cancelAnimationFrame() {}, Math
  };
  const animate = vm.runInNewContext('(' + code + ')', sandbox);
  const stop = animate('#70d9da', () => revealed, () => { revealed = true; reveals++; });
  for (const now of [1000, 3200, 5500, 7700, 8200, 14000]) frame(now);
  assert.equal(reveals, 1); assert.ok(r.draws > 0); stop(); assert.equal(r.countListeners(), 0);
});
