import {MathUtils,Quaternion,Vector3,Matrix4} from 'three';

const unit=x=>MathUtils.clamp(x,0,1);
const quad=x=>1-(1-x)**2;
const expo=x=>x===1?1:1-2**(-10*x);
const back=x=>1+2.32*(x-1)**3+1.32*(x-1)**2;
const ease=x=>x*x*(3-2*x);
const V=Vector3, y=new V(0,1,0), z=new V(0,0,1);
const q=new Quaternion(),rot=new Quaternion(),stretch=new Matrix4(),inv=new Matrix4();
const strikeClips=/^(Punch_|Melee_|Sword_Regular|OverhandThrow)/;

// The combat generator owns contact time. Only the visual clock is remapped.
export function prepareSwing(f,wind,side=1){
  if(!f.act)return;
  f.act.swing={wind,age:0,after:null,side,clip:f.anim,peak:f.anim?f.anim.t+wind*f.anim.speed:0};
}
export function waitPose(f,seconds){
  const a=f.act;
  if(a?.kind==='skill' && seconds>0 && f.anim && strikeClips.test(f.anim.name) &&
     a.swing?.clip!==f.anim)prepareSwing(f,seconds,f.anim.name==='Punch_Jab'?-1:1);
}
export function contact(f,fx,tint,side,thrust=false){
  const a=f.act;
  if(!a || a.contactFrame)return;
  a.contactFrame=true;
  if(!a.swing || a.swing.clip!==f.anim || a.swing.after!==null)prepareSwing(f,.08,side);
  if(a.swing){
    a.swing.after=0;a.swing.side=side;
    if(f.anim)a.swing.peak=Math.min(f.anim.dur,Math.max(f.anim.t,a.swing.peak));
  }
  f.strikeFX={fx,tint:tint.clone(),side,thrust};
}

// Anchors and IK may move inside the generator. Sample the newly posed rig
// once, before this frame is drawn, including after a rush or a teleport.
export function finishSwing(f){
  if(!f.strikeFX)return;
  const {fx,tint,side,thrust}=f.strikeFX;
  f.strikeFX=null;
  const origin=f.r.c.bones.Spine2.getWorldPosition(new V());
  const dir=new V(Math.sin(f.r.yaw),0,Math.cos(f.r.yaw));
  fx.slash(origin,f.r.yaw,tint,side);
  if(thrust)fx.thrust(origin,dir,tint);
  // Emit on the same simulation tick, including a miss. Hits add a second
  // burst at the defender's contact point in the damage handler.
  const tip=f.id==='miku'?f.r.micTip:
    f.r.c.bones.weapon_06?.getWorldPosition(new V());
  fx.burst(tip??origin.addScaledVector(dir,.84),9,5.4,tint,.19,.073);
  fx.flush();
}
export function sampleSwing(f,dt){
  const a=f.act,s=a?.swing;
  f.drive=0;f.smear=0;f.clipTime=null;
  if(!s || s.clip!==f.anim)return;
  if(s.after===null && s.age>s.wind+.001){a.swing=null;return;}
  const hit=s.after!==null;
  const duration=Math.max(.25,s.wind+.24);
  // 15% anticipation, 20% snap, 65% hold and return. Pin the first active
  // sample to the actual impact even during hit-stop or a short cancel.
  const phase=hit?.15+.85*s.after/(duration-s.wind):.15*Math.min(.99,s.age/s.wind);
  const coil=quad(unit(phase/.15)),snap=expo(unit((phase-.15)/.2));
  const settle=back(unit((phase-.397)/.603));
  const force=hit?(1+.12*snap)*(1-settle):-.48*coil;
  f.drive=force*s.side;
  if(!hit){
    f.smear=unit(1-(s.wind-s.age-dt)/Math.max(.045,dt*3));
    f.clipTime=s.peak*.51*coil;
    s.age+=dt;
  }else{
    if(f.anim)f.clipTime=s.peak+Math.max(0,f.anim.dur-s.peak)*(.13*snap+.87*ease(unit((phase-.35)/.65)));
    s.after+=dt;
  }
}

