/*  ARENA SHOWDOWN – premium presentation of the supplied arena + two fighters.
    Rendering: PBR + lava-baked IBL, PCF shadows, GTAO, depth of field, bloom, SMAA.
    QA URL flags (invisible to normal use):  ?shot  deterministic frame · ?t=sec · ?cam=x,y,z,tx,ty,tz[,fov] · ?dpr=n · ?debug  */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { movementInput } from './movement.js';
import { createFight, walk } from './combat.js';
import { createAudio } from './audio.js';
import { createHUD } from './hud.js';
import { createTrails } from './trails.js';
import { createVFX } from './vfx.js';
import { loadClips, bindClips } from './playback.js';
import { createUI } from './ui.js';

/* ──────────────────────────────────────────────────────────────
   CONFIG
   ────────────────────────────────────────────────────────────── */
const Q = new URLSearchParams(location.search);
const SHOT = Q.has('shot');                         // deterministic frame for QA screenshots
const SHOT_T = parseFloat(Q.get('t') ?? '2.4');
const ARENA_SCALE = 24;                              // arena is authored ~1.25 units wide; scale to human size
const GOKU_HEIGHT = 1.78;                            // metres
const GAROU_HEIGHT = 2.00;
const FIGHT_HALF_GAP = 1.3;                          // each fighter's distance from platform centre (along X)
const TURN_TO_CAM = THREE.MathUtils.degToRad(11);    // fighters angle slightly toward camera (3/4 presentation)

const canvas = document.getElementById('c');
const veil = document.getElementById('veil');
const barFill = document.querySelector('#bar i');

/* ──────────────────────────────────────────────────────────────
   RENDERER
   ────────────────────────────────────────────────────────────── */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
const touchDevice = matchMedia('(any-pointer: coarse)').matches;
let performanceMode = Q.get('quality') === 'low';
const PR = Math.min(window.devicePixelRatio || 1, Q.has('dpr') ? +Q.get('dpr') : performanceMode ? 1 : touchDevice ? 1.5 : 2);
renderer.setPixelRatio(PR);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const MAX_ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07040c);
scene.fog = new THREE.FogExp2(0x1d0e1c, 0.042);

const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 300);

/* ──────────────────────────────────────────────────────────────
   LOADING
   ────────────────────────────────────────────────────────────── */
const manager = new THREE.LoadingManager();
const progress = {};
const setProgress = (k, f) => { progress[k] = f; const v = Object.values(progress); barFill.style.width = (100 * v.reduce((a, b) => a + b, 0) / 3) + '%'; };
const loader = new GLTFLoader(manager);
const load = (key, url) => {
  if (window.__ASSETS_B64) {                          // hosted preview serves the models as base64 text
    return fetch(url + '.txt').then(r => r.text()).then(t => {
      const bin = atob(t), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return loader.parseAsync(u.buffer, './assets/');
    }).then(g => { setProgress(key, 1); return g; });
  }
  return new Promise((res, rej) => loader.load(url, g => { setProgress(key, 1); res(g); }, e => e.total && setProgress(key, e.loaded / e.total), rej));
};

const [arenaGLTF, gokuGLTF, garouGLTF, gokuClips, garouClips] = await Promise.all([
  load('arena', './assets/arena.glb'),
  load('goku', './assets/goku.glb'),
  load('garou', './assets/garou.glb'),
  loadClips('goku'), loadClips('garou'),
]);

/* ──────────────────────────────────────────────────────────────
   ARENA
   ────────────────────────────────────────────────────────────── */
const arena = arenaGLTF.scene;
const arenaRoot = new THREE.Group();
arenaRoot.add(arena);
arenaRoot.scale.set(ARENA_SCALE * 1.88, ARENA_SCALE, ARENA_SCALE * 1.88);
arenaRoot.rotation.y = THREE.MathUtils.degToRad(-162);   // orientation only: puts the 3 platform spikes behind/beside the fighters, not in front of them
scene.add(arenaRoot);
arena.updateMatrixWorld(true);

const arenaMeshes = {};
arena.traverse(o => { if (o.isMesh) arenaMeshes[o.name] = o; });
const PLATFORM_TOP_LOCAL = 0.07;                     // measured by raycast on the platform mesh
arenaRoot.position.y = -PLATFORM_TOP_LOCAL * ARENA_SCALE;   // platform surface sits at y = 0
arenaRoot.updateMatrixWorld(true);

