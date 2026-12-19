# Arena Showdown

This edition uses the arena, characters, Quaternius animation library, retargeter, combat engine and selection UI supplied in the replacement archive. It runs as a static Three.js r170 site. All models, animations and fonts load locally. The archive's Web Audio synthesizer handles combat sounds.

## Standalone build

`dist/Arena-Showdown.html` embeds the minified Three.js game, all seven GLBs, animation data and local fonts. Serve that file on its own as `text/html`. No CDN or runtime plugins are required. For Safari, open the hosted HTML in the browser. The iOS Files preview may restrict WebGL or scripts.

`npm run build` produces both the ordinary site bundle and the portable HTML. Run `python3 test/style.py` against the local server below to check that the standalone page makes no secondary HTTP requests, and that the four fighters' attack poses, smears and effects agree on the impact frame.

## Play

Run `python3 -m http.server 8080` inside this folder, then visit http://localhost:8080. The compiled `dist/main.js` is included. A browser cannot load the models directly over file://.

Select your fighter and the CPU opponent with A/D or arrow keys and Enter. Touch and mouse selection also work.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move relative to the opponent | WASD or arrows | Joystick |
| Three-hit combo | Tap J or Space in sequence | Attack |
| Directional dash | Q or double-tap a direction | Dash or double-flick the stick |
| Brace against attacks | Hold B | Hold Guard |
| Place proximity mine | M | Mine |
| Four skills | 1–4 | Skill icons |
| Awaken at full meter | G for Miku, F for any fighter | Awakening bar |
| Return to selection | Esc | Menu |

The arena has 2.25 times its previous surface area. Spawns are 6.9 metres apart. A dash covers up to 3.65 metres in 235 ms, has 105 ms of startup invulnerability and recharges in 1.65 seconds (2.5 for Miku). The dash keeps its initial world heading while the camera tracks the opponent. Without directional input it goes forward. Dash cancels basic attacks and specials that have landed. Each third basic attack launches. Tap again during recovery for the next link, or cancel into a skill.

After launching a fighter, chain up to two four-hit strings of airborne basic attacks. Hit four lifts them for the next string and hit eight slams them down. Changing actions does not reset the limit. Landing resets it.

During a launch or knockdown, hold left or right and press **Q** or tap **Escape** on the Dash button. With no side selected, the game tries right first. The escape checks for room on the other side when pinned and has a separate 15-second cooldown. Normal dashes remain available on their own timer.

Knocked-down fighters are protected from landing through stand-up, with about a third of a second to escape afterward. Attack or dash to release guard. G also guards unless Miku has a full Awakening meter. A guard covers the front and slows movement. Rear strikes, slams, Nuclear Fission and Spirit Bomb bypass it. Garou's Water Stream has a separate counter window. The mine arms after 450 ms, triggers within 1.5 world units of a grounded opponent, expires after 6 seconds and recharges in 10 seconds. It is a separate tactical action for the human player.

| Slot | Goku | Cosmic Garou |
| --- | --- | --- |
| 1 | Kamehameha, hold for more power | Water Stream Rock Smashing Fist |
| 2 | Meteor Combination | Nuclear Fission Strike |
| 3 | Instant Transmission | Hyperspace Gate |
| 4 | Spirit Bomb | Mode: Serious Punch |

## Best of three

Win two rounds to take the match. A gold diamond marks each win. A KO ends the round and triggers slow motion. The next round restores both fighters at the starting positions with full health. Unused Ultimate points carry over. An active transformation ends with zero points. Skill cooldowns, temporary effects and BPM stacks reset. Rematch starts at 0–0 with empty meters.

| Fighter | Max HP | Points needed | Awakening |
| --- | ---: | ---: | --- |
| Son Goku | 15,000 | 100 | Kaioken |
| Cosmic Garou | 15,000 | 100 | Cosmic Awakening |
| Hatsune Miku | 10,000 | 140 | Virtual Diva |
| Gon Freecss | 12,500 | 100 | Adult Gon |

