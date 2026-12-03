'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Reveal=require('../forest-reveal.js');
function rig(width=1280,height=800){
  const styles=[],stack=[],images=[],spriteFrames=new Set();let draws=0,arcs=0;
  const gradient={addColorStop(offset,color){assert.ok(offset>=0&&offset<=1);styles.push(color);}};
  const ctx={globalCompositeOperation:'source-over',globalAlpha:1,createLinearGradient:()=>gradient,createRadialGradient(...values){values.forEach(n=>assert.ok(Number.isFinite(n)));assert.ok(values[2]>=0&&values[5]>0);return gradient;},
    save(){stack.push({composite:this.globalCompositeOperation,alpha:this.globalAlpha});},restore(){const item=stack.pop();assert.ok(item);this.globalCompositeOperation=item.composite;this.globalAlpha=item.alpha;}};
  for(const name of ['fillRect','beginPath','closePath','clip','moveTo','lineTo','arc','ellipse','stroke','fill','translate','rotate','scale','quadraticCurveTo'])ctx[name]=(...values)=>{values.forEach(n=>assert.ok(Number.isFinite(n),name));draws++;if(name==='arc')arcs++;};
  ctx.drawImage=(image,...values)=>{values.forEach(n=>assert.ok(Number.isFinite(n)));draws++;if(values.length===8){const [x,y,w,h]=values;assert.ok(x>=0&&y>=0&&x+w<=image.naturalWidth&&y+h<=image.naturalHeight);spriteFrames.add(image.src+','+x+','+y);}};
  class FakeImage{constructor(){images.push(this)}set src(value){this._src=value;const png=fs.readFileSync(path.join(__dirname,'..',value));this.complete=true;this.naturalWidth=png.readUInt32BE(16);this.naturalHeight=png.readUInt32BE(20);}get src(){return this._src;}}
  Object.defineProperty(ctx,'fillStyle',{set(value){if(typeof value==='string')styles.push(value);}});Object.defineProperty(ctx,'strokeStyle',{set(value){styles.push(value);}});
  return {ctx,styles,images,spriteFrames,environment:{innerWidth:width,innerHeight:height,Image:FakeImage},canvas:{getContext:()=>ctx},get draws(){return draws;},get arcs(){return arcs;},stack};
}
test('sunset, rising swarm, full-screen veil and bat chase finish before the slower result reveal',()=>{
  const phases=new Set();
  for(let t=0;t<=Reveal.duration;t+=.025){const state=Reveal.sample(t);phases.add(state.phase);for(const key of ['sunset','night','moonlight','rise','cover','chase','fog','progress'])assert.ok(state[key]>=0&&state[key]<=1);if(t<Reveal.revealAt)assert.equal(state.reveal,false);}
  assert.equal(phases.size,5);assert.ok(Reveal.revealAt>=20&&Reveal.revealAt<=25);assert.ok(Reveal.sample(16).cover>.9);assert.equal(Reveal.sample(6).rise,0);assert.equal(Reveal.sample(12).night,1);assert.equal(Reveal.sample(Reveal.revealAt).cover,0);assert.equal(Reveal.sample(Reveal.revealAt).chase,1);assert.equal(Reveal.sample(Reveal.revealAt).reveal,true);assert.equal(Reveal.sample(NaN).progress,0);
});
test('sunset, swarm, all six bat frames and afterglow draw finite geometry and release image handlers',()=>{
  const r=rig(),effect=Reveal.create(r.canvas,{environment:r.environment,color:'#eab308',random:()=>.37});
  for(const time of [0,.8,2.5,4,6,9,12,14,17,20,22.8])effect.paint(time);
  for(let time=12.5;time<22.6;time+=.05)effect.paint(time);
  assert.equal(r.spriteFrames.size,6);assert.equal(effect.getStats().imagesReady,true);
  effect.paint(23.1,{revealed:true,age:.1});effect.paint(25,{revealed:true,age:2});
  assert.ok(r.draws>1000);assert.ok(r.styles.some(style=>style.includes('234,179,8')));assert.equal(r.stack.length,0);assert.equal(r.ctx.globalCompositeOperation,'source-over');assert.equal(r.ctx.globalAlpha,1);
  const arcs=r.arcs;effect.paint(27,{revealed:true,age:4});assert.equal(r.arcs-arcs,effect.getStats().sky.stars);const before=r.draws;effect.destroy();effect.paint(4);assert.equal(r.draws,before);assert.equal(effect.getStats().disposed,true);assert.ok(r.images.every(image=>image.onerror===null&&image.onload===null));
});
test('fireflies rise across the screen and flee left-to-right ahead of the bat flock',()=>{
  const p={u:.1,v:.3,delay:.2,depth:.6,phase:0},right={...p,u:.9};
  const origin=Reveal.groundOrigin(p,1280,800),initial=Reveal.motePosition(p,0,1280,800);assert.equal(initial.x,origin.x);assert.equal(initial.y,origin.y);assert.ok(initial.y<800&&initial.y>400);
  assert.ok(Reveal.motePosition({...p,v:.95},7.5,1280,800).y<origin.y);
  for(const u of [.1,.5,.9])for(const v of [.1,.5,.9]){const q=Reveal.motePosition({...p,u,v},16,1280,800);assert.ok(q.x>0&&q.x<1280&&q.y>0&&q.y<800);assert.equal(q.flee,0);}
  assert.ok(Reveal.motePosition(p,19.7,1280,800).flee>Reveal.motePosition(right,19.7,1280,800).flee);
  const gone=Reveal.motePosition(right,Reveal.revealAt,1280,800);assert.equal(gone.flee,1);assert.ok(gone.x>1280&&gone.y<0);
});
test('mobile caps flock and swarm sizes; skipping never starts a late bat chase',()=>{
  const small=rig(390,844),mobile=Reveal.create(small.canvas,{environment:small.environment,color:'invalid'}),large=rig(),desktop=Reveal.create(large.canvas,{environment:large.environment});
  assert.ok(mobile.getStats().particles<desktop.getStats().particles);assert.ok(mobile.getStats().bats<desktop.getStats().bats);assert.equal(mobile.getStats().color,'#d8b65d');
  mobile.paint(.2,{revealed:true,age:0});assert.equal(mobile.getStats().phase,5);assert.equal(mobile.getStats().frames.length,0);assert.ok(!small.styles.some(style=>style.startsWith('rgba(24,42,24,')));
  mobile.paint(23.1,{revealed:true,age:22.9});assert.equal(mobile.getStats().frames.length,0);
  desktop.paint(22.9,{revealed:true,age:0});desktop.paint(23.3,{revealed:true,age:.4});assert.equal(desktop.getStats().frames.length,0);
  mobile.destroy();desktop.destroy();
});
test('bat chase has a six-pose fallback if sprite loading is unavailable',()=>{
  const r=rig();delete r.environment.Image;const effect=Reveal.create(r.canvas,{environment:r.environment});const frames=new Set();
  for(let t=12.5;t<14;t+=.05){effect.paint(t);effect.getStats().frames.forEach(frame=>frames.add(frame));}
  assert.equal(frames.size,6);assert.equal(effect.getStats().imagesReady,false);effect.destroy();
});

