'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const Forest=require('../forest-scene.js');
function rig({reduced=false,width=1280,height=800,capture=false}={}){
 const callbacks=new Map(),listeners=new Map(),mediaListeners=new Set(),images=[];let id=0,draws=0,seed=12345;
 const calls=[],stack=[];
 const gradient={addColorStop(x){assert.ok(x>=0&&x<=1)}};
 const ctx={globalAlpha:1,filter:'none',globalCompositeOperation:'source-over',createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,drawImage(image,...args){draws++;if(capture)calls.push({src:image.src,args,alpha:this.globalAlpha,filter:this.filter});args.forEach(n=>assert.ok(Number.isFinite(n)));if(args.length===8){const [sx,sy,sw,sh]=args;assert.ok(sx>=0&&sy>=0&&sx+sw<=image.naturalWidth&&sy+sh<=image.naturalHeight)}}};
 for(const name of ['setTransform','fillRect','save','restore','beginPath','closePath','clip','ellipse','arc','moveTo','lineTo','quadraticCurveTo','stroke','fill','translate','rotate','scale','clearRect'])ctx[name]=(...args)=>args.filter(x=>typeof x==='number').forEach(x=>assert.ok(Number.isFinite(x),name));
 ctx.save=()=>stack.push({alpha:ctx.globalAlpha,filter:ctx.filter,composite:ctx.globalCompositeOperation});ctx.restore=()=>{const state=stack.pop();assert.ok(state,'unbalanced canvas restore');ctx.globalAlpha=state.alpha;ctx.filter=state.filter;ctx.globalCompositeOperation=state.composite;};
 class FakeImage{constructor(){images.push(this)}set src(value){this._src=value;this.complete=true;const png=fs.readFileSync(path.join(__dirname,'..',value));this.naturalWidth=png.readUInt32BE(16);this.naturalHeight=png.readUInt32BE(20);queueMicrotask(()=>this.onload?.())}get src(){return this._src}}
 const media={matches:reduced,addEventListener(type,fn){mediaListeners.add(fn)},removeEventListener(type,fn){mediaListeners.delete(fn)}};
 const env={innerWidth:width,innerHeight:height,devicePixelRatio:2,Image:FakeImage,document:{hidden:false},matchMedia:()=>media,requestAnimationFrame(fn){callbacks.set(++id,fn);return id},cancelAnimationFrame(key){callbacks.delete(key)},addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn)},removeEventListener(type,fn){listeners.get(type)?.delete(fn)}};
 return {env,ctx,images,callbacks,listeners,calls,canvas:{getContext:()=>ctx},get draws(){return draws},random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296},frame(now){const queued=[...callbacks.values()];callbacks.clear();queued.forEach(fn=>fn(now))},event(type,data){listeners.get(type)?.forEach(fn=>fn(data));},motion(value){media.matches=value;mediaListeners.forEach(fn=>fn({matches:value}))},countListeners(){return [...listeners.values()].reduce((n,set)=>n+set.size,0)+mediaListeners.size}};
}
test('forest animals use different walk frames, rest and turn while remaining in the meadow',()=>{
 const r=rig(),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false}),seenFrames=new Set(),modes=new Set(),speciesFrames=new Map();
 for(let i=0;i<6000;i++){scene.paint(.05);for(const a of scene.getStats().actors){seenFrames.add(a.frame);if(!speciesFrames.has(a.species))speciesFrames.set(a.species,new Set());speciesFrames.get(a.species).add(a.frame);modes.add(a.mode);assert.ok(a.x>=0&&a.x<=1)}}
 assert.deepEqual([...speciesFrames.keys()],['deer','rabbit','squirrel']);for(const frames of speciesFrames.values())assert.equal(frames.size,12);
 const stats=scene.getStats();assert.equal(stats.animals,5);assert.equal(stats.fireflies,45);assert.equal(stats.loaded,true);assert.equal(seenFrames.size,12);assert.ok(modes.has('rest')&&modes.has('walk')&&modes.has('drink'));assert.ok(stats.actors.some(a=>a.turns>0));assert.equal(r.images.length,9);assert.ok(r.draws>10000);scene.destroy();
});

