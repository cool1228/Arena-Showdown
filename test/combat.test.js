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

test('dash cancels recovery only, consumes one cooldown and stays in bounds',()=>{
  const f=setup();
  f.strike(true); f.strike(false);
  f.dash({x:1,y:0});
  assert.equal(f.hero.action.name,'jab');
  f.run(.16);
  f.dash({x:1,y:0});
  assert.equal(f.hero.action.name,'dash');
  f.run(.3);
  assert.ok(f.hero.pos.z>.8);
  assert.ok(f.dashCD>0);
  f.dash({x:-1,y:0});
  assert.equal(f.hero.action,null);
  f.run(1);
  f.hero.pos.x=-RADIUS;
  f.hero.pos.z=0;
  f.dash({x:0,y:-1});
  f.run(.3);
  assert.equal(f.hero.pos.x,-RADIUS);
});

test('smash follows a connected jab, breaks guard and launches exactly once',()=>{
  const f=setup();
  f.strike(true); f.strike(false); f.run(.16);
  f.cpu.guard=true;
  f.smash();
  f.run(.28);
  assert.equal(f.cpu.hp,14100-490);
  f.run(.17);
  assert.equal(f.cpu.guard,false);
  assert.ok(f.cpu.air>0);
  f.run(.65);
  assert.equal(f.cpu.air,0);
  assert.equal(f.cpu.hp,14100-490-1120);
});

test('beam locks before firing and misses a target that clears its width',()=>{
  const f=setup('goku',2);
  f.use(0); f.release(); f.run(.36);
  f.cpu.pos.z=1;
  f.run(.5);
  assert.equal(f.cpu.hp,f.cpu.data.health);
});

test('dash evades an active strike but cannot escape existing stun',()=>{
  const f=setup();
  f.cpu.action={name:'combo',t:.32,next:1,duration:1.12};
  f.dash({x:0,y:1});
  f.run(.1);
  assert.equal(f.hero.hp,f.hero.data.health);
  f.run(.25);
  assert.ok(f.hero.stun>0);
  f.dashCD=0;
  f.dash({x:0,y:-1});
  assert.equal(f.hero.action,null);
});

test('both ranged finishers knock back, land once and recover before moving',()=>{
  for (const [id,slot] of [['goku',0],['garou',3]]) {
    const cues=[];
    const f=createFight(id,id==='goku'?'garou':'goku',{x:-1,z:0},{x:1,z:0},name=>cues.push(name));
    f.ai=false;
    f.use(slot);
    f.release();
    let airborne=false, grounded=false;
    for(let i=0;i<180;i++) {
      f.tick(1/60);
      if (f.cpu.air>0) airborne=true;
      if (airborne && f.cpu.air===0 && f.cpu.down>0) grounded=true;
      if (f.cpu.down>0) assert.ok(f.cpu.stun>=f.cpu.down);
    }
    assert.ok(grounded && f.cpu.pos.x>1);
    assert.equal(cues.filter(name=>name==='land').length,1);
    assert.equal(f.cpu.down,0);
    assert.equal(f.cpu.stun,0);
  }
});

test('a guarded beam does chip damage without a knockdown',()=>{
  const f=setup();
  f.cpu.guard=true;
  f.use(0); f.release(); f.run(.53);
  assert.equal(f.cpu.hp,14100-216);
  assert.equal(f.cpu.air,0);
  assert.equal(f.cpu.down,0);
});
