'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const bank = require('../sound-bank.js');
const sound = require('../soundscape.js');

test('the generated stereo sounds have finite audible samples, headroom and quiet effect tails', () => {
  for (const name of Object.keys(bank.lengths)) {
    const pair = bank.render(name);
    assert.equal(pair.length,2);
    for (const channel of pair) {
      assert.equal(channel.length,Math.round(bank.lengths[name]*bank.rate));
      let peak=0, sum=0;
      for (const sample of channel) {
        peak = Math.max(peak,Math.abs(sample));
        sum += sample*sample;
      }
      assert.ok(peak < .95 && sum/channel.length > .00001, name);
      if (!bank.beds.includes(name)) assert.ok(Math.abs(channel.at(-1))<.001, name);
    }
  }
});

function rig(storage=new Map()) {
  let ui, worker, timer, ctx;
  const sources=[], errors=[];
  const port = () => ({connect(to){this.destination=to;},disconnect(){this.destination=null;}});
  class Context {
    constructor(){ctx=this;this.currentTime=0;this.state='running';}
    createGain(){return {...port(),gain:{value:0,setTargetAtTime(x){this.value=x;}}};}
    createBuffer(_n,size,rate){return {duration:size/rate,copyToChannel(){}};}
    createBufferSource(){
      return {...port(),playbackRate:{value:1},start(_,offset){this.offset=offset;sources.push(this);},stop(){this.stopped=true;}};
    }
    async close(){this.state='closed';}
    async suspend(){this.state='suspended';}
    async resume(){this.state='running';}
  }
  class Loader {
    constructor(){worker=this;}
    postMessage(order){this.order=order;}
    send(){
      for(const name of this.order) this.onmessage({data:{name,rate:100,channels:[{length:bank.lengths[name]*100}]}});
    }
    terminate(){this.done=true;}
  }
  const env={WishSoundBank:bank,AudioContext:Context,Worker:Loader,
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    setTimeout(fn){timer=fn;},clearTimeout(){timer=null;}};
  const mixer=sound.create(env,s=>ui=s,error=>errors.push(error));
  let state={theme:'forest',night:false,showing:false,paused:false,hidden:false};
  return {mixer,errors,sources,scene(changes){state={...state,...changes};mixer.setScene(state);},
    get ui(){return ui;},get ctx(){return ctx;},get worker(){return worker;},
    tick(){timer?.();},effects(){return sources.filter(s=>!s.loop);},
    bed(name){return sources.find(s=>s.loop && s.buffer.duration===bank.lengths[name]).destination.gain.value;}};
}

test('audio requires opt-in, mixes the active scene and saves only volume levels',()=>{
  const storage=new Map(),r=rig(storage);
  r.scene({night:true});
  assert.equal(r.ctx,undefined);
  r.mixer.level('ambience',18);r.mixer.level('effects',82);
  r.mixer.toggle();r.worker.send();
  assert.equal(r.ui.enabled,true);assert.ok(r.bed('night')>0 && r.bed('day')===0);
  r.scene({night:false});assert.ok(r.bed('day')>0 && r.bed('night')===0);
  r.scene({theme:'space'});assert.ok(r.bed('cabin')>0);assert.equal(r.bed('stream')+r.bed('day')+r.bed('night'),0);
  r.scene({hidden:true});r.tick();assert.equal(r.ctx.state,'suspended');
  r.scene({hidden:false});assert.equal(r.ctx.state,'running');
  r.mixer.toggle();r.tick();assert.equal(r.ctx.state,'suspended');
  r.mixer.destroy();assert.equal(r.ctx.state,'closed');assert.ok(r.sources.every(s=>s.stopped));
  const next=rig(storage);
  assert.equal(next.ui.enabled,false);assert.equal(next.ui.ambience,18);assert.equal(next.ui.effects,82);
  assert.deepEqual(r.errors,[]);
});

test('ceremony syncs late buffers to the current frame, avoids duplicate cues and stops them on skip and replay',()=>{
  const r=rig();r.mixer.toggle();r.scene({showing:true});
  r.mixer.ceremony(7);assert.equal(r.sources.length,0);
  r.worker.send();r.mixer.ceremony(14);r.mixer.ceremony(15);
  const [flock]=r.effects();assert.equal(flock.offset,2);assert.equal(r.effects().length,1);
  r.mixer.reveal();r.mixer.reveal();r.mixer.ceremony(16);
  assert.equal(flock.stopped,true);assert.equal(r.effects().length,2);
  r.scene({showing:false});assert.ok(r.effects().every(e=>e.stopped));
  r.scene({showing:true});r.mixer.ceremony(6);assert.equal(r.effects().length,3);
  r.scene({hidden:true});r.mixer.reveal();assert.equal(r.effects().length,3);
  r.scene({hidden:false});r.mixer.ceremony(18);assert.equal(r.effects().length,3);
  assert.deepEqual(r.errors,[]);
});

test('hunt footsteps follow strides and pause stops them, while a draw can still play',()=>{
  const r=rig();r.mixer.toggle();r.worker.send();
  const step = stride=>r.mixer.hunt({phase:'chase',fox:{alpha:1,stride,scale:1}},.3);
  step(1);step(1.1);step(1.2);step(1.6);
  assert.equal(r.effects().length,2);
  r.scene({paused:true});r.tick();step(3);assert.equal(r.effects().length,2);
  assert.ok(r.effects().every(e=>e.stopped));
  r.scene({showing:true});r.mixer.ceremony(7);assert.equal(r.effects().length,3);
  r.mixer.toggle();r.mixer.ceremony(12);r.mixer.reveal();assert.equal(r.effects().length,3);
  assert.deepEqual(r.errors,[]);
});

test('a picnic stays in daylight, plays local food cues and stops them at the result',()=>{
  const r=rig();r.mixer.toggle();r.worker.send();
  r.scene({theme:'picnic',night:true,showing:true});
  r.mixer.ceremony(15);
  assert.ok(r.bed('day')>0);
  assert.equal(r.bed('night')+r.bed('cabin'),0);
  assert.equal(r.effects().length,0);
  r.mixer.picnic('splat',0,.82,1);
  assert.equal(r.effects().length,1);
  r.mixer.reveal(false);
  assert.equal(r.effects()[0].stopped,true);
  r.mixer.picnic('toss',0,.75,1);
  assert.equal(r.effects().length,1);
});

test('an unavailable audio worker disables playback cleanly and lets the user retry',()=>{
  const r=rig();r.mixer.toggle();r.worker.onerror(new Error('offline'));
  assert.equal(r.errors.length,1);assert.equal(r.ui.enabled,false);assert.equal(r.ctx.state,'closed');
  r.mixer.toggle();r.worker.send();assert.equal(r.ui.enabled,true);assert.ok(r.bed('day')>0);
});
