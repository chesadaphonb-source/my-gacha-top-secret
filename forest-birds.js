/* Daytime prize ceremony: arrive from the right, circle the painted pond, return to the forest. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ForestBirds=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const H=typeof module==='object'&&module.exports?require('./forest-habitat.js'):root.ForestHabitat;
  const TAU=Math.PI*2,REVEAL_AT=23,DURATION=24.6;
  // Alpha bounds plus fixed chest anchors; the body stays registered while the wings move.
  const FRAMES=[[71,20,363,396,320,300],[569,96,364,320,820,300],[1031,181,490,235,1320,300],
    [70,645,416,265,320,767],[569,645,364,323,820,767],[1049,644,382,236,1320,767]];
  const clamp=x=>Math.max(0,Math.min(1,x));
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
  function sample(seconds){
    const t=Math.max(0,Number.isFinite(seconds)?seconds:0);
    return {progress:clamp(t/REVEAL_AT),phase:t<5.5?0:t<14?1:t<21.8?2:t<23?3:4,
      sunset:0,night:0,moonlight:0,fog:0,reveal:t>=REVEAL_AT};
  }
  function curve(a,b,va,vb,t,duration){
    const u=clamp(t),u2=u*u,u3=u2*u;
    return {x:(2*u3-3*u2+1)*a.x+(u3-2*u2+u)*duration*va.x+(-2*u3+3*u2)*b.x+(u3-u2)*duration*vb.x,
      y:(2*u3-3*u2+1)*a.y+(u3-2*u2+u)*duration*va.y+(-2*u3+3*u2)*b.y+(u3-u2)*duration*vb.y};
  }
  function birdPosition(p,seconds,width,height){
    const age=seconds-(p.delay||0),endAt=21.8;if(age<0||age>=endAt)return null;
    const v=H.cover(width,height),arrive=5.2+(p.arrival||0),depart=13.5+(p.departure||0);
    const phase=p.phase||0,radius=p.radius||1,rate=TAU*1.5/(depart-arrive),center={x:220,y:554+(p.lane||0)*12};
    const orbit=t=>({x:center.x+Math.cos(phase+t*rate)*82*radius,y:center.y+Math.sin(phase+t*rate)*24*radius});
    const velocity=t=>({x:-Math.sin(phase+t*rate)*82*radius*rate,y:Math.cos(phase+t*rate)*24*radius*rate});
    const start={x:v.right+80+(p.lane||0)*70,y:Math.max(v.top+60,365+(p.lane||0)*65)};
    const end={x:890+(p.lane||0)*260,y:477+(p.depth||0)*22},target=orbit(0),launch=orbit(depart-arrive);
    function point(t){
      if(t<arrive)return curve(start,target,{x:(target.x-start.x)/arrive*.85,y:20},velocity(0),t/arrive,arrive);
      if(t<depart)return orbit(t-arrive);
      return curve(launch,end,velocity(depart-arrive),{x:20,y:-8},(t-depart)/(endAt-depart),endAt-depart);
    }
    const q=point(age),before=point(Math.max(0,age-.025)),after=point(Math.min(endAt,age+.025));
    const vx=after.x-before.x,vy=after.y-before.y,ax=q.x-before.x,ay=q.y-before.y,bx=after.x-q.x,by=after.y-q.y;
    const bank=Math.max(-1,Math.min(1,Math.atan2(ax*by-ay*bx,ax*bx+ay*by)*8));
    const facing=Math.tanh(vx/(1.2*v.scale)),exit=smooth(depart,endAt,age),incoming=smooth(0,arrive,age);
    const size=age<arrive?1.05-.43*incoming:age<depart?.62:.62-.50*exit;
    return {x:v.x+q.x*v.scale,y:v.y+q.y*v.scale,worldX:q.x,worldY:q.y,
      size,alpha:age<depart?.96:.96*(1-smooth(.68,1,exit)),layer:age>=depart&&exit>.3?'far':'mid',
      stage:age<arrive?'arrive':age<depart?'circle':'depart',
      frame:Math.floor(age*(p.wingRate||8.5)+phase)%6,
      rotation:Math.atan2(vy,Math.max(.01,Math.abs(vx)))*facing*.28+bank*.2,scaleX:facing,scaleY:1-Math.abs(bank)*.08};
  }
  function create(canvas,options={}){
    const ctx=canvas?.getContext('2d'),env=options.environment||root,random=options.random||Math.random;
    const count=(env.innerWidth||1280)<700?9:16;
    const birds=Array.from({length:count},(_,i)=>({delay:i*.04,phase:i*.17+random()*.13,lane:i/(count-1),depth:random(),
      radius:.80+random()*.35,arrival:random()*.3-.15,departure:random()*.3-.15,wingRate:7.5+random()*3,body:28+random()*8}));
    let image=null,owned=false,disposed=false,revealed=false,painted=0,lastPhase=-1,frames=[],passes=[];
    let cache=[],cacheTime=-1,cacheWidth=0,cacheHeight=0;
    const source='assets/forest-birds-v2.png',assets=options.assets||env.WishAssets;
    if(assets){image=assets.get(source);assets.load(source).catch(()=>{if(!disposed)options.onAssetError?.(source);});}
    else if(env.Image){image=new env.Image();owned=true;image.onerror=()=>{if(!disposed)options.onAssetError?.(source);};image.src=source;}
    function positions(seconds){
      const width=env.innerWidth||1280,height=env.innerHeight||720;
      if(seconds!==cacheTime||width!==cacheWidth||height!==cacheHeight){
        cache=birds.map(p=>({bird:p,position:birdPosition(p,seconds,width,height)}));cacheTime=seconds;cacheWidth=width;cacheHeight=height;
      }
      return cache;
    }
    function flock(seconds,layer){
      if(disposed||revealed||!ctx)return;
      const v=H.cover(env.innerWidth||1280,env.innerHeight||720);
      positions(seconds).forEach(({bird,position:p})=>{
        if(!p||(layer!=='all'&&p.layer!==layer)||p.alpha<=0)return;
        const scale=bird.body*p.size*v.scale/220;
        ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.rotation);ctx.scale(p.scaleX,p.scaleY);ctx.globalAlpha=p.alpha;
        if(image?.complete&&image.naturalWidth){const f=FRAMES[p.frame];
          ctx.drawImage(image,f[0],f[1],f[2],f[3],(f[0]-f[4])*scale,(f[1]-f[5])*scale,f[2]*scale,f[3]*scale);
        }else{
          const size=bird.body*p.size*v.scale,wing=Math.sin(seconds*bird.wingRate+bird.phase)*size*.7;
          ctx.fillStyle='#96704c';ctx.beginPath();ctx.ellipse(0,0,size*.5,size*.27,0,0,TAU);ctx.fill();
          ctx.beginPath();ctx.moveTo(-size*.1,0);ctx.quadraticCurveTo(-size*.6,wing,-size*.85,wing*.85);ctx.lineTo(size*.1,0);ctx.fill();
        }
        ctx.restore();frames.push(p.frame);
      });
    }
    function paintLayer(layer,seconds,settings={}){
      if(disposed||!ctx)return;
      if(layer==='far'){frames=[];passes=[];}passes.push(layer);
      if(settings.revealed)revealed=true;
      flock(seconds,layer);
    }
    function paint(seconds,settings={}){
      if(disposed||!ctx)return;
      if(settings.revealed)revealed=true;
      lastPhase=revealed?5:sample(seconds).phase;painted++;
      if(!settings.layered){frames=[];passes=[];flock(seconds,'all');}
    }
    return {available:!!ctx,duration:DURATION,sample,paint,paintLayer,emissionPatches:()=>[],
      getStats:()=>({mode:'day',birds:birds.length,bats:0,particles:0,frames:[...frames],passes:[...passes],phase:lastPhase,painted,disposed,
        imagesReady:!!(image?.complete&&image.naturalWidth),flight:cache.filter(p=>p.position).map(p=>({...p.position}))}),
      destroy(){if(disposed)return;disposed=true;cache=[];if(owned&&image){image.onload=null;image.onerror=null;}}
    };
  }
  return {create,sample,birdPosition,frames:FRAMES,revealAt:REVEAL_AT,duration:DURATION};
});