// Anisotropic transform in the actual motion direction, around the local
// joint pivot. Restore the original TRS matrix before sampling the next pose.
export function smearAlong(node,velocity,amount){
  if(!amount || velocity.lengthSq()<1e-9)return;
  node.updateMatrix();
  const axis=velocity.clone().transformDirection(inv.copy(node.matrixWorld).invert());
  q.setFromUnitVectors(y,axis);
  stretch.makeRotationFromQuaternion(q);
  inv.copy(stretch).transpose();
  stretch.scale(new V(1-.2*amount,1+.3*amount,1-.2*amount)).multiply(inv);
  node.matrix.multiply(stretch);node.matrixAutoUpdate=false;node.matrixWorldNeedsUpdate=true;
}
export function resetSmear(node){
  if(node && !node.matrixAutoUpdate){node.matrixAutoUpdate=true;node.updateMatrix();}
}
export function bodyMotion(r,f,dt){
  const b=r.c.bones,w=r.c.wrap;
  let m=r.motion;
  if(!m || m.wrap!==w || !f){
    m=r.motion={wrap:w,yaw:r.yaw,air:0,bank:0,lag:0,velocity:0,pulse:1,pose:new Map()};
  }
  const drive=f?.drive||0,air=f?.air||0,dash=f?.evade;
  const delta=Math.atan2(Math.sin(r.yaw-m.yaw),Math.cos(r.yaw-m.yaw));
  const side=dash?dash.x*Math.cos(r.yaw)-dash.z*Math.sin(r.yaw):0;
  m.bank=MathUtils.damp(m.bank,MathUtils.clamp(delta*1.35+side*.26,-.32,.32),21,dt);
  if((dash && dash!==m.dash) || (m.air>0)!==(air>0))m.pulse=0;
  m.dash=dash;m.air=air;m.yaw=r.yaw;
  const crush=.15*Math.exp(-15*m.pulse)*Math.cos(31*m.pulse);
  m.pulse+=dt;
  const scale=w.scale.x;
  w.scale.set(scale*(1+crush),scale*(1-crush),scale*(1+crush));
  if(!f || f.dead || f.lying || f.intro!=null){m.pose.clear();return;}
  const h=Math.min(.033,dt);
  m.velocity+=((drive-m.lag)*210-22*m.velocity)*h;m.lag+=m.velocity*h;
  const blend=f.act?.contactFrame?1:1-Math.exp(-dt*46);
  function layer(key,axis,angle){
    const bone=b[key];if(!bone)return;
    let prev=m.pose.get(key);
    if(!prev){prev=new Quaternion();m.pose.set(key,prev);}
    prev.slerp(rot.setFromAxisAngle(axis,angle),blend);
    bone.quaternion.multiply(prev);
  }
  layer('Hips',y,.125*drive);
  layer('Spine',y,.17*drive);
  layer('Spine2',y,.19*drive);
  layer('LeftShoulder',y,-.16*drive);
  layer('RightShoulder',y,.14*drive);
  layer('LeftForeArm',z,.23*m.lag);
  layer('Head',y,-.15*m.lag);
  b.Spine.rotateZ(m.bank);
  b.Spine2.rotateX(.12*Math.abs(drive));
  if(f.smear && f.act?.swing && f.id!=='miku'){
    const arm=b[f.act.swing.side<0?'LeftForeArm':'RightForeArm'];
    const hand=b[f.act.swing.side<0?'LeftHand':'RightHand'];
    const pos=hand.getWorldPosition(new V());
    if(m.tip && m.hand===hand)smearAlong(arm,pos.clone().sub(m.tip),f.smear);
    m.tip=pos;m.hand=hand;
  }else m.tip=null;
}
