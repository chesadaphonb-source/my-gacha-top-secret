'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const Birds=require('../forest-birds.js'),H=require('../forest-habitat.js');
function rig(width=1280,height=800){
  const images=[],calls=[],stack=[];let seed=81;
  const ctx={globalAlpha:1,globalCompositeOperation:'source-over',save(){stack.push(this.globalAlpha);},restore(){this.globalAlpha=stack.pop();},
    drawImage(image,...args){args.forEach(n=>assert.ok(Number.isFinite(n)));const [x,y,w,h]=args;
      assert.ok(x>=0&&y>=0&&x+w<=image.naturalWidth&&y+h<=image.naturalHeight);calls.push({src:image.src,args,alpha:this.globalAlpha});}};
  for(const name of ['translate','scale','rotate','beginPath','ellipse','fill','moveTo','lineTo','quadraticCurveTo'])ctx[name]=(...args)=>args.forEach(n=>assert.ok(Number.isFinite(n)));
  class Image{constructor(){images.push(this);}set src(value){this._src=value;const png=fs.readFileSync(path.join(__dirname,'..',value));this.complete=true;this.naturalWidth=png.readUInt32BE(16);this.naturalHeight=png.readUInt32BE(20);}get src(){return this._src;}}
  return {images,calls,ctx,stack,canvas:{getContext:()=>ctx},env:{innerWidth:width,innerHeight:height,Image},random:()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)};
}
test('daytime ceremony remains day and waits until every bird has entered the forest before revealing',()=>{
  for(let t=0;t<23;t+=.025){const s=Birds.sample(t);assert.equal(s.night,0);assert.equal(s.moonlight,0);assert.equal(s.sunset,0);assert.equal(s.reveal,false);}
  for(let i=0;i<16;i++)assert.equal(Birds.birdPosition({delay:i*.04},22.5,1920,1080),null);
  assert.equal(Birds.sample(23).reveal,true);assert.equal(Birds.sample(NaN).progress,0);
});
test('birds enter from the right, circle the original pond one and a half times, then shrink into the forest',()=>{
  const p={phase:0,radius:1,lane:0,depth:.5},view=H.cover(1920,1080);
  const start=Birds.birdPosition(p,0,1920,1080);assert.ok(start.x>1920);assert.ok(start.worldX>view.right);
  assert.ok(Birds.birdPosition(p,2,1920,1080).scaleX<0);
  let previous,angle=0;
  for(let t=5.2;t<13.5;t+=.025){const b=Birds.birdPosition(p,t,1920,1080);assert.equal(b.stage,'circle');
    assert.ok(b.worldX>=138-1e-6&&b.worldX<=302+1e-6);assert.ok(b.worldY>=530-1e-6&&b.worldY<=578+1e-6);
    const a=Math.atan2((b.worldY-554)/24,(b.worldX-220)/82);if(previous!==undefined)angle+=Math.atan2(Math.sin(a-previous),Math.cos(a-previous));previous=a;
  }
  assert.ok(Math.abs(angle/(Math.PI*2)-1.5)<.02);
  const near=Birds.birdPosition(p,12,1920,1080),far=Birds.birdPosition(p,21.5,1920,1080);
  assert.equal(far.stage,'depart');assert.ok(far.worldX>850&&far.worldY<510);assert.ok(far.size<near.size*.25);assert.ok(far.alpha<.1);
});
test('flight keeps position and velocity continuous at the pond and departure turns',()=>{
  const p={phase:.35,radius:.9,arrival:.1,departure:-.08,lane:.6};
  for(const [width,height] of [[1280,800],[1920,608],[390,844],[2560,1080]])for(const time of [5.3,13.42]){
    const a=Birds.birdPosition(p,time-.001,width,height),b=Birds.birdPosition(p,time,width,height),c=Birds.birdPosition(p,time+.001,width,height);
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1);assert.ok(Math.hypot(c.x-b.x,c.y-b.y)<1);
    assert.ok(Math.hypot((b.x-a.x)-(c.x-b.x),(b.y-a.y)-(c.y-b.y))<.01);
  }
  const desktop=Birds.birdPosition(p,8,1920,1080),mobile=Birds.birdPosition(p,8,390,844);
  assert.equal(desktop.worldX,mobile.worldX);assert.equal(desktop.worldY,mobile.worldY);
});
test('six wing poses render at finite geometry on separate passes with no bats or firefly veil',()=>{
  for(const [width,height] of [[1280,800],[390,844]]){
    const r=rig(width,height),effect=Birds.create(r.canvas,{environment:r.env,random:r.random}),poses=new Set();let far=false,mid=false;
    for(let t=0;t<23;t+=.05){effect.paintLayer('far',t);far ||= effect.getStats().frames.length>0;effect.paintLayer('mid',t);mid ||= effect.getStats().frames.length>0;effect.paint(t,{layered:true});effect.getStats().frames.forEach(f=>poses.add(f));}
    assert.equal(poses.size,6);assert.ok(far&&mid);assert.equal(effect.getStats().bats,0);assert.equal(effect.getStats().particles,0);
    assert.equal(effect.getStats().birds,width<700?9:16);assert.equal(r.images.length,1);assert.ok(r.calls.every(call=>call.src.includes('forest-birds-v2')));
    assert.equal(r.stack.length,0);assert.equal(r.ctx.globalAlpha,1);effect.destroy();assert.equal(r.images[0].onerror,null);
    const count=r.calls.length;effect.paint(5);effect.paintLayer('mid',5);assert.equal(r.calls.length,count);
  }
});
test('skipping stops every later bird pass, including when a past frame is requested again',()=>{
  const r=rig(),effect=Birds.create(r.canvas,{environment:r.env,random:r.random});effect.paint(3);const count=r.calls.length;
  effect.paintLayer('far',4,{revealed:true});effect.paintLayer('mid',4,{revealed:true});effect.paint(4,{revealed:true,layered:true});
  effect.paintLayer('mid',12);effect.paint(18);assert.equal(r.calls.length,count);assert.equal(effect.getStats().phase,5);assert.equal(effect.getStats().frames.length,0);effect.destroy();
});
test('a missing atlas has a finite bird fallback and cached image ownership stays with the cache',()=>{
  const r=rig(),image={complete:false,naturalWidth:0},assets={get:()=>image,load:()=>Promise.resolve(image)};
  const effect=Birds.create(r.canvas,{environment:r.env,assets,random:r.random});
  for(const t of [1,6,12,18,21])effect.paint(t);assert.ok(effect.getStats().frames.length>0);assert.equal(effect.getStats().imagesReady,false);effect.destroy();assert.equal(image.onerror,undefined);
});
function pngPixels(bytes){
  const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20),chunks=[];assert.equal(bytes[24],8);assert.equal(bytes[25],6);
  for(let p=8;p<bytes.length;){const size=bytes.readUInt32BE(p);if(bytes.toString('ascii',p+4,p+8)==='IDAT')chunks.push(bytes.subarray(p+8,p+8+size));p+=size+12;}
  const raw=zlib.inflateSync(Buffer.concat(chunks)),pixels=Buffer.alloc(w*h*4),stride=w*4;let p=0;
  for(let y=0;y<h;y++){const f=raw[p++];for(let x=0;x<stride;x++){
    const a=x>=4?pixels[y*stride+x-4]:0,b=y?pixels[(y-1)*stride+x]:0,c=y&&x>=4?pixels[(y-1)*stride+x-4]:0,q=a+b-c,pa=Math.abs(q-a),pb=Math.abs(q-b),pc=Math.abs(q-c);
    pixels[y*stride+x]=(raw[p++]+[0,a,b,Math.floor((a+b)/2),pa<=pb&&pa<=pc?a:pb<=pc?b:c][f])&255;
  }}return {w,h,pixels};
}
test('the six bird cutouts have transparent backgrounds and opaque chest anchors',()=>{
  const {w,h,pixels}=pngPixels(fs.readFileSync(path.join(__dirname,'../assets/forest-birds-v2.png')));let clear=0;
  for(let i=3;i<pixels.length;i+=4)if(pixels[i]<25)clear++;assert.ok(clear/(w*h)>.6);
  assert.equal(Birds.frames.length,6);
  for(const [x,y,width,height,ax,ay] of Birds.frames){assert.ok(x>=0&&y>=0&&x+width<=w&&y+height<=h);assert.ok(pixels[(ay*w+ax)*4+3]>200);}
});
