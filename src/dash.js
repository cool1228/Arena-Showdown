// Freeze the world direction at takeoff, even if the lock-on camera swings.
export function dashInput(f,x,y,dt){
  if(f.flick && (f.flick.time-=dt)<=0)f.flick=null;
  const magnitude=Math.hypot(x,y);
  if(magnitude<.24)f.stickHeld=false;
  if(magnitude<.78 || f.stickHeld)return;
  f.stickHeld=true;
  if(f.flick && f.flick.x*x+f.flick.y*y>.62){
    f.requestDash=true;f.flick=null;
  }else f.flick={x,y,time:.3};
}

export function advanceDash(f,x,z,dt,{moveBy,groundAt,fx,audio,cancelAct}){
  f.dashCD=Math.max(0,f.dashCD-dt);
  const free=!f.dead && !f.blocking && !f.lying && (!f.act || f.act.kind==='basic' || f.act.kind==='skill' && f.act.connected);
  if(f.requestDash && free && !f.dashCD){
    if(f.act)cancelAct(f);
    const n=Math.hypot(x,z);
    f.evade={x:n>.15?x/n:Math.sin(f.r.yaw),z:n>.15?z/n:Math.cos(f.r.yaw),t:0};
    f.dashCD=f.id==='miku'?2.5:1.65; f.inv=Math.max(.105,f.inv); f.wantBasic=0;
    audio.dash();
    const base=f.r.c.wrap.position.clone().setY(groundAt(f)+.08);
    fx.groundBurst(base,18,3.8,f.def.aura,.35,.1);
    fx.ring(base.clone().setY(base.y+.58),base.clone().set(f.evade.x,0,f.evade.z),f.def.aura,.08,.97,.23,{alpha:.55});
  }
  f.requestDash=false;
  if(!free || !f.evade){f.evade=null;return false;}
  const e=f.evade;
  const next=Math.min(1,e.t+dt/.235);
  // Integrate a decelerating impulse in bounded steps to prevent tunneling.
  let travel=(f.adult?5.4:3.65)*((1-e.t)**2-(1-next)**2);
  while(travel>0){
    const step=Math.min(.16,travel);
    moveBy(f,e.x*step,e.z*step);travel-=step;
  }
  const {anchor}=f.r;
  for(const s of [-1,1]){
    fx.emit(anchor.x+e.z*s*.23,groundAt(f)+.14+Math.random()*.58,anchor.y-e.x*s*.23,
      -e.x*5,.42,-e.z*5,f.def.aura,.21,.078);
  }
  e.t=next;f.r.speed=f.r.speedMax*(1.45-.85*next);
  if(next>=1)f.evade=null;
  return true;
}
