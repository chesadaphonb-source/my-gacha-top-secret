/* A periodic meadow encounter. Animals escape to cover and resume their normal routines. */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./forest-habitat.js'):root.ForestHabitat);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ForestEcosystem=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(H){
  'use strict';
  // Alpha bounds, body anchors and foot baselines measured on the 1254-square companion atlas.
  const FOX=[
    [20,62,275,205,190,267],[332,62,276,205,504,267],[646,62,276,206,818,267],[958,62,277,205,1132,267],
    [14,385,289,178,190,563],[327,376,288,185,504,563],[642,373,288,162,818,563],[954,373,287,187,1132,563],
    [17,700,271,185,190,885],[329,703,279,182,504,885]
  ];
  const REACTIONS={rabbit:[66,967,178,271,156,1238],deer:[343,951,238,287,470,1238],climb:[[662,970,221,261,790,1238],[979,967,222,260,1103,1238]]};
  const PROPS={bush:[638,699,293,190],tree:[968,636,262,283]};
  const FLEE=[
    [[46,85,269,242,178,328],[332,32,312,293,502,328],[699,9,261,259,826,328],[994,36,284,291,1149,328],[1326,68,280,255,1473,328]],
    [[48,395,229,206,178,608],[368,381,235,231,502,608],[664,372,269,201,826,608],[1011,384,229,222,1149,608],[1334,389,230,219,1473,608]],
    [[24,664,272,237,178,910],[352,662,266,231,502,910],[663,650,289,223,826,910],[983,661,286,241,1149,910],[1311,663,284,239,1473,910]]
  ];
  const HUNT={pounce:[[17,122,393,251,260,375],[456,94,386,275,704,375],[890,68,416,247,1147,375],[1344,81,393,294,1591,375]],
    carry:[[10,530,417,277,260,809],[454,529,415,280,704,809],[892,528,415,276,1147,809],[1334,533,412,276,1591,809]]};
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ease=x=>{const t=clamp(x);return t*t*(3-2*t);};
  const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  // Short acceleration, steady travel, then braking; footsteps follow distance, not wall time.
  function travel(value){
    const t=clamp(value),up=.18,down=.18,area=1-(up+down)/2;
    return (t<up?t*t/(2*up):t>1-down?area-(1-t)*(1-t)/(2*down):t-up/2)/area;
  }
  function curved(from,to,bend=0){
    const dx=to.x-from.x,dy=to.y-from.y,length=Math.hypot(dx,dy)||1;
    const middle={x:(from.x+to.x)/2-dy/length*bend,y:(from.y+to.y)/2+dx/length*bend};
    return Array.from({length:25},(_,i)=>{const t=i/24,u=1-t;return {x:u*u*from.x+2*u*t*middle.x+t*t*to.x,y:u*u*from.y+2*u*t*middle.y+t*t*to.y};});
  }
  function along(points,progress){
    const lengths=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));
    let distance=lengths.reduce((sum,n)=>sum+n,0)*clamp(progress);
    for(let i=0;i<lengths.length;i++){if(distance<=lengths[i])return mix(points[i],points[i+1],lengths[i]?distance/lengths[i]:1);distance-=lengths[i];}
    return {...points.at(-1)};
  }
  function create(habitat,options={}){
    const random=options.random||Math.random,rand=(a,b)=>a+random()*(b-a);
    const interval=600;
    let elapsed=0,cooldown=options.initialDelay??interval,phase='calm',event=null,encounters=0,successes=0,lastOutcome=null,disposed=false;
    const missing=new Map();
    const fox={x:0,y:0,height:0,scale:.35,alpha:0,direction:1,frame:0,pose:'walk',lift:0,carrying:false,stride:0,bob:0,lean:0},refuges={available:false,bush:null,tree:null};
    const distant=[{type:0,size:.30,band:548},{type:0,size:.36,band:560},{type:1,size:.19,band:572},{type:2,size:.17,band:580}].map((a,i)=>({...a,layer:'rear',x:0,y:a.band,rate:.006,direction:i%2?-1:1,walkTime:i*.3,phase:i*1.6,mode:'walk',remaining:rand(7,13),drinkTime:0,opacity:.64+i*.035,pace:rand(6,11)}));
    function rearBounds(a){
      const v=habitat.view,r=H.regions.rear,margin=habitat.actorHeight(a)*.8;
      return {left:Math.max(r.left,v.left+margin),right:Math.min(r.right,v.right-margin),top:Math.max(r.top,v.top+habitat.actorHeight(a)+8),bottom:Math.min(r.bottom,v.bottom-24)};
    }
    function layout(){
      const v=habitat.view,span=v.right-v.left,unit=habitat.actorHeight(habitat.actors[1])/.42;
      refuges.available=v.bottom>=760&&span>300;
      refuges.bush={x:v.right-Math.max(65,span*.10),y:Math.min(850,v.bottom-55),height:Math.max(80,unit*.62)};
      // Use the mature trunks in the existing painting instead of adding a separate sapling.
      const trees=[{x:105,y:480,height:240,face:-1},{x:1607,y:590,height:230,face:1}];
      const visibleTrees=trees.filter(tree=>tree.x>v.left+10&&tree.x<v.right-10&&tree.y>v.top+80&&tree.y<v.bottom-20);
      refuges.tree={...(visibleTrees[0]||trees[0]),visible:visibleTrees.length>0,existing:true};
      fox.height=unit*.62;
      distant.forEach((a,i)=>{
        const bounds=rearBounds(a);a.minX=bounds.left;a.maxX=bounds.right;
        a.x=a.minX+(a.maxX-a.minX)*(.12+i*.24);a.y=clamp(a.band,bounds.top,bounds.bottom);
        a.visible=a.maxX>a.minX&&bounds.bottom>=bounds.top;
      });
    }
    function dryPoint(actor,p){
      if(actor.layer==='rear'){
        const b=rearBounds(actor);return {x:clamp(p.x,b.left,b.right),y:clamp(p.y,b.top,b.bottom)};
      }
      const v=habitat.view,y=clamp(p.y,Math.max(450,v.top+habitat.actorHeight(actor)+8),v.bottom-24),h=habitat.actorHeight(actor,y),radius=h*.62;
      const bank=Math.max(H.waterRight(y-4),H.waterRight(y),H.waterRight(y+4));
      return {x:clamp(p.x,Math.max(v.left+h*.6,bank+radius+16),v.right-h*.6),y};
    }
    function place(actor,p){
      const q=dryPoint(actor,p);
      if(Math.abs(q.x-actor.x)>.1)actor.direction=q.x<actor.x?-1:1;
      actor.x=q.x;actor.y=q.y;
    }
    function hold(actor,kind){
      if(!actor)return null;
      if(habitat.actors.includes(actor))habitat.interrupt(actor);
      const entry={actor,home:{x:actor.x,y:actor.y},direction:actor.direction};
      actor.reaction={kind,alpha:1,lift:0,frame:0};return entry;
    }
    function release(entry){
      if(!entry)return;
      if(missing.has(entry.actor))return;
      const a=entry.actor;place(a,entry.home);a.reaction=null;a.mode='rest';a.remaining=2;a.route=[];a.thirst=Math.max(8,a.thirst||0);
    }
    function cancel(){
      if(event){release(event.rabbit);event.scatter.forEach(release);event=null;cooldown=interval;}
      fox.alpha=0;fox.lift=0;fox.bob=0;fox.lean=0;fox.carrying=false;fox.pose='walk';refuges.bush.sway=0;phase='calm';elapsed=0;
    }
    function begin(){
      if(disposed||event||!refuges.available)return false;
      const bush=refuges.bush,tree=refuges.tree,v=habitat.view;
      const eligible=a=>!a.reaction;
      const rabbits=habitat.actors.filter(a=>a.type===1&&eligible(a));
      const rabbit=rabbits.find(a=>a.y>=680&&a.x<bush.x-100&&a.x>Math.max(480,v.left+fox.height*.8)+130)||rabbits[0];
      if(!rabbit){cooldown=Math.max(cooldown,2.5);return false;}
      const start={x:Math.max(480,v.left+fox.height*.8,rabbit.x-Math.min(360,(v.right-v.left)*.36)),y:Math.max(560,v.top+fox.height+12)};
      const squirrel=tree.visible?habitat.actors.filter(a=>a.type===2&&eligible(a)).sort((a,b)=>Math.hypot(a.x-tree.x,a.y-tree.y)-Math.hypot(b.x-tree.x,b.y-tree.y))[0]:null;
      const stalk={x:Math.max(start.x,rabbit.x-290),y:Math.max(700,rabbit.y-30)};
      const treeBase={x:tree.x-(squirrel?habitat.actorHeight(squirrel)*.30*tree.face:0),y:tree.y};
      const climbRoute=squirrel?(tree.face<0?[{x:squirrel.x,y:squirrel.y},{x:450,y:squirrel.y},{x:450,y:470},{x:treeBase.x,y:470},treeBase]:[{x:squirrel.x,y:squirrel.y},treeBase]):[];
      const successful=random()<clamp(options.successChance??.4);
      const prey=hold(rabbit,'watch'),scatter=[...habitat.actors,...distant.filter(a=>a.visible)].filter(a=>a!==rabbit&&eligible(a)).map((a,i)=>{
        const entry=hold(a,'watch'),distance=Math.hypot(a.x-start.x,a.y-start.y),away=a.x<start.x?-1:1;
        entry.delay=.65+Math.min(1.8,distance/500)+rand(0,.35);entry.returnDelay=(i%4)*.28;
        // Head for the forest line or edge grasses rather than dissolve in the open meadow.
        const back=a.layer==='rear';
        entry.target=dryPoint(a,{x:away<0?v.left:v.right,y:back?H.regions.rear.top:v.bottom-25});
        entry.route=curved(entry.home,entry.target,(i%2?1:-1)*Math.min(40,Math.abs(entry.target.x-a.x)*.12));
        entry.duration=clamp(Math.hypot(entry.target.x-a.x,entry.target.y-a.y)/[230,280,300][a.type],2.5,5.3);
        entry.stride=rand(0,1);return entry;
      });
      event={start,stalk,stop:{x:bush.x-150,y:bush.y-30},capture:{x:bush.x-18,y:bush.y-5},successful,captured:false,treeBase,climbRoute,rabbit:prey,scatter,squirrel:scatter.find(entry=>entry.actor===squirrel)};
      event.entryRoute=curved(start,stalk,-35);
      event.chaseRoute=curved(stalk,event.stop,45);
      event.preyRoute=curved(prey.home,bush,-Math.min(60,Math.abs(bush.x-prey.home.x)*.2));
      event.exitRoute=curved(event.stop,start,-55);event.returning=false;
      fox.x=start.x;fox.y=start.y;fox.alpha=0;fox.stride=0;fox.bob=0;fox.lean=0;fox.direction=1;elapsed=0;phase='enter';encounters++;cooldown=interval;return true;
    }
    function end(){
      if(!event||event.ending||phase==='recover')return false;
      // Retreat visibly before allowing any animal to emerge again.
      event.ending={from:{x:fox.x,y:fox.y},at:elapsed,alpha:fox.alpha,scale:fox.scale,lift:fox.lift};return true;
    }
    function moveFox(q){
      const dx=q.x-fox.x,dy=q.y-fox.y,distance=Math.hypot(dx,dy);
      if(Math.abs(dx)>.1)fox.direction=dx<0?-1:1;
      fox.stride+=distance/Math.max(22,fox.height*.55);fox.x=q.x;fox.y=q.y;
      return distance;
    }
    function moveRunner(entry,q,kind,alpha=1){
      const a=entry.actor,before={x:a.x,y:a.y};place(a,q);
      entry.stride=(entry.stride||0)+Math.hypot(a.x-before.x,a.y-before.y)/Math.max(18,habitat.actorHeight(a)*.65);
      a.reaction={kind,alpha,lift:0,frame:Math.floor(entry.stride*5)%5};
    }
    function capture(e){
      if(e.captured)return;e.captured=true;successes++;lastOutcome='caught';
      e.rabbit.actor.reaction={kind:'caught',alpha:0,lift:0,frame:0};
      missing.set(e.rabbit.actor,{entry:e.rabbit,remaining:rand(55,75),age:null,start:null,target:null});
    }
    function updateMissing(dt){
      missing.forEach((record,actor)=>{
        record.remaining-=dt;if(record.remaining>0)return;
        if(record.age===null){
          if(event)return;
          record.age=0;record.start=dryPoint(actor,{x:Math.max(480,habitat.view.left+habitat.actorHeight(actor)),y:615});record.target=dryPoint(actor,record.entry.home);
        }
        record.age+=dt;const t=ease(record.age/5);place(actor,mix(record.start,record.target,t));
        actor.reaction={kind:'run',alpha:ease(record.age/.8),scale:.45+t*.55,lift:0,frame:Math.floor(record.age*7)%5};
        if(record.age>=5){missing.delete(actor);release(record.entry);}
      });
    }
    function updateDistant(dt){
      distant.forEach(a=>{
        if(!a.visible||a.reaction)return;
        // Reapply the rear boundary during every ordinary step, not just encounter paths.
        const point=dryPoint(a,a);a.x=point.x;a.y=point.y;
        const wary=fox.alpha>0&&Math.hypot(a.x-fox.x,a.y-fox.y)<160;
        if(wary){a.mode='walk';a.remaining=Math.max(2,a.remaining);a.direction=a.x<fox.x?-1:1;}
        a.remaining-=dt;
        if(a.mode==='walk'){
          a.x=clamp(a.x+a.direction*a.pace*dt*(wary?1.7:1),a.minX,a.maxX);a.walkTime+=dt*.65;
          if(a.x<=a.minX||a.x>=a.maxX){a.direction*=-1;a.remaining=rand(4,8);}
          if(a.remaining<=0){a.mode=a.type===0?'drink':'rest';a.drinkTime=0;a.remaining=a.type===0?6:rand(3,6);}
        }else if(a.mode==='drink'){
          a.drinkTime=Math.min(6,a.drinkTime+dt);if(a.drinkTime>=6){a.mode='rest';a.remaining=2;}
        }else if(a.remaining<=0){a.mode='walk';a.remaining=rand(7,13);}
      });
    }
    function update(dt,enabled=true,clockDelta=dt){
      if(disposed)return;
      if(!enabled){cancel();return;}
      if(dt<=0)return;
      updateMissing(dt);updateDistant(dt);
      if(!refuges.available){cancel();return;}
      cooldown=Math.max(0,cooldown-Math.max(0,clockDelta));
      if(!event){if(cooldown<=0)begin();if(!event)return;}
      elapsed+=dt;const t=elapsed,e=event,bush=refuges.bush,tree=refuges.tree,rabbit=e.rabbit.actor;
      const recoverAt=e.ending?Math.max(8.6,e.ending.at+3):e.successful?18.8:17;
      phase=t<3.8?'enter':t<5.2?'sniff':t<9.6?'chase':t<10.9&&e.successful?'pounce':t<12.8?(e.successful?'caught':'search'):t<recoverAt?'retreat':'recover';
      fox.alpha=ease(t/.9)*(1-ease((t-(recoverAt-1.5))/1.5));fox.lift=0;fox.pose='walk';fox.bob=0;fox.lean=0;
      refuges.bush.sway=e.successful&&t>=9.6&&t<12?Math.sin((t-9.6)*19)*(1-ease((t-10.5)/1.5)):0;
      if(e.ending){
        const retreat=clamp((t-e.ending.at)/3);moveFox(along(curved(e.ending.from,e.start,-35),travel(retreat)));fox.alpha=e.ending.alpha*(1-ease(retreat));fox.lift=e.ending.lift*(1-ease(retreat));fox.pose=e.captured?'carry':'walk';phase=t<recoverAt?'retreat':'recover';
      }else if(t<3.8){moveFox(along(e.entryRoute,travel(t/3.8)));}
      else if(t<5.2){moveFox(e.stalk);fox.frame=8+Math.floor(t*2)%2;}
      else if(t<9.6){
        moveFox(along(e.chaseRoute,travel((t-5.2)/4.4)));
      }else if(e.successful&&t<10.9){
        const leap=clamp((t-9.6)/1.3);moveFox(mix(e.stop,e.capture,travel(leap)));fox.pose='pounce';fox.frame=Math.min(3,Math.floor(leap*4));fox.lift=Math.sin(leap*Math.PI)*fox.height*.24;
      }else if(t<12.8){
        if(e.successful){capture(e);moveFox(mix(e.capture,e.stop,travel((t-10.9)/1.9)));fox.pose='carry';}
        else{moveFox(e.stop);fox.frame=8+Math.floor(t*1.7)%2;}
      }else if(t<recoverAt){moveFox(along(e.exitRoute,travel((t-12.8)/(recoverAt-12.8))));fox.pose=e.captured?'carry':'walk';}
      // Size follows position in the scene: standing still must not inflate or shrink the fox.
      fox.scale=.35+.65*clamp((fox.y-e.start.y)/Math.max(1,e.stalk.y-e.start.y));
      if(!['sniff','search'].includes(phase)&&fox.pose!=='pounce'){
        fox.frame=(phase==='chase'?4:0)+Math.floor(fox.stride*4)%4;
        fox.bob=Math.sin(fox.stride*Math.PI*2)*fox.height*(phase==='chase'?.018:.006);
        fox.lean=phase==='chase'?fox.direction*.025:0;
      }
      if(e.successful&&!e.ending&&t>=10.9&&!e.captured)capture(e);
      fox.carrying=e.captured&&t<recoverAt;
      if(!e.captured&&t<recoverAt){
        const run=travel((t-1.25)/6.9);
        moveRunner(e.rabbit,along(e.preyRoute,run),t<.9?'watch':t<1.25?'alert':'run',1-ease((run-.98)/.02));
      }
      if(t<recoverAt)for(const entry of e.scatter){
        if(entry===e.squirrel)continue;
        const run=travel((t-entry.delay)/entry.duration);
        moveRunner(entry,along(entry.route,run),t<entry.delay-.35?'watch':t<entry.delay?'alert':'run',1-ease((run-.98)/.02));
      }
      if(t<recoverAt&&e.squirrel){
        const a=e.squirrel.actor;
        if(t<4.8){moveRunner(e.squirrel,along(e.climbRoute,travel((t-1.2)/3.6)),t<.85?'watch':t<1.2?'alert':'run');}
        else{place(a,e.treeBase);a.direction=tree.face;a.reaction.kind='climb';a.reaction.frame=Math.floor(t*5)%2;a.reaction.lift=ease((t-4.8)/2.4)*tree.height*.55;a.reaction.alpha=1-ease((t-6.2)/1.8);}
      }
      if(t>=recoverAt){
        // Retreat can be requested midway through an escape: resume from the actual location.
        if(!e.returning){
          e.returning=true;
          if(e.ending){
            e.preyRoute=curved(e.rabbit.home,{x:rabbit.x,y:rabbit.y},-20);
            e.scatter.forEach(entry=>{if(entry!==e.squirrel)entry.route=curved(entry.home,{x:entry.actor.x,y:entry.actor.y},20);});
          }
        }
        if(!e.captured){moveRunner(e.rabbit,along(e.preyRoute,1-travel((t-recoverAt)/4.2)),'run',ease((t-recoverAt)/.55));}
        for(const entry of e.scatter){if(entry===e.squirrel)continue;const a=entry.actor,age=t-recoverAt-entry.returnDelay;
          moveRunner(entry,along(entry.route,1-travel(age/4.2)),'run',ease(age/.55));}
        if(e.squirrel){const a=e.squirrel.actor;a.reaction.alpha=ease((t-recoverAt)/.8);a.reaction.lift=(1-ease((t-recoverAt)/1.8))*tree.height*.55;
          if(t>=recoverAt+1.8){a.reaction.kind='run';a.reaction.frame=Math.floor(t*8)%5;place(a,along(e.climbRoute,1-ease((t-recoverAt-1.8)/2.4)));}}
      }
      if(t>=recoverAt+5.4){lastOutcome=e.captured?'caught':'escaped';release(e.rabbit);e.scatter.forEach(release);event=null;fox.alpha=0;fox.carrying=false;phase='calm';elapsed=0;}
    }
    layout();
    return {fox,refuges,distant,update,cancel,startHunt:begin,endHunt:end,resize(){cancel();layout();},destroy(){cancel();missing.forEach((record,actor)=>{missing.delete(actor);release(record.entry);});disposed=true;},
      getStats:()=>({phase,elapsed,cooldown,encounters,successes,lastOutcome,absent:missing.size,preyIndex:event?habitat.actors.indexOf(event.rabbit.actor):null,active:!!event,available:refuges.available,fox:{...fox},refuges:{bush:{...refuges.bush},tree:{...refuges.tree}},
        distant:distant.map(a=>({type:a.type,layer:a.layer,x:a.x,y:a.y,size:a.size,mode:a.mode,frame:habitat.frame(a),visible:a.visible})),
        reactions:habitat.actors.map(a=>a.reaction?{type:a.type,x:a.x,y:a.y,...a.reaction}:null)})};
  }
  return {create,foxFrames:FOX,huntFrames:HUNT,fleeFrames:FLEE,reactionFrames:REACTIONS,propFrames:PROPS};
});