// The decorative spikes share the platform mesh. Keep the original index
// for selection and omit elevated triangles for unobstructed orbit shots.
const platform = arenaMeshes.base_Main_Base_0;
const platformIndex = platform.geometry.index;
function floorIndex() {
  const vertices = platform.geometry.attributes.position;
  const point = new THREE.Vector3(), indices = [];
  const elevated = Array.from({ length: vertices.count }, (_, i) =>
    point.fromBufferAttribute(vertices, i).applyMatrix4(platform.matrixWorld).y > .3);
  for (let i = 0; i < platformIndex.count; i += 3) {
    const triangle = platformIndex.array.subarray(i, i + 3);
    if (!triangle.some(index => elevated[index])) indices.push(...triangle);
  }
  return new THREE.Uint16BufferAttribute(indices, 1);
}
const clearFloor = floorIndex();

function lavaMaterial(mat, { intensity }) {
  // Use the supplied arena texture as the emissive map.
  if (!mat.emissiveMap) { mat.emissiveMap = mat.map; }
  mat.emissive.set(0xffffff);
  mat.emissiveIntensity = intensity;
  mat.metalness = 0.0;
  mat.roughness = 0.82;
  mat.needsUpdate = true;
}
for (const [name, m] of Object.entries(arenaMeshes)) {
  const mat = m.material;
  for (const k of ['map', 'emissiveMap']) if (mat[k]) { mat[k].anisotropy = MAX_ANISO; mat[k].needsUpdate = true; }
  m.castShadow = false; m.receiveShadow = true;
  if (name.startsWith('sky')) {
    mat.fog = false; mat.emissiveIntensity = 0.9; mat.metalness = 0; mat.roughness = 1;
    m.castShadow = false; m.receiveShadow = false;
    m.renderOrder = -10;
  } else if (name.startsWith('lower')) {            // lava lake – was non-emissive, would be a dark slab
    lavaMaterial(mat, { intensity: 1.15 });
    mat.emissiveMap = mat.map;
  } else if (name.startsWith('Outer')) {            // crater rim
    lavaMaterial(mat, { intensity: 1.25 });
    m.castShadow = true;
  } else if (name.startsWith('base')) {             // fighting platform
    lavaMaterial(mat, { intensity: 1.25 });
    mat.roughness = 0.62; mat.metalness = 0.12;
    m.castShadow = true;
  }
}

/* Surface probe for grounding the fighters on the real platform mesh */
const raycaster = new THREE.Raycaster();
function platformHeightAt(x, z) {
  raycaster.set(new THREE.Vector3(x, 30, z), new THREE.Vector3(0, -1, 0));
  const hit = raycaster.intersectObject(arenaMeshes['base_Main_Base_0'], false);
  return hit.length ? hit[0].point.y : 0;
}

/* ──────────────────────────────────────────────────────────────
   CHARACTERS
   ────────────────────────────────────────────────────────────── */
const boneKey = n => n.replace(/^mixamorig/, '').replace(/_?\d+$/, '');
function boneMap(root) { const m = {}; root.traverse(o => { if (o.isBone) m[boneKey(o.name)] = o; }); return m; }

function preciseBox(obj) { obj.updateMatrixWorld(true); return new THREE.Box3().setFromObject(obj, true); }

/** Direction the model faces (world, horizontal), derived from its hip bones. */
function facingOf(bones) {
  const l = new THREE.Vector3(), r = new THREE.Vector3();
  bones.LeftUpLeg.getWorldPosition(l); bones.RightUpLeg.getWorldPosition(r);
  const left = l.sub(r).setY(0).normalize();
  return new THREE.Vector3().crossVectors(left, new THREE.Vector3(0, 1, 0)).normalize();
}

function prepSkinned(root, tweak) {
  root.traverse(o => {
    if (o.isMesh || o.isSkinnedMesh) {
      o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(m => {
        for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].anisotropy = MAX_ANISO;
        tweak && tweak(m, o);
        m.needsUpdate = true;
      });
    }
  });
}

/** Places a character: scales to target height, faces `dir`, grounds feet on the platform. */
function placeCharacter(model, { height, x, dir, measure, turn = 0 }) {
  const wrap = new THREE.Group();
  wrap.add(model);
  scene.add(wrap);
  measure && measure();                                   // pose into its idle before measuring
  const raw = preciseBox(model);
  const s = height / (raw.max.y - raw.min.y);
  wrap.scale.setScalar(s);
  const bones = boneMap(model);
  wrap.updateMatrixWorld(true);
  const f = facingOf(bones);
  wrap.rotation.y = Math.atan2(dir.x, dir.z) - Math.atan2(f.x, f.z) + turn;
  wrap.position.set(x, 0, 0);
  wrap.updateMatrixWorld(true);
  // re-centre horizontally on the requested stance point (hips) and drop onto the platform surface
  const hips = new THREE.Vector3(); bones.Hips.getWorldPosition(hips);
  wrap.position.x += x - hips.x; wrap.position.z += 0 - hips.z;
  wrap.updateMatrixWorld(true);
  return { wrap, bones, scale: s };
}
function groundFeet(c, getMinY) {
  const y = platformHeightAt(c.wrap.position.x, c.wrap.position.z);   // world-space platform surface under the fighter
  const minY = getMinY();
  c.wrap.position.y += (y - minY);
  c.wrap.updateMatrixWorld(true);
}

