/* The picnic shares the forest controls, but owns its own canvas and clock.
   All stage distances are in scene units, relative to the centre of the table. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PicnicScene = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const TAU = Math.PI * 2, { sin, cos } = Math;
  const clamp = n => Math.max(0, Math.min(1, n));
  const mix = (a,b,t) => a+(b-a)*t;
  const over = (t,a,b) => clamp((t-a)/(b-a));
  function ease(t,a,b) {
    const x = over(t,a,b);
    return x*x*(3-2*x);
  }
  const arc = u => 4*u*(1-u);
  const BEAR=0, FOX=1, RACCOON=2, PLAYER=3;
  const LOOK=0, STEP=1, BEND=2, AIM=3, PASS=4, STRIDE=5, THROW=6, LAUGH=7;
  const poses = [
    [[84,5,214,349], [430,4,243,349], [780,50,254,302], [1130,2,269,350],
     [84,2,238,358], [407,4,283,352], [757,4,341,352], [1135,1,242,354]],
    [[27,359,273,356], [390,358,285,355], [739,396,281,316], [1102,359,297,354],
     [28,359,302,358], [380,356,319,361], [739,357,359,361], [1126,355,251,362]],
    [[23,725,281,354], [380,721,296,358], [725,763,297,316], [1084,725,317,354],
     [29,719,304,364], [379,719,318,364], [730,722,364,361], [1109,718,270,364]]
  ];
  // Anchor the body, not the middle of the whole tail-and-paws bounding box.
  const anchors = [[.52,.48,.39,.44,.46,.49,.45,.52],
                   [.67,.59,.58,.57,.63,.59,.51,.67],
                   [.68,.59,.58,.57,.63,.59,.51,.67]];
  const food = {
    table:[5,47,1240,377], pie:[6,467,420,355], cake:[426,415,394,428],
    bowl:[823,453,423,373], tomato:[39,883,338,340], cupcake:[469,852,307,384],
    berry:[894,872,290,353]
  };
  const hands = [[36,36,688,680],[650,28,784,690],[1432,1,717,717]];
  const guests = [
    {x:0, y:-.008, h:.367, dir:1, dish:'cake', dishX:0, width:.113, serves:8.65},
    {x:-.522, y:.065, h:.302, dir:1, dish:'pie', dishX:-.273, width:.164, serves:6.68},
    {x:.523, y:.055, h:.288, dir:-1, dish:'bowl', dishX:.273, width:.161, serves:7.62}
  ];
  const TABLE_WIDTH=.925, TABLE_Y=-.112;
  const IMPACT=18.8, END=20.45;
  const phases = [
    [0,'A WOODLAND PICNIC','เพื่อน ๆ ช่วยกันจัดโต๊ะ'],
    [3.45,'LUNCH IS SERVED','พาย เค้ก และมะเขือเทศมาแล้ว'],
    [9.45,'FOOD FIGHT','สงครามปาอาหารเริ่มแล้ว!'],
    [16.7,'LOOK OUT','ระวังมะเขือเทศ!'],
    [IMPACT,'SPLASH','มะเขือเทศโดนหน้าเราแล้ว!']
  ];
  // Each flight drives the throw, receiver reaction, airborne fruit and sound together.
  const shots = [
    {at:10.12, span:1.06, from:FOX, to:RACCOON, item:'tomato', rise:.27},
    {at:11.64, span:.92, from:RACCOON, to:BEAR, item:'tomato', rise:.19},
    {at:12.28, span:1.04, from:PLAYER, to:FOX, item:'cupcake', rise:.36},
    {at:13.56, span:.84, from:BEAR, to:RACCOON, item:'tomato', rise:.21},
    {at:14.22, span:1.12, from:FOX, to:PLAYER, item:'tomato', rise:.18, miss:true},
    {at:15.17, span:1.01, from:RACCOON, to:FOX, item:'tomato', rise:.26},
    {at:17.45, span:IMPACT-17.45, from:BEAR, to:PLAYER, item:'tomato', rise:.21}
  ];
  const cues = [[3.03,'step',0,.96,.72], ...guests.map((g,i)=>[g.serves,'plate',g.x,.78,1+i*.14])];
  for (const s of shots) {
    cues.push([s.at,'toss',guests[s.from]?.x ?? .4,.71,1+s.from*.07]);
    if (!s.miss) cues.push([s.at+s.span,'splat',guests[s.to]?.x ?? 0,s.to===PLAYER?1:.55,s.to===PLAYER ? .81 : 1.2]);
  }

  function tableAt(t) {
    const walk=ease(t,0,2.75), drop=ease(t,2.63,3.08), scale=mix(.64,1,walk);
    return {x:mix(-.198,0,walk), scale,
      y:TABLE_Y-.081*(1-drop)-.057*(1-walk)-.006*Math.abs(sin(t*10))*(1-drop)
        +.009*sin(Math.PI*over(t,3.08,3.3))};
  }

  function walk(p, t, strength=1) {
    const cycle=t*2.05;
    p.pose=[STEP,PASS,STRIDE,PASS][Math.floor(cycle*4)%4];
    p.lift=.014*Math.abs(sin(cycle*Math.PI*2))*strength;
    p.lean=.028*sin(cycle*TAU)*strength;
  }

  function guestAt(i,t,table) {
    const g=guests[i], p={x:g.x,y:g.y,h:g.h,dir:g.dir,pose:LOOK,lean:0,lift:0};
    if (t<3.45) {
      p.x=table.x+(g.x+g.dir*(i===BEAR?0:.054)*(1-ease(t,3.05,3.45)))*table.scale;
      p.h*=table.scale;
      p.y=mix(table.y+table.scale*(i===BEAR ? .137 : .163),g.y,ease(t,2.7,3.25));
      if (t<2.66) walk(p,t+i*.23,table.scale);
      else if (t<3.24) p.pose=BEND;
    } else if (t<g.serves+.47) {
      // The two helpers fetch food from the sides; the host goes back to the doorstep.
      const out=i===BEAR?-1:-g.dir, start=3.46+i*.13, pickup=g.serves-1.85;
      const leave=ease(t,start,Math.min(start+1.29,pickup-.18));
      const back=ease(t,pickup,g.serves-.55);
      const away=leave-back;
      const nearTable=ease(t,g.serves-.98,g.serves-.25)-ease(t,g.serves+.12,g.serves+.47);
      p.x+=out*away*(i===BEAR ? .328 : .225) + (i===BEAR?-.085:g.dir*.087)*nearTable;
      p.y-=away*(i===BEAR ? .117 : .051);
      p.h*=1-away*(i===BEAR ? .34 : .14);
      p.dir=t<pickup?out:g.dir;
      if ((leave>0 && leave<1) || (back>0 && back<1)) walk(p,t+i*.27);
      if (t>=pickup-.24 && t<pickup+.14 || t>g.serves-.28 && t<g.serves+.25) p.pose=BEND;
      else if (t>=pickup && t<g.serves && p.pose===LOOK) p.pose=PASS;
      if (t>=pickup) {
        const place=ease(t,g.serves-.54,g.serves);
        const ratio= .62+.38*ease(t,pickup,pickup+1.13);
        p.dish={
          x:mix(p.x+p.dir*p.h*.266,g.dishX,place),
          y:mix(p.y-p.lift-p.h*(.11+.29*ease(t,pickup,pickup+.34)),TABLE_Y+.034,place)-.025*arc(place),
          width:mix(g.width*ratio*.86,g.width,place)
        };
      }
    } else {
      p.pose=t<9.3 || t>17.65 ? LAUGH : LOOK;
      for (const s of shots) {
        const age=t-s.at, hit=age-s.span;
        if (i===s.from && age>=-(s.to===PLAYER&&!s.miss ? .98 : .55) && age<.48) {
          const anticipation=age<0?ease(age,-.5,0):1-ease(age,0,.48);
          p.dir=s.to===PLAYER ? g.dir : Math.sign(guests[s.to].x-p.x);
          p.pose=age<0 ? AIM : THROW;
          p.lean=p.dir*anticipation*(age<0?-.108:.077);
          p.lift=.026*arc(over(age,-.085,.32));
        }
        if (i===s.to && hit>=0 && hit<.72) {
          p.pose=hit<.16 ? BEND : LAUGH;
          p.lean=-p.dir*.11*sin(hit*12)*Math.exp(-hit*3);
        }
      }
      if (p.pose===LAUGH) {
        p.lift=.012*Math.abs(sin(t*8+i));
        p.lean=.045*sin(t*6.7+i);
      }
    }
    return p;
  }

  function sample(t) {
    const table=tableAt(t);
    return {table, friends:guests.map((_,i)=>guestAt(i,t,table)),
      phase:phases.findLastIndex(([at])=>t>=at), impact:t>=IMPACT, reveal:t>=END};
  }

  function ambient(t,w,h,scenic) {
    // Keep the path on the lawn, clear of the central prize picker on wide screens.
    const narrow=w/h<1.18 || w<=900;
    return guests.map((g,i)=>{
      const duration=[13,10,8][i], u=(t/duration+[.08,.48,.72][i])%1;
      const distance=ease(u,.07,.36)-ease(u,.54,.86);
      const margin=Math.max(.13,.5-300/w);
      const x0=narrow?[.15,.43,.71][i]:scenic?[.08,.48,.77][i]:[.084,1-margin*.73,.89][i];
      const x1=narrow?[.3,.56,.85][i]:scenic?[.31,.65,.91][i]:[margin*.73,1-margin*.58,.94][i];
      const depth=sin((t/duration+i*.38)*TAU), walking=distance>0 && distance<1;
      const p={
        x:mix(x0,x1,distance)*w, y:((narrow&&!scenic ? .796 : [.775,.722,.855][i])+.021*depth)*h,
        h:g.h*Math.min(h,w/1.56)*([.82,.66,.82][i]+.038*depth),
        dir:(u>.44 && u<.955?-1:1)*Math.sign(x1-x0), lift:0, lean:0, pose:LOOK
      };
      if (walking) {
        walk(p,t+i);
        p.lift*=p.h*3;
      } else if (u>.395 && u<.47) p.pose=BEND;
      else if (u>.885 && u<.98) { p.pose=LAUGH; p.lift=.036*p.h*Math.abs(sin(t*8)); }
      return {...p,i};
    }).sort((a,b)=>a.y-b.y);
  }

  function painter(ctx,images) {
    const [yard, friends, feast, sleeves, extras, splat]=images;
    const ready=image=>image?.complete && image.naturalWidth>0;
    function oval(x,y,rx,ry,color,roll=0) {
      ctx.fillStyle=color; ctx.beginPath(); ctx.ellipse(x,y,rx,ry,roll,0,TAU); ctx.fill();
    }
    function shadow(x,y,w,depth) {
      ctx.save();
      ctx.translate(x,y); ctx.scale(w,depth);
      const g=ctx.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,'#4027128a'); g.addColorStop(1,'#29351100');
      oval(0,0,1,1,g);
      ctx.restore();
    }
    function prop(name,x,y,w,angle=0,centre=false) {
      if (!ready(feast)) return;
      const crop=food[name], height=w*crop[3]/crop[2];
      ctx.save(); ctx.translate(x,y); ctx.rotate(angle);
      ctx.drawImage(feast,...crop,-w/2,centre ? -height/2 : -height,w,height);
      ctx.restore();
    }
    function actor(i,p,t) {
      const {x,y,h,pose,dir,lift,lean}=p;
      const atlas=pose>=PASS?extras:friends;
      if (!ready(atlas)) return;
      shadow(x,y,h*.46,h*.062);
      const r=poses[i][pose], height=h*(pose===BEND ? .88 : 1), width=height*r[2]/r[3];
      ctx.save();
      ctx.translate(x,y-lift);
      ctx.rotate(lean+(pose===LOOK ? .018*sin(t*3+i) : 0));
      ctx.scale(dir,1);
      ctx.drawImage(atlas,...r,-width*anchors[i][pose],-height,width,height);
      ctx.restore();
    }
    function background(w,h,t,zoom,shake) {
      if (ready(yard)) {
        const aspect=yard.naturalWidth/yard.naturalHeight;
        const height=Math.max(h,w/aspect)*zoom, width=height*aspect;
        const focus=mix(.235,.5,ease(w/h,.62,1.7));
        const x=(w-width)*focus+shake, y=(h-height)*.647+shake*.57;
        ctx.drawImage(yard,x,y,width,height);
        // Warm lantern and drifting pollen stay attached to the background plane.
        const lx=x+width*.353, ly=y+height*.362, radius=.085*height;
        const g=ctx.createRadialGradient(lx,ly,0,lx,ly,radius);
        g.addColorStop(0,'#fff08b99');g.addColorStop(1,'#ffcf3400');
        oval(lx,ly,radius,radius,g);
      } else {
        ctx.fillStyle='#e9edcf';ctx.fillRect(0,0,w,h);
      }
      for(let i=0;i<42;i++) {
        const x=w*((i*.654+t*(.004+.001*(i%4)))%1), y=h*(.2+.69*((i*.31)%1)+.036*sin(i+t*.67));
        const a=.5+.5*sin(t*2+i*53);
        const radius=(.0006+.0016*a)*Math.min(h,w);
        oval(x,y,radius,radius,'rgba(255,251,192,'+a*.81+')');
      }
    }
    function butterflies(w,h,t) {
      for (let i=0;i<3;i++) {
        const x=w*(.5+.4*sin(t*.32+i*2.4)),y=h*(.53+.096*sin(t*.78+i*3)+.012*cos(t*3+i));
        const r=Math.min(w,h)*.009;
        for (const d of [-1,1]) {
          const size=.2+.8*Math.abs(sin(t*13+i));
          oval(x+d*r*size*.52,y,r*.6*size,r,d>0?'#ffd888':'#fff3ba',d*.6);
        }
      }
    }
    function idle(w,h,t,scenic) {
      background(w,h,t,1.014+.006*sin(t*.38),0);
      for (const p of ambient(t,w,h,scenic)) {
        actor(p.i,p,t);
        if(p.pose===BEND) prop('berry',p.x+p.h*.248*p.dir,p.y,.13*p.h,.45*p.dir);
      }
      butterflies(w,h,t);
    }

    function dinner(state,t) {
      const table=state.table;
      const width=TABLE_WIDTH*table.scale, bottom=table.y+width*food.table[3]/food.table[2];
      shadow(table.x,bottom-.02,width*.61,.054);
      const order=[BEAR,RACCOON,FOX];
      for (const i of order) actor(i,state.friends[i],t);
      prop('table',table.x,bottom,width);
      for (const i of order) {
        const g=guests[i];
        const dish=state.friends[i].dish || (t>=g.serves && {x:g.dishX,y:TABLE_Y+.034,width:g.width});
        if (!dish) continue;
        if (t>=g.serves-.12) shadow(g.dishX,TABLE_Y+.034,g.width*.62,.018);
        prop(g.dish,dish.x,dish.y,dish.width);
      }
    }

    function burst(x,y,u,cream) {
      if (u<0 || u>=1) return;
      const palette=cream?['#fff9d5','#ffe5af','#fca3a2']:['#ff5d28','#ff922e','#ffda64'];
      ctx.save();ctx.globalAlpha=1-ease(u,.38,1);
      for (let i=0;i<24;i++) {
        const a=i*2.4, dist=(.066+.024*(i%5))*Math.sqrt(u);
        const r=.005+.003*(i%3);
        oval(x+cos(a)*dist,y+sin(a)*dist+.117*u*u,r,r*1.68,palette[i%3],a+1.6);
      }
      ctx.restore();
    }

    // Project a throw on the table plane. A shot toward the lens expands with inverse distance.
    function flights(t,w,h,unit,base) {
      for (const s of shots) {
        const u=(t-s.at)/s.span;
        if (u<0 || u>1+.65/s.span) continue;
        const src=guests[s.from], dest=guests[s.to];
        const sign=dest && src ? Math.sign(dest.x-src.x) : 1;
        const x0=src ? src.x+sign*.119 : .27;
        const y0=src ? src.y-src.h*.70 : (h-base)/unit-.32;
        let x1=dest?.x ?? 0, y1=dest ? dest.y-dest.h*.7 : (h*.5-base)/unit;
        if (u>=1) {
          if (dest) burst(x1,y1,(u-1)*s.span,s.item==='cupcake');
          continue;
        }
        let size=.063, v=u;
        if (s.to===PLAYER) {
          if (s.miss) { x1=w/unit*.67; y1+=.14; }
          const depth=1-u*(s.miss ? .78 : .964);
          size/=depth;
          v=s.miss?u:1-(1-u)**2;
        } else if (s.from===PLAYER) {
          size=.136/(1+1.45*u);
        }
        const x=mix(x0,x1,v),y=mix(y0,y1,v)-arc(u)*s.rise;
        if (dest && src) shadow(x,.132,.057,.013);
        prop(s.item,x,y,size,sign*u*TAU*.86,true);
      }
    }

    function hand(frame,x,y,size,tilt=0,flip=false) {
      if (!ready(sleeves)) return;
      const crop=hands[frame];
      ctx.save();ctx.translate(x,y);ctx.rotate(tilt);ctx.scale(flip?-1:1,1);
      // The diagonal arms overlap the neighbouring sprite's rectangular crop.
      if (frame===0 || frame===1) {
        ctx.beginPath();
        if (frame===0) {
          ctx.moveTo(0,0); ctx.lineTo(.8*size,0); ctx.lineTo(size*1.1,size); ctx.lineTo(0,size);
        } else {
          ctx.moveTo(0,0); ctx.lineTo(size*1.2,0);ctx.lineTo(size*1.2,size);
          ctx.lineTo(.29*size,size);ctx.lineTo(0,.62*size);
        }
        ctx.closePath();ctx.clip();
      }
      ctx.drawImage(sleeves,...crop,0,0,size*crop[2]/crop[3],size);
      ctx.restore();
    }
    function pov(w,h,t,unit) {
      // The boy raises a cupcake, lets it go and ducks a near miss.
      if (t>=11.13 && t<12.28) {
        const up=ease(t,11.13,11.84), flick=ease(t,12.07,12.28);
        hand(0,w/2+unit*(.348-.154*flick),h+unit*(.05-.354*up-.076*flick),.515*unit,.093*(1-flick));
      } else if (t>=12.28 && t<13.16) {
        const down=ease(t,12.46,13.16);
        hand(1,w/2+unit*(.15+.2*down),h+unit*(-.422+.44*down),.562*unit,-.033);
      }
      if (t>=14.7 && t<15.99 || t>=18.37 && t<IMPACT) {
        const up=t<16?ease(t,14.7,15.22)-ease(t,15.37,15.99):ease(t,18.37,IMPACT);
        for (const d of [-1,1]) hand(2,w*.5+d*unit*(.38-.135*up),h+unit*(.02-.413*up),.503*unit,0,d<0);
      }
    }

    function splash(w,h,t,unit) {
      const age=t-IMPACT;
      if (age<0 || t>=END) return;
      const wipe=ease(age,.78,1.56), swell=1-(1-over(age,0,.19))**3;
      const scale=Math.min(w,h)*(.39+.216*swell);
      const edge=mix(-unit*.25,w+unit*.29,wipe);
      ctx.save();
      // A hand wipes a clean diagonal swath across the viewer's field of vision.
      ctx.beginPath(); ctx.moveTo(edge+.08*unit,0);ctx.lineTo(w+unit,0);
      ctx.lineTo(w+unit,h);ctx.lineTo(edge-.14*unit,h);
      ctx.bezierCurveTo(edge+.14*unit,h*.62,edge-.16*unit,h*.45,edge+.08*unit,0);
      ctx.closePath();ctx.clip();
      ctx.translate(w/2,h/2);ctx.scale(scale,scale);
      if (ready(splat)) {
        for (let i=0;i<35;i++) {
          const a=i*2.4, d=(1.13+(i%7)*.097)*swell, r=.026+(i%5)*.016;
          ctx.save();
          ctx.translate(cos(a)*d,sin(a)*d+.18*age*age);
          ctx.rotate(a+Math.PI);
          ctx.drawImage(splat,166,85,127,80,-r,-r*.63,r*2,r*1.26);
          ctx.restore();
        }
        const width=2.78, height=width*splat.naturalHeight/splat.naturalWidth;
        ctx.drawImage(splat,-width/2,-height/2+.057*age*age,width,height);
      }
      ctx.restore();
      if (wipe>0) {
        const reach=Math.min(h,w*1.22);
        hand(2,edge-reach*.104,h-reach*(.52+.22*sin(wipe*Math.PI)),reach*.91,.065);
      }
    }

    function ceremony(w,h,t,done) {
      const state=sample(t);
      const unit=Math.min(h,w/1.53);
      const base=h*mix(.686,.774,ease(w/h,.57,1.55));
      const shake=t<IMPACT?0:unit*.022*sin((t-IMPACT)*58)*Math.exp(-(t-IMPACT)*6);
      const zoom=1.049+.046*ease(t,3.4,10)+.048*ease(t,16.2,17.96);
      background(w,h,t,zoom,shake);
      ctx.save();
      ctx.translate(w*.5+shake,base+shake*.54);ctx.scale(unit,unit);
      dinner(state,t);
      flights(t,w,h,unit,base);
      ctx.restore();
      pov(w,h,t,unit);
      splash(w,h,t,unit);
      if (done || state.reveal) { ctx.fillStyle='#16312559';ctx.fillRect(0,0,w,h); }
      return state;
    }
    return {idle,ceremony};
  }

  function create(canvas,options={}) {
    const env=options.environment || root, assets=options.assets || env.WishAssets;
    const ctx=canvas.getContext('2d'), show=!!options.reveal;
    if (!ctx || !assets) throw new Error('Picnic renderer unavailable');
    const images=assets.files.picnic.map(src=>assets.get(src));
    const art=painter(ctx,images);
    const motion=env.matchMedia('(prefers-reduced-motion: reduce)');
    let frameId, running=false, destroyed=false, last=null, speed=1, time=0;
    let phase=-1, done=!!(show && (options.immediate || motion.matches)), announced=false;
    function paint() {
      if (destroyed) return;
      const w=env.innerWidth, h=canvas.clientHeight || env.innerHeight;
      const dpr=Math.min(2,env.devicePixelRatio || 1,Math.sqrt(3200000/(w*h)));
      const width=Math.round(w*dpr), height=Math.round(h*dpr);
      if (canvas.width!==width || canvas.height!==height) {
        canvas.width=width;canvas.height=height;
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      if (!show) {
        art.idle(w,h,time,env.document?.body.classList.contains('scenic-mode'));
        return;
      }
      if (options.isRevealed() || motion.matches) done=true;
      const state=art.ceremony(w,h,done?END:time,done);
      if (!done && state.phase!==phase) {
        phase=state.phase;
        const [,label,title]=phases[phase];
        options.onPhase?.(label,title);
      }
      if (state.reveal && !announced) {
        announced=true;
        if (!options.isRevealed()) options.reveal(done);
        done=true;
      }
    }
    function step(now) {
      if (!running || destroyed) return;
      const previous=time;
      // Do not jump straight to the winners after a suspended tab or slow first frame.
      if (last!==null) time+=Math.min(.1,Math.max(0,(now-last)/1000))*speed;
      last=now;
      if (show && !done && !options.isRevealed() && !motion.matches) {
        options.sound?.ceremony(time);
        for (const [at,...params] of cues) if (previous<at && at<=time) options.sound?.picnic?.(...params);
      }
      try { paint(); }
      catch (error) {
        pause();
        if (show && !options.isRevealed()) options.reveal(true);
        console.warn('Picnic frame unavailable',error);
        return;
      }
      if (done || !running) { pause();return; }
      frameId=env.requestAnimationFrame(step);
    }
    function start() {
      if (destroyed || running || done || motion.matches) return;
      running=true;last=null;frameId=env.requestAnimationFrame(step);
    }
    function pause() {
      if (running) env.cancelAnimationFrame(frameId);
      running=false; last=null;
    }
    function motionChanged() {
      if (motion.matches) { pause();paint(); }
    }
    function destroy() {
      destroyed=true;pause();
      env.removeEventListener('resize',paint);
      motion.removeEventListener?.('change',motionChanged);
    }
    paint();
    env.addEventListener('resize',paint);
    motion.addEventListener?.('change',motionChanged);
    // A paused or reduced-motion scene must also repaint when decoding finishes.
    if (!assets.isReady('picnic')) {
      assets.prepare('picnic').then(paint,()=>{ if (!destroyed) options.onAssetError?.(); });
    }
    if (show) start();
    return {
      available:true,start,pause,destroy,refreshLayout:paint,
      setSpeed(value) { if (!show) speed=value; },
      getStats:()=>({reduced:motion.matches,running,time,phase})
    };
  }
  function play(canvas,options) { return create(canvas,options).destroy; }
  return {create,play,sample};
});
