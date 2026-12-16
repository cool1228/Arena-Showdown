# Arena Showdown – visual presentation stage

Jump Force-style character select (P1 -> P2) leading into the arena versus presentation. Your arena + your two characters, idle only. No gameplay.

Controls: Left/Right or A/D to browse, Enter to confirm, Esc to go back, R for random. Mouse/touch works too.
Character stats/abilities live in `src/roster.js` (placeholder numbers, edit freely); the UI is `src/ui.js`.

## Run
    python3 -m http.server 8080      # in this folder, then open http://localhost:8080
(A static server is required; opening index.html via file:// blocks the model downloads.)
`dist/main.js` is prebuilt. To edit `src/main.js`: `npm install && npm run build`.

## Notes
- assets/goku.glb, garou.glb: your files, unmodified.
- assets/arena.glb: your arena, geometry/UVs/materials unchanged; only its textures were re-encoded PNG -> JPEG q93 (24 MB -> 8.5 MB).
- Goku plays his own `Idle` clip (0.65x speed, 70% amplitude for a calmer stance).
- Garou's file has no animation, so he gets a relaxed guard pose + breathing/sway driven procedurally on his own skeleton.
- Tuning constants (scale, spacing, camera, lights) are at the top of src/main.js.