/* — Goku : baked Idle clip, lighting-friendly materials — */
const goku = gokuGLTF.scene;
prepSkinned(goku, (m) => {
  m.metalness = 0.0; m.roughness = 0.58; m.side = THREE.DoubleSide;
  if (m.map) { m.map.magFilter = THREE.LinearFilter; m.map.minFilter = THREE.LinearMipmapLinearFilter; m.map.generateMipmaps = true; }
});
const GOKU_SPEED = 0.65, GOKU_AMP = 0.7;           // his baked bounce is lively; play it calmer for a composed stance
const gokuMixer = new THREE.AnimationMixer(goku);
const gokuIdle = gokuMixer.clipAction(gokuGLTF.animations[0]); gokuIdle.timeScale = GOKU_SPEED; gokuIdle.setEffectiveWeight(GOKU_AMP); gokuIdle.play();
const gokuHold = gokuMixer.clipAction(gokuGLTF.animations[0].clone()); gokuHold.paused = true; gokuHold.setEffectiveWeight(1 - GOKU_AMP); gokuHold.play();  // same clip, frozen on its first pose
const gokuDur = gokuGLTF.animations[0].duration / GOKU_SPEED;   // loop length at playback speed
const gokuC = placeCharacter(goku, {
  height: GOKU_HEIGHT, x: -FIGHT_HALF_GAP, dir: new THREE.Vector3(1, 0, 0), turn: -TURN_TO_CAM,
  measure: () => { gokuMixer.setTime(0); goku.updateMatrixWorld(true); },
});
// measure sole height as the median over the loop (feet stay planted while hips bob)
{
  const samples = [];
  for (let i = 0; i < 24; i++) { gokuMixer.setTime(gokuDur * i / 24); samples.push(preciseBox(goku).min.y); }
  samples.sort((a, b) => a - b);
  const med = samples[Math.floor(samples.length / 2)];
  groundFeet(gokuC, () => med);
  gokuMixer.setTime(0);
}

gokuMixer.stopAllAction();
gokuC.playback = bindClips(goku, [...gokuClips, gokuGLTF.animations[0]], 'Idle');

const garou = garouGLTF.scene;
const garouMats = [];
prepSkinned(garou, (m, o) => {
  garouMats.push(m);
  if (m.name === 'Cosmic') {
    m.emissiveMap = m.map; m.emissive.set(0xffffff); m.emissiveIntensity = 1.05;  // same cosmic texture, readable under dark lighting
    m.metalness = 0.55; m.roughness = 0.42; m.envMapIntensity = 1.0;
  } else {
    m.color.multiplyScalar(0.8); m.metalness = 0.0; m.roughness = 0.6;   // the model's own white outline shell – keep it, but don't let it glow like chrome
    m.userData.outline = true;
  }
});
const garouC = placeCharacter(garou, {
  height: GAROU_HEIGHT, x: FIGHT_HALF_GAP, dir: new THREE.Vector3(-1, 0, 0), turn: TURN_TO_CAM,
});

garouC.playback = bindClips(garou, garouClips, 'ClassicRest_Loop');
{
  const box = preciseBox(garou);
  groundFeet(garouC, () => box.min.y);
}

/* ──────────────────────────────────────────────────────────────
   ENVIRONMENT – the lava crater itself becomes the reflection probe
   ────────────────────────────────────────────────────────────── */
gokuC.wrap.visible = false; garouC.wrap.visible = false;
{
  const cubeRT = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.1, 200, cubeRT);
  cubeCam.position.set(0, 1.4, 0);
  scene.add(cubeCam);
  cubeCam.update(renderer, scene);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromCubemap(cubeRT.texture).texture;
  scene.environmentIntensity = 0.45;                       // arena materials
  const envTex = scene.environment;
  const bind = (root, f) => root.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.envMap = envTex; m.envMapIntensity = f(m); m.needsUpdate = true; }); });
  bind(goku, () => 0.38);
  bind(garou, m => m.userData.outline ? 0.25 : 0.95);
  scene.remove(cubeCam);
  cubeRT.dispose(); pmrem.dispose();
}
gokuC.wrap.visible = true; garouC.wrap.visible = true;

