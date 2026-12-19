(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WishAppearance = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const KEY = 'wish-appearance-v1';
  const defaults = { theme: 'forest', paused: false, speed: 1, forestNight: false };
  function normalize(value) {
    value = value && typeof value === 'object' ? value : {};
    return { theme: ['forest', 'space', 'picnic'].includes(value.theme) ? value.theme : defaults.theme, paused: typeof value.paused === 'boolean' ? value.paused : false, speed: Number.isFinite(value.speed) ? Math.max(.5, Math.min(1.5, value.speed)) : 1, forestNight: typeof value.forestNight === 'boolean' ? value.forestNight : defaults.forestNight };
  }
  function load(storage) {
    try { return normalize(JSON.parse(storage?.getItem(KEY) || 'null')); } catch { return { ...defaults }; }
  }
  function save(storage, value) {
    const result = normalize(value);
    try { storage?.setItem(KEY, JSON.stringify(result)); } catch { /* Preferences can stay in memory if storage is unavailable. */ }
    return result;
  }
  function replaceScene(previous, theme, canvas, factories, options = {}) {
    previous?.destroy?.();
    const factory = factories[theme];
    if (!factory?.create) throw new Error('Scene renderer is unavailable');
    return factory.create(canvas, options);
  }
  return { defaults, normalize, load, save, replaceScene };
});
