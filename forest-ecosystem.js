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
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ease=x=>{const t=clamp(x);return t*t*(3-2*t);};
  const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  function create(habitat,options={}){
    const random=options.random||Math.random,rand=(a,b)=>a+random()*(b-a);
    let elapsed=0,cooldown=options.initialDelay??rand(14,20),phase='calm',event=null,encounters=0,disposed=false;
    const fox={x:0,y:0,height:0,alpha:0,direction:1,frame:0},refuges={available:false,bush:null,tree:null};
    function layout(){
      const v=habitat.view,span=v.right-v.left,unit=habitat.actorHeight(habitat.actors[1])/.42;
      refuges.available=v.bottom>=760&&span>300;
      refuges.bush={x:v.right-Math.max(65,span*.10),y:Math.min(850,v.bottom-55),height:Math.max(80,unit*.62)};
      refuges.tree={x:v.left+Math.max(65,span*.12),y:Math.min(805,v.bottom-110),height:Math.max(170,unit*1.35)};
      fox.height=unit*.62;
    }
    function dryPoint(actor,p){
      const v=habitat.view,h=habitat.actorHeight(actor,p.y),radius=h*.62;
      const bank=Math.max(H.waterRight(p.y-4),H.waterRight(p.y),H.waterRight(p.y+4));
      return {x:clamp(p.x,Math.max(v.left+h*.6,bank+radius+16),v.right-h*.6),y:clamp(p.y,Math.max(590,v.top+h+8),v.bottom-24)};
    }
    function place(actor,p){
      const q=dryPoint(actor,p);
      if(Math.abs(q.x-actor.x)>.1)actor.direction=q.x<actor.x?-1:1;
      actor.x=q.x;actor.y=q.y;
    }
    function hold(actor,kind){
      if(!actor)return null;
      const entry={actor,home:{x:actor.x,y:actor.y},direction:actor.direction};
      actor.reaction={kind,alpha:1,lift:0,frame:0};return entry;
    }
    function release(entry){
      if(!entry)return;
      const a=entry.actor;a.reaction=null;a.mode='rest';a.remaining=2;a.route=[];a.thirst=Math.max(8,a.thirst);
    }
    function cancel(){
      if(event){release(event.rabbit);release(event.squirrel);release(event.deer);event=null;cooldown=rand(10,16);}
      fox.alpha=0;phase='calm';elapsed=0;
    }
    function begin(){
      const bush=refuges.bush,tree=refuges.tree,v=habitat.view;
      const eligible=a=>['walk','rest'].includes(a.mode)&&!a.reaction;
      const rabbit=habitat.actors.find(a=>a.type===1&&eligible(a)&&a.y>=680&&a.x<bush.x-100&&a.x>v.left+fox.height*.8+130);
      if(!rabbit){cooldown=2.5;return;}
      const start={x:Math.max(480,v.left+fox.height*.8,rabbit.x-(v.right-v.left)*.48),y:Math.max(615,v.top+fox.height+12)};
      const squirrel=habitat.actors.filter(a=>a.type===2&&eligible(a)).sort((a,b)=>Math.hypot(a.x-tree.x,a.y-tree.y)-Math.hypot(b.x-tree.x,b.y-tree.y))[0];
      const deer=habitat.actors.find(a=>a.type===0&&eligible(a)&&Math.hypot(a.x-start.x,a.y-start.y)<650);
      const stalk={x:Math.max(start.x,rabbit.x-190),y:Math.max(700,rabbit.y-30)};
      event={start,stalk,stop:{x:bush.x-150,y:bush.y-30},treeBase:{x:tree.x-(squirrel?habitat.actorHeight(squirrel)*.30:0),y:tree.y},rabbit:hold(rabbit,'alert'),squirrel:hold(squirrel,'alert'),deer:hold(deer,'alert')};
      fox.x=start.x;fox.y=start.y;fox.alpha=0;fox.direction=1;elapsed=0;phase='enter';encounters++;
    }
    function moveFox(q){if(Math.abs(q.x-fox.x)>.1)fox.direction=q.x<fox.x?-1:1;fox.x=q.x;fox.y=q.y;}
    function update(dt,enabled=true){
      if(disposed)return;
      if(!enabled||!refuges.available){cancel();return;}
      if(dt<=0)return;
      if(!event){cooldown-=dt;if(cooldown<=0)begin();if(!event)return;}
      elapsed+=dt;const t=elapsed,e=event,bush=refuges.bush,tree=refuges.tree,rabbit=e.rabbit.actor;
      phase=t<3.8?'enter':t<5.2?'sniff':t<9.6?'chase':t<12.8?'search':t<17?'retreat':'recover';
      fox.alpha=ease(t/.9)*(1-ease((t-15.5)/1.5));
      if(t<3.8){moveFox(mix(e.start,e.stalk,ease(t/3.8)));fox.frame=Math.floor(t*5)%4;}
      else if(t<5.2){moveFox(e.stalk);fox.frame=8+Math.floor(t*2)%2;}
      else if(t<9.6){
        const run=ease((t-5.2)/3.6);place(rabbit,mix(e.rabbit.home,bush,run));
        rabbit.reaction={kind:'run',alpha:1-ease((run-.72)/.28),lift:0,frame:Math.floor(t*10)%4};
        const q=mix(e.stalk,e.stop,ease((t-5.2)/4.4));q.x=Math.min(q.x,rabbit.x-115);moveFox(q);fox.frame=4+Math.floor(t*9)%4;
      }else if(t<12.8){moveFox(e.stop);fox.frame=8+Math.floor(t*1.7)%2;}
      else if(t<17){moveFox(mix(e.stop,e.start,ease((t-12.8)/4.2)));fox.frame=Math.floor(t*5)%4;}
      if(t>=9.6&&t<17)rabbit.reaction.alpha=0;
      if(e.squirrel){
        const a=e.squirrel.actor;
        if(t<4.8){place(a,mix(e.squirrel.home,e.treeBase,ease((t-1.2)/3.6)));a.reaction.kind=t<1.2?'alert':'run';a.reaction.frame=Math.floor(t*11)%4;}
        else{place(a,e.treeBase);a.direction=1;a.reaction.kind='climb';a.reaction.frame=Math.floor(t*5)%2;a.reaction.lift=ease((t-4.8)/2.4)*tree.height*.55;a.reaction.alpha=1-ease((t-6.2)/1.8);}
      }
      if(e.deer){
        const a=e.deer.actor,target={x:e.deer.home.x+30,y:e.deer.home.y+20};
        place(a,mix(e.deer.home,target,ease((t-2)/2.5)));a.direction=e.start.x<a.x?-1:1;
        a.reaction.kind=t>2&&t<4.5?'run':'alert';a.reaction.frame=Math.floor(t*3)%4;
      }
      if(t>=17){
        const recover=ease((t-17)/4.2);place(rabbit,mix(bush,e.rabbit.home,recover));rabbit.reaction={kind:'run',alpha:ease((t-17)/.8),lift:0,frame:Math.floor(t*8)%4};
        if(e.squirrel){const a=e.squirrel.actor;a.reaction.alpha=ease((t-17)/.8);a.reaction.lift=(1-ease((t-17)/1.8))*tree.height*.55;
          if(t>=18.8){a.reaction.kind='run';a.reaction.frame=Math.floor(t*8)%4;place(a,mix(e.treeBase,e.squirrel.home,ease((t-18.8)/2.4)));}}
        if(e.deer){place(e.deer.actor,mix({x:e.deer.home.x+30,y:e.deer.home.y+20},e.deer.home,recover));e.deer.actor.reaction.kind='run';}
      }
      if(t>=21.2){release(e.rabbit);release(e.squirrel);release(e.deer);event=null;fox.alpha=0;phase='calm';elapsed=0;cooldown=rand(40,60);}
    }
    layout();
    return {fox,refuges,update,cancel,resize(){cancel();layout();},destroy(){cancel();disposed=true;},
      getStats:()=>({phase,elapsed,cooldown,encounters,active:!!event,available:refuges.available,fox:{...fox},refuges:{bush:{...refuges.bush},tree:{...refuges.tree}},
        reactions:habitat.actors.map(a=>a.reaction?{type:a.type,x:a.x,y:a.y,...a.reaction}:null)})};
  }
  return {create,foxFrames:FOX,reactionFrames:REACTIONS,propFrames:PROPS};
});
