import {bodyMotion,resetSmear,finishSwing} from './motion.js';
import {resetPointers} from './pointers.js';
import {baseHunter,hunterModel,hunterVisuals,hunterShot} from './hunterRig.js';
import {createStage,directIntro} from './stage.js';
import {prepareIdol,createPerformer} from './mikuRig.js';
import {createMusic} from './music.js';
/*  ARENA SHOWDOWN – premium presentation of the supplied arena + two fighters (idle only).
    Rendering: PBR + lava-baked IBL, PCF shadows, GTAO, depth of field, bloom, split-tone grade, SMAA.
    QA URL flags (invisible to normal use):  ?shot  deterministic frame · ?t=sec · ?cam=x,y,z,tx,ty,tz[,fov] · ?dpr=n · ?debug  */
import { Retargeter } from './retarget.js';
import { createFX } from './fx.js';
import { createHud } from './hud.js';
import { createCombat } from './combat.js';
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
const ARENA_SCALE = 63;                              // arena is authored ~1.25 units wide; scale to human size
const AS = ARENA_SCALE / 24;                          // growth relative to the first (cramped) layout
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
const mobile = matchMedia("(any-pointer: coarse)").matches;
const PR = Math.min(window.devicePixelRatio || 1,2,Q.has('dpr') ? +Q.get('dpr') : 2);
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
scene.fog = new THREE.FogExp2(0x1d0e1c, 0.028);

const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 450);

/* ──────────────────────────────────────────────────────────────
   LOADING
   ────────────────────────────────────────────────────────────── */
const manager = new THREE.LoadingManager();
const progress = {};
const setProgress = (k, f) => { progress[k] = f; const v = Object.values(progress); barFill.style.width = (100 * v.reduce((a, b) => a + b, 0) / 7) + '%'; };
const loader = new GLTFLoader(manager);
const load = (key, url) => {
  const tag=document.getElementById('model-'+url.split('/').pop());
  if(tag){
    const data=tag.textContent;tag.remove();
    let bytes;
    if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(data);
    else{
      bytes=new Uint8Array(data.length/4*3-(data.endsWith('==')?2:data.endsWith('=')?1:0));
      for(let i=0,k=0;i<data.length;i+=65536){
        const block=atob(data.slice(i,i+65536));
        for(let j=0;j<block.length;j++)bytes[k++]=block.charCodeAt(j);
      }
    }
    return loader.parseAsync(bytes.buffer,'').then(g=>{setProgress(key,1);return g;});
  }
  if (window.__ASSETS_B64) {                          // hosted preview serves the models as base64 text
    return fetch(url + '.txt').then(r => r.text()).then(t => {
      const bin = atob(t), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return loader.parseAsync(u.buffer, './assets/');
    }).then(g => { setProgress(key, 1); return g; });
  }
  return new Promise((res, rej) => loader.load(url, g => { setProgress(key, 1); res(g); }, e => e.total && setProgress(key, e.loaded / e.total), rej));
};

