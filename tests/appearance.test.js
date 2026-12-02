'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('../appearance.js');
test('appearance defaults to forest and safely handles unavailable or corrupt storage',()=>{
  assert.deepEqual(A.load(),{theme:'forest',paused:false,speed:1});
  assert.deepEqual(A.load({getItem(){throw new Error('blocked')}}),A.defaults);
  assert.deepEqual(A.load({getItem(){return '{broken'}}),A.defaults);
});
test('theme and motion preferences survive reload without storing activity or secrets',()=>{
  const values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
  A.save(storage,{theme:'space',paused:true,speed:1.25,token:'secret',participants:[{id:'private'}]});
  assert.deepEqual(A.load(storage),{theme:'space',paused:true,speed:1.25});
  const serialized=[...values.values()][0];assert.ok(!serialized.includes('secret'));assert.ok(!serialized.includes('private'));
  assert.equal(A.normalize({theme:'unknown',speed:100}).speed,1.5);assert.equal(A.normalize({theme:'unknown'}).theme,'forest');
});
test('switching themes releases the previous renderer before starting its replacement',()=>{
  const calls=[],canvas={},previous={destroy(){calls.push('destroy')}},next={};
  const result=A.replaceScene(previous,'forest',canvas,{forest:{create(target){assert.equal(target,canvas);calls.push('create');return next}}});
  assert.deepEqual(calls,['destroy','create']);assert.equal(result,next);
  assert.throws(()=>A.replaceScene(next,'missing',canvas,{}),/unavailable/);
});
