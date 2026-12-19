/* Opt-in Web Audio mixer. Animation time drives the cues, including after a skip or a tab change. */
(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WishSound = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const key = 'wish-sound-v1';
  const defaults = { ambience: 40, effects: 55 };
  function preferences(storage) {
    const levels = { ...defaults };
    try {
      const saved = JSON.parse(storage?.getItem(key) || '{}');
      for (const k of Object.keys(defaults)) if (Number.isFinite(saved?.[k])) levels[k] = Math.max(0, Math.min(100, saved[k]));
    } catch { /* Use defaults if storage is unavailable. */ }
    return levels;
  }

  function create(env, onChange, onError) {
    const bank = env.WishSoundBank, Context = env.AudioContext || env.webkitAudioContext;
    let storage;
    try { storage = env.localStorage; } catch { /* Session only. */ }
    const levels = preferences(storage), buffers = new Map(), loops = new Map(), cues = new Set();
    let context, worker, master, ambience, effects, suspendTimer, enabled = false, disposed = false;
    let scene = { theme: 'forest', hidden: false, paused: false, night: false, showing: false };
    let flightTime = 0, result = false, huntPhase = 'calm', foot = -1;
    const supported = Boolean(Context && bank && env.Worker);
    const audible = () => enabled && !scene.hidden && (scene.showing || !scene.paused);
    const notify = () => onChange({ ...levels, enabled, supported });
    function fade(node, value, seconds = .04) {
      node.gain.setTargetAtTime(value, context.currentTime, seconds);
    }
    function gain(to, value) {
      const bus = context.createGain();
      bus.gain.value = value;
      bus.connect(to);
      return bus;
    }
    function balance() {
      if (!context) return;
      const forest = scene.theme !== 'space', show = scene.showing;
      const night = scene.theme === 'forest' && (scene.night || (show && flightTime >= 5));
      const bed = show ? (result ? .23 : flightTime >= 12 ? .29 : .58) : 1;
      const mix = { stream: forest ? (night ? .54 : .85) : 0, day: forest && !night ? 1 : 0,
        night: forest && night ? 1 : 0, cabin: forest ? 0 : .95 };
      for (const [name, node] of loops) fade(node, mix[name]*bed, .44);
      fade(ambience, levels.ambience/100);
      fade(effects, levels.effects/100);
    }
    function stopCues() {
      for(const source of cues) {
        source.stop();
        source.disconnect();
      }
      cues.clear();
    }
    function sync() {
      if (!context) return;
      env.clearTimeout(suspendTimer);
      const active = audible();
      fade(master, active ? 1 : 0, active ? .07 : .013);
      if (!active) {
        stopCues();
        suspendTimer = env.setTimeout(() => {
          if (context && !audible()) context.suspend().catch(() => {});
        }, 100);
      } else {
        if (context.state !== 'running') context.resume().catch(failed);
        balance();
      }
    }
    function cleanup() {
      env.clearTimeout(suspendTimer);
      worker?.terminate();
      worker = null;
      stopCues();
      for (const {source} of loops.values()) source.stop();
      loops.clear();
      buffers.clear();
      context?.close().catch(() => {});
      context = null;
    }
    function failed(error) {
      if (disposed) return;
      enabled = false;
      cleanup();
      notify();
      onError(error);
    }

    function play(name, volume, {pan=0, speed=1, offset=0}={}) {
      if (!audible() || !levels.effects || !buffers.has(name)) return;
      const buffer = buffers.get(name);
      if (offset >= buffer.duration) return;
      const node = context.createBufferSource();
      node.buffer=buffer;
      node.playbackRate.value = speed;
      const level = gain(effects, volume);
      if (pan && context.createStereoPanner) {
        const spatial = context.createStereoPanner();
        spatial.pan.value = Math.min(1,Math.max(-1,pan));
        node.connect(spatial);
        spatial.connect(level);
      } else node.connect(level);
      node.onended = () => { cues.delete(node); node.disconnect(); level.disconnect(); };
      cues.add(node);
      node.start(0,offset);
    }
    const played = new Set();
    function ceremony(seconds) {
      if (!scene.showing || result) return;
      const previous = flightTime;
      flightTime = seconds;
      if ((previous<5 && seconds>=5) || (previous<12 && seconds>=12)) balance();
      if (!audible()) return;
      function once(name, start, volume) {
        if (seconds < start || played.has(name) || !buffers.has(name)) return;
        played.add(name);
        play(name, volume, { offset:seconds-start });
      }
      if (scene.theme==='forest') {
        once('glow', 6, .91);
        once('wings', 12, .88);
      } else if (scene.theme==='space') once('warp', 0, .69);
    }

    function receive({name,rate,channels}) {
      if (!context || disposed) return;
      const buffer = context.createBuffer(2, channels[0].length, rate);
      channels.forEach((data,index)=>buffer.copyToChannel(data,index));
      buffers.set(name,buffer);
      if (bank.beds.includes(name)) {
        const source = context.createBufferSource(), bus = gain(ambience,0);
        source.buffer = buffer;
        source.loop = true;
        source.connect(bus);
        source.start();
        loops.set(name,{source,gain:bus.gain});
        balance();
      }
      if (buffers.size === Object.keys(bank.lengths).length) {
        worker?.terminate();
        worker = null;
      }
    }
    function init() {
      context = new Context();
      master = gain(context.destination,0);
      ambience = gain(master,levels.ambience/100);
      effects = gain(master,levels.effects/100);
      const first = scene.theme==='space' ? 'cabin' : scene.theme==='forest' && scene.night ? 'night' : 'day';
      const order = new Set([first,'prize','stream','step','leaves', ...Object.keys(bank.lengths)]);
      // Synthesis runs off the animation thread. Only the finished PCM buffers cross over.
      worker = new env.Worker('sound-bank.js');
      worker.onmessage = event => {
        try { receive(event.data); } catch(error) { failed(error); }
      };
      worker.onerror = failed;
      worker.postMessage([...order]);
    }
    function setScene(next) {
      if (next.showing !== scene.showing || next.theme !== scene.theme || next.night !== scene.night) {
        stopCues();
        played.clear();
        flightTime = 0;
        result = false;
        huntPhase = 'calm';
        foot = -1;
      }
      if (next.hidden) played.clear();
      scene = next;
      sync();
    }
    function hunt(state, pan) {
      const {phase,fox} = state;
      const changed = phase !== huntPhase;
      huntPhase = phase;
      if (!audible() || scene.showing || scene.night || scene.theme!=='forest') return;
      if (changed && phase==='enter') { foot=-1; play('leaves',.34,{pan}); }
      if (changed && (phase==='caught' || phase==='search')) play('leaves',phase==='caught' ? .95 : .47,{pan});
      if (changed && phase==='recover') play('leaves',.34,{pan:-.45,speed:.82});
      if (fox.alpha<.12 || !['enter','chase','retreat'].includes(phase)) return;
      const stride = Math.floor(fox.stride*2);
      if (stride===foot) return;
      foot = stride;
      const level = (phase==='chase' ? .69 : .38)*fox.scale*fox.alpha;
      play('step',level*(foot%2 ? .8 : 1),{pan,speed:.86+.23*Math.random()});
    }
    function guard(fn) {
      return (...args) => {
        if (disposed) return;
        try { fn(...args); } catch (error) { failed(error); }
      };
    }
    notify();
    return {
      toggle: guard(() => {
        if (!supported) return;
        enabled = !enabled;
        if (enabled && !context) init();
        if (!enabled) played.clear();
        sync();
        notify();
      }),
      level: guard((name,value) => {
        if (!Object.hasOwn(defaults,name) || !Number.isFinite(value)) return;
        levels[name] = Math.max(0,Math.min(100,value));
        try { storage?.setItem(key,JSON.stringify(levels)); } catch { /* In memory only. */ }
        balance();
        notify();
      }),
      setScene:guard(setScene), hunt:guard(hunt), ceremony:guard(ceremony),
      picnic:guard((name, pan, volume, speed) => {
        if (scene.showing && scene.theme==='picnic' && !result) play(name, volume, {pan, speed});
      }),
      reveal:guard((announce=true) => {
        if (result || !scene.showing) return;
        result = true;
        stopCues();
        balance();
        if (announce) play('prize',.86);
      }),
      destroy() { disposed = true; cleanup(); }
    };
  }
  return { create };
});
