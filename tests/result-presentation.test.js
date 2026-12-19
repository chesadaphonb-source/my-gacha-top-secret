'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function rig({ reduced = false, theme = 'forest' } = {}) {
  let now = 0, nextId = 0, focused, reveal, stopped = 0;
  const timers = new Map(), nodes = new Map(), mediaListeners = new Set(), announcements = [];
  function element(tag = 'div', className = '', text = '') {
    const handlers = new Map(), attrs = new Map();
    const el = { tag, className, textContent: text, children: [], hidden: false, style: { setProperty() {} },
      setAttribute: (key, value) => attrs.set(key, value), getAttribute: key => attrs.get(key),
      append(...items) { for (const item of items) { item.parent = this; this.children.push(item); } },
      replaceChildren(...items) { this.children = []; this.append(...items); },
      remove() { this.parent.children = this.parent.children.filter(item => item !== this); },
      querySelectorAll(selector) { return this.children.filter(item => item.classList.contains(selector.slice(1))); },
      querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
      addEventListener: (event, fn) => handlers.set(event, fn),
      emit: event => handlers.get(event)?.({ preventDefault() {} }),
      showModal() { this.open = true; }, close() { this.open = false; }, focus() { focused = this; }
    };
    el.classList = {
      contains: name => el.className.split(/\s+/).includes(name),
      add(...names) { el.className = [...new Set([...el.className.split(/\s+/).filter(Boolean), ...names])].join(' '); },
      remove(...names) { el.className = el.className.split(/\s+/).filter(name => !names.includes(name)).join(' '); },
      toggle(name, on) { if (on ?? !this.contains(name)) this.add(name); else this.remove(name); }
    };
    return el;
  }
  const $ = key => { if (!nodes.has(key)) nodes.set(key, element()); return nodes.get(key); };
  const media = { matches: reduced, addEventListener: (_, fn) => mediaListeners.add(fn), removeEventListener: (_, fn) => mediaListeners.delete(fn) };
  const sandbox = { $, node: element, appearance: { theme }, showDialog: $('showDialog'), fmt: String,
    refreshVoyage() {}, render() {}, clone: structuredClone, demoDraw: value => ({ prize: value, winners: [{ id: 'demo', name: 'จำลองรอบใหม่', details: [] }] }),
    sound: { reveal: enabled => announcements.push(enabled) },
    matchMedia: () => media, console,
    window: { PicnicScene: { play(_canvas,options) {
      reveal=options.reveal;
      options.onPhase('FOOD FIGHT','เริ่มปาอาหาร');
      return () => { stopped++; };
    } } },
    animateForest: (_, __, fn) => { reveal = fn; return () => { stopped++; }; },
    animateUniverse: (_, __, fn) => { reveal = fn; return () => { stopped++; }; },
    setTimeout(fn, delay) { timers.set(++nextId, { fn, at: now + delay }); return nextId; },
    clearTimeout: id => timers.delete(id)
  };
  const source = fs.readFileSync(path.join(__dirname, '../script.js'), 'utf8');
  const code = source.slice(source.indexOf('  function showFlight('), source.indexOf('  function animateForest('));
  vm.createContext(sandbox);
  vm.runInContext(`let showing = false, activeShow, resultPresentation, stopFlight = () => {}, revealFlight = () => {};\n${code}\nglobalThis.api = { showFlight, closeShow };`, sandbox);
  return { $, timers, mediaListeners, announcements, api: sandbox.api, reveal: () => reveal(), skip: () => $('skipButton').emit('click'),
    get focused() { return focused; }, get stopped() { return stopped; },
    cards: () => $('resultGrid').querySelectorAll('.result-card'),
    reduce() { media.matches = true; [...mediaListeners].forEach(fn => fn(media)); },
    tick(until) {
      for (;;) {
        const next = [...timers].filter(([, value]) => value.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at; timers.delete(next[0]); next[1].fn();
      }
      now = until;
    }
  };
}
function draw(count) {
  return { prize: { name: 'รางวัลแห่งลานป่า', color: '#d8b65d' }, winners: Array.from({ length: count }, (_, i) => ({ id: String(i + 1).padStart(3, '0'), name: `ผู้โชคดี ${i + 1}`, details: [{ label: 'สังกัด', value: 'สิ่งแวดล้อม' }] })) };
}
test('picnic preview and real draws both keep names hidden until the scene finishes', () => {
  for (const preview of [true,false]) {
    const r=rig({theme:'picnic'}), data=draw(2);
    r.api.showFlight(data,preview);
    assert.equal(r.$('flightPhase').textContent,'FOOD FIGHT');
    assert.equal(r.$('revealPanel').hidden,true);
    assert.equal(r.cards().length,0);
    r.reveal();r.tick(1449);
    assert.equal(r.cards().length,0);
    r.tick(1450);assert.equal(r.cards().length,1);
    r.skip();assert.equal(r.cards().length,2);
    r.api.closeShow();assert.equal(r.stopped,1);
  }
});