test('boulders and transparent foreground render over animals, while distant animals receive softer shading',()=>{
 const r=rig({capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false});r.calls.length=0;scene.paint(0);
 const animals=r.calls.map((call,index)=>({...call,index})).filter(call=>call.src.includes('animals'));
 assert.equal(animals.length,9);assert.ok(animals[0].alpha<animals.at(-1).alpha);assert.notEqual(animals[0].filter,animals.at(-1).filter);
 const rocks=r.calls.map((call,index)=>({...call,index})).filter(call=>call.src.includes('clearing')&&call.args.length===8&&call.args[2]===1672);
 assert.equal(rocks.length,2);assert.ok(rocks.every(rock=>rock.index>animals.at(-1).index));
 const front=r.calls.map((call,index)=>({...call,index})).filter(call=>call.src.includes('foreground'));
 assert.equal(front.length,2);assert.ok(front.every(call=>call.index>rocks.at(-1).index));
 const order=scene.getStats().renderOrder;assert.ok(order.indexOf('animal-0')<order.indexOf('animal-3'));assert.ok(order.indexOf('grass-0')<order.indexOf('animal-3'));
 assert.equal(r.ctx.filter,'none');assert.equal(r.ctx.globalAlpha,1);scene.destroy();
});

test('foreground parallax eases with the pointer and freezes when paused or reduced motion is enabled',()=>{
 const r=rig(),scene=Forest.create(r.canvas,{environment:r.env,random:r.random});r.frame(0);r.event('pointermove',{clientX:1280,clientY:800});r.frame(40);
 assert.ok(scene.getStats().parallax.x>0&&scene.getStats().parallax.x<1);
 scene.pause();const frozen=scene.getStats().parallax;r.event('pointermove',{clientX:0,clientY:0});r.frame(5000);assert.deepEqual(scene.getStats().parallax,frozen);
 r.motion(true);r.event('pointermove',{clientX:0,clientY:0});scene.paint(.05);assert.deepEqual(scene.getStats().parallax,frozen);
 scene.destroy();assert.equal(r.countListeners(),0);
});

test('sunset backdrop stays aligned with the meadow, water and foreground boulders',()=>{
 const r=rig({capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false}),sunset=new r.env.Image();sunset.src='assets/forest-sunset-v1.png';r.calls.length=0;scene.paint(0,{backdrop:sunset,dusk:1});
 const base=r.calls.find(call=>call.src.includes('clearing')&&call.args.length===4),dusk=r.calls.find(call=>call.src.includes('sunset')&&call.args.length===4);
 assert.deepEqual(dusk.args,base.args);
 assert.ok(r.calls.some(call=>call.src.includes('sunset')&&call.args.length===8&&call.args[3]===3));
 assert.equal(r.calls.filter(call=>call.src.includes('sunset')&&call.args.length===8&&call.args[2]===1672).length,2);
 assert.equal(r.ctx.globalAlpha,1);scene.destroy();
});

test('moonlit background, water and boulders share the same geometry and cool the foreground sprites',()=>{
 const r=rig({capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false});
 const sunset=new r.env.Image(),night=new r.env.Image();sunset.src='assets/forest-sunset-v1.png';night.src='assets/forest-night-v1.png';
 r.calls.length=0;scene.paint(0,{backdrop:sunset,dusk:1,nightBackdrop:night,moonlight:1,night:1,ritual:true});
 const base=r.calls.find(call=>call.src.includes('clearing')&&call.args.length===4),moonlit=r.calls.find(call=>call.src.includes('forest-night')&&call.args.length===4);
 assert.deepEqual(moonlit.args,base.args);assert.equal(moonlit.alpha,1);
 assert.ok(r.calls.some(call=>call.src.includes('forest-night')&&call.args.length===8&&call.args[3]===3));
 assert.equal(r.calls.filter(call=>call.src.includes('forest-night')&&call.args.length===8&&call.args[2]===1672).length,2);
 assert.ok(r.calls.filter(call=>call.src.includes('foreground')).every(call=>call.filter.includes('brightness(0.6)')));
 assert.equal(r.ctx.globalAlpha,1);assert.equal(r.ctx.filter,'none');scene.destroy();
});