/* ──────────────────────────────────────────────────────────────
   LIGHTING  (cool moonlit key + lava underglow + warm/cool rim kickers)
   ────────────────────────────────────────────────────────────── */
const key = new THREE.DirectionalLight(0xdbe5ff, 3.3);
key.position.set(-5.5, 9.0, 6.5);
key.target.position.set(0, 1.0, 0);
key.castShadow = true;
key.shadow.mapSize.setScalar(performanceMode ? 512 : touchDevice ? 1024 : 2048);
Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 2, far: 30 });
key.shadow.bias = -0.00025; key.shadow.normalBias = 0.025; key.shadow.radius = 3;
scene.add(key, key.target);

const rimWarm = new THREE.DirectionalLight(0xff7a30, 1.5); rimWarm.position.set(9, 4.5, -8); scene.add(rimWarm);
const rimCool = new THREE.DirectionalLight(0x5db8ff, 2.25); rimCool.position.set(-9, 5.5, -8); scene.add(rimCool);
const fill = new THREE.DirectionalLight(0xffd7ac, 0.28);   fill.position.set(2, 2.5, 11); scene.add(fill);
const hemi = new THREE.HemisphereLight(0x4a4f9a, 0xff6428, 0.18); scene.add(hemi);

// lava glow from below – clustered around the platform
const LAVA_I = 16;
const lavaSpots = [[-3.0, -1.4, 2.6], [3.2, -1.4, 2.4], [-3.2, -1.4, -2.4], [2.8, -1.4, -2.8], [0, -1.8, 4.2], [0, -1.8, -4.2]];
lavaSpots.forEach((p) => {
  const l = new THREE.PointLight(0xff5a1a, LAVA_I, 14, 1.8); l.position.set(...p); scene.add(l);
});
// subtle top light on each fighter so faces/hair read cleanly
function spot(color, I, x) { const s = new THREE.SpotLight(color, I, 14, THREE.MathUtils.degToRad(26), 0.9, 1.4); s.position.set(x * 0.7, 6.5, 3.2); s.target.position.set(x, 1.1, 0); scene.add(s, s.target); return s; }
spot(0xfff0dc, 9, -FIGHT_HALF_GAP); spot(0xcfe0ff, 9, FIGHT_HALF_GAP);

/* ──────────────────────────────────────────────────────────────
   POST-PROCESSING
   ────────────────────────────────────────────────────────────── */
const W = () => window.innerWidth, H = () => window.innerHeight;
const rt = new THREE.WebGLRenderTarget(W() * PR, H() * PR, { type: THREE.HalfFloatType, samples: 0 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(PR);
composer.setSize(W(), H());
const vfx = createVFX(renderer,camera,scene);
class ArenaPass extends RenderPass {
  render(...args) {
    super.render(...args);
    if (fight) vfx.draw();
  }
}
composer.addPass(new ArenaPass(scene, camera));

const gtao = new GTAOPass(scene, camera, W() * PR, H() * PR);
gtao.output = GTAOPass.OUTPUT.Default;
gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: 16 });
gtao.blendIntensity = 0.9;
composer.addPass(gtao);
const bokeh = new BokehPass(scene, camera, { focus: 7.2, aperture: 0.00013, maxblur: 0.016 });
composer.addPass(bokeh);
const bloom = new UnrealBloomPass(new THREE.Vector2(W(), H()), 0.9, 0.85, 1.08);
composer.addPass(bloom);
composer.addPass(new OutputPass());

composer.addPass(new SMAAPass(W() * PR, H() * PR));

/* ──────────────────────────────────────────────────────────────
   CAMERA – opponent lock and roster portraits
   ────────────────────────────────────────────────────────────── */
