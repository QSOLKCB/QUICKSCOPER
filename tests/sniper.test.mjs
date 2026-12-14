import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,RULES,sniperPower} from '../src/game.js';
import {boxAt,lookScale,viewFov} from '../src/math.js';

function ticks(g,count,aim=false){
  for(let i=0;i<count;i++)g.step(1/120,{aim});
}
// Stationary targets with the crosshair through their torsos at every distance.
function lane(count=1){
  const g=new Game('practice',42,{sniper:true});
  g.world.solids=[];
  g.bots=g.bots.slice(0,count);
  for(const b of g.bots)Object.assign(b,{x:0,y:0.48,z:8-5*b.id,think:99,moveX:0,moveZ:0});
  return g;
}
function scopedRelease(g,count){
  ticks(g,18,true);
  g.requestShot(true);ticks(g,count,true);
  return g.releaseShot(true);
}

test('Classic still fires on press, with no charge or release shot',()=>{
  const g=new Game('practice');
  g.requestShot();assert.equal(g.stats.shots,1);assert.equal(g.weapon.bolt,0.82);
  ticks(g,360);g.releaseShot();
  assert.equal(g.stats.shots,1);assert.equal(g.weapon.ammo,4);
  assert.equal(g.drainEvents().some(e=>e.type==='charged'),false);
});

test('Sniper charges in real time, caps without firing and signals full exactly once',()=>{
  const g=lane(0),w=g.weapon;
  g.slowmo=4;g.requestShot();
  ticks(g,150);assert.equal(sniperPower(w.charge),175);
  g.requestShot();ticks(g,149);assert.equal(sniperPower(w.charge),299);
  assert.deepEqual(g.drainEvents(),[]);
  ticks(g,1);assert.equal(w.charge,1);assert.equal(g.drainEvents()[0].type,'charged');
  ticks(g,120);assert.equal(w.charge,1);assert.deepEqual(g.drainEvents(),[]);
  assert.equal(w.ammo,5);assert.equal(w.bolt,0);assert.equal(g.stats.shots,0);
  g.releaseShot();g.releaseShot();
  assert.equal(w.charge,0);assert.equal(w.charging,false);assert.equal(w.ammo,4);
  assert.equal(g.stats.shots,1);assert.equal(g.drainEvents()[0].charge,1);
});

test('release freezes power during ADS settle and repeated inputs cannot replace a queued shot',()=>{
  const g=lane();
  g.requestShot();ticks(g,59);
  g.releaseShot(true);g.requestShot(true);ticks(g,17,true);
  assert.equal(g.stats.shots,0);assert.equal(g.weapon.charging,false);
  ticks(g,1,true);
  assert.equal(g.stats.shots,1);assert.equal(g.bots[0].hp,1);
  assert.equal(g.drainEvents().find(e=>e.type==='shot').quick,true);
  ticks(g,300,true);g.releaseShot(true);assert.equal(g.stats.shots,1);
});

test('a tap costs 50 power for a headshot, 100 for a fresh body, with normal quickscope scoring',()=>{
  const g=lane(2);g.bots[0].y=-0.25;
  const hit=scopedRelease(g,0);
  assert.equal(hit.part,'head');assert.equal(hit.hits.length,1);
  assert.equal(g.stats.score,250);assert.equal(g.stats.heads,1);assert.equal(g.stats.quick,1);
  assert.equal(g.bots[1].hp,100);
  const t=lane();scopedRelease(t,0);assert.equal(t.bots[0].hp,50);
  const b=lane();b.requestShot(true);ticks(b,60,true);b.releaseShot(true);
  assert.equal(b.stats.score,200);assert.equal(b.stats.quick,1);
});

test('only unused power carries through bots and the tracer ends at the last one hit',()=>{
  const g=lane(4);g.bots[0].hp=75;
  const hit=scopedRelease(g,120);
  assert.deepEqual(hit.hits.map(h=>h.damage),[75,75]);
  assert.deepEqual(g.bots.map(b=>b.hp),[0,25,100,100]);
  assert.equal(hit.end,hit.hits[1]);
  assert.equal(g.stats.targetsHit,2);assert.equal(g.stats.hits,1);
  assert.equal(g.stats.kills,1);assert.equal(g.stats.collaterals,0);
});

test('precharging before scoping preserves the 150 ms quickscope and ordered collateral bonuses',()=>{
  const g=lane(4);
  g.requestShot();ticks(g,300);g.releaseShot(true);ticks(g,18,true);
  assert.deepEqual(g.bots.map(b=>b.hp),[0,0,0,100]);
  assert.equal(g.stats.shots,1);assert.equal(g.stats.hits,1);assert.equal(g.stats.quick,3);
  assert.equal(g.stats.collaterals,1);assert.equal(g.stats.bestCollateral,3);
  assert.equal(g.stats.score,1500);assert.equal(g.weapon.bolt,1.5);
  const wall=lane(3);wall.world.solids=[boxAt(0,1,5,3,4,1)];
  const hit=scopedRelease(wall,300);
  assert.equal(hit.end.kind,'wall');assert.equal(wall.stats.kills,1);
  assert.equal(wall.stats.quick,0);assert.equal(wall.bots[1].hp,100);
});

