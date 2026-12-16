import { Vector3, Quaternion, MathUtils } from 'three';

const up=new Vector3(0,1,0);
const smooth=(x,a,b)=>MathUtils.smoothstep(x,a,b);
const saved=new Map();
export function restorePose() {
  for(const [bone,rotation] of saved) bone.quaternion.copy(rotation);
  saved.clear();
}

// Pose the supplied rigs in a common fighter-local frame regardless of bind axes.
// Arm targets are [outward, up, forward] directions for upper arm and forearm.
export function poseFighter(c,p,enemy,isCPU) {
  const b=c.bones, action=p.action, name=action?.name, t=action?.t||0;
  const f=enemy.pos.clone().sub(p.pos).setY(0).normalize();
  const left=new Vector3().crossVectors(up,f);
  function worldRotation(bone,rotation,weight=1) {
    if(!saved.has(bone)) saved.set(bone,bone.quaternion.clone());
    const parent=bone.parent.getWorldQuaternion(new Quaternion());
    const change=parent.clone().invert().multiply(rotation).multiply(parent);
    bone.quaternion.premultiply(new Quaternion().slerp(change,weight));
  }
  function turn(key,axis,degrees) {
    worldRotation(b[key],new Quaternion().setFromAxisAngle(axis,degrees*Math.PI/180));
  }
  function aim(key,end,sign,dir,weight) {
    const origin=b[key].getWorldPosition(new Vector3());
    const current=b[end].getWorldPosition(new Vector3()).sub(origin).normalize();
    const goal=left.clone().multiplyScalar(sign*dir[0]).addScaledVector(up,dir[1]).addScaledVector(f,dir[2]).normalize();
    worldRotation(b[key],new Quaternion().setFromUnitVectors(current,goal),weight);
  }
  if (!p.hp || p.down) {
    const fall=p.hp?Math.min(1,p.down*5):1;
    turn('Hips',left,-76*fall);
    turn('LeftUpLeg',left,-28*fall);
    turn('RightUpLeg',left,-50*fall);
    p.pos.y-=.67*fall;
    return;
  }
  if (p.stun) {
    const k=Math.min(1,p.stun*7);
    turn('Spine',left,-23*k);
    turn('Head',left,-16*k);
    turn('Spine1',f,9*k);
    return;
  }
  if (!action && !p.guard) {
    if(isCPU && p.speed && p.id==='goku') {
      const stride=Math.sin(p.steps*4.6);
      turn('LeftUpLeg',left,24*stride);
      turn('RightUpLeg',left,-24*stride);
      turn('LeftArm',left,-16*stride);
      turn('RightArm',left,16*stride);
    }
    return;
  }
  const load=name==='beam'?t+action.charge*.85:t;
  const w=p.guard?1:smooth(load,0,.095)*smooth(action.duration-t,0,.18);
  const guard=[[.35,-.7,.65],[-.35,1,.35]];
  let arms=[guard,guard], lean=9, twist=0, bend=.06;
  if (name==='beam') {
    const out=smooth(t,.29,.46);
    twist=-46*(1-out);
    lean=14-18*out;
    bend=.13;
    arms=[1,-1].map(s=>[[.5,-.84,.25+out*4],[-.75-.45*s,.35,1+out*1.2]]);
  } else if (name==='bomb') {
    const toss=smooth(t,1.1,1.53);
    lean=-19+toss*54;
    arms=[1,-1].map(()=>[[.5,1-1.6*toss,.12+toss],[-.2,1-1.6*toss,.22+toss]]);
  } else if (name==='gate') {
    const drop=smooth(t,.31,.52);
    p.pos.y+=1.42*smooth(t,.09,.23)*(1-drop);
    lean=-14+drop*58;
    arms=[1,-1].map(()=>[[.5,1-2*drop,.32],[-.5,.84-1.65*drop,.65]]);
    turn('RightUpLeg',left,-55*w*(1-drop));
    turn('RightLeg',left,65*w*(1-drop));
  } else if (name==='counter') {
    arms=[[[.6,-.4,.7],[-.3,.3,1]],[[.8,-.6,-.2],[-.6,.7,.6]]];
    twist=-30; bend=.14;
  } else if (name) {
    const beats={rush:[.28,.42,.56,.70,.99],chops:[.10,.24,.38,.52,.68],jab:[.19],combo:[.38,.58,.80],
      blink:[.31],fission:[.42],serious:[.96]}[name];
    const heavy=name==='serious'||name==='fission';
    const i=beats.reduce((best,x,j)=>Math.abs(x-t)<Math.abs(beats[best]-t)?j:best,0);
    const delta=t-beats[i], reach=smooth(delta,heavy?-.21:-.095,0)*(1-smooth(delta,.015,heavy?.32:.12));
    const side=(i+1)%2;
    const slam=name==='rush'&&i===4;
    const chop=name==='chops';
    const cock=heavy?1.2:.4;
    twist=(side?1:-1)*((heavy?48:24)*(1-2*reach));
    lean=(name==='rush'?24:5)+reach*(slam?36:12);
    bend=heavy?.16-.1*reach:.075;
    if(slam) arms=[1,-1].map(()=>[[.4,1-1.9*reach,.55],[-.4,.9-1.8*reach,.58]]);
    else arms[side]=[[.48*(1-reach),chop?.8-reach:-.52*(1-reach),-cock+(1+cock)*reach],
      [-.32,chop?.32-reach:.7*(1-reach),.75]];
    if(name==='blink' && t<.16) arms[1]=[[.6,-.6,.5],[-.65,1,-.1]];
    if(heavy) arms[0]=[[.62,-.4,.85-reach*1.5],[-.4,.3,.85]];
  }
  p.pos.y-=bend*w;
  turn('Spine',left,lean*w);
  turn('Spine1',up,twist*w);
  turn('Neck',up,-twist*w*.65);
  for(const [i,side] of ['Left','Right'].entries()) {
    const sign=i?-1:1;
    turn(side+'UpLeg',left,-bend*155*w);
    turn(side+'Leg',left,bend*280*w);
    aim(side+'Arm',side+'ForeArm',sign,arms[i][0],w);
    aim(side+'ForeArm',side+'Hand',sign,arms[i][1],w);
  }
}