const D2R = Math.PI / 180;
const _tgt = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30 };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let impact = 0, hitStop = 0;
function versusShot() {
  const {hero,cpu} = fight;
  const pos = hero.pos;
  const gap = Math.hypot(pos.x-cpu.pos.x,pos.z-cpu.pos.z);
  const narrow = Math.min(1, W() / H());
  const close = THREE.MathUtils.smoothstep(2.5-gap, 0, 1.5);
  const a = hero.action;
  // Brief profile shot during the windup. Ease back before the hit so
  // knockback and the direction of movement remain readable.
  const contact = {bomb:1.58, serious:.96, fission:.42, rush:.99, smash:.31}[a?.name];
  const progress = contact ? a.t/contact : 0;
  const shot = reducedMotion.matches || narrow<1 ? 0 :
    THREE.MathUtils.smoothstep(progress,0,.37)*(1-THREE.MathUtils.smoothstep(progress,.58,.99));
  const cut = shot * (a?.name==='bomb' || a?.name==='serious' ? 1 : .22);
  const hover = hero.id === 'garou' && !hero.action && !hero.stun ? Math.min(1,travel.length()*2) : 0;
  const side = (1.72 + .78*close) * narrow;
  const back = 3.38 - close*.58 + .075*gap + .04*hover;
  const profile=a?.name==='beam' && !reducedMotion.matches && narrow===1 ?
    THREE.MathUtils.smoothstep(a.t+.85*a.charge,0,.32)*(1-THREE.MathUtils.smoothstep(a.t,.65,1.04)) : 0;
  const angle = Math.atan2(side,back) + cut*1.19 + profile*.5;
  const distance = Math.hypot(side,back) - cut*1.04;
  _tgt.pos.copy(pos).addScaledVector(forward,-distance*Math.cos(angle)).addScaledVector(right,distance*Math.sin(angle));
  _tgt.pos.y = 1.92 - cut*.92 + impact*.1;
  _tgt.look.copy(pos).addScaledVector(forward,Math.min(1.38+profile*.7,gap*.46)*(1-.58*cut));
  _tgt.look.y = .82 + .34*Math.max(hero.air,cpu.air) + hover*.095 + cut*.58;
  _tgt.fov = 43 + (1-narrow)*25 - cut*3 + impact*5 + (a?.name==='dash' && !reducedMotion.matches ? 3 : 0);
  return _tgt;
}
/** Character-select portrait: waist-up, from the fighter's front-right, centred between the UI panels. */
// Goku's baked guard turns his head to the left relative to his hips.
const guardTurn = -30 * D2R;
const SEL_SHOT = { goku: { lookY: 1.18, off: [1.9, 2.3], fov: 30 }, garou: { lookY: 1.28, off: [2.1, 2.6], fov: 30 } };
function selectShot(id, t) {
  const c = id === 'goku' ? gokuC : garouC, cfg = SEL_SHOT[id];
  const hips = c.home;
  const fwd = hips.x < 0 ? 1 : -1;                      // fighters face the centre of the platform
  const narrow = W() / H() < 1.2;
  const k = narrow ? 1.35 : 1;
  const look = new THREE.Vector3(hips.x + fwd * 0.03, cfg.lookY, 0);
  _tgt.pos.set(look.x + fwd * cfg.off[0] * k, look.y + 0.14, cfg.off[1] * k);
  if (id === 'goku') c.pivot.rotation.y = Math.atan2(_tgt.pos.x - c.home.x, _tgt.pos.z) - c.yaw + guardTurn;
  _tgt.look.copy(look); _tgt.fov = narrow ? cfg.fov + 8 : cfg.fov; return _tgt;
}
const camState = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30, snap: 'intro', dof: 1 };
function updateCamera(t, dt) {
  const tg = game.stage === 'select' ? selectShot(game.hover, t) : versusShot();
  if (camState.snap) {
    camState.pos.copy(tg.pos); camState.look.copy(tg.look); camState.fov = tg.fov;
    if (camState.snap === 'intro' && !SHOT) { camState.pos.add(new THREE.Vector3(0.7, 0.35, 1.9)); camState.fov += 6; }   // slow push-in on first reveal
    camState.snap = false;
  } else {
    const k = SHOT ? 1 : 1 - Math.exp(-dt * (game.stage === 'select' ? 3.4 : 16));
    camState.pos.lerp(tg.pos, k); camState.look.lerp(tg.look, k); camState.fov += (tg.fov - camState.fov) * k;
  }
  if (fight) {
    // A straight camera blend across a teleport or fast orbit can cross a rig.
    for (const {pos} of [fight.hero,fight.cpu]) {
      const dx=camState.pos.x-pos.x, dz=camState.pos.z-pos.z;
      if (dx*dx+dz*dz<2.25) camState.pos.copy(tg.pos);
    }
  }
  const dofT = game.stage === 'select' ? 1 : 0;
  camState.dof = camState.snap === false && !SHOT ? camState.dof + (dofT - camState.dof) * (1 - Math.exp(-dt * 3)) : dofT;
  bokeh.uniforms.aperture.value = 0.00055 * camState.dof; bokeh.uniforms.maxblur.value = 0.016 + 0.008 * camState.dof;
  camera.aspect = W() / H(); camera.fov = camState.fov; camera.updateProjectionMatrix();
  camera.position.copy(camState.pos); camera.lookAt(camState.look);
  if (fight && impact>0 && !reducedMotion.matches) {
    camera.translateX(.055*impact*impact*Math.sin(125*t));
    camera.translateY(.038*impact*impact*Math.cos(163*t));
  }
  bokeh.uniforms.focus.value = camera.position.distanceTo(camState.look);
}
if (Q.has('cam')) { const v = Q.get('cam').split(',').map(Number); window.__freeCam = v; }

