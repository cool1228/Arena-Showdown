/*  ARENA SHOWDOWN – premium presentation of the supplied arena + two fighters (idle only).
    Rendering: PBR + lava-baked IBL, 4k PCF shadows, GTAO, depth of field, bloom, split-tone grade, SMAA, MSAA.
    QA URL flags (invisible to normal use):  ?shot  deterministic frame · ?t=sec · ?cam=x,y,z,tx,ty,tz[,fov] · ?dpr=n · ?debug  */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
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
const PR = Math.min(window.devicePixelRatio || 1, Q.has('dpr') ? +Q.get('dpr') : 2);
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

const [arenaGLTF, gokuGLTF, garouGLTF] = await Promise.all([
  load('arena', './assets/arena.glb'),
  load('goku', './assets/goku.glb'),
  load('garou', './assets/garou.glb'),
]);

/* ──────────────────────────────────────────────────────────────
   ARENA
   ────────────────────────────────────────────────────────────── */
const arena = arenaGLTF.scene;
const arenaRoot = new THREE.Group();
arenaRoot.add(arena);
arenaRoot.scale.setScalar(ARENA_SCALE);
arenaRoot.rotation.y = THREE.MathUtils.degToRad(-162);   // orientation only: puts the 3 platform spikes behind/beside the fighters, not in front of them
scene.add(arenaRoot);
arena.updateMatrixWorld(true);

const arenaMeshes = {};
arena.traverse(o => { if (o.isMesh) arenaMeshes[o.name] = o; });
const PLATFORM_TOP_LOCAL = 0.07;                     // measured by raycast on the platform mesh
arenaRoot.position.y = -PLATFORM_TOP_LOCAL * ARENA_SCALE;   // platform surface sits at y = 0
arenaRoot.updateMatrixWorld(true);

const timeU = { value: 0 };
function lavaMaterial(mat, { base = 0.0, lo = 0.28, hi = 0.62, intensity = 2.0, pulse = 0.12 } = {}) {
  // Make only the *hot* pixels of the baked texture glow; cooled rock receives real lighting.
  if (!mat.emissiveMap) { mat.emissiveMap = mat.map; }
  mat.emissive.set(0xffffff);
  mat.emissiveIntensity = intensity;
  mat.metalness = 0.0;
  mat.roughness = 0.82;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeU;
    sh.uniforms.uLo = { value: lo }; sh.uniforms.uHi = { value: hi };
    sh.uniforms.uBase = { value: base }; sh.uniforms.uPulse = { value: pulse };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime,uLo,uHi,uBase,uPulse;`)
      .replace('#include <emissivemap_fragment>', `
        #ifdef USE_EMISSIVEMAP
          vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
          float eLum = dot( emissiveColor.rgb, vec3(0.2126,0.7152,0.0722) );
          float heat = smoothstep( uLo, uHi, eLum );
          float flick = 1.0 + uPulse * sin( uTime*1.15 + emissiveColor.r*14.0 + emissiveColor.g*9.0 )
                            + uPulse*0.6 * sin( uTime*2.7 + emissiveColor.b*21.0 );
          totalEmissiveRadiance *= emissiveColor.rgb * mix( uBase, 1.0, heat ) * flick;
        #endif`);
  };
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
    lavaMaterial(mat, { base: 0.0, lo: 0.10, hi: 0.40, intensity: 1.15, pulse: 0.16 });
    mat.emissiveMap = mat.map;
  } else if (name.startsWith('Outer')) {            // crater rim
    lavaMaterial(mat, { base: 0.0, lo: 0.42, hi: 0.78, intensity: 1.25, pulse: 0.14 });
    m.castShadow = true;
  } else if (name.startsWith('base')) {             // fighting platform
    lavaMaterial(mat, { base: 0.0, lo: 0.42, hi: 0.82, intensity: 1.25, pulse: 0.10 });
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

/* — Garou : no clip in the file → pose + breathing built procedurally on his own skeleton — */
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

class ProceduralIdle {
  constructor(bones, wrap, dir) {
    this.bones = bones;
    this.order = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
      'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand']
      .filter(k => bones[k]);
    this.rest = {}; this.order.forEach(k => this.rest[k] = bones[k].quaternion.clone());
    // character frame in world space
    wrap.updateMatrixWorld(true);
    this.U = new THREE.Vector3(0, 1, 0);
    this.F = dir.clone().setY(0).normalize();
    this.L = new THREE.Vector3().crossVectors(this.U, this.F).normalize();
    this._q = new THREE.Quaternion(); this._p = new THREE.Quaternion(); this._d = new THREE.Quaternion();
  }
  /** spec: {Bone: [pitch, yaw, roll]} in degrees about the character's left / up / forward axes */
  apply(spec) {
    const D = THREE.MathUtils.degToRad;
    for (const k of this.order) {
      const b = this.bones[k]; const a = spec[k];
      if (!a) { b.quaternion.copy(this.rest[k]); continue; }
      this._d.identity();
      const qx = new THREE.Quaternion().setFromAxisAngle(this.L, D(a[0]));
      const qy = new THREE.Quaternion().setFromAxisAngle(this.U, D(a[1]));
      const qz = new THREE.Quaternion().setFromAxisAngle(this.F, D(a[2]));
      this._d.multiply(qy).multiply(qx).multiply(qz);
      b.parent.updateWorldMatrix(true, false);
      b.parent.getWorldQuaternion(this._p);
      // newLocal = P⁻¹ · D · P · rest   → rotate the bone about the world-space character axes
      b.quaternion.copy(this._p).invert().multiply(this._d).multiply(this._p).multiply(this.rest[k]);
      b.updateMatrixWorld(true);
    }
  }
}
const garouIdle = new ProceduralIdle(garouC.bones, garouC.wrap, new THREE.Vector3(-Math.cos(TURN_TO_CAM), 0, Math.sin(TURN_TO_CAM)));

