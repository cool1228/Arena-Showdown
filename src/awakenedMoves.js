import * as T from 'three';
import {outExpo} from './energy.js';
import {blackHole,crimson,violet} from './awakeningFx.js';

export const awakened={
  goku:[
    {name:'Kaioken x20 Assault',short:'x20',icon:'meteor',cd:9},
    {name:'Kaioken Kamehameha',short:'Kaioken',icon:'kame',cd:11},
    {name:'Meteor Combination',short:'Meteor',icon:'instant',cd:10},
    {name:'Spirit Bomb',short:'Spirit',icon:'spirit',cd:16}
  ],
  garou:[
    {name:'Nuclear Fission Strike',short:'Fission',icon:'fission',cd:10},
    {name:'Hyperspace Gate: Gravity Knuckle',short:'Gravity',icon:'gate',cd:9},
    {name:'Mode: Saitama — Serious Punch',short:'Serious',icon:'serious',cd:12},
    {name:'Gamma Ray Burst',short:'Gamma',icon:'kame',cd:16}
  ]
};

const V=T.Vector3,up=new V(0,1,0);
const ease=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
const bone=(f,key)=>f.r.c.bones[key].getWorldPosition(new V());
const chest=f=>bone(f,'Spine2');
const forward=f=>new V(Math.sin(f.r.yaw),0,Math.cos(f.r.yaw));
const shade=f=>f.id==='goku'?crimson:violet;

