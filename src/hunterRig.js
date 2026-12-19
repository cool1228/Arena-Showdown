import {smearAlong,resetSmear} from './motion.js';
import {MAP} from './retarget.js';
import * as T from 'three';
import {noise} from './energy.js';

const V=T.Vector3, up=new V(0,1,0), smooth=T.MathUtils.smoothstep;
const names={SPINE1:'Spine',SPINE2:'Spine1',Chest:'Spine2',NECK:'Neck',HEAD:'Head',
  THIGH:'UpLeg',KNEE:'Leg',FOOT:'Foot',TOE:'ToeBase',SHOULDER:'Shoulder',ARM:'Arm',ELBOW:'ForeArm',WRIST:'Hand'};
const point=b=>b.getWorldPosition(new V());

// Normalize both skeletons once. Preserve the authored weapon hierarchy.
export function baseHunter(model){
  const bind={};
  model.traverse(n=>{
    if(!n.isBone)return;
    n.name=n.name==='head'?'Head':MAP[n.name]??n.name;
    bind[n.uuid]=n.quaternion.clone();
  });
  return bind;
}

// Shorten only the first frames of the adult hair reveal.
export function hunterModel(model){
  const bind={},ash={value:0};
  let hair;
  model.traverse(n=>{
    if(n.isBone){
      const [key,side]=n.name.split('_');
      if(names[key] && (!side || side==='L'||side==='R'))n.name=(side==='L'?'Left':side==='R'?'Right':'')+names[key];
      bind[n.uuid]=n.quaternion.clone();
    }
    if(!n.isSkinnedMesh)return;
    const kind=n.material.name.split('_').pop(),geo=n.geometry;
    if(kind==='hair'){
      hair=n;
      const pos=geo.attributes.position;
      geo.morphAttributes.position=[pos.clone()];
      for(let i=0;i<pos.count;i++){
        const h=Math.max(0,pos.getZ(i)-.0503),x=pos.getX(i),y=pos.getY(i);
        const angle=Math.atan2(y,x);
        const taper=1-.87*smooth(h,.002,.011);
        const tuft=.0018*Math.cos(10*angle)*smooth(h,0,.006);
        pos.setXYZ(i,x*taper,y*taper,Math.min(pos.getZ(i),.0503)+.007*(1-Math.exp(-h*375))+tuft);
      }
      n.updateMorphTargets();
    }
    const m=n.material;
    m.roughness=.84;m.envMapIntensity=.44;
    m.emissiveMap=m.map;m.emissive.setScalar(.4);
    m.customProgramCacheKey=()=> 'hunter-'+kind;
    m.onBeforeCompile=s=>{
      s.uniforms.ash=ash;
      s.fragmentShader='uniform float ash;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
        outgoingLight=mix(outgoingLight,vec3(.012,.009,.009)+outgoingLight*.024,ash);
        #include <opaque_fragment>`);
    };
  });
  return {bind,form(c,k,burnt){
    hair.morphTargetInfluences[0]=k;
    ash.value=burnt?1:0;
    c.wrap.scale.setScalar(.31+.083*k);

  }};
}