/* ──────────────────────────────────────────────────────────────
   LOOP
   ────────────────────────────────────────────────────────────── */
/* ──────────────────────────────────────────────────────────────
   GAME FLOW  – P1 select → P2 select → versus presentation
   ────────────────────────────────────────────────────────────── */
const game = { stage: Q.get('screen') === 'select' || (!SHOT) ? 'select' : 'versus', player: 1, hover: Q.get('hover') || 'goku', p1: null, p2: null };
const fighters = { goku: gokuC, garou: garouC };

/** Renders a head-and-shoulders thumbnail of each model on a neutral backdrop (used for roster tiles). */
function makePortraits() {
  const out = {};
  const prevBg = scene.background, prevFog = scene.fog;
  const prevPR = renderer.getPixelRatio(), prevSize = renderer.getSize(new THREE.Vector2());
  arenaRoot.visible = false;
  scene.fog = null; scene.background = new THREE.Color(0x163341);
  renderer.setPixelRatio(1); renderer.setSize(240, 300, false);
  const cam = new THREE.PerspectiveCamera(22, 240 / 300, 0.05, 40);
  for (const id of ['goku', 'garou']) {
    for (const k in fighters) fighters[k].wrap.visible = k === id;
    const c = fighters[id];
    const head = new THREE.Vector3(); c.bones.Head.getWorldPosition(head);
    head.y += id === 'garou' ? 0.12 : 0.1;
    const f = facingOf(c.bones);
    const dir = id === 'goku' ? f.applyAxisAngle(new THREE.Vector3(0, 1, 0), -guardTurn) : f.clone().multiplyScalar(0.45).add(new THREE.Vector3(0, 0.1, 0.9)).normalize();
    cam.position.copy(head).addScaledVector(dir, 2.35);
    cam.lookAt(head.x, head.y - (id === 'garou' ? 0.06 : 0.03), head.z);
    renderer.render(scene, cam);
    out[id] = renderer.domElement.toDataURL('image/jpeg', 0.92);
  }
  for (const k in fighters) fighters[k].wrap.visible = true;
  arenaRoot.visible = true;
  scene.fog = prevFog; scene.background = prevBg;
  renderer.setPixelRatio(prevPR); renderer.setSize(prevSize.x, prevSize.y, false);
  return out;
}
const portraits = makePortraits();
if (SHOT || Q.has('debug')) window.__portraits = portraits;
const ui = createUI({ portraits });
// Keep authored model offsets and idle poses under independent stance pivots.
for (const [id, fighter] of Object.entries(fighters)) {
  const sign = id === 'goku' ? 1 : -1;
  const pivot = new THREE.Group();
  pivot.position.x = -sign * FIGHT_HALF_GAP;
  fighter.wrap.position.x -= pivot.position.x;
  pivot.add(fighter.wrap);
  scene.add(pivot);
  fighter.pivot = pivot;
  fighter.glow = [];
  fighter.wrap.traverse(node=>{
    const m=node.material;
    if (m?.emissive && !m.userData.outline) {
      fighter.glow.push({m,base:m.emissive.clone(),strength:m.emissiveIntensity});
    }
  });
  fighter.trails = createTrails(scene,fighter,id==='goku'?0x65dfff:0xc075ff);
  fighter.selectOffset = fighter.wrap.position.clone();
  fighter.home = pivot.position.clone();
  fighter.floor = platformHeightAt(pivot.position.x, 0);
  fighter.yaw = sign * (Math.PI / 2 - TURN_TO_CAM);
}
for (const [id,model] of Object.entries({goku,garou})) {
  model.addEventListener('animationstart', ({cue}) => {
    if (fight && game.p1 === id && ['bomb0','serious1','charge'].includes(cue)) {
      audio.cue('windup');
      if (cue==='bomb0') vfx.cue('windup',fight.hero.pos,id);
    }
  });
}
const audio = createAudio();
const hud = createHUD(() => ui.onVersusBack(), enterArena, ()=>input.read(stick),audio.toggle);
let fight;
const input = movementInput(document.querySelector('#stick'), () => game.stage === 'versus');
const stick = new THREE.Vector2(), velocity = new THREE.Vector2();
const travel = new THREE.Vector2(), resolved = new THREE.Vector2();
const forward = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