const loadJSON = async url => {
  const tag=document.getElementById('animation-data');
  if(tag){tag.remove();return JSON.parse(tag.textContent);}
  const response=await fetch(window.__ASSETS_B64?url+'.txt':url);
  return response.json();
};
const [animData, arenaGLTF, gokuGLTF, idolGLTF, staffGLTF, garouGLTF, gonGLTF, baseGLTF] = await Promise.all([
  loadJSON('./assets/anims.json'),
  load('arena', './assets/arena.glb'),
  load('goku', './assets/goku.glb'),
  load('miku','./assets/miku.glb'),
  load('staff','./assets/encore-staff.glb'),
  load('garou', './assets/garou.glb'),
  load('gon','./assets/gon.glb'),
  load('gonBase','./assets/gon-base.glb'),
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
  if(model===idolGLTF.scene || model===gonGLTF.scene || model===baseGLTF.scene)model.traverse(n=>{if(n.isBone)bones[n.name]=n;});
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
const gokuBind = {}; goku.traverse(o => { if (o.isBone) gokuBind[o.uuid] = o.quaternion.clone(); });   // true bind (T-pose) before the idle clip runs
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

const POSE_BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand',
  'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'];
class ProceduralIdle {
  /** Drives bones with rotations expressed about the character's own left / up / forward axes (world space). */
  constructor(bones, dir, restOf) {
    this.bones = bones;
    this.order = POSE_BONES.filter(k => bones[k]);
    this.rest = {}; this.order.forEach(k => this.rest[k] = restOf ? restOf(bones[k]).clone() : bones[k].quaternion.clone());
    this.U = new THREE.Vector3(0, 1, 0);
    this.F = new THREE.Vector3(); this.L = new THREE.Vector3();
    this.setFacing(Math.atan2(dir.x, dir.z));
    this._p = new THREE.Quaternion(); this._d = new THREE.Quaternion(); this._cur = new THREE.Quaternion();
    this._qx = new THREE.Quaternion(); this._qy = new THREE.Quaternion(); this._qz = new THREE.Quaternion();
  }
  setFacing(yaw) { this.F.set(Math.sin(yaw), 0, Math.cos(yaw)); this.L.crossVectors(this.U, this.F).normalize(); }
  /** spec: {Bone: [pitch, yaw, roll]} degrees. weight<1 blends from whatever pose the bone currently has (e.g. a clip). */
  apply(spec, weight = 1, keepMissing = false) {
    const D = THREE.MathUtils.degToRad;
    for (const k of this.order) {
      const b = this.bones[k]; const a = spec[k];
      if (!a) { if (!keepMissing) b.quaternion.copy(this.rest[k]); continue; }
      this._qx.setFromAxisAngle(this.L, D(a[0])); this._qy.setFromAxisAngle(this.U, D(a[1])); this._qz.setFromAxisAngle(this.F, D(a[2]));
      this._d.copy(this._qy).multiply(this._qx).multiply(this._qz);
      b.parent.updateWorldMatrix(true, false);
      b.parent.getWorldQuaternion(this._p);
      // newLocal = P⁻¹ · D · P · rest   → rotate the bone about the world-space character axes
      this._cur.copy(this._p).invert().multiply(this._d).multiply(this._p).multiply(this.rest[k]);
      if (weight >= 1) b.quaternion.copy(this._cur); else b.quaternion.slerp(this._cur, weight);
      b.updateMatrixWorld(true);
    }
  }
}
const garouIdle = new ProceduralIdle(garouC.bones, new THREE.Vector3(-Math.cos(TURN_TO_CAM), 0, Math.sin(TURN_TO_CAM)));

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
   LOCOMOTION  – anchor + yaw rigs, procedural walk (Goku) and hover-glide (Garou)
   ────────────────────────────────────────────────────────────── */
const hunter=hunterModel(gonGLTF.scene);
prepSkinned(gonGLTF.scene);
const adultC=placeCharacter(gonGLTF.scene,{height:1.53,x:0,dir:new THREE.Vector3(0,0,1)});
hunter.form(adultC,1,false);
adultC.scale=adultC.wrap.scale.x;
groundFeet(adultC,()=>preciseBox(gonGLTF.scene).min.y);
adultC.wrap.visible=false;
const baseBind=baseHunter(baseGLTF.scene);
prepSkinned(baseGLTF.scene,m=>{
  m.metalness=0;m.roughness=.82;m.emissiveMap=m.map;m.emissive.setScalar(.36);
});
const gonC=placeCharacter(baseGLTF.scene,{height:1.57,x:0,dir:new THREE.Vector3(0,0,1)});
groundFeet(gonC,()=>preciseBox(baseGLTF.scene.getObjectByName('Body001')).min.y);
const gonPose=new ProceduralIdle(gonC.bones,new THREE.Vector3(0,0,1));
const miku=idolGLTF.scene, staff=staffGLTF.scene;
scene.add(staff);
const cloth=prepareIdol(miku);
const idolBind={};
miku.traverse(o=>{if(o.isBone)idolBind[o.uuid]=o.quaternion.clone();});
prepSkinned(miku,m=>{m.toneMapped=false;});
const mikuC=placeCharacter(miku,{height:1.61,x:0,dir:new THREE.Vector3(0,0,1)});
groundFeet(mikuC,()=>preciseBox(miku).min.y);
const idolPose=new ProceduralIdle(mikuC.bones,new THREE.Vector3(0,0,1));
const gokuPose = new ProceduralIdle(gokuC.bones, new THREE.Vector3(1, 0, 0), b => gokuBind[b.uuid]);
const FEET = ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'];
const _v = new THREE.Vector3();
const bodyMin = c => { let m = 1e9; for (const k of ['Hips', 'Spine2', 'Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg']) { c.bones[k].getWorldPosition(_v); m = Math.min(m, _v.y); } return m; };
const footMin = c => { let m = 1e9; for (const k of FEET) { c.bones[k].getWorldPosition(_v); m = Math.min(m, _v.y); } return m; };
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

function makeRig(id, c, pose, speedMax) {
  c.wrap.updateMatrixWorld(true);
  const hips = new THREE.Vector3(); c.bones.Hips.getWorldPosition(hips);
  const f = facingOf(c.bones), yaw0 = Math.atan2(f.x, f.z);
  const ground = platformHeightAt(hips.x, hips.z);
  return {
    id, c, pose, speedMax,
    native: wrapAngle(yaw0 - c.wrap.rotation.y),             // the model's own forward, before any wrap rotation
    pivot: c.wrap.worldToLocal(hips.clone()),                // stance point in wrap space – rotation happens about it
    anchor: new THREE.Vector2(hips.x, hips.z), yaw: yaw0, targetYaw: yaw0,
    speed: 0, moveW: 0, phase: 0, lift: 0,
    baseY: c.wrap.position.y - ground, sole: footMin(c) - ground,
    home: new THREE.Vector2(hips.x, hips.z),
  };
}
const rigs = { gon:makeRig('gon',gonC,gonPose,5.45),miku:makeRig('miku',mikuC,idolPose,4.35),goku: makeRig('goku', gokuC, gokuPose, 4.85), garou: makeRig('garou', garouC, garouIdle, 5.05) };
const garouBind = {}; for (const k of POSE_BONES) if (garouC.bones[k]) garouBind[garouC.bones[k].uuid] = garouIdle.rest[k];
rigs.gon.rt=new Retargeter(animData,gonC,b=>baseBind[b.uuid],rigs.gon.native);
const adultRig=makeRig('gon',adultC,new ProceduralIdle(adultC.bones,new THREE.Vector3(0,0,1)),5.45);
adultRig.rt=new Retargeter(animData,adultC,b=>hunter.bind[b.uuid],adultRig.native);
// Preserve the fighter object, position, yaw and current action across swaps.
const baseRig={...rigs.gon};
function setHunterRig(f){
  const r=rigs.gon,source=f?.adult || f?.intro>=.75?adultRig:baseRig;
  if(r.c!==source.c){
    const visible=r.c.wrap.visible;
    r.c.wrap.visible=false;
    for(const key of ['c','pose','rt','native','pivot','sole','baseY'])r[key]=source[key];
    r.c.wrap.visible=visible;
  }
  if(source===adultRig)hunter.form(adultC,f.intro!=null?THREE.MathUtils.smootherstep(f.intro,.75,1.35):1,f.burnt);
}
rigs.miku.rt=new Retargeter(animData,mikuC,b=>idolBind[b.uuid],rigs.miku.native);
rigs.goku.rt = new Retargeter(animData, gokuC, b => gokuBind[b.uuid], rigs.goku.native);
rigs.garou.rt = new Retargeter(animData, garouC, b => garouBind[b.uuid], rigs.garou.native);
window.__trace = Q.has("trace");
const QA_CLIP = Q.get('clip'), QA_CT = parseFloat(Q.get('ct') ?? '0.3');
const HOMES = { gon:new THREE.Vector2(0,0), miku:new THREE.Vector2(0,0),goku: new THREE.Vector2(-FIGHT_HALF_GAP, 0), garou: new THREE.Vector2(FIGHT_HALF_GAP, 0) };

function applyRig(r) {
  const w = r.c.wrap, rot = r.yaw - r.native;
  w.rotation.y = rot;
  const cs = Math.cos(rot), sn = Math.sin(rot), sc = w.scale.x, px = r.pivot.x * sc, pz = r.pivot.z * sc;
  w.position.x = r.anchor.x - (px * cs + pz * sn);
  w.position.z = r.anchor.y - (-px * sn + pz * cs);
  w.updateMatrixWorld(true);
}

/* ---- gait specs (degrees: [pitch about LEFT axis, yaw about UP, roll about FORWARD]) ----
   pitch+ = top of a bone leans forward / a hanging limb swings BACK.  roll+ lifts the character's left side. */
const ALL0 = () => Object.fromEntries(POSE_BONES.map(k => [k, [0, 0, 0]]));
// The locomotion phase follows stride distance. Retain bent elbows in the
// jogging clip and layer the fighter's guard and shoulder counter-rotation.
function stride(r,dt,f){
  const w=THREE.MathUtils.smootherstep(r.moveW,0,1);
  const dash=f?.evade?Math.sin(f.evade.t*Math.PI):0;
  const cycles=r.phase/(2*Math.PI);
  const run=THREE.MathUtils.smoothstep(r.speed,1.4,3.9);
  r.rt.apply('Walk_Loop',cycles*r.rt.dur('Walk_Loop'),w*(1-run),{loop:true,hips:false});
  r.rt.apply('Jog_Fwd_Loop',cycles*r.rt.dur('Jog_Fwd_Loop'),w*run,{loop:true,hips:false});
  const drive=w*(.6+run*.4);
  const bones=r.c.bones;
  bones.Spine.rotateX(.105*drive+.22*dash);
  bones.Spine2.rotateY(.113*drive*Math.sin(r.phase+.35));
  bones.Head.rotateX(-.066*drive-.12*dash);
  bones.LeftForeArm.rotateX(-.19*drive);
  bones.RightForeArm.rotateX(-.19*drive);
  if(dash)r.rt.apply('Sword_Dash',.17+.16*f.evade.t,.57*dash,{hips:false});
}
function garouFloatSpec(ph, k, t) {
  const sp = ALL0(), fl = Math.sin(ph), lean = 20 * k;
  sp.Hips = [3 * k, 0, 0];
  sp.Spine = [lean * 0.4, 0, 0]; sp.Spine1 = [lean * 0.35, 0, 0]; sp.Spine2 = [lean * 0.25, 0, 0];
  sp.Neck = [-lean * 0.55, 0, 0]; sp.Head = [-lean * 0.45, 0, 0];
  sp.LeftArm = [20 * k + 3 * fl, 0, -6]; sp.RightArm = [20 * k - 3 * fl, 0, 6];
  sp.LeftForeArm = [-14, 0, 0]; sp.RightForeArm = [-14, 0, 0];
  sp.LeftHand = [8, 0, 0]; sp.RightHand = [8, 0, 0];
  // legs trail behind, together, toes pointed – a calm flutter keeps it alive
  sp.LeftUpLeg = [16 * k + 5 * fl, 0, -3]; sp.RightUpLeg = [16 * k - 5 * fl, 0, 3];
  sp.LeftLeg = [24 * k + 6 * Math.max(0, fl), 0, 0]; sp.RightLeg = [24 * k + 6 * Math.max(0, -fl), 0, 0];
  sp.LeftFoot = [32, 0, 0]; sp.RightFoot = [32, 0, 0];
  return sp;
}
const mixSpec = (a, b, w) => { const o = {}; for (const k of Object.keys(a)) { const A = a[k], B = b[k] || A; o[k] = [A[0] + (B[0] - A[0]) * w, A[1] + (B[1] - A[1]) * w, A[2] + (B[2] - A[2]) * w]; } return o; };

/* ---- platform queries ---- */
function surfaceAt(x, z) {
  raycaster.set(new THREE.Vector3(x, 30, z), new THREE.Vector3(0, -1, 0));
  const hit = raycaster.intersectObject(arenaMeshes['base_Main_Base_0'], false);
  return hit.length ? hit[0].point.y : null;
}
const RING = [[0, 0], [0.34, 0], [-0.34, 0], [0, 0.34], [0, -0.34]];
function walkable(x, z) {                                // flat platform top only: not off the edge, not into the rock spikes
  for (const [dx, dz] of RING) { const y = surfaceAt(x + dx, z + dz); if (y === null || y > 0.3 || y < -0.3) return false; }
  return true;
}

/* ---- input ---- */
const keys = new Set();
addEventListener('keydown', e => { keys.add(e.key.toLowerCase()); });
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
let simInput = Q.has('walk') ? Q.get('walk').split(',').map(Number) : null;      // QA: ?walk=x,y simulates a held stick
const inputVec = { x: 0, y: 0 };
function readInput() {
  let x = 0, y = 0;
  if (keys.has('w') || keys.has('arrowup')) y += 1;
  if (keys.has('s') || keys.has('arrowdown')) y -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  const gp = (navigator.getGamepads ? navigator.getGamepads() : []).find(g => g && g.connected);
  if (gp) { const gx = gp.axes[0] || 0, gy = -(gp.axes[1] || 0); if (Math.hypot(gx, gy) > 0.18) { x += gx; y += gy; } }
  if (window.__joy && (window.__joy.x || window.__joy.y)) { x += window.__joy.x; y += window.__joy.y; }
  if (simInput) { x = simInput[0]; y = simInput[1]; }
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  inputVec.x = x; inputVec.y = y; return inputVec;
}

/** forward direction (ground plane) of the lock-on camera: from P1 toward the opponent */
const camFwd = new THREE.Vector3(0, 0, -1);

function faceTo(r, tx, tz) { return Math.atan2(tx - r.anchor.x, tz - r.anchor.y); }

function stepRigs(t, dt) {
  const play = game.stage === 'versus' && !!game.p1 && !!game.p2 && combat.active;
  const p1 = play ? rigs[game.p1] : null, p2 = play ? rigs[game.p2] : null;

  if (!play) {
    // select screen: the highlighted fighter turns to face the camera
    for (const id of Object.keys(rigs)) {
      const r = rigs[id]; r.speed = 0;
      if (id === game.hover) { const cp = selectShot(id, t).pos; r.targetYaw = faceTo(r, cp.x, cp.z); }
      else r.targetYaw = faceTo(r, 0, 0);
    }
  } else {
    combat.step(t, dt);
    dt=combat.state.delta;
    if (!dt) return;
    combat.state.poseTime=(combat.state.poseTime??0)+dt;
    t=combat.state.poseTime;
  }

  setHunterRig(play?combat.F.gon:null);
  for (const id of Object.keys(rigs)) {
    const r = rigs[id], c = r.c;
    if (!play) c.wrap.visible=id===game.hover;
    if (play && id!==game.p1 && id!==game.p2) continue;
    r.yaw += wrapAngle(r.targetYaw - r.yaw) * (1 - Math.exp(-dt * (r.speed > 0.2 ? 17 : 11)));
    r.moveW += ((r.speed > 0.15 ? 1 : 0) - r.moveW) * (1 - Math.exp(-dt * 14));
    r.phase += dt * (Math.min(2.6,r.speed / (id==='goku'?2.54:2.4))) * Math.PI * 2;     // stride length ≈ 1.55 m per full cycle
    const fighterState=play?combat.F[id]:null;
    if(c!==adultC)c.wrap.scale.setScalar(c.scale);
    resetSmear(c.bones.LeftForeArm);resetSmear(c.bones.RightForeArm);
    applyRig(r);
    r.pose.setFacing(r.yaw);
    const k = Math.min(1, r.speed / r.speedMax);
    const ground = platformHeightAt(r.anchor.x, r.anchor.y);
    if (id==='miku') {
      const fighter=play?combat.F.miku:null;
      performer.pose(t,dt,fighter);
      if(play)combat.overlay(id);
      bodyMotion(r,fighterState,dt);
      c.wrap.updateMatrixWorld(true);
      c.wrap.position.y+=ground+r.sole*c.wrap.scale.y/c.scale-footMin(c)+(r.air||0);
      if(play && r.lying){c.wrap.updateMatrixWorld(true);c.wrap.position.y+=ground+.1-bodyMin(c);}
      performer.finish(t,dt,fighter,ground);
      fx.stage.update(fighter,dt,ground);
    } else if(id==='goku'||id==='gon'){
      const fighter=play?combat.F[id]:null;
      if(id==='goku')gokuMixer.setTime(t);
      else r.rt.apply('Idle_Loop',t,1,{loop:true});
      stride(r,dt,fighter);
      if(id==='gon' && fighter?.intro!=null){
        const phase=fighter.intro;
        const crouch=1-THREE.MathUtils.smoothstep(phase,.56,1.1)+.66*Math.exp(-65*(phase-1.53)**2);
        r.rt.apply('Spell_Simple_Enter',phase*.64,1);
        c.bones.Spine.rotateX(crouch*.48);
        for(const side of ['Left','Right']){
          c.bones[side+'UpLeg'].rotateX(-.45*crouch);
          c.bones[side+'Leg'].rotateX(.81*crouch);
        }
      }
      if (play) combat.overlay(id);
      bodyMotion(r,fighterState,dt);
      c.wrap.updateMatrixWorld(true);
      c.wrap.position.y += ground + r.sole*c.wrap.scale.y/c.scale - footMin(c) + (r.air || 0);          // plant the lowest foot on the platform every frame (no float / clip)
    } else {
      const idle = { ...ALL0(), ...garouSpec(t) }, flo = garouFloatSpec(r.phase * 0.5, Math.max(k, 0.15) * r.moveW, t);
      r.pose.apply(mixSpec(idle, flo, r.moveW));
      if (play) combat.overlay(id);
      bodyMotion(r,fighterState,dt);
      r.lift += ((r.speed > 0.15 ? 0.11 : 0) - r.lift) * (1 - Math.exp(-dt * 4.5));
      c.wrap.position.y = ground + r.baseY + r.lift + Math.sin(t * 2.3) * 0.016 * (r.lift / 0.11) + (r.air || 0);
    }
    if (play && r.lying) { c.wrap.updateMatrixWorld(true); c.wrap.position.y += ground + 0.1 - bodyMin(c); }
    if(play && id!=='gon' && combat.F.gon.intro!=null && !reduced.matches){
      // Keep the foreground clear of the other fighter at point-blank range.
      c.wrap.visible=combat.F[id].visible && combat.F.gon.intro>=1.86;
      if(id==='miku')staff.visible=c.wrap.visible;
    }
    if(id==='gon')hunterFx.update(play?combat.F.gon:null,t,ground);
    if(play)finishSwing(fighterState);
    if (QA_CLIP && (play || SHOT)) { r.rt.apply(QA_CLIP, QA_CT, 1, { loop: false }); c.wrap.updateMatrixWorld(true); }
    c.wrap.updateMatrixWorld(true);
  }
}

/* ──────────────────────────────────────────────────────────────
   ENVIRONMENT – the lava crater itself becomes the reflection probe
   ────────────────────────────────────────────────────────────── */
gonC.wrap.visible=staff.visible=mikuC.wrap.visible=gokuC.wrap.visible=garouC.wrap.visible=false;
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
key.position.set(-7.5, 12.0, 9.0).multiplyScalar(1.5);
key.target.position.set(0, 1.0, 0);
key.castShadow = true;
key.shadow.mapSize.setScalar(mobile?1024:2048);
Object.assign(key.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 2, far: 60 });
key.shadow.bias = -0.00025; key.shadow.normalBias = 0.025; key.shadow.radius = 3;
scene.add(key, key.target);

