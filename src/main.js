/*  ARENA SHOWDOWN – premium presentation of the supplied arena + two fighters.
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
import { movementInput, cosmicTrail } from './movement.js';
import { createFight } from './combat.js';
import { createHUD } from './hud.js';
import { createEffects } from './effects.js';
import { poseFighter, restorePose } from './poses.js';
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
const PR = Math.min(window.devicePixelRatio || 1, Q.has('dpr') ? +Q.get('dpr') : touchDevice ? 1.5 : 2);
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
    this.order = ['Hips', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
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
const rt = new THREE.WebGLRenderTarget(W() * PR, H() * PR, { type: THREE.HalfFloatType, samples: touchDevice ? 0 : 4 });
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
for (const pass of [gtao, bokeh]) { const r = pass.render.bind(pass); pass.render = (...a) => { embers.visible = false; haze.visible = false; fx.group.visible = false; r(...a); fx.group.visible = true; embers.visible = true; haze.visible = true; }; }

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
   CAMERA – opponent lock and roster portraits
   ────────────────────────────────────────────────────────────── */
const D2R = Math.PI / 180;
const _tgt = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30 };
function versusShot() {
  const pos = fighters[game.p1].pivot.position;
  const other = fighters[game.p2].pivot.position;
  const gap = Math.hypot(pos.x-other.x,pos.z-other.z);
  const high = fight.hero.action?.name === 'bomb' || fight.hero.action?.name === 'gate';
  const narrow = Math.min(1, W() / H());
  const offset = (2.32 + 1.2 * Math.max(0, 2 - gap)) * narrow;
  _tgt.pos.copy(pos).addScaledVector(forward, -4.15 - gap * .12).addScaledVector(right, offset);
  _tgt.pos.y = 2.06;
  _tgt.look.copy(pos).addScaledVector(forward, gap * .45);
  _tgt.look.y = high ? 1.28 : .78;
  _tgt.fov = (high ? 59 : 48) + (1 - narrow) * 22;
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
  const narrow = W() / H() < 1.2, sw = SHOT ? 0 : 1;
  const k = narrow ? 1.35 : 1;
  const look = new THREE.Vector3(hips.x + fwd * 0.03, cfg.lookY, 0);
  const sway = sw * Math.sin(t * 0.25) * 0.14;
  _tgt.pos.set(look.x + fwd * cfg.off[0] * k + sway, look.y + 0.14, cfg.off[1] * k);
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
    const k = SHOT ? 1 : 1 - Math.exp(-dt * (game.stage === 'select' ? 3.4 : 12));
    camState.pos.lerp(tg.pos, k); camState.look.lerp(tg.look, k); camState.fov += (tg.fov - camState.fov) * k;
  }
  const dofT = game.stage === 'select' ? 1 : 0;
  camState.dof = camState.snap === false && !SHOT ? camState.dof + (dofT - camState.dof) * (1 - Math.exp(-dt * 3)) : dofT;
  bokeh.uniforms.aperture.value = 0.00055 * camState.dof; bokeh.uniforms.maxblur.value = 0.016 + 0.008 * camState.dof;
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
    const dir = id === 'goku' ? f.applyAxisAngle(new THREE.Vector3(0, 1, 0), -guardTurn) : f.clone().multiplyScalar(0.45).add(new THREE.Vector3(0, 0.1, 0.9)).normalize();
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
gokuMixer.setTime(1);
garouIdle.apply(garouSpec(1));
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
  fighter.home = pivot.position.clone();
  fighter.floor = platformHeightAt(pivot.position.x, 0);
  fighter.yaw = sign * (Math.PI / 2 - TURN_TO_CAM);
}
const fx = createEffects(scene);
const hud = createHUD(() => ui.onVersusBack(), enterArena);
let fight;
const input = movementInput(document.querySelector('#stick'), () => game.stage === 'versus');
const stick = new THREE.Vector2(), velocity = new THREE.Vector2();
const forward = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

const trail = cosmicTrail(scene);
let phase = 0, blend = 0;

function resetPositions() {
  input.reset();
  velocity.set(0, 0);
  phase = blend = 0;
  fx.reset();
  trail(null);
  for (const c of Object.values(fighters)) {
    c.pivot.position.copy(c.home);
    c.pivot.rotation.y = 0;
  }
  garouIdle.F.set(Math.sin(garouC.yaw), 0, Math.cos(garouC.yaw));
  garouIdle.L.crossVectors(up, garouIdle.F);
}

