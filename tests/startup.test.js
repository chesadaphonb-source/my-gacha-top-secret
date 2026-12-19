'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const C = require('../core.js');
const Sheets = require('../sheet-sync.js');
const { inspectServer } = require('../launch.js');
const { projectId, buildId } = require('../serve.js');
const response = (data, status = 200) => new Response(typeof data === 'string' ? data : JSON.stringify(data), { status });

test('launcher reuses its current server and identifies outdated versions', async () => {
  for (const [version, kind] of [[buildId, 'current'], ['older-build', 'outdated']]) {
    const result = await inspectServer(async () => response({ app: 'cosmic-wish-local', projectId, buildId: version, pid: 1234 }));
    assert.deepEqual(result, { kind, pid: 1234 });
  }
});
test('launcher will not restart another project or an unrelated service', async () => {
  assert.deepEqual(await inspectServer(async () => response({ app: 'cosmic-wish-local', projectId: 'another-checkout', pid: 1234 })), { kind: 'other' });
  assert.deepEqual(await inspectServer(async url => url.endsWith('/__health') ? response('Not found', 404) : response('<title>Another application</title>')), { kind: 'other' });
});
test('launcher recognizes a legacy server only after checking its core source', async () => {
  const core = fs.readFileSync(path.join(__dirname, '../core.js'), 'utf8');
  const mockFetch = async url => url.endsWith('/__health') ? response('Not found', 404) : url.endsWith('/core.js') ? response(core) : response('<title>Cosmic Wish · ห้องควบคุมการสุ่ม</title>');
  assert.deepEqual(await inspectServer(mockFetch), { kind: 'legacy' });
  assert.deepEqual(await inspectServer(async () => { throw new Error('Connection refused'); }), { kind: 'offline' });
});
async function bootUi(withScenes = false, audioEnv = {}) {
  const elements = new Map(), warnings = [], stored = new Map(), scenes = [], writes = [], documentHandlers = new Map();
  function element() {
    const handlers = new Map();
    return { style: { setProperty() {} }, classList: { toggle() {}, add() {}, remove() {} }, dataset: {}, children: [], value: '', disabled: true,
      addEventListener(type, fn) { handlers.set(type, fn); }, emit(type) { return handlers.get(type)?.({ target: this }); },
      setAttribute(name, value) { this[name] = value; }, focus() { this.focused = true; }, showModal() { this.open = true; }, close() { this.open = false; },
      append(...children) { this.children.push(...children); }, replaceChildren(...children) { this.children = children; }, querySelectorAll() { return []; }, getContext() { return null; }
    };
  }
  const get = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) get(match[1]);
  const tabs = [], panels = [];
  for (const name of ['participants', 'prizes', 'sheet', 'history']) {
    const suffix = name[0].toUpperCase() + name.slice(1);
    const tab = get('tab' + suffix), panel = get('panel' + suffix);
    tab.dataset.tab = name; panel.dataset.panel = name; tabs.push(tab); panels.push(panel);
  }
  const saved = C.createState();
  saved.participants = [{ id: '001', name: 'ผู้ร่วมงาน', details: [] }]; saved.total = 1;
  const original = structuredClone(saved);
  const db = { transaction(store, mode) { if (mode === 'readwrite') writes.push(mode); return { objectStore() { return { get() { const request = { result: saved }; queueMicrotask(() => request.onsuccess()); return request; } }; } }; } };
  const factory = { create(canvas, options) { const scene = { available: true, active: false, destroyed: false,
    getStats() { return { reduced: false, huntReady: !this.night, ecosystem: { active: this.active, available: true, phase: this.active ? 'enter' : 'calm' } }; },
    setNight(value) { this.night=!!value; },
    startHunt() { this.active = true; options.onHuntChange?.(); return true; }, endHunt() { this.active = false; options.onHuntChange?.(); return true; },
    setSpeed() {}, start() {}, pause() {}, destroy() { this.destroyed = true; } }; scenes.push(scene); return scene; } };
  const sandbox = {
    window: { WishCore: C, WishSheets: Sheets, WishAppearance: require('../appearance.js'), ...audioEnv,
      ...(withScenes ? { PicnicScene: factory, ForestScene: factory, CosmicSpace: factory } : {}),
      localStorage: { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value) },
      crypto: require('node:crypto').webcrypto, addEventListener() {} },
    document: { hidden: false, body: element(), getElementById: get, querySelector: get, querySelectorAll: selector => selector === '.manage-tab' ? tabs : selector === '[data-panel]' ? panels : [], createElement: element, addEventListener(type, fn) { if (!documentHandlers.has(type)) documentHandlers.set(type, []); documentHandlers.get(type).push(fn); } },
    indexedDB: { open() { const request = { result: db }; queueMicrotask(() => request.onsuccess()); return request; } },
    matchMedia: () => ({ matches: false, addEventListener() {} }), structuredClone, console: { warn(...args) { warnings.push(args); }, error() {}, log() {} },
    setTimeout: () => 1, clearTimeout() {}, URL, URLSearchParams, crypto: require('node:crypto').webcrypto
  };
  vm.createContext(sandbox); vm.runInContext(fs.readFileSync(path.join(__dirname, '../script.js'), 'utf8'), sandbox);
  await new Promise(resolve => setImmediate(resolve));
  return { get, warnings, sandbox, stored, scenes, writes, saved, original, emitDocument(type, event) { documentHandlers.get(type)?.forEach(fn => fn(event)); } };
}
test('missing scene module still opens the saved activity and enables management', async () => {
  const { get, warnings } = await bootUi();
  assert.equal(get('loadButton').disabled, false); assert.equal(get('addPrizeButton').disabled, false);
  assert.equal(get('poolCount').textContent, '1'); assert.equal(get('saveStatus').textContent, 'บันทึกในเครื่องแล้ว');
  assert.equal(get('spaceViewButton').disabled, true); assert.equal(warnings.length, 1);
});
test('gear switches themes and management tabs without writing or changing the activity', async () => {
  const { get, sandbox, stored, scenes, writes, saved, original } = await bootUi(true);
  get('settingsButton').emit('click'); assert.equal(get('settingsDialog').open, true);
  for (const name of ['space', 'picnic', 'forest']) {
    const radio = get({space:'themeSpace', picnic:'themePicnic', forest:'themeForest'}[name]);
    radio.value = name; radio.checked = true; radio.emit('change');
    if (name==='picnic') {
      assert.equal(get('themePicnic').checked,true);
      assert.equal(get('themeSpace').checked,false);
      assert.equal(get('themeForest').checked,false);
      assert.equal(get('huntControls').hidden,true);
      assert.equal(get('forestNightRow').hidden,true);
      assert.match(get('themeTitle').textContent,/ปิกนิก/);
    }
    assert.equal(sandbox.document.body.dataset.theme, name);
    assert.equal(JSON.parse(stored.get('wish-appearance-v1')).theme, name);
  }
  assert.equal(scenes.length, 4); assert.ok(scenes.slice(0, -1).every(scene => scene.destroyed));
  get('openManageButton').emit('click'); assert.equal(get('managementDialog').open, true);
  assert.equal(get('panelParticipants').hidden, false); assert.equal(get('panelPrizes').hidden, true);
  get('tabPrizes').emit('click'); assert.equal(get('panelPrizes').hidden, false); assert.equal(get('panelParticipants').hidden, true);
  get('openHistoryButton').emit('click'); assert.equal(get('panelHistory').hidden, false);
  assert.deepEqual(saved, original); assert.equal(writes.length, 0); assert.equal(get('poolCount').textContent, '1');
});