const rimWarm = new THREE.DirectionalLight(0xff7a30, 1.5); rimWarm.position.set(9, 4.5, -8); scene.add(rimWarm);
const rimCool = new THREE.DirectionalLight(0x5db8ff, 1.4); rimCool.position.set(-9, 5.5, -8); scene.add(rimCool);
const fill = new THREE.DirectionalLight(0xffd7ac, 0.28);   fill.position.set(2, 2.5, 11); scene.add(fill);
const hemi = new THREE.HemisphereLight(0x4a4f9a, 0xff6428, 0.18); scene.add(hemi);

// lava glow from below – clustered around the platform, gently flickering
const LAVA_I = 33;
const lavaLights = [];
const lavaSpots = [[-3.0, -1.4, 2.6], [3.2, -1.4, 2.4], [-3.2, -1.4, -2.4], [2.8, -1.4, -2.8], [0, -1.8, 4.2], [0, -1.8, -4.2]].map(p => p.map(v => v * AS));
lavaSpots.forEach((p, i) => {
  const l = new THREE.PointLight(0xff5a1a, LAVA_I * 1.7, 14 * AS, 1.8); l.position.set(...p); l.userData.seed = i * 1.7; scene.add(l); lavaLights.push(l);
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
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 17 * AS;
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
const haze = new THREE.Mesh(new THREE.PlaneGeometry(44,44,36,36), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  uniforms: { uTime: timeU },
  vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(vP,.14*sin(vP.x)*cos(vP.y),1.0); }`,
  fragmentShader: `
    varying vec2 vP; uniform float uTime;
    float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
    void main(){
      vec2 p = vP*0.13;
      float d = fbm(p + vec2(uTime*0.020,-uTime*0.015)) * fbm(p*1.7 - vec2(uTime*0.012, uTime*0.02) + 7.0);
      float r = length(vP)/22.0;
      float a = smoothstep(0.10, 0.60, d*2.4) * (1.-smoothstep(.30,1.,r)) * 0.34;
      vec3 col = mix(vec3(0.50,0.13,0.06), vec3(1.0,0.50,0.22), smoothstep(0.1,0.6,d*2.0));
      gl_FragColor = vec4(col*1.15, a);
    }`,
}));
haze.scale.setScalar(AS); haze.rotation.x = -Math.PI / 2; haze.position.y = -1.0; haze.renderOrder = 5; scene.add(haze);

/* ──────────────────────────────────────────────────────────────
   POST-PROCESSING
   ────────────────────────────────────────────────────────────── */
const W = () => window.innerWidth, H = () => window.innerHeight;
const rt = new THREE.WebGLRenderTarget(W() * PR, H() * PR, { type: THREE.HalfFloatType, samples: 0 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(PR);
composer.setSize(W(), H());
composer.addPass(new RenderPass(scene, camera));

const gtao = new GTAOPass(scene, camera, W() * PR, H() * PR);
gtao.output = GTAOPass.OUTPUT.Default;
gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: 16 });
gtao.blendIntensity = 0.9;
if(!mobile)composer.addPass(gtao);
const bokeh = new BokehPass(scene, camera, { focus: 7.2, aperture: 0.00013, maxblur: 0.016 });
if(!mobile)composer.addPass(bokeh);
if(mobile)gtao.enabled=bokeh.enabled=false;
// particles and haze are pure atmosphere – keep them out of the AO normal pass and the DoF depth pass
for (const pass of [gtao, bokeh]) { const r = pass.render.bind(pass); pass.render = (...a) => { embers.visible = false; haze.visible = false; fx.root.visible = false; r(...a); embers.visible = true; haze.visible = true; fx.root.visible = true; }; }

// Feather high HDR peaks before bloom. Preserve hue when several additive
// bursts overlap instead of letting a stack of overbright quads bleach the stage.
composer.addPass(new ShaderPass({
  uniforms:{tDiffuse:{value:null}},
  vertexShader:`varying vec2 st;
    void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader:`uniform sampler2D tDiffuse; varying vec2 st;
    void main(){
      vec4 pixel=texture2D(tDiffuse,st);
      float peak=max(pixel.r,max(pixel.g,pixel.b));
      float y=max(0.,peak-1.);
      pixel.rgb*=(1.+y/(1.+.48*y))/max(1.,peak);
      gl_FragColor=pixel;
    }`
}));
const bloom = new UnrealBloomPass(new THREE.Vector2(W(), H()), 0.63, 0.105, 1.24);
if(mobile){
  const resizeBloom=bloom.setSize.bind(bloom);
  bloom.setSize=(w,h)=>resizeBloom(Math.ceil(w*.62),Math.ceil(h*.62));
}
composer.addPass(bloom);
composer.addPass(new OutputPass());