test('leg hits slow a surviving bot on its world clock and spawn clears the effect',()=>{
  const g=lane();const b=g.bots[0];b.y=1.32;
  assert.equal(scopedRelease(g,0).part,'legs');
  assert.equal(b.legSlow,6);assert.equal(b.hp,50);
  Object.assign(b,{think:99,evade:0,moveX:1,role:0});
  g.slowmo=2;ticks(g,120);
  assert.ok(Math.abs(b.x-1.8*0.7*0.3)<1e-6);assert.ok(Math.abs(b.legSlow-5.7)<1e-6);
  g.spawn(b);assert.equal(b.legSlow,0);
});

test('Sniper bolt rejects early taps and held input gains power only after the 1.5 s cycle',()=>{
  const g=lane(0);
  g.requestShot();g.releaseShot();ticks(g,158);
  g.requestShot();g.releaseShot();assert.equal(g.weapon.queued,0);
  ticks(g,1);g.requestShot();assert.equal(g.weapon.charging,true);
  ticks(g,20);assert.ok(g.weapon.bolt>0);assert.equal(g.weapon.charge,0);
  ticks(g,1);assert.equal(g.weapon.bolt,0);assert.equal(g.weapon.charge,0);
  ticks(g,60);assert.equal(sniperPower(g.weapon.charge),100);
  g.releaseShot();assert.equal(g.stats.shots,2);
  ticks(g,159,true);g.requestShot(true);g.releaseShot(true);
  ticks(g,20,true);assert.equal(g.stats.shots,2);
  ticks(g,1,true);assert.equal(g.stats.shots,3);
});

test('holding through the bolt starts charging once ready without firing or slowing early',()=>{
  const g=lane(0);
  g.requestShot();g.releaseShot();
  g.requestShot();
  for(let i=0;i<120;i++)g.step(1/120,{forward:true,sprint:true});
  assert.equal(g.sprinting,true);assert.equal(g.weapon.charge,0);
  ticks(g,120);assert.equal(g.stats.shots,1);assert.equal(sniperPower(g.weapon.charge),100);
  g.releaseShot();assert.equal(g.stats.shots,2);
});

test('either release order fires once at the displayed power through 200 and beyond the cap',()=>{
  for(const [count,power] of [[179,199],[180,200],[182,201],[240,250],[299,299],[300,300],[480,300]]){
    for(const scopeFirst of [false,true]){
      const g=lane(3);
      g.requestShot(true);ticks(g,count,true);
      assert.equal(sniperPower(g.weapon.charge),power);
      if(scopeFirst)g.releaseScope();
      assert.equal(g.stats.shots,0);
      g.releaseShot(!scopeFirst);g.releaseScope();g.releaseShot();
      assert.equal(g.stats.shots,1);assert.equal(g.weapon.ammo,4);
      const shot=g.drainEvents().find(e=>e.type==='shot');
      assert.equal(sniperPower(shot.charge),power);
      assert.equal(shot.hit.hits.reduce((total,h)=>total+h.damage,0),power);
    }
  }
});

test('changing zoom keeps charging and dropping zoom during settle fires once at frozen power',()=>{
  for(const elapsed of [0,1,17]){
    const g=lane(0);
    g.requestShot(true);ticks(g,182,true);ticks(g,58);
    assert.equal(g.weapon.charging,true);assert.equal(sniperPower(g.weapon.charge),250);
    g.releaseShot(true);ticks(g,elapsed,true);
    assert.equal(g.stats.shots,0);
    ticks(g,30);
    assert.equal(g.stats.shots,1);assert.equal(g.weapon.ammo,4);
    const shot=g.drainEvents().find(e=>e.type==='shot');
    assert.equal(shot.quick,false);assert.equal(sniperPower(shot.charge),250);
  }
});

test('release after a canceled charge or pending shot consumes no ammo',()=>{
  for(const queued of [false,true])for(const action of ['reset','cancel','reload','respawn','end']){
    const g=lane(0);g.mode='run';g.weapon.ammo=4;
    g.requestShot();ticks(g,300);
    if(queued)g.releaseShot(true);
    if(action==='reset')g.resetWeaponInput();
    if(action==='cancel')g.cancelShot();
    if(action==='reload')g.reload();
    if(action==='respawn'){g.player.invulnerable=0;g.player.vx=5;g.damage(100);assert.equal(g.player.vx,0);}
    if(action==='end'){g.time=RULES.duration;ticks(g,1,true);}
    assert.equal(g.weapon.charge,0,action);assert.equal(g.weapon.charging,false,action);
    assert.equal(g.weapon.queued,0,action);g.releaseShot(true);ticks(g,300,true);
    assert.equal(g.stats.shots,0,action);
  }
});

test('empty Sniper starts reload and cannot retain a trigger through it',()=>{
  const g=lane(0);g.weapon.ammo=0;
  g.requestShot();assert.equal(g.weapon.reload,RULES.reload);
  ticks(g,50);g.requestShot();ticks(g,180);g.releaseShot();
  assert.equal(g.weapon.ammo,5);assert.equal(g.stats.shots,0);
});

test('Sniper mouse and stick follow projected FOV while Classic keeps its response',()=>{
  assert.equal(viewFov(1,true),20);assert.equal(viewFov(1,false),27);
  for(const ads of [0,0.25,0.5,0.75,1]){
    const fov=viewFov(ads,true);
    for(const pad of [true,false]){
      assert.equal(lookScale(ads,true,pad),Math.tan(fov*Math.PI/360)/Math.tan(82*Math.PI/360));
      assert.equal(lookScale(ads,false,pad),1-ads*(pad?0.72:0.66));
    }
  }
});