// The GLB stores the shaft, line and lure as siblings at the tip. The shaft
// points along local +Z, and the armature has a 100x parent scale.
function placeRod(b,yaw,f,t){
  const rod=b.weapon_01,wire=b.weapon_07,lure=b.weapon_12;
  const forward=new V(Math.sin(yaw),0,Math.cos(yaw)),side=new V(forward.z,0,-forward.x);
  const u=f?.castRod?.u??0;
  resetSmear(rod);
  const swipe=f?.act?.kind==='basic'?f.drive:0;
  const angle=.64+.05*Math.sin(6*t)-.93*Math.sin(Math.min(1,u*4)*Math.PI)+.83*smooth(u,.18,.42)*(1-smooth(u,.68,1))+swipe*.96;
  const axis=forward.clone().multiplyScalar(Math.sin(angle)).addScaledVector(up,Math.cos(angle)).addScaledVector(side,-.33+swipe*.72).normalize();
  const z=new V(0,0,1);
  const orient=(bone,direction)=>{
    const inverse=bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
    bone.quaternion.setFromUnitVectors(z,direction.applyQuaternion(inverse).normalize());
  };
  rod.position.copy(rod.parent.worldToLocal(point(b.weapon_r)));
  orient(rod,axis);
  const tip=point(b.weapon_06);
  if(f?.smear && rod.userData.lastTip){
    smearAlong(rod,tip.clone().sub(rod.userData.lastTip),f.smear);
    b.weapon_06.getWorldPosition(tip);
  }
  rod.userData.lastTip=tip;
  const end=tip.clone().addScaledVector(up,-.23).addScaledVector(forward,.055*Math.sin(t*5));
  if(f?.castRod)end.lerp(f.castRod.end,smooth(u,.18,.48)*(1-smooth(u,.81,1)));
  const delta=end.clone().sub(tip);
  const localEnd=wire.parent.worldToLocal(end);
  wire.scale.z=localEnd.length()/(4*b.weapon_08.position.z);
  orient(wire,delta.clone());
  lure.position.copy(localEnd);
  orient(lure,delta);
}

export function hunterVisuals(scene,r,fx){
  const time={value:0},strength={value:0};
  const aura=new T.Mesh(new T.CylinderGeometry(1.08,.68,3.6,64,12,true).translate(0,1.8,0),
    new T.ShaderMaterial({uniforms:{time,strength},transparent:true,depthWrite:false,side:T.BackSide,
      vertexShader:noise+`varying vec2 st;uniform float time;
      void main(){st=uv;vec3 p=position;p.xz*=1.+simplex(p.xz*3.+time*4.)*.15;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader:noise+`varying vec2 st;uniform float time,strength;
      void main(){
        vec2 flow=st*vec2(23.,3.)-vec2(0.,time*4.);
        float n=fbm(flow);
        float fork=abs(fract(9.*st.x+.18*simplex(flow)+.06*simplex(flow*3.))-.5);
        float arc=exp(-58.*fork)*smoothstep(.29,.64,n);
        float a=smoothstep(.0,.1,st.y)*(1.-smoothstep(.25,1.,st.y+.31*(.5-n)));
        gl_FragColor=vec4(vec3(.006,.003,.012)+vec3(3.4)*arc,a*strength*(.8+arc));
      }`}));
  scene.add(aura);
  aura.visible=false;
  const reset=()=>{aura.visible=false;};
  function update(f,t,ground){
    const show=r.c.wrap.visible;
    if(show && r.c.bones.weapon_01)placeRod(r.c.bones,r.yaw,f,t);
    aura.visible=show && !f?.dead && (f?.adult || f?.intro!=null);
    time.value=t;
    if(aura.visible){
      aura.position.set(r.anchor.x,ground+f.air,r.anchor.y);
      const surge=f.intro!=null?smooth(f.intro,.06,.85):.88;
      strength.value=surge;aura.scale.setScalar(surge*(f.intro!=null?1.4:.87));
      if(Math.random()<.54)fx.emit(r.anchor.x+Math.random()-.5,ground+f.air,r.anchor.y+Math.random()-.5,0,4,0,new T.Color(2,2,2),.52,.053);
    }
  }
  return {update,reset};
}

export function hunterShot(shot,f){
  const t=f.intro,p=f.r.c.wrap.position,normal=shot.pos.clone(),look=shot.look.clone(),lens=shot.fov;
  const zoom=smooth(t,0,.72),rise=smooth(t,.72,1.39),back=smooth(t,1.6,2.32);
  const angle=f.r.yaw+.68-zoom*.83+rise*.88+back*2.41;
  const range=3.6-zoom*1.94+rise*7.2;
  shot.pos.set(Math.sin(angle)*range,.59+.63*zoom,Math.cos(angle)*range).add(p);
  shot.look.copy(p).addScaledVector(up,.95+.32*zoom+1.86*rise);
  shot.pos.lerp(normal,back);shot.look.lerp(look,back);shot.fov=T.MathUtils.lerp(39+rise*17,lens,back);
}
