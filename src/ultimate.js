import {contact as swingContact} from './motion.js';
import * as T from 'three';
import {mint,pink,scale,stack} from './idol.js';
import {concertEffects} from './stage.js';
import {outExpo} from './energy.js';

export const setlist=[
  {name:'World is Mine',short:'World',cd:12,icon:'spirit'},
  {name:'Disappearance Barrage',short:'Barrage',cd:10,icon:'meteor'},
  {name:'Senbonzakura',short:'Sakura',cd:8,icon:'star'},
  {name:'Diva’s Encore',short:'Encore',cd:14,icon:'kame'}
];
const V=T.Vector3,up=new V(0,1,0),cyan=new T.Color(mint).multiplyScalar(2.1),rose=new T.Color(pink).multiplyScalar(2);
const ease=(u,a,b)=>T.MathUtils.smoothstep(u,a,b);
const torso=f=>f.r.c.bones.Spine2.getWorldPosition(new V());

export function ultimateKit({camera,platform,fx,state,audio,camFx,play,oppOf,groundAt,
  moveBy,teleport,hit,onCancel,snapFace,dist,cancelAct,announce}){
  const show=concertEffects(fx,camera),ray=new T.Raycaster();
  const base=f=>new V(f.r.anchor.x,groundAt(f)+.04,f.r.anchor.y);
  function begin(f,i,clip){
    const foe=oppOf(f);
    f.lock=true;f.evade=null;f.beatPose={slot:3,u:0};
    announce(f,setlist[i].name);play(f,clip,{fade:.065,hold:true});
    onCancel(f,()=>{
      f.beatPose=null;f.barrage=false;f.laser=null;f.counterTrig=null;
      camFx.frame(0);f.noPush=false;
    });
    return foe;
  }
  function strike(f,o,dmg,options={}){
    const result=hit(f,o,{kind:'light',melee:false,stun:.23,kb:0,color:cyan,dmg,hs:.033,...options,breakGuard:!!(options.breakGuard || f.encore)});
    if(result==='hit' && f.act && !f.act.scored){stack(f,1);f.act.scored=true;}
    return result==='hit';
  }
  function* world(f){
    const o=begin(f,0,'OverhandThrow');
    audio.charge(.38);
    for(let t=0;t<.39;t+=f.dt){f.beatPose.u=.55*t/.39;yield 0;}
    const center=base(f),radius=7.2*scale(f);
    const dispose=show.domain(center,radius);
    onCancel(f,()=>{o.domainSlow=false;dispose.forEach(k=>k());});
    audio.drop();camFx.shake(.42);camFx.frame(.8,2);
    fx.ring(center,up,cyan,.15,radius,.65);
    let beat=0;
    for(let t=0;t<2.63;t+=f.dt){
      f.beatPose.u=.55+.45*ease(t,0,.55);
      o.domainSlow=base(o).distanceTo(center)<radius;
      if(beat<5 && t>=.27+beat*.46){
        audio.chord(beat++);
        if(o.domainSlow){
          const p=base(o);
          show.spot(p);fx.ring(p,up,beat%2?cyan:rose,.06,1.45,.34);
          strike(f,o,275,{stun:.14});
        }
      }
      yield 0;
    }
    fx.ring(center,up,rose,.24,radius,.47);fx.music.impact(center,true);
    fx.groundBurst(center,65,10,cyan,.66,.14);audio.drop();camFx.shake(.72);
    if(base(o).distanceTo(center)<=radius)strike(f,o,1130,{kind:'launch',up:8,kb:8,breakGuard:true});
    yield .38;
  }
  function* barrage(f){
    const o=begin(f,1,'Sword_Regular_B');
    snapFace(f);f.barrage=true;audio.dash();
    const dir=o.r.anchor.clone().sub(f.r.anchor).normalize();
    const reach=Math.min(8,Math.max(0,dist(f,o)-1.18));
    let last=0;
    for(let t=0;t<.26;t+=f.dt){
      const u=t/.26,travel=reach*outExpo(u);
      f.beatPose={slot:1,u:u*.8};
      moveBy(f,dir.x*(travel-last),dir.y*(travel-last));last=travel;
      if(dist(f,o)<1.72)break;
      yield 0;
    }
    if(dist(f,o)>2.1*scale(f) || !strike(f,o,225,{melee:true,stun:.38})){yield .19;return;}
    f.inv=1.13;f.airManual=true;camFx.frame(.6,1.5);
    for(let i=0;i<7 && !o.dead;i++){
      const angle=i*2.41;
      teleport(f,o.r.anchor.x+Math.cos(angle)*1.6,o.r.anchor.y+Math.sin(angle)*1.6);
      snapFace(f);f.air=.24+i*.215;if(!o.adult){o.vy=0;o.air=.16+i*.16;}
      audio.warp();play(f,i%2?'Sword_Regular_A':'Sword_Regular_B',{speed:3,fade:.045});
      const p=torso(o),from=base(f).addScaledVector(up,1+f.air);
      show.scatter(from,false,p.clone().sub(from));
      swingContact(f,fx,i%2?rose:cyan,i%2?1:-1);
      fx.ring(from,p.clone().sub(from).normalize(),i%2?cyan:rose,.09,1.26,.16,{alpha:.42});
      for(let j=0;j<4;j++){
        const v=p.clone().sub(from).multiplyScalar(9);
        fx.emit(from.x,from.y+j*.1,from.z,v.x,v.y,v.z,j%2?cyan:rose,.14,.116);
      }
      strike(f,o,195,{stun:.36,hs:.03});
      for(let t=0;t<.115;t+=f.dt){f.beatPose={slot:4,u:t/.115};yield 0;}
    }
    f.beatPose={slot:3,u:.4};play(f,'OverhandThrow',{speed:2,fade:.04});yield .11;
    swingContact(f,fx,cyan,1,true);
    strike(f,o,905,{kind:'slam',kb:2,breakGuard:true});
    audio.boom();camFx.shake(.51);fx.ring(base(o),up,rose,.14,3,.43);
    const h=f.air;
    for(let t=0;t<.3;t+=f.dt){f.air=h*(1-ease(t,0,.27));f.beatPose.u=.4+t*2;yield 0;}
    f.air=0;
  }
  function* sakura(f){
    const o=begin(f,2,'Sword_Block');
    camFx.frame(1.7,-.48);f.counter=true;f.counterTrig=null;f.beatPose={slot:5,u:.5};
    const close=show.fan(f);onCancel(f,close);audio.chord(2);
    for(let t=0;t<1.2-1e-6 && !f.counterTrig;t+=f.dt)yield 0;
    close();f.counter=false;
    if(!f.counterTrig){yield .2;return;}
    if(!o.adult){cancelAct(o);o.kv.set(0,0);}f.inv=1;f.noPush=true;
    state.slow=.39;f.barrage=true;camFx.frame(1.4,-1.2);camFx.fov(-7);
    show.scatter(torso(f),true);fx.music.burst(torso(o),up,42);
    audio.chord(4);audio.warp();yield .14;
    const dir=o.r.anchor.clone().sub(f.r.anchor).normalize();
    const start=f.r.anchor.clone(),end=o.r.anchor.clone().addScaledVector(dir,1.6);
    let n=0;
    play(f,'Sword_Regular_A',{speed:1.8,fade:.04});
    for(let t=0;t<.62;t+=f.dt){
      const u=t/.62;
      const next=start.clone().lerp(end,ease(u,0,.63)).sub(f.r.anchor);
      moveBy(f,next.x,next.y);f.beatPose={slot:1,u};
      if(n<6 && u>=n*.147){
        swingContact(f,fx,n%2?rose:cyan,n%2?-1:1);
        strike(f,o,276,{stun:.38,color:rose});
        audio.whoosh(2);n++;
      }
      yield 0;
    }
    snapFace(f);show.scatter(torso(o),true);
    strike(f,o,780,{kind:'launch',up:6,kb:4,color:rose});audio.drop();yield .16;
  }
  function* encore(f){
    const o=begin(f,3,'Spell_Simple_Enter');
    f.airManual=true;f.lock=false;
    const wings=show.wings(f),orb=fx.orb({edge:mint,radius:.07});
    const laser=f.laser={orb,o,aim:new V(),time:0,next:0,radius:.94*scale(f)};
    onCancel(f,()=>{orb.kill();laser.beam?.kill();wings.forEach(k=>k());});
    audio.charge(1);camFx.frame(1.7,1.8);
    for(let t=0;t<2.55;t+=f.dt){
      laser.time=t;
      f.air=3.65*ease(t,0,.78)*(1-ease(t,2.08,2.55));
      f.beatPose={slot:6,u:ease(t,0,.84)*(1-ease(t,2.08,2.55))};
      if(!o.dead)f.r.targetYaw=Math.atan2(o.r.anchor.x-f.r.anchor.x,o.r.anchor.y-f.r.anchor.y);
      if(t>=1-1e-6 && !laser.beam){
        orb.kill();laser.beam=fx.beam({edge:mint,radius:laser.radius,precise:true});
        f.act.projectiles=[laser.beam];
        audio.beam(1.1);audio.drop();camFx.shake(.64);
      }
      if(t>=2.08)laser.beam.kill();
      yield 0;
    }
    f.air=0;
  }

  // Evaluate after IK and both skeleton updates. One finite ray segment drives
  // the shader, wavefronts, floor projection and each damage sample.
  function afterPose(f){
    const l=f.laser;if(!l || l.time>=2.08)return;
    const {o,time:t}=l,origin=f.r.micTip.clone(),target=torso(o);
    const locked=!o.dead && o.visible && target.distanceTo(origin)<36;
    l.aim.copy(locked?target.clone().sub(origin).normalize():camera.getWorldDirection(new V()));
    if(!l.beam){
      l.orb.pos.copy(origin);l.orb.radius=.09+.44*ease(t,0,1);
      const v=new V().randomDirection(),p=origin.clone().addScaledVector(v,1.25);
      fx.emit(p.x,p.y,p.z,-v.x*6,-v.y*6,-v.z*6,cyan,.21,.08);
      return;
    }
    const axis=l.aim;
    ray.set(origin,axis);ray.far=45;
    const floor=ray.intersectObject(platform,false)[0];
    const max=floor?.distance??45;
    const depth=target.clone().sub(origin).dot(axis);
    const contact=locked && depth>0 && depth<=max && ray.ray.distanceToPoint(target)<=l.radius;
    const len=contact?depth:max;
    const end=ray.ray.at(len,new V());
    l.beam.set(origin,axis);l.beam.len=len;l.beam.alpha=.69*(1-ease(t,1.91,2.08));
    l.beam.sync();l.end=end;l.contact=contact;
    if(t>=1+l.next*.19-1e-6 && l.next<6){
      const index=l.next++,last=index===5;
      for(const part of [.12,.55,.94])fx.ring(origin.clone().lerp(end,part),axis,cyan,l.radius*.75,l.radius*1.36,.26,{alpha:.55});
      if(contact || floor){
        fx.light(end,mint,9,.17,5);fx.burst(end,22,5,cyan,.34,.11);
        fx.ring(end,axis,rose,.18,1.8,.36);camFx.shake(.34);
        if(index===0 || last){
          const ground=contact?base(o):end.clone().addScaledVector(up,.03);
          show.scorch(ground);fx.groundBurst(ground,42,6,cyan,.6,.14);audio.boom();
        }
      }
      if(contact)strike(f,o,last?1320:315,{kind:last?'launch':'light',up:last?7:0,kb:last?6:0,breakGuard:true,stun:.32});
    }
  }
  return {skills:[world,barrage,sakura,encore],afterPose};
}