export function awakenedMoves({audio,fx,camera,camFx,state,hit,play,snapFace,oppOf,dist,moveBy,
  teleport,groundAt,onCancel,cancelAct,setSpec,clearSpec,SP,setVis,announce,handsMid,gSpirit}){
  const foot=f=>new V(f.r.anchor.x,groundAt(f)+.07,f.r.anchor.y);
  function begin(f){
    f.lock=true;f.evade=null;
    announce(f,awakened[f.id][f.act.skillIdx].name);
    onCancel(f,()=>{camFx.frame(0);f.counterTrig=null;f.deflect=false;f.gravityDive=f.meteorGrab=false;});
    return oppOf(f);
  }
  function strike(f,o,dmg,extra={}){
    return hit(f,o,{kind:'light',dmg,color:shade(f),stun:.33,kb:0,hs:.04,...extra})==='hit';
  }
  function burst(p,color,size){
    fx.light(p,color,22,.32,14);fx.burst(p,68,11,color,.62,.21);
    fx.groundBurst(p,40,7,color,.53,.19);
    fx.ring(p,up,color,.2,size,.61);
    fx.ring(p,up,color,.18,size*.72,.83);
    audio.boom();camFx.shake(.74);camFx.fov(-6);
  }
  function* rush(f,o,range,duration){
    snapFace(f);audio.dash();play(f,'Sword_Dash',{fade:.025,speed:2.4});
    const dir=forward(f),length=Math.min(range,Math.max(0,dist(f,o)-1.14));
    let last=0;
    for(let t=0;t<duration;t+=f.dt){
      const next=length*outExpo((t+f.dt)/duration);
      let travel=next-last;
      while(travel>0){
        const step=Math.min(.19,travel);
        moveBy(f,dir.x*step,dir.z*step);travel-=step;
      }
      last=next;
      const p=chest(f);
      for(let i=-2;i<=2;i++)fx.emit(p.x,p.y+i*.21,p.z,-dir.x*12,.1,-dir.z*12,shade(f),.26,.15);
      yield 0;
    }
    snapFace(f);
  }

  function* assault(f){
    const o=begin(f);
    f.inv=.19;camFx.fov(6);
    yield* rush(f,o,9,.22);
    if(dist(f,o)>2.25 || Math.abs(o.air-f.air)>2 || !strike(f,o,330))return;
    f.inv=1.37;f.airManual=true;
    for(let i=0;i<6 && !o.dead;i++){
      const a=i*2.28;
      const old=chest(f);
      teleport(f,o.r.anchor.x+Math.sin(a)*1.23,o.r.anchor.y+Math.cos(a)*1.23);
      snapFace(f);f.air=.14*i;
      const path=foot(f).addScaledVector(up,1+f.air).sub(old);
      for(let j=0;j<10;j++)fx.emit(old.x,old.y+j*.08,old.z,path.x*7,path.y*7,path.z*7,crimson,.17,.13);
      play(f,i%2?'Punch_Cross':'Punch_Jab',{speed:3.5,fade:.024});
      audio.warp();yield .066;
      if(!strike(f,o,345))return;
      if(!o.adult){o.air=.19*(i+1);o.vy=2.6;}
      fx.slash(chest(o),f.r.yaw,crimson,i%2?-1:1);yield .064;
    }
    if(o.dead)return;
    play(f,'OverhandThrow',{speed:2.6,fade:.04});yield .16;
    strike(f,o,1080,{kind:'slam',kb:2,shake:.55});
    yield .1;burst(foot(o),crimson,3.3);
    f.airManual=false;f.vy=-6;yield .27;
  }

  // The grab is confirmed before entering the camera sequence. The victim's
  // stun is refreshed only by confirmed strikes and cannot persist on a miss.
  function* meteor(f){
    const o=begin(f);snapFace(f);
    play(f,'Melee_Hook',{speed:1.45,fade:.04});yield .16;
    if(dist(f,o)>2.55 || o.air>1.7 || !strike(f,o,315,{breakGuard:true,stun:.5}))return;
    f.meteorGrab=true;f.inv=1.96;camFx.frame(2.6,-1.28);camFx.fov(-6);
    for(let i=0;i<4 && !o.dead;i++){
      if(i%2===0)play(f,i?'Punch_Cross':'Punch_Jab',{speed:2.15,fade:.045});
      else setSpec(f,()=>({Spine:[-21,24,0],RightUpLeg:[-103,0,-15],RightLeg:[13,0,0],RightFoot:[18,0,0]}),1,29);
      audio.whoosh(1.8);yield .12;
      if(!strike(f,o,405,{stun:.49}))return;
      fx.slash(chest(o),f.r.yaw,crimson,i%2?-1:1);
      clearSpec(f,18);yield .095;
    }
    if(o.dead)return;
    play(f,'Melee_Hook',{speed:2.35,fade:.04});yield .12;
    if(!strike(f,o,505,{kind:'launch',up:10,kb:1}))return;
    f.airManual=true;camFx.frame(2.45,1.25);
    for(let t=0;t<.43;t+=f.dt){
      f.air=3.55*ease(t,0,.42);
      setSpec(f,()=>({RightArm:[-54,0,73],RightForeArm:[-6,0,0],Spine:[23,0,0]}),1,15);
      yield 0;
    }
    const wave=fx.beam({radius:.44,edge:0xff243f,precise:true});
    onCancel(f,()=>wave.kill());audio.beam(.34);
    strike(f,o,1370,{kind:'slam',kb:1.5,melee:false});
    for(let t=0;t<.33;t+=f.dt){
      const p=bone(f,'RightHand'),axis=chest(o).sub(p);
      wave.len=axis.length();wave.set(p,axis.normalize());wave.alpha=1-ease(t,.21,.33);yield 0;
    }
    wave.kill();burst(foot(o),crimson,3.7);
    f.airManual=false;f.vy=-6;yield .42;
  }

  function* fission(f){
    const o=begin(f);
    f.armor=true;audio.charge(.36);
    play(f,'Punch_Cross',{speed:.42,hold:true,fade:.08});yield .28;
    yield* rush(f,o,6.8,.26);
    play(f,'Punch_Cross',{speed:2.25,fade:.035});yield .11;
    const dir=forward(f),p=foot(f).addScaledVector(dir,1.3);
    const fire=new T.Color(3,.56,.07);
    burst(p,fire,6.3);
    fx.ring(p,up,fire,.12,3.5,.85,{mode:2});
    fx.ring(p,dir,violet,.16,4.8,.52);
    fx.light(p,0xff6b26,38,.47,16);
    const gap=foot(o).distanceTo(p);
    if(gap<5.8 && o.air<4)strike(f,o,gap<2.1?3570:2240,{kind:'launch',up:7,kb:9,breakGuard:true,melee:gap<2.1});
    yield .42;
  }

  function* gravity(f){
    const o=begin(f),dir=forward(f);
    const below=fx.portal(foot(f),up,1.5,.5,{c1:0x090417,c2:0xad66ff});
    f.gravityDive=true;f.inv=.92;f.airManual=true;f.noPush=true;
    audio.warp();play(f,'NinjaJump_Start',{fade:.05,speed:1.9});
    onCancel(f,()=>{below.kill();setVis(f,true);});
    yield .28;setVis(f,false);yield .15;
    const point=foot(o).addScaledVector(up,4.65);
    fx.portal(point,up.clone().negate(),1.85,.57);
    teleport(f,point.x-dir.x*.6,point.z-dir.z*.6);
    f.air=4.3;camFx.frame(2.25,1.66);yield .14;
    snapFace(f);setVis(f,true);audio.warp();
    play(f,'OverhandThrow',{speed:1.8,fade:.04});
    for(let t=0;t<.32;t+=f.dt){
      f.air=4.3*(1-ease(t,.01,.32));yield 0;
    }
    f.air=0;
    if(dist(f,o)<2.25 && o.air<3.5 && strike(f,o,590,{breakGuard:true})){
      if(!o.adult){o.air=.93;o.vy=0;}yield .085;
      strike(f,o,2450,{kind:'slam',kb:2.2,shake:.6});
    }
    f.noPush=false;moveBy(f,-dir.x*.48,-dir.z*.48);
    burst(foot(f),violet,4.7);yield .31;
  }

  function* serious(f){
    const o=begin(f);
    f.counter=true;f.counterTrig=null;
    play(f,'Sword_Block',{fade:.045,hold:true});audio.charge(.82);
    for(let t=0;t<.84 && !f.counterTrig;t+=f.dt){
      const p=bone(f,'RightHand');
      fx.emit(p.x,p.y,p.z,0,2,0,violet,.26,.12);yield 0;
    }
    const counter=!!f.counterTrig;
    f.counter=false;
    if(counter){if(!o.adult)cancelAct(o);f.inv=.72;state.slow=.28;audio.ding();}
    snapFace(f);f.lock=false;f.armor=true;
    play(f,'Punch_Cross',{speed:1.56,fade:.04});yield .16;
    const origin=chest(f),dir=forward(f);
    audio.drop();camFx.shake(.82);camFx.fov(-8);
    let spent=false;
    for(let n=0;n<15;n++){
      const p=origin.clone().addScaledVector(dir,n*1.65);
      const r=Math.min(5,1.6+n*.38);
      if(n%2===0)fx.ring(p,dir,n%4?violet:new T.Color(1.6,2,3),.18,r,.41);
      const to=chest(o).sub(p);
      if(!spent && Math.abs(to.dot(dir))<1.2 && to.length()<r+.55){
        spent=true;strike(f,o,counter?4350:3190,{kind:'launch',up:5,kb:13,breakGuard:true,melee:n===0,shake:.83});
      }
      yield .019;
    }
    yield .25;
  }

  // Beam origins are sampled again after the pose pass so the live mesh,
  // collision cylinder and palm positions share the current animation frame.
  function* beam(f){
    const o=begin(f),gamma=f.id==='garou',color=shade(f);
    const charge=gamma?blackHole(fx,camera):fx.orb({edge:0xff1033});
    const wind=gamma?1.24:.66;
    onCancel(f,()=>{charge.kill();f.cannon?.mesh.kill();f.cannon=null;});
    setSpec(f,gamma?SP.garouBoth:SP.kameCharge,1,9);
    audio.charge(wind);camFx.frame(1.65,.36);f.armor=true;
    for(let t=0;t<wind;t+=f.dt){
      handsMid(f,charge.pos);
      charge.radius=.09+(gamma?.86:.54)*ease(t,0,wind);
      const v=new V().randomDirection(),p=charge.pos.clone().addScaledVector(v,1.7);
      fx.emit(p.x,p.y,p.z,-v.x*6,-v.y*6,-v.z*6,color,.26,.1);
      yield 0;
    }
    charge.kill();snapFace(f);f.lock=false;
    setSpec(f,gamma?SP.garouBoth:SP.kameFire,1,35);
    const radius=gamma?1.63:1.14,duration=gamma?1.47:1.03;
    const mesh=fx.beam({edge:gamma?0x7a41ff:0xff092b,radius,len:40,precise:true});
    f.act.projectiles=[mesh];
    const aim=chest(o).sub(handsMid(f,new V())).normalize();
    if(aim.dot(forward(f))<.3)aim.copy(forward(f));
    const b=f.cannon={mesh,aim,radius,spent:false,gamma};
    f.deflect=!gamma;
    camFx.frame(3.3,1.1);camFx.shake(.62);camFx.fov(-6);audio.beam(duration);audio.boom();
    for(let t=0;t<duration;t+=f.dt){
      mesh.alpha=.7*(1-ease(t,duration-.21,duration));
      if(t>=(b.next??0)){
        b.next=t+.12;
        const p=handsMid(f,new V()).addScaledVector(aim,1.35);
        fx.ring(p,aim,color,.32,radius*1.65,.27);fx.light(p,color,9,.14,6);
      }
      yield 0;
    }
    mesh.kill();f.cannon=null;f.deflect=false;f.armor=false;clearSpec(f,12);yield .27;
  }

  function afterPose(f){
    const b=f.cannon;if(!b)return;
    const o=oppOf(f),p=handsMid(f,new V());
    b.mesh.set(p,b.aim);b.mesh.sync();
    const axis=new T.Ray(p,b.aim);
    if(!b.gamma){
      for(const shot of o.act?.projectiles||[]){
        if(shot.dead)continue;
        const q=shot.origin.clone().addScaledVector(shot.dir,shot.len);
        const d2=axis.distanceSqToSegment(shot.origin,q);
        if(d2<(b.radius+shot.radius)**2){
          fx.burst(shot.origin,22,7,crimson,.27,.12);
          cancelAct(o);audio.ding();break;
        }
      }
    }
    const target=chest(o),along=target.clone().sub(p).dot(b.aim);
    if(!b.spent && along>-.6 && along<b.mesh.len && axis.distanceToPoint(target)<b.radius+.48){
      b.spent=strike(f,o,b.gamma?4390:3480,{kind:'launch',up:4.6,kb:10,breakGuard:true,melee:false,shake:.68});
    }
  }
  return {goku:[assault,beam,meteor,gSpirit],garou:[fission,gravity,serious,beam],afterPose};
}
