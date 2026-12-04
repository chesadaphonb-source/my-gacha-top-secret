/* Image-space shoreline, dry-foot navigation and eight-pose drinking behavior. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ForestHabitat=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const WIDTH=1672,HEIGHT=941;
  // Traced from forest-clearing-v1.png, in source-image pixels, clockwise along the bank.
  const WATER=[[0,550],[108,551],[158,544],[232,545],[290,548],[344,549],[365,554],[336,568],[317,583],[282,602],[233,617],[182,635],[123,655],[60,672],[0,678]];
  // Ground zones are expressed in the same image coordinates as the shoreline.
  const REGIONS={rear:{left:450,right:1540,top:536,bottom:584},front:{top:590},pond:WATER};
  const SPECIES=[{name:'deer',fps:4,walkFeet:.50,drinkFeet:.39},{name:'rabbit',fps:6,walkFeet:.60,drinkFeet:.38},{name:'squirrel',fps:7,walkFeet:.53,drinkFeet:.34}];
  const DRINK_FRAMES=[
    [[25,12,211,258],[277,39,212,231],[529,76,220,193],[781,111,220,158],[25,375,219,160],[278,375,213,160],[530,347,220,188],[785,283,211,253]],
    [[23,570,190,203],[272,584,201,189],[525,616,209,157],[777,646,213,132],[21,875,211,133],[276,875,211,133],[530,838,204,168],[785,810,194,196]],
    [[22,1039,214,216],[274,1049,218,205],[529,1054,221,200],[780,1059,216,196],[23,1311,213,207],[274,1316,213,201],[527,1315,221,202],[780,1314,216,203]]
  ];
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const depthAt=y=>clamp((y-590)/(HEIGHT-590),0,1);
  const perspective=y=>.84+depthAt(y)*.32;
  function cover(width,height){
    const scale=Math.max(width/WIDTH,height/HEIGHT),x=(width-WIDTH*scale)/2,y=(height-HEIGHT*scale)/2;
    return {scale,x,y,left:-x/scale,right:(width-x)/scale,top:-y/scale,bottom:(height-y)/scale};
  }
  function waterRight(y){
    let right=-Infinity;
    for(let i=0;i<WATER.length;i++){
      const a=WATER[i],b=WATER[(i+1)%WATER.length];
      if(y>=Math.min(a[1],b[1])&&y<=Math.max(a[1],b[1])){
        if(a[1]===b[1])right=Math.max(right,a[0],b[0]);
        else right=Math.max(right,a[0]+(y-a[1])/(b[1]-a[1])*(b[0]-a[0]));
      }
    }
    return right;
  }
  function bankRight(y,depth=4){
    let right=Math.max(waterRight(y-depth),waterRight(y),waterRight(y+depth));
    WATER.forEach(p=>{if(p[1]>=y-depth&&p[1]<=y+depth)right=Math.max(right,p[0]);});
    return right;
  }
  function feetAreDry(feet){return feet.left>bankRight(feet.y,feet.depth);}
  function drinkingPose(seconds){
    if(seconds<1.2)return Math.min(3,Math.floor(seconds/.3));
    if(seconds<4.8)return 4+Math.floor((seconds-1.2)/.38)%2;
    return seconds<5.4?6:7;
  }
  function create(width,height,options={}){
    const random=options.random||Math.random,rand=(a,b)=>a+random()*(b-a);
    let view,unit,occupant=null,blockedSteps=0;
    const actors=[
      {type:0,x:470,y:607,size:.95,rate:.009,direction:-1,thirst:2},
      {type:1,x:1370,y:696,size:.42,rate:.020,direction:-1,thirst:12},
      {type:2,x:525,y:802,size:.40,rate:.027,direction:1,thirst:19},
      {type:1,x:1270,y:856,size:.49,rate:.022,direction:-1,thirst:38},
      {type:2,x:735,y:687,size:.28,rate:.024,direction:1,thirst:51}
    ].map((a,i)=>({...a,layer:'front',phase:i*.9,walkTime:i*.17,mode:i===1?'rest':'walk',remaining:rand(3,8),turns:0,drinks:0,drinkTime:0,route:[],
      ...(a.type===0?{patrolIndex:0,patrolStops:0,patrolTarget:null}:{})}));
    const actorHeight=(actor,y=actor.y)=>unit*actor.size*perspective(y);
    function feet(actor,mode=actor.mode,x=actor.x,y=actor.y){
      const radius=actorHeight(actor,y)*SPECIES[actor.type][mode==='drink'?'drinkFeet':'walkFeet'];
      return {left:x-radius,right:x+radius,y,depth:2};
    }
    function dryMinimum(actor,y){return Math.max(view.left+actorHeight(actor,y)*.55,bankRight(y)+actorHeight(actor,y)*SPECIES[actor.type].walkFeet+8);}
    function fit(actor){
      const h=actorHeight(actor);
      actor.y=clamp(actor.y,Math.max(REGIONS.front.top,view.top+h+8),view.bottom-24);
      actor.x=clamp(actor.x,dryMinimum(actor,actor.y),view.right-h*.55);
      actor.home={x:actor.x,y:actor.y};
    }
    function resize(w,h){
      view=cover(w,h);unit=Math.min(h*.23,Math.max(95,w*.12))/view.scale;
      occupant=null;
      actors.forEach(actor=>{if(['approach','drink','leave'].includes(actor.mode)){actor.mode='rest';actor.remaining=2;actor.thirst=rand(4,12);actor.route=[];}if(actor.type===0)actor.patrolTarget=null;fit(actor);});
    }
    function beginPatrol(actor){
      const h=actorHeight(actor),left=Math.max(440,view.left+h*.65),right=view.right-h*.65;
      const bottom=Math.max(REGIONS.front.top,Math.min(800,view.bottom-30));
      const top=Math.min(bottom,Math.max(635,view.top+h+12));
      // Keep the large deer in the near meadow, away from the small rear wildlife.
      const stops=[[.42,.22],[.82,.58],[.62,.92],[.24,.72],[.10,.18]];
      const point=stops[actor.patrolIndex%stops.length];actor.patrolIndex=(actor.patrolIndex+1)%stops.length;
      const y=top+(bottom-top)*point[1],x=left+Math.max(0,right-left)*point[0];
      actor.patrolTarget={x:clamp(x,dryMinimum(actor,y)+8,view.right-actorHeight(actor,y)*.6),y};
    }
    function pondVisible(){const x=view.x+waterRight(607)*view.scale;return x>18&&x<width-80;}
    function beginVisit(actor){
      const h=actorHeight(actor,607),frames=DRINK_FRAMES[actor.type],sip=frames[4];
      const mouthOffset=(sip[0]+sip[2]-128)*h/frames[0][3];
      const y=607,edge=waterRight(y),contact={x:edge-.5,y:y-1};
      const drinkX=contact.x+mouthOffset;
      // The nose may reach over the bank; all four feet remain on the grass.
      if(!feetAreDry(feet(actor,'drink',drinkX,y)))return false;
      const stageX=Math.max(drinkX,bankRight(y)+h*SPECIES[actor.type].walkFeet+9);
      const corridor=Math.max(actor.x,390+Math.max(h,actorHeight(actor))*.56);
      if(corridor>view.right-h*.55||stageX<view.left+h*.55)return false;
      actor.home={x:actor.x,y:actor.y};actor.stageX=stageX;actor.drinkX=drinkX;actor.contact=contact;actor.corridor=corridor;
      actor.route=[{x:corridor,y:actor.y},{x:corridor,y},{x:stageX,y}];actor.mode='approach';occupant=actor;
      if(actor.type===0){actor.patrolStops=0;actor.patrolTarget=null;}
      return true;
    }
    function move(actor,target,step){
      const dx=target.x-actor.x,dy=target.y-actor.y,distance=Math.hypot(dx,dy),amount=Math.min(step,distance);
      if(distance<.001)return true;
      const x=actor.x+dx/distance*amount,y=actor.y+dy/distance*amount;
      if(!feetAreDry(feet(actor,'walk',x,y))){blockedSteps++;actor.mode='rest';actor.remaining=2;actor.route=[];actor.thirst=10;if(occupant===actor)occupant=null;return false;}
      if(Math.abs(dx)>.1)actor.direction=dx<0?-1:1;
      actor.x=x;actor.y=y;actor.walkTime+=amount/(actor.rate*WIDTH);
      return distance<=step+.001;
    }
    function updateActor(actor,dt,allowDrink){
      actor.thirst-=dt;
      if(actor.mode==='drink'){
        actor.drinkTime=Math.min(6,actor.drinkTime+dt);
        const t=actor.drinkTime,blend=t<1.2?clamp(t/1.2,0,1):t<4.8?1:1-clamp((t-4.8)/1.2,0,1);
        actor.x=actor.stageX+(actor.drinkX-actor.stageX)*(blend*blend*(3-2*blend));
        if(t>=6){actor.drinks++;actor.mode='leave';actor.route=[{x:actor.corridor,y:actor.y},{x:actor.corridor,y:actor.home.y},{...actor.home}];}
        return;
      }
      if(actor.mode==='approach'||actor.mode==='leave'){
        const target=actor.route[0];
        if(target&&move(actor,target,actor.rate*WIDTH*2*perspective(actor.y)*dt))actor.route.shift();
        if(!actor.route.length&&actor.mode==='approach'){actor.mode='drink';actor.direction=-1;actor.drinkTime=0;}
        else if(!actor.route.length&&actor.mode==='leave'){actor.mode='rest';actor.remaining=rand(2,4);actor.thirst=actor.type===0?rand(70,110):rand(24,46);occupant=null;}
        return;
      }
      const canVisit=actor.type!==0||actor.drinks===0||actor.patrolStops>=2;
      if(allowDrink&&canVisit&&actor.thirst<=0&&!occupant&&pondVisible()&&beginVisit(actor))return;
      actor.remaining-=dt;
      if(actor.type===0){
        if(actor.mode==='walk'){
          if(!actor.patrolTarget)beginPatrol(actor);
          if(move(actor,actor.patrolTarget,actor.rate*WIDTH*1.2*perspective(actor.y)*dt)){
            actor.patrolTarget=null;actor.patrolStops++;actor.mode='rest';actor.remaining=rand(4,8);
          }else if(actor.mode!=='walk')actor.patrolTarget=null;
        }else if(actor.remaining<=0){actor.mode='walk';beginPatrol(actor);}
        return;
      }
      if(actor.mode==='walk'){
        const min=dryMinimum(actor,actor.y),max=view.right-actorHeight(actor)*.55;
        const next=clamp(actor.x+actor.direction*actor.rate*WIDTH*perspective(actor.y)*dt,min,max);
        actor.walkTime+=dt;actor.x=next;
        if(next<=min||next>=max){actor.direction*=-1;actor.turns++;actor.mode='rest';actor.remaining=rand(2,5);}
        else if(actor.remaining<=0){actor.mode='rest';actor.remaining=rand(2.5,6);}
      }else if(actor.remaining<=0){actor.mode='walk';actor.remaining=rand(4,10);if(random()<.15){actor.direction*=-1;actor.turns++;}}
    }
    function frame(actor){return actor.mode==='drink'?4+drinkingPose(actor.drinkTime):['walk','approach','leave'].includes(actor.mode)?Math.floor(actor.walkTime*SPECIES[actor.type].fps)%4:0;}
    resize(width,height);
    return {actors,actorHeight,feet,frame,get view(){return view;},resize(w,h){width=w;height=h;resize(w,h);},
      interrupt(actor){
        // A startled drinker must release the shared bank and step onto dry walking footing.
        if(occupant===actor)occupant=null;
        actor.mode='rest';actor.remaining=2;actor.route=[];actor.drinkTime=0;actor.thirst=Math.max(8,actor.thirst||0);
        if(actor.type===0)actor.patrolTarget=null;
        actor.x=clamp(actor.x,dryMinimum(actor,actor.y),view.right-actorHeight(actor)*.55);
      },
      update(dt,allowDrink=true){if(dt<=0)return;actors.forEach(actor=>{if(!actor.reaction)updateActor(actor,dt,allowDrink);});},
      getStats:()=>({pondVisible:pondVisible(),blockedSteps,actors:actors.map(a=>({type:a.type,species:SPECIES[a.type].name,x:a.x/WIDTH,y:a.y/HEIGHT,mode:a.mode,direction:a.direction,frame:frame(a),turns:a.turns,drinks:a.drinks,feet:feet(a),contact:a.mode==='drink'?{...a.contact}:null}))})};
  }
  return {create,cover,depthAt,perspective,regions:REGIONS,water:WATER,width:WIDTH,height:HEIGHT,species:SPECIES,drinkingFrames:DRINK_FRAMES,feetAreDry,waterRight};
});
