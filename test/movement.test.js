import test from 'node:test';
import assert from 'node:assert/strict';
import {walk, RADIUS} from '../src/combat.js';

const target = Object.freeze({x:0,z:0});
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, `${a} should be near ${b}`);

test('blocked movement stops the stride at contact and at the rim',()=>{
  for (const [radius,y] of [[1.04,1],[RADIUS,-1]]) {
    const pos = {x:-radius,z:0}, motion = {};
    walk(pos,target,{x:0,y},.035,motion);
    near(pos.x,-radius);
    near(motion.x,0);
    near(motion.y,0);
  }
});

test('strafing keeps lock-on distance and reverses cleanly across frame rates',()=>{
  const pos = {x:-1.04,z:0}, motion = {};
  for (const [x,hz] of [[1,60],[-1,30]]) {
    for(let i=0;i<2*hz;i++) {
      walk(pos,target,{x,y:0},2.1/hz,motion);
      near(Math.hypot(pos.x,pos.z),1.04);
      near(motion.y,0);
      assert.ok(x*motion.x>.99);
    }
  }
  near(pos.x,-1.04);
  near(pos.z,0);
});

test('diagonal approach preserves lateral movement on contact',()=>{
  const pos = {x:-1.05,z:0}, motion = {};
  walk(pos,target,{x:.6,y:.8},.035,motion);
  near(Math.hypot(pos.x,pos.z),1.04);
  near(motion.y,.01/.035);
  assert.ok(motion.x>.59 && motion.x<=.6);
});