test('night settles every animal into a sleeping pose, freezes travel and resumes normal movement in daylight',()=>{
 const r=rig({capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false});scene.paint(.05);const positions=scene.getStats().actors.map(a=>[a.x,a.y]);
 scene.paint(.05,{night:.3});assert.ok(scene.getStats().postures.some(p=>p.posture==='settling'));
 r.calls.length=0;for(let i=0;i<100;i++)scene.paint(.05,{night:1,ritual:true});
 assert.deepEqual(scene.getStats().actors.map(a=>[a.x,a.y]),positions);assert.ok(scene.getStats().postures.every(p=>p.posture==='sleep'));
 assert.ok(r.calls.some(call=>call.src.includes('forest-sleep')));assert.ok(!r.calls.some(call=>call.src.includes('forest-animals')||call.src.includes('forest-drinking')));
 for(let i=0;i<20;i++)scene.paint(.05,{night:0});assert.ok(scene.getStats().postures.every(p=>p.posture==='awake'));assert.notDeepEqual(scene.getStats().actors.map(a=>[a.x,a.y]),positions);scene.destroy();
});

test('reveal layer hooks place distant lights behind wildlife and midground bats behind foreground foliage',()=>{
 const r=rig({capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false});r.calls.length=0;
 scene.paint(0,{night:1,ritual:true,emissions:[{x:600,y:750,width:40,height:8}],layers:{far:()=>r.calls.push({src:'far-pass'}),mid:()=>r.calls.push({src:'mid-pass'})}});
 const far=r.calls.findIndex(call=>call.src==='far-pass'),mid=r.calls.findIndex(call=>call.src==='mid-pass'),firstAnimal=r.calls.findIndex(call=>call.src.includes('forest-sleep')),foreground=r.calls.findIndex(call=>call.src.includes('foreground'));
 assert.ok(far<firstAnimal&&firstAnimal<mid&&mid<foreground);assert.ok(scene.getStats().renderOrder.includes('emission-grass-0'));scene.destroy();
});

test('ecological encounters use original tree trunks and keep a layered hiding bush',()=>{
 const r=rig({capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false,encounterDelay:.1});
 for(let i=0;i<150;i++)scene.paint(.05);assert.equal(scene.getStats().ecosystem.active,true);
 r.calls.length=0;scene.paint(.05);
 assert.ok(r.calls.some(call=>call.src.includes('forest-ecosystem')&&call.args[1]<627));
 const order=scene.getStats().renderOrder;
 assert.ok(!order.includes('refuge-tree')&&!order.includes('refuge-canopy'));assert.ok(order.includes('refuge-bush'));
 assert.ok(!r.calls.some(call=>call.src.includes('forest-ecosystem')&&call.args[0]===968&&call.args[1]===636));
 assert.equal(scene.getStats().ecosystem.refuges.tree.existing,true);
 const frozen=scene.getStats().ecosystem;scene.paint(0);assert.deepEqual(scene.getStats().ecosystem,frozen);
 scene.paint(.05,{ritual:true,night:1});assert.equal(scene.getStats().ecosystem.active,false);assert.ok(scene.getStats().postures.every(p=>p.posture==='sleep'));
 scene.destroy();assert.equal(r.countListeners(),0);
});

test('missing encounter art and reduced motion prevent new chases without stopping the ordinary meadow',()=>{
 const r=rig(),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false,encounterDelay:.1});
 const art=r.images.find(image=>image.src.includes('forest-ecosystem'));art.complete=false;
 for(let i=0;i<200;i++)scene.paint(.05);assert.equal(scene.getStats().ecosystem.encounters,0);assert.ok(scene.getStats().time>0);
 art.complete=true;for(let i=0;i<100;i++)scene.paint(.05);assert.ok(scene.getStats().ecosystem.encounters>0);
 r.motion(true);assert.equal(scene.getStats().ecosystem.active,false);const encounters=scene.getStats().ecosystem.encounters;
 for(let i=0;i<200;i++)scene.paint(.05);assert.equal(scene.getStats().ecosystem.encounters,encounters);scene.destroy();
});