function move(dt) {
  const player = fighters[game.p1], opponent = fighters[game.p2];
  const pos = player.pivot.position, target = opponent.pivot.position;
  pos.y = target.y = 0;

  forward.subVectors(target, pos).setY(0).normalize();
  right.crossVectors(forward, up);
  const {hero,cpu} = fight;
  if (hero.action || hero.stun || fight.over) velocity.set(0,0);
  else velocity.lerp(input.read(stick).multiplyScalar(hero.guard ? .38 : 1), 1 - Math.exp(-15 * dt));
  const step = dt * (player === gokuC ? 2.1 : 2.8);
  pos.setY(0).addScaledVector(forward, velocity.y * step).addScaledVector(right, velocity.x * step);
  fight.tick(dt);
  if (fight.warp) camState.snap = 'warp';
  const speed = hero.action || hero.stun ? 0 : velocity.length();
  const distance = step * speed;
  phase += distance * 4.6;
  blend += (speed - blend) * (1 - Math.exp(-18 * dt));
  forward.subVectors(target, pos).setY(0).normalize();
  right.crossVectors(forward, up);
  const yaw = Math.atan2(forward.x, forward.z);
  player.pivot.rotation.y = yaw - player.yaw;
  opponent.pivot.rotation.y = yaw + Math.PI - opponent.yaw;
  garouIdle.F.copy(forward).multiplyScalar(player === garouC ? 1 : -1);
  garouIdle.L.crossVectors(up, garouIdle.F);
  pos.y = platformHeightAt(pos.x, pos.z) - player.floor;
  target.y = platformHeightAt(target.x, target.z) - opponent.floor;
  if (cpu.id === 'garou' && cpu.speed && !cpu.stun && !fight.over) target.y += .18;
  if (opponent === garouC) trail(target, fight.over ? 0 : cpu.speed / 1.85, dt);
  if (player === garouC) {
    pos.y += blend * (.24 + .035 * Math.sin(timeU.value * 3));
    trail(pos, speed, dt);
  } else {
    pos.y += blend * (.025 * Math.cos(2 * phase) - .025);
  }
}

// Restore the baked pose before the mixer evaluates the next frame, including
// tracks whose values are constant and therefore skipped by Three's mixer.
const strideBones = ['LeftUpLeg','RightUpLeg','LeftLeg','RightLeg','LeftArm','RightArm','Spine'];
const savedPose = strideBones.map(() => new THREE.Quaternion());
let walking = false;
function animate(t) {
  if (walking) strideBones.forEach((k, i) => gokuC.bones[k].quaternion.copy(savedPose[i]));
  gokuMixer.setTime(t);
  const pose = garouSpec(t);
  walking = blend > .001 && game.p1 === 'goku';
  if (walking) {
    strideBones.forEach((k, i) => savedPose[i].copy(gokuC.bones[k].quaternion));
    const stride = Math.sin(phase) * blend;
    const axis = right.clone().negate();
    const swing = new THREE.Quaternion(), parent = new THREE.Quaternion();
    function rotate(key, degrees, direction = axis) {
      const bone = gokuC.bones[key];
      bone.parent.getWorldQuaternion(parent);
      swing.setFromAxisAngle(direction, degrees * D2R);
      bone.quaternion.premultiply(parent.clone().invert().multiply(swing).multiply(parent));
    }
    rotate('Spine', 5 * stride, up);
    for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
      const lift = Math.max(0, sign * Math.cos(phase)) * blend;
      rotate(side + 'UpLeg', -sign * stride * velocity.y * 24 - 10 * lift);
      rotate(side + 'UpLeg', -sign * stride * velocity.x * 20, forward);
      rotate(side + 'Leg', 23 * lift);
      rotate(side + 'Arm', sign * stride * 17);
    }
  } else if (blend > .001) {
    pose.Spine[0] += 8 * blend;
    for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
      const float = sign * Math.sin(t * 2.6);
      pose[side + 'Arm'][0] += (26 + float * 5) * blend;
      pose[side + 'Arm'][2] += sign * 17 * blend;
      pose[side + 'ForeArm'][0] += 17 * blend;
      pose[side + 'UpLeg'] = [(6 + sign * 7 + float * 3) * blend, 0, 0];
      pose[side + 'Leg'] = [12 * blend, 0, 0];
    }
  }
  garouIdle.apply(pose);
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
function enterArena() {
  resetPositions();
  platform.geometry.setIndex(clearFloor);
  fight = createFight(game.p1, game.p2, fighters[game.p1].pivot.position, fighters[game.p2].pivot.position, fx.emit);
  ui.showVersus(game.p1, game.p2);
  hud.reset(fight);
  bokeh.enabled = false;
  gtao.enabled = !touchDevice;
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
  restorePose();
  timeU.value = t;
  if (game.stage === 'versus') move(dt);
  animate(t);
  if (fight) {
    const {hero,cpu} = fight;
    poseFighter(fighters[game.p1],hero,cpu,false);
    poseFighter(fighters[game.p2],cpu,hero,true);
    fx.frame(dt,hero,cpu,fighters[game.p1]);
    hud.draw();
  }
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
  const dt = Math.min(rawDt, 0.1);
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
if (SHOT || Q.has('debug')) window.__debug = { get fight(){return fight;}, update, updateCamera, enterArena, game, garouIdle2: garouIdle, THREE, gokuMixer, gokuDur, garouSpec, garouIdle, key, composer, renderer, scene, camera, goku: gokuC, garou: garouC, arenaMeshes, garouMats, platformHeightAt };
frame();
