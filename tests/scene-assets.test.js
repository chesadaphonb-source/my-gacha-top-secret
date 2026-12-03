'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Assets=require('../scene-assets.js');
const Reveal=require('../forest-reveal.js');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function rig(){
  const images=[],timers=new Map();let nextId=0;
  class Image {
    constructor(){images.push(this);this.requests=0;this.decodes=0;}
    set src(value){this._src=value;this.requests++;this.complete=false;this.naturalWidth=0;}
    get src(){return this._src;}
    decode(){this.decodes++;return new Promise((resolve,reject)=>{this.decoded=resolve;this.badDecode=reject;});}
    loaded(){this.complete=true;this.naturalWidth=100;this.naturalHeight=100;this.onload?.();}
    failed(){this.complete=true;this.onerror?.();}
  }
  const env={Image,innerWidth:1280,innerHeight:800,setTimeout(fn){timers.set(++nextId,fn);return nextId;},clearTimeout:id=>timers.delete(id)};
  const cache=Assets.createCache(env);
  return {images,timers,env,cache,async finish(items=images){items.forEach(image=>image.loaded());await flush();items.forEach(image=>image.decoded());await flush();}};
}

test('concurrent preparations share images and wait for decoding before reporting readiness',async()=>{
  const r=rig(),progress=[];let ready=false;
  const warm=r.cache.prepare('forest'),foreground=r.cache.prepare('forest',p=>progress.push(p)).then(()=>{ready=true;});
  const count=Assets.files.forest.length;
  assert.equal(r.images.length,count);assert.equal(r.cache.isReady('forest'),false);
  r.images.forEach(image=>image.loaded());await flush();
  assert.equal(ready,false);assert.equal(r.cache.isReady('forest'),false);assert.ok(r.images.every(image=>image.decodes===1));
  r.images.slice(0,count-1).forEach(image=>image.decoded());await flush();assert.equal(ready,false);
  r.images[count-1].decoded();await Promise.all([warm,foreground]);
  assert.equal(ready,true);assert.equal(r.cache.isReady('forest'),true);assert.equal(r.timers.size,0);
  assert.deepEqual(progress.at(-1),{loaded:count,failed:0,completed:count,total:count});
  await r.cache.prepare('forest');assert.equal(r.images.length,count);assert.ok(r.images.every(image=>image.requests===1));
  await assert.rejects(r.cache.load('https://example.com/tracker.png'),/Unknown/);
});

test('failed preparations retry only the failed image and retain cached decoded images',async()=>{
  const r=rig(),progress=[],first=r.cache.prepare('forest',p=>progress.push(p));
  const rejected=assert.rejects(first,/ยังไม่ได้สุ่มรางวัล/);
  const failed=r.images[0];failed.failed();await r.finish(r.images.slice(1));await rejected;
  assert.equal(r.cache.getStats().ready,Assets.files.forest.length-1);assert.equal(progress.at(-1).failed,1);
  const retry=r.cache.prepare('forest');assert.equal(r.images.length,Assets.files.forest.length);assert.equal(r.cache.get(Assets.files.forest[0]),failed);
  assert.equal(failed.requests,2);assert.ok(r.images.slice(1).every(image=>image.requests===1));
  await r.finish([failed]);await retry;assert.equal(r.cache.isReady('forest'),true);
});

test('decode errors and timeouts settle cleanly and a late callback cannot mark a failed image ready',async()=>{
  const r=rig(),src=Assets.files.forest[0],load=r.cache.load(src),rejected=assert.rejects(load,/decode/);
  r.images[0].loaded();await flush();r.images[0].badDecode();await rejected;assert.equal(r.timers.size,0);
  const retry=r.cache.load(src,true),timedOut=assert.rejects(retry,/timed out/);
  r.images[0].loaded();await flush();[...r.timers.values()].forEach(fn=>fn());await timedOut;
  r.images[0].decoded();await flush();assert.equal(r.cache.getStats().ready,0);
  const final=r.cache.load(src,true);await r.finish();await final;assert.equal(r.cache.getStats().ready,1);
});

test('destroying a renderer leaves shared image loading intact for another renderer',async()=>{
  const r=rig(),canvas={getContext:()=>({})};
  const first=Reveal.create(canvas,{environment:r.env,assets:r.cache}),second=Reveal.create(canvas,{environment:r.env,assets:r.cache});
  assert.equal(r.images.length,4);first.destroy();assert.ok(r.images.every(image=>typeof image.onload==='function'));
  await r.finish();assert.equal(second.getStats().imagesReady,true);second.destroy();assert.equal(r.cache.getStats().ready,4);
});
