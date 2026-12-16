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
const lunge = 'CMU_Lunge_Punch';
const cues = {
  jab: [[0, jab]],
  combo: [[0, 'CMU_Punch_Stance'], [.18, flurry]],
  rush: [[0, lunge], [.34, flurry], [.82, cross]],
  chops: [[0, flurry], [.57, cross]],
  counter: [[0, block], [.24, 'CMU_Punch_Stance']],
  fission: [[0, 'CMU_Punch_Stance'], [.15, lunge]],
  serious: [[0, 'Punch_Enter'], [.68, cross]],
  gate: [[0, 'Jump_Loop'], [.33, 'Jump_Land']],
  blink: [[0, 'Roll'], [.17, cross]],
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
  function play(name, token, duration, owner) {
    if (key === token && instance === owner) return;
    const next = actions.get(name);
    next.reset().setEffectiveWeight(1).setEffectiveTimeScale(1);
    next.clampWhenFinished = true;
    const loop = name === 'Idle' || name.endsWith('_Loop');
    if (!loop) next.setLoop(LoopOnce, 1);
    if (duration) next.setDuration(duration);
    if (current && next !== current) next.crossFadeFrom(current, duration ? .045 : .12, false);
    next.play();
    model.dispatchEvent({ type: 'animationstart', clip: name, cue: token });
    current = next;
    key = token;
    instance = owner;
  }
  function update(p, moving, dt) {
    if (p && !p.hp) play('Death01','ko');
    else if (p?.down) play('Hit_Head','down');
    else if (p?.stun) play('Hit_Chest','hit');
    else if (p?.action) {
      const a = p.action;
      if (a.name === 'beam' && a.charge && !a.t) {
        play('Spell_Simple_Idle_Loop','charge');
      } else {
        const list = cues[a.name];
        const index = list.findLastIndex(([start]) => start <= a.t);
        const [start,name] = list[index];
        play(name, a.name + index, (list[index+1]?.[0] ?? a.duration) - start, a);
      }
    } else if (p?.guard) play(block,'guard',.2);
    else if (moving) play('Walk_Loop','walk');
    else play(idle,'idle');
    mixer.update(dt);
  }
  update(null,false,0);
  return { update };
}
