import test from 'node:test';
import assert from 'node:assert/strict';
import { createFight, RADIUS } from '../src/combat.js';

function setup(id='goku',range=1.18) {
  const f=createFight(id,id==='goku'?'garou':'goku',{x:0,z:0},{x:range,z:0});
  f.ai=false;
  f.run=seconds=>{for(let i=0;i<Math.round(seconds*60);i++) f.tick(1/60);};
  return f;
}
for (const [id,cooldowns] of [['goku',[15,12,18,25]],['garou',[14,16,18,26]]]) {
  cooldowns.forEach((seconds,slot)=>test(id+' slot '+(slot+1),()=>{
    const f=setup(id);
    if(id==='garou' && slot===0) { f.ai=true; f.run(2); }
    f.use(slot);
    assert.equal(f.hero.cd[slot],seconds);
    f.release();
    f.run(2.5);
    assert.ok(f.cpu.hp<f.cpu.data.health);
    assert.equal(f.hero.hp,f.hero.data.health);
    f.use(slot);
    assert.equal(f.hero.action,null);
    assert.ok(Math.abs(f.cpu.pos.x)<=RADIUS);
  }));
}
test('beam scales with hold, fires automatically and recharges',()=>{
  const tap=setup('goku',3), full=setup('goku',3);
  tap.use(0); tap.release(); tap.run(2);
  full.use(0); full.run(2);
  assert.equal(tap.cpu.hp-full.cpu.hp,900);
  full.run(13.1); full.use(0);
  assert.equal(full.hero.action.name,'beam');
});
test('instant transmission escapes a combo and leaves room at the edge',()=>{
  const f=setup('goku',RADIUS);
  f.hero.stun=.5;
  f.use(1);
  assert.equal(f.hero.action,null);
  f.use(2); f.run(.21);
  assert.ok(f.hero.pos.x>f.cpu.pos.x+1);
  assert.ok(f.hero.pos.x<=RADIUS);
});
test('counter expires, fission misses at distance and breaks guard nearby',()=>{
  const f=setup('garou',3.4);
  f.use(0); f.run(1.5);
  f.use(1); f.run(1);
  assert.equal(f.cpu.hp,f.cpu.data.health);
  const near=setup('garou');
  near.cpu.guard=true;
  near.use(1); near.run(.55);
  assert.equal(near.cpu.guard,false);
  assert.equal(near.cpu.hp,15200-2650);
});
test('spirit bomb targets a fixed area',()=>{
  const f=setup();
  f.use(3); f.cpu.pos.x=-2; f.run(2);
  assert.equal(f.cpu.hp,f.cpu.data.health);
});
test('guard reduces incoming damage',()=>{
  const f=setup();
  f.ai=true; f.blocking=true; f.run(3.3);
  assert.equal(f.hero.hp,15200-47-47-83);
});
test('awakening, knockout and input lock',()=>{
  const f=setup();
  f.hero.meter=100; f.use(4);
  assert.equal(f.hero.boost,10);
  f.cpu.hp=600;
  f.attack=true; f.run(.3);
  assert.equal(f.cpu.hp,0);
  assert.ok(f.over);
  f.use(1); assert.equal(f.hero.cd[1],0);
});
test('a quick strike tap between updates still lands',()=>{
  const f=setup();
  f.strike(true);
  f.strike(false);
  f.run(.5);
  assert.equal(f.cpu.hp,14100-490);
});

test('strike chain buffers one late tap and finishes with knockback',()=>{
  const f=setup();
  f.strike(true); f.strike(false);
  f.run(.34);
  f.strike(true); f.strike(false);
  f.run(.15);
  assert.equal(f.hero.action.chain,1);
  f.strike(true);
  f.run(.45);
  assert.equal(f.hero.action.chain,2);
  f.strike(false);
  f.run(.4);
  assert.equal(f.cpu.hp,14100-3*490);
  assert.ok(f.cpu.pos.x>2);
});

test('guard interrupts the queued strike without bypassing recovery',()=>{
  const f=setup();
  f.strike(true); f.run(.36);
  f.strike(true); f.strike(false);
  f.blocking=true;
  f.run(.3);
  assert.equal(f.hero.action,null);
  assert.equal(f.hero.guard,true);
});