const ripple=new THREE.Vector3(.5,.5,-10);
const GradeShader = {
  uniforms: { split:{value:0},bass:{value:ripple},tDiffuse: { value: null }, uTime: timeU, uRes: { value: new THREE.Vector2(W() * PR, H() * PR) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform float split;uniform vec3 bass;uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; varying vec2 vUv;
    float luma(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
    void main(){
      vec2 uv = vUv; vec2 d = uv - 0.5; float r2 = dot(d,d);
      float elapsed=uTime-bass.z;
      vec2 delta=uv-bass.xy;
      float radius=length(delta*vec2(uRes.x/uRes.y,1.));
      if(elapsed>=0. && elapsed<.32){
        float ridge=(radius-elapsed*2.1)*42.;
        uv+=delta*.067*exp(-ridge*ridge)*(1.-elapsed/.32);
      }
      vec2 off = d * (r2 * 0.010+.047*split);                                   // faint lens fringing toward the edges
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
const grade=new ShaderPass(GradeShader);
grade.uniforms.bass.value=ripple;
grade.uniforms.uTime=timeU;
composer.addPass(grade);
if(!mobile)composer.addPass(new SMAAPass(W() * PR, H() * PR));

/* ──────────────────────────────────────────────────────────────
   CAMERA – 3/4 fighting-game framing with a very slow cinematic drift
   ────────────────────────────────────────────────────────────── */
const D2R = Math.PI / 180;
const _tgt = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30 };

/** Gameplay camera: behind P1, over the shoulder, locked on the opponent (Jump Force style). */
function playShot(t) {
  const p1 = rigs[game.p1], p2 = rigs[game.p2];
  const f = camFwd, right = new THREE.Vector3(-f.z, 0, f.x);
  const narrow = W() / H() < 1.2;
  const back = (narrow ? 5.0 : 4.1) + camFx.back, up = narrow ? 2.3 : 2.1, side = (narrow?.9:1.68) + camFx.side;
  _tgt.pos.set(p1.anchor.x - f.x * back + right.x * side, up, p1.anchor.y - f.z * back + right.z * side);
  const r = Math.hypot(_tgt.pos.x, _tgt.pos.z); const RMAX = 6.2 * AS; if (r > RMAX) { _tgt.pos.x *= RMAX / r; _tgt.pos.z *= RMAX / r; }   // stay inside the crater rim
  const beam=combat?.F.miku.laser;
  if(beam){
    const lift=rigs.miku.air||0;
    _tgt.pos.y+=lift*(game.p1==='miku'?1.27:.27);
  }
  const m = 0.3;                                           // look ahead of the fighter, nudged toward the opponent
  _tgt.look.set(p1.anchor.x + f.x * 1.22 + (p2.anchor.x - p1.anchor.x) * m + right.x * 0.2, 1.3, p1.anchor.y + f.z * 1.22 + (p2.anchor.y - p1.anchor.y) * m + right.z * 0.2);
  if(beam)_tgt.look.y+=(rigs.miku.air||0)*.53;
  _tgt.fov = narrow ? 64 : 50;
  if(combat?.F.goku.flyingBomb){
    const rise=THREE.MathUtils.smoothstep(rigs.goku.air,0,2.28);
    _tgt.look.y+=3.22*rise;
    _tgt.pos.y+=2.8*rise;
    _tgt.fov+=14*rise;
  }else if(combat?.F.gon.spiking || combat?.F.garou.gravityDive || combat?.F.goku.meteorGrab){
    const lift=Math.max(p1.air,p2.air);
    _tgt.look.y+=lift*.57;
    _tgt.pos.y+=lift*.52;
    _tgt.fov+=lift*3.8;
  }
  if(combat?.F.gon.burnt){
    const a=rigs.gon.anchor,angle=rigs.gon.yaw+1.5;
    _tgt.look.set(a.x,platformHeightAt(a.x,a.y)+.15,a.y);
    _tgt.pos.copy(_tgt.look).add(new THREE.Vector3(Math.sin(angle)*3.8,1.66,Math.cos(angle)*3.8));
  }else if(combat?.F.gon.adult){
    _tgt.look.y+=.48;_tgt.pos.y+=.82;_tgt.fov+=6;
  }
  return _tgt;
}
/** Character-select portrait: the highlighted fighter turns to face this camera. */
const SEL_SHOT = { gon:{lookY:.92,off:[0,3.64],fov:32}, miku:{lookY:1.04,off:[0,3.48],fov:32},goku: { lookY: 1.18, off: [0.9, 3.6], fov: 30 }, garou: { lookY: 1.28, off: [1.0, 3.9], fov: 30 } };
function selectShot(id, t) {
  const cfg = SEL_SHOT[id], home = HOMES[id], fwd = id === 'goku' ? 1 : -1;
  const narrow = W() / H() < 1.2, sw = SHOT ? 0 : 1;
  const k = narrow ? 1.35 : 1;
  const look = new THREE.Vector3(home.x + fwd * 0.02, cfg.lookY, 0);
  const sway = sw * Math.sin(t * 0.25) * 0.12;
  _tgt.pos.set(look.x + fwd * cfg.off[0] * k + sway, look.y + 0.12, cfg.off[1] * k);
  _tgt.look.copy(look); _tgt.fov = narrow ? cfg.fov + 8 : cfg.fov; return _tgt;
}
const camState = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 30, snap: 'intro', dof: 1 };
function updateCamera(t, dt) {
  const tg = game.stage === 'select' ? selectShot(game.hover, t) : playShot(t);
  const diva=combat?.F.miku;
  const hunterIntro=combat?.F.gon.intro;
  const directing=game.stage==='versus' && (diva?.intro!=null || hunterIntro!=null) && !reduced.matches;
  if(directing){
    if(hunterIntro!=null)hunterShot(tg,combat.F.gon);
    else directIntro(tg,diva);
  }
  grade.uniforms.split.value=directing?Math.max(0,1-Math.abs(hunterIntro!=null?hunterIntro-1.48:diva.intro-1.94)*4):0;
  if (camState.snap || directing) {
    camState.pos.copy(tg.pos); camState.look.copy(tg.look); camState.fov = tg.fov;
    if (camState.snap === 'intro' && !SHOT) { camState.pos.add(new THREE.Vector3(0.7, 0.35, 1.9)); camState.fov += 6; }   // slow push-in on first reveal
    camState.snap = false;
  } else {
    const k = SHOT ? 1 : 1 - Math.exp(-dt * (game.stage === 'select' ? 3.4 : 4.2));
    camState.pos.lerp(tg.pos, k); camState.look.lerp(tg.look, k); camState.fov += (tg.fov - camState.fov) * k;
  }
  const dofT = game.stage === 'select' ? 1 : 0;
  camState.dof = camState.snap === false && !SHOT ? camState.dof + (dofT - camState.dof) * (1 - Math.exp(-dt * 3)) : dofT;
  bokeh.uniforms.aperture.value = 0.00006 + 0.00049 * camState.dof; bokeh.uniforms.maxblur.value = 0.016 + 0.008 * camState.dof;
  camera.aspect = W() / H(); camera.fov = camState.fov; camera.updateProjectionMatrix();

  const sh = reduced.matches ? 0 : camFx.s*.29;
  const phase=camFx.age;
  _tgt.pos.set(Math.sin(phase*121)*sh, Math.cos(phase*93)*sh*.7, Math.sin(phase*73)*sh*.4);
  if(!reduced.matches)_tgt.pos.addScaledVector(camFx.push,Math.sin(phase*72));
  camera.fov = camState.fov + (reduced.matches?0:camFx.f); camera.updateProjectionMatrix();
  camera.position.copy(camState.pos).add(_tgt.pos); camera.lookAt(camState.look);
  fx.setCamera(camera, renderer.domElement.height);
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
const fighters = { gon:gonC, miku:mikuC,goku: gokuC, garou: garouC };

/** Reset both fighters for a match: P1 near the camera side, P2 across the platform, facing each other. */
function startPlay(nextRound=false) {
  resetPointers();keys.clear();dragId=null;
  setHunterRig(null);
  const a = rigs[game.p1], b = rigs[game.p2];
  a.anchor.set(0, 3.45); b.anchor.set(0, -3.45);
  a.yaw = a.targetYaw = Math.PI; b.yaw = b.targetYaw = 0;
  for (const r of [a, b]) { r.motion=null;r.speed = 0; r.moveW = 0; r.lift = 0; r.phase = 0; }
  camFwd.set(0, 0, -1);
  gtao.enabled=bokeh.enabled=false;
  fx.music.reset();fx.stage.reset();hunterFx.reset();
  staff.visible=[game.p1,game.p2].includes('miku');
  Object.assign(camFx,{s:0,f:0,side:0,back:0,drag:0});camFx.push.set(0,0,0);
  combat.start(game.p1, game.p2,nextRound);
  camState.snap = 'versus';
}
function goHome() {
  gtao.enabled=bokeh.enabled=!mobile;
  combat.stop();fx.music.reset();fx.stage.reset();hunterFx.reset();
  for (const id of Object.keys(rigs)) { const r = rigs[id]; r.anchor.copy(HOMES[id]); r.motion=null;r.speed = 0; r.moveW = 0; r.lift = 0; r.yaw = r.targetYaw = faceTo(r, 0, 0); }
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
  for (const id of Object.keys(rigs)) {
    for (const k in fighters) fighters[k].wrap.visible = k === id;
    staff.visible=false;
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
const fx = createFX(scene, timeU);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
fx.music=createMusic(scene,fx,timeU,miku,camera,ripple);
fx.stage=createStage(scene,camera,miku,cloth,staff);
const hunterFx=hunterVisuals(scene,rigs.gon,fx);
const performer=createPerformer(rigs.miku,staff,cloth,fx);
const camFx = { push:new THREE.Vector3(), age:0, drag: 0, s: 0, f: 0, side: 0, sideT: 0, back: 0, backT: 0, shake(a) { if(a>this.s*1.3)this.age=0; this.s=Math.max(this.s,a); }, fov(d) { this.f = d; }, frame(side, back = 0) { this.sideT = side; this.backT = back; } };
const _proj = new THREE.Vector3();
const project = p => { _proj.copy(p).project(camera); return { x: (_proj.x * 0.5 + 0.5) * W(), y: (-_proj.y * 0.5 + 0.5) * H() }; };
let combat;
let dragId = null, dragX = 0;
addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('button,.joy,.ban,#panel,.strip')) return; if (!combat || !combat.active) return; dragId = e.pointerId; dragX = e.clientX; });
addEventListener('pointermove', e => { if (e.pointerId === dragId) { camFx.drag += (e.clientX - dragX) * 0.006; dragX = e.clientX; } });
for(const type of ['pointerup','pointercancel','lostpointercapture']){
  addEventListener(type,e=>{if(e.pointerId===dragId)dragId=null;});
}
document.addEventListener('visibilitychange',()=>{keys.clear();dragId=null;});
const hud = createHud({
  onSkillDown: i => combat.skillDown(i), onSkillUp: i => combat.skillUp(i), onBasic: () => combat.basic(), onGuard:on=>combat.guard(on), onDash:()=>combat.dash(), onMine:()=>combat.plant(), onAwaken: () => combat.awaken(), onMenu: () => ui.onVersusBack(),
});
combat = createCombat({
  camera,platform:arenaMeshes.base_Main_Base_0,
  scene, rigs, fx, hud, keys, walkable, platformHeightAt, camFwd, faceTo, wrapAngle, project, camFx, readInput,
  onNextRound:()=>startPlay(true),
  onMatchEnd: what => { if (what === 'rematch') { startPlay(); } else ui.onVersusBack(); },
});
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
      startPlay();
      ui.showVersus(game.p1, game.p2); ui.mode('versus');
      game.stage = 'versus'; camState.snap = 'versus';
    });
  }
};
ui.onBack = () => {
  if (game.player === 2) { const was = game.p1; game.p1 = null; game.player = 1; ui.setPlayer(1, null); ui.setHover(was); game.hover = was; }
};
ui.onVersusBack = () => {
  ui.wipe(()=>{
    goHome();keys.clear();dragId=null;
    Object.assign(game,{stage:'select',player:1,p1:null,p2:null,hover:'goku'});
    ui.mode('select');ui.setPlayer(1,null);ui.setHover(game.hover,true);
    camState.snap='select';
  });
};
ui.setPlayer(1, null);
if (game.stage === 'versus') { game.p1 = Q.get('p1') || 'goku'; game.p2 = Q.get('p2') || otherOf(game.p1); startPlay(); ui.showVersus(game.p1, game.p2); ui.mode('versus'); }
ui.show();

