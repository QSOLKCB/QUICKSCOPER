# QUICKSCOPER

**Snap in. Take the shot.** An original single-player quickscoping game, built directly on the web platform. No game engine. No frameworks. No runtime dependencies.

[**Play QUICKSCOPER**](https://qsolkcb.github.io/QUICKSCOPER/) · **v0.4.0 — Sniper** · [Release notes](RELEASE_NOTES.md)

The game turns the design brief in [IMPLEMENTATION.md](IMPLEMENTATION.md) into a complete game. That document is preserved as the original concept and unfinished sketch; the playable implementation lives in `index.html`, `style.css`, and `src/`.

## Start playing

1. Open [the game](https://qsolkcb.github.io/QUICKSCOPER/) in a browser with WebGL support.
2. Choose **The Circuit** for a 90-second score run or **Free Range** for untimed practice without incoming fire.
3. Choose **Classic** to fire on press or **Sniper** to charge and fire on release.
4. Select **Keyboard + mouse** or **Xbox controller**, then choose **Enter the Yard**. Hold **RMB / LT** to scope. Use **LMB / RT** to fire.

For Xbox, connect the controller and press a button so the browser can detect it. Release the controls after starting or resuming. Click the page once if audio needs activation. Settings include separate mouse/controller sensitivity, stick deadzone and music volume.

**Playing in a preview?** If the browser blocks mouse capture, the game starts with a visible pointer. Move the mouse to look. Hold **Q** while moving the pointer back to the middle to keep the view still. To skip capture entirely, select **Mouse (no capture)** in Controls. WASD, scope and fire work in both mouse modes.

## The game

- **The Circuit:** a 90-second score attack against six moving voxel training bots. Watch their orange charge bars, dodge shots, use cover, and chain eliminations.
- **Free Range:** unlimited practice with incoming fire disabled.
- **The Switchyard:** an original industrial arena with three connected lanes, containers, crates, low cover, gantries, and distant skyline geometry.
- The **QS–01** holds five rounds, scopes in over 150 ms and reloads in 1.85 seconds. The bolt takes 820 ms in Classic and 1.5 seconds in Sniper. Reserve magazines are unlimited.
- Precise head, torso, and limb hits; solid cover; normalized movement, sprinting, jumping, and crouching.
- Collateral hits through aligned bots, multi-kill bonuses, digital dust explosions, tracers, hitmarkers and local records.
- Original procedural music at 108 BPM: Euclidean rhythms and modular minor-pentatonic melodies. Streaks add layers; music has its own volume control.
- **Slow-motion kill moments:** a quickscope headshot or a collateral briefly drops the world to 30% speed. Data dust hangs in the air, your tracer leaves air ripples, the mix sinks under a low-pass filter and the yard takes on a warm grade. Only the world clock slows: aim, scope settle, bolt, buffer and the Circuit timer stay real-time, so every timing window and score is unchanged. Toggle it in Settings.
- **The locker (◈ on the menu, Skins in pause):** six QS–01 finishes (Switchyard, Ivory & Brass, Ember, Chrome Noir, Jade, Tiger Stripe) and four bot looks (Training Bots, Chrome Units, Night Shift, Hazard Crew). Cosmetic only; flankers keep a distinct cool tone in every look.
- An on-screen arc points at whichever bot just hit you.
- Xbox controller profile with analog movement, adjustable look speed/deadzone, slower scoped aim and controller-operated menus.
- Bots close distance, strafe, find routes around cover and dodge after surviving a hit. Flankers move faster, with distinct blue armor.

### Find the rhythm

Both styles use the same timing. Hold right mouse or LT to raise the scope. The view and accuracy settle together after **150 ms**. A kill between **150–550 ms** earns a quickscope bonus. Holding the scope longer stays accurate. Hip-fire has spread.

The scope lowers during cycling and reloads. Keep holding scope to raise it during the final 150 ms of the bolt cycle. A Classic press or Sniper release up to **180 ms** early can wait for readiness. Lowering the scope cancels a pending Classic shot. Pausing, reloading or respawning clears pending shots and charges in both styles. Holding fire never repeats shots automatically.

**Classic** is the default. A torso or head hit eliminates a bot. Limbs take two hits. The shot passes through every bot in its path, hitting each once.

**Sniper** rewards timing the hold and the scope independently. Hold left mouse or RT to charge. Raise or lower the scope freely, then release fire to shoot. If you lower the scope before it settles, the shot uses hip-fire accuracy. Press **R / X** to cancel a charge, even with a full magazine. You can start holding during the bolt cycle. Power starts building once the bolt is ready. A double chirp and **FULL CHARGE** signal the cap. Power stays at 300 until you release fire or cancel.

| Time held while ready | Power | Fresh bots in a line |
| --- | --- | --- |
| Tap | 50 | One headshot or half a body hit |
| 0.5 s | 100 | One body hit |
| 1.5 s | 200 | Two body hits |
| 2.5 s | 300 | Three body hits |

Each bot has 100 health. Unused power carries to the next bot. Headshots deal double damage, so they cost half the power. A surviving bot with a leg hit moves at 70% speed for six seconds of world time. **Both styles stop at solid cover.** A collateral is two or more eliminations with one round.

Sniper adds momentum, braking and limited air steering. Press jump once per jump. Scoping alone keeps your walking speed. Charging slows you to **35% of walking speed** as you lose momentum. The tighter scope scales mouse and stick sensitivity with the zoom.

### Scoring and results

| Event | Points |
| --- | --- |
| Elimination | 100 |
| Headshot | +50 |
| Quickscope | +100 |
| Chain multiplier | Up to 5× the elimination and its headshot/quickscope bonuses |
| Collateral | +150 per extra elimination in the same shot, added after normal kill scoring |
| Player respawn in The Circuit | −200, with a minimum total score of 0 |

Eliminations within **3.1 seconds** extend the chain. Each kill in a collateral extends it separately. For example, two quickscope torso kills from a fresh chain score **200 + 400 + 150 = 750 points**.

The results screen distinguishes successful shots from targets hit:

- **Accuracy:** the percentage of fired rounds that hit at least one bot. A collateral counts as one successful round, keeping accuracy at or below 100%.
- **Collaterals:** shots that eliminated at least two bots.
- **Most in one:** the number of eliminations in your largest collateral; 0 if there were none.
- **Targets hit:** individual bots hit across all rounds, including nonlethal hits.
- **Best chain:** the longest elimination chain. It can exceed 5 even though the points multiplier caps at 5×.

**Ranks use quickscope eliminations.** B-rank starts at 7, A-rank at 15 and S-rank at 25. Classic and Sniper have separate local Circuit records. Your existing best stays with Classic.

In The Circuit, being downed respawns you with a loaded rifle and brief protection. Health regenerates after **3.5 seconds** without damage.

## Controls

Choose **Keyboard + mouse** or **Xbox controller** above the start button or in Settings. Xbox uses the browser's standard Gamepad mapping over USB or Bluetooth. Connect it, press a button to expose it to the browser, then release the controls. Unmapped devices are not guessed. Touch controls are not included.

| Action | Keyboard + mouse | Xbox profile |
| --- | --- | --- |
| Move | WASD / arrows | Left stick, analog |
| Look | Mouse | Right stick |
| Classic fire | Left click | RT, one shot per pull |
| Sniper charge and fire | Hold and release left mouse | Hold and release RT |
| Hold scope | Right mouse | LT |
| Hold sprint | Shift | Left stick click |
| Jump | Space | A |
| Hold crouch | C / Ctrl | B / right stick click |
| Reload | R | X |
| Pause / resume | Esc or P / click Resume | Menu / A on Resume |
| Navigate menus | Mouse / Tab | D-pad up/down; A selects; B closes dialogs |
| Change sliders / profile | Mouse / arrows | D-pad left/right |
| Mute | M | Master volume in Settings |

Losing focus or changing tabs pauses the simulation. Mouse mode also pauses on pointer unlock; Xbox mode does not require mouse capture and pauses on controller disconnect. Resume is deliberate, and controller inputs must return to neutral to prevent held triggers carrying into the next screen. Click the page once to enable audio if the browser blocks controller-only activation.

Settings include separate mouse/controller sensitivities, stick deadzone, inverted look, master volume, music volume, reduced motion/flashes, lower render resolution/particle count and slow-motion kill moments. Settings and the Circuit best score stay on your device.

## Sound and accessibility

The soundtrack is generated locally at **108 BPM** from Euclidean rhythms, modular minor-pentatonic melodies and equal-tempered pitches. Building a streak adds musical layers. Weapon sounds, hit cues and the collateral flourish are synthesized too; there are no downloaded tracks or samples.

Set **Math music** to **0%** for effects only, or adjust **Master volume** to control all audio. Music stops when the game pauses. **Reduced motion & flashes** removes camera bob and muzzle flashes, reduces dust density and replaces the damage vignette with a border. **Lower resolution & fewer particles** reduces rendering load.

## Offline play

Visit the HTTPS Pages site once and wait for **OFFLINE READY** in the menu. The service worker caches every runtime file, so the same address can reopen without a network connection. Browser storage can be cleared or evicted; the status is confirmation of a completed cache, not a guarantee of permanent storage. Updates activate after all old game tabs close.

**Still seeing an older version?** Reload once while online so the update can download, close every QUICKSCOPER tab, then reopen the game. The menu footer should show **v0.4.0**. Closing tabs preserves your saved settings and personal bests.

There are no accounts, analytics, multiplayer services, remote assets, or external runtime requests. WebGL is required. Unsupported graphics show an explanation; audio, local storage, and offline caching are optional and fail gracefully.

## Run and check locally

Any static HTTP server works; opening `file://` is not supported because the game uses ES modules. For example:

```sh
python3 -m http.server 8000
# Open http://localhost:8000
```

Node 22 or newer is needed only for development checks and packaging. No `npm install` is necessary:

```sh
npm test
npm run check
npm run build
```

`dist/` contains only the distributable game and license. `npm run benchmark` measures CPU mesh construction. The CI workflow runs `scripts/browser-check.cjs` with Playwright against the packaged game at `/QUICKSCOPER/`. It checks both play styles, offline reload, controller input, rendering, scoring, audio, pause and WebGL 1 fallback. Controller automation uses emulated standard Gamepad inputs. Physical Xbox hardware and GPU performance still need device testing.

## GitHub Pages

Set **Settings → Pages → Build and deployment → Source → GitHub Actions** once. The included workflow tests pull requests and deploys a tested artifact on pushes to `main`. It pins Ubuntu 24.04, keeps deployment permissions separate, and has no scheduled jobs. Workflow-level concurrency is acquired before tests so delayed old check jobs do not replace newer queued deployment jobs.

## Source layout

| File | Responsibility |
| --- | --- |
| `src/math.js` | Column-major matrices, vectors, seeded RNG, ray/box intersection |
| `src/world.js` | Original arena geometry and collision boxes |
| `src/game.js` | Pure fixed-step simulation, movement, weapon, scoring, bots |
| `src/renderer.js` | Raw WebGL shaders, batched geometry, voxel models and rifle |
| `src/controller.js` | Standard Xbox mapping, radial deadzones and edge detection |
| `src/navigation.js` | Shared cached flow field for cover navigation |
| `src/audio.js`, `src/music.js` | Local sound synthesis and mathematical music sequencing |
| `src/app.js` | Input, lifecycle, Canvas overlay, HUD, settings and effects |
| `src/skins.js` | Rifle finishes and bot looks (palettes and pattern decals) |
| `src/frame-gate.js` | VANILLAJS frame gate: skips redrawing static paused/results frames |
| `scripts/skins.mjs` | Generates `assets/skins/` swatches from `src/skins.js` (`npm run skins`) |
| `sw.js` | Scope-isolated offline cache |

See [engineering rules](AGENTS.md) and [design notes](docs/DESIGN.md).

## Borrowed from sibling projects

v0.4.0 adapts three ideas from QSOL games for the Sniper play style.

- [QwakeTF](https://github.com/QSOLKCB/QwakeTF/blob/main/src/weapons.js#L90-L103) supplies the charge curve, release timing, headshot multiplier and leg slowdown. Its [movement code](https://github.com/QSOLKCB/QwakeTF/blob/main/src/pmove.js#L54-L98) and [Sniper speed modifier](https://github.com/QSOLKCB/QwakeTF/blob/main/src/game.js#L382-L392) inform the movement profile. Spending leftover power on aligned bots is specific to QUICKSCOPER.
- [AFTER-ZERO](https://github.com/QSOLKCB/AFTER-ZERO/blob/main/public/src/aim.js) scales look input with the projected field of view.
- [Free-Vector](https://github.com/QSOLKCB/Free-Vector/blob/main/src/audio.js#L253) inspired the two-note charge cue.

v0.3.0 brings in work from other QSOL repositories, all Apache-2.0:

- [Bullet-Time](https://github.com/QSOLKCB/Bullet-Time): the world-clock time-scale idea, slow-motion grade, audio low-pass, air ripples, directional damage indicator and the data-driven skins system with generated swatches.
- [VANILLAJS](https://github.com/QSOLKCB/VANILLAJS): `FrameGate` (`modules/frame-gate`), used unchanged so paused and results frames are not re-rendered every display refresh.
- [OPT](https://github.com/QSOLKCB/OPT): OPT-BUDGET-001 (a regression budget for a whole simulated Circuit, about 0.3 s locally against a 4 s budget) and OPT-INV-001 (static frames reused rather than recomputed).

## Original work and license

QUICKSCOPER is an independent QSOL–IMC project. The arena, voxel geometry, rifle design, graphics, UI, and synthesized audio are original to this implementation. It is not affiliated with Activision or Call of Duty, and includes none of their assets or maps. The supplied [Apache-2.0 license](LICENSE) is retained.
