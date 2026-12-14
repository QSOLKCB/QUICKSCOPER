import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../src/game.js';
import {boxAt} from '../src/math.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} differs from ${b}`);
function yard(sniper=true){
  const game=new Game('practice',23,{sniper});
  game.world.solids=[];game.bots=[];
  return game;
}
function ticks(game,count,input={}){
  for(let i=0;i<count;i++)game.step(1/120,input);
}

test('classic starts and stops immediately and keeps its scoped speed',()=>{
  const g=yard(false);
  ticks(g,1,{forward:true});near(g.player.z,18-5.1/120);
  ticks(g,120,{aim:true,forward:true});near(g.player.z,18-5.1/120-3.2);
  const z=g.player.z;
  ticks(g,1);near(g.player.z,z);assert.equal(g.moving,false);
});

test('Sniper accelerates and coasts to a stop on the player clock',()=>{
  const g=yard(),p=g.player;
  g.slowmo=0.4;
  ticks(g,1,{forward:true});near(p.vz,-5.1*10/120);
  ticks(g,25,{forward:true});near(p.vz,-5.1);
  ticks(g,1);near(p.vz,-5.1*(1-4/120));assert.equal(g.moving,true);
  ticks(g,70);near(p.vz,0);assert.equal(g.moving,false);
});

test('Sniper keeps normalized camera-relative motion and analog precision',()=>{
  const g=yard(),d=yard(),stick=yard();
  ticks(g,60,{forward:true});
  ticks(d,60,{forward:true,right:true});
  near(Math.hypot(d.player.x,18-d.player.z),18-g.player.z);
  near(d.player.vx,5.1/Math.SQRT2);near(d.player.vz,-d.player.vx);
  stick.player.yaw=Math.PI/2;
  ticks(stick,60,{moveZ:0.1});near(stick.player.vx,0.51);near(stick.player.vz,0);
});

test('Sniper scope, sprint and crouch respect a single 35% charge speed',()=>{
  for(const [input,expected] of [[{},5.1],[{sprint:true},8.2],[{aim:true,sprint:true},5.1],[{crouch:true},2.6]]){
    const g=yard(),move={...input,forward:true};
    ticks(g,45,move);near(g.player.vz,-expected);
    g.requestShot(!!input.aim);
    ticks(g,60,move);near(g.player.vz,-5.1*0.35);
    assert.equal(g.sprinting,false);
    g.cancelShot();
    ticks(g,45,move);near(g.player.vz,-expected);
  }
});

test('Sniper carries momentum in air, steers and jumps only once per press',()=>{
  const g=yard(),p=g.player;
  ticks(g,30,{forward:true});
  ticks(g,1,{jump:true});near(p.vy,7.2-20/120);near(p.vz,-5.1);
  ticks(g,20,{jump:true,right:true});near(p.vx,0.51);near(p.vz,-5.1);
  ticks(g,100,{jump:true});assert.equal(p.grounded,true);near(p.y,0);
  ticks(g,1);ticks(g,1,{jump:true});assert.ok(p.vy>0);
});

test('Sniper slides along cover without carrying velocity into a wall',()=>{
  const g=yard(),p=g.player;
  g.world.solids=[boxAt(2,1,18,1,2,30)];
  ticks(g,90,{right:true,forward:true});
  assert.ok(p.x<=1.2&&p.x>1.15);near(p.vx,0);
  assert.ok(p.z<16&&p.vz<0&&Math.abs(p.vz)<=5.1);
  const x=p.x;
  g.world.solids=[];ticks(g,1);near(p.x,x);
});
