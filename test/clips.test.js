import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

for (const id of ['goku','garou']) {
  test(id + ' clip tracks bind to the supplied model', () => {
    const model = readFileSync('assets/' + id + '.glb');
    const json = JSON.parse(model.toString('utf8',20,20+model.readUInt32LE(12)));
    const names = new Set(json.nodes.map(node => node.name?.replaceAll(':','')));
    const clips = JSON.parse(readFileSync('assets/' + id + '-clips.json'));
    assert.ok(clips.some(c => c.name === 'CMU_Left_Blocks'));
    for (const clip of clips) {
      assert.ok(clip.duration > 0 && clip.tracks.length > 0);
      for (const track of clip.tracks) {
        const [bone,property] = track.name.split('.');
        assert.ok(names.has(bone),track.name);
        assert.ok(track.values.every(Number.isFinite));
        assert.equal(track.values.length,track.times.length*(property === 'position' ? 3 : 4));
      }
    }
  });
}

test('the original locomotion and martial arts clips are available on the right rigs',()=>{
  for (const id of ['goku','garou']) {
    const clips = JSON.parse(readFileSync('assets/'+id+'-clips.json'));
    const names = new Set(clips.map(clip=>clip.name));
    const locomotion = id === 'goku' ? ['Stride','Back','Left','Right'] : ['Float','Rest'];
    for(const motion of locomotion) assert.ok(names.has('Classic'+motion+'_Loop'));
    for(const name of ['CMU_Shuto','CMU_Oiduki','CMU_Lunge_Punch']) assert.ok(names.has(name));
    assert.ok(!names.has('Walk_Loop'));
  }
});

test('Goku battle locomotion stays centered and loops seamlessly on one clock',()=>{
  const clips = JSON.parse(readFileSync('assets/goku-clips.json'));
  const loops = clips.filter(c=>c.name.startsWith('Classic'));
  assert.ok(loops.some(c=>c.name==='ClassicReady_Loop'));
  for (const clip of loops) {
    assert.equal(clip.duration,loops[0].duration);
    const hips = clip.tracks.find(t=>t.name==='mixamorigHips_01.position');
    assert.ok(hips.values.every((v,i)=>i%3===1 || v===0));
    for (const track of clip.tracks) {
      const size = track.name.endsWith('position') ? 3 : 4;
      assert.deepEqual(track.values.slice(0,size),track.values.slice(-size),clip.name+' '+track.name);
    }
  }
});

test('Garou keeps a low hover above the resting hip track',()=>{
  const clips=JSON.parse(readFileSync('assets/garou-clips.json'));
  function heights(name) {
    return clips.find(c=>c.name===name).tracks.find(t=>t.name.endsWith('.position')).values.filter((v,i)=>i%3===1);
  }
  const rest=heights('ClassicRest_Loop'), hover=heights('ClassicFloat_Loop');
  const mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
  const lift=mean(hover)-mean(rest);
  assert.ok(lift>10 && lift<25);
  assert.equal(hover[0],hover.at(-1));
});
