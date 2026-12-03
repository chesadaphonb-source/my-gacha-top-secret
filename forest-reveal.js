/* Sunset, sleeping wildlife, grass-born fireflies and a layered six-frame bat chase. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ForestReveal=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const TAU=Math.PI*2,DURATION=24.6,REVEAL_AT=23;
  const Habitat=typeof module==='object'&&module.exports?require('./forest-habitat.js'):root.ForestHabitat;
  // Source bounds and body anchors measured on the 1254-square atlas. Body stays fixed while wings move.
  // Last two fields select the atlas and the scale reference, preserving body size across sheets.
  const BAT_FRAMES=[[0,0,600,627,345,372,0,600],[600,0,654,627,322,372,0,600],[0,0,887,887,440,475,1,900],[0,627,600,627,345,333,0,600],[600,627,654,627,322,333,0,600],[887,0,887,887,450,450,1,900]];
  const clamp=value=>Math.max(0,Math.min(1,value));
  const smooth=(a,b,value)=>{const t=clamp((value-a)/(b-a));return t*t*(3-2*t);};
  function sample(seconds){
    const t=Math.max(0,Number.isFinite(seconds)?seconds:0);
    return {progress:clamp(t/REVEAL_AT),phase:t<6?0:t<12?1:t<18?2:t<21.5?3:4,
      sunset:smooth(0,3,t),night:smooth(3.2,10.5,t),rise:smooth(6,12,t),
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
    const pond=project(220,560),orbit=age=>({x:pond.x+Math.cos(p.phase+age*2)*64*view.scale,y:pond.y+Math.sin(p.phase+age*2)*17*view.scale});
    const origin=project(580+p.lane*650,465),start={x:Math.max(width*.12,Math.min(width*.88,origin.x)),y:Math.max(height*.2,Math.min(height*.53,origin.y))};
    let x,y,size,alpha,layer;
    if(t<3){
      const a=smooth(0,3,t),target=orbit(0),bend={x:(start.x+target.x)*.5,y:Math.min(start.y,target.y)-height*.06};
      x=(1-a)**2*start.x+2*(1-a)*a*bend.x+a*a*target.x;y=(1-a)**2*start.y+2*(1-a)*a*bend.y+a*a*target.y;
      size=.14+a*.26;alpha=smooth(0,.65,t)*(.36+a*.35);layer='far';
    }else if(t<6){
      ({x,y}=orbit(t-3));size=.40+Math.sin((t-3)*Math.PI/3)*.06;alpha=.71;layer='mid';
    }else{
      const a=smooth(6,10.3,t),launch=orbit(3),end={x:width*(1.2+p.depth*.18),y:height*(.12+p.lane*.8)},bend={x:width*.48,y:height*(.18+p.lane*.55)};
      x=(1-a)**2*launch.x+2*(1-a)*a*bend.x+a*a*end.x;y=(1-a)**2*launch.y+2*(1-a)*a*bend.y+a*a*end.y;
      y+=Math.sin((t-6)*2+p.phase)*height*.025*Math.sin(Math.PI*a);
      size=.40+a*(.6+p.depth*.3);alpha=.71+a*.29;layer=a<.42?'mid':'near';
    }
    return {x,y,size,alpha,layer,frame:Math.floor(t*(11+p.depth*4)+p.phase)%6,rotation:Math.cos(t*2+p.phase)*.07};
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
    const bats=Array.from({length:mobile?12:22},(_,i)=>({delay:i*.065+random()*.12,lane:.15+(i%5)*.14+random()*.04,depth:random(),phase:random()*TAU}));
    const clouds=Array.from({length:8},(_,i)=>({x:(i%4+.5)/4,y:(Math.floor(i/4)+.5)/2,phase:random()*TAU}));
    const images=[];let disposed=false,lastPhase=-1,painted=0,lastFrames=[],skippedReveal=null,passOrder=[];
    function load(src){
      if(!env.Image)return null;
      const image=new env.Image();image.onerror=()=>{if(!disposed)options.onAssetError?.(src);};images.push(image);image.src=src;return image;
    }
    const backdrop=load('assets/forest-sunset-v1.png'),atlases=[load('assets/forest-bats-v1.png'),load('assets/forest-bats-extra-v1.png')];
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
      const sky=ctx.createLinearGradient(0,0,0,height);
      sky.addColorStop(0,`rgba(26,21,57,${state.night*.45})`);sky.addColorStop(.5,`rgba(124,58,56,${state.sunset*.11})`);sky.addColorStop(1,`rgba(4,24,25,${state.night*.43})`);
      ctx.fillStyle=sky;ctx.fillRect(0,0,width,height);
      // The disc descends into the distant hills; clipping keeps it behind the horizon.
      if(seconds>.9&&seconds<6.2){
        const scale=Math.max(width/1672,height/941),ox=(width-1672*scale)/2,oy=(height-941*scale)/2,t=smooth(.9,6.2,seconds);
        ctx.save();ctx.translate(ox,oy);ctx.scale(scale,scale);ctx.beginPath();ctx.moveTo(480,0);ctx.lineTo(810,0);ctx.lineTo(810,393);ctx.lineTo(750,405);ctx.lineTo(700,395);ctx.lineTo(650,407);ctx.lineTo(600,414);ctx.lineTo(480,420);ctx.closePath();ctx.clip();
        const x=620+t*32,y=301+t*143,alpha=smooth(.9,2,seconds)*(1-smooth(5.4,6.2,seconds));
        const glow=ctx.createRadialGradient(x,y,0,x,y,95);glow.addColorStop(0,`rgba(255,174,87,${alpha*.65})`);glow.addColorStop(1,'rgba(255,150,70,0)');ctx.fillStyle=glow;ctx.fillRect(x-95,y-95,190,190);
        ctx.beginPath();ctx.arc(x,y,25,0,TAU);ctx.fillStyle=`rgba(255,209,132,${alpha})`;ctx.fill();ctx.restore();
      }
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
      bats.forEach(p=>{
        const q=batPosition(p,seconds,width,height);if(!q||layer!=='all'&&q.layer!==layer)return;
        const {frame,x,y}=q,size=((mobile?26:30)+p.depth*(mobile?52:83))*q.size,f=BAT_FRAMES[frame],atlas=atlases[f[6]];lastFrames.push(frame);
        ctx.save();ctx.globalAlpha=q.alpha*fade;ctx.translate(x,y);ctx.rotate(q.rotation);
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
        evening(REVEAL_AT,{sunset:1,night:1},width,height);
        if(skippedReveal===null)skippedReveal=seconds<REVEAL_AT;
        const age=Math.max(0,settings.age||0),skipped=skippedReveal;
        if(!skipped)flock(seconds,width,height,1-smooth(0,1.3,age),settings.layered?'near':'all');else lastFrames=[];
        afterglow(age,width,height,skipped);passOrder.push('near');ctx.restore();return;
      }
      evening(seconds,state,width,height);swarmVeil(seconds,state,width,height);swarmParticles(seconds,width,height,settings.layered?'near':'all');flock(seconds,width,height,1,settings.layered?'near':'all');passOrder.push('near');
      ctx.restore();
    }
    function paintLayer(layer,seconds,settings={}){
      if(disposed||!ctx)return;if(layer==='far'){lastFrames=[];passOrder=[];}passOrder.push(layer);
      if(settings.revealed){if(seconds>=REVEAL_AT&&skippedReveal!==true)flock(seconds,env.innerWidth||1280,env.innerHeight||720,1-smooth(0,1.3,settings.age||0),layer);return;}
      const width=env.innerWidth||1280,height=env.innerHeight||720;swarmParticles(seconds,width,height,layer);flock(seconds,width,height,1,layer);
    }
    function emissionPatches(){
      return roots.map(root=>{const origin=groundOrigin(root,env.innerWidth||1280,env.innerHeight||720);return{x:origin.worldX,y:origin.worldY+2,width:32+root.depth*22,height:5+root.depth*7};});
    }
    return {available:!!ctx,duration:DURATION,sample,paint,get backdrop(){return backdrop;},
      paintLayer,emissionPatches,
      getStats:()=>({particles:motes.length,bats:bats.length,frames:[...lastFrames],passes:[...passOrder],phase:lastPhase,painted,disposed,color:valid,imagesReady:images.length===3&&images.every(image=>image.complete&&image.naturalWidth>0)}),
      destroy(){if(disposed)return;disposed=true;images.forEach(image=>{image.onload=null;image.onerror=null;});}};
  }
  return {create,sample,motePosition,groundOrigin,batPosition,batFrames:BAT_FRAMES,duration:DURATION,revealAt:REVEAL_AT};
});