test('ceremony pauses before the prize title, then announces a few winners individually', () => {
  const r = rig(), result = draw(3), before = structuredClone(result);
  r.api.showFlight(result, true); r.reveal();
  assert.equal(r.$('revealPanel').hidden, true); assert.equal(r.cards().length, 0);
  assert.equal(r.$('skipButton').textContent, 'แสดงผลทั้งหมด');
  r.tick(849); assert.equal(r.$('revealPanel').hidden, true);
  r.tick(850); assert.equal(r.$('revealPanel').hidden, false); assert.equal(r.focused, r.$('revealTitle')); assert.equal(r.cards().length, 0);
  assert.equal(r.$('revealTitle').textContent, result.prize.name);
  r.tick(1899); assert.equal(r.cards().length, 0);
  r.tick(1900); assert.equal(r.cards().length, 1);
  r.tick(2380); assert.equal(r.cards().length, 2);
  r.tick(2860); assert.equal(r.cards().length, 3); assert.equal(r.$('revealActions').hidden, true);
  r.tick(3710); assert.equal(r.$('revealActions').hidden, false); assert.equal(r.$('skipButton').hidden, true);
  assert.equal(r.$('resultGrid').getAttribute('aria-busy'), 'false'); assert.equal(r.mediaListeners.size, 0);
  assert.equal(r.focused, r.$('revealTitle')); assert.deepEqual(result, before);
});

test('the prize chime follows the title once even on skip, while viewing history stays quiet', () => {
  const r = rig();
  r.api.showFlight(draw(3), true); r.reveal(); r.tick(849);
  assert.deepEqual(r.announcements, []);
  r.skip(); r.skip(); r.tick(5000);
  assert.deepEqual(r.announcements, [true]);
  r.api.showFlight(draw(2), false, true);
  assert.deepEqual(r.announcements, [true, false]);
});

test('large draws reveal in bounded groups and retain ordered pagination without duplicates', () => {
  const r = rig(), result = draw(125); r.api.showFlight(result, false); r.reveal();
  r.tick(1900); assert.equal(r.cards().length, 20);
  r.tick(4500); assert.equal(r.cards().length, 100);
  r.tick(5350); assert.equal(r.$('replayButton').hidden, true); assert.equal(r.timers.size, 0);
  const more = r.$('resultGrid').querySelector('.more-results'); assert.ok(more); more.emit('click');
  assert.equal(r.cards().length, 125); assert.equal(r.$('resultGrid').querySelector('.more-results'), null);
  assert.deepEqual(r.cards().map(card => card.children[1].textContent), result.winners.map(person => person.id));
});

test('skip reveals every result immediately during the ceremony, title pause or card batches', () => {
  for (const time of [null, 300, 900, 2000, 4500]) {
    const r = rig(); r.api.showFlight(draw(30), true);
    if (time !== null) { r.reveal(); r.tick(time); }
    r.skip();
    assert.equal(r.cards().length, 30); assert.ok(r.cards().every(card => card.classList.contains('instant-card')));
    assert.equal(r.$('revealPanel').hidden, false); assert.equal(r.$('revealActions').hidden, false);
    assert.equal(r.focused, r.$('closeShowButton')); assert.equal(r.timers.size, 0);
    r.tick(20000); assert.equal(r.cards().length, 30);
  }
});

test('Escape finishes an announcement, then closes it; closing or replaying cancels old batches', () => {
  const r = rig(); r.api.showFlight(draw(8), true); r.reveal(); r.tick(2000);
  r.$('showDialog').emit('cancel'); assert.equal(r.cards().length, 8); assert.equal(r.$('showDialog').open, true);
  r.$('showDialog').emit('cancel'); assert.equal(r.$('showDialog').open, false); assert.equal(r.timers.size, 0);
  r.api.showFlight(draw(8), true); r.reveal(); r.tick(4000);
  r.$('replayButton').emit('click'); assert.equal(r.timers.size, 0); assert.equal(r.cards().length, 0);
  r.reveal(); r.skip(); r.tick(30000); assert.equal(r.cards().length, 1); assert.equal(r.cards()[0].children[2].textContent, 'จำลองรอบใหม่');
  r.api.closeShow(); assert.equal(r.mediaListeners.size, 0); assert.equal(r.timers.size, 0); assert.equal(r.stopped, 3);
});

test('reduced motion, history reopening and changing motion preferences bypass the announcement', () => {
  for (const options of [{ reduced: true }, { immediate: true }, { change: true }]) {
    const r = rig(options); r.api.showFlight(draw(5), false, !!options.immediate);
    if (options.change) { r.reveal(); r.tick(2000); r.reduce(); }
    assert.equal(r.cards().length, 5); assert.ok(r.cards().every(card => card.classList.contains('instant-card')));
    assert.equal(r.$('revealActions').hidden, false); assert.equal(r.timers.size, 0); assert.equal(r.mediaListeners.size, 0);
  }
});
