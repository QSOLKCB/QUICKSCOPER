import test from 'node:test';
import assert from 'node:assert/strict';
import {XboxInput} from '../src/controller.js';

function pad(rt,lt=0){
  const buttons=Array.from({length:17},()=>({value:0}));
  buttons[6].value=lt;buttons[7].value=rt;
  return {index:0,id:'Xbox',mapping:'standard',axes:[0,0,0,0],buttons};
}
function edges(sample,fire=false,fireReleased=false){
  assert.equal(sample.fire,fire);
  assert.equal(sample.fireReleased,fireReleased);
}

test('RT emits one press and release across the trigger hysteresis band',()=>{
  const c=new XboxInput();
  const sample=rt=>c.sample([pad(rt)]);
  edges(sample(0));
  edges(sample(0.55));
  edges(sample(0.56),true);
  for(const rt of [1,1,0.4,0.8,0.26])edges(sample(rt));
  edges(sample(0.25),false,true);
  for(const rt of [0,0.4,0.1])edges(sample(rt));
  edges(sample(1),true);
  edges(sample(0),false,true);
});

test('RT release is independent of LT aim changes',()=>{
  const c=new XboxInput();
  edges(c.sample([pad(0)]));
  edges(c.sample([pad(1,1)]),true);
  edges(c.sample([pad(1,0)]));
  const scoped=c.sample([pad(0,1)]);
  edges(scoped,false,true);
  assert.equal(scoped.aim,true);
  edges(c.sample([pad(0)]));
});

test('startup and reset discard held RT and its first release',()=>{
  const c=new XboxInput();
  for(let i=0;i<2;i++){
    edges(c.sample([pad(1)]));
    edges(c.sample([pad(0,1)]));
    edges(c.sample([pad(1,1)]));
    edges(c.sample([pad(0)]));
    edges(c.sample([pad(1)]),true);
    c.reset();
  }
});

test('disconnect, reconnect and replacement never count as RT releases',()=>{
  const c=new XboxInput();
  edges(c.sample([pad(0)]));
  edges(c.sample([pad(1)]),true);
  edges(c.sample([]));
  edges(c.sample([pad(1)]));
  edges(c.sample([pad(0)]));
  edges(c.sample([pad(1)]),true);
  const replacement=pad(0);replacement.id='Replacement';
  const swapped=c.sample([replacement]);
  assert.equal(swapped.replaced,true);
  edges(swapped);
  edges(c.sample([replacement]));
  replacement.buttons[7].value=1;
  edges(c.sample([replacement]),true);
  replacement.buttons[7].value=0;
  edges(c.sample([replacement]),false,true);
});
