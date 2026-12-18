import {Vector2,Vector3,Color} from 'three';
import {outExpo} from './energy.js';

export const mint=0x39c5bb, pink=0xe12885;
export const scale=f=>1+.05*(f.bpm||0);
export function resetIdol(f){
  Object.assign(f,{bpm:0,encore:0,chain:0,queue:[],beatPose:null,linked:false,glide:0,flick:null,stickHeld:false});
}
// Both the keyboard and the virtual stick use a return-to-neutral double flick.
export function glideInput(f,x,y,dt){
  f.glide=Math.max(0,f.glide-dt);
  if(f.flick && (f.flick.time-=dt)<=0)f.flick=null;
  const magnitude=Math.hypot(x,y);
  if(magnitude<.24)f.stickHeld=false;
  if(magnitude<.78 || f.stickHeld)return;
  f.stickHeld=true;
  if(f.act || f.blocking || f.dead)return;
  if(f.flick && f.flick.x*x+f.flick.y*y>.62){
    f.glide=.21;f.flick=null;
  }else f.flick={x,y,time:.3};
}
export function stack(f,amount){
  if(f.id!=='miku') return;
  if(amount<0){
    f.encore=0;
    f.bpm=Math.max(0,f.bpm+amount);
  } else if(!f.encore){
    f.bpm=Math.min(10,f.bpm+amount);
    if(f.bpm===10){ f.encore=8; f.cd.fill(0); }
  }
}
export function advanceBpm(f,dt){
  if(!f.encore)return;
  f.encore=Math.max(0,f.encore-dt);
  if(!f.encore){f.bpm=0; f.queue.length=0;}
}

