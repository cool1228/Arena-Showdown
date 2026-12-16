import { AnimationClip, AnimationMixer, LoopOnce } from 'three';

export async function loadClips(id) {
  const response = await fetch(`./assets/${id}-clips.json`);
  if (!response.ok) throw new Error(`Missing motion library for ${id}`);
  return (await response.json()).map(clip => AnimationClip.parse(clip));
}

// Imported clip cues, in seconds from the start of the combat action.
// Combat owns the damage windows. Playback never applies hits or changes locks.
const jab = 'Punch_Jab', cross = 'Punch_Cross';
const block = 'CMU_Left_Blocks', flurry = 'CMU_Left_Punch_Sequence';
const strikes = [jab,cross,'CMU_Lunge_Punch'];
const cues = {
  combo: [[0, 'CMU_Punch_Stance'], [.24, flurry], [.91, 'Punch_Enter']],
  rush: [[0, 'CMU_Punch_Stance'], [.18, flurry], [.65, jab], [.83, cross]],
  chops: [[0, 'CMU_Shuto'], [.2, flurry], [.55, cross]],
  counter: [[0, block], [.24, 'CMU_Punch_Stance']],
  fission: [[0, 'CMU_Oiduki']],
  serious: [[0, 'CMU_Punch_Stance'], [.51, 'CMU_Oiduki'], [1.38, 'Punch_Enter']],
  gate: [[0, 'Jump_Loop'], [.29, 'CMU_Shuto'], [.61, 'Jump_Land']],
  blink: [[0, 'CMU_Punch_Stance'], [.12, 'CMU_Lunge_Punch']],
  beam: [[0, 'Spell_Simple_Enter'], [.28, 'Spell_Simple_Shoot']],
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
    const phase = key?.startsWith('Classic') ? current.time : 0;
    next.reset().setEffectiveTimeScale(1);
    if (name.startsWith('Classic')) next.time = phase % next.getClip().duration;
    fadeTime = 0;
    fadeLength = duration ? Math.min(.085,duration*.35) : .14;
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
  function update(p, speed, dt, direction) {
    if (p && !p.hp) play('Death01','ko');
    else if (p?.down) play('Hit_Head','down');
    else if (p?.stun) play('Hit_Chest','hit');
    else if (p?.action) {
      const a = p.action;
      if (a.name === 'jab') {
        play(strikes[a.chain], 'strike'+a.chain, a.duration, a);
      } else if (a.name === 'beam' && a.charge && !a.t) {
        play('Spell_Simple_Idle_Loop','charge');
      } else {
        const list = cues[a.name];
        const index = list.findLastIndex(([start]) => start <= a.t);
        const [start,name] = list[index];
        play(name, a.name + index, (list[index+1]?.[0] ?? a.duration) - start, a);
      }
    } else if (p?.guard) play(block,'guard',.2);
    else if (speed > .08) {
      let walk = 'ClassicFloat_Loop';
      if (idle === 'Idle') {
        const {x,y} = direction ?? {x:0,y:1};
        walk = Math.abs(x)>Math.abs(y) ? (x>0?'ClassicRight_Loop':'ClassicLeft_Loop')
          : (y>0?'ClassicStride_Loop':'ClassicBack_Loop');
      }
      play(walk,walk);
      current.setEffectiveTimeScale(idle === 'Idle' ? Math.max(.4,speed) : 1);
    }
    else play(idle,'idle');
    fadeTime += dt;
    const remaining = Math.max(0,1-fadeTime/fadeLength);
    let weight = 1;
    for (const [action,initial] of sources) {
      if (!remaining) action.stop();
      else action.setEffectiveWeight(initial*remaining);
      weight -= initial*remaining;
    }
    if (!remaining) sources.clear();
    current.setEffectiveWeight(Math.max(0,weight));
    mixer.update(dt);
  }
  update(null,false,0);
  return { update };
}
