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
- Goku plays his own `Idle` clip (0.65x speed, 70% amplitude for a calmer stance).
- Garou's file has no animation, so he gets a relaxed guard pose + breathing/sway driven procedurally on his own skeleton.
- Tuning constants (scale, spacing, camera, lights) are at the top of src/main.js.
