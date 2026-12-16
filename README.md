# Arena Showdown

Choose a fighter for P1 and an opponent for the CPU. Browse with A/D or Left/Right, confirm with Enter, or press R for random. Touch and mouse selection are supported.

## Arena controls

| Touch | Keyboard | Action |
| --- | --- | --- |
| Joystick | WASD or arrows | Approach, retreat or circle the locked opponent |
| Strike | J | Tap in sequence or hold for a jab, cross and knockback lunge |
| Dash | K | Vanish along the stick direction or forward when neutral. Evade for 130 ms. Cooldown is 1.15 s |
| Smash | L | Break guard and launch a nearby opponent |
| Guard | F | Hold to reduce damage |
| Four skill buttons | 1–4 | Activate a skill. Cooldowns appear on the buttons |
| Awakening bar | G | At 100%, gain 38% more damage for 10 seconds |
| SFX ON / OFF | Click or tap | Toggle combat audio |
| Top arrow | Esc | Return to character select |

The CPU approaches, throws melee combinations and periodically guards. The incoming attack cue gives you time to guard or counter. Both damage dealt and damage taken charge Awakening. After a knockout, choose Rematch or Character select.

| Slot | Goku | Cosmic Garou |
| --- | --- | --- |
| 1 | Kamehameha (15s). Hold for up to 0.85s for extra damage. | Water Stream Rock Smashing Fist (14s). Catch an incoming melee attack and retaliate. |
| 2 | Meteor Combination (12s). Rush into punches and a slam. | Nuclear Fission Strike (16s). Break nearby guards and launch enemies away. |
| 3 | Instant Transmission (18s). Escape hit stun and strike from behind. | Hyperspace Gate (18s). Warp over the opponent and slam down. |
| 4 | Spirit Bomb (25s). Target the opponent’s current position with a delayed blast. | Mode: Serious Punch (26s). Send a guard-breaking shockwave across the arena. |

Goku walks during normal movement. Tap Dash after a strike or smash connects to cancel recovery. Smash can also follow a light strike. The third consecutive light strike launches the opponent. Kamehameha commits to its aim 120 ms before firing.

Impacts pause simulation for 44 ms on light hits and 67 ms on heavy hits. Effects and camera feedback continue during that pause. Reduced motion disables shake, FOV kicks and cinematic orbits. Append `?quality=low` to skip post-processing and use smaller shadows. Sustained slow frames also reduce render resolution and can turn off post-processing automatically.

## Run
    python3 -m http.server 8080      # in this folder, then open http://localhost:8080
