import {contact,prepareSwing} from './motion.js';
import * as T from 'three';
import {outExpo,noise} from './energy.js';

export const vows=[
  {name:'Blinding Kick & Overhead Slam',short:'Spike',cd:5,icon:'instant'},
  {name:'Relentless Dark-Aura Barrage',short:'Barrage',cd:7,icon:'meteor'},
  {name:'Forest-Shattering Rock',short:'Rupture',cd:9,icon:'fission'},
  {name:'Final Sacrifice Rock',short:'Zero',cd:24,icon:'serious'}
];
const V=T.Vector3,up=new V(0,1,0),gold=new T.Color(3,1.55,.085),white=new T.Color(2.1,2.2,2.45);
const point=(f,name='Spine2')=>f.r.c.bones[name].getWorldPosition(new V());
const facing=f=>new V(Math.sin(f.r.yaw),0,Math.cos(f.r.yaw));
const smooth=T.MathUtils.smoothstep;

export function nenKit({fx,camera,hit,moveBy,groundAt,play,camFx,audio,onCancel,oppOf,dist,
  snapFace,teleport,setVis,setSpec,announce}){
  const floor=f=>new V(f.r.anchor.x,groundAt(f)+.05,f.r.anchor.y);
  function start(f,clip,speed=1.9){
    snapFace(f);f.lock=true;f.evade=null;
    play(f,clip,{speed,fade:.04,hold:true});
    announce(f,f.skills[f.act.skillIdx].name);
    onCancel(f,()=>{camFx.frame(0);f.castRod=null;f.spiking=false;setVis(f,true);});
    return oppOf(f);
  }
  function connect(f,o,dmg,opts={}){
    return hit(f,o,{dmg,kind:'light',kb:0,color:f.adult?white:gold,stun:.46,hs:.043,...opts})==='hit';
  }
  function boom(p,r,c){
    fx.ring(p,up,c,.12,r,.51);fx.ring(p,up,c,.25,r*.72,.71,{mode:2,alpha:.56});
    fx.groundBurst(p,45,9,c,.61,.25);fx.burst(p,32,8,c,.54,.16);
    fx.light(p,c,14,.22,12);camFx.shake(.64);camFx.fov(-5);audio.boom();
  }
  function* stepIn(f,o,reach,duration){
    const dir=facing(f),len=Math.min(reach,Math.max(0,dist(f,o)-1.2));
    let last=0;
    for(let t=0;t<duration;t+=f.dt){
      const d=len*outExpo((t+f.dt)/duration);
      moveBy(f,dir.x*(d-last),dir.z*(d-last));last=d;yield 0;
    }
  }
  function* snag(f){
    const o=start(f,'OverhandThrow',2.4),dir=facing(f);
    const end=point(f).addScaledVector(dir,8.5);
    f.castRod={u:0,end};audio.whoosh(1.6);
    for(let t=0;t<.24;t+=f.dt){
      f.castRod.u=.48*t/.24;
      if(dist(f,o)<8.5)end.copy(point(o));
      yield 0;
    }
    const to=point(o).sub(point(f)),depth=to.dot(dir);
    const caught=depth>0 && depth<=8.5 && to.addScaledVector(dir,-depth).length()<1.85 &&
      connect(f,o,430,{melee:false,stun:.69});
    if(caught && !o.adult){
      audio.ding();camFx.fov(-3);play(f,'Melee_Hook',{speed:1.65,fade:.045});
      o.kv.set(0,0);
    }
    const from=o.r.anchor.clone(),target=f.r.anchor.clone();
    target.x+=dir.x*1.25;target.y+=dir.z*1.25;
    for(let t=0;t<.32;t+=f.dt){
      const u=t/.32;f.castRod.u=.48+.52*u;
      if(caught && !o.dead && !(o.adult && o.awT)){
        const delta=from.clone().lerp(target,smooth(u,0,.83)).sub(o.r.anchor);
        moveBy(o,delta.x,delta.y);o.vy=0;o.air*=1-u;
        end.copy(point(o));
      }
      yield 0;
    }
    f.castRod=null;
    if(!caught)yield .22;
  }
  function* rock(f){
    const o=start(f,'Punch_Cross',.43);
    const final=f.adult && f.act.skillIdx===3;
    const wind=final?1.35:f.adult?.64:.39;
    prepareSwing(f,wind+.125);
    const c=f.adult?white:gold;
    const orb=fx.orb({edge:f.adult?0x22162c:0xff9e06});
    onCancel(f,()=>orb.kill());audio.charge(wind);
    camFx.frame(1.2,final?2.4:.5);
    for(let t=0;t<wind;t+=f.dt){
      orb.pos.copy(point(f,'RightHand'));orb.radius=.09+(final?1.12:f.adult?.69:.33)*smooth(t/wind,0,1);
      const v=new V().randomDirection(),p=orb.pos.clone().addScaledVector(v,orb.radius+1);
      fx.emit(p.x,p.y,p.z,-v.x*5,-v.y*5,-v.z*5,c,.22,.106);
      if(final)camFx.shake(.13*t/wind);
      yield 0;
    }
    orb.kill();snapFace(f);play(f,'Punch_Cross',{speed:2.05,fade:.022});
    prepareSwing(f,.125);
    yield* stepIn(f,o,f.adult?4:1.35,.125);
    const dir=facing(f),p=floor(f).addScaledVector(dir,1.25);
    const radius=final?8.5:f.adult?6.2:1.65;
    contact(f,fx,c,1,true);boom(p,radius,c);
    if(f.adult){
      audio.drop();fx.ring(p,dir,c,.17,radius,.6);fx.ring(p,up,c,.15,radius*1.4,.81);
      fx.sprite(p,c,final?12:6,.38);
    }
    if(floor(o).distanceTo(p)<=radius && o.air<(f.adult?5:2.4)){
      const landed=connect(f,o,final?o.hp: f.adult?4290:1560,{kind:'launch',up:6,kb:5,breakGuard:f.adult,hs:.05,finisher:final,shake:final?1:.53});
      if(landed && !f.adult && !o.dead && !o.adult)o.wallBounce=.55;
    }
    yield final?.82:.17;
  }
  function* scissors(f){
    const o=start(f,'Sword_Regular_B',2.38);
    prepareSwing(f,.24);
    const blade=fx.beam({edge:0xffc21a,radius:.112,len:1.84});
    onCancel(f,()=>blade.kill());audio.whoosh(2);
    yield* stepIn(f,o,4.35,.145);
    for(let t=0;t<.22;t+=f.dt){
      const axis=facing(f).applyAxisAngle(up,1.29-2.58*smooth(t,0,.22));
      blade.set(point(f,'RightHand'),axis);
      blade.alpha=Math.sin(Math.PI*t/.22);
      if(t<=.095 && t+f.dt>.095){
        contact(f,fx,gold,1);
        if(dist(f,o)<2.85 && o.air<2.8)connect(f,o,895,{breakGuard:true,kind:'launch',up:5.1,juggle:true,kb:.16});
      }
      yield 0;
    }
    blade.kill();yield .115;
  }
  function* paper(f){
    const o=start(f,'Spell_Simple_Shoot',2.15);
    const orb=fx.orb({edge:0xffc22e,radius:.29});
    onCancel(f,()=>orb.kill());audio.charge(.17);
    for(let t=0;t<.15;t+=f.dt){orb.pos.copy(point(f,'RightHand'));yield 0;}
    const dir=point(o).sub(orb.pos).normalize(),ray=new T.Line3();
    const track=fx.beam({edge:0xffbb21,len:1,radius:.16});
    f.act.projectiles=[track];onCancel(f,()=>track.kill());audio.beam(.28);
    for(let t=0;t<.53;t+=f.dt){
      ray.start.copy(orb.pos);orb.pos.addScaledVector(dir,26*f.dt);ray.end.copy(orb.pos);
      track.set(ray.start,dir);track.len=26*f.dt;
      const target=point(o);
      if(ray.closestPointToPoint(target,true,new V()).distanceTo(target)<.89){
        fx.burst(orb.pos,22,5,gold,.35,.13);
        connect(f,o,815,{melee:false,kind:'launch',up:4.35,juggle:true,kb:.2});
        break;
      }
      yield 0;
    }
    orb.kill();track.kill();yield .14;
  }
  function* spike(f){
    const o=start(f,'Sword_Dash');
    f.spiking=true;f.inv=.22;
    audio.warp();fx.burst(point(f),24,7,white,.21,.12);setVis(f,false);
    yield .095;
    const dir=facing(f);
    teleport(f,o.r.anchor.x-dir.x*1.34,o.r.anchor.y-dir.z*1.34);setVis(f,true);
    snapFace(f);setSpec(f,()=>({Spine:[-28,0,0],RightUpLeg:[-117,0,-10],RightLeg:[8,0,0]}),1,32);
    yield .103;
    if(dist(f,o)>3.6 || !connect(f,o,1160,{kind:'launch',up:10,kb:.15,breakGuard:true}) || o.dead)return;
    camFx.frame(2,2);yield .19;audio.warp();setVis(f,false);yield .08;
    f.airManual=true;f.air=4.15;setVis(f,true);
    teleport(f,o.r.anchor.x-dir.x,o.r.anchor.y-dir.z);snapFace(f);
    setSpec(f,()=>({}),0,32);play(f,'OverhandThrow',{speed:1.96,fade:.03});
    for(let t=0;t<.19;t+=f.dt){f.air=4.15-1.84*smooth(t,0,.19);yield 0;}
    if(dist(f,o)<3.9)connect(f,o,2240,{kind:'slam',kb:1.15,breakGuard:true});
    f.airManual=false;f.vy=-13;yield .15;boom(floor(o),4.5,white);yield .18;
  }
  function* barrage(f){
    const o=start(f,'Sword_Dash',3);
    yield* stepIn(f,o,7,.165);
    for(let i=0;i<10 && !o.dead;i++){
      snapFace(f);
      play(f,i%2?'Punch_Jab':'Punch_Cross',{speed:3.6,fade:.02});
      yield .06;
      if(dist(f,o)>3.8 || !connect(f,o,i===9?1420:325,{kind:i===9?'launch':'light',kb:i===9?7:0,up:i===9?6:0,stun:.39,hs:.031}))break;
      yield .034;
    }
    yield .18;
  }
  function burnout(f){
    f.burnt=true;audio.boom();camFx.shake(.52);
    const haze=new T.Mesh(new T.PlaneGeometry(2.7,3.5),new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{age:{value:0}},
      vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:noise+`varying vec2 st;uniform float age;
      void main(){
        float n=fbm(st*vec2(5.,3.)-vec2(0.,age*1.7));
        float cloud=1.-smoothstep(.02,.23+st.y*.28,abs(st.x-.5+.11*(n-.5)));
        gl_FragColor=vec4(vec3(.33,.32,.36)*n,cloud*(.4+n)*(1.-st.y)*smoothstep(.02,.16,st.y));
      }`}));
    fx.addLive(haze,2.2,t=>{
      haze.position.copy(floor(f)).addScaledVector(up,1.51);
      haze.quaternion.copy(camera.quaternion);haze.material.uniforms.age.value=t*1.35;
    },()=>{haze.geometry.dispose();haze.material.dispose();});
  }
  return {base:[snag,rock,scissors,paper],adult:[spike,barrage,rock,rock],burnout};
}