// A relaxed, ready stance. (pitch about LEFT axis: + leans/raises forward at the top, swings hanging limbs backward;
// yaw about UP: + turns left; roll about FORWARD: + lifts the character's left side)
const GAROU_POSE = {
  Hips:         [0, 0, 0],
  Spine:        [2.5, 0, 0], Spine1: [2.5, 0, 0], Spine2: [2.0, 0, 0],
  Neck:         [-2.0, 0, 0], Head: [-1.5, 0, 0],
  LeftShoulder: [0, 0, 0],   RightShoulder: [0, 0, 0],
  LeftArm:      [-14, 0, -8], RightArm: [-14, 0, 8],
  LeftForeArm:  [-30, 0, 0],  RightForeArm: [-30, 0, 0],
  LeftHand:     [-6, 0, 0],   RightHand: [-6, 0, 0],
};
function garouSpec(t) {
  const breath = Math.sin(t * 1.55);                     // ~4 s breathing cycle
  const breath2 = Math.sin(t * 1.55 - 0.7);
  const sway = Math.sin(t * 0.62);
  const sway2 = Math.sin(t * 0.62 - 0.9);
  const hd = Math.sin(t * 0.43 + 1.0), hd2 = Math.sin(t * 0.71 + 0.3);
  const arm = Math.sin(t * 0.9);
  const s = JSON.parse(JSON.stringify(GAROU_POSE));
  const add = (k, p, y, r) => { s[k][0] += p; s[k][1] += y; s[k][2] += r; };
  add('Hips', 0.35 * breath, 0.8 * sway, 0.7 * sway);
  add('Spine', -0.9 * breath, -0.6 * sway2, -0.5 * sway);
  add('Spine1', -1.0 * breath2, -0.5 * sway2, -0.3 * sway);
  add('Spine2', -1.2 * breath2, 0, 0);
  add('Neck', 0.5 * breath2 + 0.8 * hd2, 1.8 * hd, 0.4 * hd);
  add('Head', 0.6 * hd2, 1.6 * hd, 0.5 * hd2);
  add('LeftShoulder', 0, 0, 0.9 * breath2); add('RightShoulder', 0, 0, -0.9 * breath2);
  add('LeftArm', 0.9 * arm - 0.5 * breath, 0, 0.6 * breath); add('RightArm', -0.9 * arm - 0.5 * breath, 0, -0.6 * breath);
  add('LeftForeArm', -0.8 * arm, 0, 0); add('RightForeArm', 0.8 * arm, 0, 0);
  return s;
}
garouIdle.apply(garouSpec(0));
{
  const box = preciseBox(garou);
  groundFeet(garouC, () => box.min.y);
}

