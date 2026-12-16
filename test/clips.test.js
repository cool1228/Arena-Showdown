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
