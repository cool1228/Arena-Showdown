import {Vector3} from 'three';
import {spring} from './energy.js';

// One placement per cooldown. Store an independent world position so the
// mine stays behind when its owner moves, warps or takes a hit.
export function createMine(fx,walkable,ground,detonate) {
  const up=new Vector3(0,1,0);
  let active=null, cooldown=0;
  function reset(){
    active?.core.kill();
    active=null;
    cooldown=0;
  }
  function plant(owner){
    if (active || cooldown>0 || owner.act || owner.blocking || owner.air>.05 || owner.dead) return;
    const {anchor,yaw}=owner.r;
    const pos=new Vector3(anchor.x,0,anchor.y);
    const front=pos.clone().addScaledVector(new Vector3(Math.sin(yaw),0,Math.cos(yaw)),1.25);
    if(walkable(front.x,front.z))pos.copy(front);
    pos.y=ground(pos.x,pos.z)+.08;
    const tint=owner.def.aura;
    const core=fx.orb({core:0xfffee5,edge:tint,radius:.02});
    core.pos.copy(pos);
    active={owner,pos,tint,core,age:0,pulse:0};
    cooldown=10;
    return true;
  }
  function update(dt,target){
    cooldown=Math.max(0,cooldown-dt);
    if(!active)return;
    const {core,owner,tint,pos}=active;
    active.age+=dt;
    const t=active.age;
    const distance=Math.hypot(target.r.anchor.x-pos.x,target.r.anchor.y-pos.z);
    const armed=t>=.45;
    const beat=1-Math.abs(Math.cos(t*5));
    core.radius=.16*spring(Math.min(t/.45,1))+.045*beat;
    core.pos.y=pos.y+.14+.08*beat;
    if((active.pulse-=dt)<=0){
      active.pulse=armed?.62:.45;
      fx.ring(pos,up,tint,.18,armed?1.5:.62,.6);
    }
    if (armed && distance<1.5 && target.air<1.1) {
      core.kill();
      active=null;
      fx.ring(pos,up,tint,.15,3.1,.46);
      fx.ring(pos,up,0xff5117,.08,1.6,.55,{mode:2});
      fx.groundBurst(pos,34,8,tint,.52,.16,{up:4,grav:8});
      fx.light(pos,0xff8835,18,.23,6);
      detonate(owner,target,pos);
    } else if(t>=6){
      core.kill();
      active=null;
    } else core.alpha=Math.min(1,(6-t)*3);
  }
  return {plant,update,reset,get cooldown(){return cooldown;}};
}
