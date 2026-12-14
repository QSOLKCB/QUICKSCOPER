import {Game,RULES,sniperPower} from './game.js';
import {Renderer} from './renderer.js';
import {Sound} from './audio.js';
import {XboxInput} from './controller.js';
import {clamp,smooth,seededRandom,lookScale} from './math.js';
import {RIFLE_SKINS,BOT_SKINS,normalizeSkins} from './skins.js';
import {FrameGate} from './frame-gate.js';
const $=id=>document.getElementById(id),canvas=$('world'),overlay=$('overlay'),ctx=overlay.getContext('2d');
const sound=new Sound(),controller=new XboxInput(),fxRandom=seededRandom(783);
document.addEventListener('pointerdown',()=>{if(sound.context?.state!=='running')sound.start();},{passive:true});
window.addEventListener('resize',()=>frameGate.invalidate());
const storage={get(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}},set(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Private/quota-limited storage must not stop the game. */}}};
const stored=storage.get('quickscoper.settings',{});
const prefs={sensitivity:1,volume:0.45,musicVolume:0.3,padSensitivity:1,deadzone:0.16,profile:'mouse',sniper:false,invert:false,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,lowQuality:false,slowmo:true,skins:normalizeSkins()};
if(stored&&typeof stored==='object'){
  for(const key of ['sensitivity','volume'])if(typeof stored[key]==='number'&&Number.isFinite(stored[key]))prefs[key]=clamp(stored[key],key==='volume'?0:0.3,key==='volume'?1:2.5);
  for(const [key,min,max] of [['musicVolume',0,1],['padSensitivity',0.3,2.5],['deadzone',0.05,0.35]])if(Number.isFinite(stored[key]))prefs[key]=clamp(stored[key],min,max);
  if(['mouse','free','xbox'].includes(stored.profile))prefs.profile=stored.profile;
  for(const key of ['sniper','invert','reduced','lowQuality','slowmo'])if(typeof stored[key]==='boolean')prefs[key]=stored[key];
  prefs.skins=normalizeSkins(stored.skins);
}
const bestKey=()=>prefs.sniper?'quickscoper.best.sniper':'quickscoper.best';
const bests={};
for(const key of ['quickscoper.best','quickscoper.best.sniper']){
  const best=storage.get(key,0);
  bests[key]=Number.isFinite(best)&&best>=0?best:0;
}
let selectedMode='run',game=new Game('practice'),renderer=null,graphicsLost=false,state='menu',keys=new Set(),aim=false;
let mouseCaptured=false;
let pad={},padJump=false,lastPadAim=false,last=0,accumulator=0,hudElapsed=0,controllerStatus='',announcementUntil=0,hitTime=0,hitHead=false,hitKilled=false,damageTime=0,feed=[];
const effects={particles:[],tracers:[],labels:[],rings:[],indicators:[],slowWave:0},particlePool=[];
// Paused and results frames are static: VANILLAJS FrameGate skips redundant redraws.
const frameGate=new FrameGate();let contextEpoch=0;
function showError(message){$('error').hidden=false;$('error').textContent=message;}
function clearInput(){keys.clear();aim=false;pad={connected:pad.connected};padJump=false;lastPadAim=false;controller.reset();game.resetWeaponInput();$('charge').hidden=true;}
function resetEffects(){particlePool.push(...effects.particles);effects.particles.length=0;effects.tracers.length=0;effects.labels.length=0;effects.rings.length=0;effects.indicators.length=0;effects.slowWave=0;feed=[];hitTime=0;damageTime=0;announcementUntil=0;$('announcement').replaceChildren();$('kill-feed').replaceChildren();}
function updateBest(){
  const best=bests[bestKey()];
  $('best-score').textContent=`${prefs.sniper?'SNIPER':'CLASSIC'} BEST ${best?best.toLocaleString():'—'}`;
}
function chooseMode(mode){selectedMode=mode;for(const name of ['run','practice']){const b=$(`mode-${name}`);b.classList.toggle('active',mode===name);b.setAttribute('aria-pressed',String(mode===name));}}
$('mode-run').onclick=()=>chooseMode('run');$('mode-practice').onclick=()=>chooseMode('practice');
$('style-classic').onclick=()=>{prefs.sniper=false;syncPrefs();};
$('style-sniper').onclick=()=>{prefs.sniper=true;syncPrefs();};
function syncPrefs(){
  $('style-classic').setAttribute('aria-pressed',String(!prefs.sniper));
  $('style-sniper').setAttribute('aria-pressed',String(prefs.sniper));
  $('guide-action').textContent=prefs.sniper?'HOLD & RELEASE':'FIRE';
  updateBest();
  $('sensitivity').value=prefs.sensitivity;$('sens-output').value=prefs.sensitivity.toFixed(2);
  $('volume').value=prefs.volume;$('volume-output').value=`${Math.round(prefs.volume*100)}%`;
  $('invert').checked=prefs.invert;$('reduced').checked=prefs.reduced;$('low-quality').checked=prefs.lowQuality;$('slowmo').checked=prefs.slowmo;
  $('music-volume').value=prefs.musicVolume;$('music-output').value=`${Math.round(prefs.musicVolume*100)}%`;
  $('pad-sensitivity').value=prefs.padSensitivity;$('pad-output').value=prefs.padSensitivity.toFixed(2);
  $('deadzone').value=prefs.deadzone;$('deadzone-output').value=`${Math.round(prefs.deadzone*100)}%`;
  $('profile').value=prefs.profile;$('control-profile').value=prefs.profile;
  const xbox=prefs.profile==='xbox';
  $('menu-note').textContent=xbox?'XBOX · A TO START · CLICK ONCE FOR AUDIO':prefs.profile==='free'?'HOLD Q TO REPOSITION MOUSE · ESC TO PAUSE':'KEYBOARD + MOUSE · ESC TO PAUSE';
  $('guide-move').textContent=xbox?'LS':'W A S D';$('guide-aim').textContent=xbox?'LT':'RMB';$('guide-fire').textContent=xbox?'RT':'LMB';$('guide-reload').textContent=xbox?'X':'R';
  sound.setVolume(prefs.volume);sound.setMusicVolume(prefs.musicVolume);storage.set('quickscoper.settings',prefs);
  game.options.slowmo=prefs.slowmo;renderer?.setSkins(prefs.skins);syncSkinButtons();frameGate.invalidate();
}
for(const [id,key] of [['sensitivity','sensitivity'],['volume','volume'],['music-volume','musicVolume'],['pad-sensitivity','padSensitivity'],['deadzone','deadzone'],['invert','invert'],['reduced','reduced'],['low-quality','lowQuality'],['slowmo','slowmo']]){
  $(id).addEventListener('input',()=>{prefs[key]=$(id).type==='checkbox'?$(id).checked:Number($(id).value);syncPrefs();});
}
for(const id of ['profile','control-profile'])$(id).addEventListener('change',()=>{prefs.profile=$(id).value;clearInput();syncPrefs();});
function openSettings(){sound.start();$('settings').showModal();}
$('settings-open').onclick=openSettings;$('pause-settings').onclick=openSettings;
$('help-open').onclick=()=>$('help').showModal();
// Previews may disallow form submission, including method="dialog".
for(const button of document.querySelectorAll('dialog .close, dialog .primary')){
  button.type='button';
  button.onclick=()=>button.closest('dialog').close();
}
// Skins wardrobe (adapted from Bullet-Time). Cosmetic only.
function buildSkins(){
  for(const group of [{key:'rifle',title:'QS–01 FINISH',skins:RIFLE_SKINS,prefix:'rifle'},{key:'bots',title:'TRAINING BOTS',skins:BOT_SKINS,prefix:'bots'}]){
    const section=document.createElement('section'),heading=document.createElement('h3'),row=document.createElement('div');
    section.className='skin-group';heading.textContent=group.title;row.className='skin-row';row.setAttribute('role','group');row.setAttribute('aria-label',group.title);
    for(const [id,skin] of Object.entries(group.skins)){
      const button=document.createElement('button'),img=document.createElement('img'),name=document.createElement('b'),note=document.createElement('small');
      button.type='button';button.className='skin';button.dataset.group=group.key;button.dataset.skin=id;
      img.src=`./assets/skins/${group.prefix}-${id}.svg`;img.alt='';img.width=100;img.height=60;name.textContent=skin.name;note.textContent=skin.note;
      button.append(img,name,note);button.onclick=()=>{prefs.skins=normalizeSkins({...prefs.skins,[group.key]:id});syncPrefs();};row.append(button);
    }
    section.append(heading,row);$('skin-groups').append(section);
  }
}
function syncSkinButtons(){for(const b of document.querySelectorAll('.skin'))b.setAttribute('aria-pressed',String(prefs.skins[b.dataset.group]===b.dataset.skin));}
function openSkins(){sound.start();$('skins').showModal();}
$('skins-open').onclick=openSkins;$('pause-skins').onclick=openSkins;buildSkins();
function setScreen(next){
  state=next;frameGate.invalidate();if(next!=='playing')sound.stopMusic();$('menu').hidden=next!=='menu';$('pause').hidden=next!=='paused';$('results').hidden=next!=='results';$('hud').hidden=next==='menu'||next==='results';
  if(next!=='playing')mouseCaptured=false;
  $('mouse-hint').hidden=next!=='playing'||prefs.profile==='xbox'||mouseCaptured;
}
function readyToPlay(){
  if(!renderer||graphicsLost||document.hidden)return false;
  if(prefs.profile!=='xbox'||pad.connected)return true;
  // Keep the device selector accessible if a saved controller is missing.
  if(state==='results')menu();
  if(state==='menu')$('profile').focus();
  else $('lock-message').textContent='Connect an Xbox controller and press a button, or choose keyboard + mouse in Settings.';
  return false;
}
function enterGame(){
  $('lock-message').textContent='';sound.start();
  // Start with ordinary mouse input. Embedded browsers may reject capture,
  // omit the API, or never send a pointerlockchange event.
  clearInput();setScreen('playing');canvas.focus({preventScroll:true});
  last=performance.now();accumulator=0;
  if(prefs.profile==='mouse'&&canvas.requestPointerLock){
    try{canvas.requestPointerLock()?.catch(()=>{});}catch{/* Keep playing without capture. */}
  }
}
function resumeGame(){if(readyToPlay())enterGame();}
function startRun(){
  if(!readyToPlay())return;
  game=new Game(selectedMode,Date.now()>>>0,{slowmo:prefs.slowmo,sniper:prefs.sniper});resetEffects();
  $('weapon-name').textContent=prefs.sniper?'QS–01 / SNIPER':'QS–01 / BOLT ACTION';
  $('hud-mode').textContent=selectedMode==='run'?'THE CIRCUIT / 90 SEC':'FREE RANGE / PRACTICE';
  $('timer-label').textContent=selectedMode==='run'?'TIME REMAINING':'NO TIME LIMIT';
  enterGame();sound.play('start');
  if(prefs.sniper)announce('SNIPER',`Hold ${prefs.profile==='xbox'?'RT':'LMB'} to charge. Release to fire.`,2.3);
  else announce(selectedMode==='run'?'MAKE IT COUNT.':'FIND YOUR RHYTHM.',selectedMode==='run'?'90 seconds. Stack those quickscopes.':'No timer. No incoming fire.',2.3);
  updateHUD();
}
function pauseGame(){
  if(state!=='playing')return;
  clearInput();accumulator=0;setScreen('paused');
  if(document.pointerLockElement===canvas)document.exitPointerLock();
  $('resume').focus();
}
function menu(){
  clearInput();setScreen('menu');if(document.pointerLockElement)document.exitPointerLock();
  resetEffects();game=new Game('practice');updateBest();$('start').focus();
}
$('start').onclick=startRun;$('restart').onclick=startRun;$('play-again').onclick=startRun;
$('resume').onclick=resumeGame;$('quit').onclick=menu;$('results-menu').onclick=menu;
document.addEventListener('pointerlockchange',()=>{
  if(document.pointerLockElement===canvas){
    // A late grant must never resume a run after blur, pause or a menu change.
    if(state!=='playing'||prefs.profile!=='mouse'){document.exitPointerLock();return;}
    mouseCaptured=true;$('mouse-hint').hidden=true;
  }else if(mouseCaptured)pauseGame();
});
window.addEventListener('blur',pauseGame);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseGame();});
window.addEventListener('keydown',e=>{
  if(state!=='playing')return;
  if(['KeyP','Escape','Tab'].includes(e.code)){e.preventDefault();pauseGame();return;}
  const handled=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ControlLeft','ControlRight','ShiftLeft','ShiftRight','KeyC','KeyR','KeyM','KeyQ'];
  if(handled.includes(e.code))e.preventDefault();
  keys.add(e.code);
  if(!e.repeat&&e.code==='KeyR'){game.reload();consumeEvents();updateHUD();}
  if(!e.repeat&&e.code==='KeyM')announce(sound.toggle()?'SOUND OFF':'SOUND ON','',0.8);
});
window.addEventListener('keyup',e=>keys.delete(e.code));
const mouseActive=()=>state==='playing'&&prefs.profile!=='xbox'&&(!mouseCaptured||document.pointerLockElement===canvas);
function releaseMouseShot(){
  // The first release consumes the hold. Later events for it are harmless.
  if(!game.weapon.charging||!mouseActive())return;
  game.releaseShot(aim);consumeEvents();updateHUD();
}
// With RMB held, letting go of LMB produces pointermove with buttons=2.
// Ignore zero-button movement generated while pointer lock recenters.
window.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'&&aim&&e.buttons===2)releaseMouseShot();
},true);
window.addEventListener('pointerup',e=>{
  if(e.pointerType==='mouse'&&e.button===0)releaseMouseShot();
},true);
window.addEventListener('pointercancel',e=>{
  if(e.pointerType==='mouse'&&mouseActive()){aim=false;game.resetWeaponInput();updateHUD();}
});
window.addEventListener('mouseout',e=>{
  // The release may happen outside the preview. Discard the hold on exit.
  if(mouseActive()&&!mouseCaptured&&!e.relatedTarget){aim=false;game.resetWeaponInput();updateHUD();}
});
window.addEventListener('mousemove',e=>{
  if(aim&&e.buttons===2)releaseMouseShot();
  if(!mouseActive()||(!mouseCaptured&&keys.has('KeyQ')))return;
  const scale=0.0021*prefs.sensitivity*lookScale(game.weapon.ads,game.options.sniper);
  game.player.yaw+=e.movementX*scale;game.player.pitch=clamp(game.player.pitch-e.movementY*scale*(prefs.invert?-1:1),-1.48,1.48);
});
window.addEventListener('mousedown',e=>{
  if(!mouseActive())return;
  e.preventDefault();
  if(e.button===2){if(!aim)sound.play('scope');aim=true;}
  if(e.button===0){game.requestShot(aim);consumeEvents();updateHUD();}
});
window.addEventListener('mouseup',e=>{
  if(!mouseActive())return;
  if(e.button===2){aim=false;game.releaseScope();updateHUD();}
  if(e.button===0)releaseMouseShot();
},true);
window.addEventListener('click',e=>{
  if(e.button===0&&e.detail>0&&!(e.buttons&1))releaseMouseShot();
},true);
canvas.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('contextmenu',e=>{if(state==='playing')e.preventDefault();});
const down=(...codes)=>codes.some(c=>keys.has(c));
function input(){if(prefs.profile==='xbox'){const jump=padJump;padJump=false;return {...pad,jump};}return {forward:down('KeyW','ArrowUp'),back:down('KeyS','ArrowDown'),left:down('KeyA','ArrowLeft'),right:down('KeyD','ArrowRight'),sprint:down('ShiftLeft','ShiftRight'),crouch:down('KeyC','ControlLeft','ControlRight'),jump:down('Space'),aim};}
function pollController(){
  const wasConnected=pad.connected;
  try{pad=controller.sample(navigator.getGamepads?.(),prefs.deadzone);}catch{pad={connected:false};}
  const message=pad.connected?'XBOX READY · RELEASE CONTROLS AFTER RESUMING':
    prefs.profile==='xbox'?'CONNECT A CONTROLLER AND PRESS A BUTTON OR CHOOSE KEYBOARD + MOUSE':'XBOX: CONNECT, THEN PRESS A BUTTON';
  if(message!==controllerStatus){controllerStatus=message;$('controller-status').textContent=message;$('controller-settings-status').textContent=message;}
  if(state==='playing'&&prefs.profile==='xbox'&&((wasConnected&&!pad.connected)||pad.replaced)){pauseGame();$('lock-message').textContent='Controller disconnected or changed. Reconnect, release the controls, then resume.';return;}
  if(prefs.profile!=='xbox'||!pad.connected||document.hidden||!document.hasFocus())return;
  if(state==='playing'){
    if(pad.pause){pauseGame();return;}
    padJump=padJump||pad.jump;
    if(pad.aim&&!lastPadAim)sound.play('scope');
    // Resolve simultaneous RT/LT release with the last visible aim.
    if(pad.fireReleased&&!pad.reload)game.releaseShot(pad.aim||lastPadAim);
    if(!pad.aim&&lastPadAim)game.releaseScope();
    lastPadAim=pad.aim;
    if(pad.fire)game.requestShot(pad.aim);
    if(pad.reload)game.reload();
    return;
  }
  const dialog=document.querySelector('dialog[open]');
  if(dialog&&pad.back){dialog.close();return;}
  if(!dialog&&state==='paused'&&pad.pause){resumeGame();return;}
  const root=dialog||$(state==='paused'?'pause':state==='results'?'results':'menu');
  const controls=Array.from(root.querySelectorAll('button,input,select')).filter(n=>!n.disabled&&n.getClientRects().length);
  let current=controls.indexOf(document.activeElement);
  if(pad.up||pad.down){current=(current+(pad.up?-1:1)+controls.length)%controls.length;controls[current]?.focus();}
  const node=controls[current];
  if((pad.left||pad.right)&&node){
    if(node.tagName==='SELECT'){node.selectedIndex=(node.selectedIndex+(pad.left?-1:1)+node.options.length)%node.options.length;node.dispatchEvent(new Event('change'));}
    if(node.type==='range'){node.value=clamp(Number(node.value)+(pad.left?-1:1)*Number(node.step||0.05),Number(node.min),Number(node.max));node.dispatchEvent(new Event('input'));}
  }
  if(pad.accept){if(node&&node.tagName!=='SELECT'&&node.type!=='range')node.click();else if(!dialog&&current<0)(state==='menu'?$('start'):state==='paused'?$('resume'):$('play-again')).click();}
}
function announce(title,subtitle='',seconds=1){
  const node=$('announcement');node.replaceChildren(document.createTextNode(title));
  if(subtitle){const sub=document.createElement('small');sub.textContent=subtitle;node.append(sub);}
  announcementUntil=game.time+seconds;
}
function consumeEvents(){
  let sounds=0,labelRow=0;
  for(const event of game.drainEvents()){
    // A collateral has one hit/kill cue plus its own flourish, not six identical
    // waveforms stacked at full volume when several targets fall together.
    const once=event.type==='hit'?1:event.type==='kill'?2:0;
    if(!once||!(sounds&once))sound.play(event.type);sounds|=once;
    if(event.type==='shot'){
      labelRow=0;
      const end=event.hit.end,distance=end.distance;
      // Start in front of the near plane, not at the eye: a ribbon crossing the
      // camera clips into a huge triangle while scoped.
      if(distance>0.2)effects.tracers.push({origin:event.origin.map((v,i)=>v+(end.point[i]-v)/distance*Math.min(0.9,distance/2)+(i===1?-0.12:0)),point:end.point,charge:event.charge,life:0.075});
      if(event.hit.end.kind==='wall')particles(event.hit.end.point,7,[0.85,0.78,0.52]);
    }
    if(event.type==='enemyShot')effects.tracers.push({...event,enemy:true,life:0.12});
    if(event.type==='hit'){
      hitTime=0.2;hitHead=event.head;hitKilled=event.killed;
      if(!event.killed){
        particles(event.point,6,[0.31,0.69,0.61]);
        if(game.options.sniper)effects.labels.push({point:[...event.point],text:`${event.damage} DMG${event.slowed?' · SLOWED':''}`,life:0.75,row:labelRow++});
      }
    }
    if(event.type==='kill'){
      particles(event.position,64,event.head?[1,0.8,0.36]:[0.38,0.95,0.82],true);
      effects.labels.push({point:[...event.point],text:`+${event.points}`,life:0.9,row:labelRow++});
      const name=event.quick?'QUICKSCOPE':event.head?'HEADSHOT':'ELIMINATION';
      feed.unshift({text:`${name} ${event.head&&event.quick?' / HEADSHOT':''}  +${event.points}`,until:game.time+3});feed=feed.slice(0,3);renderFeed();
      if(event.combo>=2)announce(`${Math.min(event.combo,5)}× ${event.combo>=5?'ON FIRE':event.combo>=3?'CHAIN REACTION':'DOUBLE UP'}`,event.quick?'QUICKSCOPE BONUS':'KEEP THE CHAIN ALIVE',0.8);
    }
    if(event.type==='collateral'){
      announce(`${event.kills} IN ONE / COLLATERAL`,`+${event.bonus} PENETRATION BONUS`,1.6);
      feed.unshift({text:`COLLATERAL ×${event.kills}  +${event.bonus}`,until:game.time+4});feed=feed.slice(0,3);renderFeed();
    }
    if(event.type==='damage'){damageTime=0.35;if(event.from)effects.indicators.push({x:event.from[0],z:event.from[1],life:1.2});}
    if(event.type==='slowmo'){
      effects.slowWave=1;const t=effects.tracers.findLast(t=>!t.enemy);
      if(t&&!prefs.reduced){
        const d=t.point.map((v,i)=>v-t.origin[i]),length=Math.hypot(...d),dir=d.map(v=>v/(length||1));
        for(let at=2.5;at<length&&effects.rings.length<40;at+=2.2)effects.rings.push({pos:t.origin.map((v,i)=>v+dir[i]*at),dir,radius:0.03,life:0.55,max:0.55});
      }
    }
    if(event.type==='respawn'){clearInput();announce('BACK ON YOUR FEET.','−200 points · brief spawn protection',1.8);}
    if(event.type==='end')finish();
  }
}
function particles(point,count,color,body=false){
  if(prefs.reduced)count=Math.min(count,6);else if(prefs.lowQuality)count=Math.ceil(count/2);
  const cap=prefs.reduced?36:prefs.lowQuality?128:320;
  for(let i=0;i<count&&effects.particles.length<cap;i++){
    const p=particlePool.pop()||{},angle=fxRandom()*Math.PI*2,velocity=1.5+fxRandom()*3;
    Object.assign(p,{x:point[0]+(body?(fxRandom()-0.5)*0.8:0),y:point[1]+(body?0.1+fxRandom()*2.1:0),z:point[2]+(body?(fxRandom()-0.5)*0.6:0),vx:Math.cos(angle)*velocity,vy:1+fxRandom()*3,vz:Math.sin(angle)*velocity,size:0.025+fxRandom()*0.06,life:0.45+fxRandom()*0.65,color,dust:body});
    effects.particles.push(p);
  }
}
function compact(array,update,onExpire){let write=0;for(let read=0;read<array.length;read++){const value=array[read];update(value);if(value.life>0)array[write++]=value;else onExpire?.(value);}array.length=write;}
function renderFeed(){const node=$('kill-feed');node.replaceChildren();for(const f of feed){const row=document.createElement('div');row.textContent=f.text;node.append(row);}}
const slowAmount=()=>clamp((1-game.timeScale)/(1-RULES.slowmoScale),0,1);
function updateEffects(realDt){
  // World effects follow the world clock: dust and tracers hang during slow motion.
  let dt=realDt*game.timeScale;const drag=Math.exp(-2*dt);
  compact(effects.particles,p=>{p.life-=dt;p.vy-=(p.dust?0.8:12)*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.vx*=drag;p.vz*=drag;if(p.y<0.03){p.y=0.03;p.vy=Math.abs(p.vy)*0.2;}},p=>particlePool.push(p));
  compact(effects.tracers,t=>{t.life-=dt;});
  compact(effects.rings,r=>{r.life-=dt;r.radius+=dt*0.4;});
  compact(effects.indicators,i=>{i.life-=realDt;});effects.slowWave=Math.max(0,effects.slowWave-realDt*2.2);
  dt=realDt;
  compact(effects.labels,l=>{l.life-=dt;l.point[1]+=dt*0.45;});
  hitTime=Math.max(0,hitTime-dt);damageTime=Math.max(0,damageTime-dt);
  if(announcementUntil>0&&game.time>announcementUntil){$('announcement').replaceChildren();announcementUntil=0;}
  if(feed.some(f=>f.until<game.time)){feed=feed.filter(f=>f.until>=game.time);renderFeed();}
}
function weaponStatus(w){
  if(w.reload>0)return `RELOADING ${Math.ceil((1-w.reload/RULES.reload)*100)}%`;
  if(w.bolt>0)return 'CYCLING BOLT';
  if(!w.ammo)return prefs.profile==='xbox'?'X TO RELOAD':'R TO RELOAD';
  if(w.queued>0)return 'SHOT QUEUED';
  if(!game.options.sniper)return 'READY';
  const fire=prefs.profile==='xbox'?'RT':'LMB';
  return w.charging?`RELEASE ${fire} TO FIRE`:`HOLD ${fire} TO CHARGE`;
}
function updateHUD(){
  const w=game.weapon,s=game.stats,p=game.player;
  const t=Math.ceil(game.remaining);$('time').textContent=game.mode==='practice'?'∞':`${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;
  $('time').parentElement.classList.toggle('urgent',game.mode==='run'&&t<=15);
  $('score').textContent=String(s.score).padStart(6,'0');$('ammo').textContent=String(w.ammo).padStart(2,'0');
  $('combo').textContent=game.combo>1?`${Math.min(game.combo,5)}× MULTIPLIER / ${game.combo} CHAIN`:'BUILD A STREAK';
  $('weapon-status').textContent=weaponStatus(w);
  $('charge').hidden=!w.charging||w.bolt>0;
  if(!$('charge').hidden){
    $('charge').classList.toggle('full',w.charge===1);
    $('charge-state').textContent=w.charge===1?'FULL CHARGE':'CHARGING';
    $('charge-value').textContent=`${sniperPower(w.charge)} PWR`;
    $('charge-fill').style.width=`${100*w.charge}%`;
  }
  $('health-value').textContent=Math.ceil(p.health);$('health-bar').style.width=`${p.health}%`;$('health-bar').style.background=p.health<35?'#ff9b64':'#deef80';
  $('status-text').textContent=p.invulnerable>0?'SPAWN PROTECTION':prefs.profile==='xbox'?'LS SPRINT · A JUMP · B CROUCH · MENU PAUSE':game.mode==='practice'?'FREE RANGE · ESC FOR MENU':'SHIFT SPRINT · SPACE JUMP · C CROUCH';
  $('scope-tip').textContent=w.aiming?(w.adsTime<RULES.quickStart?'SETTLING…':w.adsTime<=RULES.quickEnd?'QUICKSCOPE WINDOW':'STEADY AIM'):(w.ammo===0&&w.reload===0?(prefs.profile==='xbox'?'PRESS X TO RELOAD':'PRESS R TO RELOAD'):'');
}
function finish(){
  clearInput();const s=game.stats,key=bestKey(),newRecord=s.score>bests[key];
  if(newRecord){bests[key]=s.score;storage.set(key,s.score);}updateBest();
  $('final-score').textContent=s.score.toLocaleString();$('record-label').textContent=newRecord?'NEW PERSONAL BEST':'FINAL SCORE';
  const stats=[['ELIMINATIONS',s.kills],['ACCURACY',`${s.shots?Math.round(s.hits/s.shots*100):0}%`],['QUICKSCOPES',s.quick],['HEADSHOTS',s.heads],['BEST CHAIN',s.bestCombo],['COLLATERALS',s.collaterals],['MOST IN ONE',s.bestCollateral],['TARGETS HIT',s.targetsHit],['RESPAWNS',s.deaths]];
  $('results-grid').replaceChildren();for(const [label,value] of stats){const cell=document.createElement('div'),b=document.createElement('b'),small=document.createElement('small');b.textContent=value;small.textContent=label;cell.append(b,small);$('results-grid').append(cell);}
  $('rank').textContent=s.quick>=25?'S-RANK / BLINK AND THEY MISS YOU.':s.quick>=15?'A-RANK / YOU FOUND THE RHYTHM.':s.quick>=7?'B-RANK / CLEAN WORK. KEEP SNAPPING.':'RANGE REGULAR / EVERY SHOT IS PRACTICE.';
  setScreen('results');if(document.pointerLockElement)document.exitPointerLock();$('play-again').focus();
}
function drawOverlay(){
  const width=overlay.clientWidth,height=overlay.clientHeight,dpr=Math.min(devicePixelRatio||1,1.6);
  if(overlay.width!==Math.round(width*dpr)||overlay.height!==Math.round(height*dpr)){overlay.width=Math.round(width*dpr);overlay.height=Math.round(height*dpr);}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  if(state==='menu'||state==='results')return;
  const x=width/2,y=height/2,w=game.weapon,ads=smooth(w.ads),slow=slowAmount();
  if(slow>0.02){
    const g=ctx.createRadialGradient(x,y,Math.min(width,height)*0.25,x,y,Math.hypot(x,y));
    g.addColorStop(0,'rgba(40,24,6,0)');g.addColorStop(1,`rgba(36,18,4,${0.5*slow})`);ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
  }
  if(effects.slowWave>0&&!prefs.reduced){ctx.strokeStyle=`rgba(255,214,140,${effects.slowWave*0.5})`;ctx.lineWidth=2+effects.slowWave*8;ctx.beginPath();ctx.arc(x,y,(1-effects.slowWave)*Math.hypot(x,y),0,Math.PI*2);ctx.stroke();}
  // Directional damage: an arc pointing at the bot that hit you.
  for(const i of effects.indicators){
    const p=game.player,angle=Math.atan2(i.x-p.x,-(i.z-p.z))-p.yaw-Math.PI/2;
    ctx.strokeStyle=`rgba(255,120,70,${Math.min(1,i.life)*0.85})`;ctx.lineWidth=5;ctx.beginPath();ctx.arc(x,y,92,angle-0.28,angle+0.28);ctx.stroke();
  }
  if(ads>0.15){
    const radius=Math.min(width,height)*0.43;
    ctx.save();ctx.globalAlpha=clamp((ads-0.15)/0.55,0,1);ctx.fillStyle='#050a08';ctx.beginPath();ctx.rect(0,0,width,height);ctx.arc(x,y,radius,0,Math.PI*2,true);ctx.fill('evenodd');
    ctx.strokeStyle='#161d18';ctx.lineWidth=9;ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.stroke();
    ctx.lineWidth=1;ctx.strokeStyle='#151d17';ctx.beginPath();ctx.moveTo(x-radius,y);ctx.lineTo(x-9,y);ctx.moveTo(x+9,y);ctx.lineTo(x+radius,y);ctx.moveTo(x,y-radius);ctx.lineTo(x,y-9);ctx.moveTo(x,y+9);ctx.lineTo(x,y+radius);ctx.stroke();
    ctx.fillStyle='#121c16';for(let i=-4;i<=4;i++)if(i){ctx.fillRect(x+i*radius/6-1.5,y-2,3,4);ctx.fillRect(x-2,y+i*radius/6-1.5,4,3);}
    ctx.fillStyle='#bd442b';ctx.fillRect(x-1,y-1,2,2);
    ctx.fillStyle='#243221';ctx.font='9px monospace';ctx.textAlign='center';ctx.fillText(game.options.sniper?'QS–01   /   4×':'QS–01   /   3×',x,y+radius*0.7);
    // Timing arc records the same interval used by scoring.
    if(w.aiming&&w.adsTime<=RULES.quickEnd){ctx.strokeStyle=w.adsTime>=RULES.quickStart?'#deef80':'#ffffff66';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,radius+7,-Math.PI/2,-Math.PI/2+Math.PI*2*clamp(w.adsTime/RULES.quickEnd,0,1));ctx.stroke();}
    ctx.restore();
  }
  if(ads<0.85){
    ctx.globalAlpha=1-ads;const gap=5+w.recoil*18+(game.sprinting?6:0);
    ctx.strokeStyle='#f1f4d8';ctx.lineWidth=1.4;ctx.beginPath();for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){ctx.moveTo(x+dx*gap,y+dy*gap);ctx.lineTo(x+dx*(gap+6),y+dy*(gap+6));}ctx.stroke();ctx.fillStyle='#f1f4d8';ctx.fillRect(x-1,y-1,2,2);ctx.globalAlpha=1;
  }
  if(hitTime>0){ctx.globalAlpha=Math.min(1,hitTime*8);ctx.strokeStyle=hitHead?'#ffb570':hitKilled?'#deef80':'white';ctx.lineWidth=2;ctx.beginPath();for(const [dx,dy]of [[1,1],[-1,1],[1,-1],[-1,-1]]){ctx.moveTo(x+dx*7,y+dy*7);ctx.lineTo(x+dx*14,y+dy*14);}ctx.stroke();ctx.globalAlpha=1;}
  ctx.font='bold 17px monospace';ctx.textAlign='center';
  for(const label of effects.labels){const p=renderer.project(label.point);if(p){ctx.globalAlpha=Math.min(1,label.life*2);ctx.fillStyle='#e9f4a8';ctx.shadowBlur=4;ctx.shadowColor='#102519';ctx.fillText(label.text,p[0],p[1]-25-label.row*21);}}
  ctx.shadowBlur=0;ctx.globalAlpha=1;
  if(damageTime>0){
    if(prefs.reduced){ctx.strokeStyle='#ff9b64';ctx.lineWidth=5;ctx.strokeRect(3,3,width-6,height-6);}
    else{const gradient=ctx.createRadialGradient(x,y,height*0.2,x,y,width*0.7);gradient.addColorStop(0,'#be402000');gradient.addColorStop(1,`rgba(170,45,20,${damageTime*1.8})`);ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);}
  }
  if(w.reload>0){const progress=1-w.reload/RULES.reload;ctx.fillStyle='#ffffff40';ctx.fillRect(x-55,y+48,110,2);ctx.fillStyle='#deef80';ctx.fillRect(x-55,y+48,110*progress,2);}
}
function frame(now){
  const delta=Math.min(0.1,Math.max(0,(now-last)/1000));last=now;
  pollController();
  if(state==='playing'){
    accumulator+=delta;
    while(accumulator>=1/120){
      if(prefs.profile==='xbox'){const scale=2.6*prefs.padSensitivity*lookScale(game.weapon.ads,game.options.sniper,true)/120;game.player.yaw+=(pad.lookX||0)*scale;game.player.pitch=clamp(game.player.pitch-(pad.lookY||0)*scale*(prefs.invert?-1:1),-1.48,1.48);}
      game.step(1/120,input());updateEffects(1/120);consumeEvents();accumulator-=1/120;if(state!=='playing'){accumulator=0;break;}}
    hudElapsed+=delta;if(hudElapsed>=0.05){updateHUD();hudElapsed=0;}
  }
  sound.music(state==='playing',Math.min(5,game.combo));sound.setSlow(state==='playing'?slowAmount():0);
  if(renderer&&!graphicsLost){
    const draw=()=>{renderer.render(game,effects,{menu:state==='menu',time:now/1000,quality:prefs.lowQuality?0:1,reduced:prefs.reduced,slow:slowAmount()});drawOverlay();};
    if(state==='paused'||state==='results'){
      // Nothing moves on these screens; redraw only when the screen, size or settings change.
      const width=Math.max(1,Math.round(canvas.clientWidth*(devicePixelRatio||1))),height=Math.max(1,Math.round(canvas.clientHeight*(devicePixelRatio||1)));
      frameGate.present({key:state,width,height,contextEpoch},draw);
    }else{frameGate.invalidate();draw();}
  }
  requestAnimationFrame(frame);
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();graphicsLost=true;pauseGame();$('lock-message').textContent='Graphics context lost. Reload this page to restore the renderer.';$('resume').disabled=true;});
canvas.addEventListener('webglcontextrestored',()=>{
  try{renderer=new Renderer(canvas,game.world);renderer.setSkins(prefs.skins);contextEpoch++;frameGate.invalidate();graphicsLost=false;$('resume').disabled=false;$('lock-message').textContent='Graphics restored. Resume when ready.';}catch(error){$('lock-message').textContent=error.message;}
});
async function offline(){
  if(!('serviceWorker' in navigator)||!isSecureContext){$('offline-status').textContent='LOCAL SERVER / ONLINE PLAY';return;}
  try{
    await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;
    const registration=await navigator.serviceWorker.getRegistration();
    // A ready active worker has completed atomic caching of all runtime files.
    $('offline-status').textContent='● OFFLINE READY';
    registration?.addEventListener('updatefound',()=>{
      const worker=registration.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)$('offline-status').textContent='UPDATE READY · CLOSE ALL GAME TABS TO APPLY';});
    });
  }catch{$('offline-status').textContent='ONLINE PLAY / OFFLINE CACHE UNAVAILABLE';}
}
syncPrefs();
try{renderer=new Renderer(canvas,game.world);renderer.setSkins(prefs.skins);requestAnimationFrame(frame);}catch(error){showError(error.message);$('start').disabled=true;}
$('start').focus();
offline();