test('atmosphere separates distant animals from the foreground and the hunting leap stays behind its bush',()=>{
 const r=rig({capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false,encounterDelay:.1});
 scene.paint(0);let order=scene.getStats().renderOrder;
 for(let i=0;i<4;i++)assert.ok(order.indexOf(`distant-animal-${i}`)<order.indexOf('meadow-haze'));
 assert.ok(order.indexOf('meadow-haze')<order.indexOf('animal-0'));
 const seen=new Set();let leap=false,carry=false;
 for(let i=0;i<500;i++){
   r.calls.length=0;scene.paint(.05);const s=scene.getStats().ecosystem;order=scene.getStats().renderOrder;
   r.calls.filter(call=>call.src.includes('fox-hunt')).forEach(call=>seen.add(`${call.args[0]},${call.args[1]}`));
   if(s.phase==='pounce'){leap=true;assert.ok(order.indexOf('fox')<order.indexOf('refuge-bush'));}
   carry ||= s.fox.carrying;
 }
 assert.equal(seen.size,8);assert.equal(leap,true);assert.equal(carry,true);assert.equal(r.ctx.globalAlpha,1);assert.equal(r.ctx.filter,'none');scene.destroy();
});

test('manual hunts render all fifteen escape poses, notify controls, and respect pause, night and readiness',()=>{
 const r=rig({capture:true});let notifications=0;
 const scene=Forest.create(r.canvas,{environment:r.env,random:r.random,onHuntChange(){notifications++;}});
 assert.equal(scene.startHunt(),true);assert.equal(scene.startHunt(),false);
 const seen=new Set();
 for(let i=0;i<480;i++){r.calls.length=0;scene.paint(.05);r.calls.filter(call=>call.src.includes('forest-flee')).forEach(call=>seen.add(`${call.args[0]},${call.args[1]}`));}
 assert.equal(seen.size,15);assert.equal(scene.getStats().ecosystem.active,false);assert.ok(notifications>2);
 scene.pause();assert.equal(scene.startHunt(),false);scene.start();scene.paint(0,{night:1,ritual:true});assert.equal(scene.startHunt(),false);
 scene.paint(0);const art=r.images.find(image=>image.src.includes('forest-flee'));art.complete=false;assert.equal(scene.startHunt(),false);
 art.complete=true;assert.equal(scene.startHunt(),true);assert.equal(scene.endHunt(),true);
 for(let i=0;i<300;i++)scene.paint(.05);assert.equal(scene.getStats().ecosystem.active,false);
 scene.destroy();assert.equal(scene.startHunt(),false);
});

test('animation speed changes do not shorten the ten minute hunt timer',()=>{
 const r=rig(),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,autoStart:false});
 scene.setSpeed(1.5);for(let i=0;i<200;i++)scene.paint(.05);
 assert.ok(Math.abs(scene.getStats().ecosystem.cooldown-590)<.001);
 scene.setSpeed(.5);for(let i=0;i<200;i++)scene.paint(.05);
 assert.ok(Math.abs(scene.getStats().ecosystem.cooldown-580)<.001);
 const before=scene.getStats().ecosystem.cooldown;scene.paint(0);assert.equal(scene.getStats().ecosystem.cooldown,before);scene.destroy();
});