function resetPositions() {
  input.reset();
  hitStop = impact = 0;
  audio.reset();
  vfx.reset();
  velocity.set(0, 0);
  travel.set(0,0);
  for (const c of Object.values(fighters)) {
    c.trails.reset();
    for (const {m,base,strength} of c.glow) {
      m.emissive.copy(base);
      m.emissiveIntensity=strength;
    }
    c.wrap.position.copy(c.selectOffset);
    c.pivot.position.copy(c.home);
    c.pivot.rotation.y = 0;
  }
}

function move(dt) {
  const player = fighters[game.p1], opponent = fighters[game.p2];
  const pos = player.pivot.position, target = opponent.pivot.position;

  const {hero,cpu} = fight;
  const pace = player === gokuC ? 2.1 : 2.8;
  input.read(stick);
  // Resolve the facing basis at short intervals even when rendering slows.
  const frozen = Math.min(dt, hitStop);
  hitStop -= frozen;
  dt -= frozen;
  if (dt<=0) return;
  travel.set(0,0);
  const steps = Math.max(1,Math.ceil(dt*120));
  const h = dt/steps;
  let simulated = 0;
  for (let i=0; i<steps; i++) {
    if (hero.action || hero.stun || fight.over) velocity.set(0,0);
    else velocity.lerp(stick, 1-Math.exp(-(velocity.dot(stick)<=0 ? 48 : 30)*h));
    walk(pos,target,velocity,pace*h*(fight.blocking ? .38 : 1),resolved);
    travel.add(resolved);
    fight.tick(h);
    simulated++;
    if (fight.warp) camState.snap = 'warp';
    if (hitStop>0) {
      hitStop=Math.max(0,hitStop-(steps-simulated)*h);
      break;
    }
  }
  dt=simulated*h;
  travel.divideScalar(simulated);
  forward.subVectors(target, pos).setY(0).normalize();
  right.crossVectors(forward, up);
  const yaw = Math.atan2(forward.x, forward.z);
  // In battle the clips face local +Z. The portrait yaw was measured
  // from a turned hip pose and must not be used for aiming attacks.
  function face(c,angle) {
    const delta=angle-c.wrap.rotation.y-c.pivot.rotation.y;
    const gain=camState.snap ? 1 : 1-Math.exp(-40*dt);
    c.pivot.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*gain;
  }
  const aim=hero.action?.aim;
  face(player,aim ? Math.atan2(aim.x,aim.z) : yaw);
  face(opponent,yaw+Math.PI);
  pos.y = platformHeightAt(pos.x, pos.z) - player.floor + hero.air;
  target.y = platformHeightAt(target.x, target.z) - opponent.floor + cpu.air;
  player.playback.update(hero, travel.length(), dt, travel);
  opponent.playback.update(cpu, fight.over ? 0 : cpu.speed / (opponent === gokuC ? 2.1 : 2.8), dt);
  // Use the fighter's PBR emissive shader so the aura follows the skinned pose.
  const action=hero.action;
  const glow=action?.name==='beam' && action.t<.46 ? .2+action.charge*.65 :
    action?.name==='dash' ? .6*(1-action.t/action.duration) : hero.boost ? .15 : 0;
  for (const {m,base,strength} of player.glow) {
    m.emissive.copy(base);
    m.emissiveIntensity=strength;
    if (glow) {
      m.emissive.setHex(hero.id==='goku' ? 0x249fff : 0xad63ff);
      m.emissiveIntensity=glow+(m.emissiveMap ? strength : 0);
    }
  }
  vfx.charge(hero,player.bones,dt);
  player.trails.update(hero,dt);
  opponent.trails.update(cpu,dt);
}

ui.setHover(game.hover, true);
const otherOf = id => id === 'goku' ? 'garou' : 'goku';

ui.onHover = id => { game.hover = id; };
ui.onConfirm = id => {
  if (game.player === 1) {
    game.p1 = id; game.player = 2; game.hover = otherOf(id);
    ui.setPlayer(2, id); ui.setHover(game.hover);
  } else {
    game.p2 = id;
    ui.wipe(enterArena);
  }
};
ui.onBack = () => {
  if (game.player === 2) { const was = game.p1; game.p1 = null; game.player = 1; ui.setPlayer(1, null); ui.setHover(was); game.hover = was; }
};
function onCombatCue(cue, position, other, amount) {
  audio.cue(cue,amount);
  vfx.cue(cue,position,other,amount);
  if (cue === 'hit') {
    hitStop = amount ? .067 : .044;
    if (!reducedMotion.matches) impact = amount ? 1 : .32;
  }
  scene.dispatchEvent({ type: 'combatcue', cue, position: { x: position.x, y: position.y ?? 0, z: position.z } });
}

