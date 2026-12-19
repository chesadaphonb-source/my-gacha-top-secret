'use strict';
(() => {
  const C = window.WishCore;
  const Sheets = window.WishSheets;
  const Appearance = window.WishAppearance;
  const $ = id => document.getElementById(id);
  const fmt = value => Number(value).toLocaleString('th-TH');
  const clone = value => structuredClone(value);
  let state, database, busy = false, locked = false, showing = false, pendingSync = false;
  let channel, toastTimer, stopFlight = () => {}, revealFlight = () => {}, activeShow, resultPresentation;
  const actionDialog = $('actionDialog'), showDialog = $('showDialog');
  let closeAction = () => {}, dialogBusy = false;
  // Connection key deliberately stays in memory; backups and IndexedDB contain no key.
  let sheetToken = '', sheetSending = false, sheetError = '';
  let appearance = { theme: 'forest', paused: false, speed: 1, forestNight: false };
  try { if (Appearance) appearance = Appearance.load(window.localStorage); } catch { /* In-memory settings remain available. */ }
  let ambientScene, voyagePaused = appearance.paused, scenicView = false, fastCruise = appearance.speed > 1.25;
  let managementOpener;
  const soundButtons = ['soundButton', 'scenicSoundButton', 'showSoundButton'];
  function renderSound({ enabled, supported, ambience, effects }) {
    for (const id of soundButtons) {
      $(id).hidden = !supported;
      $(id).title = enabled ? 'ปิดเสียง' : 'เปิดเสียง';
      $(id).setAttribute('aria-pressed', String(enabled));
    }
    $('soundSettings').hidden = !supported;
    $('soundEnabled').checked = enabled;
    for (const [name, value] of Object.entries({ ambience, effects })) {
      $(name + 'Volume').value = String(value);
      $(name + 'Level').textContent = value + '%';
    }
  }
  const sound = window.WishSound?.create(window, renderSound, () => toast('เปิดเสียงไม่ได้ ลองกดปุ่มลำโพงอีกครั้ง', true));
  if (sound) {
    for (const id of soundButtons) $(id).addEventListener('click', sound.toggle);
    $('soundEnabled').addEventListener('change', sound.toggle);
    for (const name of ['ambience', 'effects']) {
      $(name + 'Volume').addEventListener('input', event => sound.level(name, Number(event.target.value)));
    }
    window.addEventListener('pagehide', event => { if (!event.persisted) sound.destroy(); });
  }
  function refreshNightControls() {
    const forest=appearance.theme==='forest';
    $('forestNightRow').hidden=!forest;$('nightModeButton').hidden=!forest;
    $('forestNight').checked=!!appearance.forestNight;
    $('forestNight').disabled=!forest||!ambientScene?.available||showing;
    $('nightModeButton').disabled=!ambientScene?.available||showing;
    $('nightModeButton').textContent=appearance.forestNight?'☀ กลับกลางวัน':'☾ ชมกลางคืน';
    $('nightModeButton').setAttribute('aria-pressed',String(!!appearance.forestNight));
    $('previewButton').textContent=forest?'▷ Preview':appearance.theme==='picnic'?'▷ Preview · ปิกนิก':'▷ Preview · วาร์ป';
  }
  function setForestNight(value) {
    if(appearance.theme!=='forest'||showing)return;
    appearance.forestNight=!!value;ambientScene?.setNight?.(value);persistAppearance();refreshNightControls();refreshVoyage();
  }
  function refreshHuntControls() {
    const stats = ambientScene?.getStats(), forest = appearance.theme === 'forest';
    const active = !!stats?.ecosystem?.active;
    const disabled = !scenicView || voyagePaused || showing || document.hidden || !stats?.huntReady;
    $('huntControls').hidden = !forest;
    $('startHuntButton').disabled = disabled || active || !stats?.ecosystem?.available;
    $('endHuntButton').disabled = disabled || !active || stats?.ecosystem?.phase === 'recover';
    $('huntHint').textContent = active ? 'จิ้งจอกอยู่ในลานป่า · สัตว์จะกลับเมื่อปลอดภัย' : appearance.forestNight ? 'สัตว์พักผ่อนกลางคืน · กลับกลางวันเพื่อชมการล่า' : 'อัตโนมัติทุก 10 นาที · กดเริ่มเพื่อชมทันที';
  }
  function refreshVoyage() {
    const reduced = ambientScene?.getStats().reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    const unavailable = !ambientScene?.available;
    sound?.setScene({ theme: appearance.theme, night: appearance.forestNight, paused: voyagePaused, hidden: document.hidden, showing });
    document.body.classList.toggle('motion-paused', !!(voyagePaused || showing || document.hidden || reduced || unavailable));
    if (voyagePaused || showing || document.hidden || reduced) ambientScene?.pause(); else ambientScene?.start();
    for (const id of ['motionButton', 'scenicPauseButton']) {
      $(id).disabled = !!reduced || unavailable;
      $(id).textContent = reduced ? 'ฉากนิ่งตามการตั้งค่าเครื่อง' : voyagePaused ? 'เดินทางต่อ' : 'หยุดฉาก';
      $(id).setAttribute('aria-pressed', String(voyagePaused || reduced));
    }
    $('sceneSpeedButton').disabled = !!reduced || unavailable;
    $('spaceViewButton').disabled = unavailable;
    $('motionEnabled').checked = !voyagePaused;
    $('motionEnabled').disabled = !!reduced;
    $('sceneSpeed').disabled = !!reduced;
    refreshHuntControls();
    refreshNightControls();
    $('motionSettingHint').textContent = reduced ? 'ระบบของคุณตั้งค่าให้ลดการเคลื่อนไหว จึงแสดงฉากนิ่ง' : 'เว็บจำธีมและการตั้งค่าบนเครื่องนี้ให้อัตโนมัติ';
  }
  function setScenicView(value) {
    scenicView = value; document.body.classList.toggle('scenic-mode', value);
    ambientScene?.refreshLayout?.();
    $('mainContent').inert = value; document.querySelector('.topbar').inert = value;
    $('scenicMenuButton').hidden = !value; setScenicControls(false);
    (value ? $('scenicMenuButton') : $('spaceViewButton')).focus({ preventScroll: true });
    refreshVoyage();
  }
  function setScenicControls(open) {
    const expanded = scenicView && open;
    $('voyageControls').hidden = !expanded;
    refreshHuntControls();
    $('scenicMenuButton').setAttribute('aria-expanded', String(expanded));
    const label = expanded ? 'ซ่อนเครื่องมือชมฉาก' : 'เปิดเครื่องมือชมฉาก';
    $('scenicMenuButton').setAttribute('aria-label', label); $('scenicMenuButton').title = label;
  }
  function persistAppearance() {
    appearance = { ...appearance, paused: voyagePaused };
    try { if (Appearance) appearance = Appearance.save(window.localStorage, appearance); } catch { /* Do not block activity when preferences cannot be saved. */ }
  }
  function applyAppearance(next, persist = true) {
    appearance = Appearance ? Appearance.normalize(next) : next;
    voyagePaused = appearance.paused; fastCruise = appearance.speed > 1.25;
    document.body.dataset.theme = appearance.theme;
    const space = appearance.theme === 'space', picnic = appearance.theme === 'picnic';
    const title = space ? 'ออกเดินทางสู่ความโชคดี' : picnic ? 'ปิกนิกหน้าบ้านหมี' : 'สวนแห่งความโชคดี';
    document.title = space ? 'Cosmic Wish · ห้องควบคุมการสุ่ม' : 'Forest Wish · ' + title;
    $('themeMeta').setAttribute('content', space ? '#071426' : picnic ? '#f6ebce' : '#edf0df');
    $('brandSymbol').textContent = space ? '✦' : picnic ? '✿' : '❧';
    $('brandName').textContent = space ? 'COSMIC WISH' : 'FOREST WISH';
    $('brandTagline').textContent = space ? 'YOUR JOURNEY THROUGH THE STARS' : 'A LITTLE NATURE. A LITTLE LUCK.';
    $('themeEyebrow').textContent = space ? 'WELCOME ABOARD · COSMIC–01' : picnic ? 'A WOODLAND PICNIC' : 'WELCOME TO THE CLEARING';
    $('themeTitle').textContent = title;
    $('themeSubtitle').textContent = space ? 'นั่งยานล่องชมดาว แล้ววาร์ปไปพบผู้โชคดีคนต่อไป' : picnic ? 'มาช่วยเพื่อน ๆ จัดโต๊ะกัน ระวังมะเขือเทศลอยมานะ!' : 'พักชมสัตว์เดินเล่น แล้วมาพบผู้โชคดีคนต่อไปด้วยกัน';
    $('drawHeading').textContent = space ? 'WARP CONTROL' : picnic ? 'ของขวัญจากบ้านหมี' : 'ของขวัญจากลานป่า';
    $('drawButton').textContent = space ? '✦ เริ่มสุ่ม · WARP' : '✿ เริ่มสุ่มรางวัล';
    $('spaceViewButton').textContent = space ? '✧ ชมอวกาศ' : picnic ? '✿ ชมหน้าบ้านหมี' : '❧ ชมลานป่า';
    $('scenicHeading').textContent = space ? 'OBSERVATION DECK' : picnic ? 'A WOODLAND PICNIC' : 'FOREST OBSERVATION';
    $('scenicHint').textContent = space ? 'ขยับเมาส์เพื่อมองรอบยาน' : picnic ? 'ดูเพื่อน ๆ เล่นกันหน้าบ้านหมี' : 'พักชมสัตว์และธรรมชาติในลานป่า';
    $('themeForest').checked = appearance.theme === 'forest';
    $('themeSpace').checked = space;
    $('themePicnic').checked = picnic;
    window.WishAssets?.prepare(appearance.theme).catch(()=>{});
    $('sceneSpeed').value = String(appearance.speed);
    $('speedReadout').textContent = appearance.speed < 1 ? 'นุ่มนวล' : appearance.speed > 1 ? 'คึกคัก' : 'ปกติ';
    $('sceneSpeedButton').textContent = fastCruise ? 'กลับสู่ความเร็วปกติ' : 'เพิ่มความเร็วฉาก';
    $('sceneSpeedButton').setAttribute('aria-pressed', String(fastCruise));
    const previous = ambientScene; ambientScene = null;
    try {
      const factories = { forest: window.ForestScene, space: window.CosmicSpace, picnic: window.PicnicScene };
      const onHuntChange = () => refreshHuntControls();
      const options = { cockpit: false, onAssetError: () => toast('ภาพฉากโหลดไม่ครบ ลองรีเฟรชด้วย Ctrl + F5', true) };
      options.onHuntChange = onHuntChange;
      options.onHuntMotion = sound?.hunt;
      options.night = appearance.forestNight;
      if (Appearance) ambientScene = Appearance.replaceScene(previous, appearance.theme, $('spaceCanvas'), factories, options);
      else { previous?.destroy(); if (!factories[appearance.theme]?.create) throw new Error('Scene renderer is unavailable'); ambientScene = factories[appearance.theme].create($('spaceCanvas'), options); }
      ambientScene.setSpeed(appearance.speed);
    } catch (error) { console.warn('Scene unavailable:', error.message); toast('ฉากโหลดไม่ครบ แต่ยังจัดกิจกรรมได้ ลองเปิด start.cmd ใหม่', true); }
    refreshVoyage();
    if (persist) persistAppearance();
    if (state) render();
  }
  function setManagementTab(name, focus = false) {
    const valid = ['participants', 'prizes', 'sheet', 'history'].includes(name) ? name : 'participants';
    document.querySelectorAll('.manage-tab').forEach(button => { const active = button.dataset.tab === valid; button.classList.toggle('active', active); button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; if (active && focus) button.focus(); });
    document.querySelectorAll('[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== valid; });
  }
  function openManagement(tab = 'participants', opener = $('openManageButton')) {
    if (showing) return;
    managementOpener = opener; setManagementTab(tab);
    if (!$('managementDialog').open) $('managementDialog').showModal();
  }

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function toast(message, error = false) {
    clearTimeout(toastTimer); $('toast').textContent = message;
    $('toast').classList.toggle('error', error); $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, error ? 9000 : 4500);
  }
  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('cosmic-wish-local', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('activity');
      request.onsuccess = () => {
        request.result.onversionchange = () => { request.result.close(); location.reload(); };
        resolve(request.result);
      };
      request.onerror = () => reject(new Error('เปิดที่เก็บข้อมูลในเบราว์เซอร์ไม่ได้ กรุณาเปิดผ่าน localhost ในโหมดปกติ'));
      request.onblocked = () => reject(new Error('กรุณาปิดแท็บ Cosmic Wish เดิม แล้วลองเปิดใหม่'));
    });
  }
  function readState() {
    return new Promise((resolve, reject) => {
      const tx = database.transaction('activity', 'readonly'), request = tx.objectStore('activity').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  // Compare and write in one transaction: another tab cannot consume the same pool.
  function writeState(next, expectedRevision) {
    return new Promise((resolve, reject) => {
      const tx = database.transaction('activity', 'readwrite'), store = tx.objectStore('activity');
      let conflict = false;
      const request = store.get('current');
      request.onsuccess = () => {
        const actual = request.result?.revision ?? -1;
        if (actual !== expectedRevision) { conflict = true; tx.abort(); return; }
        store.put(next, 'current');
      };
      tx.oncomplete = () => resolve(next);
      tx.onerror = () => reject(new Error('บันทึกกิจกรรมไม่สำเร็จ กรุณาตรวจพื้นที่จัดเก็บ แล้วลองใหม่'));
      tx.onabort = () => reject(new Error(conflict ? 'กิจกรรมเปลี่ยนจากอีกแท็บแล้ว กรุณาตรวจข้อมูลล่าสุดและทำรายการอีกครั้ง' : 'บันทึกไม่สำเร็จ ยังไม่ได้เปลี่ยนข้อมูลกิจกรรม'));
    });
  }
  async function syncState() {
    if (busy || dialogBusy || sheetSending) { pendingSync = true; return; }
    const fresh = await readState();
    if (!fresh || (state && fresh.revision === state.revision)) return;
    const pinChanged = JSON.stringify(fresh.pin) !== JSON.stringify(state?.pin);
    if (fresh.sheetConnection?.endpoint !== state?.sheetConnection?.endpoint) sheetToken = '';
    state = fresh;
    if (pinChanged) locked = !!state.pin;
    if (showing) closeShow();
    if (actionDialog.open) closeAction(null);
    $('sheetUrl').value = state.source.startsWith('https://') ? state.source : '';
    csvStatus('');
    render();
    toast('อัปเดตกิจกรรมล่าสุดจากอีกแท็บแล้ว');
  }
  async function mutate(transform, allowLocked = false, allowShowing = false) {
    if (!state || busy || (showing && !allowShowing)) throw new Error('กรุณารอการทำงานปัจจุบันให้เสร็จ');
    if (locked && !allowLocked) throw new Error('กรุณาปลดล็อกการควบคุมก่อน');
    busy = true; render();
    $('saveStatus').textContent = 'กำลังบันทึก…';
    try {
      const next = transform(clone(state));
      next.revision = state.revision + 1;
      await writeState(next, state.revision);
      state = next; channel?.postMessage({ revision: state.revision });
      return state;
    } catch (error) {
      pendingSync = true; throw error;
    } finally {
      busy = false; render();
      if (pendingSync && !dialogBusy) { pendingSync = false; await syncState(); }
    }
  }
  const selectedPrize = () => state?.prizes.find(p => p.id === state.selectedPrizeId) || state?.prizes[0];
  function render() {
    if (!state) return;
    const unavailable = busy || showing || sheetSending, controlsOff = unavailable || locked;
    const prize = selectedPrize(), count = prize ? C.remaining(state, prize) : 0;
    const winners = state.total - state.participants.length;
    $('saveStatus').textContent = locked ? 'ล็อกการควบคุมแล้ว' : 'บันทึกในเครื่องแล้ว';
    $('saveStatus').classList.remove('error');
    $('lockButton').textContent = state.pin ? (locked ? 'ปลดล็อกการควบคุม' : 'ล็อกการควบคุม') : 'ตั้ง PIN ควบคุม';
    $('lockButton').disabled = unavailable;
    $('modeBadge').textContent = locked ? 'ล็อกการควบคุม' : !state.total ? 'พร้อมตั้งค่ากิจกรรม' : !state.participants.length ? 'แจกครบทุกคนแล้ว' : 'พร้อมสุ่มรางวัล';
    for (const id of ['loadButton', 'sheetUrl', 'csvFile', 'addPrizeButton', 'restoreFile', 'resetButton']) $(id).disabled = controlsOff;
    $('backupButton').disabled = unavailable || locked;
    $('exportButton').disabled = unavailable || locked || !state.draws.length;
    $('previewButton').disabled = unavailable || !prize;
    $('drawButton').disabled = controlsOff || !count || state.participants.length < count;
    $('prizeSelect').disabled = unavailable;
    for (const id of ['themeForest', 'themeSpace', 'themePicnic']) $(id).disabled = unavailable;
    $('selectedName').textContent = prize?.name || 'เพิ่มรางวัลเพื่อเริ่มต้น';
    document.querySelector('.draw-panel').style.setProperty('--prize-color', prize?.color || '#8b5cf6');
    $('drawCount').textContent = fmt(count); $('poolCount').textContent = fmt(state.participants.length);
    $('drawHint').textContent = locked ? 'ปลดล็อกเพื่อโหลดรายชื่อ แก้รางวัล หรือสุ่มจริง' : !state.total ? 'โหลดรายชื่อจาก Sheet CSV เพื่อเริ่มกิจกรรม' : !count ? 'รางวัลนี้สุ่มครบแล้ว เลือกรางวัลถัดไปหรือปรับจำนวน' : state.participants.length < count ? `ผู้มีสิทธิ์ไม่พอ กรุณาปรับจำนวนให้ไม่เกิน ${fmt(state.participants.length)} รางวัล` : 'บันทึกผลก่อนแสดงแอนิเมชัน · ผู้ได้รับรางวัลจะไม่ถูกสุ่มซ้ำ';
    $('prizeSelect').replaceChildren(...state.prizes.map(p => {
      const option = node('option', '', `${p.name} · เหลือ ${fmt(C.remaining(state, p))} รางวัล`); option.value = p.id; return option;
    }));
    $('prizeSelect').value = prize?.id || '';
    $('prizeList').replaceChildren(...state.prizes.map(p => {
      const row = node('div', 'prize-row' + (p.id === prize?.id ? ' selected' : ''));
      row.style.setProperty('--prize-color', p.color);
      const swatch = node('span', 'prize-swatch'); swatch.setAttribute('aria-hidden', 'true');
      const pick = node('button', 'prize-pick'); pick.disabled = unavailable;
      pick.append(node('strong', '', p.name), node('small', '', `แจกแล้ว ${fmt(C.awarded(state, p.id))} / ${fmt(p.count)}`));
      const progress = node('span', 'prize-progress');
      progress.setAttribute('aria-hidden', 'true'); progress.style.setProperty('--progress', `${Math.min(100, C.awarded(state, p.id) / p.count * 100)}%`);
      progress.append(node('span')); pick.append(progress);
      pick.addEventListener('click', () => selectPrize(p.id));
      const amount = node('div', 'prize-amount', fmt(C.remaining(state, p))); amount.append(node('small', '', 'คงเหลือ'));
      const edit = node('button', 'icon-button', '✎'); edit.setAttribute('aria-label', `แก้ไข ${p.name}`); edit.disabled = controlsOff;
      edit.addEventListener('click', () => editPrize(p.id));
      const remove = node('button', 'icon-button', '×'); remove.setAttribute('aria-label', `ลบ ${p.name}`);
      remove.disabled = controlsOff || state.prizes.length === 1 || C.awarded(state, p.id) > 0;
      remove.title = C.awarded(state, p.id) > 0 ? 'รางวัลที่มีผู้ชนะแล้วไม่สามารถลบได้' : 'ลบรางวัล';
      remove.addEventListener('click', () => removePrize(p.id));
      row.append(swatch, pick, amount, edit, remove); return row;
    }));
    $('prizeSummary').textContent = `${fmt(state.prizes.length)} ประเภท · ${fmt(state.prizes.reduce((sum, p) => sum + p.count, 0))} รางวัล`;
    const rows = Number.isInteger(state.sourceRows) && state.sourceRows >= state.total ? state.sourceRows : state.total;
    $('sourceSummary').textContent = state.total
      ? [state.source.startsWith('ไฟล์: ') ? state.source : 'รายชื่อที่นำเข้า',
         ...(rows > state.total ? [`${fmt(rows)} แถว`, `ข้าม ${fmt(rows - state.total)} แถวซ้ำ`] : []),
         `${fmt(state.total)} รหัสไม่ซ้ำ`, `ยังมีสิทธิ์ ${fmt(state.participants.length)} คน`,
         new Date(state.importedAt).toLocaleDateString('th-TH')].join(' · ')
      : 'ยังไม่ได้โหลดรายชื่อ';
    $('sampleWrap').hidden = !state.participants.length;
    $('sampleRows').replaceChildren(...state.participants.slice(0, 3).map(p => {
      const row = node('div', 'sample-row'); row.append(node('code', '', p.id), node('span', '', p.name)); return row;
    }));
    $('totalStat').textContent = fmt(state.total); $('winnerStat').textContent = fmt(winners);
    $('remainingStat').textContent = fmt(state.participants.length); $('roundStat').textContent = fmt(state.draws.length);
    $('lastResultButton').hidden = !state.draws.length;
    $('lastResultButton').disabled = unavailable;
    renderHistory();
    renderSheetStatus();
  }
  function renderHistory() {
    const container = $('historyContent');
    if (!state.draws.length) {
      const empty = node('div', 'empty-state'); empty.append(node('span', '', '✧'), node('p', '', 'เรื่องราวของผู้โชคดีจะเริ่มต้นที่นี่')); container.replaceChildren(empty); return;
    }
    const openIds = new Set([...container.querySelectorAll('details[open]')].map(el => el.dataset.id));
    container.replaceChildren(...state.draws.slice().reverse().map(draw => {
      const group = node('details', 'history-group'); group.dataset.id = draw.id; group.open = openIds.has(draw.id);
      const summary = node('summary');
      summary.append(node('strong', '', draw.prize.name), node('span', 'pill', `${fmt(draw.winners.length)} คน`));
      const time = node('time', '', new Date(draw.at).toLocaleString('th-TH')); time.dateTime = draw.at; summary.append(time);
      // Build participant cards only when expanded (large draws remain responsive).
      const build = () => {
        if (!group.open || group.children.length > 1) return;
        const list = node('div', 'winner-list');
        draw.winners.forEach(p => { const record = node('div', 'winner-record'); record.append(node('small', '', p.id), node('strong', '', p.name), node('p', '', p.details.map(d => `${d.label}: ${d.value}`).join(' · '))); list.append(record); });
        group.append(list);
      };
      group.append(summary); group.addEventListener('toggle', build); build(); return group;
    }));
  }
  function formDialog({ title, description, fields = [], confirm = 'บันทึก', decorate, submit }) {
    if (actionDialog.open) return Promise.resolve(null);
    return new Promise(resolve => {
      $('dialogTitle').textContent = title; $('dialogDescription').textContent = description;
      $('dialogError').textContent = ''; $('dialogConfirm').textContent = confirm;
      $('dialogFields').replaceChildren();
      const inputs = {};
      fields.forEach(field => {
        const wrapper = node('div', 'field'), label = node('label', '', field.label), input = node('input');
        input.id = `field-${field.key}`; input.name = field.key; input.type = field.type || 'text'; input.value = field.value ?? ''; input.required = field.required !== false;
        if (field.maxLength) input.maxLength = field.maxLength;
        if (field.min !== undefined) input.min = field.min;
        if (field.max !== undefined) input.max = field.max;
        if (field.type === 'password') { input.inputMode = field.numeric === false ? 'text' : 'numeric'; input.autocomplete = 'off'; }
        if (field.type === 'checkbox') { input.checked = !!field.value; input.required = false; }
        label.htmlFor = input.id; wrapper.append(label, input); $('dialogFields').append(wrapper); inputs[field.key] = input;
      });
      decorate?.($('dialogFields'));
      closeAction = value => {
        if (dialogBusy) return;
        actionDialog.close(); $('dialogForm').onsubmit = null; resolve(value);
      };
      $('dialogForm').onsubmit = async event => {
        event.preventDefault(); if (dialogBusy) return;
        dialogBusy = true; $('dialogConfirm').disabled = true; $('dialogError').textContent = '';
        try {
          const values = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.type === 'checkbox' ? input.checked : input.value]));
          const result = await submit(values);
          dialogBusy = false; closeAction(result ?? true);
        } catch (error) { $('dialogError').textContent = error.message || 'ทำรายการไม่สำเร็จ'; }
        finally {
          dialogBusy = false; $('dialogConfirm').disabled = false;
          if (pendingSync) { pendingSync = false; await syncState().catch(error => toast(error.message, true)); }
        }
      };
      actionDialog.showModal();
      if (fields.length) inputs[fields[0].key].focus(); else $('dialogCancel').focus({ preventScroll: true });
      actionDialog.scrollTop = 0;
    });
  }
  $('dialogCancel').addEventListener('click', () => closeAction(null));
  $('dialogClose').addEventListener('click', () => closeAction(null));
  actionDialog.addEventListener('cancel', event => { event.preventDefault(); closeAction(null); });

  function selectPrize(id) {
    if (busy || showing) return;
    // Selection is presentational while locked; it never edits the prize or pool.
    if (locked) { state.selectedPrizeId = id; render(); return; }
    mutate(s => ({ ...s, selectedPrizeId: id })).catch(error => toast(error.message, true));
  }
  async function editPrize(id) {
    if (locked || busy) return;
    const existing = state.prizes.find(p => p.id === id);
    if (!existing && state.prizes.length >= 200) return toast('เพิ่มได้สูงสุด 200 ประเภทรางวัล', true);
    await formDialog({
      title: existing ? 'แก้ไขรางวัล' : 'เพิ่มรางวัลใหม่', description: existing ? `แจกไปแล้ว ${fmt(C.awarded(state, id))} รางวัล · เปลี่ยนชื่อได้โดยประวัติเดิมยังคงอยู่` : 'กำหนดชื่อ จำนวน และสีประจำรางวัลสำหรับการเดินทางครั้งนี้',
      fields: [
        { key: 'name', label: 'ชื่อรางวัล', value: existing?.name || '', maxLength: 100 },
        { key: 'count', label: 'จำนวนรางวัลทั้งหมด', type: 'number', min: Math.max(1, existing ? C.awarded(state, id) : 1), max: 20000, value: existing?.count || 1 },
        { key: 'color', label: 'สีประจำรางวัลและแอนิเมชัน', type: 'color', value: existing?.color || '#70d9da' }
      ],
      submit: async values => {
        const prize = { id: existing?.id || crypto.randomUUID(), name: values.name.trim(), count: Number(values.count), color: values.color };
        C.validatePrize(prize, existing ? C.awarded(state, id) : 0);
        await mutate(s => { if (existing) s.prizes = s.prizes.map(p => p.id === id ? prize : p); else s.prizes.push(prize); s.selectedPrizeId = prize.id; return s; });
        toast('บันทึกรางวัลแล้ว');
      }
    });
  }
  async function removePrize(id) {
    if (locked || busy || state.prizes.length < 2 || C.awarded(state, id)) return;
    const prize = state.prizes.find(p => p.id === id);
    await formDialog({ title: 'ลบรางวัลนี้?', description: prize.name, confirm: 'ลบรางวัล', submit: async () => {
      await mutate(s => { s.prizes = s.prizes.filter(p => p.id !== id); if (s.selectedPrizeId === id) s.selectedPrizeId = s.prizes[0].id; return s; }); toast('ลบรางวัลแล้ว');
    } });
  }
  // A modal covers the page-level toast. Keep import errors beside the file picker.
  function csvStatus(message, error = false) {
    const status = $('csvStatus');
    status.textContent = message;
    status.classList.toggle('error', error);
    status.hidden = !message;
  }
  function backupActivity() {
    if (locked || busy) return;
    const backup = { ...state, pin: null };
    download(JSON.stringify(backup, null, 2), 'application/json', 'cosmic-wish-backup.json');
  }
  async function importCSV(text, source) {
    if (locked) throw new Error('กรุณาปลดล็อกการควบคุมก่อน');
    if (/^\s*(?:<!doctype|<html)/i.test(text)) throw new Error('ลิงก์ส่งกลับเป็นหน้าเว็บ กรุณาตรวจสิทธิ์อ่านชีต หรือเลือกไฟล์ CSV จากเครื่อง');
    const { participants, rowCount, duplicates } = C.parseCSV(text, { reviewDuplicates: true });
    const count = fmt(participants.length), skipped = duplicates.length;
    const summary = `${fmt(rowCount)} แถวข้อมูล · ${count} รหัสไม่ซ้ำ`;
    const sourceLabel = source.startsWith('ไฟล์: ') ? source : 'รายชื่อจากลิงก์ CSV';
    const warning = state.total ? 'ยืนยันแล้วจะแทนที่รายชื่อปัจจุบันและล้างผลสุ่มเดิม' : 'ตรวจตัวอย่างรายชื่อก่อนยืนยัน';
    const confirmed = await formDialog({
      title: skipped ? `พบ ${fmt(skipped)} แถวซ้ำ` : 'ตรวจรายชื่อก่อนเริ่ม',
      description: [sourceLabel, summary, skipped ? 'ข้อมูลตรงกันทุกคอลัมน์ ระบบจะเก็บแถวแรกไว้ ให้สิทธิ์รหัสละ 1 ครั้ง' : '', warning].filter(Boolean).join('\n'),
      confirm: skipped ? `ข้ามแถวซ้ำและใช้ ${count} คน` : 'ยืนยันใช้รายชื่อชุดนี้',
      decorate: container => {
        if (skipped) {
          const details = node('details', 'csv-duplicates');
          details.open = skipped <= 10;
          const pairs = node('div');
          const limit = 100;
          duplicates.slice(0, limit).forEach(({ original, repeated }) => {
            pairs.append(node('p', '', `เก็บแถว ${fmt(original)} · ข้ามแถว ${fmt(repeated)}`));
          });
          if (skipped > limit) pairs.append(node('p', '', `อีก ${fmt(skipped - limit)} แถวซ้ำ`));
          details.append(node('summary', '', `ตรวจเลขแถวซ้ำในชีต (${fmt(skipped)} แถว)`), pairs);
          container.append(details);
        }
        if (state.total) {
          const backup = node('button', 'button quiet csv-backup', 'สำรองกิจกรรมเดิมก่อน');
          backup.type = 'button';
          backup.addEventListener('click', backupActivity);
          container.append(backup);
        }
        const preview = node('div', skipped ? 'import-preview compact-preview' : 'import-preview');
        participants.slice(0, skipped ? 3 : 5).forEach(p => preview.append(node('p', '', `${p.id} · ${p.name}`)));
        container.append(preview);
      },
      submit: async () => {
        await mutate(s => ({ ...s, sessionId: crypto.randomUUID(), participants, total: participants.length,
          sourceRows: rowCount, draws: [], source, importedAt: new Date().toISOString() }));
        $('sheetUrl').value = source.startsWith('https://') ? source : '';
      }
    });
    csvStatus(confirmed ? `นำเข้าสำเร็จ · ${summary}` : 'ยกเลิกการนำเข้าแล้ว ข้อมูลกิจกรรมยังเหมือนเดิม');
  }

  const csvLimit = 10 * 1024 * 1024;
  async function loadSheet(file = null) {
    if (locked || busy || showing || sheetSending) return;
    let text, source;
    const revision = state.revision;
    busy = true; render();
    csvStatus('กำลังตรวจรายชื่อ…');
    try {
      if (file) {
        if (file.size > csvLimit) throw new Error('CSV ต้องมีขนาดไม่เกิน 10 MB');
        source = `ไฟล์: ${file.name}`;
        text = await file.text();
      } else {
        source = C.normalizeSheetURL($('sheetUrl').value.trim());
        $('loadButton').textContent = 'กำลังโหลด…';
        const response = await fetch(source, { signal: AbortSignal.timeout(25000), credentials: 'omit', cache: 'no-store' });
        if (!response.ok) throw new Error(`โหลดชีตไม่ได้ (${response.status}) กรุณาตรวจการเผยแพร่และสิทธิ์เข้าถึง`);
        if (Number(response.headers.get('content-length')) > csvLimit) throw new Error('CSV ต้องมีขนาดไม่เกิน 10 MB');
        const body = await response.blob();
        if (body.size > csvLimit) throw new Error('CSV ต้องมีขนาดไม่เกิน 10 MB');
        text = await body.text();
      }
    } catch (error) {
      const reason = error.name === 'TimeoutError' ? 'โหลดชีตนานเกินไป กรุณาลองใหม่'
        : error.message === 'Failed to fetch' ? 'เข้าถึงลิงก์ไม่ได้ ตรวจการเผยแพร่ชีตหรือเลือกไฟล์ CSV จากเครื่อง' : error.message;
      csvStatus(`นำเข้าไม่สำเร็จ · ${reason} · ยังไม่ได้เปลี่ยนรายชื่อ`, true);
      return;
    } finally {
      busy = false; $('loadButton').textContent = 'โหลดรายชื่อ'; render();
      if (pendingSync) { pendingSync = false; await syncState(); }
    }
    if (state.revision !== revision) return csvStatus('กิจกรรมเปลี่ยนจากแท็บอื่น กรุณาตรวจข้อมูลล่าสุดแล้วโหลดอีกครั้ง', true);
    if (!$('managementDialog').open) return csvStatus('');
    csvStatus('');
    try { await importCSV(text, source); }
    catch (error) { csvStatus(`นำเข้าไม่สำเร็จ · ${error.message} · ยังไม่ได้เปลี่ยนรายชื่อ`, true); }
  }

  function demoDraw(prize) {
    const names = appearance.theme === 'picnic'
      ? ['เจ้าของบ้านใต้ต้นโอ๊ก', 'นักอบพายแอปเปิล', 'เพื่อนบ้านหางฟู', 'น้องหมีเอี๊ยมฟ้า', 'นักปามะเขือเทศ', 'เจ้าของคัพเค้ก']
      : ['นักเดินทางแห่งแสง', 'ผู้ค้นพบดาวดวงใหม่', 'นักสะสมความโชคดี', 'ผู้พิทักษ์ทางช้างเผือก', 'นักสำรวจจักรวาล', 'เจ้าของคำอธิษฐาน'];
    return { id: 'preview', at: new Date().toISOString(), prize: clone(prize), winners: names.slice(0, Math.min(prize.count, 6)).map((name, i) => ({ id: `DEMO-${String(i + 1).padStart(3, '0')}`, name, details: [{ label: 'ข้อมูล', value: 'รายชื่อจำลองสำหรับ Preview' }] })) };
  }
  async function prepareFlightAssets() {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const missing = appearance.theme === 'forest' && !window.ForestReveal?.create ||
        appearance.theme === 'picnic' && (!window.PicnicScene?.play || !window.WishAssets?.prepare);
      if (missing) throw new Error('ฉากสุ่มยังโหลดไม่ครบ กรุณากด Ctrl + F5 เพื่อโหลดเว็บล่าสุด แล้วลองใหม่ · ยังไม่ได้สุ่มรางวัล');
    }
    if (!window.WishAssets?.prepare || window.WishAssets.isReady?.(appearance.theme) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    busy = true; render(); $('assetPreparation').hidden = false;
    try {
      await window.WishAssets.prepare(appearance.theme, ({ completed, total }) => {
        $('assetPreparationText').textContent = `กำลังเตรียมฉาก… ${fmt(completed)} / ${fmt(total)}`;
        $('assetPreparationProgress').value = total ? completed / total * 100 : 0;
      });
    } finally {
      busy = false; $('assetPreparation').hidden = true; render();
      if (pendingSync && !dialogBusy) { pendingSync = false; await syncState(); }
    }
  }
  async function startPreview() {
    if (busy || showing || !selectedPrize()) return;
    await prepareFlightAssets();
    const prize = selectedPrize();
    if (!busy && !showing && prize) showFlight(demoDraw(prize), true);
  }
  async function startDraw() {
    if (locked || busy || showing) return;
    await prepareFlightAssets();
    if (locked || busy || showing) return;
    const prize = selectedPrize(); if (!prize) return;
    const count = C.remaining(state, prize);
    if (!count || state.participants.length < count) return;
    const result = await formDialog({ title: 'พร้อมเปิดรายชื่อผู้โชคดีแล้ว?', description: `${prize.name}\nสุ่ม ${fmt(count)} คน จากผู้มีสิทธิ์ ${fmt(state.participants.length)} คน\nเมื่อยืนยันจะบันทึกผลและตัดสิทธิ์ทันที แม้ข้ามแอนิเมชันหรือรีเฟรชหน้า`, confirm: 'ยืนยันและเริ่มสุ่ม',
      submit: async () => {
        let draw;
        await mutate(s => { const result = C.makeDraw(s, prize.id); draw = result.draw; return result.next; });
        return draw;
      }
    });
    if (result) {
      showFlight(result, false);
      if (state.sheetConnection?.auto && sheetToken) syncSheets();
    }
  }

  function showFlight(draw, preview, immediate = false) {
    if (showing) closeShow();
    activeShow = { draw, preview }; showing = true; refreshVoyage(); render();
    showDialog.style.setProperty('--show-color', draw.prize.color);
    const forest = appearance.theme === 'forest', picnic = appearance.theme === 'picnic';
    showDialog.classList.toggle('forest-charging', forest || picnic);
    showDialog.classList.toggle('forest-evening', forest);
    $('showBrand').textContent = picnic ? '✿ FOREST WISH' : forest ? '❧ FOREST WISH' : '✦ COSMIC WISH';
    $('showMode').textContent = preview ? 'PREVIEW · ไม่บันทึกผล' : 'ผลจริง · บันทึกในเครื่องแล้ว';
    $('showMode').classList.toggle('preview', preview);
    $('flightCaption').hidden = false; $('revealPanel').hidden = true; $('skipButton').hidden = false;
    $('flightPhase').textContent = picnic ? 'A WOODLAND PICNIC' : forest ? (appearance.forestNight?'MOONLIGHT OVER THE CLEARING':'SUNSET OVER THE CLEARING') : 'WARP DRIVE CHARGING';
    $('flightTitle').textContent = picnic ? 'เพื่อน ๆ ช่วยกันจัดโต๊ะ' : forest ? (appearance.forestNight?'แสงจันทร์ส่องลานป่า':'พระอาทิตย์กำลังลับขอบฟ้า') : 'เตรียมระบบขับเคลื่อนวาร์ป';
    $('flightPrize').textContent = draw.prize.name; $('flightProgress').style.width = '0%';
    $('skipButton').textContent = 'ข้ามแอนิเมชัน'; $('revealActions').hidden = true; $('resultAnnouncement').textContent = '';
    $('resultGrid').replaceChildren(); showDialog.showModal(); showDialog.scrollTop = 0;
    let revealed = false;
    revealFlight = (instant = false) => {
      if (revealed) { if (instant) resultPresentation?.finish(); return; } revealed = true;
      $('flightCaption').hidden = true;
      resultPresentation = presentResults(draw, preview, { instant: instant || immediate, announce: !immediate });
    };
    try {
      if (picnic) {
        stopFlight = window.PicnicScene.play($('warpCanvas'), {
          reveal: revealFlight, isRevealed: () => revealed, sound, immediate,
          onPhase(label, title) { $('flightPhase').textContent = label; $('flightTitle').textContent = title; }
        });
      } else if (forest) {
        stopFlight = animateForest(draw.prize.color, () => revealed, revealFlight, appearance.forestNight, sound);
      } else {
        stopFlight = animateUniverse(draw.prize.color, () => revealed, revealFlight, sound);
      }
    } catch (error) { console.warn('Animation unavailable:', error.message); stopFlight = () => {}; revealFlight(true); }
    if (immediate || matchMedia('(prefers-reduced-motion: reduce)').matches) revealFlight(true);
  }
  function presentResults(draw, preview, { instant = false, announce = true } = {}) {
    const forest = appearance.theme === 'forest', winners = draw.winners, limit = Math.min(100, winners.length);
    const grid = $('resultGrid'), timers = new Set(); let cancelled = false, complete = false, titleShown = false, inserted = 0;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const clearTimers = () => { timers.forEach(clearTimeout); timers.clear(); };
    const later = (fn, delay) => { const id = setTimeout(() => { timers.delete(id); if (!cancelled && !complete) fn(); }, delay); timers.add(id); };
    $('revealEyebrow').textContent = preview ? 'PREVIEW · นี่คือรายชื่อจำลอง' : appearance.theme === 'picnic' ? 'A GIFT FROM THE PICNIC' : forest ? 'A GIFT FROM THE CLEARING' : 'THE STARS HAVE CHOSEN';
    $('revealTitle').textContent = draw.prize.name;
    $('revealDescription').textContent = preview ? `ตัวอย่าง ${winners.length} ใบ · ไม่ใช้รายชื่อจริงและไม่เปลี่ยนผลกิจกรรม` : `ยินดีกับผู้โชคดีทั้ง ${fmt(winners.length)} คน · ผลบันทึกไว้ในประวัติแล้ว`;
    $('replayButton').hidden = !preview; $('revealActions').hidden = true;
    grid.setAttribute('aria-busy', 'true'); showDialog.classList.add('result-presenting');
    $('skipButton').hidden = false; $('skipButton').textContent = 'แสดงผลทั้งหมด';
    function showTitle(animate) {
      if (titleShown) return; titleShown = true;
      sound?.reveal(announce);
      showDialog.classList.remove('forest-charging');
      showDialog.classList.toggle('result-intro', animate);
      $('revealPanel').hidden = false; $('revealTitle').focus({ preventScroll: true });
    }
    function finishStage() {
      complete = true; clearTimers(); reduced.removeEventListener?.('change', reduceMotion);
      grid.setAttribute('aria-busy', 'false');
      renderResultCards(winners, inserted, { count: 0 });
      $('resultAnnouncement').textContent = `แสดงผู้โชคดี ${fmt(inserted)} คน จากทั้งหมด ${fmt(winners.length)} คน`;
      $('revealActions').hidden = false; $('skipButton').hidden = true;
      showDialog.classList.remove('result-presenting');
    }
    function finish() {
      if (cancelled) return;
      // Also finish card animations when the user skips just after the final batch was inserted.
      showDialog.classList.remove('result-intro');
      grid.querySelectorAll('.result-card').forEach(card => card.classList.add('instant-card'));
      if (!complete) {
        clearTimers(); showTitle(false);
        renderResultCards(winners, inserted, { count: limit - inserted, animate: false, more: false }); inserted = limit;
        finishStage();
      }
      $('closeShowButton').focus({ preventScroll: true });
    }
    function reduceMotion(event) { if (event.matches) finish(); }
    if (instant || reduced.matches || !limit) finish();
    else {
      reduced.addEventListener?.('change', reduceMotion);
      const pause = forest ? 850 : 400, firstCard = pause + 1050;
      const batchSize = limit <= 5 ? 1 : limit <= 20 ? 4 : Math.ceil(limit / 5), interval = limit <= 5 ? 480 : 650;
      later(() => showTitle(true), pause);
      let batch = 0;
      for (let start = 0; start < limit; start += batchSize, batch++) {
        const count = Math.min(batchSize, limit - start);
        later(() => {
          renderResultCards(winners, start, { count, more: false, stagger: .07 }); inserted = start + count;
          $('resultAnnouncement').textContent = `ประกาศผู้โชคดีแล้ว ${fmt(inserted)} จาก ${fmt(winners.length)} คน`;
        }, firstCard + batch * interval);
      }
      later(finishStage, firstCard + (batch - 1) * interval + 850);
    }
    return { finish, cancel() {
      cancelled = true; clearTimers(); reduced.removeEventListener?.('change', reduceMotion);
      showDialog.classList.remove('result-presenting', 'result-intro'); grid.setAttribute('aria-busy', 'false');
    } };
  }
  function renderResultCards(winners, start, { count = 100, animate = true, more = true, stagger = .055 } = {}) {
    const grid = $('resultGrid'); grid.classList.toggle('few', winners.length <= 3);
    grid.querySelector('.more-results')?.remove();
    const chunk = winners.slice(start, start + count);
    chunk.forEach((p, index) => {
      const card = node('article', animate ? 'result-card' : 'result-card instant-card'); card.style.setProperty('--delay', `${Math.min(index, 3) * stagger}s`);
      const kicker = node('div', 'card-kicker', appearance.theme === 'space' ? 'LUCKY STAR DISCOVERED' : 'LUCKY GIFT FOUND'); kicker.setAttribute('aria-hidden', 'true'); card.append(kicker);
      card.append(node('div', 'card-id', p.id), node('h3', '', p.name));
      p.details.forEach(d => card.append(node('p', '', `${d.label}: ${d.value}`))); grid.append(card);
    });
    if (more && start + chunk.length < winners.length) {
      const button = node('button', 'button secondary more-results', `แสดงเพิ่ม (${fmt(winners.length - start - chunk.length)} คน)`);
      button.addEventListener('click', () => renderResultCards(winners, start + chunk.length)); grid.append(button);
    }
  }
  function closeShow() {
    resultPresentation?.cancel(); resultPresentation = null;
    stopFlight(); showing = false; activeShow = null; showDialog.classList.remove('forest-charging', 'forest-evening'); showDialog.close(); refreshVoyage(); render();
  }
  $('skipButton').addEventListener('click', () => revealFlight(true));
  $('closeShowButton').addEventListener('click', closeShow);
  $('replayButton').addEventListener('click', () => { const prize = clone(activeShow.draw.prize); showFlight(demoDraw(prize), true); });
  showDialog.addEventListener('cancel', event => { event.preventDefault(); if (showDialog.classList.contains('result-presenting') || $('revealPanel').hidden) revealFlight(true); else closeShow(); });

  function animateForest(hex, isRevealed, reveal, initialNight = false, audio) {
    const canvas = $('warpCanvas');
    if (!canvas.getContext('2d') || !window.ForestScene?.create) { reveal(true); return () => {}; }
    const scene = window.ForestScene.create(canvas, { autoStart: false, night: initialNight });
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { scene.paint(0); reveal(true); return () => scene.destroy(); }
    const effectFactory = window.ForestReveal;
    const effects = effectFactory?.create(canvas, { color: hex, night: initialNight, onAssetError: () => toast('ภาพแอนิเมชันโหลดไม่ครบ ลองรีเฟรชด้วย Ctrl + F5', true) });
    let frameId, stopped = false, phase = -1, previous = performance.now(), revealedAt = null; const start = previous;
    const phases = [['SUNSET OVER THE CLEARING','พระอาทิตย์กำลังลับขอบฟ้า'],['FIREFLIES TAKE FLIGHT','หิ่งห้อยกำลังลอยขึ้นจากลานป่า'],['FORAGING ABOVE THE POND','ค้างคาวออกหาอาหารเหนือบ่อน้ำ'],['THE NIGHT CHASE','หิ่งห้อยแตกฝูงหลบค้างคาว…'],['LUCK COMES INTO VIEW','แสงเปิดทางให้ผู้ได้รางวัล']];
    function frame(now) {
      if (stopped) return;
      const elapsed = Math.max(0,(now-start)/1000);
      const state = effects?.sample(elapsed) || { progress: Math.min(1,elapsed/23), phase: elapsed<6?0:elapsed<12?1:elapsed<18?2:elapsed<21.5?3:4, sunset: Math.min(1,elapsed/3), night: Math.max(0,Math.min(1,(elapsed-3.2)/7.3)), moonlight: Math.max(0,Math.min(1,(elapsed-7)/5)), fog: .025, reveal: elapsed>=23 };
      if (state.reveal && !isRevealed()) reveal();
      const revealed = isRevealed();
      if (!revealed) audio?.ceremony(elapsed);
      if (revealed && revealedAt === null) revealedAt = now;
      const age = revealedAt === null ? 0 : (now-revealedAt)/1000;
      const layers=effects?.paintLayer?{far:()=>effects.paintLayer('far',elapsed,{revealed,age}),mid:()=>effects.paintLayer('mid',elapsed,{revealed,age})}:null;
      scene.paint((now-previous)/1000, { speed: .45, gather: 0, ritual: true, night: revealed?1:(state.night||0), backdrop: effects?.backdrop, nightBackdrop: effects?.nightBackdrop, moonlight: revealed?1:(state.moonlight||0), dusk: revealed ? 1 : state.sunset, fog: revealed ? 0 : state.fog, layers, emissions: effects?.emissionPatches?.()||[] }); previous = now;
      effects?.paint(elapsed, { revealed, age, layered: !!layers });
      if(!revealed && state.phase!==phase){phase=state.phase;$('flightPhase').textContent=initialNight&&phase===0?'MOONLIGHT OVER THE CLEARING':phases[phase][0];$('flightTitle').textContent=initialNight&&phase===0?'แสงจันทร์ส่องลานป่า':phases[phase][1];}
      $('flightProgress').style.width = `${revealed ? 100 : state.progress*100}%`;
      frameId = requestAnimationFrame(frame);
    }
    frameId = requestAnimationFrame(frame);
    return () => { if(stopped)return;stopped=true;cancelAnimationFrame(frameId);effects?.destroy();scene.destroy(); };
  }

  // One continuous canvas journey: orbiting dust -> spiral gate -> light-speed -> constellation.
  function animateUniverse(hex, isRevealed, reveal, audio) {
    const canvas = $('warpCanvas'), ctx = canvas.getContext('2d');
    if (!ctx || !window.CosmicSpace?.create) { reveal(true); return () => {}; }
    const universe = window.CosmicSpace.create(canvas, { autoStart: false });
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const color = alpha => `rgba(${rgb.join(',')},${alpha})`;
    let width, height, frameId, lastPhase = -1, stopped = false, revealedAt = null;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      width = innerWidth; height = innerHeight;
      canvas.width = width * dpr; canvas.height = height * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize(); window.addEventListener('resize', resize);
    const particles = Array.from({ length: Math.min(600, Math.round(width * .5)) }, () => ({ a: Math.random() * Math.PI * 2, r: .08 + Math.random() * 1.1, z: Math.random(), size: .4 + Math.random() * 1.4 }));
    const start = performance.now(); let lastSpaceFrame = start;
    const phases = [['WARP DRIVE CHARGING', 'เตรียมระบบขับเคลื่อนวาร์ป'], ['LEAVING THE STARFIELD', 'เร่งความเร็วผ่านทะเลดวงดาว'], ['DESTINATION LOCKED', 'ถึงพิกัดความโชคดีแล้ว']];
    function paint(now) {
      if (stopped) return;
      const elapsed = (now - start) / 1000, t = Math.min(elapsed / 6.6, 1);
      let revealed = isRevealed();
      if (t >= 1 && !revealed) { reveal(); revealed = true; }
      if (!revealed) audio?.ceremony(elapsed);
      if (revealed && revealedAt === null) revealedAt = now;
      const cx = width / 2, cy = height * .42, radius = Math.min(width * .26, height * .25), speed = t < .35 ? 0 : Math.pow((t - .35) / .65, 2);
      universe.paint((now - lastSpaceFrame) / 1000, { speed: revealed ? .25 : 1 + speed, warp: revealed ? 0 : speed });
      lastSpaceFrame = now;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 2.8);
      glow.addColorStop(0, color(revealed ? .09 : .18 + speed * .18)); glow.addColorStop(.5, color(.045)); glow.addColorStop(1, color(0));
      ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
      particles.forEach((p, index) => {
        if (revealed) {
          const x = (Math.cos(p.a) * p.r * width + cx + width) % width;
          const y = (Math.sin(p.a) * p.r * height + cy + height) % height;
          ctx.beginPath(); ctx.arc(x, y, p.size * .8, 0, Math.PI * 2); ctx.fillStyle = color(.3 + .22 * Math.sin(elapsed + index)); ctx.fill(); return;
        }
        const orbitAngle = p.a + elapsed * (.12 + speed * .5) + (1 - p.z) * speed;
        const z = (p.z - elapsed * (.035 + speed * .25) % 1 + 1) % 1;
        const distance = radius * p.r / (.35 + z * 1.8);
        const x = cx + Math.cos(orbitAngle) * distance, y = cy + Math.sin(orbitAngle) * distance * .8;
        const streak = 1 + speed * 2.8 * (1 - z);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(cx + (x - cx) * streak, cy + (y - cy) * streak);
        ctx.strokeStyle = color(.15 + (1 - z) * .65); ctx.lineWidth = p.size * (1 - z * .7); ctx.stroke();
      });
      if (revealed && !reduced) {
        const celebration = (now - revealedAt) / 1000;
        if (celebration < 6) {
          const confettiColors = ['#d8bdff', '#f6bad6', '#a0dfdf', '#ffe2a2', '#c1ccff'];
          ctx.globalAlpha = Math.min(1, Math.max(0, 6 - celebration));
          particles.slice(0, 72).forEach((p, index) => {
            const x = (width * index / 72 + Math.sin(p.a + celebration) * 55 + width) % width;
            const y = -90 - p.r * 100 + celebration * (90 + p.z * 150);
            ctx.save(); ctx.translate(x, y); ctx.rotate(p.a + celebration * (p.z - .5) * 3);
            ctx.fillStyle = confettiColors[index % confettiColors.length]; ctx.fillRect(-2, -5, 4 + p.size, 7 + p.size * 2); ctx.restore();
          });
          ctx.globalAlpha = 1;
        }
      }
      if (!revealed) {
        for (let ring = 0; ring < 3; ring++) {
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(elapsed * (ring % 2 ? -.22 : .17) + ring * 1.05);
          ctx.scale(1, .55 + ring * .1); ctx.beginPath();
          const r = radius * (.65 + ring * .22) * (1 + speed * 1.5);
          ctx.ellipse(0, 0, r, r, 0, 0, Math.PI * 2); ctx.strokeStyle = color(.28 - ring * .05); ctx.lineWidth = 1; ctx.stroke();
          for (let j = 0; j < 8; j++) {
            const a = j * Math.PI / 4 + ring * .3;
            ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 2 + speed * 2, 0, Math.PI * 2); ctx.fillStyle = color(.7); ctx.fill();
          }
          ctx.restore();
        }
        // Signature four-point wish star, expanding into the final reveal.
        const starSize = (18 + Math.sin(elapsed * 2) * 3) * (1 + speed * 1.4);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(elapsed * .08);
        ctx.shadowColor = hex; ctx.shadowBlur = 30 + speed * 35;
        ctx.beginPath(); ctx.moveTo(0, -starSize * 2); ctx.quadraticCurveTo(starSize * .12, -starSize * .12, starSize, 0); ctx.quadraticCurveTo(starSize * .12, starSize * .12, 0, starSize * 2); ctx.quadraticCurveTo(-starSize * .12, starSize * .12, -starSize, 0); ctx.quadraticCurveTo(-starSize * .12, -starSize * .12, 0, -starSize * 2);
        ctx.fillStyle = '#e9fff9'; ctx.fill(); ctx.restore();
        if (t > .91) { ctx.fillStyle = color(Math.min(.7, (t - .91) * 7)); ctx.fillRect(0, 0, width, height); }
        const phase = Math.min(2, Math.floor(t * 3));
        if (phase !== lastPhase) { lastPhase = phase; $('flightPhase').textContent = phases[phase][0]; $('flightTitle').textContent = phases[phase][1]; }
        $('flightProgress').style.width = `${t * 100}%`;
      }
      if (!reduced) frameId = requestAnimationFrame(paint);
    }
    frameId = requestAnimationFrame(paint);
    return () => { stopped = true; cancelAnimationFrame(frameId); universe.destroy(); window.removeEventListener('resize', resize); ctx.clearRect(0, 0, width, height); };
  }

  async function pinHash(pin, salt) {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 150000, hash: 'SHA-256' }, material, 256);
    return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
  }
  function renderSheetStatus() {
    const connection = state.sheetConnection, off = busy || showing || locked || sheetSending;
    $('sheetSettingsButton').disabled = off;
    $('sheetDisconnectButton').hidden = !connection;
    $('sheetDisconnectButton').disabled = off;
    const waiting = connection ? Sheets.pending(state, connection.endpoint).length : state.draws.length;
    $('sheetSendButton').disabled = off || !connection || !sheetToken || !waiting;
    $('sheetSendButton').textContent = sheetSending ? 'กำลังส่งผล…' : `ส่งผลที่ค้าง${waiting ? ` (${fmt(waiting)})` : ''}`;
    $('sheetSyncStatus').classList.toggle('sheet-error', !!sheetError);
    $('sheetSyncStatus').textContent = sheetError || (sheetSending ? 'กำลังส่งผลและรอคำยืนยันจาก Google Sheets…' : !connection ? 'ยังไม่เชื่อมต่อ · ผลสุ่มบันทึกในเครื่องได้ตามปกติ' : !sheetToken ? `มีผลรอส่ง ${fmt(waiting)} ครั้ง · กดตั้งค่าการเชื่อมต่อเพื่อใส่คีย์สำหรับการเปิดเว็บครั้งนี้` : `เชื่อมต่อพร้อมส่ง · ยืนยันเข้าชีตแล้ว ${fmt(state.draws.length - waiting)} ครั้ง · รอส่ง ${fmt(waiting)} ครั้ง · ${connection.auto ? 'ส่งอัตโนมัติหลังสุ่มจริง' : 'ส่งเมื่อกดปุ่ม'}`);
  }
  async function configureSheets() {
    if (busy || showing || locked || sheetSending) return;
    const saved = await formDialog({ title: 'เชื่อมต่อ Apps Script', description: 'ใส่ URL Web app และ API_TOKEN จาก Script Properties\nคีย์อยู่ในหน่วยความจำเท่านั้น ต้องใส่ใหม่เมื่อเปิดเว็บใหม่ การบันทึกค่านี้ยังไม่ส่งรายชื่อ', confirm: 'บันทึกการเชื่อมต่อ', fields: [
      { key: 'endpoint', label: 'URL Web app ที่ลงท้าย /exec', type: 'url', value: state.sheetConnection?.endpoint || '' },
      { key: 'token', label: 'คีย์เชื่อมต่อ (API_TOKEN)', type: 'password', numeric: false, value: sheetToken, maxLength: 256 },
      { key: 'auto', label: 'ส่งผลอัตโนมัติหลังสุ่มจริง (ผลที่ค้างเดิมให้กดส่ง)', type: 'checkbox', value: state.sheetConnection?.auto ?? true, required: false }
    ], submit: async values => {
      const target = Sheets.endpoint(values.endpoint.trim()), token = values.token.trim();
      if (token.length < 32 || token.length > 256) throw new Error('API_TOKEN ต้องมี 32–256 ตัวอักษร');
      await mutate(s => ({ ...s, sheetConnection: { endpoint: target, auto: values.auto } }));
      sheetToken = token; sheetError = ''; render(); return true;
    } });
    if (saved) toast('บันทึกการเชื่อมต่อแล้ว · ใช้ปุ่มส่งผลที่ค้างสำหรับผลที่มีอยู่');
  }
  async function syncSheets() {
    if (!state?.sheetConnection || !sheetToken || locked || busy || sheetSending) return;
    const connection = clone(state.sheetConnection), token = sheetToken;
    const queue = Sheets.pending(state, connection.endpoint).map(draw => ({ draw: clone(draw), sessionId: draw.sessionId || state.sessionId }));
    if (!queue.length) return;
    sheetSending = true; sheetError = ''; render();
    let completed = 0;
    try {
      for (const item of queue) {
        const receipt = await Sheets.sendDraw({ target: connection.endpoint, token, sessionId: item.sessionId, draw: item.draw });
        await mutate(s => {
          const found = s.draws.find(d => d.id === item.draw.id);
          if (!found || (found.sessionId || s.sessionId) !== item.sessionId) throw new Error('กิจกรรมเปลี่ยนระหว่างส่ง กรุณาตรวจผลล่าสุดก่อนส่งซ้ำ');
          found.sheetSync = receipt; return s;
        }, false, true);
        completed++;
      }
      toast(`Google Sheets ยืนยันผลแล้ว ${fmt(completed)} ครั้ง`);
    } catch (error) {
      sheetError = `${error.name === 'TimeoutError' ? 'รอคำยืนยันนานเกินไป' : error.message} · ผลในเครื่องยังอยู่ กดส่งผลที่ค้างเพื่อลองใหม่`;
      toast(sheetError, true);
    } finally {
      sheetSending = false; render();
      if (pendingSync) { pendingSync = false; await syncState().catch(error => toast(error.message, true)); }
    }
  }
  async function handleLock() {
    if (busy || showing) return;
    if (state.pin && !locked) { locked = true; render(); toast('ล็อกแล้ว · Preview และดูผลได้ตามเดิม'); return; }
    if (state.pin) {
      await formDialog({ title: 'ปลดล็อกการควบคุม', description: 'ใส่ PIN เพื่อจัดการรายชื่อ รางวัล และเริ่มสุ่มจริง', confirm: 'ปลดล็อก', fields: [{ key: 'pin', label: 'PIN 4–12 หลัก', type: 'password', maxLength: 12 }], submit: async values => {
        if (await pinHash(values.pin, state.pin.salt) !== state.pin.hash) throw new Error('PIN ไม่ถูกต้อง');
        locked = false; render(); toast('ปลดล็อกการควบคุมแล้ว');
      } });
    } else {
      await formDialog({ title: 'ตั้ง PIN ควบคุม', description: 'ใช้กันเผลอกดบนเครื่องนี้ เมื่อเปิดหน้าใหม่จะต้องปลดล็อกก่อนจัดการกิจกรรม\nPIN นี้ไม่ใช่ระบบล็อกอินสำหรับเว็บสาธารณะ กรุณาจด PIN ไว้', confirm: 'ตั้ง PIN และล็อก', fields: [{ key: 'pin', label: 'PIN 4–12 หลัก', type: 'password', maxLength: 12 }, { key: 'again', label: 'ยืนยัน PIN อีกครั้ง', type: 'password', maxLength: 12 }], submit: async values => {
        if (!/^\d{4,12}$/.test(values.pin)) throw new Error('PIN ต้องเป็นตัวเลข 4–12 หลัก');
        if (values.pin !== values.again) throw new Error('PIN ทั้งสองช่องไม่ตรงกัน');
        const salt = crypto.randomUUID(), hash = await pinHash(values.pin, salt);
        await mutate(s => ({ ...s, pin: { salt, hash } })); locked = true; render(); toast('ตั้ง PIN และล็อกการควบคุมแล้ว');
      } });
    }
  }
  function download(content, type, filename) {
    const url = URL.createObjectURL(new Blob([content], { type })), a = node('a'); a.href = url; a.download = filename;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('loadButton').addEventListener('click', () => loadSheet());
  $('sheetUrl').addEventListener('keydown', event => { if (event.key === 'Enter') loadSheet(); });
  $('csvFile').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = ''; if (!file || locked || busy) return;
    await loadSheet(file);
  });
  $('restoreFile').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = ''; if (!file || locked || busy) return;
    try {
      if (file.size > 25 * 1024 * 1024) throw new Error('ไฟล์สำรองต้องไม่เกิน 25 MB');
      const restored = C.validateBackup(JSON.parse(await file.text()));
      await formDialog({ title: 'กู้คืนกิจกรรม?', description: `ผู้เข้าร่วม ${fmt(restored.total)} คน · สุ่มแล้ว ${fmt(restored.draws.length)} ครั้ง\nข้อมูลกิจกรรมปัจจุบันจะถูกแทนที่ โดยคง PIN ของเครื่องนี้ไว้`, confirm: 'กู้คืนกิจกรรม', submit: async () => {
        await mutate(s => ({ ...restored, draws: restored.draws.map(d => ({ ...d, sessionId: d.sessionId || restored.sessionId })), sheetConnection: s.sheetConnection || null, revision: s.revision, sessionId: crypto.randomUUID(), pin: s.pin, source: typeof restored.source === 'string' ? restored.source : '', importedAt: restored.importedAt || new Date().toISOString(), selectedPrizeId: restored.prizes.some(p => p.id === restored.selectedPrizeId) ? restored.selectedPrizeId : restored.prizes[0].id }));
        $('sheetUrl').value = state.source.startsWith('https://') ? state.source : ''; csvStatus(''); toast('กู้คืนกิจกรรมแล้ว');
      } });
    } catch (error) { toast(error instanceof SyntaxError ? 'ไฟล์นี้ไม่ใช่ไฟล์สำรอง JSON ที่ถูกต้อง' : error.message, true); }
  });
  $('addPrizeButton').addEventListener('click', () => editPrize());
  $('prizeSelect').addEventListener('change', event => selectPrize(event.target.value));
  $('drawButton').addEventListener('click', () => startDraw().catch(error => toast(error.message, true)));
  $('previewButton').addEventListener('click', () => startPreview().catch(error => toast(error.message, true)));
  $('lastResultButton').addEventListener('click', () => { if (!busy && !showing && state.draws.length) showFlight(state.draws.at(-1), false, true); });
  $('lockButton').addEventListener('click', () => handleLock().catch(error => toast(error.message, true)));
  $('sheetSettingsButton').addEventListener('click', () => configureSheets().catch(error => toast(error.message, true)));
  $('sheetSendButton').addEventListener('click', () => syncSheets());
  $('sheetDisconnectButton').addEventListener('click', async () => {
    if (locked || busy || showing || sheetSending) return;
    try { await mutate(s => ({ ...s, sheetConnection: null })); sheetToken = ''; sheetError = ''; render(); toast('ปิดการส่งผลเข้าชีตแล้ว'); }
    catch (error) { toast(error.message, true); }
  });
  $('exportButton').addEventListener('click', () => { if (!locked && !busy && state.draws.length) download(C.exportCSV(state), 'text/csv;charset=utf-8', 'cosmic-wish-results.csv'); });
  $('backupButton').addEventListener('click', backupActivity);
  $('resetButton').addEventListener('click', async () => {
    if (locked || busy) return;
    await formDialog({ title: 'เริ่มกิจกรรมใหม่?', description: 'รายชื่อและผู้ชนะของกิจกรรมปัจจุบันจะถูกล้าง คงรายการรางวัลและ PIN ไว้\nแนะนำให้ส่งออกผลและสำรองกิจกรรมก่อนยืนยัน', confirm: 'ล้างและเริ่มกิจกรรมใหม่', submit: async () => {
      await mutate(s => ({ ...s, sessionId: crypto.randomUUID(), total: 0, sourceRows: 0, participants: [], draws: [], source: '', importedAt: null, selectedPrizeId: s.prizes[0].id })); $('sheetUrl').value = ''; csvStatus(''); toast('พร้อมสำหรับกิจกรรมใหม่แล้ว');
    } });
  });
  $('fullscreenButton').addEventListener('click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { toast('เบราว์เซอร์นี้ไม่รองรับเต็มหน้าจอ ลองกด F11 บนคีย์บอร์ด', true); }
  });
  document.addEventListener('fullscreenchange', () => { $('fullscreenButton').textContent = document.fullscreenElement ? '⛶ ออกจากเต็มหน้าจอ' : '⛶ เต็มหน้าจอ'; });
  $('spaceViewButton').addEventListener('click', () => setScenicView(true));
  $('scenicMenuButton').addEventListener('click', () => setScenicControls($('voyageControls').hidden));
  $('nightModeButton').addEventListener('click', () => setForestNight(!appearance.forestNight));
  $('forestNight').addEventListener('change', event => setForestNight(event.target.checked));
  $('startHuntButton').addEventListener('click', () => {
    if ($('startHuntButton').disabled) return;
    if (!ambientScene?.startHunt?.()) toast('ยังเริ่มอีเวนต์ไม่ได้ รอสัตว์กลับเข้าลานสักครู่');
    refreshHuntControls();
  });
  $('endHuntButton').addEventListener('click', () => {
    if (!$('endHuntButton').disabled) ambientScene?.endHunt?.();
    refreshHuntControls();
  });
  $('closeScenicMenuButton').addEventListener('click', () => { setScenicControls(false); $('scenicMenuButton').focus({ preventScroll: true }); });
  $('exitSpaceViewButton').addEventListener('click', () => setScenicView(false));
  for (const id of ['motionButton', 'scenicPauseButton']) $(id).addEventListener('click', () => { voyagePaused = !voyagePaused; persistAppearance(); refreshVoyage(); });
  $('sceneSpeedButton').addEventListener('click', () => {
    fastCruise = !fastCruise; appearance.speed = fastCruise ? 1.5 : 1; ambientScene?.setSpeed(appearance.speed); persistAppearance();
    $('sceneSpeed').value = String(appearance.speed); $('speedReadout').textContent = fastCruise ? 'คึกคัก' : 'ปกติ';
    $('sceneSpeedButton').textContent = fastCruise ? 'กลับสู่ความเร็วปกติ' : 'เพิ่มความเร็วฉาก';
    $('sceneSpeedButton').setAttribute('aria-pressed', String(fastCruise));
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && scenicView) setScenicView(false); });
  document.addEventListener('visibilitychange', refreshVoyage);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', refreshVoyage);
  $('settingsButton').addEventListener('click', () => { if (!$('settingsDialog').open) $('settingsDialog').showModal(); });
  $('closeSettingsButton').addEventListener('click', () => $('settingsDialog').close());
  $('settingsDialog').addEventListener('close', () => $('settingsButton').focus({ preventScroll: true }));
  for (const id of ['themeForest', 'themeSpace', 'themePicnic']) $(id).addEventListener('change', event => { if (event.target.checked) applyAppearance({ ...appearance, theme: event.target.value }); });
  $('motionEnabled').addEventListener('change', event => { voyagePaused = !event.target.checked; persistAppearance(); refreshVoyage(); });
  $('sceneSpeed').addEventListener('input', event => { appearance.speed = Number(event.target.value); ambientScene?.setSpeed(appearance.speed); fastCruise = appearance.speed>1.25; $('speedReadout').textContent=appearance.speed<1?'นุ่มนวล':appearance.speed>1?'คึกคัก':'ปกติ'; $('sceneSpeedButton').textContent=fastCruise?'กลับสู่ความเร็วปกติ':'เพิ่มความเร็วฉาก';$('sceneSpeedButton').setAttribute('aria-pressed',String(fastCruise));persistAppearance(); });
  $('openManageButton').addEventListener('click', () => openManagement('participants'));
  $('openHistoryButton').addEventListener('click', () => openManagement('history', $('openHistoryButton')));
  $('closeManagementButton').addEventListener('click', () => $('managementDialog').close());
  $('managementDialog').addEventListener('close', () => managementOpener?.focus({ preventScroll: true }));
  document.querySelectorAll('.manage-tab').forEach(button => {
    button.addEventListener('click', () => setManagementTab(button.dataset.tab));
    button.addEventListener('keydown', event => {
      const tabs = [...document.querySelectorAll('.manage-tab')], index = tabs.indexOf(button);
      const next = event.key==='ArrowRight'?(index+1)%tabs.length:event.key==='ArrowLeft'?(index+tabs.length-1)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:null;
      if(next!==null){event.preventDefault();setManagementTab(tabs[next].dataset.tab,true);}
    });
  });
  window.addEventListener('focus', () => { if (database) syncState().catch(error => toast(error.message, true)); });
  async function init() {
    try {
      if (!window.crypto?.subtle || !window.crypto?.randomUUID) throw new Error('กรุณาเปิดผ่าน http://localhost:4173 ด้วย Chrome หรือ Edge รุ่นปัจจุบัน');
      database = await openDatabase();
      state = await readState();
      if (!state) {
        const initial = C.createState();
        try { await writeState(initial, -1); state = initial; } catch { state = await readState(); if (!state) throw new Error('สร้างกิจกรรมไม่ได้ กรุณาเปิดใหม่'); }
      }
      C.validateBackup(state);
      locked = !!state.pin;
      if (state.source.startsWith('https://')) $('sheetUrl').value = state.source;
      if ('BroadcastChannel' in window) { channel = new BroadcastChannel('cosmic-wish-updates'); channel.onmessage = () => syncState().catch(error => toast(error.message, true)); }
      render();
    } catch (error) { $('saveStatus').textContent = 'เปิดกิจกรรมไม่สำเร็จ'; $('saveStatus').classList.add('error'); toast(error.message, true); }
  }
  // Scene failures must never prevent loading the activity or drawing prizes.
  // A direct preview link only enters the demo path. Leave the saved theme untouched.
  const picnicPreview = window.location?.hash === '#picnic-preview';
  if (picnicPreview) appearance.theme = 'picnic';
  applyAppearance(appearance, false);
  init().then(() => {
    if (window.location?.hash === '#participants' && state) openManagement('participants');
    if (picnicPreview && state && appearance.theme === 'picnic') {
      startPreview().catch(error => toast(error.message, true));
    }
  });
})();