const clock = new THREE.Clock();
let revealT = 0, ready = false;
function update(t, dt) {
  timeU.value = t;
  camFx.side += (camFx.sideT - camFx.side) * (1 - Math.exp(-dt * 4)); camFx.back += (camFx.backT - camFx.back) * (1 - Math.exp(-dt * 4));
  camFx.push.multiplyScalar(Math.exp(-dt*14));camFx.age+=dt; camFx.s *= Math.exp(-dt * 12); camFx.f *= Math.exp(-dt * 5);
  if (SHOT && combat.active) combat.qa(Q);
  stepRigs(t, dt);
  if(combat.active && combat.state.delta>0)combat.afterPose();
  lavaLights.forEach(l => { const s = l.userData.seed; l.intensity = LAVA_I * (1 + 0.18 * Math.sin(t * 1.3 + s) + 0.10 * Math.sin(t * 3.1 + s * 2.3) + 0.05 * Math.sin(t * 7.7 + s * 5.1)); });
}
let curPR = PR, acc = 0, nAcc = 0, adaptCooldown = 0;
function adapt(rawDt) {
  if (SHOT || !ready || revealT < 1) return;
  acc += rawDt; nAcc++; adaptCooldown -= rawDt;
  if (nAcc >= 45) {
    const avg = acc / nAcc; acc = 0; nAcc = 0;
    if (avg > 1/53 && curPR > (mobile?.75:1) && adaptCooldown<=0) {
      curPR=Math.max(mobile?.75:1,curPR-.25);adaptCooldown=1.15;
      renderer.setPixelRatio(curPR);onResize();
    }
  }
}
let presim=false,lastFrame;
function frame(now){
  // Cap high-refresh displays without advancing combat on skipped callbacks.
  if(!SHOT && Number.isFinite(now)){
    const step=1000/60;
    if(lastFrame!=null && now-lastFrame<step-.65){requestAnimationFrame(frame);return;}
    lastFrame=lastFrame==null || now-lastFrame>step*1.55?now:lastFrame+step;
  }
  if (SHOT && !presim) { presim = true; const N = Q.has('n') ? +Q.get('n') : 150; for (let i = 0; i < N; i++) { camState.snap = false; update(SHOT_T - (N - i) / 30, 1 / 30); } camState.snap = 'versus'; }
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
  // EffectComposer resizes only the passes in use on this device.
  grade.uniforms.uRes.value.set(W() * curPR, H() * curPR);
  embers.material.uniforms.uPx.value = curPR * H();
}
window.addEventListener('resize', onResize);
embers.material.uniforms.uPx.value = PR * H();
if (SHOT || Q.has('debug')) window.__render = () => { composer.render(); };
if (SHOT || Q.has('debug')) window.__debug = { walkable,mikuC,staff,update, updateCamera, game, startPlay, combat, fx, rigs, garouIdle2: garouIdle, THREE, gokuMixer, gokuDur, garouSpec, garouIdle, key, composer, renderer, scene, camera, goku: gokuC, garou: garouC, arenaMeshes, garouMats, platformHeightAt };
frame();