/* ──────────────────────────────────────────────────────────────
   ENVIRONMENT – the lava crater itself becomes the reflection probe
   ────────────────────────────────────────────────────────────── */
gokuC.wrap.visible = false; garouC.wrap.visible = false;
{
  // temporary soft-box cards so the characters pick up crisp studio-style speculars
  const cards = new THREE.Group();
  const card = (w, h, color, intensity, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide, fog: false }));
    m.position.set(...pos); m.lookAt(0, 1.2, 0); cards.add(m);
  };
  card(10, 5, 0xbfd4ff, 5.0, [-9, 9, 8]);      // cool key strip
  card(8, 4, 0xff7a38, 7.0, [10, 4, -9]);      // warm back kicker
  card(8, 4, 0x58b8ff, 5.0, [-10, 5, -9]);     // cyan back kicker
  card(12, 3, 0xffe2c0, 1.6, [0, 6, 12]);      // front fill
  scene.add(cards);
  const cubeRT = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.1, 200, cubeRT);
  cubeCam.position.set(0, 1.4, 0);
  scene.add(cubeCam);
  timeU.value = 1.0;
  cubeCam.update(renderer, scene);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromCubemap(cubeRT.texture).texture;
  scene.environmentIntensity = 0.45;                       // arena materials
  const envTex = scene.environment;
  const bind = (root, f) => root.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.envMap = envTex; m.envMapIntensity = f(m); m.needsUpdate = true; }); });
  bind(goku, () => 0.38);
  bind(garou, m => m.userData.outline ? 0.25 : 0.95);
  scene.remove(cards, cubeCam);
  cards.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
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
key.shadow.mapSize.set(4096, 4096);
Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 2, far: 30 });
key.shadow.bias = -0.00025; key.shadow.normalBias = 0.025; key.shadow.radius = 3;
scene.add(key, key.target);

const rimWarm = new THREE.DirectionalLight(0xff7a30, 1.5); rimWarm.position.set(9, 4.5, -8); scene.add(rimWarm);
const rimCool = new THREE.DirectionalLight(0x5db8ff, 1.4); rimCool.position.set(-9, 5.5, -8); scene.add(rimCool);
const fill = new THREE.DirectionalLight(0xffd7ac, 0.28);   fill.position.set(2, 2.5, 11); scene.add(fill);
const hemi = new THREE.HemisphereLight(0x4a4f9a, 0xff6428, 0.18); scene.add(hemi);

// lava glow from below – clustered around the platform, gently flickering
const LAVA_I = 16;
const lavaLights = [];
const lavaSpots = [[-3.0, -1.4, 2.6], [3.2, -1.4, 2.4], [-3.2, -1.4, -2.4], [2.8, -1.4, -2.8], [0, -1.8, 4.2], [0, -1.8, -4.2]];
lavaSpots.forEach((p, i) => {
  const l = new THREE.PointLight(0xff5a1a, LAVA_I, 14, 1.8); l.position.set(...p); l.userData.seed = i * 1.7; scene.add(l); lavaLights.push(l);
});
// subtle top light on each fighter so faces/hair read cleanly
function spot(color, I, x) { const s = new THREE.SpotLight(color, I, 14, THREE.MathUtils.degToRad(26), 0.9, 1.4); s.position.set(x * 0.7, 6.5, 3.2); s.target.position.set(x, 1.1, 0); scene.add(s, s.target); return s; }
spot(0xfff0dc, 9, -FIGHT_HALF_GAP); spot(0xcfe0ff, 9, FIGHT_HALF_GAP);

/* ──────────────────────────────────────────────────────────────
   EMBERS (atmosphere)
   ────────────────────────────────────────────────────────────── */