function enterArena() {
  resetPositions();
  // The arena clips are centered on the rig origin, unlike the select pose.
  gokuC.wrap.position.x = gokuC.wrap.position.z = 0;
  platform.geometry.setIndex(clearFloor);
  fight = createFight(game.p1, game.p2, fighters[game.p1].pivot.position, fighters[game.p2].pivot.position, onCombatCue);
  ui.showVersus(game.p1, game.p2);
  hud.reset(fight);
  bokeh.enabled = false;
  gtao.enabled = false;
  game.stage = camState.snap = 'versus';
  ui.mode(game.stage);
}
ui.onVersusBack = () => ui.wipe(() => {
  resetPositions();
  hud.reset(null);
  bokeh.enabled = gtao.enabled = true;
  fight = null;
  platform.geometry.setIndex(platformIndex);
  game.stage = camState.snap = 'select';
  game.player = 2;
  game.p2 = null;
  game.hover = otherOf(game.p1);
  ui.mode(game.stage);
  ui.setPlayer(2, game.p1);
  ui.setHover(game.hover, true);
});
ui.setPlayer(1, null);
if (game.stage === 'versus') {
  game.p1 = 'goku';
  game.p2 = 'garou';
  enterArena();
}
ui.show();

const clock = new THREE.Clock();
let revealT = 0, ready = false;
function update(t, dt) {
  if (fight) {
    impact = Math.max(0,impact-dt*6);
    move(dt);
    vfx.update(dt);
    hud.draw();
  } else {
    for (const c of Object.values(fighters)) c.playback.update(null, false, dt);
  }
}
let curPR = PR, acc = 0, nAcc = 0, adaptCooldown = 0;
function adapt(rawDt) {
  if (SHOT || !ready || revealT < 1) return;
  acc += rawDt; nAcc++; adaptCooldown -= rawDt;
  if (nAcc >= 45 || (nAcc >= 10 && acc > 1)) {
    const avg = acc / nAcc; acc = 0; nAcc = 0;
    if (fight && avg>1/32 && curPR<=1 && adaptCooldown<=0) performanceMode=true;
    if (avg > 1 / 52 && curPR > .75 && adaptCooldown <= 0) {
      curPR = Math.max(.75, curPR - .25); adaptCooldown = 3;
      renderer.setPixelRatio(curPR); composer.setPixelRatio(curPR); onResize();
    }
  }
}
function drawScene() {
  if (!performanceMode) return composer.render();
  // Skip the half-float post chain on slow devices. Effekseer still
  // draws against the same WebGL depth buffer as the arena.
  renderer.setRenderTarget(null);
  renderer.render(scene,camera);
  if (fight) vfx.draw();
}
function frame() {
  const rawDt = clock.getDelta(); adapt(rawDt);
  const dt = Math.min(rawDt, 0.1);
  const t = SHOT ? SHOT_T : clock.elapsedTime;
  revealT = SHOT ? 1 : Math.min(1, revealT + dt / 3.2);
  const e = 1 - Math.pow(1 - revealT, 3);
  update(t, dt);
  updateCamera(t, dt);
  if (window.__freeCam) { const v = window.__freeCam; camera.position.set(v[0], v[1], v[2]); camera.lookAt(v[3], v[4], v[5]); if (v[6]) { camera.fov = v[6]; camera.updateProjectionMatrix(); } }
  drawScene();
  if (!ready) { ready = true; veil.classList.add('gone'); window.__frames = 0; }
  window.__frames++;
  if (SHOT && window.__frames >= 3) { document.title = 'done'; return; }
  requestAnimationFrame(frame);
}
function onResize() {
  renderer.setSize(W(), H(), false);
  composer.setPixelRatio(curPR); composer.setSize(W(), H());
  gtao.setSize(W() * curPR, H() * curPR); bokeh.setSize(W() * curPR, H() * curPR);
}
window.addEventListener('resize', onResize);
if (SHOT || Q.has('debug')) window.__render = drawScene;
if (SHOT || Q.has('debug')) window.__debug = { vfx, get fight(){return fight;}, update, updateCamera, enterArena, game, THREE, gokuMixer, gokuDur, key, composer, renderer, scene, camera, goku: gokuC, garou: garouC, arenaMeshes, garouMats, platformHeightAt };
frame();