(A static server is required; opening index.html via file:// blocks the model downloads.)
`dist/main.js` is prebuilt. After editing source files, run `npm install && npm run build`. Run `node --test test/*.test.js` to check combat timing, damage and state transitions.

## Notes
- assets/goku.glb, garou.glb: your files, unmodified.
- assets/arena.glb: your arena, the game hides the platform spikes during movement so they cannot obstruct the camera. The original mesh returns on character select.

## Imported animation inventory

`src/playback.js` loads Three.js AnimationClip data from `assets/goku-clips.json` and `assets/garou-clips.json`. Each file targets its own model's bone names and bind pose. The game uses AnimationMixer for playback and crossfades. Playback samples the original rig clips with eased crossfades and aligns wrist extension to the simulation contact times.

| State | Clips in playback order |
| --- | --- |
| Idle | ClassicReady_Loop for Goku in battle, embedded Idle in selection, ClassicRest_Loop for Garou |
| Walk | ClassicStride_Loop, ClassicBack_Loop, ClassicLeft_Loop, ClassicRight_Loop, ClassicFloat_Loop |
| Guard | CMU_Left_Blocks held at the end |
| Strike | Punch_Jab → Punch_Cross → CMU_Lunge_Punch |
| CPU combo | Punch_Jab → Punch_Cross → CMU_Lunge_Punch |
| Dash | Jump_Loop → Jump_Land |
| Smash | CMU_Oiduki |
| Kamehameha | Ki_Gather → Ki_Release |
| Meteor Combination | Two jab/cross pairs → CMU_Lunge_Punch |
| Instant Transmission | CMU_Lunge_Punch |
| Spirit Bomb | Spell_Simple_Enter → Spell_Simple_Idle_Loop → Spell_Simple_Shoot |
| Water Stream | CMU_Left_Blocks → CMU_Punch_Stance, then two jab/cross pairs → CMU_Lunge_Punch on a counter |
| Nuclear Fission Strike | CMU_Oiduki |
| Hyperspace Gate | Jump_Loop → CMU_Shuto → Jump_Land |
| Serious Punch | CMU_Oiduki |
| Hit, knockdown, knockout | Hit_Chest, grounded Death01 with recovery, full Death01 respectively |

Ki_Gather and Ki_Release combine Goku’s imported CMU_Shuto stance with arm poses sampled from CMU_Shuto, CMU_Left_Blocks and Punch_Enter. The animation mixer blends the poses before contact. Both Death01 clips have centered root motion and floor corrections so the physics system controls displacement. Knockdowns play the fall, hold briefly on the floor, then reverse the take for recovery. Garou’s ClassicFloat_Loop retains the original limb tracks with a lower hip track.

The Classic clips adapt the stride from commit 62ce199 to a centered fighting stance. Goku’s four directional loops share a clock driven by actual travel. Diagonal movement blends adjacent steps without restarting either clip. Combat reuses martial arts and spell casting clips. The two finishers use a brief camera orbit during their windup. The orbit and camera kick respect reduced motion preferences.

### Effekseer effects

The browser loads the local WebGL/WASM runtime in assets/effekseer. The runtime draws into the Three.js arena pass before bloom. Animation starts trigger charge auras. Combat events trigger the following effects independently of damage or cooldown logic.

| Effect | Uses |
| --- | --- |
| ToonHit.efkefc | Hits, blocks, counters and flattened ground bursts |
| ToonWater.efkefc | Spirit Bomb and Nuclear Fission Strike |
| Light.efkefc | Windups, warps and Awakening |
| Simple_Ribbon_Sword.efk and SwordLine01.png | Spinning arcs on dash, Spirit Bomb and Nuclear Fission Strike |
| LaserMain02.png | Layered MeshLine beams for Kamehameha and Serious Punch |

Runtime, materials, model files, textures and effects come from [EffekseerForWebGL](https://github.com/effekseer/EffekseerForWebGL/tree/accb827e32e60d3986fe9924237ebe81d98b55f0), docs and tests/Resources, MIT license in assets/effekseer/LICENSE.

MeshLine 3.3.1 samples wrist positions to render tapered trails. Three.js SkeletonUtils clones share the original model geometry for dash afterimages. A shared point light illuminates impacts and the fighter materials use emissive shading on charge, dash and Awakening.

### Sound

The Web Audio mixer unlocks on the first input and plays local MP3 samples. The SFX button toggles the bus. Light hits rotate among three punch recordings. Heavy hits layer a punch with a low thump, and contact with the floor triggers a separate landing sound.

- Kenney [Impact Sounds](https://kenney.nl/assets/impact-sounds) and [Digital Audio](https://kenney.nl/assets/digital-audio), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Retrieved from [this archive mirror](https://github.com/mge372585-png/kenney-audio-packs/tree/72299517d40a4b0f04e2bb9cfc425ad4f9203813). The files in `assets/audio` retain the original sample names and were trimmed and converted to mono MP3.

### Sources and rights

- MeshLine license in `assets/MeshLine-LICENSE`. Rajdhani Latin fonts are served locally from `assets/fonts` under the included SIL Open Font License.

- The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu/). The database was created with funding from NSF EIA-0196217. The [CMU BVH archive](https://github.com/Shriinivas/cmubvh/tree/main/Sequence-141-144/144) credits Bruce Hahn for the BVH conversion. The source [usage notes](https://github.com/Shriinivas/cmubvh#cmu-bvh-animation) permit reuse. Recorded at 120 fps, trimmed and retargeted in place. CMU_Left_Blocks uses take 144_07 frames 85–170. CMU_Left_Punch_Sequence, CMU_Lunge_Punch and CMU_Punch_Stance use take 144_13 frames 191–401, 194–265 and 109–151. CMU_Oiduki and CMU_Shuto use [martial arts takes](https://github.com/Shriinivas/cmubvh/tree/main/Sequence-131-135/135) 135_09 frames 261–347 and 135_10 frames 201–285 respectively, with foot height adjusted during import. End frames are exclusive.
- Other imported clips come from [Quaternius Universal Animation Library Standard](https://quaternius.itch.io/universal-animation-library), [glTF source revision](https://github.com/J-Ponzo/gltf-universal-animation-library/tree/e24c23cf2a1323488a3faa226ea7ea21f644b73e), CC0 1.0. See assets/Quaternius-CC0.txt.
- Offline conversion used [UPF GTI retargeting-threejs](https://github.com/upf-gti/retargeting-threejs/tree/82f1b8218813547224dd96df1638c950d241824d) and Three.js GLTFLoader and BVHLoader. The retargeter is not bundled in the game.
