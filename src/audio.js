// Kenney CC0 samples. Fetch early, unlock the audio device on a user gesture.
const samples = {
  jab:'impactPunch_medium_000', cross:'impactPunch_medium_001', chop:'impactPunch_medium_003',
  heavy:'impactPunch_heavy_002', ground:'impactSoft_heavy_000', guard:'impactMetal_medium_000',
  beam:'laser3', dash:'phaseJump2', rise:'phaserUp3', warp:'phaserDown3', awake:'powerUp3'
};
export function createAudio() {
  const buffers = {}, voices = new Set();
  let context, mix, muted=false, index=0, charge;
  const files=Object.entries(samples).map(async ([name,file])=>{
    const response=await fetch('./assets/audio/'+file+'.mp3');
    if (!response.ok) return;
    return [name,await response.arrayBuffer()];
  });
  const loaded=Promise.allSettled(files);
  function unlock() {
    if (!window.AudioContext) return;
    if (!context) {
      context=new AudioContext({latencyHint:'interactive'});
      mix=context.createGain();
      mix.gain.value=muted?0:.52;
      mix.connect(context.createDynamicsCompressor()).connect(context.destination);
      loaded.then(results=>results.forEach(({value})=>{
        if (value) context.decodeAudioData(value[1]).then(b=>buffers[value[0]]=b).catch(()=>{});
      }));
    }
    if (context.state==='suspended') context.resume().catch(()=>{});
  }
  for (const event of ['pointerdown','keydown','touchend']) addEventListener(event,unlock,{capture:true});
  function play(name,volume=1,rate=1) {
    if (muted || !buffers[name] || context.state!=='running') return;
    if (voices.size>=12) voices.values().next().value.stop();
    const voice=context.createBufferSource(), gain=context.createGain();
    voice.buffer=buffers[name];
    voice.playbackRate.value=rate;
    gain.gain.value=volume;
    voice.connect(gain).connect(mix);
    voices.add(voice);
    voice.onended=()=>voices.delete(voice);
    voice.start();
    return voice;
  }
  function reset() {
    for (const v of voices) v.stop();
    voices.clear();
    charge=null;
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden) reset();});
  function cue(name,heavy) {
    switch(name) {
      case 'windup': charge=play('rise',.52,.55); break;
      case 'hit':
        if (heavy) { play('heavy',1,.89); play('ground',.68,.75); }
        else play(['jab','cross','chop'][index++%3],.86);
        break;
      case 'counter': case 'guard': play('guard',.54,1.17); break;
      case 'land': play('ground',1,.83); break;
      case 'gate': case 'blink': play('warp',.48,1.25); break;
      case 'dash': play('dash',.46,1.42); break;
      case 'awake': play('awake',.54); break;
      case 'beam': case 'serious':
        charge?.stop();
        play('beam',.74,name==='beam'?1.18:.76);
        break;
      case 'bomb': case 'fission': play('heavy',1,.62); play('warp',.47,.7); break;
    }
  }
  return {cue,reset,toggle(){
    muted=!muted;
    if (mix) mix.gain.value=muted?0:.52;
    if (muted) reset();
    else play('rise',.35,1.8);
    return muted;
  }};
}