export function idolSkills({play,oppOf,moveBy,hit,fx,audio,camFx,onCancel,groundAt,snapFace}){
  const up=new Vector3(0,1,0);
  const clips=['Spell_Simple_Shoot','Sword_Regular_B','NinjaJump_Start','OverhandThrow'];
  const duration=[.65,.79,.76,.81];
  const recovery=[.39,.63,.6,.62];
  return clips.map((clip,slot)=>function* special(f){
    const foe=oppOf(f), size=scale(f), over=f.encore>0;
    const tint=new Color(slot%2?pink:mint).multiplyScalar(2.4);

    snapFace(f);
    const y=f.r.yaw, dir=new Vector2(Math.sin(y),Math.cos(y));
    const forward=new Vector3(dir.x,0,dir.y);
    const beams=[];
    let scored=false, caught=false, count=0;
    const origin=new Vector3();
    play(f,clip,{speed:f.r.rt.dur(clip)/duration[slot],fade:.065});
    f.airManual=true;
    const startHeight=f.air;
    const distance=f.r.anchor.distanceTo(foe.r.anchor);
    const follow=f.chain>1 && f.linked && slot!==0;
    const travel=follow?Math.max(0,distance-1.26):slot===1?Math.min(6.5,Math.max(0,distance-1.18)):0;
    f.linked=false;
    const carry=Math.min(.85,f.r.speed*.1+f.glide*2);
    f.glide=0;
    let moved=0;
    onCancel(f,()=>{
      beams.forEach(b=>b.kill());
      f.beatPose=null;
      f.airManual=false;
      f.vy=Math.min(f.vy,0);
      camFx.frame(0);
    });
    if(f.human)camFx.frame(over?1.2:.5,over?.95:.38);
    audio.chord(slot);
    function strike(amount,finish=false){
      const bounce=finish && (slot===2 || slot===3);
      if(slot===3 && foe.lying){foe.inv=0;foe.lying=false;foe.juggle=false;}
      const result=hit(f,foe,{dmg:amount,kind:bounce?'launch':'light',
        up:bounce?6.9:0,kb:bounce?.46:0,dir,melee:slot===1 || slot===2,
        breakGuard:over,stun:finish?.54:.33,color:tint,hs:finish?.05:.032});
      if(!scored && (result==='hit' || (slot===3 && result==='blocked'))){
        stack(f,slot===1?2:1);scored=true;
        if(f.encore && !over)audio.chord(4);
      }
      if(result==='hit'){
        f.linked=true;
        foe.kv.set(0,0);
        if(bounce){foe.air=.05;foe.vy=6.9;foe.juggle=false;foe.jugT=0;}

      }
      return result==='hit';
    }
    for(let t=0;t<duration[slot];t+=f.dt){
      const u=t/duration[slot];
      f.beatPose={slot,u};
      const reach=carry*outExpo(u*2)+travel*outExpo(Math.max(0,(u-.08)*1.4));
      if(reach>moved)moveBy(f,dir.x*(reach-moved),dir.y*(reach-moved));
      moved=reach;
      f.air=startHeight*(1-outExpo(u*2));
      if(slot===2)f.air+=1.34*Math.sin(Math.PI*u)**2;
      if(slot===3 && u<.57)f.air+=.62*Math.sin(Math.PI*u/.57)**2;
      origin.set(f.r.anchor.x,groundAt(f)+.08,f.r.anchor.y);
      const rel=foe.r.anchor.clone().sub(f.r.anchor);
      const gap=rel.length();
      if(slot===0 && u>=.24 && !count){
        count++;
        const point=f.r.micTip?.clone() || origin.clone().addScaledVector(up,1.1);

        for(const angle of (f.bpm>=5 && !over?[-.39,0,.39]:[0])){
          const axis=forward.clone().applyAxisAngle(up,angle);

          const radius=(over?1.15:.6)*size;
          const len=over?34:11;

          const b=fx.beam({edge:mint,core:0xffffff,radius,len});
          b.set(point,axis);beams.push(b);
          fx.ring(point,axis,tint,.08,radius*1.15,.32,{alpha:.42});
          fx.music.burst(point,axis,over?26:10);
        }

        audio.beam(.23);
      }
      if(slot===0 && beams.length){
        const wave=Math.min(1,(u-.24)*6);
        for(const b of beams){
          b.alpha=(over?.33:.44)*Math.max(0,Math.min(1,(.94-u)*5));
          if(!over){
            b.origin.addScaledVector(b.dir,f.dt*25);
            b.len=1.5+wave*.65;
            if(b.origin.distanceTo(origin)>11)b.alpha=0;
          }
          const x=foe.r.anchor.x-b.origin.x,z=foe.r.anchor.y-b.origin.z;
          const depth=x*b.dir.x+z*b.dir.z, lateral=Math.abs(x*b.dir.z-z*b.dir.x);
          if(count===1 && b.alpha && depth>=-1.3 && depth<=b.len+.45 &&
              lateral<b.radius+.4 && foe.air<1.4+b.radius && gap<=(over?34:11)){
            count++;
            strike(over?1700:830,true);
          }
        }
      }
      if((slot===1||slot===2) && u>.1 && u<.79){
        const rising=slot===2;
        if(count<4 && u>=[.14,.31,.48,.66][count]){
          const final=++count===4;
          const at=origin.clone().addScaledVector(up,.52+f.air);
          fx.ring(at,rising?up:forward,count%2?tint:new Color(mint),.18,size*(rising?1.8:1.24),.38,{alpha:.54});
          fx.music.burst(at,rising?up:forward,7);
          if(gap<2.35*size && !foe.dead) caught=strike(final?490:195,final);
        }
        if(caught && !(rising && count===4)){
          const diff=dir.clone().multiplyScalar(1.27).sub(rel).multiplyScalar(1-Math.exp(-28*f.dt));
          moveBy(foe,diff.x,diff.y);
          foe.vy=0;foe.air=rising?f.air*.67:0;
        }
      }
      if(slot===3 && u>=.55 && !count){
        count++;
        const at=origin.clone().addScaledVector(forward,.32);
        fx.ring(at,up,tint,.16,3.5*size,.48);
        fx.ring(at,up,new Color(mint),.22,2.8*size,.65);
        fx.music.burst(at,up,30);fx.light(at,pink,10,.23);
        audio.boom();camFx.shake(.43);
        if(gap<=3.5*size && foe.air<2.7)strike(1150,true);
      }
      if(t>=recovery[slot] && (slot!==0 || count===2 || u>.86)){
        if(f.queue.length)break;
      }
      yield 0;
    }
  });
}
