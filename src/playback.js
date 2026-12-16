import { contactTime } from './combat.js';
import { AnimationClip, AnimationMixer, LoopOnce } from 'three';

export async function loadClips(id) {
  const response = await fetch(`./assets/${id}-clips.json`);
  if (!response.ok) throw new Error(`Missing motion library for ${id}`);
  return (await response.json()).map(clip => AnimationClip.parse(clip));
}

// Imported clip cues, in seconds from the start of the combat action.
// Combat owns the damage windows. Playback never applies hits or changes locks.
const jab = 'Punch_Jab', cross = 'Punch_Cross';
const block = 'CMU_Left_Blocks';
const strikes = [jab,cross,'CMU_Lunge_Punch'];
// Fraction of each imported take at maximum forward wrist extension.
const reach = {Punch_Jab:.25, Punch_Cross:.29, CMU_Lunge_Punch:.56, CMU_Oiduki:.99};
const smooth = x=>x*x*(3-2*x);
const cues = {
  dash: [[0,'Jump_Loop'],[.16,'Jump_Land']],
  counter: [[0, block], [.24, 'CMU_Punch_Stance']],
  gate: [[0, 'Jump_Loop'], [.29, 'CMU_Shuto'], [.61, 'Jump_Land']],
  bomb: [[0, 'Spell_Simple_Enter'], [.5, 'Spell_Simple_Idle_Loop'], [1.28, 'Spell_Simple_Shoot']],
};

