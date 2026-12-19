import {smearAlong,resetSmear} from './motion.js';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const V=T.Vector3, Q=T.Quaternion, up=new V(0,1,0);
const point=b=>b.getWorldPosition(new V());
const ease=x=>T.MathUtils.smoothstep(x,0,1);
const map={Chest:'Spine2',Hand:'Hand',UpperArm:'Arm',Forearm:'ForeArm',Clavicle:'Shoulder',
  Thigh:'UpLeg',Shin:'Leg',Foot:'Foot',Toe:'ToeBase'};

// The supplied GLB has one skeleton, with a separate skinned draw per pleat,
// stud and lash. Batch compatible pieces without touching the original file.
export function prepareIdol(model){
  const parts=new Map(), extra=[], faces=[];
  model.updateMatrixWorld(true);
  model.traverse(n=>{
    if(n.isBone){
      if(/^(Index|Middle|Ring|Little)_/.test(n.name))n.rotateX(-.93);
      if(/^Thumb_/.test(n.name))n.rotateY(n.name.includes('_L')?.34:-.34);
      const [key,side]=n.name.split('_');
      if(map[key])n.name=(side==='L'?'Left':side==='R'?'Right':'')+map[key];
      if(['Tail','Tie','Locks'].includes(key))extra.push({bone:n,key,side,index:Number(n.name.split('_')[2]||n.name.split('_')[1]),rest:n.quaternion.clone()});
    }
    if(!n.isSkinnedMesh)return;
    if(n.morphTargetDictionary?.Wink!==undefined)faces.push(n);
    const cloth=/pleat|knife|skirt|stud|waist/i.test(n.name);
    const key=[n.material.uuid,n.parent.uuid,cloth,n.matrixWorld.elements.join(),Object.keys(n.geometry.attributes).join()].join(':');
    if(!parts.has(key))parts.set(key,{cloth,nodes:[]});
    parts.get(key).nodes.push(n);
  });
  const sway={value:0};
  for(const {nodes,cloth} of parts.values()){
    const [first,...others]=nodes;
    if(!first.morphTargetInfluences && others.length && others.every(n=>!n.morphTargetInfluences && n.bindMatrix.equals(first.bindMatrix) && n.skeleton===first.skeleton)){
      const merged=mergeGeometries(nodes.map(n=>n.geometry));
      if(merged){first.geometry=merged;others.forEach(n=>n.removeFromParent());}
    }
    if(cloth)for(const n of nodes){
      n.material=n.material.clone();
      n.material.onBeforeCompile=shader=>{
        shader.uniforms.pleatSway=sway;
        shader.vertexShader='uniform float pleatSway;\n'+shader.vertexShader.replace('#include <skinning_vertex>',`
          #include <skinning_vertex>
          float hem=1.-smoothstep(.58,.78,position.y);
          transformed.x+=hem*pleatSway*(.026+.006*sin(position.z*72.));
          transformed.z+=hem*abs(pleatSway)*position.z*.12;
        `);
      };
    }
  }
  return {extra,sway,faces};
}

function aim(bone,tip,target){
  const p=point(bone),parent=bone.parent.getWorldQuaternion(new Q());
  const delta=new Q().setFromUnitVectors(point(tip).sub(p).normalize(),target.clone().sub(p).normalize());
  bone.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent));
  bone.updateWorldMatrix(false,false);
}

// Analytic two-link IK keeps elbows below the grip. The staff is rigid and
// remains a separate scene node so armature scaling cannot change its length.
function grip(b,side,target,pole){
  const arm=b[side+'Arm'],fore=b[side+'ForeArm'],hand=b[side+'Hand'];
  const shoulder=point(arm),a=point(fore).distanceTo(shoulder),l=point(hand).distanceTo(point(fore));
  const dir=target.clone().sub(shoulder),d=T.MathUtils.clamp(dir.length(),.04,a+l-.0001);
  dir.normalize();
  const x=(a*a-l*l+d*d)/(2*d);
  pole.addScaledVector(dir,-pole.dot(dir)).normalize();
  const elbow=shoulder.clone().addScaledVector(dir,x).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-x*x)));
  aim(arm,fore,elbow);
  aim(fore,hand,target);
}

