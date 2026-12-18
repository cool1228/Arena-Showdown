# Arena Showdown

This edition uses the arena, characters, Quaternius animation library, retargeter, combat engine and selection UI supplied in the replacement archive. It runs as a static Three.js r170 site. All models, animations and fonts load locally. The archive's Web Audio synthesizer handles combat sounds.

## Play

Run `python3 -m http.server 8080` inside this folder, then visit http://localhost:8080. The compiled `dist/main.js` is included. A browser cannot load the models directly over file://.

Select your fighter and the CPU opponent with A/D or arrow keys and Enter. Touch and mouse selection also work.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move relative to the opponent | WASD or arrows | Joystick |
| Three-hit combo | Tap J or Space in sequence | Attack |
| Brace against attacks | Hold G | Hold Guard |
| Place proximity mine | M | Mine |
| Four skills | 1–4 | Skill icons |
| Awaken at full meter | F | Awakening bar |
| Return to selection | Esc | Menu |

A guard covers the front and slows movement. Rear strikes, slams, Nuclear Fission and Spirit Bomb bypass it. Garou's Water Stream has a separate counter window. The mine arms after 450 ms, triggers within 1.5 world units of a grounded opponent, expires after 6 seconds and recharges in 10 seconds. It is a separate tactical action for the human player.

| Slot | Goku | Cosmic Garou |
| --- | --- | --- |
| 1 | Kamehameha, hold for more power | Water Stream Rock Smashing Fist |
| 2 | Meteor Combination | Nuclear Fission Strike |
| 3 | Instant Transmission | Hyperspace Gate |
| 4 | Spirit Bomb | Mode: Serious Punch |

## Hatsune Miku

Miku has 12,160 HP (80% of Goku’s). Double-tap a movement direction or flick the joystick twice to glide. Cancel any basic strike into a special. Queue up to three more specials in any order while the first plays. Try **1 → 2 → 3 → 4** to close from range, carry the target, launch and bounce for five BPM.

| Slot | Move | Cooldown | Effect |
| --- | --- | --- | --- |
| 1 | Melody Pulse | 3 s | Stuns on contact. Splits into three at five BPM and becomes a piercing arena beam in Encore. |
| 2 | Encore Baton Rush | 4 s | Advances with a spinning staff, draws in the target and earns two BPM. |
| 3 | High-Note Vortex | 4 s | Carries the opponent upward through four hits and launches them. |
| 4 | Beat Drop Slam | 5 s | Bounces grounded opponents and earns a BPM even against guard. |

Each connecting special earns one BPM unless specified otherwise. Each stack adds 5% attack speed, reach and damage. Ten stacks trigger eight seconds of Encore Overdrive with no cooldowns or chain limit. The meter resets when Encore expires. A hard knockdown or guard break removes three stacks and ends Encore early. The regular Awakening meter is independent.

The supplied character is in `assets/miku.glb`. The separate `assets/encore-staff.glb` uses metres, extends from −0.8 to +0.8 along Y and spins about its origin. Regenerate it with `node tools/staff.mjs` after installing dependencies. The GLB contains the weapon geometry and materials. The ribbon, equalizer and notes run in `src/music.js`. The grip, expressions and spring motion run in `src/mikuRig.js`. Special timing and BPM live in `src/idol.js`.

## Build and check

Run `npm install` and `npm run build` after editing the JavaScript. For the browser smoke test, install Python Playwright and Chromium, start the server, and run `python3 test/play.py` and `python3 test/miku.py`. The test uses the real WebGL renderer and a controlled simulation clock. Set `ARENA_URL` to change the server URL and `SHOTS` to an existing directory to save rendered samples. It does not benchmark frame rate.

## Reuse the effects

Copy `src/energy.js` and `src/fx.js` together into a Three.js project. They require only Three.js and a browser with canvas support. Example for a scene that already has a renderer, camera and render loop:

```js
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createFX } from './fx.js';

const time = { value: 0 };
const fx = createFX(scene, time);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(renderer.getSize(new THREE.Vector2()), .48, .29, 1.16));
composer.addPass(new OutputPass());

const blue = new THREE.Color(0x39aaff).multiplyScalar(2);
function impact(point, normal) {
  fx.ring(point, normal, blue, .08, 1.7, .32);
  fx.burst(point, 24, 7, blue, .36, .13);
  fx.light(point, blue, 5, .16, 5);
}
function draw(dt) {
  time.value += dt;
  fx.setCamera(camera, renderer.domElement.height);
  fx.update(dt);
  composer.render();
}
```

Pass seconds to `draw` once per frame. Resize the composer with the renderer. Use `fx.beam({edge:0x2f9bff,radius:.5,len:26})`, call the returned handle's `set(origin, direction)` before each update and `kill()` at the end of the attack. For a charge, use `fx.orb({edge:0x2f9bff})` and update its `pos` and `radius`. Call `fx.clear()` between matches. The game adds an HDR highlight compression pass before bloom to preserve color during overlapping attacks.

- `energy.js` contains simplex noise, the scrolling surface shaders, easing and the velocity-oriented particle material.
- `combat.js` owns hit detection, 30–50 ms hit-stop, charge and release, guard, counters and recovery. `mine.js` tracks placement, arming and expiration.
- `main.js` owns camera damping, pose updates, lighting and composition. Reduced motion disables combat camera shake and FOV kicks.
- `retarget.js` maps the included motion library to each rig. See `assets/ANIMATION_CREDITS_UAL1.txt` for Quaternius credits and `assets/fonts/LICENSE` for Rajdhani.