test('rear wildlife, pond water and near wildlife render in separate passes throughout a hunt',()=>{
 const r=rig({width:1920,height:800,capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,encounterDelay:.1});
 for(let i=0;i<500;i++){
   r.calls.length=0;scene.paint(.05);const order=scene.getStats().renderOrder,water=order.indexOf('pond-water'),haze=order.indexOf('meadow-haze');
   assert.ok(water>=0&&haze>water);
   for(let a=0;a<4;a++)assert.ok(order.indexOf(`distant-animal-${a}`)<water);
   for(let a=0;a<5;a++)assert.ok(order.indexOf(`animal-${a}`)>haze);
   assert.ok(r.calls.some(call=>call.src.includes('clearing')&&call.args.length===8&&call.args[2]===380&&call.args[3]===3));
 }
 assert.equal(r.ctx.globalAlpha,1);assert.equal(r.ctx.filter,'none');scene.destroy();
});

test('day starts normally, night uses only the original still sleeping pose, and daylight resumes movement',()=>{
 const r=rig({width:1920,height:1080,capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random});
 assert.equal(scene.getStats().night,false);assert.equal(scene.getStats().stars,0);scene.setNight(true);
 const poses=new Set();let transitioning=false;
 for(let i=0;i<320;i++){
   r.calls.length=0;scene.paint(.05);const s=scene.getStats();transitioning ||= s.nightBlend>0&&s.nightBlend<1;
   r.calls.filter(call=>call.src.includes('forest-sleep')).forEach(call=>poses.add(`${call.src},${call.args[0]},${call.args[1]}`));
   for(const a of s.actors)assert.ok(require('../forest-habitat.js').feetAreDry(a.feet));
 }
 const night=scene.getStats();assert.equal(transitioning,true);assert.equal(night.stars,22);assert.equal(night.huntReady,false);
 assert.ok(night.postures.every(a=>a.posture==='sleep'));assert.equal(poses.size,3);
 const frozen=night.actors.map(a=>[a.x,a.y]);for(let i=0;i<60;i++)scene.paint(.05);assert.deepEqual(scene.getStats().actors.map(a=>[a.x,a.y]),frozen);
 scene.setNight(false);for(let i=0;i<100;i++)scene.paint(.05);assert.equal(scene.getStats().stars,0);assert.equal(scene.getStats().nightBlend,0);
 assert.ok(scene.getStats().postures.every(a=>a.posture==='awake'));assert.equal(scene.getStats().huntReady,true);scene.destroy();
});

test('night remains still with reduced motion',()=>{
 const r=rig({reduced:true,capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random});
 scene.setNight(true);const before=scene.getStats();for(let i=0;i<100;i++)scene.paint(.05);
 assert.equal(scene.getStats().time,before.time);assert.equal(scene.getStats().nightBlend,1);assert.equal(r.callbacks.size,0);assert.ok(scene.getStats().postures.every(a=>a.posture==='sleep'));
 scene.setNight(false);assert.equal(scene.getStats().nightBlend,0);scene.destroy();
});

test('sleeping animals stay fully opaque in one fixed pose while the night scenery keeps moving',()=>{
 const r=rig({capture:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random,night:true});
 let bodyScale,sleeping=[];const scale=r.ctx.scale,draw=r.ctx.drawImage;
 r.ctx.scale=(...values)=>{bodyScale=values;scale(...values);};
 r.ctx.drawImage=(image,...args)=>{if(image.src.includes('forest-sleep'))sleeping.push({src:image.src,args,alpha:r.ctx.globalAlpha,scale:bodyScale});draw.call(r.ctx,image,...args);};
 scene.paint(0);const still=structuredClone(sleeping);assert.equal(still.length,9);
 assert.ok(still.every(body=>body.alpha===1&&body.scale[1]===1));
 for(let i=0;i<240;i++){sleeping=[];scene.paint(.05);assert.deepEqual(sleeping,still);}
 assert.ok(scene.getStats().time>10);assert.ok(scene.getStats().stars>0);
 assert.equal(r.images.some(image=>image.src.includes('sleep-extra')),false);scene.destroy();
});

