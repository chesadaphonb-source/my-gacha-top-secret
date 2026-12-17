'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const H=require('../forest-habitat.js'),E=require('../forest-ecosystem.js');
function random(){let seed=73;return()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);}
function wet(x,y){return [H.water,[[142,501],[163,505],[177,528],[163,530],[153,514]],[[184,520],[215,520],[234,546],[210,549],[199,533]]].some(polygon=>{
  let inside=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }return inside;
});}
function dryFeet(feet){for(const y of [feet.y-feet.depth,feet.y,feet.y+feet.depth])for(let i=0;i<=8;i++)assert.equal(wet(feet.left+(feet.right-feet.left)*i/8,y),false);}
function rig(width=1280,height=800,options={}){const rand=random(),habitat=H.create(width,height,{random:rand}),ecosystem=E.create(habitat,{random:rand,initialDelay:1,...options});
  return {habitat,ecosystem,step(dt=.05){ecosystem.update(dt);habitat.update(dt);}};
}

test('fox encounters have an escape, search, retreat and recovery while every animal stays on dry ground',()=>{
  for(const successChance of [0,1])for(const [width,height] of [[1280,800],[1920,1080],[390,844],[2560,1080]]){
    const r=rig(width,height,{successChance}),phases=new Set();let hiddenRabbit=false,climbing=false,calmSteps=0;
    for(let step=0;step<12000;step++){
      r.step();const stats=r.ecosystem.getStats();phases.add(stats.phase);if(!stats.active)calmSteps++;
      for(const actor of r.habitat.actors){dryFeet(r.habitat.feet(actor));assert.ok(Number.isFinite(actor.x)&&Number.isFinite(actor.y));
        if(actor.type===1&&actor.reaction?.alpha===0)hiddenRabbit=true;if(actor.type===2&&actor.reaction?.lift>20)climbing=true;}
      if(stats.fox.alpha>0)dryFeet({left:stats.fox.x-stats.fox.height*.65,right:stats.fox.x+stats.fox.height*.65,y:stats.fox.y,depth:2});
      if(stats.phase==='chase'){const rabbit=stats.reactions[stats.preyIndex];assert.ok(rabbit.x-stats.fox.x>=114.9);}
    }
    assert.deepEqual([...phases].sort(),['calm','enter','sniff','chase',...(successChance?['pounce','caught']:['search']),'retreat','recover'].sort());
    assert.equal(hiddenRabbit,true);assert.equal(climbing,r.ecosystem.refuges.tree.visible);assert.equal(r.ecosystem.getStats().encounters,1);assert.ok(calmSteps>6000);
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
  const view=r.habitat.view;for(const shelter of Object.values(r.ecosystem.getStats().refuges)){if(shelter.visible===false)continue;assert.ok(shelter.x>view.left&&shelter.x<view.right);assert.ok(shelter.y<view.bottom);}
  assert.equal(r.ecosystem.refuges.tree.existing,true);assert.equal(r.ecosystem.refuges.tree.visible,false);
  for(let i=0;i<2000;i++){r.step();r.habitat.actors.forEach(a=>dryFeet(r.habitat.feet(a)));}
  r.habitat.resize(4000,800);r.ecosystem.resize();assert.equal(r.ecosystem.getStats().available,false);
  const encounters=r.ecosystem.getStats().encounters;for(let i=0;i<1000;i++)r.step();assert.equal(r.ecosystem.getStats().encounters,encounters);
  r.ecosystem.destroy();const before=r.ecosystem.getStats();r.ecosystem.update(10);assert.deepEqual(r.ecosystem.getStats(),before);
});

test('every fox, alert pose, climbing pose and shelter fits the transparent atlas',()=>{
  const png=fs.readFileSync(path.join(__dirname,'../assets/forest-ecosystem-v1.png')),width=png.readUInt32BE(16),height=png.readUInt32BE(20);assert.equal(png[25],6);
  const frames=[...E.foxFrames,E.reactionFrames.rabbit,E.reactionFrames.deer,...E.reactionFrames.climb,...Object.values(E.propFrames)];assert.equal(frames.length,16);
  for(const [x,y,w,h] of frames)assert.ok(x>=0&&y>=0&&x+w<=width&&y+h<=height);
  const hunt=fs.readFileSync(path.join(__dirname,'../assets/forest-fox-hunt-v1.png'));assert.equal(hunt[25],6);
  const huntFrames=[...E.huntFrames.pounce,...E.huntFrames.carry];assert.equal(huntFrames.length,8);
  for(const [x,y,w,h] of huntFrames)assert.ok(x>=0&&y>=0&&x+w<=hunt.readUInt32BE(16)&&y+h<=hunt.readUInt32BE(20));
});

test('background wildlife walk and graze across the back meadow, while the fox grows on approach',()=>{
  const rand=random(),habitat=H.create(1920,1080,{random:rand}),ecosystem=E.create(habitat,{random:rand,initialDelay:10000});
  const modes=new Set(),frames=new Set(),initial=ecosystem.distant.map(a=>a.x);
  assert.equal(ecosystem.distant.length,4);
  for(let i=0;i<1200;i++){
    ecosystem.update(.05);habitat.update(.05);
    for(const a of ecosystem.distant){modes.add(a.mode);frames.add(habitat.frame(a));dryFeet(habitat.feet(a));assert.ok(a.x>=a.minX&&a.x<=a.maxX);assert.ok(a.y<607&&a.opacity<.8);}
  }
  assert.ok(modes.has('walk')&&modes.has('drink')&&modes.has('rest'));assert.ok(frames.size>4);
  assert.ok(ecosystem.distant.some((a,i)=>a.x!==initial[i]));
  assert.ok(habitat.actorHeight(ecosystem.distant[0])<habitat.actorHeight(habitat.actors[0])*.5);
  const frozen=ecosystem.getStats().distant;ecosystem.update(10,false);assert.deepEqual(ecosystem.getStats().distant,frozen);
  const r=rig(1920,1080);let small=false,near=false;
  for(let i=0;i<200;i++){r.step();const s=r.ecosystem.getStats();if(s.phase==='enter'&&s.elapsed<1)small ||= s.fox.scale<.5&&s.fox.y<600;if(s.phase==='chase')near ||= s.fox.scale===1;}
  assert.equal(small,true);assert.equal(near,true);
});

test('squirrels reach an original trunk around both the pond and waterfall, without a detached tree prop',()=>{
  const r=rig(1920,1080);let usedUpperRoute=false,reachedTrunk=false;
  assert.equal(r.ecosystem.refuges.tree.existing,true);assert.equal(r.ecosystem.refuges.tree.x,105);
  for(let i=0;i<700;i++){
    r.step();for(const a of r.habitat.actors){dryFeet(r.habitat.feet(a));if(a.type!==2||!a.reaction)continue;
      usedUpperRoute ||= a.y<500&&a.x>300;
      reachedTrunk ||= a.reaction.kind==='climb'&&Math.abs(a.x-r.ecosystem.refuges.tree.x)<50&&a.reaction.lift>40;
    }
  }
  assert.equal(usedUpperRoute,true);assert.equal(reachedTrunk,true);
});

test('successful hunts capture once behind cover, carry prey home and keep it absent until a later forest arrival',()=>{
  const r=rig(1920,1080,{successChance:1});let prey,leaped=false,carried=false,started=false;
  for(let i=0;i<600;i++){
    r.step();const s=r.ecosystem.getStats();if(s.active&&!started){started=true;prey=r.habitat.actors[s.preyIndex];}
    if(s.phase==='pounce')leaped ||= s.fox.pose==='pounce'&&s.fox.lift>10&&s.fox.carrying===false;
    if(s.phase==='caught'||s.phase==='retreat'&&s.fox.carrying){
      carried=true;assert.equal(s.successes,1);assert.equal(s.fox.pose,'carry');assert.equal(prey.reaction.alpha,0);assert.equal(s.absent,1);
    }
    if(started&&!s.active)break;
  }
  assert.equal(leaped,true);assert.equal(carried,true);assert.equal(r.ecosystem.getStats().lastOutcome,'caught');
  assert.equal(prey.reaction.kind,'caught');let returned=false,arriving=false;
  for(let i=0;i<3000;i++){
    r.step();arriving ||= prey.reaction?.kind==='run'&&prey.reaction?.scale<1;
    if(arriving&&!prey.reaction){returned=true;break;}
  }
  assert.equal(arriving,true);assert.equal(returned,true);assert.equal(r.habitat.actors.length,5);
});

test('pausing the encounter after a catch preserves the hidden prey; destroy releases all owned reactions',()=>{
  const r=rig(1920,1080,{successChance:1});let prey;
  for(let i=0;i<400;i++){r.step();const s=r.ecosystem.getStats();if(s.fox.carrying){prey=r.habitat.actors[s.preyIndex];break;}}
  assert.ok(prey);r.ecosystem.update(.05,false);assert.equal(prey.reaction.kind,'caught');assert.equal(r.ecosystem.getStats().absent,1);
  for(let i=0;i<2000;i++)r.ecosystem.update(.05,false);
  assert.equal(prey.reaction.alpha,0);r.ecosystem.destroy();assert.equal(r.ecosystem.getStats().absent,0);assert.ok(r.habitat.actors.every(a=>!a.reaction));
});

test('hunts wait ten minutes, manual starts reset that interval, and a running event cannot be duplicated',()=>{
  const r=rig(1920,1080,{initialDelay:undefined,successChance:0});
  for(let i=0;i<11999;i++)r.step();assert.equal(r.ecosystem.getStats().encounters,0);
  r.step(.06);assert.equal(r.ecosystem.getStats().encounters,1);assert.equal(r.ecosystem.startHunt(),false);
  for(let i=0;i<500;i++)r.step();assert.equal(r.ecosystem.getStats().active,false);
  assert.ok(r.ecosystem.getStats().cooldown>574&&r.ecosystem.getStats().cooldown<576);
  assert.equal(r.ecosystem.startHunt(),true);assert.equal(r.ecosystem.getStats().cooldown,600);
  for(let i=0;i<11999;i++)r.step();assert.equal(r.ecosystem.getStats().encounters,2);
  r.step(.06);assert.equal(r.ecosystem.getStats().encounters,3);
});

test('all nine animals scatter with five running poses and stay hidden until the fox has left',()=>{
  const r=rig(1920,1080,{initialDelay:10000,successChance:0}),all=[...r.habitat.actors,...r.ecosystem.distant],homes=all.map(a=>({x:a.x,y:a.y}));
  assert.equal(r.ecosystem.startHunt(),true);assert.ok(all.every(a=>a.reaction));
  const poses=[new Set(),new Set(),new Set()],directions=new Set();let hidden=false,returned=false;
  for(let i=0;i<520;i++){
    r.step();const s=r.ecosystem.getStats();
    for(const a of all){dryFeet(r.habitat.feet(a));if(a.reaction?.kind==='run'&&a.reaction.alpha>0){poses[a.type].add(a.reaction.frame);directions.add(a.direction);}}
    if(s.elapsed>9&&s.elapsed<17){hidden=true;assert.ok(all.every(a=>a.reaction?.alpha===0));}
    if(s.phase==='recover'){returned=true;assert.equal(s.fox.alpha,0);}
  }
  assert.ok(hidden&&returned);assert.deepEqual(poses.map(p=>p.size),[5,5,5]);assert.deepEqual([...directions].sort(),[-1,1]);
  assert.ok(all.every(a=>!a.reaction));assert.equal(r.ecosystem.getStats().active,false);
  assert.ok(all.some((a,i)=>Math.abs(a.x-homes[i].x)<20));
});

test('a hunt safely interrupts a drinker and the bank becomes available again afterwards',()=>{
  const r=rig(1920,1080,{initialDelay:10000,successChance:0});let drinker;
  for(let i=0;i<2000;i++){r.step();drinker=r.habitat.actors.find(a=>a.mode==='drink');if(drinker)break;}
  assert.ok(drinker);const drinks=r.habitat.actors.reduce((n,a)=>n+a.drinks,0);
  assert.equal(r.ecosystem.startHunt(),true);assert.notEqual(drinker.mode,'drink');dryFeet(r.habitat.feet(drinker));
  for(let i=0;i<4000;i++){r.step();for(const a of r.habitat.actors)dryFeet(r.habitat.feet(a));}
  assert.ok(r.habitat.actors.reduce((n,a)=>n+a.drinks,0)>drinks);
});

test('ending a hunt sends the fox out before recovery and prevents a later capture',()=>{
  const r=rig(1920,1080,{initialDelay:10000,successChance:1});assert.equal(r.ecosystem.startHunt(),true);
  for(let i=0;i<130;i++)r.step();assert.equal(r.ecosystem.endHunt(),true);assert.equal(r.ecosystem.endHunt(),false);
  let recovering=false;
  for(let i=0;i<220;i++){r.step();const s=r.ecosystem.getStats();if(s.phase==='recover'){recovering=true;assert.equal(s.fox.alpha,0);}}
  assert.equal(recovering,true);assert.equal(r.ecosystem.getStats().successes,0);assert.ok(r.habitat.actors.every(a=>!a.reaction));
});

test('all fifteen fleeing sprites fit the transparent atlas',()=>{
  const png=fs.readFileSync(path.join(__dirname,'../assets/forest-flee-v1.png'));assert.equal(png[25],6);
  assert.deepEqual(E.fleeFrames.map(row=>row.length),[5,5,5]);
  for(const [x,y,w,h] of E.fleeFrames.flat())assert.ok(x>=0&&y>=0&&x+w<=png.readUInt32BE(16)&&y+h<=png.readUInt32BE(20));
});

test('small wildlife remain in the rear meadow through fleeing, recovery and viewport changes',()=>{
  for(const successChance of [0,1])for(const [width,height] of [[1920,608],[1920,1080],[1280,800],[390,844],[2560,1080]]){
    const r=rig(width,height,{initialDelay:10000,successChance}),phases=new Set();
    const canHunt=r.ecosystem.getStats().available;assert.equal(r.ecosystem.startHunt(),canHunt);
    const check=()=>{for(const a of r.ecosystem.distant){
      assert.equal(a.layer,'rear');assert.ok(a.y>=536&&a.y<=584,`rear wildlife crossed into the near meadow: ${a.y}`);
      assert.ok(a.x>=450&&a.x<=1540);dryFeet(r.habitat.feet(a));
      if(a.visible){assert.ok(a.y<r.habitat.view.bottom&&a.y>r.habitat.view.top);assert.ok(a.x>=a.minX&&a.x<=a.maxX);}
    }};
    for(let i=0;i<600;i++){r.step();phases.add(r.ecosystem.getStats().phase);check();}
    if(canHunt)assert.ok(phases.has('chase')&&phases.has('recover')&&phases.has('calm'));
    r.ecosystem.startHunt();r.step();r.ecosystem.endHunt();for(let i=0;i<300;i++){r.step();check();}
    r.habitat.resize(800,180);r.ecosystem.resize();for(let i=0;i<200;i++){r.step();check();}
    r.habitat.resize(width,height);r.ecosystem.resize();check();r.ecosystem.destroy();
  }
});

test('animals notice the fox at different times and remain opaque until reaching cover',()=>{
  const r=rig(1920,1080,{initialDelay:10000,successChance:0});
  r.ecosystem.startHunt();r.step(.1);
  const all=[...r.habitat.actors,...r.ecosystem.distant];
  assert.ok(all.every(a=>a.reaction.kind==='watch'&&a.reaction.alpha===1));
  let staggered=false,covered=false;
  const homes=new Map(all.map(a=>[a,{x:a.x,y:a.y}]));
  for(let i=0;i<180;i++){
    r.step();
    const kinds=new Set(all.map(a=>a.reaction?.kind));staggered ||= kinds.has('run')&&kinds.has('watch');
    for(const a of all){
      if(a.reaction?.kind!=='run'||a.reaction.alpha>=1||a===r.habitat.actors[r.ecosystem.getStats().preyIndex])continue;
      const v=r.habitat.view,margin=r.habitat.actorHeight(a)*1.3;
      assert.ok(a.x<v.left+margin||a.x>v.right-margin||a.layer==='rear'&&a.y<544||a.y>v.bottom-55,'animal faded in the open field');
      covered=true;
    }
  }
  assert.ok(staggered&&covered);
  assert.ok(all.some(a=>Math.hypot(a.x-homes.get(a).x,a.y-homes.get(a).y)>200));
});

test('fox footsteps stop while sniffing and its curved chase stays continuous from different meadow positions',()=>{
  for(const wait of [0,36,160])for(const [w,h] of [[1920,1080],[1280,800],[390,844]]){
    const r=rig(w,h,{initialDelay:10000,successChance:1});
    for(let i=0;i<wait*20;i++)r.step();
    r.ecosystem.startHunt();let previous={...r.ecosystem.fox},sniff=null,frames=new Set(),curved=false;
    const chase=[];
    for(let i=0;i<510;i++){
      r.step();const s=r.ecosystem.getStats(),f=s.fox;
      assert.ok(Math.hypot(f.x-previous.x,f.y-previous.y)<20,'fox jumped at a phase boundary');
      assert.ok(Math.abs(f.scale-previous.scale)<.04,'fox changed size without travelling in depth');
      if(s.phase==='sniff'){
        if(sniff){assert.equal(f.stride,sniff.stride);assert.equal(f.scale,sniff.scale);assert.equal(f.x,sniff.x);assert.equal(f.y,sniff.y);}
        sniff={...f};
      }
      if(s.phase==='chase'){chase.push({x:f.x,y:f.y});frames.add(f.frame);}
      previous=f;
    }
    const first=chase[0],last=chase.at(-1),length=Math.hypot(last.x-first.x,last.y-first.y);
    for(const p of chase)curved ||= Math.abs((last.x-first.x)*(p.y-first.y)-(last.y-first.y)*(p.x-first.x))/length>4;
    assert.ok(curved);assert.equal(frames.size,4);assert.ok(sniff);
  }
});

test('the first encounter can end with an escape instead of always forcing a capture',()=>{
  const habitat=H.create(1920,1080,{random:()=>.99}),ecosystem=E.create(habitat,{random:()=>.99,initialDelay:10000});
  assert.equal(ecosystem.startHunt(),true);
  for(let i=0;i<500;i++){ecosystem.update(.05);habitat.update(.05);}
  assert.equal(ecosystem.getStats().successes,0);assert.equal(ecosystem.getStats().lastOutcome,'escaped');
  assert.ok(habitat.actors.every(a=>!a.reaction));
});

test('returning animals advance their running poses by the distance actually travelled that frame',()=>{
  const r=rig(1920,1080,{initialDelay:10000,successChance:0});r.ecosystem.startHunt();
  let previous=new Map(),checked=0;
  for(let i=0;i<2300;i++){
    r.step(.01);const s=r.ecosystem.getStats(),all=[...r.habitat.actors,...r.ecosystem.distant];
    if(s.phase==='recover')for(const a of all){
      const before=previous.get(a),reaction=a.reaction;
      if(before&&reaction?.kind==='run'&&reaction.alpha>0){
        const advance=(reaction.frame-before.frame+5)%5;
        assert.ok(advance<=1,'return animation advanced several poses without travelling that distance');checked++;
      }
    }
    previous=s.phase==='recover'?new Map(all.filter(a=>a.reaction?.kind==='run').map(a=>[a,{frame:a.reaction.frame}])):new Map();
  }
  assert.ok(checked>1000);
});