export function bindClips(model, clips, idle) {
  const mixer = new AnimationMixer(model);
  const actions = new Map(clips.map(clip => [clip.name, mixer.clipAction(clip)]));
  for (const timeline of Object.values(cues)) {
    for (const [,name] of timeline) if (!actions.has(name)) throw new Error('Missing clip ' + name);
  }
  mixer.addEventListener('finished', ({ action }) => {
    if (action === current) model.dispatchEvent({ type: 'animationend', clip: action.getClip().name, cue: key });
  });
  let current, key, instance;
  let fadeTime = 0, fadeLength = 0;
  const sources = new Map();
  function play(name, token, duration, owner) {
    if (key === token && instance === owner) return;
    const next = actions.get(name);
    // Retain actual blend weights if a hit interrupts an unfinished transition.
    // A fresh crossFadeFrom would otherwise flash a partial bind pose.
    sources.clear();
    for (const action of actions.values()) {
      if (action !== next && action.isScheduled()) sources.set(action,action.getEffectiveWeight());
    }
    next.reset().setEffectiveTimeScale(1);
    fadeTime = 0;
    fadeLength = duration ? Math.min(.065,duration*.28) : .105;
    next.clampWhenFinished = true;
    const loop = name === 'Idle' || name.endsWith('_Loop');
    if (!loop) next.setLoop(LoopOnce, 1);
    if (duration) next.setDuration(duration);
    if (name === "Idle") next.setEffectiveTimeScale(.65);
    next.play();
    model.dispatchEvent({ type: 'animationstart', clip: name, cue: token });
    current = next;
    key = token;
    instance = owner;
  }
  // All four steps share one clock. A diagonal input changes weights,
  // never the phase of either foot. The ready stance has its own clock.
  const gait = ['Stride','Back','Left','Right'].map(k=>actions.get('Classic'+k+'_Loop'));
  const ready = actions.get('ClassicReady_Loop');
  const blend = gait.map(()=>0);
  let phase = 0;
  function locomotion(speed, dt, direction) {
    const {x,y} = direction ?? {x:0,y:speed};
    const total = Math.abs(x)+Math.abs(y);
    const moving = speed > .03;
    const weights = [Math.max(y,0),Math.max(-y,0),Math.max(-x,0),Math.max(x,0)];
    const gain = key === 'locomotion' ? 1-Math.exp(-23*dt) : 1;
    if (key !== 'locomotion') {
      play('ClassicReady_Loop','locomotion');
      ready.setEffectiveWeight(0);
      for (const action of gait) {
        sources.delete(action);
        action.reset().setEffectiveWeight(0).play();
      }
    }
    const duration = gait[0].getClip().duration;
    phase = (phase + speed*dt) % duration;
    let sum = 0;
    gait.forEach((action,i)=>{
      action.time = phase;
      action.paused = true;
      const target = moving && total ? weights[i]/total : 0;
      blend[i] += gain*(target-blend[i]);
      action.setEffectiveWeight(blend[i]);
      sum += blend[i];
    });
    ready.setEffectiveWeight(Math.max(0,1-sum));
  }
  function update(p, speed, dt, direction) {
    if (p && !p.hp) play('Death01','ko');
    else if (p?.down) {
      // Use the imported fall in place, hold the grounded pose, then recover
      // through the same take. The combat timer owns the entire sequence.
      play('Death01','down',p.fallDuration);
      const elapsed=p.fallDuration-p.down;
      const fall=Math.min(1,elapsed/.43);
      const recovery=smooth(Math.min(1,p.down/.28));
      current.paused=true;
      current.time=current.getClip().duration*.74*Math.min(fall,recovery);
    }
    else if (p?.stun) play('Hit_Chest','hit');
    else if (p?.action) {
      const a = p.action;
      if (['jab','smash','rush','combo','chops','blink','fission','serious'].includes(a.name)) {
        const index = contactTime(a,a.next) ? a.next : a.next-1;
        const hit = contactTime(a,index);
        const start = index===1 ? 0 : contactTime(a,index-1);
        const end = contactTime(a,index+1) ?? a.duration;
        const heavy = ['smash','fission','serious'].includes(a.name);
        const name = heavy ? 'CMU_Oiduki' : a.name==='jab' ? strikes[a.chain] :
          contactTime(a,index+1) ? strikes[(index-1)%2] : 'CMU_Lunge_Punch';
        // Keep the contact pose through hit-stop. Only start the following
        // swing once the previous impact has actually been displayed.
        const n = a.next>1 && a.t-start<.025 && index>1 ? index-1 : index;
        const clip = n===index ? name : strikes[(n-1)%2];
        play(clip, a.name+n, hit-start, a);
        const extension = reach[clip];
        const u = Math.min(1,(a.t-start)/(hit-start));
        const recovery = smooth(Math.max(0,Math.min(1,(a.t-hit)/(end-hit))));
        const phase = n!==index ? extension : a.t<=hit ?
          extension*(.18*u+.82*u**3) :
          // The straight punch ends fully extended. Retract along its take.
          heavy ? extension*(1-.65*recovery) : extension+(1-extension)*recovery;
        current.paused = true;
        current.time = phase*current.getClip().duration;
      } else if (a.name === 'beam') {
        // Keep the gathered hands together until the last 75 ms of startup.
        if (a.t<.385) play('Ki_Gather','charge',.6,a);
        else play('Ki_Release','beamRelease',.665,a);
      } else {
        const list = cues[a.name];
        const index = list.findLastIndex(([start]) => start <= a.t);
        const [start,name] = list[index];
        play(name, a.name + index, (list[index+1]?.[0] ?? a.duration) - start, a);
      }
    } else if (p?.guard) play(block,'guard',.2);
    else if (p && ready) locomotion(speed, dt, direction);
    else if (speed > .08) play('ClassicFloat_Loop','float');
    else play(idle,'idle');
    fadeTime += dt;
    const remaining = 1-smooth(Math.min(1,fadeTime/fadeLength));
    let weight = 1;
    for (const [action,initial] of sources) {
      if (!remaining) action.stop();
      else action.setEffectiveWeight(initial*remaining);
      weight -= initial*remaining;
    }
    if (!remaining) sources.clear();
    if (key === 'locomotion') {
      for (const action of gait) action.setEffectiveWeight(action.weight*weight);
      ready.setEffectiveWeight(ready.weight*weight);
    } else current.setEffectiveWeight(Math.max(0,weight));
    mixer.update(dt);
  }
  update(null,false,0);
  return { update };
}