export function createPerformer(r,staff,cloth,fx){
  const {bones:b,wrap}=r.c;
  const springs=cloth.extra.map(x=>({...x,value:0,velocity:0}));
  let turn=0,previousYaw=0,motion=0,stance=0,prevPos=null;
  const mic=new V(),cap=new V();
  let previousSlot,transition=1;
  const fromPoint=new V(),fromAxis=new V();
  r.micTip=mic;
  function pose(t,dt,f){
    const beat=t*Math.PI*4;
    r.rt.apply('Idle_Loop',t*.88,1,{loop:true});
    if(r.moveW>.001) r.rt.apply('Jog_Fwd_Loop',r.phase/(2*Math.PI)*r.rt.dur('Jog_Fwd_Loop'),r.moveW,{loop:true,hips:false});
    const idle=(1-r.moveW)*(f?.act||f?.blocking?0:1);
    const blink=Math.max(0,1-Math.abs(t%3-1.6)*13);
    const singing=f?.beatPose?.slot===0 || f?.intro>1;
    const expression={Happy:idle*.55,Wink:idle*Math.max(0,1-Math.abs(t%4-.68)*6),
      Blink_L:blink,Blink_R:blink,Determined:f?.blocking||f?.act?.kind==='basic'?.75:0,
      A:singing?.72:0,Excited:singing?.48:0};
    for(const face of cloth.faces){
      const w=face.morphTargetInfluences;
      for(const key in expression){
        const i=face.morphTargetDictionary[key];
        if(i!==undefined)w[i]=T.MathUtils.damp(w[i],expression[key],26,dt);
      }
    }
    stance=T.MathUtils.damp(stance,idle,16,dt);
    if(f?.evade)b.Spine2.rotateX(.32*Math.sin(Math.PI*f.evade.t));
    b.Head.rotateZ(.075*Math.sin(beat*.5)*stance);
    b.Spine2.rotateY(.15*Math.sin(beat*.5+.4)*stance);
    b.LeftFoot.rotateY(-.22*stance);
    b.RightFoot.rotateX(.17*stance*Math.max(0,Math.sin(beat)));
    for(const side of ['Left','Right']){
      const bend=stance*(.12+.07*Math.cos(beat));
      b[side+'UpLeg'].rotateX(-bend);
      b[side+'Leg'].rotateX(2*bend);
    }
  }
  const lastTip=new V();
  function finish(t,dt,f,ground){
    resetSmear(staff);
    const beat=t*Math.PI*4, a=f?.beatPose, u=a?.u||0;
    const spin=a?.slot===1||a?.slot===2;
    // Accelerate the baton through each of the four programmed impact beats.
    let turnPhase=spin?ease(u/.8):0;
    if(spin && !f.ultimate){
      const beats=[0,.14,.31,.48,.66,.82];
      const i=beats.findIndex(t=>t>u);
      if(i>0){
        const progress=(u-beats[i-1])/(beats[i]-beats[i-1]);
        turnPhase=(i-1+.25*progress+.75*progress**3)/5;
        if(f.act?.contactFrame)turnPhase=(i-1)/5;
      }
    }
    const twist=turnPhase*Math.PI*2;
    wrap.rotation.y+=twist;
    const yaw=r.yaw+twist;
    const side=new V(Math.cos(yaw),0,-Math.sin(yaw));
    const forward=new V(Math.sin(yaw),0,Math.cos(yaw));
    const delta=Math.atan2(Math.sin(yaw-previousYaw),Math.cos(yaw-previousYaw));
    previousYaw=yaw;
    turn=T.MathUtils.damp(turn,T.MathUtils.clamp(delta/Math.max(dt,.01)*.13,-1,1),11,dt);
    const speed=prevPos?prevPos.distanceTo(r.anchor)/Math.max(dt,.01):0;
    prevPos=r.anchor.clone();
    motion=T.MathUtils.damp(motion,Math.min(1,speed/5),10,dt);
    cloth.sway.value=.4*Math.sin(beat*.5)+turn+motion*.25;
    for(const s of springs){
      const i=s.index,sign=s.side==='L'?1:-1;
      const drive=.022*Math.sin(beat*.52-i*.27)+sign*.012*Math.sin(beat-i*.33)-turn*.11;
      const target=s.key==='Tail'?drive:drive*1.4;
      const h=Math.min(dt,.033);
      s.velocity+=(target-s.value)*150*h;
      s.velocity*=Math.exp(-15*h);s.value+=s.velocity*h;
      s.bone.quaternion.copy(s.rest);
      s.bone.rotateZ(s.value);
      s.bone.rotateX((s.key==='Tail'?.04:.07)*(motion+.36*Math.cos(beat-i*.38)));
    }
    wrap.updateMatrixWorld(true);
    const center=point(b.LeftArm).lerp(point(b.RightArm),.5);
    let tilt=.79+.075*Math.sin(beat),azimuth=.06,high=-.18,reach=.267;
    const envelope=Math.sin(Math.PI*u);
    if(f?.blocking){tilt=1.1;high=.02;reach=.32;}
    switch(a?.slot){
      case 0: tilt-=.67*envelope;azimuth+=1.46*envelope;high+=.12*envelope;break;
      case 1: tilt+=4*Math.PI*turnPhase;high+=.15*envelope;break;
      case 2: tilt*=1-envelope;high+=.48*envelope;reach-=.14*envelope;break;
      case 3: {
        const slam=ease((u-.29)/.26)*(1-ease((u-.64)/.34));
        tilt+=(Math.PI/2-tilt)*slam;
        high+=.31*Math.sin(Math.PI*Math.min(1,u/.5))*(1-slam);
        high=T.MathUtils.lerp(high,ground+.8-center.y,slam);
        reach-=.13*slam;break;
      }
      case 5: tilt=.26;azimuth=.1;high=-.27;break;
      case 6: tilt*=1-u;azimuth+=1.51*u;high+=.15*u;break;
      case 4: {
        const sweep=f.drive||0;
        tilt-=.74*Math.abs(sweep);azimuth+=1.46*sweep;high+=.13*Math.abs(sweep);
        break;
      }
    }
    const axis=side.clone().multiplyScalar(Math.cos(azimuth)*Math.cos(tilt))
      .addScaledVector(forward,Math.sin(azimuth)*Math.cos(tilt)).addScaledVector(up,Math.sin(tilt));
    center.addScaledVector(forward,reach).addScaledVector(up,high);
    const sing=f?.intro!=null?ease((f.intro-.78)/.7)*(1-ease((f.intro-2.15)/.63)):0;
    if(sing){
      axis.lerp(side.clone().multiplyScalar(.47).addScaledVector(up,.88).addScaledVector(forward,-.15).normalize(),sing).normalize();
      center.lerp(point(b.Head).addScaledVector(forward,.18).addScaledVector(up,.016).addScaledVector(axis,-.75),sing);
    }
    if(f?.laser?.aim.lengthSq()>.1){
      axis.lerp(f.laser.aim,u).normalize();
    }
    // A buffered cancel may cut the recovery short. Carry the previous grip
    // through the first few frames instead of teleporting the wrist targets.
    if(previousSlot!==a?.slot){
      previousSlot=a?.slot;
      fromPoint.copy(staff.position);
      fromAxis.copy(up).applyQuaternion(staff.quaternion);
      transition=fromPoint.distanceTo(center)<.55?0:1;
    }
    transition=Math.min(1,transition+dt/.075);
    if(f?.act?.contactFrame)transition=1;
    if(transition<1){
      center.lerpVectors(fromPoint,center,ease(transition));
      axis.lerpVectors(fromAxis,axis,ease(transition)).normalize();
    }
    const down=f?.lying || f?.dead;
    if(down){axis.copy(side);center.copy(point(b.RightHand));center.y=Math.max(ground+.055,center.y);}
    else {
      // Slide the hands closer together for a fast baton turn.
      const spacing=.155-(spin?.106:0)*envelope;
      // Orient the palm along the shaft, using the same moving frame throughout a spin.
      const tangent=side.clone().multiplyScalar(-Math.sin(azimuth)).addScaledVector(forward,Math.cos(azimuth));
      tangent.addScaledVector(axis,-axis.dot(tangent)).normalize();
      const normal=new V().crossVectors(axis,tangent);
      const palm=new Q().setFromRotationMatrix(new T.Matrix4().makeBasis(axis,tangent,normal));
      for(const sign of [-1,1]){
        const target=center.clone().addScaledVector(axis,sign*spacing+.39*sing).addScaledVector(tangent,-.053).addScaledVector(normal,.016);
        grip(b,sign===1?'Left':'Right',target,side.clone().multiplyScalar(sign*.52).addScaledVector(up,-1));
        const hand=b[sign===1?'LeftHand':'RightHand'];
        hand.quaternion.copy(hand.parent.getWorldQuaternion(new Q()).invert().multiply(palm));
      }
    }
    staff.position.copy(center);staff.quaternion.setFromUnitVectors(up,axis);
    mic.copy(center).addScaledVector(axis,.8);cap.copy(center).addScaledVector(axis,-.8);
    if(f?.smear){
      staff.updateWorldMatrix(true,false);
      smearAlong(staff,mic.clone().sub(lastTip),f.smear);
    }
    lastTip.copy(mic);
    staff.visible=wrap.visible;
    fx.music.sample(f,mic,cap,dt,spin || f?.evade || motion>.65);
  }
  return {pose,finish};
}