const EMBERS = 1300;
let _seed = 1337; const rand = () => (_seed = (_seed * 1664525 + 1013904223) >>> 0) / 4294967296;   // deterministic scatter
const embers = (() => {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(EMBERS * 3), rnd = new Float32Array(EMBERS * 4);
  for (let i = 0; i < EMBERS; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 17;
    pos.set([Math.cos(a) * r, rand() * 12 - 3, Math.sin(a) * r], i * 3);
    rnd.set([rand(), rand(), rand(), rand()], i * 4);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: timeU, uPx: { value: PR * window.innerHeight } },
    vertexShader: `
      attribute vec4 aRnd; uniform float uTime, uPx; varying float vA; varying float vH;
      void main(){
        float H = 13.0;
        float sp = 0.35 + aRnd.x*0.9;
        vec3 p = position;
        p.y = mod(p.y + 3.0 + uTime*sp, H) - 3.0;
        float life = (p.y + 3.0)/H;
        p.x += sin(uTime*0.6*aRnd.y + aRnd.z*40.0)*(0.5+life*1.6) + life*1.2;
        p.z += cos(uTime*0.5*aRnd.w + aRnd.x*30.0)*(0.5+life*1.6);
        vec4 mv = modelViewMatrix*vec4(p,1.0);
        gl_Position = projectionMatrix*mv;
        float sz = 0.022 + aRnd.w*0.06;
        float ps = clamp(sz * uPx * 0.9 / -mv.z, 1.0, 12.0);
        gl_PointSize = ps;
        float tw = 0.55 + 0.45*sin(uTime*(3.0+aRnd.y*5.0)+aRnd.z*60.0);
        vA = smoothstep(0.0,0.12,life)*smoothstep(1.0,0.55,life)*tw * (ps > 8.0 ? 0.55 : 1.0);
        vH = aRnd.z;
      }`,
    fragmentShader: `
      varying float vA; varying float vH;
      void main(){
        vec2 c = gl_PointCoord-0.5; float d = length(c)*2.0;
        float a = smoothstep(1.0,0.0,d); a*=a;
        vec3 col = mix(vec3(1.0,0.28,0.05), vec3(1.0,0.75,0.28), vH) * 5.0;
        gl_FragColor = vec4(col, a*vA);
      }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts); return pts;
})();

/* low lava haze drifting over the crater floor */
const haze = new THREE.Mesh(new THREE.CircleGeometry(22, 64), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  uniforms: { uTime: timeU },
  vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    varying vec2 vP; uniform float uTime;
    float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
    void main(){
      vec2 p = vP*0.13;
      float d = fbm(p + vec2(uTime*0.020,-uTime*0.015)) * fbm(p*1.7 - vec2(uTime*0.012, uTime*0.02) + 7.0);
      float r = length(vP)/22.0;
      float a = smoothstep(0.10, 0.60, d*2.4) * smoothstep(1.0, 0.30, r) * 0.34;
      vec3 col = mix(vec3(0.50,0.13,0.06), vec3(1.0,0.50,0.22), smoothstep(0.1,0.6,d*2.0));
      gl_FragColor = vec4(col*1.15, a);
    }`,
}));
haze.rotation.x = -Math.PI / 2; haze.position.y = -1.0; haze.renderOrder = 5; scene.add(haze);

/* ──────────────────────────────────────────────────────────────
   POST-PROCESSING
   ────────────────────────────────────────────────────────────── */
const W = () => window.innerWidth, H = () => window.innerHeight;
const rt = new THREE.WebGLRenderTarget(W() * PR, H() * PR, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(PR);
composer.setSize(W(), H());
composer.addPass(new RenderPass(scene, camera));

const gtao = new GTAOPass(scene, camera, W() * PR, H() * PR);
gtao.output = GTAOPass.OUTPUT.Default;
gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: 16 });
gtao.blendIntensity = 0.9;
composer.addPass(gtao);
const bokeh = new BokehPass(scene, camera, { focus: 7.2, aperture: 0.00013, maxblur: 0.016 });
composer.addPass(bokeh);
// particles and haze are pure atmosphere – keep them out of the AO normal pass and the DoF depth pass
for (const pass of [gtao, bokeh]) { const r = pass.render.bind(pass); pass.render = (...a) => { embers.visible = false; haze.visible = false; r(...a); embers.visible = true; haze.visible = true; }; }

