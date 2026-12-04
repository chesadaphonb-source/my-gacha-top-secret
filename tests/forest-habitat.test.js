'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const H=require('../forest-habitat.js');
function random(){let seed=953;return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
// Independent point-in-polygon check, including the entire sole rather than just the actor center.
function wet(x,y){
  let inside=false;
  for(let i=0,j=H.water.length-1;i<H.water.length;j=i++){
    const a=H.water[i],b=H.water[j];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
function checkFeet(actor){
  const f=actor.feet;
  for(let i=0;i<=8;i++)for(const y of [f.y-f.depth,f.y,f.y+f.depth])assert.equal(wet(f.left+(f.right-f.left)*i/8,y),false,`${actor.species} ${actor.mode} stepped in water`);
}
test('ground perspective scales the same animal smoothly from far meadow to foreground',()=>{
  const scene=H.create(1280,800,{random:random()}),actor=scene.actors[0];
  const far=scene.actorHeight(actor,607),middle=scene.actorHeight(actor,760),near=scene.actorHeight(actor,900);
  assert.ok(far<middle&&middle<near);assert.ok(near/far>1.25);assert.ok(H.perspective(-100)>0);assert.ok(Number.isFinite(H.perspective(2000)));
});
test('all species complete twelve poses and take turns drinking with every foot on dry ground',()=>{
  assert.equal(wet(180,590),true);assert.equal(wet(450,607),false);
  for(const size of [[1280,800],[1920,1080],[1100,800],[2560,1080]]){
    const scene=H.create(...size,{random:random()}),seen=new Map();
    for(let i=0;i<12000;i++){
      scene.update(.05);const stats=scene.getStats();assert.ok(stats.actors.filter(a=>a.mode==='drink').length<=1);
      for(const a of stats.actors){checkFeet(a);if(!seen.has(a.species))seen.set(a.species,new Set());seen.get(a.species).add(a.frame);}
    }
    for(const poses of seen.values())assert.equal(poses.size,12);
    assert.equal(scene.getStats().blockedSteps,0);
    for(const type of [0,1,2])assert.ok(scene.getStats().actors.some(a=>a.type===type&&a.drinks>0));
  }
});
test('resizing during a sip returns animals to dry visible meadow and never targets an offscreen pond',()=>{
  const scene=H.create(1280,800,{random:random()});
  for(let i=0;i<2000&&!scene.getStats().actors.some(a=>a.mode==='drink');i++)scene.update(.05);
  assert.ok(scene.getStats().actors.some(a=>a.mode==='drink'));
  scene.resize(390,844);assert.equal(scene.getStats().pondVisible,false);
  for(let i=0;i<4000;i++){
    scene.update(.05);for(const a of scene.getStats().actors){checkFeet(a);assert.ok(['walk','rest'].includes(a.mode));}
  }
  scene.resize(1600,900);
  let resumed=false;
  for(let i=0;i<4000;i++){scene.update(.05);for(const a of scene.getStats().actors){checkFeet(a);resumed ||= a.mode==='drink';}}
  assert.equal(resumed,true);assert.equal(scene.getStats().blockedSteps,0);
});
test('new drinking frames fit the actual transparent atlas and zero elapsed time holds a sip still',()=>{
  const png=fs.readFileSync(path.join(__dirname,'../assets/forest-drinking-v1.png'));
  assert.equal(png[25],6);const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
  assert.equal(H.drinkingFrames.length,3);
  H.drinkingFrames.forEach(frames=>{assert.equal(frames.length,8);frames.forEach(([x,y,w,h])=>assert.ok(x>=0&&y>=0&&x+w<=width&&y+h<=height));});
  const scene=H.create(1280,800,{random:random()});
  for(let i=0;i<2000&&!scene.getStats().actors.some(a=>a.frame===8);i++)scene.update(.05);
  assert.ok(scene.getStats().actors.some(a=>a.frame===8));const before=scene.getStats();scene.update(0);assert.deepEqual(scene.getStats(),before);
});

test('the large deer explores several meadow positions and depths between pond visits',()=>{
  for(const [width,height] of [[1920,1080],[1280,800],[390,844],[2560,1080]]){
    const scene=H.create(width,height,{random:random()}),deer=scene.actors[0],view=scene.view;
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,arrivals=0,visits=0;
    for(let i=0;i<12000;i++){
      const before={x:deer.x,y:deer.y,mode:deer.mode};scene.update(.05);
      checkFeet(scene.getStats().actors[0]);
      if(before.mode==='walk'&&deer.mode==='rest')arrivals++;
      if(deer.mode==='approach'&&before.mode!=='approach'){
        if(deer.drinks>0)assert.ok(arrivals>=2,'deer returned to the pond before visiting two other stops');
        arrivals=0;visits++;
      }
      if(['walk','rest'].includes(deer.mode)){
        const x=view.x+deer.x*view.scale;
        minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,deer.y);maxY=Math.max(maxY,deer.y);
        assert.ok(deer.y>=H.regions.front.top);
        if(['walk','rest'].includes(before.mode))assert.ok(Math.hypot(deer.x-before.x,deer.y-before.y)<=deer.rate*H.width*1.5*H.perspective(deer.y)*.05+.001);
      }
    }
    assert.ok(maxX-minX>width*.35,'deer stayed close to the pond');assert.ok(maxY-minY>75,'deer stayed on one horizontal strip');
    assert.equal(scene.getStats().blockedSteps,0);
    if(scene.getStats().pondVisible){assert.ok(visits>=2);assert.ok(deer.drinks>=2);}
  }
});

test('resizing or interrupting a patrol replans the deer route inside the current visible meadow',()=>{
  const scene=H.create(1920,1080,{random:random()}),deer=scene.actors[0];
  for(let i=0;i<300;i++)scene.update(.05,false);assert.ok(deer.patrolTarget);
  scene.resize(390,844);assert.equal(deer.patrolTarget,null);
  for(let i=0;i<2000;i++){
    scene.update(.05,false);checkFeet(scene.getStats().actors[0]);
    assert.ok(deer.x>scene.view.left&&deer.x<scene.view.right);
    if(deer.patrolTarget)assert.ok(deer.patrolTarget.x>scene.view.left&&deer.patrolTarget.x<scene.view.right);
  }
  scene.interrupt(deer);assert.equal(deer.patrolTarget,null);
  const frozen=scene.getStats();scene.update(0);assert.deepEqual(scene.getStats(),frozen);
  scene.resize(1920,1080);for(let i=0;i<1000;i++)scene.update(.05,false);
  assert.ok(deer.patrolTarget||deer.mode==='rest');assert.equal(scene.getStats().blockedSteps,0);
});