Hits award 68 points per opposing base health bar removed and 52 points per own base health bar lost. Overkill, blocked hits and idle time earn nothing. Charge pauses during Awakening. Damage uses a 1.24× baseline multiplier for every defender. Try three basics into Meteor Combination.

Press **F** at full charge or tap the meter while grounded and free to act. Each Awakening lasts 24 seconds of game time. The active bar counts down seconds. All four slots start ready. Goku, Garou and Miku gain 1,000 current and maximum HP on activation. When their timer expires, base skills and normal maximum HP return and excess HP is capped.

| Slot | Kaioken | Cosmic Awakening |
| --- | --- | --- |
| 1 | Kaioken x20 Assault rushes up to nine metres, chains teleport punches and slams the target. | Nuclear Fission Strike rewards a direct hit with a stronger blast. |
| 2 | Kaioken Kamehameha intercepts energy shots and breaks guard. | Hyperspace Gate drops Garou above the target for Gravity Knuckle. |
| 3 | Meteor Combination requires a close grab. Follow-up punches and kicks lead into an aerial energy blast. | Mode: Saitama — Serious Punch counters melee during the opening stance. Without a counter, the shockwave still fires at lower power. |
| 4 | Spirit Bomb raises Goku and grows a giant sphere before throwing it. The original damage falloff applies. | Gamma Ray Burst charges a singularity and fires a guard-breaking beam across the arena. |

## Gon Freecss

Gon runs at 5.45 m/s. The supplied `assets/gon-base.glb` includes the body, face and rigged rod. Awakening switches to `assets/gon.glb` and the next round restores the base rig. The hair reveal, fishing line, lure and transformation camera live in `src/hunterRig.js`. Combat timing and burnout smoke live in `src/nen.js`.

| Slot | Base | Adult |
| --- | --- | --- |
| 1 | Fishing Rod Snag & Yank reels in a target up to 8.5 m away. | Blinding Kick & Overhead Slam warps to the opponent, launches and spikes them. |
| 2 | Jajanken Rock knocks back and can bounce a target off the arena edge. | Relentless Dark-Aura Barrage closes distance and strikes ten times. |
| 3 | Jajanken Scissors cuts through guard and launches. | Forest-Shattering Rock erupts in a 6.2 m radius. |
| 4 | Jajanken Paper fires toward the opponent, including airborne targets. | Final Sacrifice Rock takes 1.35 s to charge and KOs on contact. Escape its radius or time a dodge. |

Try **1 → 3 → 4**. Queue the next attack after each confirmed hit. Transformation sets both HP values to 3,000 only when current HP exceeds 3,000. At or below the threshold both stay unchanged. The protected transformation precedes the 24-second timer. Adult Gon moves at 9.84 m/s, dashes up to 5.4 m and resists stagger while taking damage. Win before time expires or lose the round to burnout.

## Hatsune Miku

Miku has 10,000 HP and walks at 4.35 metres per second without a sprint modifier. Goku walks at 4.85 and Garou moves at 5.05. Missing a base special adds recovery and clears queued follow-ups. Cancel any basic strike into a special. Queue up to three more specials in any order while the first plays. Try **1 → 2 → 3 → 4** to close from range, carry the target, launch and bounce for five BPM.

| Slot | Move | Cooldown | Effect |
| --- | --- | --- | --- |
| 1 | Melody Pulse | 7 s | Stuns on contact. Splits into three at five BPM and becomes a piercing arena beam in Encore. |
| 2 | Encore Baton Rush | 9 s | Advances with a spinning staff, draws in the target and earns two BPM. |
| 3 | High-Note Vortex | 9 s | Carries the opponent upward through four hits and launches them. |
| 4 | Beat Drop Slam | 11 s | Bounces standing opponents and earns a BPM even against guard. |

Each connecting special earns one BPM unless specified otherwise. Each stack adds 5% attack speed, reach and damage. Ten stacks trigger eight seconds of Encore Overdrive with no cooldowns or chain limit. The meter resets when Encore expires. A hard knockdown or guard break removes three stacks and ends Encore early. The regular Awakening meter is independent.

