// CI-only browser smoke. The shipped game has no dependency on Playwright.
const {chromium}=require('playwright');
const {createServer}=require('node:http');
const {readFile,mkdir}=require('node:fs/promises');
const {resolve,extname,sep}=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
  const root=resolve('dist'),base='/QUICKSCOPER/';
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
  const server=createServer(async(req,res)=>{
    try{
      const path=new URL(req.url,'http://localhost').pathname;
      if(!path.startsWith(base)){res.writeHead(404);res.end();return;}
      const file=resolve(root,decodeURIComponent(path.slice(base.length)||'index.html'));
      if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
      const data=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url=`http://127.0.0.1:${server.address().port}${base}`;
  let browser,page;
  try{
    browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const context=await browser.newContext({viewport:{width:1440,height:900}});page=await context.newPage();
    await page.addInitScript(()=>{window.__inputTrace=[];window.addEventListener('mousemove',e=>{if((e.movementX||e.movementY)&&window.__inputTrace.length<15)window.__inputTrace.push({dx:e.movementX,dy:e.movementY,locked:!!document.pointerLockElement});});});
    // Simulate lost mouse compatibility events while preserving real pointer input.
    await page.addInitScript(()=>{
      for(const type of ['mouseup','click'])window.addEventListener(type,e=>{
        if(!window.__dropMouseRelease||e.button!==0)return;
        if(type==='mouseup')window.__droppedUp=true;
        e.stopImmediatePropagation();
      },true);
    });
    const errors=[],badResponses=[];page.on('pageerror',error=>errors.push(error.message));
    page.on('response',response=>{if(response.status()>=400)badResponses.push(response.url());});
    await page.goto(url);await page.waitForFunction(()=>!document.getElementById('start').disabled);
    await page.waitForFunction(()=>document.getElementById('offline-status').textContent.includes('OFFLINE READY'));
    await mkdir('artifacts',{recursive:true});await page.screenshot({path:'artifacts/quickscoper-menu.png'});
    // Verify nonuniform world pixels, not merely successful context construction.
    const rendered=await page.evaluate(()=>{
      const canvas=document.getElementById('world'),gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
      return new Promise(resolve=>requestAnimationFrame(()=>{
        const pixels=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        const colors=new Set();for(let i=0;i<pixels.length;i+=400)colors.add(`${pixels[i]},${pixels[i+1]},${pixels[i+2]}`);
        resolve({colors:colors.size,error:gl.getError()});
      }));
    });
    assert.ok(rendered.colors>15,`Scene must render varied world pixels, got ${rendered.colors}`);assert.equal(rendered.error,0);
    console.log('Scene rendering and offline install: PASS');
    // Skins locker: every swatch loads, choices persist and reach the renderer.
    await page.locator('#skins-open').click();
    assert.equal(await page.locator('#skins .skin').count(),10);
    const brokenSwatches=await page.evaluate(()=>[...document.querySelectorAll('#skins img')].filter(i=>!i.complete||!i.naturalWidth).map(i=>i.src));
    assert.deepEqual(brokenSwatches,[]);await page.screenshot({path:'artifacts/quickscoper-skins.png'});
    await page.locator('#skins .skin[data-group="rifle"][data-skin="ember"]').click();await page.locator('#skins .skin[data-group="bots"][data-skin="hazard"]').click();
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('quickscoper.settings')).skins),{rifle:'ember',bots:'hazard'});
    assert.equal(await page.locator('#skins .skin[data-skin="ember"]').getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'LOOKING SHARP'}).click();
    console.log('Skins locker: swatches, selection and persistence: PASS');
    await page.locator('#mode-practice').click();await page.locator('#start').click();
    await page.waitForFunction(()=>document.pointerLockElement?.id==='world'&&document.getElementById('pause').hidden);
    await page.waitForFunction(()=>document.getElementById('pause').hidden);
    await page.screenshot({path:'artifacts/quickscoper-entry.png'});
    console.log('Entry input trace:',await page.evaluate(()=>window.__inputTrace));
    // CDP's absolute mouse-button coordinates can generate phantom movement under
    // Pointer Lock. Deliver button events without moving the captured pointer;
    // actual capture, keyboard input and movement remain browser-driven.
    const button=async(type,which=0)=>page.evaluate(({type,which})=>window.dispatchEvent(new MouseEvent(type,{button:which,bubbles:true,cancelable:true})),{type,which});
    await button('mousedown');await button('mouseup');await page.waitForFunction(()=>document.getElementById('ammo').textContent==='04');
    await button('mousedown',2);await page.waitForFunction(()=>document.getElementById('scope-tip').textContent.includes('AIM'));
    await page.screenshot({path:'artifacts/quickscoper-scope.png'});await button('mouseup',2);
    await page.keyboard.press('r');await page.waitForFunction(()=>document.getElementById('ammo').textContent==='05');
    await page.screenshot({path:'artifacts/quickscoper-game.png'});
    console.log('Firing, scope and reload: PASS');console.log('Input trace:',await page.evaluate(()=>window.__inputTrace));
    await page.keyboard.down('w');await page.waitForTimeout(250);await page.keyboard.up('w');
    await page.evaluate(()=>document.exitPointerLock());
    await page.locator('#pause').waitFor({state:'visible'});
    const before=await page.locator('#time').textContent();await page.waitForTimeout(250);assert.equal(await page.locator('#time').textContent(),before);
    console.log('Losing an acquired pointer lock pauses play: PASS');
    await page.locator('#restart').click();await page.waitForFunction(()=>document.pointerLockElement?.id==='world'&&document.getElementById('pause').hidden);
    assert.equal(await page.locator('#ammo').textContent(),'05');assert.equal(await page.locator('#score').textContent(),'000000');
    await page.keyboard.press('p');await page.locator('#pause').waitFor({state:'visible'});await page.locator('#quit').click();
    console.log('Restart, pause and menu return: PASS');
    await page.locator('#settings-open').click();await page.locator('#reduced').check();await page.getByRole('button',{name:'ALL SET'}).click();
    assert.equal(await page.locator('#style-classic').getAttribute('aria-pressed'),'true');
    await page.locator('#style-sniper').click();
    // Cached repository-subpath navigation must still boot with networking disabled.
    await context.setOffline(true);await page.reload();await page.locator('#start').waitFor({state:'visible'});
    assert.equal(await page.locator('#start').isEnabled(),true);
    assert.equal(await page.locator('#style-sniper').getAttribute('aria-pressed'),'true');
    await page.locator('#mode-practice').click();
    await page.locator('#settings-open').click();assert.equal(await page.locator('#reduced').isChecked(),true);await page.getByRole('button',{name:'ALL SET'}).click();
    await page.locator('#start').click();await page.waitForFunction(()=>document.pointerLockElement?.id==='world'&&document.getElementById('pause').hidden);
    // Reload cancels even with a full magazine. Unscoping alone keeps power.
    await button('mousedown',2);await button('mousedown');
    // A zero-button recenter event is not a release of the left button.
    await page.evaluate(()=>{
      window.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',buttons:0,button:-1}));
      window.dispatchEvent(new MouseEvent('mousemove',{buttons:0}));
    });
    assert.equal(await page.locator('#ammo').textContent(),'05');
    await page.locator('#charge').waitFor({state:'visible'});
    await button('mouseup',2);assert.equal(await page.locator('#charge').isVisible(),true);
    await page.keyboard.press('r');await button('mouseup');
    assert.equal(await page.locator('#charge').isHidden(),true);
    assert.equal(await page.locator('#ammo').textContent(),'05');
    await button('mousedown');await page.locator('#charge').waitFor({state:'visible'});
    await button('mousedown',2);
    await page.locator('#charge.full').waitFor({state:'visible'});
    assert.equal(await page.locator('#charge-value').textContent(),'300 PWR');
    assert.equal(await page.locator('#ammo').textContent(),'05');
    await page.screenshot({path:'artifacts/quickscoper-sniper.png'});
    await button('mouseup');await button('mouseup',2);
    assert.equal(await page.locator('#ammo').textContent(),'04');
    assert.equal(await page.locator('#charge').isHidden(),true);
    console.log('Offline Sniper: stored style, mouse cancel, full meter, one shot on release: PASS');
    // Keep RMB held across two charges. The first release has no mouseup
    // or click. The second gets every event, but must still fire only once.
    await page.mouse.down({button:'right'});
    for(const drop of [true,false]){
      await page.waitForFunction(()=>document.getElementById('scope-tip').textContent==='STEADY AIM');
      await page.evaluate(drop=>window.__dropMouseRelease=drop,drop);
      await page.mouse.down();
      await page.waitForFunction(()=>!document.getElementById('charge').hidden&&parseInt(document.getElementById('charge-value').textContent)>200);
      if(!drop)await page.locator('#charge.full').waitFor({state:'visible'});
      assert.equal(await page.locator('#ammo').textContent(),drop?'04':'03');
      await page.mouse.up();
      if(drop)assert.equal(await page.evaluate(()=>window.__droppedUp),true);
      assert.equal(await page.locator('#charge').isHidden(),true);
      assert.equal(await page.locator('#ammo').textContent(),drop?'03':'02');
    }
    await page.mouse.up({button:'right'});
    console.log('Captured mouse: left release above 200 with missing mouseup and at 300 with all events: PASS');
    await page.keyboard.press('p');await page.locator('#pause').waitFor({state:'visible'});
    assert.deepEqual(errors,[]);assert.deepEqual(badResponses,[]);
    console.log('Chromium: rendered world pixels; mouse capture; firing; scope; reload; movement; pause; restart; persisted settings; offline subpath reload: PASS');
    await context.setOffline(false);
    // Instrument only this test context; the distributed modules have no debug
    // globals. Feed standard Gamepad samples through the real app input loop.
    const controllerContext=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
    page=await controllerContext.newPage();page.on('pageerror',error=>errors.push(error.message));
    const appSource=await readFile(resolve(root,'src/app.js'),'utf8');
    await page.route('**/src/app.js',route=>route.fulfill({contentType:'text/javascript',body:appSource+'\nglobalThis.__qa={get game(){return game},get pad(){return pad},controller,effects,sound,frameGate};'}));
    await page.addInitScript(()=>{
      window.__pad={index:0,id:'Xbox standard smoke fixture',mapping:'standard',connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
      window.__padPolls=0;Object.defineProperty(navigator,'getGamepads',{value:()=>{window.__padPolls++;return window.__pad.connected?[window.__pad]:[];}});
    });
    await page.goto(url);await page.waitForFunction(()=>window.__qa&&document.getElementById('controller-status').textContent.includes('READY'));
    await page.locator('#profile').selectOption('xbox');await page.locator('#mode-practice').click();await page.locator('#start').click();
    await page.waitForFunction(()=>document.getElementById('menu').hidden&&document.getElementById('pause').hidden);
    assert.equal(await page.evaluate(()=>document.pointerLockElement),null);
    const padButton=async(index,value)=>{const poll=await page.evaluate(({index,value})=>{window.__pad.buttons[index]={value,pressed:value>0.5};return window.__padPolls;},{index,value});await page.waitForFunction(n=>window.__padPolls>n,poll);};
    const release=async()=>{const poll=await page.evaluate(()=>{window.__pad.axes.fill(0);for(const b of window.__pad.buttons){b.value=0;b.pressed=false;}return window.__padPolls;});await page.waitForFunction(n=>window.__padPolls>n&&!window.__qa.controller.blocked&&window.__qa.controller.previous.every(b=>!b),poll);};
    await release();
    await page.evaluate(()=>{
      const g=window.__qa.game;g.player.pitch=Math.atan2(1.2-1.68,10);
      g.bots=[8,3].map((z,id)=>({...g.bots[id],id,x:0,y:0,z,hp:100,alive:true,yaw:0,think:99,moveX:0,moveZ:0}));
    });
    // LT and RT together exercise the buffered 150 ms settle through actual input.
    await padButton(6,1);await padButton(7,1);
    await page.waitForFunction(()=>window.__qa.game.stats.collaterals===1);
    const collateral=await page.evaluate(()=>({stats:window.__qa.game.stats,particles:window.__qa.effects.particles.length,music:window.__qa.sound.musicActive,context:window.__qa.sound.context.state}));
    assert.equal(collateral.stats.kills,2);assert.equal(collateral.stats.hits,1);assert.equal(collateral.stats.quick,2);assert.ok(collateral.particles>=64);assert.equal(collateral.music,true);assert.equal(collateral.context,'running');
    // The collateral opened a slow-motion moment: the world clock now lags real time.
    assert.ok(await page.evaluate(()=>window.__qa.effects.rings.length>0),'slow motion should ripple the tracer');
    await page.waitForFunction(()=>window.__qa.game.worldTime<window.__qa.game.time-0.1,null,{timeout:5000});
    await page.screenshot({path:'artifacts/quickscoper-slowmo.png'});
    await padButton(9,1);await page.locator('#pause').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>window.__qa.sound.musicVoices.size),0);
    // Paused frames are static: the frame gate must skip redraws instead of re-rendering.
    const gateBefore=await page.evaluate(()=>window.__qa.frameGate.stats());
    // Count actual frames on software renderers, which can stall during capture.
    await page.waitForFunction(n=>window.__qa.frameGate.stats().skipped>=n+6,gateBefore.skipped,{timeout:5000});
    const gateAfter=await page.evaluate(()=>window.__qa.frameGate.stats());
    assert.ok(gateAfter.skipped>gateBefore.skipped+5,'paused frames should be skipped');assert.ok(gateAfter.drawn-gateBefore.drawn<=1,'paused screen should not redraw');
    // Freeze the impact for visual inspection; hide only the pause panel.
    await page.evaluate(()=>document.getElementById('pause').hidden=true);
    await page.screenshot({path:'artifacts/quickscoper-collateral-dust.png'});
    const glStatus=await page.evaluate(()=>{const c=document.getElementById('world');return (c.getContext('webgl2')||c.getContext('webgl')).getError();});assert.equal(glStatus,0);
    await page.evaluate(()=>document.getElementById('pause').hidden=false);
    await page.locator('#resume').click();await page.waitForTimeout(1000);assert.equal(await page.locator('#ammo').textContent(),'04','held trigger must not refire on resume');
    await page.waitForFunction(()=>window.__qa.game.weapon.bolt===0);
    await release();await padButton(7,1);await page.waitForFunction(()=>document.getElementById('ammo').textContent==='03');await release();
    await padButton(2,1);await release();await page.waitForFunction(()=>document.getElementById('ammo').textContent==='05');
    const position=await page.evaluate(()=>({x:window.__qa.game.player.x,yaw:window.__qa.game.player.yaw}));
    await page.evaluate(()=>{window.__pad.axes=[0.7,0,0.6,0];});await page.waitForTimeout(250);await release();
    const moved=await page.evaluate(()=>({x:window.__qa.game.player.x,yaw:window.__qa.game.player.yaw}));assert.ok(moved.x>position.x);assert.ok(moved.yaw>position.yaw);
    await page.evaluate(()=>window.__pad.connected=false);await page.locator('#pause').waitFor({state:'visible'});assert.match(await page.locator('#lock-message').textContent(),/disconnected/i);
    const frozen=await page.evaluate(()=>window.__qa.game.time);await page.waitForTimeout(200);assert.equal(await page.evaluate(()=>window.__qa.game.time),frozen);
    await page.evaluate(()=>window.__pad.connected=true);await release();await padButton(0,1);
    await page.waitForFunction(()=>document.getElementById('pause').hidden);await release();
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.locator('#pause').waitFor({state:'visible'});
    await page.locator('#pause-settings').click();await page.locator('#music-volume').focus();await release();await padButton(14,1);await release();assert.equal(await page.locator('#music-volume').inputValue(),'0.25');
    await padButton(1,1);await page.waitForFunction(()=>!document.getElementById('settings').open);await release();
    await page.locator('#quit').click();await release();await padButton(0,1);await page.waitForFunction(()=>document.getElementById('menu').hidden&&document.getElementById('pause').hidden);await release();
    assert.equal(await page.locator('#ammo').textContent(),'05');assert.equal(await page.locator('#score').textContent(),'000000');
    assert.deepEqual(errors,[]);
    console.log('Xbox emulation: buffered collateral, slow-motion moment, paused frame gating, data dust, music, one shot per trigger, analog movement/look, reload, neutral resume, disconnect pause, focus pause, menus and sliders: PASS');
    await page.keyboard.press('p');await page.locator('#quit').click();
    await page.locator('#style-sniper').click();await page.locator('#mode-run').click();
    await page.locator('#start').click();await release();
    await page.evaluate(()=>{
      const g=window.__qa.game;g.player.invulnerable=100;g.player.pitch=Math.atan2(-0.4,10);
      g.bots=[8,3,-2,-4].map((z,id)=>({...g.bots[id],x:0,z,think:99,moveX:0,moveZ:0}));
      const sound=window.__qa.sound,play=sound.play.bind(sound);
      window.__charged=0;
      sound.play=type=>{if(type==='charged')window.__charged++;play(type);};
    });
    await padButton(7,1);await page.waitForFunction(()=>window.__qa.game.weapon.charge>0.25);
    await page.evaluate(()=>window.__pad.connected=false);await page.locator('#pause').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>window.__qa.game.weapon.charge),0);
    const cuesBeforeResume=await page.evaluate(()=>window.__charged);
    await page.evaluate(()=>window.__pad.connected=true);await release();await page.locator('#resume').click();await release();
    await padButton(6,1);await padButton(7,1);
    await page.waitForFunction(()=>window.__qa.game.weapon.charge>0.25);
    await page.screenshot({path:'artifacts/quickscoper-charging.png'});
    // Capturing a frame can take an entire charge on software renderers.
    // Wait for this hold's power independently of the canceled hold's cue.
    await page.waitForFunction(()=>window.__qa.game.weapon.charge===1);
    assert.equal(await page.evaluate(()=>window.__qa.game.stats.shots),0);
    // Both triggers can go up in a single sample. Use the settled aim once.
    await release();
    assert.equal(await page.evaluate(()=>window.__qa.game.stats.shots),1);
    assert.equal(await page.evaluate(()=>window.__qa.game.stats.kills),3);
    assert.equal(await page.evaluate(()=>window.__qa.game.bots[3].hp),100);
    assert.equal(await page.evaluate(()=>window.__charged),cuesBeforeResume+1);
    // End the Circuit and check isolation from the original personal best.
    await page.evaluate(()=>{window.__qa.game.time=90;});
    await page.locator('#results').waitFor({state:'visible'});await page.locator('#results-menu').click();
    assert.equal(await page.locator('#best-score').textContent(),'SNIPER BEST 900');
    await page.locator('#style-classic').click();
    assert.equal(await page.locator('#best-score').textContent(),'CLASSIC BEST —');
    assert.deepEqual(errors,[]);
    console.log('Xbox Sniper: disconnect cancel, one full-charge cue, simultaneous LT/RT release and separate bests: PASS');
    await page.evaluate(()=>window.__pad.connected=false);
    await page.waitForFunction(()=>!window.__qa.pad.connected);
    await page.locator('#start').click();
    assert.equal(await page.locator('#menu').isVisible(),true);
    assert.equal(await page.locator('#profile').evaluate(el=>el===document.activeElement),true);
    await page.close();

    // Reproduce a preview that allows scripts but forbids pointer lock. Exercise
    // the browser's actual denial path and real mouse buttons inside the frame.
    page=await browser.newPage({viewport:{width:1100,height:760},serviceWorkers:'block'});
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/src/app.js',route=>route.fulfill({contentType:'text/javascript',
      body:appSource+'\nglobalThis.__game=()=>game;'}));
    await page.setContent(`<iframe style="border:0;width:1050px;height:730px" sandbox="allow-scripts allow-same-origin" src="${url}"></iframe>`);
    const preview=page.frame({url});
    await preview.locator('#help-open').click();await preview.getByRole('button',{name:'Close controls'}).click();
    await preview.locator('#skins-open').click();await preview.getByRole('button',{name:'LOOKING SHARP'}).click();
    await preview.locator('#mode-practice').click();await preview.locator('#style-sniper').click();await preview.locator('#start').click();
    await preview.locator('#mouse-hint').waitFor({state:'visible'});
    await preview.waitForFunction(()=>window.__game().time>0.25);
    assert.equal(await preview.evaluate(()=>document.pointerLockElement),null);
    assert.equal(await preview.locator('#pause').isHidden(),true);
    const yaw=()=>preview.evaluate(()=>window.__game().player.yaw);
    await page.mouse.move(500,320);const startYaw=await yaw();
    await page.mouse.move(610,320);const turned=await yaw();assert.ok(turned>startYaw);
    await page.keyboard.down('q');await page.mouse.move(500,320);await page.keyboard.up('q');
    assert.equal(await yaw(),turned);
    await page.mouse.down({button:'right'});await preview.waitForFunction(()=>window.__game().weapon.ads===1);
    await page.mouse.down();await preview.waitForFunction(()=>parseInt(document.getElementById('charge-value').textContent)>200);
    await page.mouse.up({button:'right'});
    assert.equal(await preview.locator('#charge').isVisible(),true);
    assert.equal(await preview.locator('#ammo').textContent(),'05');
    await page.mouse.up();
    assert.equal(await preview.locator('#ammo').textContent(),'04');
    assert.equal(await preview.evaluate(()=>window.__game().stats.shots),1);
    await page.mouse.down();await preview.locator('#charge').waitFor({state:'visible'});
    await page.keyboard.press('p');await preview.locator('#pause').waitFor({state:'visible'});
    await page.mouse.up();
    assert.equal(await preview.evaluate(()=>window.__game().weapon.charging),false);
    const paused=await preview.evaluate(()=>window.__game().time);
    await preview.locator('#resume').click();
    await preview.waitForFunction(t=>window.__game().time>t,paused);
    assert.equal(await preview.evaluate(()=>window.__game().stats.shots),1);
    await preview.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await preview.locator('#pause').waitFor({state:'visible'});
    await preview.locator('#pause-settings').click();await preview.locator('#control-profile').selectOption('free');
    await preview.getByRole('button',{name:'ALL SET'}).click();assert.equal(await preview.locator('#settings').isHidden(),true);
    await preview.locator('#resume').click();
    await preview.locator('#mouse-hint').waitFor({state:'visible'});
    await page.screenshot({path:'artifacts/quickscoper-preview.png'});
    assert.deepEqual(errors,[]);
    console.log('Embedded preview: uncaptured mouse look, reposition, scope, release, pause, resume and focus loss: PASS');
    // Exercise the WebGL 1 fallback, including the point-sprite shader.
    const webgl1=await browser.newContext();const legacy=await webgl1.newPage();
    await legacy.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...rest){return type==='webgl2'?null:original.call(this,type,...rest);};});
    await legacy.goto(url);await legacy.waitForFunction(()=>!document.getElementById('start').disabled);
    assert.equal(await legacy.evaluate(()=>document.getElementById('world').getContext('webgl').getError()),0);
    console.log('WebGL 1 shader fallback: PASS');
    // Also exercise the explicit unsupported-WebGL branch, without masking failures above.
    const unsupported=await browser.newContext();const fallback=await unsupported.newPage();
    await fallback.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...rest){return type.startsWith('webgl')?null:original.call(this,type,...rest);};});
    await fallback.goto(url);await fallback.locator('#error').waitFor({state:'visible'});assert.equal(await fallback.locator('#start').isDisabled(),true);
    console.log('Unsupported graphics: actionable error and disabled launch: PASS');
  }catch(error){
    if(page){await page.screenshot({path:'artifacts/failure.png'}).catch(()=>{});console.error('Visible state:',await page.locator('body').innerText().catch(()=>''));console.error('Pointer lock:',await page.evaluate(()=>document.pointerLockElement?.id).catch(()=>''));console.error('Controller state:',await page.evaluate(()=>window.__qa?{pad:window.__qa.pad,blocked:window.__qa.controller.blocked,polls:window.__padPolls,weapon:window.__qa.game.weapon,focus:document.hasFocus()}:null).catch(()=>null));}
    throw error;
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