test('participant import presents duplicates, keeps errors inside management, and cancels without writing',async()=>{
  const {get,writes,saved,original}=await bootUi(true,{location:{hash:'#participants'}});
  assert.equal(get('managementDialog').open,true);
  const input=get('csvFile');
  const select=text=>{
    input.files=[{size:text.length,name:'demo.csv',text:async()=>text}];
    return input.emit('change');
  };
  await select('id,name\n01,A\n01,B');
  assert.equal(get('csvStatus').hidden,false);
  assert.match(get('csvStatus').textContent,/2 และ 3/);
  assert.equal(get('poolCount').textContent,'1');
  const pending=select('id,name\n01,A\n02,B\n01,A');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(get('csvStatus').hidden,true);
  assert.equal(get('actionDialog').open,true);
  assert.match(get('dialogDescription').textContent,/3 แถวข้อมูล · 2 รหัสไม่ซ้ำ/);
  assert.match(get('dialogConfirm').textContent,/ข้ามแถวซ้ำและใช้ 2 คน/);
  get('dialogCancel').emit('click');await pending;
  assert.deepEqual(saved,original);
  assert.equal(writes.length,0);
  assert.equal(get('poolCount').textContent,'1');
});

test('speaker buttons share opt-in and volume settings without altering activity data',async()=>{
  const audioEnv = {
    WishSound:require('../soundscape.js'),WishSoundBank:require('../sound-bank.js'),
    Worker:class { postMessage(){} terminate(){} },
    AudioContext:class {
      state='running';
      createGain(){return {gain:{setTargetAtTime(){}},connect(){}};}
      async close() {}
    },setTimeout:()=>1,clearTimeout(){}
  };
  const {get,stored,writes,saved,original}=await bootUi(true,audioEnv);
  assert.equal(get('soundButton').hidden,false);
  assert.equal(get('soundButton')['aria-pressed'],'false');
  get('soundButton').emit('click');
  assert.equal(get('soundEnabled').checked,true);
  assert.equal(get('showSoundButton')['aria-pressed'],'true');
  get('spaceViewButton').emit('click');get('scenicMenuButton').emit('click');
  get('scenicSoundButton').emit('click');
  assert.equal(get('soundButton')['aria-pressed'],'false');
  assert.equal(get('soundEnabled').checked,false);
  get('exitSpaceViewButton').emit('click');get('settingsButton').emit('click');
  get('effectsVolume').value='23';get('effectsVolume').emit('input');
  assert.equal(get('effectsLevel').textContent,'23%');
  assert.deepEqual(JSON.parse(stored.get('wish-sound-v1')),{ambience:40,effects:23});
  assert.deepEqual(saved,original);assert.equal(writes.length,0);
});