test('a night switch moves a drinking animal onto dry walking footing before it falls asleep',()=>{
 const r=rig(),scene=Forest.create(r.canvas,{environment:r.env,random:r.random});let drinking=false;
 for(let i=0;i<2000;i++){scene.paint(.05);if(scene.getStats().actors.some(a=>a.mode==='drink')){drinking=true;break;}}
 assert.equal(drinking,true);scene.setNight(true);for(let i=0;i<70;i++)scene.paint(.05);
 assert.ok(scene.getStats().actors.every(a=>a.mode!=='drink'&&require('../forest-habitat.js').feetAreDry(a.feet)));
 assert.ok(scene.getStats().postures.every(a=>a.posture==='sleep'));scene.destroy();
});
test('pausing and resuming the forest freezes actors without a time jump',()=>{
 const r=rig(),scene=Forest.create(r.canvas,{environment:r.env,random:r.random});r.frame(0);r.frame(40);scene.pause();const time=scene.getStats().time;r.frame(100000);assert.equal(scene.getStats().time,time);assert.equal(r.callbacks.size,0);scene.start();r.frame(100000);assert.equal(scene.getStats().time,time);r.frame(100040);assert.ok(scene.getStats().time-time<.1);scene.destroy();
});
test('reduced motion renders the forest as a still scene and respects a manual pause',()=>{
 const r=rig({reduced:true}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random});scene.paint(.05);assert.equal(scene.getStats().time,0);assert.equal(r.callbacks.size,0);r.motion(false);assert.equal(scene.getStats().running,true);scene.pause();r.motion(true);r.motion(false);assert.equal(scene.getStats().running,false);scene.destroy();
});
test('mobile uses fewer lights and destruction removes callbacks and image handlers',()=>{
 const r=rig({width:390,height:844}),scene=Forest.create(r.canvas,{environment:r.env,random:r.random});assert.equal(scene.getStats().fireflies,24);assert.ok(r.countListeners()>0);scene.destroy();assert.equal(r.countListeners(),0);assert.equal(r.callbacks.size,0);assert.ok(r.images.every(image=>image.onload===null&&image.onerror===null));
});
test('forest reveal completes once, including its fog, and cleans up the renderer',()=>{
 const r=rig();let callback,revealed=false,reveals=0;
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{style:{},getContext:()=>r.ctx});return nodes.get(id)};
 const source=fs.readFileSync(path.join(__dirname,'../script.js'),'utf8');const code=source.slice(source.indexOf('  function animateForest('),source.indexOf('  // One continuous canvas journey:')).trim();
 const context={$,window:{ForestScene:{create:(canvas,options)=>Forest.create(canvas,{...options,environment:r.env,random:r.random})}},performance:{now:()=>1000},matchMedia:()=>({matches:false}),requestAnimationFrame(fn){callback=fn;return 1},cancelAnimationFrame(){},Math};
 const animate=vm.runInNewContext('('+code+')',context);const stop=animate('#70d9da',()=>revealed,()=>{revealed=true;reveals++});
 for(const now of [1000,7000,13000,19000,24000,27000])callback(now);assert.equal(reveals,1);assert.equal(nodes.get('flightProgress').style.width,'100%');stop();assert.equal(r.countListeners(),0);
});