test('firefly emission roots remain on visible dry grass across desktop, mobile and wide viewports',()=>{
  const H=require('../forest-habitat.js');
  for(const [width,height] of [[1280,800],[390,844],[2560,1080]])for(const u of [.02,.5,.98])for(const depth of [0,.5,1]){
    const origin=Reveal.groundOrigin({u,depth,ground:.3},width,height);
    assert.ok(origin.x>=0&&origin.x<=width&&origin.y>=0&&origin.y<=height);assert.ok(origin.worldY>=615);assert.ok(origin.worldX>H.waterRight(origin.worldY));
  }
});

test('layered reveal draws far and mid passes separately and reserves foreground bats for the near pass',()=>{
  const r=rig(),effect=Reveal.create(r.canvas,{environment:r.environment,random:()=>.37});
  effect.paintLayer('far',13);assert.ok(r.spriteFrames.size>0);
  r.spriteFrames.clear();effect.paintLayer('far',16.5);assert.equal(r.spriteFrames.size,0);
  effect.paintLayer('mid',16.5);assert.ok(r.spriteFrames.size>0);effect.paint(16.5,{layered:true});assert.deepEqual(effect.getStats().passes,['far','mid','near']);
  r.spriteFrames.clear();effect.paintLayer('far',22);effect.paintLayer('mid',22);assert.equal(r.spriteFrames.size,0);
  effect.paint(22,{layered:true});assert.ok(r.spriteFrames.size>0);
  assert.equal(r.stack.length,0);effect.destroy();
});

test('bats emerge at dusk, circle the pond and approach the viewer without jumps at flight transitions',()=>{
  const H=require('../forest-habitat.js'),p={delay:0,lane:.4,depth:.6,phase:.7};
  for(const [width,height] of [[1280,800],[390,844],[2560,1080]]){
    assert.equal(Reveal.batPosition(p,11.9,width,height),null);
    const far=Reveal.batPosition(p,13,width,height),mid=Reveal.batPosition(p,16,width,height),near=Reveal.batPosition(p,21,width,height);
    assert.equal(far.layer,'far');assert.equal(mid.layer,'mid');assert.equal(near.layer,'near');assert.ok(far.size<mid.size&&mid.size<near.size);
    const view=H.cover(width,height),worldX=(mid.x-view.x)/view.scale,worldY=(mid.y-view.y)/view.scale;
    assert.ok(worldX>=156&&worldX<=284);assert.ok(worldY>=543&&worldY<=577);
    for(const transition of [15,18]){
      const before=Reveal.batPosition(p,transition-.00001,width,height),after=Reveal.batPosition(p,transition,width,height);
      assert.ok(Math.hypot(after.x-before.x,after.y-before.y)<.05);
    }
    for(let t=12;t<=22.3;t+=.025){const q=Reveal.batPosition(p,t,width,height);assert.ok(q);for(const key of ['x','y','size','alpha','rotation'])assert.ok(Number.isFinite(q[key]));assert.ok(q.frame>=0&&q.frame<6);assert.ok(q.alpha>=0&&q.alpha<=1);}
    assert.equal(Reveal.batPosition(p,24,width,height),null);
  }
});

