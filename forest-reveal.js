/* Sunset, sleeping wildlife, grass-born fireflies and a layered six-frame bat chase. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ForestReveal=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const TAU=Math.PI*2,DURATION=24.6,REVEAL_AT=23;
  const Habitat=typeof module==='object'&&module.exports?require('./forest-habitat.js'):root.ForestHabitat;
  const Forest=typeof module==='object'&&module.exports?require('./forest-scene.js'):root.ForestScene;
  // Source bounds and body anchors measured on the 1254-square atlas. Body stays fixed while wings move.
  // Last two fields select the atlas and the scale reference, preserving body size across sheets.
  const BAT_FRAMES=[[0,0,600,627,345,372,0,600],[600,0,654,627,322,372,0,600],[0,0,887,887,440,475,1,900],[0,627,600,627,345,333,0,600],[600,627,654,627,322,333,0,600],[887,0,887,887,450,450,1,900]];
  const clamp=value=>Math.max(0,Math.min(1,value));
  const smooth=(a,b,value)=>{const t=clamp((value-a)/(b-a));return t*t*(3-2*t);};
  function sample(seconds){
    const t=Math.max(0,Number.isFinite(seconds)?seconds:0);
    return {progress:clamp(t/REVEAL_AT),phase:t<6?0:t<12?1:t<18?2:t<21.5?3:4,
      sunset:smooth(0,3,t),night:smooth(3.2,10.5,t),moonlight:smooth(7,12,t),rise:smooth(6,12,t),
      cover:smooth(10,14.5,t)*(1-smooth(18,22.7,t)),chase:smooth(18,22.7,t),
      fog:.025*smooth(4,9,t),reveal:t>=REVEAL_AT};
  }
  function motePosition(p,seconds,width,height){
    const rise=smooth(6+p.delay,11.3+p.delay,seconds),flee=smooth(18+p.u*2.4+p.delay*.25,19.9+p.u*2.4+p.delay*.25,seconds),origin=groundOrigin(p,width,height);
    const x=origin.x*(1-rise)+p.u*width*rise+Math.sin(seconds*.85+p.phase)*(7+p.depth*11)*rise;
    // The first part of every path rises out of the grass, even for a low screen destination.
    const targetY=p.v*height,controlY=origin.y-Math.max(height*.24,(origin.y-targetY)*.55);
    const y=(1-rise)*(1-rise)*origin.y+2*(1-rise)*rise*controlY+rise*rise*targetY+Math.cos(seconds*.7+p.phase)*9*rise;
    const endX=width*(1.15+p.depth*.5),endY=p.v<.5?-height*(.18+p.depth*.3):height*(1.18+p.depth*.3);
    return {x:x*(1-flee)+endX*flee,y:y*(1-flee)+endY*flee,rise,flee,glimmer:smooth(5.4+p.delay,6.3+p.delay,seconds)};
  }
  function groundOrigin(p,width,height){
    const r=p.root||p,view=Habitat.cover(width,height),depth=clamp(r.depth||0);
    const y=Math.max(615,Math.min(view.bottom-10,Math.max(view.top+25,Habitat.height*(.65+depth*.25)+(r.ground??.5)*18)));
    const x=Math.max(view.left+5,Math.min(view.right-5,Math.max(view.left+(view.right-view.left)*r.u,Habitat.waterRight(y)+18)));
    return {x:view.x+x*view.scale,y:view.y+y*view.scale,worldX:x,worldY:y,depth};
  }
  function batPosition(p,seconds,width,height){
    const t=seconds-12-p.delay*.55;if(t<0||t>10.3)return null;
    const view=Habitat.cover(width,height),project=(x,y)=>({x:view.x+x*view.scale,y:view.y+y*view.scale});
    // Flight follows the actual pond in image space. It can leave a portrait crop while foraging.
    const pond=project(220,560),rate=(p.orbitRate??2)*(p.clockwise===false?-1:1),radius=p.radius??1;
    const orbit=age=>({x:pond.x+Math.cos(p.phase+age*rate)*64*radius*view.scale,y:pond.y+Math.sin(p.phase+age*rate)*17*radius*view.scale});
    const orbitVelocity=age=>({x:-Math.sin(p.phase+age*rate)*rate*64*radius*view.scale,y:Math.cos(p.phase+age*rate)*rate*17*radius*view.scale});
    const origin=project(580+p.lane*650,465),start={x:Math.max(width*.12,Math.min(width*.88,origin.x)),y:Math.max(height*.2,Math.min(height*.53,origin.y))};
    const arrive=3+(p.arrival??0),depart=6+(p.departure??0),target=orbit(0),launch=orbit(depart-arrive);
    const end={x:width*(1.2+p.depth*.18),y:height*(.12+p.lane*.8)};
    // Hermite tangents carry velocity across approach, foraging and departure without stopping at a waypoint.
    function curve(a,b,va,vb,u,duration){
      const u2=u*u,u3=u2*u,h0=2*u3-3*u2+1,h1=u3-2*u2+u,h2=-2*u3+3*u2,h3=u3-u2;
      return {x:h0*a.x+h1*duration*va.x+h2*b.x+h3*duration*vb.x,y:h0*a.y+h1*duration*va.y+h2*b.y+h3*duration*vb.y};
    }
    function point(age){
      let q;
      if(age<arrive)q=curve(start,target,{x:(target.x-start.x)/arrive*.65,y:(target.y-start.y)/arrive*.3},orbitVelocity(0),clamp(age/arrive),arrive);
      else if(age<depart)q=orbit(age-arrive);
      else q=curve(launch,end,orbitVelocity(depart-arrive),{x:(end.x-launch.x)/(10.3-depart)*1.2,y:0},clamp((age-depart)/(10.3-depart)),10.3-depart);
      const flutter=p.flutter??p.phase,envelope=smooth(0,.6,age)*(1-smooth(9.8,10.3,age));
      q.x+=Math.sin(age*3.2+flutter)*2.5*view.scale*envelope;q.y+=Math.sin(age*5.3+flutter)*3.5*view.scale*envelope;
      return q;
    }
    const q=point(t),before=point(Math.max(0,t-.025)),after=point(Math.min(10.3,t+.025));
    const vx=after.x-before.x,vy=after.y-before.y,ax=q.x-before.x,ay=q.y-before.y,bx=after.x-q.x,by=after.y-q.y;
    const bank=Math.max(-1,Math.min(1,Math.atan2(ax*by-ay*bx,ax*bx+ay*by)*8));
    const facing=Math.tanh(vx/(1.5*view.scale)),rotation=Math.atan2(vy,Math.max(.01,Math.abs(vx)))*facing*.35+bank*.23;
    let size,alpha,layer;
    if(t<arrive){const a=smooth(0,arrive,t);size=.14+a*.26;alpha=smooth(0,.65,t)*(.36+a*.35);layer='far';}
    else if(t<depart){size=.40+Math.sin((t-arrive)*Math.PI/(depart-arrive))**2*.06;alpha=.71;layer='mid';}
    else{const a=smooth(depart,10.3,t);size=.40+a*(.6+p.depth*.3);alpha=.71+a*.29;layer=a<.42?'mid':'near';}
    const wingRate=p.wingRate??(11+p.depth*4),flap=t*wingRate+p.phase+Math.sin(t*3+p.phase)*.18;
    return {...q,size,alpha,layer,frame:Math.floor(flap)%6,rotation,scaleX:facing,scaleY:1-Math.abs(bank)*.1};
  }
  function create(canvas,options={}){
    const ctx=canvas?.getContext('2d'),env=options.environment||root,random=options.random||Math.random;
    const valid=/^#[\da-f]{6}$/i.test(options.color||'')?options.color:'#d8b65d';
    const rgb=[1,3,5].map(i=>parseInt(valid.slice(i,i+2),16));
    const color=alpha=>`rgba(${rgb.join(',')},${clamp(alpha)})`,warm=alpha=>`rgba(255,225,135,${clamp(alpha)})`;
    const mobile=(env.innerWidth||1280)<700,count=mobile?180:360,columns=Math.ceil(Math.sqrt(count*(env.innerWidth||1280)/(env.innerHeight||720))),rows=Math.ceil(count/columns);
    const rootColumns=mobile?3:6,roots=Array.from({length:rootColumns*3},(_,i)=>({u:(i%rootColumns+.5)/rootColumns,depth:(Math.floor(i/rootColumns)+.5)/3,ground:random()}));
    const motes=Array.from({length:count},(_,i)=>({u:(i%columns+.15+random()*.7)/columns,v:(Math.floor(i/columns)+.15+random()*.7)/rows,delay:random()*.7,depth:random(),size:1+random()*2.3,phase:random()*TAU}));
    motes.forEach((p,i)=>{p.root=roots[Math.min(2,Math.floor(p.depth*3))*rootColumns+i%rootColumns];});
    const bats=Array.from({length:mobile?12:22},(_,i)=>({delay:i*.065+random()*.12,lane:.15+(i%5)*.14+random()*.04,depth:random(),phase:(random()*TAU+i*.47)%TAU,
      orbitRate:1.5+random()*.9,clockwise:i%3!==0,radius:.78+random()*.36,arrival:random()*.5-.25,departure:random()*.5-.25,flutter:random()*TAU,wingRate:9.5+random()*5}));
    const clouds=Array.from({length:8},(_,i)=>({x:(i%4+.5)/4,y:(Math.floor(i/4)+.5)/2,phase:random()*TAU}));
    const images=[],ownedImages=[];let disposed=false,lastPhase=-1,painted=0,lastFrames=[],skippedReveal=null,passOrder=[],flockCache=[],flockTime=-1,flockWidth=0,flockHeight=0;
    let skyStats={stars:0,moonlight:0};
    function load(src){
      const cache=options.assets||env.WishAssets;
      if(cache){const image=cache.get(src);images.push(image);cache.load(src).catch(()=>{if(!disposed)options.onAssetError?.(src);});return image;}
      if(!env.Image)return null;
      const image=new env.Image();image.onerror=()=>{if(!disposed)options.onAssetError?.(src);};images.push(image);ownedImages.push(image);image.src=src;return image;
    }
    const backdrop=load('assets/forest-sunset-v1.png'),nightBackdrop=load('assets/forest-night-v1.png'),atlases=[load('assets/forest-bats-v1.png'),load('assets/forest-bats-extra-v1.png')];
    // These sky coordinates match the night painting and avoid the branches, hills and meadow.
    const stars=Forest.skyStars;
    // Cache a soft glow once on browsers; test/no-canvas environments use the gradient fallback.
    const flare=env.document?.createElement?.('canvas'),flareCtx=flare?.getContext?.('2d');
    if(flareCtx){flare.width=64;flare.height=64;const g=flareCtx.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,240,174,.82)');g.addColorStop(.15,'rgba(255,220,111,.38)');g.addColorStop(1,'rgba(255,205,90,0)');flareCtx.fillStyle=g;flareCtx.fillRect(0,0,64,64);}
    function spark(x,y,size,alpha,glow=false){
      if(glow){
        if(flareCtx){ctx.save();ctx.globalAlpha=alpha;ctx.drawImage(flare,x-size*7,y-size*7,size*14,size*14);ctx.restore();}
        else{const g=ctx.createRadialGradient(x,y,0,x,y,size*7);g.addColorStop(0,warm(alpha*.55));g.addColorStop(1,warm(0));ctx.fillStyle=g;ctx.fillRect(x-size*7,y-size*7,size*14,size*14);}
      }
      ctx.beginPath();ctx.arc(x,y,size,0,TAU);ctx.fillStyle=warm(alpha);ctx.fill();
    }
    function evening(seconds,state,width,height){
      const moonlight=Math.max(state.moonlight||0,options.night?1:0);
      const sky=ctx.createLinearGradient(0,0,0,height);
      sky.addColorStop(0,`rgba(10,20,48,${state.night*(.45-moonlight*.3)})`);sky.addColorStop(.5,`rgba(124,58,56,${state.sunset*.11*(1-moonlight)})`);sky.addColorStop(1,`rgba(4,24,25,${state.night*(.43-moonlight*.28)})`);
      ctx.fillStyle=sky;ctx.fillRect(0,0,width,height);
      // The disc descends into the distant hills; clipping keeps it behind the horizon.
      if(!options.night&&seconds>.9&&seconds<6.2){
        const scale=Math.max(width/1672,height/941),ox=(width-1672*scale)/2,oy=(height-941*scale)/2,t=smooth(.9,6.2,seconds);
        ctx.save();ctx.translate(ox,oy);ctx.scale(scale,scale);ctx.beginPath();ctx.moveTo(480,0);ctx.lineTo(810,0);ctx.lineTo(810,393);ctx.lineTo(750,405);ctx.lineTo(700,395);ctx.lineTo(650,407);ctx.lineTo(600,414);ctx.lineTo(480,420);ctx.closePath();ctx.clip();
        const x=620+t*32,y=301+t*143,alpha=smooth(.9,2,seconds)*(1-smooth(5.4,6.2,seconds));
        const glow=ctx.createRadialGradient(x,y,0,x,y,95);glow.addColorStop(0,`rgba(255,174,87,${alpha*.65})`);glow.addColorStop(1,'rgba(255,150,70,0)');ctx.fillStyle=glow;ctx.fillRect(x-95,y-95,190,190);
        ctx.beginPath();ctx.arc(x,y,25,0,TAU);ctx.fillStyle=`rgba(255,209,132,${alpha})`;ctx.fill();ctx.restore();
      }
    }
    function nightSky(seconds,moonlight,width,height){
      moonlight=Math.max(moonlight,options.night?1:0);
      skyStats={stars:0,moonlight};if(moonlight<=0)return;
      const view=Habitat.cover(width,height);
      ctx.save();ctx.translate(view.x,view.y);ctx.scale(view.scale,view.scale);ctx.globalCompositeOperation='lighter';
      stars.forEach(([x,y],i)=>{
        const screenX=view.x+x*view.scale,screenY=view.y+y*view.scale;
        if(screenX<0||screenX>width||screenY<0||screenY>height)return;
        skyStats.stars++;
        const shimmer=.30+.22*Math.sin(seconds*(.5+i*.035)+i*1.9),radius=i%3===0?1.45:.85;
        ctx.fillStyle=`rgba(202,226,255,${moonlight*shimmer})`;ctx.beginPath();ctx.arc(x,y,radius,0,TAU);ctx.fill();
        if(i%3===0){ctx.fillRect(x-.35,y-3.4,.7,6.8);ctx.fillRect(x-3.4,y-.35,6.8,.7);}
      });
      const glow=ctx.createRadialGradient(1087,185,24,1087,185,85),alpha=moonlight*(.045+Math.sin(seconds*.35)*.008);
      glow.addColorStop(0,`rgba(202,226,255,${alpha})`);glow.addColorStop(1,'rgba(202,226,255,0)');ctx.fillStyle=glow;ctx.fillRect(1002,100,170,170);ctx.restore();
    }
    function swarmVeil(seconds,state,width,height){
      if(seconds<6)return;
      // Warm overlapping bokeh clouds obscure the meadow across the whole frame at the peak.
      clouds.forEach(p=>{
        const x=p.x*width+Math.sin(seconds*.3+p.phase)*22,y=p.y*height,r=Math.max(width*.24,height*.30),g=ctx.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,warm(state.cover*.27));g.addColorStop(.5,`rgba(116,137,48,${state.cover*.16})`);g.addColorStop(1,warm(0));ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
      });
      ctx.fillStyle=`rgba(24,42,24,${state.cover*.40})`;ctx.fillRect(0,0,width,height);
    }
    function swarmParticles(seconds,width,height,layer='all'){
      if(seconds<5.4)return;
      ctx.save();ctx.globalCompositeOperation='lighter';
      motes.forEach((p,i)=>{
        const q=motePosition(p,seconds,width,height);if(q.glimmer===0||q.flee>=1)return;
        const plane=q.rise<.16||p.depth<.32?'far':p.depth<.72?'mid':'near';if(layer!=='all'&&plane!==layer)return;
        const size=p.size*(.55+p.depth*1.3),alpha=(.40+p.depth*.48)*q.glimmer*(1-q.flee*.8);
        spark(q.x,q.y,size,alpha,!!flareCtx||i%3===0);
        if(p.depth>.87){ctx.beginPath();ctx.ellipse(q.x-size,q.y,size*.9,size*.38,Math.sin(seconds*13+p.phase),0,TAU);ctx.fillStyle=warm(alpha*.35);ctx.fill();}
      });ctx.restore();
    }
    function fallbackBat(size,frame){
      const lift=[-.62,-.10,.26,.48,.12,-.32][frame]*size;
      ctx.beginPath();ctx.moveTo(-size*.08,0);ctx.quadraticCurveTo(-size*.35,lift,-size*.62,lift);ctx.lineTo(-size*.39,lift+size*.17);ctx.quadraticCurveTo(-size*.18,lift+size*.04,0,size*.12);ctx.quadraticCurveTo(size*.25,lift+size*.04,size*.48,lift+size*.18);ctx.lineTo(size*.64,lift);ctx.quadraticCurveTo(size*.31,lift,size*.09,0);ctx.closePath();ctx.fillStyle='#34273f';ctx.fill();ctx.beginPath();ctx.ellipse(size*.04,0,size*.12,size*.19,.4,0,TAU);ctx.fill();
    }
    function flock(seconds,width,height,fade=1,layer='all'){
      if(seconds!==flockTime||width!==flockWidth||height!==flockHeight){
        const dt=seconds-flockTime,previous=flockCache;
        flockCache=bats.map((p,index)=>{
          const q=batPosition(p,seconds,width,height),last=previous[index];
          if(q&&last&&dt>0&&dt<.25){
            q.rotation=last.rotation+(q.rotation-last.rotation)*(1-Math.exp(-dt*10));
            q.scaleX=last.scaleX+(q.scaleX-last.scaleX)*(1-Math.exp(-dt*12));
          }
          return q;
        });
        flockTime=seconds;flockWidth=width;flockHeight=height;
      }
      bats.forEach((p,index)=>{
        const q=flockCache[index];if(!q||layer!=='all'&&q.layer!==layer)return;
        const {frame,x,y}=q,size=((mobile?26:30)+p.depth*(mobile?52:83))*q.size,f=BAT_FRAMES[frame],atlas=atlases[f[6]];lastFrames.push(frame);
        ctx.save();ctx.globalAlpha=q.alpha*fade;ctx.translate(x,y);ctx.rotate(q.rotation);ctx.scale(q.scaleX,q.scaleY);
        ctx.filter=q.layer==='far'?'blur(.45px)':'none';
        if(atlas?.complete&&atlas.naturalWidth){const scale=size/f[7];ctx.drawImage(atlas,f[0],f[1],f[2],f[3],-f[4]*scale,-f[5]*scale,f[2]*scale,f[3]*scale);}
        else fallbackBat(size,frame);
        ctx.restore();
      });
    }
    function afterglow(age,width,height,skip){
      if(age>3.3)return;
      const fade=1-smooth(1.1,3.3,age);
      motes.slice(0,mobile?22:40).forEach((p,i)=>{const x=p.u*width+Math.sin(age+p.phase)*18,y=p.v*height+age*16;spark(x,y,p.size*.6,fade*(skip?.16:.48),i%8===0);});
      const r=Math.min(width,height)*(.10+Math.min(age,1)*.18),g=ctx.createRadialGradient(width*.5,height*.4,0,width*.5,height*.4,r);
      g.addColorStop(0,color(skip?0:Math.max(0,1-age)*.16));g.addColorStop(1,color(0));ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
    }
    function paint(seconds,settings={}){
      if(disposed||!ctx)return;
      const width=Math.max(1,env.innerWidth||1280),height=Math.max(1,env.innerHeight||720),state=sample(seconds);
      lastPhase=settings.revealed?5:state.phase;painted++;
      if(!settings.layered){lastFrames=[];passOrder=[];}
      ctx.save();
      if(settings.revealed){
        evening(REVEAL_AT,{sunset:1,night:1,moonlight:1},width,height);
        if(!settings.layered)nightSky(seconds,1,width,height);
        if(skippedReveal===null)skippedReveal=seconds<REVEAL_AT;
        const age=Math.max(0,settings.age||0),skipped=skippedReveal;
        if(!skipped)flock(seconds,width,height,1-smooth(0,1.3,age),settings.layered?'near':'all');else lastFrames=[];
        afterglow(age,width,height,skipped);passOrder.push('near');ctx.restore();return;
      }
      evening(seconds,state,width,height);if(!settings.layered)nightSky(seconds,state.moonlight,width,height);swarmVeil(seconds,state,width,height);swarmParticles(seconds,width,height,settings.layered?'near':'all');flock(seconds,width,height,1,settings.layered?'near':'all');passOrder.push('near');
      ctx.restore();
    }
    function paintLayer(layer,seconds,settings={}){
      if(disposed||!ctx)return;if(layer==='far'){lastFrames=[];passOrder=[];}passOrder.push(layer);
      if(layer==='far')nightSky(seconds,settings.revealed?1:sample(seconds).moonlight,env.innerWidth||1280,env.innerHeight||720);
      if(settings.revealed){if(seconds>=REVEAL_AT&&skippedReveal!==true)flock(seconds,env.innerWidth||1280,env.innerHeight||720,1-smooth(0,1.3,settings.age||0),layer);return;}
      const width=env.innerWidth||1280,height=env.innerHeight||720;swarmParticles(seconds,width,height,layer);flock(seconds,width,height,1,layer);
    }
    function emissionPatches(){
      return roots.map(root=>{const origin=groundOrigin(root,env.innerWidth||1280,env.innerHeight||720);return{x:origin.worldX,y:origin.worldY+2,width:32+root.depth*22,height:5+root.depth*7};});
    }
    return {available:!!ctx,duration:DURATION,sample,paint,get backdrop(){return backdrop;},get nightBackdrop(){return nightBackdrop;},
      paintLayer,emissionPatches,
      getStats:()=>({particles:motes.length,bats:bats.length,frames:[...lastFrames],passes:[...passOrder],phase:lastPhase,painted,disposed,color:valid,sky:{...skyStats},imagesReady:images.length===4&&images.every(image=>image?.complete&&image.naturalWidth>0)}),
      destroy(){if(disposed)return;disposed=true;flockCache=[];ownedImages.forEach(image=>{image.onload=null;image.onerror=null;});}};
  }
  return {create,sample,motePosition,groundOrigin,batPosition,batFrames:BAT_FRAMES,duration:DURATION,revealAt:REVEAL_AT};
});
