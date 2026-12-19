/* Shared decoded images: warm in the background, await before committing a draw. */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.WishAssets=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const files={
    forest:['forest-clearing-v1','forest-animals-v2','forest-drinking-v1','forest-foreground-v1','forest-sleep-v1','forest-sunset-v1','forest-bats-v1','forest-bats-extra-v1','forest-night-v1','forest-ecosystem-v1','forest-fox-hunt-v1','forest-flee-v1'].map(name=>`assets/${name}.png`),
    picnic:['yard','friends','feast','hands','extras','splat'].map(name=>`assets/picnic-${name}-v1.png`),
    space:['assets/cockpit-frame-v1.png','assets/pilot-seat-v1.png']
  };
  const allowed=new Set(Object.values(files).flat());
  function createCache(env=root,{timeout=30000}={}){
    const entries=new Map();
    function load(src,retry=false){
      if(!allowed.has(src))return Promise.reject(new Error('Unknown scene image'));
      let record=entries.get(src);
      if(record?.promise&&(!retry||record.state!=='failed'))return record.promise;
      if(!env.Image)return Promise.reject(new Error('Images unavailable'));
      if(!record){record={image:new env.Image(),state:'loading'};entries.set(src,record);}
      record.state='loading';
      record.promise=new Promise((resolve,reject)=>{
        let settled=false,decoding=false;
        const settle=error=>{
          if(settled)return;settled=true;env.clearTimeout(timer);
          record.image.onload=null;record.image.onerror=null;
          record.state=error?'failed':'ready';error?reject(error):resolve(record.image);
        };
        const timer=env.setTimeout(()=>settle(new Error('Scene image timed out')),timeout);
        record.image.onerror=()=>settle(new Error('Scene image could not load'));
        record.image.onload=()=>{
          if(settled||decoding)return;decoding=true;
          Promise.resolve().then(()=>record.image.decode?.()).then(()=>{
            settle(record.image.naturalWidth>0?null:new Error('Scene image is empty'));
          },()=>settle(new Error('Scene image could not decode')));
        };
        record.image.src=src;
        if(record.image.complete&&record.image.naturalWidth>0)record.image.onload();
      });
      // Background consumers can hold the image without awaiting it yet.
      record.promise.catch(()=>{});
      return record.promise;
    }
    function get(src){load(src).catch(()=>{});return entries.get(src)?.image||null;}
    async function prepare(theme,onProgress=()=>{}){
      const sources=files[theme]||files.forest;let loaded=0,failed=0,completed=0;
      onProgress({loaded,failed,completed,total:sources.length});
      const results=await Promise.all(sources.map(async src=>{
        let image;
        try{image=await load(src,true);loaded++;}catch{failed++;}
        completed++;onProgress({loaded,failed,completed,total:sources.length});return image;
      }));
      if(failed)throw new Error('โหลดภาพฉากไม่ครบ ลองกดเริ่มอีกครั้ง หรือรีเฟรชด้วย Ctrl + F5 — ยังไม่ได้สุ่มรางวัล');
      return results;
    }
    return {get,load,prepare,isReady:theme=>(files[theme]||files.forest).every(src=>entries.get(src)?.state==='ready'),getStats:()=>({total:entries.size,ready:[...entries.values()].filter(entry=>entry.state==='ready').length})};
  }
  return {...createCache(),createCache,files};
});