test('bat turns preserve velocity, face the flight direction and use independent wing beats',()=>{
  const phases=new Set(),banks=new Set();
  for(const clockwise of [true,false]){
    const p={delay:0,lane:.4,depth:.6,phase:.7,clockwise,orbitRate:1.8,radius:1,arrival:.12,departure:-.15,flutter:.3,wingRate:12.4};
    let previous;
    for(let t=12.1;t<22.2;t+=1/120){
      const q=Reveal.batPosition(p,t,1280,800),a=Reveal.batPosition(p,t-.001,1280,800),b=Reveal.batPosition(p,t+.001,1280,800);
      assert.equal(Math.sign(q.scaleX),Math.sign(b.x-a.x));assert.ok(Math.abs(q.scaleX)<=1&&q.scaleY>=.9&&q.scaleY<=1);
      assert.ok(Math.abs(q.rotation)<.8);if(previous)assert.ok(Math.abs(q.rotation-previous.rotation)<.2);previous=q;banks.add(Math.round(q.rotation*10));
    }
    const velocity=t=>{const a=Reveal.batPosition(p,t-.00001,1280,800),b=Reveal.batPosition(p,t+.00001,1280,800);return {x:(b.x-a.x)/.00002,y:(b.y-a.y)/.00002};};
    for(const join of [15.12,17.85]){const a=velocity(join-.0001),b=velocity(join+.0001);assert.ok(Math.hypot(b.x-a.x,b.y-a.y)<.1);}
    for(const wingRate of [10,11.3,12.7,14])for(const phase of [.1,1.3,2.8])phases.add(Reveal.batPosition({...p,wingRate,phase},16.1,1280,800).frame);
  }
  assert.ok(phases.size>=3);assert.ok(banks.size>5);
});

test('rendered banking eases through tight turns without synchronizing the flock',()=>{
  const r=rig();let seed=73;const random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  const effect=Reveal.create(r.canvas,{environment:r.environment,random});let angles=[],previous=null,maxChange=0,distinctBanks=0;
  r.ctx.rotate=angle=>angles.push(angle);
  for(let t=14;t<21.5;t+=1/60){
    angles=[];effect.paint(t);assert.equal(angles.length,22);distinctBanks=Math.max(distinctBanks,new Set(angles.map(angle=>angle.toFixed(2))).size);
    if(previous)angles.forEach((angle,i)=>{maxChange=Math.max(maxChange,Math.abs(angle-previous[i]));});previous=angles;
  }
  assert.ok(maxChange<.15);assert.ok(distinctBanks>8);effect.destroy();
});

test('sunset fades into moonlight before bats emerge, with persistent sky stars after the result',()=>{
  assert.equal(Reveal.sample(6).moonlight,0);assert.ok(Reveal.sample(9).moonlight>0&&Reveal.sample(9).moonlight<1);assert.equal(Reveal.sample(12).moonlight,1);
  const r=rig(),effect=Reveal.create(r.canvas,{environment:r.environment});
  assert.equal(effect.nightBackdrop.src,'assets/forest-night-v1.png');
  assert.equal(effect.nightBackdrop.naturalWidth,effect.backdrop.naturalWidth);assert.equal(effect.nightBackdrop.naturalHeight,effect.backdrop.naturalHeight);
  effect.paint(5);assert.equal(effect.getStats().sky.stars,0);
  effect.paintLayer('far',18);assert.equal(effect.getStats().sky.moonlight,1);assert.equal(effect.getStats().sky.stars,22);
  effect.paint(27,{revealed:true,age:4});assert.equal(effect.getStats().sky.moonlight,1);assert.equal(effect.getStats().sky.stars,22);
  r.environment.innerWidth=390;r.environment.innerHeight=844;
  effect.paintLayer('far',18);assert.ok(effect.getStats().sky.stars>0&&effect.getStats().sky.stars<22);
  assert.equal(r.stack.length,0);assert.equal(r.ctx.globalCompositeOperation,'source-over');effect.destroy();
});
