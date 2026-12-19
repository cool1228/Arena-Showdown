import {prepareSwing,waitPose,contact,sampleSwing} from './motion.js';
import {nenKit,vows} from './nen.js';
import {awakenedMoves,awakened} from './awakenedMoves.js';
import {awakenAura,crimson,violet} from './awakeningFx.js';
import {ultimateKit,setlist} from './ultimate.js';
import {advanceDash,dashInput,canRecover} from './dash.js';
import {idolSkills,scale,stack,advanceBpm,resetIdol} from './idol.js';
import {createMine} from './mine.js';
import {outExpo, spring} from './energy.js';
import * as THREE from 'three';
import { ROSTER } from './roster.js';

/* ═══════════════════════════════════════════════════════════════════════════
   COMBAT – fighter state machine, 8 signature skills, AI opponent, awakening.
   Every action is a generator: `yield seconds` waits, `yield () => bool` waits for a condition.
   Poses come from the retargeted Universal-Animation-Library clips (rig.rt) with procedural pose overlays on top.
   ═══════════════════════════════════════════════════════════════════════════ */

const DEG = Math.PI / 180;
const ACTIVE_SECONDS=24;
const V2 = (x = 0, y = 0) => new THREE.Vector2(x, y);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const sleep = s => s;

/* ---------- tiny synthesized audio (no assets) ---------- */
const audio = (() => {
  let ctx = null, master = null, nbuf = null;
  const ensure = () => {
    if (ctx) return ctx;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
      nbuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch (e) { ctx = null; }
    return ctx;
  };
  addEventListener('pointerdown', ensure, { once: true }); addEventListener('keydown', ensure, { once: true });
  function noise(dur, f0, f1, gain, q = 1, type = 'bandpass') {
    if (!ensure() || ctx.state === 'suspended' && ctx.resume()) { }
    if (!ctx) return; const s = ctx.createBufferSource(); s.buffer = nbuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, ctx.currentTime); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), ctx.currentTime + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(); s.stop(ctx.currentTime + dur + 0.05);
  }
  function tone(dur, f0, f1, gain, type = 'sine') {
    if (!ensure()) return; const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, ctx.currentTime); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), ctx.currentTime + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur); o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime + dur + 0.05);
  }
  return {
    rise(){noise(1.92,160,9800,.35);tone(1.95,140,1760,.15,'triangle');},
    drop(){
      tone(.83,114,31,.85);noise(.48,2500,120,.45);
      for(const hz of [523,659,784,1175]){
        tone(1,hz*.92,hz,.12,'triangle');tone(.72,hz*2,hz*2.006,.045);
      }
    },
    dash(){noise(.23,4500,320,.44);tone(.16,205,52,.35,'triangle');},
    chord(i){
      const note=[523.25,659.25,784,880,1046.5][i];
      for(const ratio of [1,1.5,2])tone(.24,note*ratio*.97,note*ratio,.12,'sine');
    },
    hit(h) { tone(0.16, h ? 95 : 140, 40, h ? 0.9 : 0.55); noise(0.12, 2400, 500, h ? 0.7 : 0.4, 0.8); },
    whoosh(s = 1) { noise(0.28 / s, 500, 3200, 0.22, 0.9); },
    boom() { tone(0.9, 80, 26, 1.0); noise(0.9, 900, 60, 0.9, 0.5, 'lowpass'); },
    charge(d = 1) { tone(d, 120, 900, 0.18, 'sawtooth'); noise(d, 300, 4000, 0.12, 2); },
    beam(d = 1) { tone(d, 70, 64, 0.5, 'sawtooth'); noise(d, 1800, 900, 0.35, 0.6); },
    warp() { tone(0.35, 1800, 240, 0.3, 'triangle'); noise(0.3, 6000, 600, 0.25, 1.4); },
    ding() { tone(0.35, 1400, 1300, 0.25, 'triangle'); },
  };
})();

/* ---------- fighter definitions ---------- */
const DEFS = {
  gon:{speedMax:5.45,color:new THREE.Color(0xffab21),aura:new THREE.Color(0x89f43a),awakeName:'ADULT GON',
    combo:['Punch_Jab','Punch_Cross','Melee_Hook'].map((clip,i)=>({clip,speed:2,hit:.24+i*.045,dur:.38,dmg:270+70*i,kind:i===2?'heavy':'light',lunge:.92,kb:i===2?2:.1}))},
  miku:{speedMax:4.35,color:new THREE.Color(0xe12885),aura:new THREE.Color(0x39c5bb),awakeName:'VIRTUAL DIVA',
    combo:['Sword_Regular_A','Sword_Regular_B','Melee_Hook'].map((clip,i)=>({
      clip,speed:2,hit:.31,dur:.36,dmg:260+55*i,kind:i===2?'heavy':'light',lunge:.85,kb:i===2?2:.1
    }))},
  goku: {
    speedMax: 4.85, color: new THREE.Color(0xffc24a), aura: new THREE.Color(0xffd23a), awakeName: 'KAIOKEN',
    combo: [
      { clip: 'Punch_Jab', speed: 1.7, hit: 0.20, dur: 0.52, dmg: 240, kind: 'light', lunge: 0.55 },
      { clip: 'Punch_Cross', speed: 1.7, hit: 0.30, dur: 0.6, dmg: 300, kind: 'light', lunge: 0.6 },
      { clip: 'Melee_Hook', speed: 1.25, hit: 0.27, dur: 0.46, dmg: 520, kind: 'heavy', lunge: 0.7, kb: 3.0 },
    ],
  },
  garou: {
    speedMax: 5.05, color: new THREE.Color(0x7a5cff), aura: new THREE.Color(0x8a6cff), awakeName: 'COSMIC AWAKENING',
    combo: [
      { clip: 'Punch_Jab', speed: 1.8, hit: 0.20, dur: 0.5, dmg: 250, kind: 'light', lunge: 0.6 },
      { clip: 'Melee_Hook', speed: 1.5, hit: 0.27, dur: 0.4, dmg: 300, kind: 'light', lunge: 0.6 },
      { clip: 'Sword_Regular_B', speed: 1.1, hit: 0.37, dur: 0.55, dmg: 520, kind: 'heavy', lunge: 0.8, kb: 3.2 },
    ],
  },
};

/* ---------- procedural pose overlays (degrees: [pitch about LEFT, yaw about UP, roll about FORWARD]) ---------- */
const SP = {
  kameCharge(k) {
    return {
      Spine: [4, -14 * k, 0], Spine1: [2, -10 * k, 0], Head: [-4, 10 * k, 0],
      LeftArm: [26 * k, -38 * k, -70], RightArm: [26 * k, -8 * k, 70], LeftForeArm: [-52 * k, 0, 0], RightForeArm: [-52 * k, 0, 0],
      LeftUpLeg: [-26 * k, 6, 10 * k], RightUpLeg: [-26 * k, -6, -10 * k], LeftLeg: [52 * k, 0, 0], RightLeg: [52 * k, 0, 0], LeftFoot: [-24 * k, 0, 0], RightFoot: [-24 * k, 0, 0],
    };
  },
  kameFire(k) {
    return {
      Spine: [10 * k, 6 * k, 0], Spine1: [6 * k, 4 * k, 0], Head: [-6, 0, 0],
      LeftArm: [-88, -13, -72], RightArm: [-88, 13, 72], LeftForeArm: [-2, 0, 0], RightForeArm: [-2, 0, 0], LeftHand: [-8, 0, 0], RightHand: [-8, 0, 0],
      LeftUpLeg: [-28, 6, 10], RightUpLeg: [-28, -6, -10], LeftLeg: [56, 0, 0], RightLeg: [56, 0, 0], LeftFoot: [-26, 0, 0], RightFoot: [-26, 0, 0],
    };
  },
  twoFingers() {
    return { RightArm: [-64, -4, 74], RightForeArm: [-125, 0, 0], RightHand: [10, 0, 0], LeftArm: [8, 0, -72], LeftForeArm: [-30, 0, 0], Head: [4, 0, 0], Spine: [3, 0, 0] };
  },
  armsUp(k) {
    return { LeftArm: [-172 * k, 8, -74], RightArm: [-172 * k, -8, 74], LeftForeArm: [-4, 0, 0], RightForeArm: [-4, 0, 0], Spine: [-8 * k, 0, 0], Spine1: [-6 * k, 0, 0], Head: [-14 * k, 0, 0],
      LeftUpLeg: [-8 * k, 0, 6 * k], RightUpLeg: [-8 * k, 0, -6 * k] };
  },
  garouBoth(k) {            // both hands thrust forward, Garou's A-pose rest
    return { LeftArm: [-82 * k, -10 * k, 0], RightArm: [-82 * k, 10 * k, 0], LeftForeArm: [-6, 0, 0], RightForeArm: [-6, 0, 0], Spine: [6 * k, 0, 0], Head: [-4, 0, 0] };
  },
};

