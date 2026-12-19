'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {files} = require('../scene-assets.js');
const Picnic = require('../picnic-scene.js');

function rig() {
  const listeners=new Map(), frames=new Map(), cues=[], phases=[], painted=new Set();
  let count=0, now=0, revealed=false;
  const reveals=[];
  const on=(key,fn)=>listeners.set(key,fn);
  const off=(key,fn)=>{if(listeners.get(key)===fn) listeners.delete(key);};
  const motion={matches:false,addEventListener:on,removeEventListener:off};
  const environment={innerWidth:1366,innerHeight:768,matchMedia:()=>motion,
    addEventListener:on, removeEventListener:off,
    requestAnimationFrame(fn){frames.set(++count,fn);return count;},
    cancelAnimationFrame(id){frames.delete(id);}
  };
  const assets={files,isReady:()=>true,get(src){
    const data=fs.readFileSync(path.join(__dirname,'..',src));
    return {src,complete:true,naturalWidth:data.readUInt32BE(16),naturalHeight:data.readUInt32BE(20)};
  }};
  const ctx=new Proxy({
    createRadialGradient(){return {addColorStop(){}};},
    drawImage(image,...args){
      painted.add(image.src);
      assert.ok(args.every(Number.isFinite));
      if (args.length===8) {
        const [x,y,w,h]=args;
        assert.ok(x>=0 && y>=0 && x+w<=image.naturalWidth && y+h<=image.naturalHeight,image.src);
      }
    }
  },{get:(obj,key)=>obj[key] ?? (()=>{})});
  const canvas={getContext:()=>ctx};
  const options={assets,environment,
    onPhase:label=>phases.push(label),
    sound:{ceremony(){},picnic:name=>cues.push(name)},
    isRevealed:()=>revealed,
    reveal(instant){reveals.push(instant);revealed=true;}
  };
  function advance(ms) {
    const until=now+ms;
    do {
      now=Math.min(until,now+50);
      const pending=[...frames.values()];frames.clear();
      for(const fn of pending) fn(now);
    } while(now<until);
  }
  return {canvas,options,advance,frames,listeners,painted,cues,phases,reveals,
    skip(){revealed=true;},reduce(){motion.matches=true;listeners.get('change')?.(motion);}};
}

test('picnic loads real atlases and lands the last tomato before the only reveal',()=>{
  const r=rig(), stop=Picnic.play(r.canvas,r.options);
  r.advance(0);
  r.advance(9300);
  assert.equal(r.cues.filter(c=>c==='plate').length,3);
  assert.equal(r.cues.includes('toss'),false);
  r.advance(9350);
  assert.equal(r.cues.filter(c=>c==='toss').length,7);
  assert.deepEqual(r.reveals,[]);
  assert.ok(!r.painted.has('assets/picnic-splat-v1.png'));
  r.advance(450);
  assert.equal(r.cues.at(-1),'splat');
  assert.deepEqual(r.painted,new Set(files.picnic));
  assert.deepEqual(r.phases,['A WOODLAND PICNIC','LUNCH IS SERVED','FOOD FIGHT','LOOK OUT','SPLASH']);
  assert.deepEqual(r.reveals,[]);
  r.advance(1600);r.listeners.get('resize')();
  assert.deepEqual(r.reveals,[false]);
  assert.equal(r.frames.size,0);
  stop();assert.equal(r.listeners.size,0);
});

test('skipping, replay disposal, history and reduced motion cannot leave a late splat',()=>{
  for (const action of ['skip','reduce','stop','history']) {
    const r=rig();
    r.options.immediate=action==='history';
    const stop=Picnic.play(r.canvas,r.options);
    r.advance(900);
    if (action==='skip') r.skip();
    if (action==='reduce') r.reduce();
    if (action==='stop') stop();
    r.advance(22500);
    assert.deepEqual(r.reveals,action==='reduce'||action==='history'?[true]:[]);
    assert.equal(r.cues.length,0);
    assert.equal(r.frames.size,0);
    stop();assert.equal(r.listeners.size,0);
  }
});

test('the ambient garden supports pause, speed, portrait resize and theme changes',()=>{
  const r=rig(), {environment,assets}=r.options;
  const scene=Picnic.create(r.canvas,{environment,assets});
  scene.setSpeed(1.5);scene.start();scene.start();
  r.advance(0);r.advance(1000);scene.pause();
  const t=scene.getStats().time;
  assert.ok(Math.abs(t-1.5)<.001);
  environment.innerWidth=390;environment.innerHeight=844;
  r.listeners.get('resize')();
  assert.equal(r.canvas.width,390);r.advance(2500);
  assert.equal(scene.getStats().time,t);
  scene.start();r.advance(100);scene.destroy();
  assert.equal(r.frames.size+r.listeners.size,0);
});