test('scenic view starts with its controls tucked away and keeps menu, exit and Escape accessible', async () => {
  const { get, emitDocument, writes } = await bootUi(true);
  get('spaceViewButton').emit('click');
  assert.equal(get('voyageControls').hidden, true); assert.equal(get('scenicMenuButton').hidden, false);
  assert.equal(get('scenicMenuButton')['aria-expanded'], 'false'); assert.equal(get('scenicMenuButton').focused, true);
  get('scenicMenuButton').emit('click'); assert.equal(get('voyageControls').hidden, false); assert.equal(get('scenicMenuButton')['aria-expanded'], 'true');
  get('closeScenicMenuButton').emit('click'); assert.equal(get('voyageControls').hidden, true);
  get('scenicMenuButton').emit('click'); get('exitSpaceViewButton').emit('click');
  assert.equal(get('voyageControls').hidden, true); assert.equal(get('scenicMenuButton').hidden, true); assert.equal(get('mainContent').inert, false);
  assert.equal(get('spaceViewButton').focused, true);
  get('spaceViewButton').emit('click'); assert.equal(get('voyageControls').hidden, true);
  emitDocument('keydown', { key: 'Escape' }); assert.equal(get('scenicMenuButton').hidden, true); assert.equal(get('mainContent').inert, false);
  assert.equal(writes.length, 0);
});

test('hunt controls start and finish only a forest event and never write participant or prize data', async () => {
  const { get, scenes, writes, saved, original } = await bootUi(true);
  get('spaceViewButton').emit('click'); get('scenicMenuButton').emit('click');
  assert.equal(get('huntControls').hidden, false); assert.equal(get('startHuntButton').disabled, false); assert.equal(get('endHuntButton').disabled, true);
  get('startHuntButton').emit('click'); assert.equal(scenes.at(-1).active, true); assert.equal(get('startHuntButton').disabled, true); assert.equal(get('endHuntButton').disabled, false);
  get('endHuntButton').emit('click'); assert.equal(scenes.at(-1).active, false); assert.equal(get('startHuntButton').disabled, false);
  get('scenicPauseButton').emit('click'); assert.equal(get('startHuntButton').disabled, true);
  get('startHuntButton').emit('click'); assert.equal(scenes.at(-1).active, false);
  const space=get('themeSpace'); space.value='space';space.checked=true;space.emit('change'); assert.equal(get('huntControls').hidden, true);
  assert.equal(writes.length, 0); assert.deepEqual(saved, original);
});

test('night controls stay in sync, save only the preference and hide when visiting space',async()=>{
 const {get,scenes,stored,writes,saved,original}=await bootUi(true);
 assert.equal(get('forestNight').checked,false);get('spaceViewButton').emit('click');get('scenicMenuButton').emit('click');
 assert.equal(get('previewButton').textContent,'▷ Preview');
 get('nightModeButton').emit('click');assert.equal(scenes.at(-1).night,true);assert.equal(get('forestNight').checked,true);
 assert.equal(get('nightModeButton')['aria-pressed'],'true');assert.equal(get('startHuntButton').disabled,true);
 assert.equal(get('previewButton').textContent,'▷ Preview');
 assert.equal(JSON.parse(stored.get('wish-appearance-v1')).forestNight,true);
 get('forestNight').checked=false;get('forestNight').emit('change');assert.equal(scenes.at(-1).night,false);assert.equal(get('nightModeButton')['aria-pressed'],'false');
 assert.equal(get('previewButton').textContent,'▷ Preview');
 assert.equal(get('startHuntButton').disabled,false);assert.equal(scenes.length,1);
 const space=get('themeSpace');space.value='space';space.checked=true;space.emit('change');assert.equal(get('nightModeButton').hidden,true);assert.equal(get('forestNightRow').hidden,true);
 assert.deepEqual(saved,original);assert.equal(writes.length,0);
});