const bloom = new UnrealBloomPass(new THREE.Vector2(W(), H()), 0.9, 0.85, 1.08);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: timeU, uRes: { value: new THREE.Vector2(W() * PR, H() * PR) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
    float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
    void main(){
      vec2 uv = vUv; vec2 d = uv - 0.5; float r2 = dot(d,d);
      vec2 off = d * r2 * 0.010;                                   // faint lens fringing toward the edges
      vec3 c = vec3( texture2D(tDiffuse, uv+off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv-off).b );
      // split-tone: cool violet-teal shadows, warm highlights
      float l = luma(c);
      c *= mix(vec3(0.90,0.96,1.10), vec3(1.07,1.00,0.92), smoothstep(0.12,0.72,l));
      c = mix(c, c*c*(3.0-2.0*c), 0.30);                           // gentle S-curve
      c = mix(vec3(luma(c)), c, 1.10);                              // saturation
      // vignette
      float v = smoothstep(0.95, 0.28, length(d * vec2(1.0, 0.92) * 1.25));
      c *= mix(0.58, 1.0, v);
      // fine grain
      float n = fract(sin(dot(uv*uRes + fract(uTime)*91.7, vec2(12.9898,78.233))) * 43758.5453);
      c += (n - 0.5) * 0.016;
      gl_FragColor = vec4(c, 1.0);
    }`,
};
composer.addPass(new ShaderPass(GradeShader));
composer.addPass(new SMAAPass(W() * PR, H() * PR));

/* ──────────────────────────────────────────────────────────────
   CAMERA – 3/4 fighting-game framing with a very slow cinematic drift
   ────────────────────────────────────────────────────────────── */
const D2R = Math.PI / 180;
const lookAt = new THREE.Vector3(0.0, 1.05, 0);
const camBase = { az: D2R * (Q.has('az') ? +Q.get('az') : 8), el: D2R * (Q.has('el') ? +Q.get('el') : 2.2) };
const camDist = 5.9;
const _tgt = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30 };

/** Versus framing: both fighters, 3/4 view, with a very slow drift. */
function versusShot(t) {
  const aspect = W() / H();
  const halfW = 1.95;
  let fov = 30, dist = camDist;
  const needV = 2 * Math.atan((halfW / dist) / aspect) / D2R;
  if (needV > fov) {                                   // narrow screens: widen the lens first, then back off (never past the rim)
    fov = Math.min(needV, 66);
    dist = Math.min(Math.max(dist, halfW / (Math.tan(fov * D2R / 2) * aspect)), 6.2);
  }
  const sw = SHOT ? 0 : 1;
  const az = camBase.az + sw * D2R * 3.2 * Math.sin(t * 0.11);
  const el = camBase.el + sw * D2R * 0.9 * Math.sin(t * 0.17 + 1.0);
  _tgt.pos.set(Math.sin(az) * Math.cos(el) * dist, lookAt.y + Math.sin(el) * dist + 0.25, Math.cos(az) * Math.cos(el) * dist);
  _tgt.look.copy(lookAt); _tgt.look.x += sw * 0.06 * Math.sin(t * 0.13); _tgt.look.y += sw * 0.03 * Math.sin(t * 0.21);
  _tgt.fov = fov; return _tgt;
}
/** Character-select portrait: waist-up, from the fighter's front-right, centred between the UI panels. */
const SEL_SHOT = { goku: { lookY: 1.18, off: [1.9, 2.3], fov: 30 }, garou: { lookY: 1.28, off: [2.1, 2.6], fov: 30 } };
function selectShot(id, t) {
  const c = id === 'goku' ? gokuC : garouC, cfg = SEL_SHOT[id];
  const hips = new THREE.Vector3(); c.bones.Hips.getWorldPosition(hips);
  const fwd = hips.x < 0 ? 1 : -1;                      // fighters face the centre of the platform
  const narrow = W() / H() < 1.2, sw = SHOT ? 0 : 1;
  const k = narrow ? 1.35 : 1;
  const look = new THREE.Vector3(hips.x + fwd * 0.03, cfg.lookY, 0);
  const sway = sw * Math.sin(t * 0.25) * 0.14;
  _tgt.pos.set(look.x + fwd * cfg.off[0] * k + sway, look.y + 0.14, cfg.off[1] * k);
  _tgt.look.copy(look); _tgt.fov = narrow ? cfg.fov + 8 : cfg.fov; return _tgt;
}
const camState = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30, snap: 'intro', dof: 1 };
function updateCamera(t, dt) {
  const tg = game.stage === 'select' ? selectShot(game.hover, t) : versusShot(t);
  if (camState.snap) {
    camState.pos.copy(tg.pos); camState.look.copy(tg.look); camState.fov = tg.fov;
    if (camState.snap === 'intro' && !SHOT) { camState.pos.add(new THREE.Vector3(0.7, 0.35, 1.9)); camState.fov += 6; }   // slow push-in on first reveal
    camState.snap = false;
  } else {
    const k = SHOT ? 1 : 1 - Math.exp(-dt * 3.4);
    camState.pos.lerp(tg.pos, k); camState.look.lerp(tg.look, k); camState.fov += (tg.fov - camState.fov) * k;
  }
  const dofT = game.stage === 'select' ? 1 : 0;
  camState.dof = camState.snap === false && !SHOT ? camState.dof + (dofT - camState.dof) * (1 - Math.exp(-dt * 3)) : dofT;
  bokeh.uniforms.aperture.value = 0.00013 + 0.00042 * camState.dof; bokeh.uniforms.maxblur.value = 0.016 + 0.008 * camState.dof;
  camera.aspect = W() / H(); camera.fov = camState.fov; camera.updateProjectionMatrix();
  camera.position.copy(camState.pos); camera.lookAt(camState.look);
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

/** Puts P1's fighter on the left of the platform (swaps the two if needed), keeping scale, grounding and facing. */
function arrangeSides(p1Id) {
  const hipsX = c => { const v = new THREE.Vector3(); c.bones.Hips.getWorldPosition(v); return v; };
  for (const id of ['goku', 'garou']) {
    const c = fighters[id], h = hipsX(c);
    const wantLeft = id === p1Id, isLeft = h.x < 0;
    if (wantLeft === isLeft) continue;
    const oldGround = platformHeightAt(h.x, h.z);
    c.wrap.rotation.y += wantLeft ? Math.PI - 2 * TURN_TO_CAM : -Math.PI + 2 * TURN_TO_CAM;
    c.wrap.updateMatrixWorld(true);
    const h2 = hipsX(c);
    c.wrap.position.x += (wantLeft ? -FIGHT_HALF_GAP : FIGHT_HALF_GAP) - h2.x;
    c.wrap.position.z += -h2.z;
    c.wrap.updateMatrixWorld(true);
    const h3 = hipsX(c);
    c.wrap.position.y += platformHeightAt(h3.x, h3.z) - oldGround;
    c.wrap.updateMatrixWorld(true);
    if (id === 'garou') {                              // Garou's procedural pose is expressed in his own facing frame
      const f = facingOf(c.bones); garouIdle.F.copy(f); garouIdle.L.crossVectors(garouIdle.U, f).normalize();
    }
  }
}

/** Renders a head-and-shoulders thumbnail of each model on a neutral backdrop (used for roster tiles). */
function makePortraits() {
  const out = {};
  const prevBg = scene.background, prevFog = scene.fog;
  const prevPR = renderer.getPixelRatio(), prevSize = renderer.getSize(new THREE.Vector2());
  arenaRoot.visible = false; haze.visible = false; embers.visible = false;
  scene.fog = null; scene.background = new THREE.Color(0x163341);
  renderer.setPixelRatio(1); renderer.setSize(240, 300, false);
  const cam = new THREE.PerspectiveCamera(22, 240 / 300, 0.05, 40);
  for (const id of ['goku', 'garou']) {
    for (const k in fighters) fighters[k].wrap.visible = k === id;
    const c = fighters[id];
    const head = new THREE.Vector3(); c.bones.Head.getWorldPosition(head);
    head.y += id === 'garou' ? 0.12 : 0.1;
    const f = facingOf(c.bones);
    const dir = f.clone().multiplyScalar(0.45).add(new THREE.Vector3(0, 0.1, 0.9)).normalize();
    cam.position.copy(head).addScaledVector(dir, 2.35);
    cam.lookAt(head.x, head.y - (id === 'garou' ? 0.06 : 0.03), head.z);
    renderer.render(scene, cam);
    out[id] = renderer.domElement.toDataURL('image/jpeg', 0.92);
  }
  for (const k in fighters) fighters[k].wrap.visible = true;
  arenaRoot.visible = true; haze.visible = true; embers.visible = true;
  scene.fog = prevFog; scene.background = prevBg;
  renderer.setPixelRatio(prevPR); renderer.setSize(prevSize.x, prevSize.y, false);
  return out;
}
update(1.0, 0);
const portraits = makePortraits();
if (SHOT || Q.has('debug')) window.__portraits = portraits;
const ui = createUI({ portraits });
ui.setHover(game.hover, true);
const otherOf = id => id === 'goku' ? 'garou' : 'goku';

ui.onHover = id => { game.hover = id; };
ui.onConfirm = id => {
  if (game.player === 1) {
    game.p1 = id; game.player = 2; game.hover = otherOf(id);
    ui.setPlayer(2, id); ui.setHover(game.hover);
  } else {
    game.p2 = id;
    ui.wipe(() => {
      arrangeSides(game.p1);
      ui.showVersus(game.p1, game.p2); ui.mode('versus');
      game.stage = 'versus'; camState.snap = 'versus';
    });
  }
};
ui.onBack = () => {
  if (game.player === 2) { const was = game.p1; game.p1 = null; game.player = 1; ui.setPlayer(1, null); ui.setHover(was); game.hover = was; }
};
ui.onVersusBack = () => {
  ui.wipe(() => { ui.mode('select'); game.stage = 'select'; game.player = 2; game.p2 = null; game.hover = otherOf(game.p1); ui.setPlayer(2, game.p1); ui.setHover(game.hover, true); camState.snap = 'select'; });
};
ui.setPlayer(1, null);
if (game.stage === 'versus') { arrangeSides('goku'); ui.showVersus('goku', 'garou'); ui.mode('versus'); }
ui.show();

const clock = new THREE.Clock();
let revealT = 0, ready = false;
function update(t, dt) {
  timeU.value = t;
  gokuMixer.setTime(t);
  garouIdle.apply(garouSpec(t));
  goku.updateMatrixWorld(true); garou.updateMatrixWorld(true);
  lavaLights.forEach(l => { const s = l.userData.seed; l.intensity = LAVA_I * (1 + 0.18 * Math.sin(t * 1.3 + s) + 0.10 * Math.sin(t * 3.1 + s * 2.3) + 0.05 * Math.sin(t * 7.7 + s * 5.1)); });
}
let curPR = PR, acc = 0, nAcc = 0, adaptCooldown = 0;
function adapt(rawDt) {
  if (SHOT || !ready || revealT < 1) return;
  acc += rawDt; nAcc++; adaptCooldown -= rawDt;
  if (nAcc >= 90) {
    const avg = acc / nAcc; acc = 0; nAcc = 0;
    if (avg > 1 / 40 && curPR > 1 && adaptCooldown <= 0) {
      curPR = Math.max(1, curPR - 0.5); adaptCooldown = 3;
      renderer.setPixelRatio(curPR); composer.setPixelRatio(curPR); onResize();
    }
  }
}
function frame() {
  const rawDt = clock.getDelta(); adapt(rawDt);
  const dt = Math.min(rawDt, 0.05);
  const t = SHOT ? SHOT_T : clock.elapsedTime;
  revealT = SHOT ? 1 : Math.min(1, revealT + dt / 3.2);
  const e = 1 - Math.pow(1 - revealT, 3);
  update(t, dt);
  updateCamera(t, dt);
  if (window.__freeCam) { const v = window.__freeCam; camera.position.set(v[0], v[1], v[2]); camera.lookAt(v[3], v[4], v[5]); if (v[6]) { camera.fov = v[6]; camera.updateProjectionMatrix(); } }
  composer.render();
  if (!ready) { ready = true; veil.classList.add('gone'); window.__frames = 0; }
  window.__frames++;
  if (SHOT && window.__frames >= 3) { document.title = 'done'; return; }
  requestAnimationFrame(frame);
}
function onResize() {
  renderer.setSize(W(), H(), false);
  composer.setPixelRatio(curPR); composer.setSize(W(), H());
  gtao.setSize(W() * curPR, H() * curPR); bokeh.setSize(W() * curPR, H() * curPR);
  GradeShader.uniforms.uRes.value.set(W() * curPR, H() * curPR);
  embers.material.uniforms.uPx.value = curPR * H();
}
window.addEventListener('resize', onResize);
embers.material.uniforms.uPx.value = PR * H();
if (SHOT || Q.has('debug')) window.__render = () => { composer.render(); };
if (SHOT || Q.has('debug')) window.__debug = { garouIdle2: garouIdle, THREE, gokuMixer, gokuDur, garouSpec, garouIdle, key, composer, renderer, scene, camera, goku: gokuC, garou: garouC, arenaMeshes, garouMats, platformHeightAt };
frame();
