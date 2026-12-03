/* Open meadow with independent, grounded animal walk cycles. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ForestScene = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const Habitat = typeof module === 'object' && module.exports ? require('./forest-habitat.js') : root.ForestHabitat;
  const Ecosystem = typeof module === 'object' && module.exports ? require('./forest-ecosystem.js') : root.ForestEcosystem;
  // Measured alpha bounds of each sprite. Rows need not be perfectly spaced by the image generator.
  const FRAMES = [
    [[20,17,323,325],[420,17,285,325],[746,17,318,326],[1145,17,284,325]],
    [[44,429,276,246],[411,421,266,255],[742,405,298,232],[1144,422,272,254]],
    [[24,764,318,263],[391,763,312,265],[746,759,319,269],[1106,768,321,261]]
  ];
  const SPECIES = Habitat.species;
  const SLEEP_FRAMES=[[[49,17,339,384],[461,72,347,324],[886,139,336,249]],[[57,462,305,300],[472,530,311,227],[900,584,302,171]],[[15,842,374,347],[451,877,346,310],[887,951,310,249]]];
  const SLEEP_EXTRA=[[[32,128,443,360],[530,158,455,331]],[[40,626,436,315],[537,696,435,243]],[[36,1066,449,372],[534,1087,445,351]]];
  // Fixed positions in clear sky, above the hills and outside the painted branches.
  const NIGHT_STARS=[[989,40],[1012,84],[907,122],[1276,172],[1188,202],[809,205],[915,261],[736,300],[830,64],[900,50],[945,97],[1128,85],[1196,112],[882,183],[966,225],[1038,290],[1132,302],[1214,260],[807,283],[858,321],[982,338],[1060,359]];
  // Existing boulders are re-painted at their ground depth, so animals can pass behind them.
  const ROCKS=[
    {id:'left-boulder',depth:909,points:[[56,858],[71,832],[91,818],[120,804],[148,798],[181,800],[209,809],[234,824],[254,848],[266,875],[232,894],[178,907],[105,901],[65,880]]},
    {id:'right-boulder',depth:941,points:[[1375,902],[1387,876],[1412,856],[1445,840],[1480,834],[1516,837],[1550,852],[1575,873],[1588,914],[1557,941],[1393,941]]}
  ];
  const GRASS=[{x:318,y:624,width:68,height:7},{x:910,y:670,width:58,height:6},{x:600,y:767,width:82,height:10},{x:1270,y:805,width:76,height:12},{x:394,y:892,width:80,height:15},{x:1150,y:922,width:110,height:18}];
  function create(canvas, options = {}) {
    const env = options.environment || root, ctx = canvas?.getContext('2d');
    const inert = { available: false, start() {}, pause() {}, destroy() {}, paint() {}, setSpeed() {}, getStats: () => ({ running: false }) };
    if (!ctx) return inert;
    const random = options.random || Math.random, rand = (a,b) => a + random() * (b-a);
    const media = env.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reduced = !!media?.matches, running = false, requested = options.autoStart !== false, disposed = false;
    let frameId = 0, lastTime = null, width = 1280, height = 720, time = 0, speed = 1;
    const camera={x:0,y:0,targetX:0,targetY:0};
    let renderOrder=[];
    let duskImage=null,duskBlend=0;
    let nightBlend=0,nightImage=null,moonlightBlend=0;
    let ambientNight=!!options.night,ambientBlend=ambientNight?1:0,visibleStars=0;
    let lastSettings={};
    const habitat=Habitat.create(width,height,{random});
    const ecosystem=options.ecosystem===false?null:Ecosystem?.create(habitat,{random,initialDelay:options.encounterDelay,successChance:options.huntSuccessChance});
    const imageHandlers = [], actors = habitat.actors, flies = [], leaves = [], mist = [];
    function load(src) {
      const cache=options.assets||env.WishAssets;
      if(cache){
        const image=cache.get(src);
        cache.load(src).then(()=>{if(!disposed&&!running)paint(0,lastSettings);},()=>{if(!disposed)options.onAssetError?.(src);});
        return image;
      }
      if (!env.Image) return null;
      const image = new env.Image();
      image.onload = () => { if (!disposed && !running) paint(0,lastSettings); };
      image.onerror = () => { if (!disposed) options.onAssetError?.(src); };
      imageHandlers.push(image); image.src = src; return image;
    }
    const background = load('assets/forest-clearing-v1.png'), atlas = load('assets/forest-animals-v2.png'), drinkingAtlas = load('assets/forest-drinking-v1.png'), foreground = load('assets/forest-foreground-v1.png');
    const sleepAtlas=load('assets/forest-sleep-v1.png');
    const sleepExtraAtlas=load('assets/forest-sleep-extra-v1.png');
    const ambientNightImage=load('assets/forest-night-v1.png');
    const ecologyAtlas=load('assets/forest-ecosystem-v1.png');
    const huntAtlas=load('assets/forest-fox-hunt-v1.png');
    const fleeAtlas=load('assets/forest-flee-v1.png');
    let lastHuntStatus='';
    const huntReady=()=>!!(ecosystem&&!disposed&&!reduced&&!ambientNight&&!lastSettings.ritual&&nightBlend<=.1&&[ecologyAtlas,huntAtlas,fleeAtlas].every(image=>image?.complete&&image.naturalWidth));
    function notifyHunt(){
      const s=ecosystem?.getStats(),key=[huntReady(),s?.active,s?.phase].join(':');
      if(key!==lastHuntStatus){lastHuntStatus=key;options.onHuntChange?.();}
    }
    function resize() {
      width = Math.max(1, env.innerWidth || 1280); height = Math.max(1, env.innerHeight || 720);
      const dpr = Math.min(env.devicePixelRatio || 1, width < 700 ? 1.5 : 2);
      canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr); ctx.setTransform(dpr,0,0,dpr,0,0);
      habitat.resize(width,height);
      ecosystem?.resize();
      if (!running) paint(0,lastSettings);
    }
    for (let i=0;i<(env.innerWidth<700?24:45);i++) flies.push({ x:random(), y:.42+random()*.52, phase:random()*TAU, size:rand(.7,1.9) });
    for (let i=0;i<12;i++) leaves.push({ x:random(), y:random(), angle:random()*TAU, size:rand(3,7), depth:i%3 });
    for (let i=0;i<10;i++) mist.push({ x:random(), y:random(), phase:random()*TAU, size:rand(.18,.4) });
    function polygon(points) {
      ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();
    }
    function paintWater() {
      if(!background?.complete||!background.naturalWidth)return;
      ctx.save();
      ctx.save();polygon(Habitat.water);ctx.clip();
      // Refraction moves the original water texture by less than two source pixels.
      for(let y=546;y<679;y+=3){
        const offset=Math.sin(time*1.8+y*.16)*1.2+Math.sin(time*.8+y*.06)*.45;
        ctx.drawImage(background,0,y+offset,380,3,0,y,380,3);
        if(duskBlend>0){ctx.save();ctx.globalAlpha=duskBlend;ctx.drawImage(duskImage,0,(y+offset)/Habitat.height*duskImage.naturalHeight,380/Habitat.width*duskImage.naturalWidth,3/Habitat.height*duskImage.naturalHeight,0,y,380,3);ctx.restore();}
        if(moonlightBlend>0){ctx.save();ctx.globalAlpha=moonlightBlend;ctx.drawImage(nightImage,0,(y+offset)/Habitat.height*nightImage.naturalHeight,380/Habitat.width*nightImage.naturalWidth,3/Habitat.height*nightImage.naturalHeight,0,y,380,3);ctx.restore();}
      }
      for(let i=0;i<24;i++){
        const y=554+i*4.7,x=40+(i*47)%270+Math.sin(time*.7+i)*4;
        ctx.globalAlpha=.10+(Math.sin(time*1.4+i)+1)*.10;ctx.strokeStyle=moonlightBlend>.5?(i%3?'#d7efff':'#8bbbdc'):(i%3?'#fff8cc':'#bbd7c1');ctx.lineWidth=.7;
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+5,y+Math.sin(time+i),x+12+i%4*3,y);ctx.stroke();
      }
      const rings=[{x:167,y:585},{x:89,y:630}];
      actors.filter(a=>!a.sleepProgress&&a.mode==='drink'&&a.drinkTime>=1.2&&a.drinkTime<4.8).forEach(a=>rings.push(a.contact));
      rings.forEach((point,i)=>{for(let n=0;n<3;n++){
        const phase=(time*.45+n/3+i*.2)%1;
        ctx.globalAlpha=(1-phase)*.35;ctx.lineWidth=.65;ctx.strokeStyle='#fbf1c6';ctx.beginPath();ctx.ellipse(point.x,point.y,2+phase*19,.7+phase*4.1,0,0,TAU);ctx.stroke();
      }});
      ctx.restore();
      // Thin streams and spray follow the two painted cascades, without moving the rocks.
      const falls=[[[142,501],[163,505],[177,528],[163,530],[153,514]],[[184,520],[215,520],[234,546],[210,549],[199,533]]];
      falls.forEach((points,i)=>{
        ctx.save();polygon(points);ctx.clip();ctx.strokeStyle='#fffce5';ctx.lineWidth=1.2;
        for(let n=0;n<9;n++){
          const flow=(time*.65+n/9)%1,x=points[0][0]+4+(n%4)*6+flow*9,y=points[0][1]+flow*30;
          ctx.globalAlpha=.14+Math.sin(flow*Math.PI)*.18;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+2,y+4,x+3,y+8);ctx.stroke();
        }
        ctx.restore();
      });
      ctx.restore();
    }
    function worldSpace(){const view=habitat.view;ctx.translate(view.x,view.y);ctx.scale(view.scale,view.scale);}
    function paintDistance(){
      ctx.save();worldSpace();
      ctx.globalAlpha=(1-duskBlend*.7)*(1-moonlightBlend);
      const haze=ctx.createLinearGradient(0,420,0,720);
      haze.addColorStop(0,'rgba(247,235,183,.03)');haze.addColorStop(.4,'rgba(247,235,183,.12)');haze.addColorStop(1,'rgba(247,235,183,0)');
      ctx.fillStyle=haze;ctx.fillRect(0,420,Habitat.width,300);ctx.restore();
    }
    function paintNightStars(){
      visibleStars=0;if(moonlightBlend<=0||(lastSettings.ritual&&lastSettings.layers?.far))return;
      const view=habitat.view;ctx.save();worldSpace();ctx.globalCompositeOperation='lighter';
      NIGHT_STARS.forEach(([x,y],i)=>{
        const sx=view.x+x*view.scale,sy=view.y+y*view.scale;if(sx<0||sx>width||sy<0||sy>height)return;
        visibleStars++;const shimmer=.28+Math.sin(time*(.45+i*.013)+i*1.7)*.14;
        ctx.globalAlpha=moonlightBlend*shimmer;ctx.fillStyle='#d5eaff';ctx.beginPath();ctx.arc(x,y,i%5===0?1.3:.75,0,TAU);ctx.fill();
        if(i%7===0){ctx.fillRect(x-.3,y-2.5,.6,5);ctx.fillRect(x-2.5,y-.3,5,.6);}
      });ctx.restore();
    }
    function paintLeaves(layer){
      leaves.forEach((leaf,i)=>{
        if(leaf.depth!==layer)return;
        const depth=.55+layer*.4,x=((leaf.x+time*.003*depth)%1)*width-camera.x*layer*3,y=((leaf.y+time*.006*depth)%1)*height;
        ctx.save();ctx.translate(x,y);ctx.rotate(leaf.angle+Math.sin(time*.3+i));ctx.globalAlpha=.16+layer*.12;
        ctx.fillStyle=i%2?'#9ca861':'#b4ac63';ctx.beginPath();ctx.ellipse(0,0,leaf.size*depth,leaf.size*.35*depth,0,0,TAU);ctx.fill();ctx.restore();
      });
    }
    function paintGrass(patch){
      ctx.save();ctx.globalAlpha=.35+Habitat.depthAt(patch.y)*.35;
      for(let i=0;i<15;i++){
        const x=patch.x+(i/14-.5)*patch.width,y=patch.y+Math.sin(i*2.2)*2,h=patch.height*(.45+(.5+.5*Math.sin(i*1.9))*.55);
        const sway=Math.sin(time*.65+i*.7)*h*.12;
        ctx.strokeStyle=['#728247','#a4aa56','#536f3e'][i%3];ctx.lineWidth=.75+Habitat.depthAt(patch.y)*.6;
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+sway,y-h*.6,x+sway+Math.sin(i)*h*.3,y-h);ctx.stroke();
      }
      ctx.restore();
    }
    function paintRock(rock){
      if(!background?.complete||!background.naturalWidth)return;
      ctx.save();ctx.beginPath();
      const points=rock.points,last=points[points.length-1];ctx.moveTo((last[0]+points[0][0])/2,(last[1]+points[0][1])/2);
      points.forEach((p,i)=>{const next=points[(i+1)%points.length];ctx.quadraticCurveTo(p[0],p[1],(p[0]+next[0])/2,(p[1]+next[1])/2);});ctx.closePath();ctx.clip();
      ctx.drawImage(background,0,0,Habitat.width,Habitat.height,0,0,Habitat.width,Habitat.height);
      if(duskBlend>0){ctx.globalAlpha=duskBlend;ctx.drawImage(duskImage,0,0,duskImage.naturalWidth,duskImage.naturalHeight,0,0,Habitat.width,Habitat.height);}
      if(moonlightBlend>0){ctx.globalAlpha=moonlightBlend;ctx.drawImage(nightImage,0,0,nightImage.naturalWidth,nightImage.naturalHeight,0,0,Habitat.width,Habitat.height);}
      ctx.restore();
    }
    function paintAnimal(actor){
      const reaction=actor.reaction,visible=(reaction?.alpha??1)*(actor.opacity??1);if(visible<=0)return;
      const fleeing=reaction?.kind==='run'&&fleeAtlas?.complete&&fleeAtlas.naturalWidth;
      const index=reaction?.kind==='run'?reaction.frame%4:habitat.frame(actor),drinking=index>=4,frames=drinking?Habitat.drinkingFrames[actor.type]:FRAMES[actor.type],frameIndex=drinking?index-4:index;
      const image=drinking?drinkingAtlas:atlas,frame=frames[frameIndex],bodyHeight=habitat.actorHeight(actor)*(reaction?.scale??1),depth=Habitat.depthAt(actor.y);
      const scale=bodyHeight/(drinking?frames[0][3]:Math.max(...frames.map(f=>f[3])));
      const w=frame[2]*scale,h=frame[3]*scale,x=actor.x,baseline=actor.y;
      const asleep=actor.sleepProgress>0&&sleepAtlas?.complete&&sleepAtlas.naturalWidth;
      const walking=!asleep&&(reaction?.kind==='run'||['walk','approach','leave'].includes(actor.mode));
      const bob=walking?(actor.type===1?[0,-.8,-4.5,0][frameIndex]*bodyHeight*.015:Math.sin(actor.walkTime*SPECIES[actor.type].fps*Math.PI)*Math.min(2,bodyHeight*.01)):drinking?0:Math.sin(time*1.7+actor.phase)*.6;
      // A broad soft shadow and a small contact shadow anchor the feet to the grass.
      ctx.save();ctx.translate(x,baseline+1);ctx.scale(1,.14);
      const radius=bodyHeight*.47,shadow=ctx.createRadialGradient(0,0,0,0,0,radius);
      shadow.addColorStop(0,`rgba(32,57,26,${(.19+depth*.08)*visible})`);shadow.addColorStop(.5,`rgba(32,57,26,${.10*visible})`);shadow.addColorStop(1,'rgba(32,57,26,0)');
      ctx.fillStyle=shadow;ctx.fillRect(-radius,-radius,radius*2,radius*2);ctx.restore();
      ctx.save();ctx.globalAlpha=(.12+depth*.08)*visible;ctx.fillStyle='#304c29';ctx.beginPath();ctx.ellipse(x,baseline+1,bodyHeight*.23,Math.max(1.3,bodyHeight*.014),0,0,TAU);ctx.fill();ctx.restore();
      const special=reaction&&reaction.kind!=='run'&&!asleep&&ecologyAtlas?.complete&&ecologyAtlas.naturalWidth;
      if(fleeing&&!asleep){
        const f=Ecosystem.fleeFrames[actor.type][reaction.frame%5],s=bodyHeight/Math.max(...Ecosystem.fleeFrames[actor.type].map(p=>p[3]));
        ctx.save();ctx.translate(x,baseline-(reaction.lift||0));ctx.scale(actor.direction,1);ctx.globalAlpha=visible;
        ctx.filter=actor.opacity<.8?'saturate(.72) contrast(.9) blur(.35px)':'none';
        ctx.drawImage(fleeAtlas,f[0],f[1],f[2],f[3],(f[0]-f[4])*s,(f[1]-f[5])*s,f[2]*s,f[3]*s);ctx.restore();
      }
      if(special){
        const f=reaction.kind==='climb'?Ecosystem.reactionFrames.climb[reaction.frame%2]:actor.type===0?Ecosystem.reactionFrames.deer:actor.type===1?Ecosystem.reactionFrames.rabbit:Ecosystem.reactionFrames.climb[0];
        const size=bodyHeight*(actor.type===1?1.12:1),s=size/f[3];
        ctx.save();ctx.translate(x,baseline-(reaction.lift||0));ctx.scale(actor.direction,1);ctx.globalAlpha=visible;
        ctx.drawImage(ecologyAtlas,f[0],f[1],f[2],f[3],(f[0]-f[4])*s,(f[1]-f[5])*s,f[2]*s,f[3]*s);ctx.restore();
      }
      if(!special&&!fleeing&&image?.complete&&image.naturalWidth&&(!asleep||actor.sleepProgress<.15)){
        ctx.save();ctx.translate(x,baseline+bob-(reaction?.lift||0));ctx.scale(actor.direction,1);
        ctx.globalAlpha=visible*(.90+depth*.10)*(asleep?Math.max(0,1-actor.sleepProgress/.15):1);ctx.filter=actor.opacity<.8?'saturate(.72) contrast(.9) blur(.35px)':`saturate(${.84+depth*.16}) contrast(${.96+depth*.04}) blur(${(1-depth)*.20}px)`;
        const anchor=(frameIndex%4+.5)*image.naturalWidth/4;
        ctx.drawImage(image,frame[0],frame[1],frame[2],frame[3],(frame[0]-anchor)*scale,-h,w,h);ctx.restore();
      }
      if(asleep){
        const frames=SLEEP_FRAMES[actor.type],extraReady=sleepExtraAtlas?.complete&&sleepExtraAtlas.naturalWidth;
        const cycle=((actor.sleepTime||0)*(.40+actor.phase*.025))%4,sequence=[2,3,4,3,2],step=Math.floor(cycle);
        const sleeping=actor.sleepProgress>=1&&extraReady,pose=Math.min(2,actor.sleepProgress*2),first=sleeping?sequence[step]:Math.floor(pose),second=sleeping?sequence[step+1]:Math.min(2,first+1),blend=sleeping?cycle-step:pose-first;
        const breath=1+Math.sin(time*1.6+actor.phase)*.005*actor.sleepProgress;
        const drawPose=(i,alpha)=>{if(alpha<=0)return;const extra=i>=3,image=extra?sleepExtraAtlas:sleepAtlas,f=extra?SLEEP_EXTRA[actor.type][i-3]:frames[i],anchor=extra?(i-3+.5)*image.naturalWidth/2:(i+.5)*image.naturalWidth/3;
          const scale=bodyHeight/frames[0][3]*(extra?frames[2][2]/f[2]:1);
          ctx.save();ctx.translate(x,baseline);ctx.scale(actor.direction,breath);ctx.globalAlpha=visible*alpha*(.90+depth*.10)*Math.min(1,actor.sleepProgress/.15);ctx.filter=`saturate(${.82+depth*.16-moonlightBlend*.2}) brightness(${(.86+depth*.08)*(1-moonlightBlend*.22)})`;
          ctx.drawImage(image,f[0],f[1],f[2],f[3],(f[0]-anchor)*scale,-f[3]*scale,f[2]*scale,f[3]*scale);ctx.restore();};
        drawPose(first,1-blend);drawPose(second,blend);
      }
      // Fine blades overlap the soles without hiding the drinking pose.
      paintGrass({x,y:baseline+2,width:bodyHeight*.65,height:Math.min(5,bodyHeight*.04)});
    }
    function paintRefuge(){
      const prop=ecosystem.refuges.bush,f=Ecosystem.propFrames.bush,s=prop.height/f[3],anchor=f[0]+f[2]/2;
      ctx.save();ctx.translate(prop.x,prop.y+2);ctx.scale(1,.15);
      const radius=prop.height*.85,shade=ctx.createRadialGradient(0,0,0,0,0,radius);shade.addColorStop(0,'rgba(25,48,23,.22)');shade.addColorStop(1,'rgba(25,48,23,0)');ctx.fillStyle=shade;ctx.fillRect(-radius,-radius,radius*2,radius*2);ctx.restore();
      ctx.save();ctx.translate(prop.x,prop.y);ctx.rotate(Math.sin(time*.7)*.006+(prop.sway||0)*.035);ctx.filter=`saturate(${1-moonlightBlend*.25}) brightness(${1-moonlightBlend*.4})`;
      ctx.drawImage(ecologyAtlas,f[0],f[1],f[2],f[3],(f[0]-anchor)*s,-prop.height,f[2]*s,f[3]*s);ctx.restore();
      if(Math.abs(prop.sway||0)>.05){for(let i=0;i<6;i++){
        const angle=time*3+i*1.8,x=prop.x+Math.sin(angle)*prop.height*.55,y=prop.y-prop.height*.65-Math.abs(Math.sin(angle*.7))*prop.height*.3;
        ctx.save();ctx.globalAlpha=Math.abs(prop.sway)*.6;ctx.fillStyle=i%2?'#8caa46':'#c3c969';ctx.beginPath();ctx.ellipse(x,y,3,1.2,angle,0,TAU);ctx.fill();ctx.restore();
      }}
      paintGrass({x:prop.x,y:prop.y+3,width:prop.height*1.25,height:9});
    }
    function paintMeadowHaze(){
      ctx.save();ctx.translate(950,590);ctx.scale(1,.17);
      const haze=ctx.createRadialGradient(0,0,0,0,0,650);
      haze.addColorStop(0,moonlightBlend>.5?'rgba(156,190,218,.055)':'rgba(225,236,210,.085)');haze.addColorStop(1,'rgba(225,236,210,0)');ctx.fillStyle=haze;ctx.fillRect(-650,-650,1300,1300);ctx.restore();
    }
    function paintFox(){
      const fox=ecosystem.fox;if(fox.alpha<=0)return;
      const hunting=(fox.pose==='pounce'||fox.pose==='carry')&&huntAtlas?.complete&&huntAtlas.naturalWidth;
      const f=hunting?Ecosystem.huntFrames[fox.pose][fox.frame%4]:Ecosystem.foxFrames[fox.frame],image=hunting?huntAtlas:ecologyAtlas,height=fox.height*fox.scale,s=height/(hunting?280:205);
      ctx.save();ctx.globalAlpha=fox.alpha;ctx.translate(fox.x,fox.y);ctx.scale(1,.14);
      const shadow=ctx.createRadialGradient(0,0,0,0,0,height*.6);shadow.addColorStop(0,'rgba(32,57,26,.25)');shadow.addColorStop(1,'rgba(32,57,26,0)');ctx.fillStyle=shadow;ctx.fillRect(-height*.6,-height*.6,height*1.2,height*1.2);ctx.restore();
      ctx.save();ctx.globalAlpha=fox.alpha;ctx.translate(fox.x,fox.y-(fox.lift||0));ctx.scale(fox.direction,1);
      ctx.drawImage(image,f[0],f[1],f[2],f[3],(f[0]-f[4])*s,(f[1]-f[5])*s,f[2]*s,f[3]*s);ctx.restore();
    }
    function paintGroundLayers(emissions=[]){
      const queue=actors.map((actor,i)=>({depth:actor.y,id:`animal-${i}`,draw:()=>paintAnimal(actor)}));
      (ecosystem?.distant||[]).forEach((actor,i)=>{if(actor.visible)queue.push({layer:0,depth:actor.y,id:`distant-animal-${i}`,draw:()=>paintAnimal(actor)});});
      // Rear meadow, pond surface and near meadow have independent rendering passes.
      queue.push({layer:1,depth:0,id:'pond-water',draw:paintWater},{layer:2,depth:0,id:'meadow-haze',draw:paintMeadowHaze});
      if(ecosystem?.refuges.available&&ecologyAtlas?.complete&&ecologyAtlas.naturalWidth){
        const {bush}=ecosystem.refuges;
        queue.push({depth:bush.y+3,id:'refuge-bush',draw:paintRefuge},{depth:ecosystem.fox.y,id:'fox',draw:paintFox});
      }
      ROCKS.forEach(rock=>queue.push({depth:rock.depth,id:rock.id,draw:()=>paintRock(rock)}));
      GRASS.forEach((patch,i)=>queue.push({depth:patch.y,id:`grass-${i}`,draw:()=>paintGrass(patch)}));
      emissions.forEach((patch,i)=>queue.push({depth:patch.y,id:`emission-grass-${i}`,draw:()=>paintGrass(patch)}));
      queue.sort((a,b)=>(a.layer??3)-(b.layer??3)||a.depth-b.depth);renderOrder=queue.map(item=>item.id);
      ctx.save();worldSpace();queue.forEach(item=>item.draw());ctx.restore();
    }
    function paintForeground(){
      if(foreground?.complete&&foreground.naturalWidth){
        const cell=foreground.naturalWidth/2,fw=Math.min(width*.30,height*.4),fh=fw*foreground.naturalHeight/cell;
        for(let side=0;side<2;side++){
          const sway=Math.sin(time*.5+side*1.7)*.009;
          ctx.save();ctx.translate(side?width+12:-12,height+12);ctx.translate(-camera.x*7,-camera.y*4);ctx.rotate(side?-sway:sway);
          ctx.filter=`saturate(${.97-moonlightBlend*.25}) brightness(${1-moonlightBlend*.4})`;ctx.drawImage(foreground,side*cell,0,cell,foreground.naturalHeight,side?-fw:0,-fh,fw,fh);ctx.restore();
        }
      }
      const shade=ctx.createRadialGradient(width*.5,height*.50,height*.28,width*.5,height*.50,Math.max(width,height)*.70);
      shade.addColorStop(0,'rgba(19,43,24,0)');shade.addColorStop(.7,'rgba(19,43,24,0)');shade.addColorStop(1,'rgba(19,43,24,.14)');
      ctx.fillStyle=shade;ctx.fillRect(0,0,width,height);
    }
    function paint(delta=0, settings={}) {
      if (disposed) return;
      lastSettings=settings;
      const dt = reduced ? 0 : Math.min(.05,Math.max(0,delta)) * (settings.speed ?? speed);
      const target=ambientNight?1:0;
      ambientBlend=reduced?target:ambientBlend+Math.sign(target-ambientBlend)*Math.min(Math.abs(target-ambientBlend),dt/2.5);
      duskImage=settings.backdrop?.complete&&settings.backdrop.naturalWidth?settings.backdrop:null;
      duskBlend=duskImage?Math.max(0,Math.min(1,Number(settings.dusk)||0)):0;
      nightBlend=Math.max(ambientBlend,Math.max(0,Math.min(1,Number(settings.night)||0)));
      nightImage=settings.nightBackdrop?.complete&&settings.nightBackdrop.naturalWidth?settings.nightBackdrop:ambientNightImage?.complete&&ambientNightImage.naturalWidth?ambientNightImage:null;
      moonlightBlend=nightImage?Math.max(ambientBlend,Math.max(0,Math.min(1,Number(settings.moonlight)||0))):0;
      actors.forEach((actor,i)=>{
        if(nightBlend>.1&&['approach','drink','leave'].includes(actor.mode))habitat.interrupt(actor);
        actor.sleepProgress=Math.max(0,Math.min(1,(nightBlend-.10-i*.035)/.50));
        actor.sleepTime=actor.sleepProgress>=1?(actor.sleepTime||0)+dt:0;
      });
      (ecosystem?.distant||[]).forEach((actor,i)=>{
        actor.sleepProgress=Math.max(0,Math.min(1,(nightBlend-.08-i*.025)/.50));
        actor.sleepTime=actor.sleepProgress>=1?(actor.sleepTime||0)+dt:0;
      });
      time += dt;
      const follow=1-Math.exp(-dt*4);camera.x+=(camera.targetX-camera.x)*follow;camera.y+=(camera.targetY-camera.y)*follow;
      if (background?.complete && background.naturalWidth) {
        const scale=Math.max(width/background.naturalWidth,height/background.naturalHeight), w=background.naturalWidth*scale, h=background.naturalHeight*scale;
        ctx.drawImage(background,(width-w)/2,(height-h)/2,w,h);
        if(duskBlend>0){ctx.save();ctx.globalAlpha=duskBlend;ctx.drawImage(duskImage,(width-w)/2,(height-h)/2,w,h);ctx.restore();}
        if(moonlightBlend>0){ctx.save();ctx.globalAlpha=moonlightBlend;ctx.drawImage(nightImage,(width-w)/2,(height-h)/2,w,h);ctx.restore();}
      } else {
        const sky=ctx.createLinearGradient(0,0,0,height);sky.addColorStop(0,'#bcd8d4');sky.addColorStop(.55,'#e5e6af');sky.addColorStop(.56,'#a6bc69');sky.addColorStop(1,'#55743e');ctx.fillStyle=sky;ctx.fillRect(0,0,width,height);
      }
      paintNightStars();paintDistance();paintLeaves(0);
      ctx.save();ctx.globalAlpha=1-nightBlend;
      for(let i=0;i<3;i++){ const x=((time*.007+i*.31)%1)*width,y=height*(.2+i*.035)+Math.sin(time*.6+i)*5,wing=Math.sin(time*4+i)*3;
        ctx.beginPath();ctx.moveTo(x-5,y-wing);ctx.quadraticCurveTo(x-2,y-3,x,y);ctx.quadraticCurveTo(x+2,y-3,x+5,y-wing);ctx.strokeStyle='#3a594e7a';ctx.lineWidth=1;ctx.stroke(); }
      ctx.restore();settings.layers?.far?.();
      ecosystem?.update(dt,huntReady(),reduced?0:Math.max(0,delta));notifyHunt();
      if(nightBlend<=.10)habitat.update(dt,!!(drinkingAtlas?.complete&&drinkingAtlas.naturalWidth));
      paintGroundLayers(settings.emissions||[]);paintLeaves(1);settings.layers?.mid?.();paintForeground();paintLeaves(2);
      ctx.save();ctx.globalAlpha=1-nightBlend;
      for(let i=0;i<3;i++){const x=width*(.18+i*.3)+Math.sin(time*.4+i)*35,y=height*(.56+i*.08)+Math.cos(time*.7+i)*14,wing=2+Math.abs(Math.sin(time*7+i))*4;ctx.save();ctx.translate(x,y);ctx.fillStyle=['#f4c967','#eab4a2','#cfe4b2'][i];ctx.beginPath();ctx.ellipse(-wing/2,0,wing/2,4,.3,0,TAU);ctx.ellipse(wing/2,0,wing/2,4,-.3,0,TAU);ctx.fill();ctx.restore();}
      ctx.restore();
      const gather=Math.max(0,Math.min(1,settings.gather||0));
      if(!settings.ritual)flies.forEach((fly,i)=>{
        const nx=(fly.x*width+Math.sin(time*.35+fly.phase)*18),ny=fly.y*height+Math.cos(time*.4+fly.phase)*12;
        const angle=fly.phase+time*(.7+gather*3.5)+gather*gather*6,radius=(18+i%9*9)*(1-gather*.92);
        const centerY=Number.isFinite(settings.gatherY)?settings.gatherY:.43;
        const x=nx*(1-gather)+(width*.5+Math.cos(angle)*radius)*gather,y=ny*(1-gather)+(height*centerY+Math.sin(angle)*radius*.7)*gather;
        const alpha=.18+(.5+.5*Math.sin(time*1.2+fly.phase))*.45,glow=ctx.createRadialGradient(x,y,0,x,y,8+gather*8);
        glow.addColorStop(0,`rgba(255,232,135,${alpha})`);glow.addColorStop(1,'rgba(255,232,135,0)');ctx.fillStyle=glow;ctx.fillRect(x-16,y-16,32,32);ctx.beginPath();ctx.arc(x,y,fly.size*(1+gather*.5),0,TAU);ctx.fillStyle=`rgba(255,250,194,${alpha+.2})`;ctx.fill();
      });
      const fog=Math.max(0,Math.min(1,settings.fog||0));
      if(fog>0){mist.forEach(p=>{const r=width*p.size,x=width*p.x+Math.sin(time*.2+p.phase)*50,y=height*p.y;const gradient=ctx.createRadialGradient(x,y,0,x,y,r);gradient.addColorStop(0,`rgba(221,229,190,${fog*.5})`);gradient.addColorStop(1,'rgba(221,229,190,0)');ctx.fillStyle=gradient;ctx.fillRect(x-r,y-r,r*2,r*2);});ctx.fillStyle=`rgba(230,235,207,${fog*.38})`;ctx.fillRect(0,0,width,height);}
    }
    function halt(){running=false;lastTime=null;env.cancelAnimationFrame(frameId);}
    function pause(){requested=false;halt();}
    function tick(now){if(!running||disposed)return;if(lastTime===null)lastTime=now;const dt=(now-lastTime)/1000;if(dt>=1/30){paint(dt);lastTime=now;}frameId=env.requestAnimationFrame(tick);}
    function start(){requested=true;if(disposed||running||reduced||env.document.hidden){if(!disposed&&!running)paint(0,lastSettings);return;}running=true;lastTime=null;frameId=env.requestAnimationFrame(tick);}
    function motion(event){reduced=event.matches;if(reduced){halt();paint(0,lastSettings);}else if(requested)start();}
    function pointer(event){if(reduced||!requested||env.document.hidden)return;camera.targetX=Math.max(-1,Math.min(1,event.clientX/width*2-1));camera.targetY=Math.max(-1,Math.min(1,event.clientY/height*2-1));}
    function leave(){camera.targetX=0;camera.targetY=0;}
    env.addEventListener('resize',resize);env.addEventListener('pointermove',pointer);env.addEventListener('pointerleave',leave);media?.addEventListener?.('change',motion);resize();if(options.autoStart!==false)start();
    return {available:true,start,pause,paint,setSpeed(value){speed=Math.max(.5,Math.min(1.5,Number(value)||1));},
      setNight(value){ambientNight=!!value;if(reduced||!running)ambientBlend=ambientNight?1:0;paint(0,lastSettings);},
      startHunt(){if(!running||!huntReady()||env.document.hidden)return false;const started=ecosystem.startHunt();notifyHunt();return started;},
      endHunt(){if(!running||!huntReady())return false;const ended=ecosystem.endHunt();notifyHunt();return ended;},
      getStats:()=>({running,reduced,night:ambientNight,nightBlend,stars:visibleStars,huntReady:huntReady(),animals:actors.length,fireflies:flies.length,time,loaded:!!(background?.complete&&background?.naturalWidth&&atlas?.complete&&atlas?.naturalWidth&&drinkingAtlas?.complete&&drinkingAtlas?.naturalWidth&&foreground?.complete&&foreground?.naturalWidth&&sleepAtlas?.complete&&sleepAtlas?.naturalWidth),ecosystem:ecosystem?.getStats(),renderOrder:[...renderOrder],parallax:{x:camera.x,y:camera.y},...habitat.getStats(),postures:actors.map(a=>({sleepProgress:a.sleepProgress||0,posture:a.sleepProgress>=1?'sleep':a.sleepProgress>0?'settling':'awake'}))}),
      destroy(){if(disposed)return;pause();disposed=true;ecosystem?.destroy();lastSettings={};env.removeEventListener('resize',resize);env.removeEventListener('pointermove',pointer);env.removeEventListener('pointerleave',leave);media?.removeEventListener?.('change',motion);imageHandlers.forEach(image=>{image.onload=null;image.onerror=null;});ctx.clearRect(0,0,width,height);}
    };
  }
  return {create,frames:FRAMES,sleepFrames:SLEEP_FRAMES,sleepExtraFrames:SLEEP_EXTRA,skyStars:NIGHT_STARS};
});
