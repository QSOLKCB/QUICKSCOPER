import {clamp, forward, seededRandom, boxAt, rayBox} from './math.js';
import {makeWorld} from './world.js';
import {Navigation} from './navigation.js';
export const RULES = Object.freeze({
  duration:90, magazine:5, reload:1.85, bolt:0.82, adsIn:0.15, quickStart:0.15, quickEnd:0.55,
  fireBuffer:0.18, comboWindow:3.1, charge:1.15, slowmoScale:0.3, slowmoTime:0.45, slowmoRecover:7,
  // QwakeTF Sniper. The bots' orange warning timer (charge) is independent.
  chargeTime:2.5, chargeMin:50, chargeMax:300, chargeSpeed:0.35, sniperBolt:1.5
});
// Show exactly the power a release would spend, including at the 100/200 thresholds.
export const sniperPower=charge=>Math.floor(RULES.chargeMin+(RULES.chargeMax-RULES.chargeMin)*charge+1e-8);
export function hitboxes(bot) {
  return [
    {part:'head',...boxAt(bot.x,bot.y+1.93,bot.z,0.52,0.5,0.52)},
    {part:'body',...boxAt(bot.x,bot.y+1.19,bot.z,0.76,0.96,0.52)},
    {part:'legs',...boxAt(bot.x,bot.y+0.36,bot.z,0.65,0.72,0.46)},
    {part:'limb',...boxAt(bot.x-0.49,bot.y+1.17,bot.z,0.23,0.7,0.35)},
    {part:'limb',...boxAt(bot.x+0.49,bot.y+1.17,bot.z-0.18,0.23,0.7,0.35)}
  ];
}
export function traceShot(origin, direction, solids, bots, max=130) {
  let result={distance:max,kind:'miss'};
  for(const box of solids) {
    const d=rayBox(origin,direction,box,max);
    if(d!==null && d<=result.distance) result={distance:d,kind:'wall'};
  }
  const hits=[];
  for(const bot of bots) if(bot.alive) {
    // Inverse rotate the ray into the voxel model's space. Hitboxes turn with bots.
    const angle=bot.yaw||0,cs=Math.cos(angle),sn=Math.sin(angle),dx=origin[0]-bot.x,dz=origin[2]-bot.z;
    const localOrigin=[bot.x+dx*cs-dz*sn,origin[1],bot.z+dx*sn+dz*cs];
    const localDirection=[direction[0]*cs-direction[2]*sn,direction[1],direction[0]*sn+direction[2]*cs];
    let nearest=null;
    for(const box of hitboxes(bot)) {
      const d=rayBox(localOrigin,localDirection,box,result.distance);
      // One hit region per bot; hard cover wins ties and stops penetration.
      if(d!==null && d<result.distance && (!nearest||d<nearest.distance)) nearest={distance:d,kind:'bot',bot,part:box.part};
    }
    if(nearest)hits.push({...nearest,point:origin.map((v,i)=>v+direction[i]*nearest.distance)});
  }
  hits.sort((a,b)=>a.distance-b.distance||(a.bot.id||0)-(b.bot.id||0));
  const end={...result,point:origin.map((v,i)=>v+direction[i]*result.distance)};
  return {...(hits[0]||end),hits,end};
}
export const trace=(...args)=>traceShot(...args);
// Spend Sniper power front to back. Hard cover already clipped the trace.
// Head hits cost half as much. Stop the tracer and hit list together.
function applySniperPower(shot,power){
  for(let i=0;i<shot.hits.length;i++){
    const target=shot.hits[i],factor=target.part==='head'?2:1;
    target.damage=Math.min(target.bot.hp,power*factor);
    power-=Math.ceil(target.damage/factor);
    if(power===0){
      shot.hits.length=i+1;
      shot.end=target;
      break;
    }
  }
}
const occupied=(x,z,feet,height,r,b)=>
  feet+height>b.min[1]+0.001 && feet<b.max[1]-0.001 && x+r>b.min[0] && x-r<b.max[0] && z+r>b.min[2] && z-r<b.max[2];