/* ═══════════════════════════════════════════════════════════════════════════ */
export function createCombat(ctx) {
  const { scene, rigs, fx, hud, keys, walkable, platformHeightAt, camFwd, faceTo, wrapAngle, project, camFx, readInput, onMatchEnd } = ctx;
  const F = {};                                                  // fighters by id
  const state = { active: false, p1: null, p2: null, over: false, ts: 1, hs: 0, slow: 0, t: 0, qaDone: false };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
  const fwdV = (f, o = V2()) => o.set(Math.sin(f.r.yaw), Math.cos(f.r.yaw));
  const oppOf = f => F[f === F[state.p1] ? state.p2 : state.p1];
  const dist = (a, b) => a.r.anchor.distanceTo(b.r.anchor);
  const bonePos = (f, k, o) => f.r.c.bones[k].getWorldPosition(o);
  const chest = (f, o) => { bonePos(f, 'Spine2', o); return o; };
  const groundAt = (f) => platformHeightAt(f.r.anchor.x, f.r.anchor.y);
  const col = (c, m = 1) => new THREE.Color(c).multiplyScalar(m);

  /* ---------- fighter object ---------- */
  function makeF(id, side) {
    const r = rigs[id], def = DEFS[id], info = ROSTER.find(x => x.id === id);
    const f = {
      id, side, r, def, info, skills: info.skills, hp: info.health, max: info.health, required:id==='miku'?140:100, aw: 0, awT: 0, cd: [0, 0, 0, 0], cdT: info.skills.map(s => s.cd),
      act: null, kv: V2(), vy: 0, air: 0, inv: 0, lock: false, lying: false, counter: false, armor: false, airManual: false,
      comboIdx: 0, comboT: 0, wantBasic: 0, held: [false, false, false, false], heldT: [0, 0, 0, 0],
      anim: null, prev: null, spec: null, specW: 0, specGoal: 0, specRate: 10, dt: 0.016, dash: null, ai: { t: 0.6, hold: 0 }, human: false, dead: false, visible: true,
      lastHitT: -9, cl: null,
    };
    return f;
  }
  for (const id of Object.keys(rigs)) F[id] = makeF(id, '');

  /* ---------- animation layer ---------- */
  function play(f, name, o = {}) {
    const cl = f.r.rt.clip(name); if (!cl) return;
    if (f.anim) { f.prev = f.anim; f.prev.fo = 1 / (o.fade ?? 0.1); f.prev.w = Math.min(f.prev.w, 1); f.prev.out = true; }
    f.anim = { name, t: o.from || 0, speed: o.speed ?? 1, w: 0, fi: 1 / Math.max(0.01, o.fade ?? 0.1), hold: !!o.hold, loop: !!o.loop, skip: o.skip || null, dur: cl.dur, ending: false, out: false };
    return f.anim;
  }
  function stopAnim(f, fade = 0.15) { if (f.anim) { f.anim.ending = true; f.anim.fo = 1 / fade; } }
  function setSpec(f, fn, goal = 1, rate = 10) { f.spec = fn; f.specGoal = goal; f.specRate = rate; }
  function clearSpec(f, rate = 9) { f.specGoal = 0; f.specRate = rate; }
  function updateAnim(f, dt) {
    const a = f.anim;
    if (a) {
      a.t += dt * a.speed;
      if (!a.ending) a.w = Math.min(1, a.w + dt * a.fi);
      else a.w -= dt * a.fo;
      if (!a.loop && a.t >= a.dur) { if (a.hold) a.t = a.dur; else if (!a.ending) { a.ending = true; a.fo = 8; } }
      if (a.w <= 0 && a.ending) f.anim = null;
    }
    const p = f.prev; if (p) { p.t += dt * p.speed; p.w -= dt * (p.fo || 8); if (p.w <= 0) f.prev = null; }
    if (f.spec) { f.specW += (f.specGoal - f.specW) * (1 - Math.exp(-dt * f.specRate)); if (f.specGoal === 0 && f.specW < 0.01) { f.spec = null; f.specW = 0; } }
  }

  /* ---------- movement helpers ---------- */
  const MIN_D = 1.0;
  function moveBy(f, dx, dz) {
    const r = f.r, o = oppOf(f);
    const tryM = (x, z) => { const nx = r.anchor.x + x, nz = r.anchor.y + z; if (walkable(nx, nz)) { r.anchor.set(nx, nz); return true; } return false; };
    if (!tryM(dx, dz) && !tryM(dx, 0)) tryM(0, dz);
    if (o && !o.dead && Math.abs(f.air - o.air) < 1.5 && !f.noPush) {
      const ex = r.anchor.x - o.r.anchor.x, ez = r.anchor.y - o.r.anchor.y, d = Math.hypot(ex, ez);
      if(d<MIN_D && d>1e-4){
        const x=o.r.anchor.x+ex/d*MIN_D,z=o.r.anchor.y+ez/d*MIN_D;
        if(walkable(x,z))r.anchor.set(x,z);
      }
    }
  }
  // Sweep rushes in small steps so even a slow frame respects the arena edge.
  function approach(f,x,z){
    const dx=x-f.r.anchor.x,dz=z-f.r.anchor.y;
    const n=Math.ceil(Math.hypot(dx,dz)/.16);
    for(let i=0;i<n;i++)moveBy(f,dx/n,dz/n);
  }
  function teleport(f, x, z) {
    for (const [ox, oz] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) if (walkable(x + ox, z + oz)) { f.r.anchor.set(x + ox, z + oz); return true; }
    return false;
  }
  function setVis(f, v) { f.visible = v; f.r.c.wrap.visible = v; }
  function snapFace(f) { const o = oppOf(f); const y = faceTo(f.r, o.r.anchor.x, o.r.anchor.y); f.r.yaw = f.r.targetYaw = y; }

  /* ---------- scheduler ---------- */
  function startAct(f, gen, kind = 'skill', opts = {}) {
    cancelAct(f, true);
    f.cl = []; f.act = { gen: gen(f), kind, wait: 0, cond: null, cw: 0, interruptible: opts.interruptible !== false, ...opts };
    f.act.gen2 = gen;
  }
  function cleanup(f) { if (f.cl) { for (let i = f.cl.length - 1; i >= 0; i--) { try { f.cl[i](); } catch (e) { console.warn(e); } } f.cl = null; } }
  function cancelAct(f, silent) {
    if (!f.act) return;
    f.drive=f.smear=0;f.clipTime=null;
    if(f.queue)f.queue.length=0;
    if(f.act.kind==='react'){f.juggle=false;f.lying=false;}
    if (window.__trace) console.log('cancel', f.id, f.act.kind, new Error().stack.split('\n').slice(2,5).join('|'));
    try { f.act.gen.return(); } catch (e) { }
    cleanup(f); f.act = null; f.lock = false; f.armor = false; f.counter = false; f.airManual = false; f.noPush = false; f.dash = null;
    clearSpec(f); if (!silent) stopAnim(f, 0.1);
    if (!f.visible) setVis(f, true);
  }
  const onCancel = (f, fn) => { (f.cl || (f.cl = [])).push(fn); };
  function runAct(f, dt) {
    const a = f.act; if (!a) return;
    f.dt = dt;
    for (let g = 0; g < 10 && f.act === a; g++) {
      if (a.wait > 0) { a.wait -= dt; if (a.wait > 0) return; }
      if (a.cond) { a.cw += dt; if (!a.cond() && !(a.max && a.cw > a.max)) return; a.cond = null; }
      let r; try { r = a.gen.next(); } catch (e) { console.warn('action error', e); cancelAct(f); return; }
      if (r.done) { const kind = a.kind; cancelActDone(f); return; }
      const v = r.value;
      if (typeof v === 'number') { waitPose(f,v);a.wait = v; return; }
      else if (typeof v === 'function') { a.cond = v; a.cw = 0; a.max = 0; return; }
      else if (v && v.until) { a.cond = v.until; a.cw = 0; a.max = v.max || 0; return; }
    }
  }
  function cancelActDone(f) {
    if (window.__trace) console.log('done', f.id, f.act && f.act.kind, state.t.toFixed(2), f.dt);
    const was = f.act; cleanup(f); f.act = null; f.lock = false; f.armor = false; f.counter = false; f.airManual = false; f.noPush = false; clearSpec(f); stopAnim(f, .11);
    if(was?.connected && was.kind==='skill' && f.queue.length && !state.over){
      const chain=f.chain+1;
      if(trySkill(f,f.queue.shift()))f.chain=chain;
    }
    if(was?.kind==='skill' && !was.connected)f.queue.length=0;
    if (was?.kind === 'basic') { f.comboIdx = was.airLink ? 0 : (f.comboIdx + 1) % 3; f.comboT = 0.65; if (f.comboIdx === 0) f.comboT = 0; }
  }
  function* during(f, dur, fn) { for (let t = 0; t < dur; t += f.dt) { fn(t, f.dt, t / dur); yield 0; } }

  function setGuard(f,on) {
    if (!!f.blocking===on) return;
    f.blocking=on;
    if (on) {
      f.wantBasic=0;
      play(f,'Idle_Shield_Loop',{fade:.085,loop:true});
      fx.guard(f);
    } else stopAnim(f,.09);
  }
  function releaseInputs(){
    const p=F[state.p1];
    if(!p)return;
    p.held.fill(false);
    p.touchGuard=false;p.keyTap=p.dashHeading=p.flick=null;p.requestDash=false;
    p.tapped=undefined;
    p.wantBasic=0;
    setGuard(p,false);
  }
  addEventListener('blur',releaseInputs);
  document.addEventListener('visibilitychange',releaseInputs);

  /* ---------- damage ---------- */
  function addAw(f, amt) { if (f.awT > 0 || f.intro!=null) return; f.aw = Math.min(f.required, f.aw + amt); }
  /** returns 'hit' | 'miss' | 'countered' */
  function hit(att, vic, o) {
    if (vic.dead || state.over || inIntro()) return 'miss';
    if(vic.deflect && att.act?.projectiles?.some(b=>!b.dead) && o.melee===false)return 'miss';
    if(att.act?.kind==='skill' && o.melee!==false && !o.mine){
      contact(att,fx,o.color||att.def.aura,att.act.swing?.side??1,o.kind!=='light');
    }
    if (vic.lying || vic.inv > 0) return 'miss';
    const wasGuarded=vic.blocking;
    if (vic.blocking) {
      const delta=wrapAngle(faceTo(vic.r,att.r.anchor.x,att.r.anchor.y)-vic.r.yaw);
      if (Math.abs(delta)<1.43 && !o.breakGuard && o.kind!=='slam') {
        const normal=fwdDir3(vic,_b);
        const point=chest(vic,_a).addScaledVector(normal,.64);
        const tint=col(vic.id==='garou'?0xa478ff:0x55dfff,2);
        fx.ring(point,normal,tint,.08,.82,.26);
        fx.burst(point,16,6,tint,.22,.08);
        fx.light(point,tint,3,.15,4);
        hitstop(.034); camFx.shake(.1); audio.ding();
        vic.kv.addScaledVector(V2(normal.x,normal.z),-1.2);
        play(vic,'Sword_Block',{fade:.035,speed:1.8});
        return 'blocked';
      }
      if(o.breakGuard || o.kind==='slam')stack(vic,-3);
      setGuard(vic,false);
    }
    if (vic.counter && (vic.id==='miku' || o.melee !== false)) { vic.counterTrig = att; hitstop(.04); fx.light(chest(vic,_a),0x88eaff,6,.16,5); fx.ring(chest(vic, _a), _b.set(0, 0, 1).applyAxisAngle(_c.set(0, 1, 0), vic.r.yaw), col(0x7fe8ff, 2), 0.3, 2.2, 0.4); fx.burst(_a, 24, 5, col(0x9fe8ff, 2), 0.5, 0.12); audio.ding(); camFx.shake(0.15); hud.floatText(...Object.values(project(_a)), 'COUNTER', 'txt'); return 'countered'; }
    // Count confirmed basics on the victim so a cancel cannot reset the juggle.
    if(o.basic && vic.air>0 && !vic.adult){
      if(vic.airHits>=8)return 'miss';
      const link=++vic.airHits;
      att.act.airLink=link;
      if(link===8){
        Object.assign(o,{kind:'slam',juggle:false,kb:1.1,shake:.34});
      }else if(link===4 || !vic.act?.juggle){
        Object.assign(o,{kind:'launch',juggle:true,up:clamp((1.45-vic.air)*4,.4,4),kb:0});
      }else{
        Object.assign(o,{kind:'light',juggle:false,kb:0});
      }
    }
    const power=1.24*scale(att)*(att.adult?1.62:att.awT>0?1.3:1);
    const dmg=o.finisher?vic.hp:Math.round(o.dmg*power*(.95+Math.random()*.1));
    const fraction=Math.min(vic.hp,dmg)/vic.info.health;
    vic.hp=Math.max(0,vic.hp-dmg);vic.lastHitT=state.t;
    if(att.act && !o.mine)att.act.connected=true;
    addAw(att,fraction*68);addAw(vic,fraction*52);
    chest(vic, _a); _a.y += rnd(0.15);
    const heavy = o.kind !== 'light';
    const p = project(_a);
    hud.floatText(p.x + rnd(24), p.y + rnd(14), Math.round(dmg).toLocaleString('en-US'), vic.human ? 'me' : (heavy ? 'big' : ''));
    // impact feedback
    const hc = (o.color || col(0xfff0c0, 2.6)).clone().multiplyScalar(0.7);
    fx.burst(_a, heavy ? 26 : 12, heavy ? 7 : 4.5, hc, heavy ? 0.55 : 0.35, heavy ? 0.16 : 0.1);
    if(att.id!=='miku')fx.sprite(_a, hc, heavy ? 2.4 : 1.4, 0.22);
    fx.ring(_a,fwdDir3(att,_b),hc,.08,heavy?1.65:.85,heavy?.32:.2,{alpha:att.id==='miku'?.32:1});
    fx.light(_a,hc,heavy?6:2.8,.16,5);

    audio.hit(heavy); hitstop(o.hs ?? (heavy ? 0.085 : 0.045)); camFx.shake(o.shake ?? (heavy ? 0.22 : 0.08));
    if (vic.human) hud.flash('#ff3b30', heavy ? 0.28 : 0.12);
    hud.setHP(vic.side, vic.hp, vic.max);
    if(att.id==='miku'){
      fx.music.impact(_a,att.encore>0);
      if(att.encore)vic.armor=false;
      if(heavy || o.stun>.45){
        camFx.age=0;
        fwdDir3(att,camFx.push).multiplyScalar(.19);
        camFx.fov(-3.5);
      }
    }
    if (vic.hp <= 0) { kill(vic, att, o); return 'hit'; }
    if(vic.adult && vic.awT>0)return 'hit';
    if (!vic.armor || heavy && !o.noArmor) {
      if(heavy && (!wasGuarded || (!o.breakGuard && o.kind!=='slam')))stack(vic,-3);
      const dir = V2(vic.r.anchor.x - att.r.anchor.x, vic.r.anchor.y - att.r.anchor.y); if (dir.lengthSq() < 1e-6) fwdV(att, dir); dir.normalize();
      if (o.dir) dir.copy(o.dir);
      if (vic.armor && !(o.kind === 'launch' || o.kind === 'slam')) return 'hit';
      if(o.kind==='light' && vic.act?.heavy && !vic.act.juggle && vic.air>.02){vic.vy=Math.max(vic.vy,2.6);return 'hit';}
      if(vic.act?.kind==='react' && vic.act.juggle && o.kind==='light'){
        // Catch at chest height instead of adding lift until the finisher misses.
        vic.vy=clamp((att.air+1.12-vic.air)*5,-1.6,2.2);
        vic.kv.addScaledVector(dir,.3);vic.jugT=.5;
        return 'hit';
      }
      startAct(vic, function* (f) { yield* gReact(f, { kind: o.kind, stun:o.stun, dir, kb: o.kb ?? (heavy ? 4 : 0.5), up: o.up || 0, juggle: o.juggle }); }, 'react', { heavy: o.kind !== 'light', juggle: !!o.juggle });
    }
    return 'hit';
  }
  const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
  function fwdDir3(f, o) { return o.set(Math.sin(f.r.yaw), 0, Math.cos(f.r.yaw)); }
  function hitstop(d) { state.hs = Math.max(state.hs, clamp(d,.03,.05)); }
  function kill(vic, att, o) {
    vic.dead = true; state.over = true; vic.hp = 0; cancelAct(vic, true);
    state.slow = o.burnout?.28:1.4;
    startAct(vic, function* (f) { f.kv.set(Math.sin(att.r.yaw), Math.cos(att.r.yaw)).multiplyScalar(o.burnout?0:14); play(f, 'Death01', { speed: o.burnout?1.65:.9, hold: true, fade: 0.05 }); yield 0.45; f.lying = true; yield 99; }, 'dead');
    audio.boom(); hud.flash('#fff', 0.7);
    state.wins[att.side]++;
    state.result={winner:att,age:0,final:state.wins[att.side]===2};
    hud.round(state.round,state.wins);
    hud.banner(o.burnout?'BURNOUT':'KO',`Round ${state.round} · ${att.info.name} wins`,[],att.human?'#ffd34d':'#ff6a5e');
  }
  function finishRound(dt){
    const result=state.result;
    result.age+=dt;
    if(result.age<1.85)return false;
    if(!result.final){ctx.onNextRound();return true;}
    const win=result.winner.human;
    hud.banner(win?'VICTORY':'DEFEAT',`Match over · ${state.wins.p1} – ${state.wins.p2}`,[
      {label:'Rematch',run:()=>onMatchEnd('rematch')},
      {label:'Character select',run:()=>onMatchEnd('menu')}
    ],win?'#ffd34d':'#ff6a5e');
    state.result=null;
    return false;
  }

  /* ---------- reactions ---------- */
  function* gReact(f, o) {
    f.lock = false;
    if (o.kind === 'light') {
      f.kv.addScaledVector(o.dir, o.kb * 6);
      play(f, (state.t * 7 | 0) % 2 ? 'Hit_Head' : 'Hit_Chest', { speed: 1.25, fade: 0.03 });
      yield o.stun??.4; stopAnim(f, 0.1); return;
    }
    f.kv.copy(o.dir).multiplyScalar(o.kb * 4.5);
    const up = o.up || (o.kind === 'slam' ? 0 : 0);
    if (o.kind === 'slam') { f.vy = -18; f.airManual = false; }
    else if (up) { f.vy = up; f.air = Math.max(f.air, 0.02); }
    play(f, 'Hit_Knockback', { speed: o.juggle || up ? 0.22 : 1.0, from: o.juggle || up ? 0.1 : 0, fade: 0.04, hold: true });
    f.jugT = 0.5;
    if (o.juggle) f.juggle = true;
    // A close slam can land in less than one animation frame.
    if(f.air>.001 || f.vy>.01 || f.juggleHold){
      yield { until: () => f.air <= .001 && f.vy <= .01 && !f.juggleHold, max: 3 };
    }
    // landing
    f.juggle = false;
    if (f.anim) { f.anim.t = Math.max(f.anim.t, 0.42); f.anim.speed = 1.5; }
    chest(f, _a); _a.y = groundAt(f) + 0.05;
    fx.groundBurst(_a, 20, 4, col(0xffb27a, 1.6), 0.7, 0.35); fx.ring(_a, _b.set(0, 1, 0), col(0xffa060, 1.8), 0.3, 2.2, 0.4);
    audio.hit(true); camFx.shake(0.18); hitstop(.035); fx.light(_a,0xffad62,4,.15,5);
    onCancel(f,()=>{f.lying=false;});
    f.lying = true; f.kv.multiplyScalar(0.6);
    // Cover the entire fall recovery, plus a short escape window on standing.
    yield .38;
    play(f, 'LayToIdle', { speed: 1.85, fade: 0.045 });
    yield .51; f.lying=false; f.inv=Math.max(f.inv,.33); stopAnim(f,.09);
  }

  /* ---------- basic attack ---------- */
  function* gBasic(f) {
    const o=oppOf(f);
    const index=o.air>0?[0,1,0,2][o.airHits%4]:f.comboIdx;
    const s=f.def.combo[index];
    f.lock = true; snapFaceSoft(f);
    play(f, s.clip, { speed: s.speed, fade: 0.04 });
    if(f.id==='miku') { f.beatPose={slot:4,u:0};onCancel(f,()=>f.beatPose=null); }
    const d = dist(f, o); f.dash = { v: V2(), t: 0 }; fwdV(f, f.dash.v).multiplyScalar(clamp(d - 1.35, 0, s.lunge) / 0.14); f.dash.t = 0.14;
    audio.whoosh(1.4);
    prepareSwing(f,s.hit/s.speed,index===1?-1:1);
    yield s.hit / s.speed;
    contact(f,fx,col(f.id==='miku' && f.awT>0?0x39faff:f.def.aura,2.4),index===1?-1:1,index===0);
    const lift=f.comboIdx===2;
    const res = melee(f, o, (f.adult?3.5:2.32)*scale(f), 68, {
      basic:true,dmg:s.dmg,kind:lift?'launch':'light',kb:lift?.53:.14,up:lift?5.15:0,juggle:lift,color: f.def.aura.clone().multiplyScalar(2.2) });
    if(f.id==='miku' && f.awT>0){
      if(res==='hit' && ++f.beats%4===0){
        fx.ring(chest(o,_a),_b.set(0,1,0),col(0x39c5bb,3),.08,2.6,.34);
        fx.music.burst(_a,_b,18);audio.chord(4);camFx.shake(.29);
      }
    }
    f.hitLanded = res === 'hit';
    yield f.act.airLink===4?.14:.062;
    f.act.recover=true;
    yield Math.max(0.05, s.dur - s.hit / s.speed - .073);

  }
  function snapFaceSoft(f) { const o = oppOf(f); f.r.targetYaw = faceTo(f.r, o.r.anchor.x, o.r.anchor.y); const d = Math.abs(wrapAngle(f.r.targetYaw - f.r.yaw)); if (d < 1.3) f.r.yaw = f.r.targetYaw; }
  function melee(att, vic, range, halfAng, o) {
    const dx = vic.r.anchor.x - att.r.anchor.x, dz = vic.r.anchor.y - att.r.anchor.y, d = Math.hypot(dx, dz);
    if (d > range) return 'miss';
    const f = fwdV(att), ang = Math.acos(clamp((dx * f.x + dz * f.y) / (d || 1), -1, 1)) / DEG;
    if (ang > halfAng) return 'miss';
    if (Math.abs(att.air - vic.air) > 2.2) return 'miss';
    return hit(att, vic, o);
  }

  /* ---------- helpers for skills ---------- */
  const handsMid = (f, o) => { bonePos(f, 'LeftHand', _c); bonePos(f, 'RightHand', _d); return o.copy(_c).add(_d).multiplyScalar(0.5); };
  function announce(f, name) { if (f.human) hud.floatText(innerWidth / 2, innerHeight * 0.28, name, 'txt'); }
  function lightAt(p, c, i, l = 0.5, d = 16) { fx.light(p, c, i, l, d); }
  function beamTick(f, h, o, dir3, origin, len, rad, fn) { /* inside-beam test for the opponent */
    const v = oppOf(f); chest(v, _d);
    const rel = _a.copy(_d).sub(origin), along = rel.dot(dir3); if (along < 0 || along > len) return false;
    const perp = rel.addScaledVector(dir3, -along).length(); return perp < rad + 0.55;
  }

  /* ═══════════════ GOKU ═══════════════ */
  function* gKame(f) {
    const o = oppOf(f);
    f.lock = true; f.noPush = false; announce(f, 'Kamehameha');
    setSpec(f, SP.kameCharge, 1, 7);
    camFx.frame(1.35,.12); onCancel(f,()=>camFx.frame(0));
    const orb = fx.orb({ core: 0xffffff, edge: 0x35a8ff, radius: 0.05 }); onCancel(f, () => orb.kill());
    audio.charge(1.0);
    let held = 0; const MINH = 0.5, MAXH = 1.15;
    const mid = new THREE.Vector3();
    while (true) {
      held += f.dt;
      handsMid(f, mid); fwdDir3(f, _b); mid.addScaledVector(_b, 0.0); orb.pos.copy(mid);
      const c = clamp(held / MAXH, 0, 1); orb.radius = 0.1 + 0.34 * c * spring(c); orb.pos.y += 0.02;
      if (Math.random() < 0.9) { const a = Math.random() * 6.28, rr = 1.2 + Math.random() * 0.8, ox = Math.cos(a) * rr, oy = (Math.random() - 0.4) * rr, oz = Math.sin(a) * rr; fx.emit(mid.x + ox, mid.y + oy, mid.z + oz, -ox * 3.4, -oy * 3.4, -oz * 3.4, col(0x7fd0ff, 2.2), 0.28, 0.1); }
      lightAt(mid, 0x58b8ff, 6 * c + 2, 0.1, 6);
      f.holdPct = clamp((held - MINH) / (MAXH - MINH), 0, 1);
      if (held >= MINH && !f.held[0]) break; if (held >= MAXH) break;
      yield 0;
    }
    f.holdPct = 0; if (window.__trace) console.log('kame release', held.toFixed(2), state.t.toFixed(2));
    const c = clamp((held - MINH) / (MAXH - MINH), 0, 1);
    // fire
    const windup=SP.kameCharge(1), strike=SP.kameFire(1);
    yield* during(f,.105,(t,dt,u)=>{
      const ease=spring(u*.64);
      setSpec(f,()=>Object.fromEntries(Object.entries(strike).map(([name,angles])=>
        [name,angles.map((angle,i)=>lerp(windup[name]?.[i]??0,angle,ease))])),1,26);
      handsMid(f,orb.pos);
      orb.radius=.18+.24*(1-u)**2;
    });
    setSpec(f,SP.kameFire,1,26);
    f.lock=false;
    handsMid(f, mid); const dir = new THREE.Vector3(); fwdDir3(f, dir);
    orb.kill();
    const radius = 0.5 + 0.35 * c, len = 26, DUR = 1.1;
    const beam = fx.beam({ core: 0xffffff, edge: 0x2f9bff, radius, len }); onCancel(f, () => { beam.kill(); camFx.frame(0); }); camFx.frame(2.8, 0.45);
    audio.beam(DUR); audio.boom(); camFx.shake(0.4); camFx.fov(-5); hud.flash('#9fdcff', 0.3);
    fx.ring(mid, dir, col(0x8fd8ff, 2.4), 0.2, 2.4, 0.45); fx.sprite(mid, col(0xbfe8ff, 2.2), 1.8, 0.35);
    let hitDone = false;
    yield* during(f, DUR, (t, dt, u) => {
      handsMid(f, mid); fwdDir3(f, dir);
      const r = radius * (t < 0.12 ? spring(t / 0.12) : u > 0.82 ? ((1 - u) / 0.18)**2 : 1) * (1 + 0.05 * Math.sin(t * 60));
      beam.radius = Math.max(0.02, r); beam.set(mid, dir); beam.len = len;
      fx.emit(mid.x, mid.y, mid.z, dir.x * 9 + rnd(3), rnd(3), dir.z * 9 + rnd(3), col(0xbfe8ff, 2.4), 0.35, 0.12 + 0.1 * c);
      lightAt(_a.copy(mid).addScaledVector(dir, 2.2), 0x58b8ff, 10, 0.1, 12);
      const o2 = oppOf(f);
      if (beamTick(f, beam, o2, dir, mid, len, beam.radius)) {
        if (!hitDone) { hitDone = true; hit(f, o2, { dmg: 1750 * (1 + 0.7 * c), kind: 'launch', kb: 5, color: col(0x9fe0ff, 3), shake: 0.35, hs: 0.1, melee: false, noArmor: true, dir: V2(dir.x, dir.z).normalize() }); }
        else if (t > 0.2 && Math.floor(t * 10) !== Math.floor((t - dt) * 10)) hit(f, o2, { dmg: 90, kind: 'light', kb: 0, melee: false, shake: 0.12, hs: 0.0, color: col(0x9fe0ff, 3) });
        if (!o2.dead && !o2.adult && !o2.lying && !o2.inv) o2.kv.addScaledVector(V2(dir.x, dir.z), 22 * dt);
        chest(o2, _d); if (Math.random() < 0.8) fx.burst(_d, 3, 5, col(0xcfeeff, 3), 0.4, 0.14);
      }
    });
    beam.kill(); camFx.frame(0); setSpec(f, SP.kameFire, 0, 8);
    fx.burst(mid, 10, 3, col(0xbfe8ff, 2), 0.4, 0.1);
    yield 0.28;
  }

  function* gMeteor(f) {
    const o = oppOf(f);
    f.lock = true; announce(f, 'Meteor Combination'); f.inv = 0.35;
    // rush
    const d = dist(f, o), to = Math.max(0, d - 1.45), T = clamp(to / 16, 0.1, 0.32);
    play(f, 'Sword_Dash', { speed: 3.2, from: 0.15, fade: 0.03 }); audio.whoosh(2);
    const start = f.r.anchor.clone(), dirv = V2(o.r.anchor.x - start.x, o.r.anchor.y - start.y).normalize();
    f.r.targetYaw = Math.atan2(dirv.x, dirv.y); f.r.yaw = f.r.targetYaw;
    camFx.fov(7);
    yield* during(f, T, (t, dt, u) => {
      const e = u * u * (3 - 2 * u); approach(f,start.x + dirv.x * to * e, start.y + dirv.y * to * e);
      chest(f, _a); fx.emit(_a.x, _a.y + rnd(0.5), _a.z, -dirv.x * 6, rnd(1), -dirv.y * 6, col(0xffc060, 2.6), 0.35, 0.16);
      fx.sprite(_a, col(0xffa030, 2), 1.1, 0.16);
    });
    snapFace(f);
    // flurry – the victim is juggled in the air while the combo lands
    const seq = [['Punch_Jab', 1.7, 0.2], ['Punch_Cross', 1.8, 0.3], ['Melee_Hook', 1.5, 0.27], ['Punch_Jab', 1.8, 0.2], ['Punch_Cross', 1.9, 0.3], ['Melee_Hook', 1.6, 0.27]];
    f.inv = 0.01; let hits = 0;
    for (let i = 0; i < seq.length; i++) {
      const [clip, sp, ht] = seq[i];
      play(f, clip, { speed: sp * 1.35, fade: 0.025 }); audio.whoosh(2.2);
      yield ht / (sp * 1.35);
      snapFace(f);
      const res = melee(f, o, 2.5, 80, { dmg: 330, kind: i === 0 ? 'launch' : 'light', up: i === 0 ? 3.0 : 0, juggle: true, kb: 0.3, color: col(0xffb440, 3), hs: 0.04, shake: 0.12, dir: V2(Math.sin(f.r.yaw), Math.cos(f.r.yaw)) });
      if (res === 'hit') { hits++; chest(o, _a); fx.ring(_a, fwdDir3(f, _b), col(0xff9020, 2.4), 0.2, 1.7, 0.25); fx.burst(_a, 14, 6, col(0xffc860, 3), 0.4, 0.12); }
      else if (i === 0) break;
      yield 0.1;
    }
    if (hits > 0 && !o.dead) {
      // slam
      play(f, 'OverhandThrow', { speed: 2.0, fade: 0.04 }); audio.whoosh(1.2);
      yield 0.2;
      snapFace(f);
      const res = melee(f, o, 2.6, 90, { dmg: 780, kind: 'slam', juggle: false, kb: 1.4, color: col(0xff8a30, 3.4), hs: 0.14, shake: 0.5, dir: V2(Math.sin(f.r.yaw), Math.cos(f.r.yaw)) });
      if (res === 'hit' && !o.adult) { o.vy = -20; o.jugT = 0; o.juggle = false; fx.ring(chest(o, _a), _b.set(0, 1, 0), col(0xffa040, 2), 0.3, 3, 0.4); }
      yield 0.2;
    }
    yield 0.2;
  }

  function* gInstant(f) {
    const o = oppOf(f);
    f.lock = true; announce(f, 'Instant Transmission'); f.inv = 0.7;
    setSpec(f, SP.twoFingers, 1, 18); audio.charge(0.35);
    bonePos(f, 'Head', _a); fx.ring(_a, _b.set(0, 1, 0), col(0x9fe8ff, 2.4), 0.2, 1.3, 0.35); fx.sprite(_a, col(0xbff2ff, 2.5), 1.4, 0.35);
    yield 0.32;
    // vanish
    chest(f, _a); const p0 = _a.clone(); fx.burst(p0, 30, 6, col(0xbfeeff, 2.8), 0.5, 0.14);
    { const pil = fx.beam({ core: 0xffffff, edge: 0x58d8ff, radius: 0.1, len: 7 }); pil.set(_b.set(p0.x, p0.y - 1.6, p0.z), _c.set(0, 1, 0)); setTimeout(() => pil.kill(), 260); }
    fx.sprite(p0, col(0xffffff, 2), 2.2, 0.3); audio.warp(); hud.flash('#bff2ff', 0.25);
    setVis(f, false); onCancel(f, () => setVis(f, true)); clearSpec(f, 30);
    yield 0.14;
    // arrive behind the opponent
    const of = fwdV(o), bx = o.r.anchor.x - of.x * 1.35, bz = o.r.anchor.y - of.y * 1.35;
    teleport(f, bx, bz); snapFace(f); f.inv = 0.4;
    setVis(f, true); play(f, 'Punch_Cross', { speed: 1.9, fade: 0.02, from: 0.1 }); camFx.fov(6);
    chest(f, _a); fx.burst(_a, 30, 6, col(0xbfeeff, 2.8), 0.5, 0.14); fx.sprite(_a, col(0xffffff, 2), 2, 0.3); fx.ring(_a, _b.set(0, 1, 0), col(0x7fe0ff, 2.0), 0.3, 2.4, 0.4); audio.warp();
    yield 0.14;
    snapFace(f);
    melee(f, o, 3, 120, { dmg: 1250, kind: 'launch', up: 2.2, kb: 5, color: col(0xbff2ff, 3.2), hs: 0.1, shake: 0.35, noArmor: true });
    yield 0.4;
  }

  function* gSpirit(f) {
    const o = oppOf(f);
    const flying=!!f.act.ultimate;
    if(flying){
      f.airManual=true;f.flyingBomb=true;f.armor=true;
      camFx.frame(1.65,5.8);
      onCancel(f,()=>{f.flyingBomb=false;camFx.frame(0);});
    }
    f.lock = true; announce(f, 'Spirit Bomb'); f.spiritDone = false;
    setSpec(f, SP.armsUp, 1, 6); audio.charge(2.2);
    const orb = fx.orb({ core: 0xf4fbff, edge: 0x4a9bff, radius: 0.05 }); onCancel(f, () => { orb.kill(); });
    const WIND = 2.2; const base = new THREE.Vector3();
    onCancel(f, () => { if (!f.spiritDone) { f.cdSet && f.cdSet(0.5); } });
    yield* during(f, WIND, (t, dt, u) => {
      if(flying)f.air=2.28*THREE.MathUtils.smoothstep(u,0,.55);
      bonePos(f, 'Head', base); base.y += (flying?2.4:1.55) + 0.9 * u*u*(3-2*u); orb.pos.copy(base);
      orb.radius = 0.1 + (flying?2.85:1.7) * Math.pow(u, 0.8); orb.alpha = 1;
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * 6.28, rr = 5 + Math.random() * 6, y = Math.random() * 6;
        fx.emit(base.x + Math.cos(a) * rr, base.y - 2.5 + y, base.z + Math.sin(a) * rr, -Math.cos(a) * rr * 0.9, (base.y - (base.y - 2.5 + y)) * 0.8, -Math.sin(a) * rr * 0.9, col(i % 2 ? 0x8fe8ff : 0xffffff, 2.4), 0.95, 0.13);
      }
      lightAt(base, 0x66b8ff, 4 + 22 * u, 0.1, 22);
      if (Math.floor(t * 8) !== Math.floor((t - dt) * 8)) fx.ring(_a.set(f.r.anchor.x, groundAt(f) + 0.05, f.r.anchor.y), _b.set(0, 1, 0), col(0x7fd0ff, 1.8), 0.4, 3.4, 0.7, { alpha: 0.7 });
      camFx.shake(0.02 + 0.05 * u);
    });
    f.spiritDone = true; f.armor = false;
    // throw
    play(f, 'OverhandThrow', { speed: 1.7, fade: 0.04 }); setSpec(f, SP.armsUp, 0, 22); audio.whoosh(0.7);
    yield 0.2;
    const tgt = new THREE.Vector3(), dv = new THREE.Vector3(); const vel = 17;
    camFx.fov(5);
    for (let t = 0; t < 2.6; t += f.dt) {
      chest(o, tgt); dv.copy(tgt).sub(orb.pos); const d = dv.length();
      if (d < (flying?.85:1.4 + orb.radius * 0.4)) break;
      orb.pos.addScaledVector(dv.normalize(), vel * f.dt * (.25+.75*outExpo(t/.38))); orb.radius = Math.max(orb.radius, 1.2);
      fx.emit(orb.pos.x, orb.pos.y, orb.pos.z, rnd(1), rnd(1), rnd(1), col(0x9fe0ff, 2.4), 0.5, 0.35);
      lightAt(orb.pos, 0x66b8ff, 18, 0.1, 20);
      yield 0;
    }
    // detonation
    const c = orb.pos.clone(); orb.kill();
    if(flying){f.airManual=false;f.vy=-2;}
    const gy = groundAt(f); const gp = _a.set(c.x, gy + 0.05, c.z).clone();
    fx.sprite(c, col(0xffffff, 4), 14, 0.5, { grow: 1.4 }); fx.sprite(c, col(0x66b8ff, 2.6), 22, 0.9, { grow: 1.6 });
    fx.ring(gp, _b.set(0, 1, 0), col(0xbfe8ff, 2.6), 0.5, 11, 0.8); fx.ring(gp, _b.set(0, 1, 0), col(0x58a8ff, 2.2), 0.3, 8, 1.0);
    fx.ring(c, _b.set(1, 0, 0), col(0xffffff, 2.4), 0.5, 9, 0.6); fx.ring(c, _b.set(0, 0, 1), col(0x9fe0ff, 2.4), 0.5, 9, 0.6);
    fx.burst(c, 120, 18, col(0xcfeeff, 3), 1.2, 0.3); fx.groundBurst(gp, 70, 11, col(0x9fd8ff, 2), 1.2, 0.5);
    lightAt(c, 0x9fd8ff, 60, 0.8, 34); audio.boom(); camFx.shake(1.0); camFx.fov(-10); hud.flash('#e8f6ff', 0.9);
    hitstop(0.12);
    for (const v of [o]) {
      const dd = Math.hypot(v.r.anchor.x - c.x, v.r.anchor.y - c.z);
      if (dd < 7) hit(f, v, { breakGuard:true, dmg: 3600 * (1 - dd / 12), kind: 'launch', up: 5, kb: 9, color: col(0xcfeeff, 3.4), melee: false, noArmor: true, shake: 1, hs: 0.15, dir: V2(v.r.anchor.x - c.x, v.r.anchor.y - c.z).normalize() });
    }
    yield 0.5;
  }

  /* ═══════════════ GAROU ═══════════════ */
  function* gWater(f) {
    f.lock = true; announce(f, 'Water Stream Rock Smashing Fist');
    play(f, 'Sword_Block', { speed: 1.4, fade: 0.06, hold: true }); f.counter = true; f.counterTrig = null; audio.whoosh(0.8);
    const wc = col(0x6fe4ff, 2.2), t0 = state.t;
    const WIN = 1.05; let tt = 0;
    while (tt < WIN && !f.counterTrig) {
      tt += f.dt; chest(f, _a);
      for (let i = 0; i < 3; i++) { const a = tt * 9 + i * 2.1, rr = 0.9 + 0.12 * Math.sin(tt * 5 + i); fx.emit(_a.x + Math.cos(a) * rr, _a.y - 0.2 + i * 0.28, _a.z + Math.sin(a) * rr, Math.sin(a) * 3, 0.4, -Math.cos(a) * 3, wc, 0.4, 0.1); }
      if (Math.floor(tt * 6) !== Math.floor((tt - f.dt) * 6)) fx.ring(_b.set(f.r.anchor.x, groundAt(f) + f.r.baseY + 0.9 + f.air, f.r.anchor.y), _c.set(0, 1, 0), wc, 0.4, 1.7, 0.5, { alpha: 0.6 });
      yield 0;
    }
    f.counter = false;
    const att = f.counterTrig;
    if (!att) { stopAnim(f, .13); yield .32; return; }          // whiffed – punishable
    // retaliate: slip to the attacker and chop
    f.inv = 1.4; audio.warp(); hitstop(0.12);
    chest(f, _a); fx.burst(_a, 24, 6, wc, 0.5, 0.14);
    const ad = V2(att.r.anchor.x - f.r.anchor.x, att.r.anchor.y - f.r.anchor.y).normalize();
    teleport(f, att.r.anchor.x - ad.x * 1.3, att.r.anchor.y - ad.y * 1.3); snapFace(f);
    yield 0.12;
    const seq = [['Melee_Hook', 2.6, 0.27], ['Punch_Jab', 2.9, 0.2], ['Sword_Regular_A', 2.7, 0.23], ['Melee_Hook', 2.8, 0.27], ['Sword_Regular_B', 2.6, 0.37], ['Punch_Cross', 2.9, 0.3]];
    for (let i = 0; i < seq.length; i++) {
      const [clip, sp, ht] = seq[i];
      play(f, clip, { speed: sp, fade: 0.02 }); audio.whoosh(2);
      yield ht / sp; snapFace(f);
      const r = melee(f, att, 2.6, 90, { dmg: 300, kind: 'light', kb: 0.2, color: wc.clone().multiplyScalar(1.4), hs: 0.04, shake: 0.12 });
      chest(att, _a); fx.ring(_a, fwdDir3(f, _b), wc, 0.2, 1.5, 0.25);
      if (r === 'hit') att.kv.addScaledVector(V2(Math.sin(f.r.yaw), Math.cos(f.r.yaw)), 0.8);
      yield 0.06;
    }
    // redirecting palm
    play(f, 'Sword_Attack', { speed: 1.9, fade: 0.04 }); yield 0.3; snapFace(f);
    const side = Math.random() < 0.5 ? 1 : -1, fd = fwdV(f);
    melee(f, att, 2.8, 100, { dmg: 900, kind: 'launch', up: 1.6, kb: 7, color: wc.clone().multiplyScalar(1.8), hs: 0.14, shake: 0.5, noArmor: true, dir: V2(fd.x + -fd.y * side * 1.1, fd.y + fd.x * side * 1.1).normalize() });
    fx.ring(chest(att, _a), _b.set(0, 1, 0), wc, 0.3, 4.5, 0.6); fx.groundBurst(_a.set(att.r.anchor.x, groundAt(att) + 0.05, att.r.anchor.y), 30, 6, wc, 0.9, 0.3);
    yield 0.35;
  }

  function* gFission(f) {
    const o = oppOf(f);
    f.lock = true; announce(f, 'Nuclear Fission Strike');
    play(f, 'Punch_Cross', { speed: 0.5, fade: 0.08, from: 0 }); audio.charge(0.7);
    const fistC = col(0xff7a3a, 2.6);
    const orb = fx.orb({ core: 0xffffff, edge: 0xff5a1a, radius: 0.05 }); onCancel(f, () => orb.kill());
    yield* during(f, 0.62, (t, dt, u) => {
      bonePos(f, 'RightHand', orb.pos); orb.radius = 0.08 + 0.34 * u;
      fx.emit(orb.pos.x + rnd(0.7), orb.pos.y + rnd(0.7), orb.pos.z + rnd(0.7), 0, 0, 0, fistC, 0.25, 0.12, { drag: -8 });
      lightAt(orb.pos, 0xff6a2a, 3 + 10 * u, 0.1, 8); camFx.shake(0.015 + 0.05 * u);
      if (f.anim) f.anim.speed = 0.35 + 0.1 * u;
    });
    // dash + strike
    const d = dist(f, o), to = Math.max(0, d - 1.4), start = f.r.anchor.clone(), dv = V2(o.r.anchor.x - start.x, o.r.anchor.y - start.y).normalize();
    snapFace(f); if (f.anim) { f.anim.speed = 2.1; f.anim.t = 0.24; }
    camFx.fov(8); audio.whoosh(2.4);
    yield* during(f, 0.17, (t, dt, u) => {
      const ease=outExpo(u*.8); approach(f,start.x + dv.x * to * ease, start.y + dv.y * to * ease); chest(f, _a);
      fx.emit(_a.x, _a.y + rnd(0.4), _a.z, -dv.x * 7, rnd(1), -dv.y * 7, col(0xff9a50, 2.6), 0.35, 0.18); fx.sprite(_a, col(0xff7a30, 2), 1.2, 0.15);
    });
    yield 0.05;
    snapFace(f); bonePos(f, 'RightHand', _a);
    const impact = _a.clone(); orb.kill();
    const gy = groundAt(f), gp = new THREE.Vector3(f.r.anchor.x + Math.sin(f.r.yaw) * 1.2, gy + 0.05, f.r.anchor.y + Math.cos(f.r.yaw) * 1.2);
    // shockwave (always – it breaks blocks / radiates even on a whiff)
    fx.sprite(impact, col(0xffffff, 1.8), 2.2, 0.25, { grow: 1.8 }); fx.sprite(impact, col(0xff6a2a, 1.6), 3.6, 0.4, { grow: 1.4 });
    fx.ring(gp, _b.set(0, 1, 0), col(0xffffff, 1.8), 0.4, 8.5, 0.55); fx.ring(gp, _b.set(0, 1, 0), col(0xff6a20, 1.6), 0.3, 6.5, 0.8);
    fx.ring(impact, fwdDir3(f, _b), col(0xffd0a0, 2.6), 0.3, 5, 0.45);
    fx.burst(impact, 40, 12, col(0xffa060, 1.8), 0.8, 0.14); fx.groundBurst(gp, 30, 8, col(0xff8a40, 1.3), 0.9, 0.3);
    fx.ring(gp,new THREE.Vector3(0,1,0),col(0xff4212,2),.14,2.5,.62,{mode:2});
    lightAt(impact, 0xff7a30, 45, 0.6, 24); audio.boom(); camFx.shake(0.9); hud.flash('#ffd9b0', 0.35); hitstop(0.1);
    const v = o, dd = Math.hypot(v.r.anchor.x - gp.x, v.r.anchor.y - gp.z);
    if (dd < 4.5 && Math.abs(v.air - f.air) < 2.5) hit(f, v, { breakGuard:true, dmg: 2250 * (dd < 2 ? 1 : 0.7), kind: 'launch', up: 1.2, kb: 8.5, color: col(0xffb070, 3.4), shake: 0.9, hs: 0.15, noArmor: true, dir: V2(v.r.anchor.x - f.r.anchor.x, v.r.anchor.y - f.r.anchor.y).normalize() });
    yield 0.45;
  }

  function* gGate(f) {
    const o = oppOf(f);
    f.lock = true; announce(f, 'Hyperspace Gate'); f.inv = 0.5;
    const fd = fwdV(f); chest(f, _a);
    const p1 = _a.clone().addScaledVector(_b.set(fd.x, 0, fd.y), 0.9);
    const ptop = new THREE.Vector3(o.r.anchor.x, groundAt(o) + 4.2, o.r.anchor.y);
    const g1 = fx.portal(p1, _b.set(fd.x, 0, fd.y).negate(), 1.2, 2.4); const g2 = fx.portal(ptop, _c.set(0, -1, 0), 1.5, 2.4);
    onCancel(f, () => { g1.kill(); g2.kill(); });
    audio.warp(); play(f, 'Spell_Simple_Enter', { speed: 1.3, hold: true, fade: 0.06 });
    camFx.shake(0.12); fx.burst(p1, 22, 5, col(0x9f8cff, 2.6), 0.6, 0.14);
    yield 0.5;
    // dive into the gate
    setVis(f, false); onCancel(f, () => setVis(f, true)); fx.burst(p1, 30, 7, col(0xc5a8ff, 3), 0.6, 0.16); fx.sprite(p1, col(0xb090ff, 3), 3, 0.3); audio.warp();
    yield 0.18;
    // appear out of the upper gate
    f.airManual = true; f.noPush = true; f.air = 4.2;
    { const bx = f.r.anchor.x - o.r.anchor.x, bz = f.r.anchor.y - o.r.anchor.y, bl = Math.hypot(bx, bz) || 1; teleport(f, o.r.anchor.x + bx / bl * 1.3, o.r.anchor.y + bz / bl * 1.3); }
    snapFace(f); setVis(f, true);
    fx.burst(ptop, 30, 6, col(0xc5a8ff, 3), 0.6, 0.16); fx.sprite(ptop, col(0xb090ff, 3), 4, 0.3);
    play(f, 'OverhandThrow', { speed: 0.35, from: 0.12, fade: 0.05, hold: true });
    yield 0.28;
    // plunge
    if (f.anim) { f.anim.speed = 2.4; }
    audio.whoosh(2.5); camFx.fov(7);
    const a0 = f.air; yield* during(f, 0.16, (t, dt, u) => {
      f.air = lerp(a0, 0.0, u * u); chest(f, _a); fx.emit(_a.x, _a.y + 1, _a.z, rnd(1), 6, rnd(1), col(0xb090ff, 2.8), 0.4, 0.2);
    });
    f.air = 0.0; snapFace(f);
    const gp = _a.set(f.r.anchor.x, groundAt(f) + 0.05, f.r.anchor.y).clone();
    fx.ring(gp, _b.set(0, 1, 0), col(0xc5a8ff, 2.6), 0.4, 7, 0.6); fx.groundBurst(gp, 40, 8, col(0xa58cff, 2.2), 0.9, 0.35); lightAt(gp.clone().setY(1.2), 0x9a7cff, 30, 0.5, 20); audio.boom(); camFx.shake(0.7);
    hitstop(.05);
    const res = dist(f,o)>3.3?'miss':hit(f, o, { dmg: 1300, kind: 'launch', up: 9, juggle: true, kb: 1.2, color: col(0xcab0ff, 3.4), shake: 0.7, hs: 0.14, melee: false, noArmor: true, dir: V2(f.r.anchor.x - o.r.anchor.x, f.r.anchor.y - o.r.anchor.y).normalize().multiplyScalar(-1) });
    g1.kill(); g2.kill();
    if (res !== 'hit' || o.dead) { f.airManual = false; yield 0.35; return; }
    // follow up in the air
    f.airManual = true; o.juggleHold = true; onCancel(f, () => { o.juggleHold = false; });
    const a1 = f.air; audio.warp(); fx.burst(chest(f, _a), 16, 5, col(0xc5a8ff, 2.6), 0.4, 0.12);
    yield* during(f, 0.2, (t, dt, u) => { f.air = lerp(a1, Math.max(0, o.air - 0.2), outExpo(u)); approach(f,lerp(f.r.anchor.x, o.r.anchor.x - Math.sin(f.r.yaw) * 1.3, 0.3), lerp(f.r.anchor.y, o.r.anchor.y - Math.cos(f.r.yaw) * 1.3, 0.3)); snapFace(f); });
    for (const [clip, ht, dm] of [['Punch_Cross', 0.3, 520], ['Melee_Hook', 0.27, 560]]) {
      play(f, clip, { speed: 2.2, fade: 0.03 }); audio.whoosh(2.2); yield ht / 2.2; snapFace(f); f.air = lerp(f.air, Math.max(0, o.air - 0.2), 0.6);
      const landed=melee(f, o, 3, 120, { dmg: dm, kind: 'light', juggle: true, kb: 0.2, color: col(0xcab0ff, 3.2), hs: 0.05, shake: 0.15 });
      if(landed==='hit' && !o.adult){o.vy=Math.max(o.vy,1.6);o.jugT=.5;} chest(o, _a); fx.ring(_a, fwdDir3(f, _b), col(0xb090ff, 2.4), 0.2, 1.6, 0.3); yield 0.1;
    }
    // downward smash
    play(f, 'OverhandThrow', { speed: 2.0, fade: 0.04 }); yield 0.22; snapFace(f);
    o.juggleHold = false;
    const r2 = melee(f, o, 3.2, 120, { dmg: 880, kind: 'slam', kb: 1.5, color: col(0xcab0ff, 3.6), hs: 0.14, shake: 0.6, dir: V2(Math.sin(f.r.yaw), Math.cos(f.r.yaw)) });
    if (r2 === 'hit' && !o.adult) { o.vy = -20; o.jugT = 0; o.juggle = false; }
    const a2 = f.air; yield* during(f, 0.25, (t, dt, u) => { f.air = lerp(a2, 0, u*u); });
    f.air = 0; yield 0.3;
  }

  function* gSerious(f) {
    const o = oppOf(f);
    f.lock = true; announce(f, 'Mode: Serious Punch'); f.armor = true;
    play(f, 'Spell_Simple_Enter', { speed: 0.9, hold: true, fade: 0.1 }); setSpec(f, SP.garouBoth, 0.5, 6); audio.charge(1.5);
    f.airManual = true; const a0 = f.air;
    const orb = fx.orb({ core: 0xf3eaff, edge: 0x7a3cff, radius: 0.05 }); onCancel(f, () => orb.kill());
    const mid = new THREE.Vector3();
    yield* during(f, 1.45, (t, dt, u) => {
      f.air = lerp(a0, 1.2, u * u * (3 - 2 * u)); handsMid(f, mid); fwdDir3(f, _b); mid.addScaledVector(_b, 0.35); orb.pos.copy(mid); orb.radius = 0.1 + 0.62 * u*u*(3-2*u);
      for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28, rr = 3 + Math.random() * 5; fx.emit(mid.x + Math.cos(a) * rr, mid.y + (Math.random() - 0.5) * 3, mid.z + Math.sin(a) * rr, -Math.cos(a) * rr * 1.0, 0, -Math.sin(a) * rr * 1.0, col(i % 2 ? 0xb59bff : 0x6fe0ff, 2.6), 0.9, 0.12); }
      lightAt(mid, 0x8a5cff, 4 + 14 * u, 0.1, 14); camFx.shake(0.02 + 0.07 * u);
      if (Math.floor(t * 6) !== Math.floor((t - dt) * 6)) fx.ring(_a.set(f.r.anchor.x, groundAt(f) + 0.05, f.r.anchor.y), _b.set(0, 1, 0), col(0x9a7cff, 2), 0.5, 4.5, 0.7, { alpha: 0.7 });
    });
    f.armor = false;
    // fire
    snapFace(f); setSpec(f, SP.garouBoth, 1, 30); orb.kill();
    handsMid(f, mid); const dir3 = new THREE.Vector3(); fwdDir3(f, dir3);
    const radius = 1.25, len = 40, DUR = 1.5, yaw0 = f.r.yaw;
    const beam = fx.beam({ core: 0xffffff, edge: 0x7a3cff, radius, len }); f.act.projectiles=[beam]; onCancel(f, () => { beam.kill(); camFx.frame(0); }); camFx.frame(3.25, 1.0);
    audio.beam(DUR); audio.boom(); camFx.shake(0.9); camFx.fov(-9); hud.flash('#d8c8ff', 0.7);
    fx.ring(mid, dir3, col(0xcab0ff, 2.8), 0.3, 5, 0.6); fx.sprite(mid, col(0xe8d8ff, 3.4), 6, 0.5);
    let hitDone = false;
    const aim = V2();
    yield* during(f, DUR, (t, dt, u) => {
      handsMid(f, mid);
      // sweep: starts on the target, glides across the arena
      const sweep = Math.sin(u * Math.PI*2) * .135;
      const yaw = yaw0 + sweep; dir3.set(Math.sin(yaw), -0.02, Math.cos(yaw)).normalize();
      f.r.yaw = f.r.targetYaw = yaw;
      const r = radius * (t < 0.15 ? spring(t / 0.15) : u > 0.85 ? ((1 - u) / 0.15)**2 : 1) * (1 + 0.05 * Math.sin(t * 50));
      beam.radius = Math.max(0.02, r); beam.set(mid, dir3); beam.len = len;
      fx.emit(mid.x, mid.y, mid.z, dir3.x * 14 + rnd(4), rnd(4), dir3.z * 14 + rnd(4), col(0xd8c8ff, 2.8), 0.4, 0.22);
      lightAt(_a.copy(mid).addScaledVector(dir3, 3), 0x8a5cff, 18, 0.1, 16); camFx.shake(0.18);
      // wave rings on the ground along the beam
      if (Math.floor(t * 9) !== Math.floor((t - dt) * 9)) { _c.copy(mid).addScaledVector(dir3, 4 + (t * 18) % 18); _c.y = groundAt(f) + 0.05; fx.ring(_c, _d.set(0, 1, 0), col(0xb59bff, 2.2), 0.4, 3, 0.5, { alpha: 0.7 }); fx.groundBurst(_c, 6, 4, col(0x9a7cff, 2), 0.6, 0.3); }
      const o2 = oppOf(f);
      if (beamTick(f, beam, o2, dir3, mid, len, beam.radius)) {
        if (!hitDone) { hitDone = true; hit(f, o2, { dmg: 4300, kind: 'launch', up: 3, kb: 12, color: col(0xe0d0ff, 3.6), shake: 1, hs: 0.16, melee: false, noArmor: true, dir: V2(dir3.x, dir3.z).normalize() }); }
        else if (Math.floor(t * 8) !== Math.floor((t - dt) * 8)) hit(f, o2, { dmg: 140, kind: 'light', kb: 0, melee: false, shake: 0.2, hs: 0, color: col(0xe0d0ff, 3) });
        if (!o2.dead && !o2.adult && !o2.lying && !o2.inv) o2.kv.addScaledVector(V2(dir3.x, dir3.z), 24 * dt);
      }
    });
    beam.kill(); camFx.frame(0); setSpec(f, SP.garouBoth, 0, 8);
    const a1 = f.air; yield* during(f, 0.45, (t, dt, u) => { f.air = lerp(a1, 0, u * u); });
    f.air = 0; yield 0.2;
  }

  const nen=nenKit({...ctx,hit,moveBy,groundAt,play,camFx,audio,onCancel,oppOf,dist,snapFace,teleport,setVis,setSpec,announce});
  const SKILLS = {gon:nen.base, miku:idolSkills({play,oppOf,moveBy,hit,fx,audio,camFx,onCancel,groundAt,snapFace}), goku: [gKame, gMeteor, gInstant, gSpirit], garou: [gWater, gFission, gGate, gSerious] };

  const ultimate=ultimateKit({...ctx,state,audio,play,oppOf,groundAt,moveBy,teleport,hit,onCancel,snapFace,dist,cancelAct,announce});
  const modes=awakenedMoves({...ctx,audio,state,hit,play,snapFace,oppOf,dist,moveBy,teleport,groundAt,
    onCancel,cancelAct,setSpec,clearSpec,SP,setVis,announce,handsMid,gSpirit});
  const ultimates={gon:nen.adult,goku:modes.goku,garou:modes.garou,miku:ultimate.skills};
  function switchSet(f,enabled){
    f.ultimate=enabled;
    f.skills=enabled?(f.id==='gon'?vows:f.id==='miku'?setlist:awakened[f.id]):f.info.skills;
    f.cdT=f.skills.map(s=>s.cd);f.cd.fill(0);if(f.queue)f.queue.length=0;
    if(f.human)hud.setSkills(f.skills,enabled);
  }
  /* ---------- awakening ---------- */
  const inIntro=()=>F.miku.intro!=null || F.gon.intro!=null;
  function hunterIntro(f,dt){
    const t=f.intro+dt;
    state.delta=dt;
    if(f.intro<1.48 && t>=1.48){
      const pos=_a.set(f.r.anchor.x,groundAt(f)+.07,f.r.anchor.y);
      fx.ring(pos,_b.set(0,1,0),col(0xf6fbff,3),.2,6,.6);
      fx.groundBurst(pos,58,11,col(0xc3d0ff,2),.57,.18);
      fx.light(pos,0xf0fbff,18,.26,11);
      camFx.shake(.67);camFx.fov(-5);audio.drop();audio.boom();
    }
    f.intro=t;fx.update(dt);
    if(t>=2.32){
      f.intro=null;f.inv=0;f.adult=true;f.awT=ACTIVE_SECONDS;
      switchSet(f,true);releaseInputs();hud.show(true);
      hud.setHP(f.side,f.hp,f.max,true);announce(f,f.def.awakeName);
    }
  }
  function awaken(f) {
    if (!state.active || inIntro() || f.dead || state.over || f.aw < f.required || f.awT > 0) return;
    if(f.act || f.air>.05)return;
    if(f.id==='gon'){
      if(f.hp>3000)f.hp=f.max=3000;
    }else{
      f.max=f.info.health+1000;
      f.hp=Math.min(f.max,f.hp+1000);
    }
    if(f.id==='miku' || f.id==='gon'){
      releaseInputs();setGuard(f,false);
      f.beats=0;f.intro=0;f.inv=f.id==='gon'?2.32:2.8;f.r.speed=0;f.evade=f.dash=null;
      f.kv.set(0,0);f.vy=0;f.aw=0;f.wantBasic=0;f.requestDash=false;
      snapFace(f);hud.show(false);audio.rise();
      return;
    }
    setGuard(f,false);snapFace(f);
    f.awT=ACTIVE_SECONDS;f.aw=0;f.inv=.58;f.kv.set(0,0);f.evade=null;
    switchSet(f,true);announce(f,f.def.awakeName);
    awakenAura(f,fx,groundAt);
    startAct(f,function* transform(){
      const c=f.id==='goku'?crimson:violet;
      play(f,'Spell_Simple_Enter',{speed:1.8,fade:.055});
      audio.charge(.23);
      const p=new THREE.Vector3(f.r.anchor.x,groundAt(f)+.06,f.r.anchor.y);
      if(f.id==='garou')fx.portal(p,new THREE.Vector3(0,1,0),1.86,.58);
      else fx.ring(p,_b.set(0,1,0),c,.25,1.45,.62,{mode:2});
      yield .2;
      fx.ring(p,_b.set(0,1,0),c,.22,5.4,.53);
      fx.burst(chest(f,_a),58,9,c,.62,.123);fx.light(p,c,21,.46,10);
      audio.boom();camFx.shake(.41);camFx.fov(-5);hitstop(.043);
      yield .34;
    },'transform');
  }

  function introStep(f,dt){
    const enemy=oppOf(f),t=f.intro+dt;
    state.delta=dt;
    if(f.intro<1.9 && t>=1.9){
      const base=_a.set(f.r.anchor.x,groundAt(f)+.09,f.r.anchor.y);
      const up=_b.set(0,1,0);
      for(let i=0;i<3;i++)fx.ring(base,up,col(i===1?0xe12885:0x39c5bb,2),.34,5+i*2,.46+i*.18);
      fx.music.impact(base,true);fx.light(base,0x39c5bb,22,.38,10);
      camFx.shake(.86);audio.drop();
      if(!enemy.adult && !enemy.lying && dist(f,enemy)<6.5){
        cancelAct(enemy);setGuard(enemy,false);
        enemy.kv.copy(enemy.r.anchor).sub(f.r.anchor).normalize().multiplyScalar(15);
      }
    }
    if(!enemy.adult && !enemy.lying && t>=1.9){
      moveBy(enemy,enemy.kv.x*dt,enemy.kv.y*dt);enemy.kv.multiplyScalar(Math.exp(-5*dt));
    }
    f.intro=t;fx.update(dt);
    if(t>=2.8-1e-7){
      f.intro=null;f.inv=0;f.awT=ACTIVE_SECONDS;f.aw=0;switchSet(f,true);
      releaseInputs();hud.show(true);announce(f,f.def.awakeName);
    }
  }

  const mine=createMine(fx,walkable,platformHeightAt,(owner,target,pos)=>{
    audio.boom();
    hitstop(.048);
    camFx.shake(.58);
    const dir=V2(target.r.anchor.x-pos.x,target.r.anchor.y-pos.z);
    if(dir.lengthSq()<.001) fwdV(owner,dir);
    hit(owner,target,{mine:true,dmg:950,kind:'launch',up:5,kb:4,melee:false,dir:dir.normalize()});
  });
  function plant(){
    if(state.active && !inIntro() && !state.over && mine.plant(F[state.p1]))audio.charge(.32);
  }

  /* ---------- input ---------- */
  function trySkill(f, i) {
    if (f.blocking || f.dead || state.over || f.cd[i] > 0 || f.intro!=null) return false;
    const act = f.act;
    if((f.id==='miku' || f.id==='gon' && act?.connected) && act?.kind==='skill'){
      if((f.encore || f.chain+f.queue.length<(f.id==='gon'?3:4)) && f.queue.length<5 &&
         (f.encore || !f.queue.includes(i)))f.queue.push(i);
      return false;
    }
    if (act && !(act.kind === 'basic')) return false;
    f.chain=1;f.comboIdx=0;f.wantBasic=0;
    f.cd[i] = f.encore?0:f.cdT[i]; f.cdSetIdx = i;
    startAct(f, (f.ultimate?ultimates:SKILLS)[f.id][i], 'skill');
    f.act.skillIdx = i;f.act.ultimate=f.ultimate;
    if (f.human) hud.pop(i);
    return true;
  }
  function trySkillSetCD() { }
  const directions={w:[0,1],arrowup:[0,1],s:[0,-1],arrowdown:[0,-1],a:[-1,0],arrowleft:[-1,0],d:[1,0],arrowright:[1,0]};
  const keyDown = e => {
    if (!state.active || state.over || e.repeat) return; const p = F[state.p1]; if (!p) return; const k = e.key.toLowerCase();
    if(inIntro())return;
    // Preserve taps shorter than a render frame. Save the direction even when
    // the second keyup arrives before the next simulation step.
    if(directions[k]){
      const [x,y]=directions[k];
      if(p.keyTap?.x===x && p.keyTap.y===y && e.timeStamp-p.keyTap.time<295){
        p.requestDash=true;p.dashHeading={x,y};p.keyTap=null;
      }else p.keyTap={x,y,time:e.timeStamp};
    }
    if (k >= '1' && k <= '4') { const i = +k - 1; p.heldKey = p.heldKey || {}; p.held[i] = true; p.tapped = i; }
    else if (k === 'j' || k === ' ' || k === 'k') { p.wantBasic = 0.35; e.preventDefault(); }
    else if(k==='q'){
      p.requestDash=true;
      const {x,y}=readInput();p.dashHeading={x,y};
    }
    else if (k==='m') plant();
    else if (k === 'f' || (k==='g' && p.id==='miku' && p.aw>=p.required)) awaken(p);
  };
  const keyUp = e => { if (!state.active) return; const p = F[state.p1]; if (!p) return; const k = e.key.toLowerCase(); if (k >= '1' && k <= '4') p.held[+k - 1] = false; };
  addEventListener('keydown', keyDown); addEventListener('keyup', keyUp);
  const padPrev = {};
  function pollPad(p) {
    const gp = (navigator.getGamepads ? navigator.getGamepads() : []).find(g => g && g.connected); if (!gp) return;
    const map = { 2: 0, 3: 1, 1: 2, 5: 3 };
    for (const [b, i] of Object.entries(map)) { const d = gp.buttons[b] && gp.buttons[b].pressed; if (d && !padPrev[b]) { p.held[i] = true; p.tapped = i; } if (!d && padPrev[b]) p.held[i] = false; padPrev[b] = d; }
    const a = gp.buttons[0] && gp.buttons[0].pressed; if (a && !padPrev.a) p.wantBasic = 0.35; padPrev.a = a;
    const w = gp.buttons[4] && gp.buttons[4].pressed; if (w && !padPrev.w) awaken(p); padPrev.w = w;
  }

  /* ---------- AI ---------- */
  function aiThink(f, dt) {
    const o = oppOf(f); const ai = f.ai;
    if (f.ai.t > 1e8) return null;
    f.ai.t -= dt; if (f.dead || o.dead || state.over) return null;
    const d = dist(f, o);
    const busy = f.act && f.act.kind !== 'basic';
    const out = { mx: 0, mz: 0 };
    if (!busy) {
      // movement: close in, keep some spacing
      const to = V2(o.r.anchor.x - f.r.anchor.x, o.r.anchor.y - f.r.anchor.y).normalize();
      const want = f.id === 'garou' ? 2.0 : 1.9;
      if (d > want + 0.2) { out.mx = to.x; out.mz = to.y; if (ai.strafe) { out.mx += -to.y * ai.strafe * 0.4; out.mz += to.x * ai.strafe * 0.4; } }
      else if (d < want - 0.6) { out.mx = -to.x * 0.5; out.mz = -to.y * 0.5; }
    }
    if (ai.t <= 0) {
      ai.t = 0.28 + Math.random() * 0.35; ai.strafe = Math.random() < 0.3 ? (Math.random() < 0.5 ? 1 : -1) : 0;
      if (!f.act && f.aw >= f.required && f.awT <= 0 && Math.random() < 0.5){awaken(f);if(f.intro!=null)return null;}
      const free = !f.act || f.act.kind === 'basic';
      if (free && !f.stun) {
        const ready = i => f.cd[i] <= 0;
        const r = Math.random();
        if(f.id==='gon'){
          const order=f.adult?(d<7?[3,1,2,0]:[0,3]):d<2.6?[2,1,3,0]:d<8?[0,3,2]:[3];
          const slot=order.find(ready);
          if(slot!==undefined)trySkill(f,slot);
          else if(d<2.4)f.wantBasic=.3;
        }else if(f.ultimate && f.id!=='miku'){
          const order=f.id==='goku'?(d<2.4?[2,0,1,3]:[0,1,3]):(d<4?[0,2,1,3]:[1,3,2,0]);
          const slot=order.find(ready);
          if(slot!==undefined)trySkill(f,slot);
          else if(d<2.3)f.wantBasic=.3;
        }else if (f.id==='miku'){
          const slot=(f.ultimate?[3,0,1,2]:[d>3?1:2,0,3,1]).find(i=>ready(i));
          if(slot!==undefined && r<.68)trySkill(f,slot);
          else if(d<2.45)f.wantBasic=.26;
        } else if (f.id === 'goku') {
          if (d > 6 && ready(2) && r < 0.35) trySkill(f, 2);
          else if (d > 3.5 && ready(0) && r < 0.5) { trySkill(f, 0); ai.hold = 0.6 + Math.random() * 0.6; }
          else if (d < 3.6 && ready(1) && r < 0.5) trySkill(f, 1);
          else if (d > 3 && ready(3) && r < 0.2) { trySkill(f, 3); }
          else if (d < 2.3 && r < 0.75) f.wantBasic = 0.3;
        } else {
          if (d < 3 && o.act && o.act.kind !== 'react' && ready(0) && r < 0.45) trySkill(f, 0);
          else if (d < 4.5 && ready(1) && r < 0.4) trySkill(f, 1);
          else if (d > 3 && d < 9 && ready(2) && r < 0.35) trySkill(f, 2);
          else if (d > 4 && ready(3) && r < 0.3) trySkill(f, 3);
          else if (d < 2.4 && r < 0.75) f.wantBasic = 0.3;
        }
      }
    }
    return out;
  }

  /* ---------- per-frame ---------- */
  function step(t, dtReal) {
    if (!state.active) return;
    state.t = t;
    if(state.over && (!state.result || finishRound(dtReal))){state.delta=0;return;}
    if(F.gon.intro!=null){hunterIntro(F.gon,dtReal);return;}
    if(inIntro()){introStep(F.miku,dtReal);return;}
    // time scale: hitstop + KO slow-mo
    const frozen=Math.min(state.hs,dtReal);
    state.hs-=frozen;
    let dt=dtReal-frozen;
    if (dt<=0) { state.delta=0; return; }
    if (state.slow > 0) { state.slow -= dtReal; dt *= 0.3; }
    state.delta=dt;
    for(const id of [state.p1,state.p2])if(F[id].act)F[id].act.contactFrame=false;
    // Resolve expiry before either player can act, independent of player order.
    const hunter=F.gon;
    if(!state.over && hunter.adult && hunter.awT<=dt+1e-8){
      hunter.awT=0;hunter.evade=null;hunter.kv.set(0,0);hunter.vy=-9;
      kill(hunter,oppOf(hunter),{burnout:true});
      nen.burnout(hunter);
    }
    for (const id of [state.p1, state.p2]) {
      const f = F[id], r = f.r, o = oppOf(f);
      f.dt = dt;
      advanceBpm(f,dt);
      // timers
      f.inv = Math.max(0, f.inv - dt); f.comboT = Math.max(0, f.comboT - dt); if (f.comboT === 0 && !f.act) f.comboIdx = 0; f.wantBasic = Math.max(0, f.wantBasic - dt); f.jugT = Math.max(0, (f.jugT || 0) - dt);
      const rate = f.awT > 0 && !f.adult ? 1.6 : 1;
      for (let i = 0; i < 4; i++) if (f.cd[i] > 0) f.cd[i] = Math.max(0, f.cd[i] - dt * rate);
      if(f.awT>0 && !state.over){
        f.awT=Math.max(0,f.awT-dt);
        if(!f.awT && f.ultimate){
          f.max=f.info.health;f.hp=Math.min(f.hp,f.max);switchSet(f,false);
        }
      }
      // inputs
      let mx = 0, mz = 0;
      if (f.human) {
        pollPad(f);
        // Give attack and dodge presses priority over a held guard.
        const acting=f.wantBasic>0 || f.tapped!==undefined && f.cd[f.tapped]<=0 ||
          f.requestDash && !f.dashCD || f.evade;
        const guard=!acting && (keys.has('g') || keys.has('b') || f.touchGuard) && !f.act && !f.dead && !state.over && f.air<.05;
        setGuard(f,!!guard);
        if(f.blocking) {
          f.wantBasic=0;
          if(!f.anim || f.anim.ending) play(f,'Idle_Shield_Loop',{fade:.08,loop:true});
        }
        if (f.tapped !== undefined) { trySkill(f, f.tapped); f.tapped = undefined; }
        const inp = readInput();
        if(![...keys].some(k=>directions[k]))dashInput(f,inp.x,inp.y,dt);
        if(f.dashHeading){
          inp.x=f.dashHeading.x;inp.y=f.dashHeading.y;
          f.dashHeading=null;
        }
        // shift-lock: the camera sits behind the fighter looking at the opponent, the fighter always faces the opponent,
        // the stick strafes / advances / backs off relative to that view
        { const cx = o.r.anchor.x - r.anchor.x, cz = o.r.anchor.y - r.anchor.y; if (cx * cx + cz * cz > 0.09) camFwd.set(cx, 0, cz).normalize(); }
        mx = camFwd.x * inp.y - camFwd.z * inp.x; mz = camFwd.z * inp.y + camFwd.x * inp.x;
      } else {
        const a = aiThink(f, dt);
        if (a) { mx = a.mx; mz = a.mz; if (f.ai.hold > 0) { f.held[0] = true; f.ai.hold -= dt; if (f.ai.hold <= 0) f.held[0] = false; } }
      }
      if(f.intro!=null)return;
      if(f.act?.kind==='basic' && f.act.recover && f.wantBasic>0 && (f.act.airLink?f.act.airLink<8:f.comboIdx<2))cancelActDone(f);
      // start basic
      const free = !f.act && !f.dead && !state.over;
      if (free && f.wantBasic > 0) { f.wantBasic = 0; startAct(f, gBasic, 'basic'); }

      // movement
      const canMove = !f.act && !f.dead && !state.over;
      const mag = Math.min(1, Math.hypot(mx, mz));
      const speedMax = (f.adult?8.2:r.speedMax) * (f.domainSlow?.33:1) * (f.blocking?.28:1) * (f.awT > 0 ? 1.2 : 1);
      if(!state.over && advanceDash(f,mx,mz,dt,{moveBy,groundAt,fx,audio,cancelAct,walkable,camFwd,opponent:o})){
        r.targetYaw=faceTo(r,o.r.anchor.x,o.r.anchor.y);
      }else if (canMove && mag > 0.05) {
        r.speed += (mag * speedMax - r.speed) * (1 - Math.exp(-dt * 17));
        const nx = mx / mag, nz = mz / mag; r.targetYaw = faceTo(r, o.r.anchor.x, o.r.anchor.y);
        moveBy(f, nx * r.speed * dt, nz * r.speed * dt);
      } else {
        r.speed += (0 - r.speed) * (1 - Math.exp(-dt * 19));
        if (canMove) r.targetYaw = faceTo(r, o.r.anchor.x, o.r.anchor.y);
      }
      if (f.act && f.lock) r.targetYaw = faceTo(r, o.r.anchor.x, o.r.anchor.y);
      if (f.act) r.speed *= Math.exp(-dt * 12);
      // dash / knockback velocities
      if (f.dash && f.dash.t > 0) { const before=f.dash.t;
        f.dash.t=Math.max(0,before-dt);
        const stride=.14*(outExpo(1-f.dash.t/.14)-outExpo(1-before/.14));
        moveBy(f,f.dash.v.x*stride,f.dash.v.y*stride); }
      if(f.wallBounce>0){
        f.wallBounce-=dt;
        if(!walkable(r.anchor.x+f.kv.x*dt,r.anchor.y+f.kv.y*dt)){
          f.wallBounce=0;f.kv.multiplyScalar(-.62);f.vy=5.6;f.air=Math.max(.05,f.air);
          fx.ring(chest(f,_a),fwdDir3(f,_b),col(0xffcc55,2),.16,2,.28);
          hitstop(.043);camFx.shake(.27);audio.hit(true);
        }
      }
      if (f.kv.lengthSq() > 0.0004) { moveBy(f, f.kv.x * dt, f.kv.y * dt); f.kv.multiplyScalar(Math.exp(-dt * 5.3)); }
      // vertical
      if (!f.airManual) {
        if (f.juggle && (f.jugT > 0 || f.juggleHold)) { f.vy *= Math.exp(-dt * 3); f.vy -= 2.2 * dt; if (f.juggleHold) f.vy = Math.max(f.vy, -0.5); }
        else f.vy -= 24 * dt;
        if (f.air > 0 || f.vy > 0) { f.air += f.vy * dt; if (f.air <= 0) { f.air = 0; if (f.vy < 0) f.vy = 0; } }
      }
      if(f.air<=0)f.airHits=0;
      // action
      const pace=f.act?.kind==='basic'?(f.adult?1.62:1.34)*scale(f):
        f.act?.kind==='skill' && !f.act.ultimate?1.08*scale(f):1;
      if(f.beatPose?.slot===4)f.beatPose.u=Math.min(1,f.beatPose.u+dt*pace/.36);
      runAct(f,dt*pace);
      // sync to rig
      r.air = f.air; r.lying = f.lying;
      updateAnim(f, dt*pace);
      sampleSwing(f,dt*pace);
    }
    if (!state.over) mine.update(dt,F[state.p2]);
    const local=F[state.p1];
    hud.dash(local.dashCD,canRecover(local),local.escapeCD);
    hud.setMine(mine.cooldown);
    hud.bpm([F[state.p1],F[state.p2]].find(f=>f.id==='miku'));
    // hud
    const p = F[state.p1];
    hud.setHP('p1', p.hp, p.max); hud.setHP('p2', F[state.p2].hp, F[state.p2].max);
    hud.setAwaken(p.awT>0?p.awT/ACTIVE_SECONDS:p.aw/p.required, p.awT > 0 ? 'active' : p.aw >= p.required ? 'ready' : 'charging',p.awT);
    hud.setCooldowns(p.cd.map((c, i) => ({ rem: c, total: p.cdT[i], hold: !p.ultimate && i === 0 && p.id === 'goku' && p.act && p.act.skillIdx === 0 ? p.holdPct || 0 : 0 })));
    fx.update(dt);
  }

  /** after the base pose has been applied for this rig */
  function overlay(id) {
    const f = F[id]; if (!f || !state.active) return;
    const rt = f.r.rt;
    if (f.prev) rt.apply(f.prev.name, f.prev.t, f.prev.w, { loop: f.prev.loop, skip: f.prev.skip });
    if (f.anim) rt.apply(f.anim.name, f.clipTime??f.anim.t, f.act?.contactFrame?1:Math.min(1, f.anim.w), { loop: f.anim.loop, skip: f.anim.skip });
    if (f.spec && f.specW > 0.005) f.r.pose.apply(f.spec(f.specW), f.specW, true);
  }

  function start(p1,p2,nextRound=false){
    if(!nextRound){state.wins={p1:0,p2:0};state.round=1;}
    else state.round++;
    state.result=null;
    const carried=Object.fromEntries(Object.values(F).map(f=>[f.id,nextRound && !f.awT && f.intro==null?f.aw:0]));
    mine.reset(); fx.clear(); camFx.frame(0);
    for(const f of Object.values(F)){f.blocking=f.touchGuard=false;f.tapped=undefined;Object.assign(f,{evade:null,flick:null,stickHeld:false,keyTap:null,dashHeading:null,dashCD:0,escapeCD:0,airHits:0,requestDash:false});}
    for (const id of Object.keys(F)) { const f = F[id]; cancelAct(f, true); Object.assign(f, { drive:0,smear:0,clipTime:null,strikeFX:null,hp:f.info.health,max:f.info.health,intro:null,adult:false,burnt:false,wallBounce:0,queue:[],chain:0,aw: carried[id], counterTrig:null, noPush:false, holdPct:0, jugT:0, awT: 0, cd: [0, 0, 0, 0], kv: V2(), vy: 0, air: 0, lock: false, lying: false, counter: false, armor: false, airManual: false, juggle: false, juggleHold: false, comboIdx: 0, comboT: 0, wantBasic: 0, held: [false, false, false, false], anim: null, prev: null, spec: null, specW: 0, dead: false, dash: null, ai: { t: 0.8, hold: 0 }, visible: true, inv: 0.1 }); f.r.c.wrap.visible = true; f.r.air = 0; f.r.lying = false; }
    F.miku.intro=null;resetIdol(F.miku);
    for(const f of Object.values(F)){
      f.human=false;switchSet(f,false);
    }
    for(const fighter of Object.values(F))fighter.domainSlow=false;
    for(const f of Object.values(F)) f.r.c.wrap.visible=f.id===p1 || f.id===p2;
    state.p1 = p1; state.p2 = p2; state.over = false; state.hs = 0; state.slow = 0; state.active = true; state.qaDone = false;
    F[p1].human = true; F[p1].side = 'p1'; F[p2].human = false; F[p2].side = 'p2';
    hud.setup({ id:p1,name: F[p1].info.name,required:F[p1].required }, { name: F[p2].info.name }, F[p1].skills);
    hud.setHP('p1', F[p1].max, F[p1].max, true); hud.setHP('p2', F[p2].max, F[p2].max, true);
    hud.round(state.round,state.wins);
    hud.setAwaken(F[p1].aw/F[p1].required,F[p1].aw>=F[p1].required?'ready':'charging');
    hud.show(true); hud.clearBanner();
  }
  function stop() { releaseInputs();hud.clearBanner();F.gon.intro=F.miku.intro=null;F.gon.adult=F.gon.burnt=false; mine.reset(); camFx.frame(0); state.active = false; for (const id of Object.keys(F)) { cancelAct(F[id], true); F[id].anim = F[id].prev = null; F[id].spec = null; F[id].r.air = 0; F[id].r.lying = false; F[id].r.c.wrap.visible = true; } fx.clear(); hud.show(false); }

  /* QA hooks: ?cast=<slot 1-4> (P1)  ?cast2=<slot> (P2)  ?hold=<seconds> keeps the key down */
  function qa(Q) {
    if (state.qaDone || !state.active) return; state.qaDone = true;
    const c1 = +Q.get('cast'), c2 = +Q.get('cast2'), hold = parseFloat(Q.get('hold') || '0');
    if (c1) { const f = F[state.p1]; trySkill(f, c1 - 1); if (hold > 0) { f.held[c1 - 1] = true; setTimeout(() => { }, 0); f.qaHold = hold; } else f.held[c1 - 1] = false; }
    if (c2) { const f = F[state.p2]; f.ai.t = 1e9; trySkill(f, c2 - 1); f.held[c2 - 1] = false; }
    if (Q.has('basic')) F[state.p1].wantBasic = 0.3;
    if (Q.has('freeze2')) F[state.p2].ai.t = 1e9;
  }
  // QA: simulated key-hold release
  const baseStep = step;

  return {
    step(t, dt) { if (state.active && state.qaPending) { } baseStep(t, dt); const p = F[state.p1]; if (p && p.qaHold !== undefined) { p.qaHold -= dt; if (p.qaHold <= 0) { p.held.fill(false); p.qaHold = undefined; } } },
    dash(){if(state.active && !inIntro())F[state.p1].requestDash=true;},
    afterPose(){
      if(state.over || inIntro())return;
      modes.afterPose(F.goku);
      if(!state.over)modes.afterPose(F.garou);
      if(!state.over)ultimate.afterPose(F.miku);
    },
    plant, overlay, start, stop, qa, awaken: () => awaken(F[state.p1]), F, state, hit,
    guard(on){const p=F[state.p1];if(p && state.active)p.touchGuard=on;},
    skillDown(i) { const p = F[state.p1]; if (!p || !state.active) return; p.held[i] = true; p.tapped = i; },
    skillUp(i) { const p = F[state.p1]; if (p) p.held[i] = false; },
    basic() { const p = F[state.p1]; if (p) p.wantBasic = 0.35; },
    get active() { return state.active; },
  };
}
