# Arena Showdown – arena movement

Choose P1 and P2 to enter the arena. P1 moves while P2 stays in place and faces P1. Health bars show starting values. Attacks and damage are not implemented.

On character select, browse with Left/Right or A/D, confirm with Enter, or press R for random. Mouse and touch work too.

In the arena, use WASD, arrow keys, or the touch joystick. Move forward to approach, back to retreat, and sideways to circle the opponent. Press Esc or tap Character select to go back.

Character stats/abilities live in `src/roster.js` (placeholder numbers, edit freely); the UI is `src/ui.js`.

## Run
    python3 -m http.server 8080      # in this folder, then open http://localhost:8080
(A static server is required; opening index.html via file:// blocks the model downloads.)
`dist/main.js` is prebuilt. To edit `src/main.js`: `npm install && npm run build`.

## Notes
- assets/goku.glb, garou.glb: your files, unmodified.
- assets/arena.glb: your arena, the game hides the platform spikes during movement so they cannot obstruct the camera. The original mesh returns on character select.
- Goku plays his own `Idle` clip (0.65x speed, 70% amplitude for a calmer stance).
- Garou's file has no animation, so he gets a relaxed guard pose + breathing/sway driven procedurally on his own skeleton.
- Tuning constants (scale, spacing, camera, lights) are at the top of src/main.js.