export function moveBody(body,dx,dz,solids,r=0.3,height=1.7) {
  // Substeps prevent tunnelling and axis separation allows sliding along cover.
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/0.15));
  for(let i=0;i<steps;i++) {
    const x=body.x+dx/steps,z=body.z+dz/steps;
    if(!solids.some(b=>occupied(x,body.z,body.y,height,r,b))) body.x=x;
    if(!solids.some(b=>occupied(body.x,z,body.y,height,r,b))) body.z=z;
  }
}
// QwakeTF's Sniper walks at 300 units/s. Keep its ratios in Switchyard units.
const WALK_SPEED=5.1, STOP_SPEED=WALK_SPEED/3, AIR_SPEED=WALK_SPEED/10;
function moveSniper(p,wx,wz,dt,solids) {
  const wishSpeed=Math.hypot(wx,wz);
  let speed=Math.hypot(p.vx,p.vz);
  if(p.grounded&&speed>0){
    // Ease the braking threshold for small analog stick deflections.
    const stop=wishSpeed>0?Math.min(wishSpeed,STOP_SPEED):STOP_SPEED;
    const decay=Math.max(0,1-4*dt*Math.max(speed,stop)/speed);
    p.vx*=decay;p.vz*=decay;speed*=decay;
  }
  if(wishSpeed>0){
    // Only accelerate along the input direction. Air steering leaves momentum intact.
    const nx=wx/wishSpeed,nz=wz/wishSpeed;
    const target=p.grounded?wishSpeed:Math.min(wishSpeed,AIR_SPEED);
    const gain=clamp(target-(p.vx*nx+p.vz*nz),0,10*wishSpeed*dt);
    p.vx+=nx*gain;p.vz+=nz*gain;
    // Prevent diagonal input from adding speed along a wall as one axis is blocked.
    if(p.grounded){
      const limit=Math.max(speed,wishSpeed),next=Math.hypot(p.vx,p.vz);
      if(next>limit){p.vx*=limit/next;p.vz*=limit/next;}
    }
  }
  const x=p.x,z=p.z,dx=p.vx*dt,dz=p.vz*dt;
  moveBody(p,dx,dz,solids,0.3,p.crouch?1.12:1.75);
  // Drop the blocked component only, including partial moves in collision substeps.
  if(Math.abs(p.x-x-dx)>1e-8)p.vx=0;
  if(Math.abs(p.z-z-dz)>1e-8)p.vz=0;
}
export class Game {
  constructor(mode='run',seed=23,options={}) {
    this.mode=mode;this.options={slowmo:options.slowmo!==false,sniper:options.sniper===true};
    this.boltTime=this.options.sniper?RULES.sniperBolt:RULES.bolt;
    // Slow-motion kill moments bend only the WORLD clock (bots, their attacks and
    // respawns). Aim, scope, bolt, movement and the Circuit timer stay real-time,
    // so every quickscope and fire-buffer window is unchanged.
    this.timeScale=1;this.slowmo=0;this.worldTime=0;this.random=seededRandom(seed);this.world=makeWorld();
    this.time=0;this.remaining=RULES.duration;this.finished=false;this.events=[];
    this.player={x:0,y:0,z:18,yaw:0,pitch:0,vx:0,vy:0,vz:0,jumpHeld:false,grounded:true,crouch:false,health:100,invulnerable:2};
    this.weapon={ammo:RULES.magazine,bolt:0,reload:0,ads:0,adsTime:0,aiming:false,recoil:0,queued:0,queueAim:false,charging:false,charge:0};
    this.stats={score:0,kills:0,shots:0,hits:0,targetsHit:0,collaterals:0,bestCollateral:0,heads:0,quick:0,deaths:0,bestCombo:0};
    this.combo=0;this.lastKill=-10;this.lastDamage=-10;this.bots=[];
    for(let i=0;i<6;i++) {const b={id:i};this.spawn(b,true);this.bots.push(b);}
  }
  emit(type,data={}) {this.events.push({type,...data});}
  drainEvents() {return this.events.splice(0);}
  spawn(bot,initial=false) {
    const spots=this.world.spawns,offset=initial?bot.id:Math.floor(this.random()*spots.length);
    let spot=spots[offset%spots.length];
    for(let i=0;i<spots.length;i++) {
      const s=spots[(offset+i)%spots.length];
      if(Math.hypot(s[0]-this.player.x,s[1]-this.player.z)>7 && !this.bots.some(b=>b!==bot&&b.alive&&Math.hypot(b.x-s[0],b.z-s[1])<2)) {spot=s;break;}
    }
    Object.assign(bot,{x:spot[0],y:0,z:spot[1],homeX:spot[0],homeZ:spot[1],hp:100,alive:true,
      phase:this.random()*Math.PI*2,respawn:0,charge:0,legSlow:0,wait:2+this.random()*3,flash:0,yaw:0,
      think:bot.id*0.03,visible:false,moveX:0,moveZ:0,strafe:bot.id%2?1:-1,turn:1+this.random()*2,evade:0,role:bot.id%3});
  }
  reload() {
    const w=this.weapon;
    if(this.options.sniper)this.cancelShot();
    if(this.finished||w.reload>0||w.ammo===RULES.magazine) return false;
    w.reload=RULES.reload;this.releaseScope();this.emit('reload');return true;
  }
  cancelShot(){
    const w=this.weapon;
    w.queued=0;w.queueAim=false;w.charging=false;w.charge=0;
  }
  releaseScope(){
    const w=this.weapon;
    w.aiming=false;w.adsTime=0;
    // QwakeTF keeps the trigger independent of zoom. If fire was already
    // released during scope settle, keep its power and finish unscoped.
    w.queueAim=false;
    if(!this.options.sniper)w.queued=0;
  }
  resetWeaponInput(){
    this.releaseScope();this.cancelShot();
  }
  requestShot(aimHeld=false) {
    const w=this.weapon;
    if(this.finished||w.reload>0)return null;
    if(this.options.sniper){
      if(w.charging||w.queued>0)return null;
      if(!w.ammo){if(w.bolt<=RULES.fireBuffer)this.reload();return null;}
      // A fresh hold can span the bolt cycle. It has no power or movement
      // penalty until ready, and only the release can queue a shot.
      w.charging=true;
      return null;
    }
    return this.queueShot(aimHeld);
  }
  releaseShot(aimHeld=false){
    // A canceled hold has no release edge. Freeze power while the scope settles.
    if(!this.weapon.charging)return null;
    this.weapon.charging=false;
    return this.queueShot(aimHeld);
  }
  queueShot(aimHeld){
    const w=this.weapon;
    if(w.bolt>RULES.fireBuffer){this.cancelShot();return null;}
    if(!aimHeld){w.aiming=false;w.adsTime=0;}
    w.queued=RULES.fireBuffer;w.queueAim=aimHeld;
    if(w.bolt===0&&(!aimHeld||(w.aiming&&w.adsTime+1e-8>=RULES.quickStart)))return this.shoot();
    return null;
  }
  shoot() {
    const w=this.weapon,p=this.player;
    if(this.finished||w.reload>0||w.bolt>0) return null;
    if(w.ammo===0) {this.reload();return null;}
    const accurate=w.aiming&&w.adsTime+1e-8>=RULES.quickStart;
    const quick=accurate&&w.adsTime<=RULES.quickEnd+1e-8;
    const sniper=this.options.sniper,charge=w.charge;
    const spread=accurate?0:sniper?0.01:(p.grounded?0.035:0.065);
    const direction=forward(p.yaw+(this.random()-0.5)*spread*2,p.pitch+(this.random()-0.5)*spread*2);
    const origin=[p.x,p.y+(p.crouch?1.08:1.68),p.z];
    const hit=traceShot(origin,direction,this.world.solids,this.bots);
    if(sniper)applySniperPower(hit,sniperPower(charge));
    w.ammo--;w.bolt=this.boltTime;w.recoil=1;this.resetWeaponInput();
    this.stats.shots++;this.emit('shot',{hit,origin,quick,charge});
    if(hit.hits.length)this.stats.hits++;
    let kills=0,headKill=false;
    for(const target of hit.hits) {
      const hit=target;
      const damage=sniper?hit.damage:hit.part==='head'?150:hit.part==='body'?100:60;
      if(sniper&&hit.part==='legs')hit.bot.legSlow=6;
      this.stats.targetsHit++;hit.bot.hp-=damage;hit.bot.flash=0.16;
      hit.bot.evade=0.7;hit.bot.strafe=-(hit.bot.strafe||1);hit.bot.think=0;hit.bot.charge=0;hit.bot.wait=Math.max(0.65,hit.bot.wait);
      const killed=hit.bot.hp<=0;
      this.emit('hit',{killed,head:hit.part==='head',quick,damage,slowed:sniper&&hit.part==='legs',point:hit.point});
      if(killed) {
        hit.bot.alive=false;hit.bot.respawn=1.3+this.random();kills++;
        this.combo=this.time-this.lastKill<=RULES.comboWindow?this.combo+1:1;this.lastKill=this.time;
        const multiplier=Math.min(5,this.combo),head=hit.part==='head';headKill||=head;
        const points=(100+(head?50:0)+(quick?100:0))*multiplier;
        this.stats.kills++;this.stats.score+=points;this.stats.quick+=Number(quick);this.stats.heads+=Number(head);
        this.stats.bestCombo=Math.max(this.stats.bestCombo,this.combo);
        this.emit('kill',{points,quick,head,combo:this.combo,point:hit.point,position:[hit.bot.x,hit.bot.y,hit.bot.z]});
      }
    }
    if(kills>=2){
      const bonus=(kills-1)*150;this.stats.score+=bonus;this.stats.collaterals++;
      this.stats.bestCollateral=Math.max(this.stats.bestCollateral,kills);
      this.emit('collateral',{kills,bonus,point:hit.point});
    }
    if(this.options.slowmo&&(kills>=2||(quick&&headKill))){
      this.slowmo=RULES.slowmoTime;this.timeScale=RULES.slowmoScale;
      this.emit('slowmo',{reason:kills>=2?'collateral':'quickscope',point:hit.point});
    }
    return hit;
  }
  damage(amount,from=null) {
    if(this.mode==='practice'||this.player.invulnerable>0||this.finished) return;
    const p=this.player;p.health=Math.max(0,p.health-amount);this.lastDamage=this.time;this.emit('damage',{from});
    if(p.health===0) {
      this.stats.deaths++;this.slowmo=0;this.stats.score=Math.max(0,this.stats.score-200);this.combo=0;
      Object.assign(p,{x:0,y:0,z:18,vx:0,vy:0,vz:0,jumpHeld:false,grounded:true,yaw:0,pitch:0,health:100,invulnerable:2.5,crouch:false});
      this.resetWeaponInput();
      Object.assign(this.weapon,{ammo:RULES.magazine,bolt:0,reload:0,ads:0,recoil:0});
      this.emit('respawn');
    }
  }
  step(dt,input={}) {
    if(this.finished||!Number.isFinite(dt)||dt<=0)return;
    dt=Math.min(dt,1/30);this.time+=dt;
    this.slowmo=Math.max(0,this.slowmo-dt);
    if(this.slowmo>0)this.timeScale=RULES.slowmoScale;
    else this.timeScale=Math.min(1,this.timeScale+(1-this.timeScale)*Math.min(1,dt*RULES.slowmoRecover)+dt*0.05);
    const worldDt=dt*this.timeScale;this.worldTime+=worldDt;
    if(this.mode==='run') {this.remaining=Math.max(0,RULES.duration-this.time);if(this.remaining<=0){this.finished=true;this.resetWeaponInput();this.emit('end');return;}}
    const p=this.player,w=this.weapon;
    p.invulnerable=Math.max(0,p.invulnerable-dt);
    if(this.time-this.lastDamage>3.5) p.health=Math.min(100,p.health+dt*14);
    if(this.time-this.lastKill>RULES.comboWindow)this.combo=0;
    const hadReload=w.reload>0,readyDt=Math.max(0,dt-w.bolt);
    w.bolt=w.bolt<=dt+1e-8?0:w.bolt-dt;
    w.reload=w.reload<=dt+1e-8?0:w.reload-dt;
    w.recoil=Math.max(0,w.recoil-dt*5.5);
    if(hadReload&&w.reload===0) {w.ammo=RULES.magazine;this.emit('loaded');}
    if((w.aiming||w.queueAim)&&!input.aim)this.releaseScope();
    // Only ready ticks add power. A held trigger never fires at the cap.
    const charging=w.charging&&w.bolt===0;
    if(charging&&w.charge<1){
      w.charge+=readyDt/RULES.chargeTime;
      if(w.charge>=1-1e-8){w.charge=1;this.emit('charged');}
    }
    const sprint=!!input.sprint&&!input.aim&&!p.crouch&&!charging;
    // Raise the scope during the final 150 ms of cycling; the bolt still gates fire.
    w.aiming=!!input.aim&&!sprint&&w.reload===0&&w.bolt<=RULES.adsIn+1e-8;
    w.adsTime=w.aiming?w.adsTime+dt:0;
    w.ads=clamp(w.ads+(w.aiming?dt/RULES.adsIn:-dt/0.12),0,1);
    const wantCrouch=!!input.crouch;
    if(wantCrouch||!this.world.solids.some(b=>occupied(p.x,p.z,p.y,1.75,0.3,b)))p.crouch=wantCrouch;
    let dx=Number.isFinite(input.moveX)?clamp(input.moveX,-1,1):Number(!!input.right)-Number(!!input.left);
    let dz=Number.isFinite(input.moveZ)?clamp(input.moveZ,-1,1):Number(!!input.forward)-Number(!!input.back);
    const length=Math.hypot(dx,dz),sniper=this.options.sniper;
    if(length>1){dx/=length;dz/=length;}
    if(input.jump&&p.grounded&&!p.crouch&&(!sniper||!p.jumpHeld)) {p.vy=7.2;p.grounded=false;}
    const speed=charging?WALK_SPEED*RULES.chargeSpeed:
      p.crouch?2.6:w.aiming&&!sniper?3.2:sprint?8.2:WALK_SPEED;
    const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw);
    const wx=(cs*dx+sn*dz)*speed,wz=(sn*dx-cs*dz)*speed;
    if(sniper){
      p.jumpHeld=!!input.jump;
      moveSniper(p,wx,wz,dt,this.world.solids);
      this.moving=Math.hypot(p.vx,p.vz)>0.001;
    }else{
      moveBody(p,wx*dt,wz*dt,this.world.solids,0.3,p.crouch?1.12:1.75);
      this.moving=length>0;
    }
    this.sprinting=sprint&&this.moving&&length>0&&(!sniper||!p.crouch);
    const oldY=p.y;p.vy-=20*dt;p.y+=p.vy*dt;p.grounded=false;
    let floor=0;
    for(const b of this.world.solids) if(p.x+0.28>b.min[0]&&p.x-0.28<b.max[0]&&p.z+0.28>b.min[2]&&p.z-0.28<b.max[2]) {
      if(oldY>=b.max[1]-0.01&&p.y<=b.max[1]&&p.vy<=0)floor=Math.max(floor,b.max[1]);
      const height=p.crouch?1.12:1.75;
      if(p.vy>0&&oldY+height<=b.min[1]&&p.y+height>b.min[1]){p.y=b.min[1]-height;p.vy=0;}
    }
    if(p.y<=floor){p.y=floor;p.vy=0;p.grounded=true;}
    if(w.queued>0){
      if(w.bolt===0&&w.reload===0&&(!w.queueAim||(w.aiming&&w.adsTime+1e-8>=RULES.quickStart)))this.shoot();
      else {
        w.queued-=dt;
        if(w.queued<=0)this.cancelShot();
      }
    }
    for(const bot of this.bots) this.updateBot(bot,worldDt);
  }
  botSight(b) {
    const p=this.player,cs=Math.cos(b.yaw),sn=Math.sin(b.yaw);
    const origin=[b.x+0.49*cs-0.9*sn,b.y+1.16,b.z-0.49*sn-0.9*cs];
    const point=[p.x,p.y+(p.crouch?0.9:1.3),p.z],delta=point.map((v,i)=>v-origin[i]);
    const distance=Math.hypot(...delta),direction=delta.map(v=>v/(distance||1));
    return {origin,point,visible:distance<33&&!this.world.solids.some(box=>rayBox(origin,direction,box,distance)!==null)};
  }
  updateBot(b,dt) {
    if(!b.alive) {b.respawn-=dt;if(b.respawn<=0)this.spawn(b);return;}
    const p=this.player;
    b.flash=Math.max(0,b.flash-dt);b.phase+=dt*(0.7+Math.min(this.time/150,0.5));
    b.evade=Math.max(0,(b.evade||0)-dt);b.turn=(b.turn??1)-dt;
    if(b.turn<=0){b.strafe=-(b.strafe||1);b.turn=1.3+this.random()*2;}
    b.yaw=Math.atan2(-(p.x-b.x),-(p.z-b.z));
    b.think=(b.think||0)-dt;
    if(b.think<=0){
      b.think=0.2; // Tactical decisions and visibility at 5 Hz, motion at 120 Hz.
      b.visible=this.mode!=='practice'&&this.botSight(b).visible;
      let dx,dz;
      if(this.mode==='practice'){
        dx=b.homeX+Math.sin(b.phase)*2.2-b.x;dz=b.homeZ+Math.cos(b.phase*0.6)*1.6-b.z;
      }else if(!b.visible){
        if(!this.navigation||this.navigation.solids!==this.world.solids)this.navigation=new Navigation(this.world.solids);
        const goal=this.navigation.toward(b.x,b.z,p.x,p.z);dx=goal[0]-b.x;dz=goal[1]-b.z;
      }else{
        const x=p.x-b.x,z=p.z-b.z,d=Math.hypot(x,z)||1;
        const approach=d<8?-1:d>22?0.8:0,strafe=(b.strafe||1)*(b.role===1?1:0.65);
        dx=x/d*approach+z/d*strafe;dz=z/d*approach-x/d*strafe;
      }
      const len=Math.hypot(dx,dz)||1;dx/=len;dz/=len;
      // Probe alternatives so local steering slides around edges rather than
      // repeatedly pressing into the same obstacle between flow-field cells.
      b.moveX=0;b.moveZ=0;
      for(const angle of [0,Math.PI/3,-Math.PI/3,Math.PI/2,-Math.PI/2]){
        const cs=Math.cos(angle),sn=Math.sin(angle),x=dx*cs-dz*sn,z=dx*sn+dz*cs;
        if(!this.world.solids.some(box=>occupied(b.x+x*0.75,b.z+z*0.75,b.y,2.2,0.42,box))){b.moveX=x;b.moveZ=z;break;}
      }
    }
    const speed=(b.evade>0?3.1:b.role===1?2.2:1.8)*(b.charge>0?0.22:1)*(b.legSlow>0?0.7:1);
    if(b.legSlow>0)b.legSlow=Math.max(0,b.legSlow-dt);
    moveBody(b,(b.moveX||0)*speed*dt,(b.moveZ||0)*speed*dt,this.world.solids,0.4,2.2);
    b.yaw=Math.atan2(-(p.x-b.x),-(p.z-b.z));
    if(this.mode==='practice')return;
    if(!b.visible||p.invulnerable>0){b.charge=0;b.wait=Math.max(b.wait,0.5);return;}
    b.wait-=dt;
    if(b.wait<=0){
      b.charge+=dt;
      if(b.charge>=RULES.charge){
        // Recheck the actual muzzle immediately before firing, even between
        // perception ticks. Cached visibility can never permit a wall shot.
        const sight=this.botSight(b);
        if(sight.visible){
          this.emit('enemyShot',sight);
          if(this.random()<(this.sprinting?0.25:this.moving?0.48:0.82))this.damage(18,[b.x,b.z]);
        }
        b.charge=0;b.wait=2.5+this.random()*2;
      }
    }
  }
}
