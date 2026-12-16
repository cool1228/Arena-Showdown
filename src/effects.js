import * as T from 'three';

const cyan=0x46caff, violet=0x9b72ff, gold=0xffab37;
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const at=(p,y=1.1)=>v(p.x,y,p.z);
const up=v(0,1,0);
const circle=new T.TorusGeometry(1,.025,5,48);
const sphere=new T.SphereGeometry(1,18,12);
const ray=new T.CylinderGeometry(1,1,1,12);
const slash=new T.TorusGeometry(1,.034,5,24,Math.PI*.79);

export function createEffects(scene) {
  const group=new T.Group(), pool=[], events=[];
  scene.add(group);
  const light=new T.PointLight(cyan,0,5);
  group.add(light);
  let n=0;
  function draw(geometry,pos,size,color,opacity=1) {
    if (!pool[n]) {
      const m=new T.Mesh(geometry,new T.MeshBasicMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
      group.add(m);
      pool.push(m);
    }
    const m=pool[n++];
    m.visible=true;
    m.geometry=geometry;
    m.position.copy(pos);
    m.rotation.set(0,0,0);
    m.scale.setScalar(size);
    m.material.color.setHex(color);
    m.material.opacity=opacity;
    return m;
  }
  function orb(pos,size,color,time) {
    draw(sphere,pos,size*.61,color,.75);
    draw(sphere,pos,size,color,.32);
    draw(sphere,pos,size*1.32,color,.08);
    for(let i=0;i<3;i++) draw(circle,pos,size*1.21,color,.78).rotation.set(time*4+i,time*6+i*2,0);
    light.position.copy(pos);
    light.color.setHex(color);
    light.intensity=size*3.5;
  }
  function line(a,b,width,color,opacity) {
    const m=draw(ray,a.clone().lerp(b,.5),width,color,opacity);
    m.scale.y=a.distanceTo(b);
    m.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize());
  }
  function emit(kind,pos,end,charge=0) {
    const beam=kind==='beam'||kind==='serious';
    const ring=['gate','counter','blink','awake','guard'].includes(kind);
    const color=({beam:cyan,bomb:cyan,serious:violet,fission:gold,gate:violet,awake:gold,guard:cyan,counter:cyan,blink:cyan})[kind]||0xffcf80;
    events.push({kind,color,start:at(pos),end:beam?at(end):null,t:0,life:beam?.49:ring?.36:kind==='hit'?.21:.65,charge});
  }
  function frame(dt,p,q,c) {
    n=0;
    light.intensity=0;
    const a=p.action, name=a?.name, t=a?.t||0;
    const hand=side=>c.bones[side+'Hand'].getWorldPosition(v());
    if(name==='beam' && t<.46) {
      const point=hand('Left').lerp(hand('Right'),.5);
      orb(point,.14+.18*a.charge+t*.15,cyan,t+a.charge);
    }
    if(name==='bomb' && t<1.58) {
      const k=T.MathUtils.smoothstep(t,1.12,1.58);
      const point=at(p.pos,2.42+Math.min(1,t)*.56).lerp(at(a.center,.25),k);
      orb(point,.14+Math.min(t,1)*.75,cyan,t);
      draw(circle,at(a.center,.13),2.55,cyan,.52).rotation.x=Math.PI/2;
    }
    if(name==='counter'||name==='chops'||name==='rush'||name==='gate'||name==='combo'||name==='jab') {
      const color=name==='rush'||name==='jab'?gold:cyan;
      for(const sign of [-1,1]) {
        const m=draw(slash,at(p.pos,1.18),.72,color,.76);
        m.rotation.set(1.15,sign*.45,t*(name==='counter'?5:24)+sign*1.58);
      }
    }
    if((name==='serious' && t<.96)||(name==='fission' && t<.42)) {
      const k=Math.min(1,t/(name==='serious'?.96:.42));
      orb(hand('Right'),.09+.21*k,name==='serious'?violet:gold,t);
    }
    if(p.boost || p.guard || q.guard) {
      for(const actor of [p,q]) if(actor.boost||actor.guard) {
        if(actor.guard) draw(sphere,at(actor.pos),.84,cyan,.14).scale.y=1.06;
        if(actor.boost) draw(circle,at(actor.pos,.2),.68,gold,.92).rotation.x=Math.PI/2;
      }
    }
    for(let i=events.length-1;i>=0;i--) {
      const e=events[i], k=e.t/e.life, fade=1-k, {start,end,color,kind}=e;
      if(end) {
        const axis=end.clone().sub(start).normalize();
        const from=start.clone().addScaledVector(axis,.57);
        const to=end.clone().addScaledVector(axis,2.6);
        if (kind==='serious') {
          // A travelling pressure front with a violet rim and trailing ripples.
          for (let j=0;j<5;j++) {
            const progress=Math.max(0,1-fade**3-j*.12);
            const ring=draw(circle,from.clone().lerp(to,progress),.16+progress*1.38,j===0?0xffddff:violet,fade);
            ring.lookAt(to);
          }
          line(from,to,.45*fade,violet,.23*fade);
          orb(from,.32*fade,violet,k);
        } else {
          const r=(.17+e.charge*.12)*Math.sqrt(fade);
          line(from,to,r*.43,0xcfffff,.68*fade);
          line(from,to,r,color,.52*fade);
          line(from,to,r*1.6,color,.12*fade);
          for(let j=0;j<4;j++) draw(circle,from.clone().lerp(to,(k*2+j/4)%1),r*1.35,color,fade).lookAt(to);
          orb(from,r*1.25,color,k);
        }
      } else if(kind==='hit'||kind==='guard') {
        for(let j=0;j<11;j++) {
          const axis=v(Math.cos(j*4),Math.sin(j*4),Math.sin(j*7));
          line(start.clone().addScaledVector(axis,k*.78),start.clone().addScaledVector(axis,k*.78+.26*fade),.021,color,fade);
        }
      } else if(kind==='gate'||kind==='blink'||kind==='counter') {
        for(let j=0;j<3;j++) {
          const m=draw(circle,start,.49+k*.63+j*.09,color,fade);
          m.rotation.set(kind==='gate'?Math.PI/2:.3,j*1.2,k*4);
          m.scale.y*=1.4;
        }
      } else {
        const center=at(start,.17);
        orb(center,(.23+Math.sin(k*Math.PI)*1.15)*Math.sqrt(fade),color,k);
        for(let j=0;j<3;j++) draw(circle,center,Math.max(.01,1-fade**3)*(2.55-j*.3),color,fade).rotation.set(1.57+j*.11,0,0);
      }
      e.t+=dt;
      if(e.t>=e.life) events.splice(i,1);
    }
    for(let i=n;i<pool.length;i++) pool[i].visible=false;
  }
  function reset(){ events.length=0; light.intensity=0; pool.forEach(m=>m.visible=false); }
  return {emit,frame,reset,group};
}
