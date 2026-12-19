'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const C=require('../core.js');

function rig({reduced=false}={}){
  let ready,fail;const waiting=new Promise((resolve,reject)=>{ready=resolve;fail=reject;});
  const nodes=new Map(),events={prepares:0,confirms:0,mutations:0,shows:[],syncs:0};
  const $=key=>{if(!nodes.has(key))nodes.set(key,{});return nodes.get(key);};
  const initial=C.createState();initial.prizes=[{id:'gift',name:'ของขวัญ',count:1,color:'#d8b65d'}];initial.selectedPrizeId='gift';
  initial.participants=[{id:'001',name:'ผู้ร่วมงาน',details:[]}];initial.total=1;
  const sandbox={$,C,events,initial,appearance:{theme:'forest'},fmt:String,structuredClone,
    window:{ForestReveal:{create(){}},WishAssets:{prepare(theme,onProgress){events.prepares++;events.theme=theme;onProgress({completed:0,total:8});return waiting;}}},
    matchMedia:()=>({matches:reduced}),render(){},
    formDialog:async options=>{events.confirms++;return options.submit();},
    showFlight:(value,preview)=>events.shows.push({value,preview}),demoDraw:prize=>({prize,winners:[]}),
    syncState:async()=>{events.syncs++;sandbox.api.clearPrizes();},syncSheets(){}
  };
  const source=fs.readFileSync(path.join(__dirname,'../script.js'),'utf8');
  const functions=source.slice(source.indexOf('  async function prepareFlightAssets('),source.indexOf('  function showFlight('));
  vm.createContext(sandbox);vm.runInContext(`
    let busy=false,locked=false,showing=false,pendingSync=false,dialogBusy=false,state=structuredClone(initial),sheetToken='';
    const selectedPrize=()=>state.prizes.find(p=>p.id===state.selectedPrizeId)||state.prizes[0];
    async function mutate(fn){events.mutations++;state=fn(structuredClone(state));}
    ${functions}
    globalThis.api={startDraw,startPreview,getState:()=>state,isBusy:()=>busy,setPending:()=>{pendingSync=true;},clearPrizes:()=>{state.prizes=[];}};
  `,sandbox);
  return {api:sandbox.api,events,$,ready,fail,initial,window:sandbox.window,appearance:sandbox.appearance};
}

test('drawing waits for image readiness before confirmation or consuming any participant',async()=>{
  const r=rig(),draw=r.api.startDraw();
  assert.equal(r.api.isBusy(),true);assert.equal(r.$('assetPreparation').hidden,false);
  assert.equal(r.events.confirms,0);assert.equal(r.events.mutations,0);assert.equal(r.api.getState().participants.length,1);
  await r.api.startDraw();await r.api.startPreview();assert.equal(r.events.prepares,1);
  r.ready();await draw;
  assert.equal(r.events.confirms,1);assert.equal(r.events.mutations,1);assert.equal(r.events.shows.length,1);
  assert.equal(r.api.getState().draws.length,1);assert.equal(r.api.getState().participants.length,0);
  assert.equal(r.api.isBusy(),false);assert.equal(r.$('assetPreparation').hidden,true);
});

test('picnic blocks a missing renderer and waits for atlases on Preview and real draws',async()=>{
  for(const method of ['startPreview','startDraw']){
    const r=rig();
    r.appearance.theme='picnic';
    await assert.rejects(r.api[method](),/ยังไม่ได้สุ่มรางวัล/);
    r.window.PicnicScene={play(){}};
    const pending=r.api[method]();
    assert.equal(r.events.theme,'picnic');
    assert.equal(r.events.mutations,0);
    assert.equal(r.events.shows.length,0);
    r.ready();await pending;
    assert.equal(r.events.mutations,method==='startPreview'?0:1);
    assert.equal(r.events.shows[0].preview,method==='startPreview');
  }
});

test('an image preparation failure leaves the draw unchanged and allows a retry',async()=>{
  const r=rig(),draw=r.api.startDraw(),rejected=assert.rejects(draw,/image failed/);
  r.fail(new Error('image failed'));await rejected;
  assert.equal(r.events.confirms,0);assert.equal(r.events.mutations,0);assert.equal(r.events.shows.length,0);
  assert.equal(r.api.isBusy(),false);assert.equal(r.$('assetPreparation').hidden,true);
  assert.equal(JSON.stringify(r.api.getState()),JSON.stringify(r.initial));
});

test('Preview awaits images without changing participants, and reduced motion skips the wait',async()=>{
  const r=rig(),preview=r.api.startPreview();assert.equal(r.events.shows.length,0);r.ready();await preview;
  assert.equal(r.events.mutations,0);assert.equal(r.events.shows[0].preview,true);
  assert.equal(JSON.stringify(r.api.getState()),JSON.stringify(r.initial));
  const still=rig({reduced:true});await still.api.startPreview();assert.equal(still.events.prepares,0);assert.equal(still.events.shows.length,1);
});

test('activity changes received during loading are applied before the prize is rechecked',async()=>{
  const r=rig(),draw=r.api.startDraw();r.api.setPending();r.ready();await draw;
  assert.equal(r.events.syncs,1);assert.equal(r.events.confirms,0);assert.equal(r.events.mutations,0);assert.equal(r.events.shows.length,0);
});

test('a missing forest ceremony module is reported before consuming a draw in either lighting mode',async()=>{
  for(const night of [false,true]){
    const r=rig();r.appearance.forestNight=night;delete r.window.ForestReveal;r.window.WishAssets.isReady=()=>true;
    await assert.rejects(r.api.startDraw(),/Ctrl \+ F5/);await assert.rejects(r.api.startPreview(),/Ctrl \+ F5/);
    assert.equal(r.events.mutations,0);assert.equal(r.events.confirms,0);assert.equal(r.events.shows.length,0);
    assert.equal(JSON.stringify(r.api.getState()),JSON.stringify(r.initial));
  }
});
