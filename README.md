# Arena Showdown

Choose a fighter for P1 and an opponent for the CPU. Browse with A/D or Left/Right, confirm with Enter, or press R for random. Touch and mouse selection are supported.

## Arena controls

| Touch | Keyboard | Action |
| --- | --- | --- |
| Joystick | WASD or arrows | Approach, retreat or circle the locked opponent |
| Strike | J | Tap to punch or hold to repeat |
| Guard | F | Hold to reduce damage |
| Four skill buttons | 1–4 | Activate a skill. Cooldowns appear on the buttons |
| Awakening bar | G | At 100%, gain 38% more damage for 10 seconds |
| Top arrow | Esc | Return to character select |

The CPU approaches, throws melee combinations and periodically guards. The incoming attack cue gives you time to guard or counter. Both damage dealt and damage taken charge Awakening. After a knockout, choose Rematch or Character select.

| Slot | Goku | Cosmic Garou |
| --- | --- | --- |
| 1 | Kamehameha (15s). Hold for up to 0.85s for extra damage. | Water Stream Rock Smashing Fist (14s). Catch an incoming melee attack and retaliate. |
| 2 | Meteor Combination (12s). Rush into punches and a slam. | Nuclear Fission Strike (16s). Break nearby guards and launch enemies away. |
| 3 | Instant Transmission (18s). Escape hit stun and strike from behind. | Hyperspace Gate (18s). Warp over the opponent and slam down. |
| 4 | Spirit Bomb (25s). Target the opponent’s current position with a delayed blast. | Mode: Serious Punch (26s). Send a guard-breaking shockwave across the arena. |

Goku walks during normal movement. His rush is specific to Meteor Combination.

## Run
    python3 -m http.server 8080      # in this folder, then open http://localhost:8080
(A static server is required; opening index.html via file:// blocks the model downloads.)
`dist/main.js` is prebuilt. After editing source files, run `npm install && npm run build`. Run `node test/combat.test.js` to check combat timing, damage and state transitions.

## Notes
- assets/goku.glb, garou.glb: your files, unmodified.
- assets/arena.glb: your arena, the game hides the platform spikes during movement so they cannot obstruct the camera. The original mesh returns on character select.

## Imported animation inventory

`src/playback.js` loads Three.js AnimationClip data from `assets/goku-clips.json` and `assets/garou-clips.json`. Each file targets its own model's bone names and bind pose. The game uses AnimationMixer for playback and crossfades. No runtime bone posing or generated combat geometry is required.

| State | Clips in playback order |
| --- | --- |
| Idle | Goku's embedded Idle or Garou's Punch_Enter held at the end |
| Walk | Walk_Loop |
| Guard | CMU_Left_Blocks held at the end |
| Strike | Punch_Jab |
| CPU combo | CMU_Punch_Stance → CMU_Left_Punch_Sequence |
| Kamehameha | Spell_Simple_Idle_Loop while charging, Spell_Simple_Enter → Spell_Simple_Shoot on release |
| Meteor Combination | CMU_Lunge_Punch → CMU_Left_Punch_Sequence → Punch_Cross |
| Instant Transmission | Roll → Punch_Cross |
| Spirit Bomb | Spell_Simple_Enter → Spell_Simple_Idle_Loop → Spell_Simple_Shoot |
| Water Stream | CMU_Left_Blocks → CMU_Punch_Stance, then CMU_Left_Punch_Sequence → Punch_Cross on a counter |
| Nuclear Fission Strike | CMU_Punch_Stance → CMU_Lunge_Punch |
| Hyperspace Gate | Jump_Loop → Jump_Land |
| Serious Punch | Punch_Enter → Punch_Cross |
| Hit, knockdown, knockout | Hit_Chest, Hit_Head, Death01 respectively |

The ability clips are general-purpose substitutes. The library lacks dedicated teleport, hover, slam, dash and anime ability clips. No particle, trail, barrier or ability VFX prefab is installed. Models dispatch `animationstart` and `animationend` with clip and cue names. The scene dispatches `combatcue` with the combat marker and position. These events have no VFX consumers. Hits, locks, cooldowns, warps and movement remain under combat control.

### Sources and rights

- The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu/). The database was created with funding from NSF EIA-0196217. The [CMU BVH archive](https://github.com/Shriinivas/cmubvh/tree/main/Sequence-141-144/144) credits Bruce Hahn for the BVH conversion. The source [usage notes](https://github.com/Shriinivas/cmubvh#cmu-bvh-animation) permit reuse. Recorded at 120 fps, trimmed and retargeted in place. CMU_Left_Blocks uses take 144_07 frames 85–170. CMU_Left_Punch_Sequence, CMU_Lunge_Punch and CMU_Punch_Stance use take 144_13 frames 191–401, 194–265 and 109–151. End frames are exclusive.
- Other imported clips come from [Quaternius Universal Animation Library Standard](https://quaternius.itch.io/universal-animation-library), [glTF source revision](https://github.com/J-Ponzo/gltf-universal-animation-library/tree/e24c23cf2a1323488a3faa226ea7ea21f644b73e), CC0 1.0. See assets/Quaternius-CC0.txt.
- Offline conversion used [UPF GTI retargeting-threejs](https://github.com/upf-gti/retargeting-threejs/tree/82f1b8218813547224dd96df1638c950d241824d) and Three.js GLTFLoader and BVHLoader. The retargeter is not bundled in the game.