function flightRig(reduced=false,initialNight=false){
 const r=rig({reduced,capture:true}),callbacks=new Map(),effects=[],nodes=new Map();let id=0,revealed=false,reveals=0;
 const $=key=>{if(!nodes.has(key))nodes.set(key,{style:{},getContext:()=>r.ctx});return nodes.get(key)};
 const source=fs.readFileSync(path.join(__dirname,'../script.js'),'utf8'),code=source.slice(source.indexOf('  function animateForest('),source.indexOf('  // One continuous canvas journey:')).trim();
 const context={$,window:{ForestScene:{create:(canvas,options)=>Forest.create(canvas,{...options,environment:r.env,random:r.random})},
  ForestReveal:{create:(canvas,options)=>{const effect=require('../forest-reveal.js').create(canvas,{...options,environment:r.env,random:r.random});effects.push(effect);return effect;}},
  ForestBirds:{create:(canvas,options)=>{const effect=require('../forest-birds.js').create(canvas,{...options,environment:r.env,random:r.random});effects.push(effect);return effect;}}},
  performance:{now:()=>1000},matchMedia:()=>({matches:reduced}),requestAnimationFrame(fn){callbacks.set(++id,fn);return id},cancelAnimationFrame(key){callbacks.delete(key)},Math};
 const reveal=()=>{if(!revealed){revealed=true;reveals++;}};
 const stop=vm.runInNewContext('('+code+')',context)('#eab308',()=>revealed,reveal,initialNight);
 return {r,$,effects,callbacks,stop,skip:reveal,get reveals(){return reveals;},tick(now){const queued=[...callbacks.values()];callbacks.clear();queued.forEach(fn=>fn(now));}};
}
test('night ceremony holds the result through the bat chase, then reveals once',()=>{
 const f=flightRig(false,true);
 for(const now of [1000,7000,13000,19000,23000,23999])f.tick(now);
 assert.equal(f.reveals,0);assert.equal(f.$('flightPhase').textContent,'LUCK COMES INTO VIEW');assert.equal(f.effects[0].getStats().phase,4);
 f.tick(24000);f.tick(27000);assert.equal(f.reveals,1);assert.equal(f.$('flightProgress').style.width,'100%');
 assert.equal(f.r.ctx.globalCompositeOperation,'source-over');f.stop();f.stop();assert.equal(f.callbacks.size,0);assert.equal(f.r.countListeners(),0);assert.equal(f.effects[0].getStats().disposed,true);
});
test('skipping during the swarm keeps the chosen result and never starts a late chase',()=>{
 const f=flightRig(false,true);f.tick(17000);f.skip();f.tick(17050);
 assert.equal(f.reveals,1);assert.equal(f.effects[0].getStats().phase,5);assert.equal(f.$('flightProgress').style.width,'100%');
 f.tick(27000);assert.equal(f.reveals,1);assert.equal(f.effects[0].getStats().frames.length,0);f.stop();assert.equal(f.callbacks.size,0);assert.equal(f.r.countListeners(),0);
});
test('reduced motion reveals immediately without a firefly ceremony or animation loop',()=>{
 const f=flightRig(true);assert.equal(f.reveals,1);assert.equal(f.effects.length,0);assert.equal(f.callbacks.size,0);f.stop();assert.equal(f.r.countListeners(),0);
});

test('a ceremony begun at night keeps its moonlit backdrop and stars from its first frame',()=>{
 const f=flightRig(false,true);f.tick(1000);
 assert.equal(f.$('flightPhase').textContent,'MOONLIGHT OVER THE CLEARING');assert.equal(f.effects[0].getStats().sky.moonlight,1);
 assert.ok(f.r.calls.some(call=>call.src.includes('forest-night')&&call.args.length===4&&call.alpha===1));
 f.tick(24000);assert.equal(f.reveals,1);f.stop();assert.equal(f.r.countListeners(),0);
});

test('day draws use only birds above the pond, keep daylight, and reveal after the flock has gone',()=>{
 const f=flightRig();f.tick(1000);assert.equal(f.$('flightPhase').textContent,'BIRDS OVER THE CLEARING');
 for(const now of [4000,7000,10000,14000,18000,22000,23999])f.tick(now);
 assert.equal(f.effects.length,1);assert.equal(f.effects[0].getStats().mode,'day');assert.equal(f.effects[0].getStats().bats,0);assert.equal(f.reveals,0);
 assert.ok(f.r.calls.some(call=>call.src.includes('forest-birds')));
 assert.ok(!f.r.calls.some(call=>call.src.includes('forest-night')||call.src.includes('forest-sunset')||call.src.includes('forest-bats')));
 f.tick(24000);assert.equal(f.reveals,1);assert.equal(f.effects[0].getStats().frames.length,0);f.stop();assert.equal(f.r.countListeners(),0);
});

test('skipping the daytime flock reveals once and prevents birds from starting later',()=>{
 const f=flightRig();f.tick(5000);f.skip();f.tick(5050);f.tick(14000);
 assert.equal(f.reveals,1);assert.equal(f.effects[0].getStats().phase,5);assert.equal(f.effects[0].getStats().frames.length,0);f.stop();
});
