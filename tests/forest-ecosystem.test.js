'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const H=require('../forest-habitat.js'),E=require('../forest-ecosystem.js');
function random(){let seed=73;return()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);}
function wet(x,y){let inside=false;for(let i=0,j=H.water.length-1;i<H.water.length;j=i++){
  const a=H.water[i],b=H.water[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
}return inside;}
function dryFeet(feet){for(const y of [feet.y-feet.depth,feet.y,feet.y+feet.depth])for(let i=0;i<=8;i++)assert.equal(wet(feet.left+(feet.right-feet.left)*i/8,y),false);}
function rig(width=1280,height=800){const rand=random(),habitat=H.create(width,height,{random:rand}),ecosystem=E.create(habitat,{random:rand,initialDelay:1});
  return {habitat,ecosystem,step(dt=.05){ecosystem.update(dt);habitat.update(dt);}};
}

test('fox encounters have an escape, search, retreat and recovery while every animal stays on dry ground',()=>{
  for(const [width,height] of [[1280,800],[1920,1080],[390,844],[2560,1080]]){
    const r=rig(width,height),phases=new Set();let hiddenRabbit=false,climbing=false,calmSteps=0;
    for(let step=0;step<12000;step++){
      r.step();const stats=r.ecosystem.getStats();phases.add(stats.phase);if(!stats.active)calmSteps++;
      for(const actor of r.habitat.actors){dryFeet(r.habitat.feet(actor));assert.ok(Number.isFinite(actor.x)&&Number.isFinite(actor.y));
        if(actor.type===1&&actor.reaction?.alpha===0)hiddenRabbit=true;if(actor.type===2&&actor.reaction?.lift>20)climbing=true;}
      if(stats.fox.alpha>0)dryFeet({left:stats.fox.x-stats.fox.height*.65,right:stats.fox.x+stats.fox.height*.65,y:stats.fox.y,depth:2});
      if(stats.phase==='chase'){const rabbit=stats.reactions.find(a=>a?.type===1);assert.ok(rabbit.x-stats.fox.x>=114.9);}
    }
    assert.deepEqual([...phases].sort(),['calm','enter','sniff','chase','search','retreat','recover'].sort());
    assert.equal(hiddenRabbit,true);assert.equal(climbing,true);assert.ok(r.ecosystem.getStats().encounters>=2);assert.ok(calmSteps>6000);
    assert.equal(r.habitat.actors.length,5);assert.equal(r.habitat.getStats().blockedSteps,0);
    if(r.habitat.getStats().pondVisible)assert.ok(r.habitat.actors.some(a=>a.drinks>0));
  }
});

test('zero time freezes an encounter; disabling it releases animals and resumes their routines',()=>{
  const r=rig();for(let i=0;i<150;i++)r.step();assert.equal(r.ecosystem.getStats().active,true);
  const before=r.ecosystem.getStats();r.ecosystem.update(0);assert.deepEqual(r.ecosystem.getStats(),before);
  r.ecosystem.update(.05,false);assert.equal(r.ecosystem.getStats().active,false);assert.equal(r.ecosystem.fox.alpha,0);assert.ok(r.habitat.actors.every(a=>!a.reaction));
  const encounters=r.ecosystem.getStats().encounters;for(let i=0;i<2000;i++){r.ecosystem.update(.05,false);r.habitat.update(.05);}
  assert.equal(r.ecosystem.getStats().encounters,encounters);assert.ok(r.habitat.actors.some(a=>a.drinks>0));
});

test('resize cancels the current encounter and keeps shelters inside the new view; shallow crops stay calm',()=>{
  const r=rig();for(let i=0;i<150;i++)r.step();r.habitat.resize(390,844);r.ecosystem.resize();
  assert.equal(r.ecosystem.getStats().active,false);assert.ok(r.habitat.actors.every(a=>!a.reaction));
  const view=r.habitat.view;for(const shelter of Object.values(r.ecosystem.getStats().refuges)){assert.ok(shelter.x>view.left&&shelter.x<view.right);assert.ok(shelter.y<view.bottom);}
  for(let i=0;i<2000;i++){r.step();r.habitat.actors.forEach(a=>dryFeet(r.habitat.feet(a)));}
  r.habitat.resize(4000,800);r.ecosystem.resize();assert.equal(r.ecosystem.getStats().available,false);
  const encounters=r.ecosystem.getStats().encounters;for(let i=0;i<1000;i++)r.step();assert.equal(r.ecosystem.getStats().encounters,encounters);
  r.ecosystem.destroy();const before=r.ecosystem.getStats();r.ecosystem.update(10);assert.deepEqual(r.ecosystem.getStats(),before);
});

test('every fox, alert pose, climbing pose and shelter fits the transparent atlas',()=>{
  const png=fs.readFileSync(path.join(__dirname,'../assets/forest-ecosystem-v1.png')),width=png.readUInt32BE(16),height=png.readUInt32BE(20);assert.equal(png[25],6);
  const frames=[...E.foxFrames,E.reactionFrames.rabbit,E.reactionFrames.deer,...E.reactionFrames.climb,...Object.values(E.propFrames)];assert.equal(frames.length,16);
  for(const [x,y,w,h] of frames)assert.ok(x>=0&&y>=0&&x+w<=width&&y+h<=height);
});