The supplied character is in `assets/miku.glb`. The separate `assets/encore-staff.glb` uses metres, extends from −0.8 to +0.8 along Y and spins about its origin. Regenerate it with `node tools/staff.mjs` after installing dependencies. The GLB contains the weapon geometry and materials. The ribbon, equalizer and notes run in `src/music.js`. The grip, expressions and spring motion run in `src/mikuRig.js`. Special timing and BPM live in `src/idol.js`.

## Virtual Diva

Press G at full meter while grounded and free to act. The opening 2.8 seconds protect Miku, pause regular combat and push nearby rivals away at the 1.9-second downbeat. Movement and the four Ultimate buttons return together. Reduced motion keeps the gameplay camera and disables the lens split and shake.

The set lasts 24 seconds of simulation time. Every fourth connected basic attack adds a soundwave burst. The BPM passive stays independent. The set uses the existing 1.3× Awakening damage and 1.6× cooldown rates, with BPM scaling still applied to damage. The cooldowns below are nominal values before those modifiers.

| Slot | Ultimate | Base cooldown | Timing and targeting |
| --- | --- | --- | --- |
| 1 | World is Mine | 12 s | A 7.2 m base radius. Slows walking to 33%, strikes on five beats and ends with a launch. |
| 2 | Disappearance Barrage | 10 s | Rushes up to 8 m. A confirmed hit starts seven teleports and a downward slam. |
| 3 | Senbonzakura | 8 s | Counters for 1.2 s. A successful counter triggers slow motion, six cuts and a launch. |
| 4 | Diva’s Encore | 14 s | Charges for 1 s. Tracks a visible opponent within 36 m or follows the camera direction without a lock. |

The finisher samples the microphone and opponent's spine after both rigs update. The same finite ray drives the cylinder, wavefronts and damage checks. Ground impacts use the actual platform mesh. The scorch below a target is visual only.

Goku and Garou’s Ultimate actions are in `src/awakenedMoves.js` and their aura shaders are in `src/awakeningFx.js`. Other modules include `src/dash.js` for the shared impulse, `src/stage.js` for the camera and concert effects, and `src/ultimate.js` for move timing and targeting.

## Build and check

Run `npm install` and `npm run build` after editing the JavaScript. For the browser smoke test, install Python Playwright and Chromium, start the server, and run `python3 test/play.py`, `python3 test/miku.py`, `python3 test/diva.py`, `python3 test/match.py`, `python3 test/hunter.py` and `python3 test/controls.py`. Run `python3 test/air.py` to check the air hit limit and recovery cooldown. The tests use the real WebGL renderer and a controlled simulation clock. Set `ARENA_URL` to change the server URL and `SHOTS` to an existing directory to save rendered samples. These checks do not benchmark frame rate.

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
composer.addPass(new UnrealBloomPass(renderer.getSize(new THREE.Vector2()), .63, .105, 1.24));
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

- `energy.js` deforms shared ribbon geometry with 3D noise and shades ink and emissive layers. Projected velocity controls the tapered particle streaks.
- `motion.js` maps the attack generator's contact event onto anticipation, snap and recovery. The 15/20/65 envelope is normalized around existing hit timing. Character, staff and rod transforms update before the slash is placed. Hit-stop retains the impact pose.
- The renderer caps display updates at 60 Hz, starts at up to 2× pixel ratio and reduces resolution under load. Touch devices use smaller bloom targets and skip ambient occlusion, depth of field and SMAA. Actual frame rate depends on hardware, browser and power settings.
- `combat.js` owns hit detection, 30–50 ms hit-stop, charge and release, guard, counters and recovery. `mine.js` tracks placement, arming and expiration.
- `main.js` owns camera damping, pose updates, lighting and composition. Reduced motion disables combat camera shake and FOV kicks.
- `retarget.js` maps the included motion library to each rig. See `assets/ANIMATION_CREDITS_UAL1.txt` for Quaternius credits and `assets/fonts/LICENSE` for Rajdhani.
