import { ROSTER } from './roster.js';

export const RADIUS = 3.65;
const clamp = (n, max) => Math.max(0, Math.min(n, max));
const SPACING = 1.04;
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
function constrain(p) {
  const k = Math.max(1, Math.hypot(p.x,p.z) / RADIUS);
  p.x /= k;
  p.z /= k;
}
function shift(p, dir, amount) {
  p.x += dir.x * amount;
  p.z += dir.z * amount;
  constrain(p);
}
function direction(a,b) {
  const d = distance(a,b);
  return d ? {x:(b.x-a.x)/d,z:(b.z-a.z)/d} : {x:1,z:0};
}
// Walk in the lock-on frame. Report resolved motion before combat adds
// knockback or teleports, so neither advances the walk animation.
export function walk(pos, target, input, step, result) {
  const startX = pos.x, startZ = pos.z;
  const forward = direction(pos,target);
  const gap = distance(pos,target);
  const advance = Math.min(input.y*step, Math.max(0,gap-SPACING));
  const lateral = input.x*step;
  // Follow an arc instead of accumulating outward drift on every strafe.
  const radius = Math.max(SPACING, gap-advance);
  const angle = lateral/radius;
  const along = advance + radius*(1-Math.cos(angle));
  const across = radius*Math.sin(angle);
  pos.x += forward.x*along - forward.z*across;
  pos.z += forward.z*along + forward.x*across;
  constrain(pos);
  const separation = distance(pos,target);
  if (separation < SPACING-1e-8) {
    const away = direction(target,pos);
    pos.x = target.x + away.x*SPACING;
    pos.z = target.z + away.z*SPACING;
    if (Math.hypot(pos.x,pos.z) > RADIUS) {
      // Wedged between the rim and the opponent. Never push the CPU
      // or oscillate between the two collision boundaries.
      pos.x = startX;
      pos.z = startZ;
    }
  }
  const dx = pos.x-startX, dz = pos.z-startZ;
  result.x = step ? (dz*forward.x-dx*forward.z)/step : 0;
  result.y = step ? (gap-distance(pos,target))/step : 0;
}

function fighter(id, pos) {
  const data = ROSTER.find(r => r.id === id);
  return { id, data, pos, hp:data.health, cd:[0,0,0,0], meter:0, boost:0,
    air:0, lift:0, stun:0, down:0, guard:false, action:null, push:{x:0,z:0}, steps:0, speed:0 };
}

// Timings are in simulation seconds. Each impact fires once even on a slow frame.
const moves = {
  beam:    [1.05, .46],
  rush:    [1.24, .28,.42,.56,.70,.99],
  blink:   [.62, .31],
  bomb:    [2.15, 1.58],
  counter: [1.32],
  chops:   [.94, .10,.24,.38,.52,.68],
  fission: [.88, .42],
  gate:    [.91, .50],
  serious: [1.64, .96],
  jab:     [.38, .145],
  smash:   [.64, .31],
  dash:    [.24],
  combo:   [1.12, .38,.58,.80],
};
const kits = {goku:['beam','rush','blink','bomb'], garou:['counter','fission','gate','serious']};
export function contactTime(action, index=1) {
  return moves[action.name][index];
}
function start(p,name) {
  p.action = { name, t:0, charge:0, next:1, duration:moves[name][0] };
  p.guard = false;
}
export function createFight(id, other, pos, target, effect = ()=>{}) {
  const hero = fighter(id,pos), cpu = fighter(other,target);
  let chain = 0, chainWindow = 0, queuedStrike = false;
  function beginStrike() {
    start(hero,'jab');
    hero.action.chain = chainWindow > 0 ? (chain+1)%3 : 0;
    chain = hero.action.chain;
    chainWindow = .79;
    queuedStrike = false;
  }
  const fight = {hero,cpu,dashCD:0,over:false,warp:false,holding:false,blocking:false,attack:false,
    dash(input) {
      if (fight.over || hero.stun || fight.dashCD || fight.blocking) return;
      const a = hero.action;
      // Only cancel recovery, never skip anticipation or repeat an impact.
      if (a && (!['jab','smash'].includes(a.name) || a.next===1)) return;
      start(hero,'dash');
      const length = Math.hypot(input.x,input.y);
      hero.action.dir = length > .12 ? {x:input.x/length,y:input.y/length} : {x:0,y:1};
      fight.dashCD = 1.15;
      queuedStrike = false;
      effect('dash',pos,id);
    },
    smash() {
      if (fight.over || hero.stun || fight.blocking) return;
      const a = hero.action;
      if (a && (a.name!=='jab' || a.next===1)) return;
      start(hero,'smash');
      chainWindow = 0;
      queuedStrike = false;
    },
    strike(on) {
      fight.attack=on;
      if (!on || fight.over || hero.stun || fight.blocking) return;
      if (!hero.action) beginStrike();
      else if (hero.action.name === 'jab' && hero.action.duration - hero.action.t < .14) queuedStrike = true;
    },
    use, tick, ai:true, release(){ queuedStrike = false; fight.holding = fight.blocking = fight.attack = false; }};
  let delay = 2.1, turn = 0;
  function use(slot) {
    if (fight.over) return;
    if (slot === 4) {
      if (hero.meter >= 100) { hero.meter=0; hero.boost=10; effect('awake',pos); }
      return;
    }
    const name = kits[id][slot];
    if (!name || hero.cd[slot]>0 || hero.action || (hero.stun && name!=='blink')) return;
    hero.stun = hero.down = hero.air = hero.lift = 0;
    hero.push = {x:0,z:0};
    hero.cd[slot] = hero.data.cooldowns[slot];
    chainWindow = 0;
    queuedStrike = false;
    start(hero,name);
    if (name==='beam') fight.holding = true;
    if (name==='bomb') hero.action.center = {x:target.x,z:target.z};
  }
  function hit(p,q,amount,force,stun,options={}) {
    if (q.down || fight.over || (q.action?.name==='blink' && q.action.t < .32)) return;
    if (q.action?.name==='dash' && q.action.t<.13) return;
    if (options.melee && q.action?.name==='counter') {
      start(q,'chops');
      p.action=null;
      p.stun=.82;
      effect('counter',q.pos);
      return;
    }
    const blocked = q.guard && !options.breaks;
    const damage = Math.round(amount * (p.boost ? 1.38 : 1) * (blocked ? .12 : 1));
    q.hp = Math.max(0,q.hp-damage);
    if (!p.boost) p.meter = clamp(p.meter + damage/85,100);
    if (!q.boost) q.meter = clamp(q.meter + damage/165,100);
    const dir = direction(p.pos,q.pos);
    q.push = {x:dir.x*force*(blocked?.12:1),z:dir.z*force*(blocked?.12:1)};
    if (!blocked) {
      q.action = null;
      q.guard = false;
      const falls = options.launch || options.slam || force>=1.25;
      q.stun = falls ? Math.max(.9,stun) : stun;
      q.down = falls ? q.stun : 0;
      if (falls) {
        q.fallDuration=q.down;
        q.lift=options.launch ? 4.4 : options.slam ? 1.75 : 3.15;
      }
    }
    effect(blocked?'guard':'hit',q.pos,damage,!blocked && (options.launch || options.slam || damage>=1000));
    if (!q.hp) {
      q.air=q.lift=0;
      fight.over=true;
      fight.release();
      p.action=null;
      q.down=1;
      q.action=null;
    }
  }
  function impact(p,q,a,last) {
    const d = distance(p.pos,q.pos);
    const melee = {melee:true};
    switch (a.name) {
      case 'beam': {
        const dx=q.pos.x-p.pos.x, dz=q.pos.z-p.pos.z;
        const along=dx*a.aim.x+dz*a.aim.z;
        const offset=Math.abs(dx*a.aim.z-dz*a.aim.x);
        const end={x:p.pos.x+a.aim.x*d,z:p.pos.z+a.aim.z*d};
        effect('beam',p.pos,end,a.charge);
        if (along>0 && offset<=.42+.16*a.charge) hit(p,q,1800+900*a.charge,2.45,.53);
        break;
      }
      case 'rush':
        if (d<1.85) hit(p,q,last?1100:340,last?1.35:0,last?.87:.34,{melee:true,slam:last});
        break;
      case 'blink':
        if (d<1.9) hit(p,q,1320,1.35,.48,melee); break;
      case 'bomb':
        effect('bomb',a.center);
        if (distance(a.center,q.pos)<2.55) hit(p,q,3800,2.4,1,{slam:true,breaks:true});
        break;
      case 'chops':
        if (d<2) hit(p,q,last?960:405,last?1.85:0,last?.65:.23,melee); break;
      case 'fission':
        effect('fission',p.pos);
        if (d<2.15) hit(p,q,2650,2.7,.79,{melee:true,breaks:true}); break;
      case 'gate':
        effect('gate',q.pos);
        if (d<2.1) hit(p,q,1890,.45,.89,{melee:true,slam:true}); break;
      case 'serious':
        effect('serious',p.pos,q.pos);
        hit(p,q,3710,3,1,{breaks:true,slam:true}); break;
      case 'smash':
        if (d<1.68) hit(p,q,1120,2.05,.72,{melee:true,launch:true,breaks:true});
        break;
      case 'jab':
        if (d<1.58) {
          const finisher = a.chain === 2;
          hit(p,q,490,finisher ? 1.25 : .12,finisher ? .58 : .30,{melee:true,launch:finisher});
        } else chainWindow = 0;
        break;
      case 'combo':
        if (d<1.72) hit(p,q,last?690:390,last?1.25:0,last?.55:.29,melee); break;
    }
  }
  function advance(p,q,dt) {
    const a=p.action;
    if (!a) return;
    if (a.name==='beam' && fight.holding && a.charge<1) {
      a.charge=Math.min(1,a.charge+dt/.85);
      return;
    }
    const before = a.t;
    a.t+=dt;
    if (a.name==='dash') {
      const ease = t=>1-(1-Math.min(1,t/.19))**3;
      walk(p.pos,q.pos,a.dir,1.75*(ease(a.t)-ease(before)),{});
    }
    if (a.name==='jab' || a.name==='smash') {
      const contact = contactTime(a);
      const step = Math.min(contact,a.t)-Math.min(contact,before);
      const reach = a.name==='smash' ? .65 : .27;
      shift(p.pos,direction(p.pos,q.pos),clamp(distance(p.pos,q.pos)-SPACING,reach*step/contact));
    }
    const dir=direction(p.pos,q.pos);
    if (a.name==='beam' && a.t>=.34 && !a.aim) a.aim=dir;
    if (a.name==='rush' && a.t-dt<.28) {
      const travel = Math.min(dt,.28-a.t+dt)*11;
      shift(p.pos,dir,clamp(distance(p.pos,q.pos)-SPACING,travel));
    }
    if ((a.name==='blink'||a.name==='gate') && a.t>=.12 && !a.warped) {
      a.warped=true;
      effect(a.name,p.pos);
      // Leave room behind a target backed up against the edge.
      p.pos.x=q.pos.x+dir.x*1.1;
      p.pos.z=q.pos.z+dir.z*1.1;
      constrain(p.pos);
      if (distance(p.pos,q.pos)<1.06) {
        q.pos.x=p.pos.x-dir.x*1.1;
        q.pos.z=p.pos.z-dir.z*1.1;
      }
      fight.warp=true;
      effect(a.name,p.pos);
    }
    const timeline=moves[a.name];
    while (p.action===a && a.t>=timeline[a.next]) {
      a.next++;
      impact(p,q,a,a.next===timeline.length);
    }
    if (a.t>=a.duration) p.action=null;
  }
  function tick(dt) {
    fight.warp=false;
    if (fight.over) return;
    fight.dashCD=Math.max(0,fight.dashCD-dt);
    for (const p of [hero,cpu]) {
      if (p.air || p.lift) {
        p.lift-=18*dt;
        p.air=Math.max(0,p.air+p.lift*dt);
        if (!p.air) { p.lift=0; effect('land',p.pos); }
      }
      p.stun=Math.max(0,p.stun-dt);
      p.down=Math.max(0,p.down-dt);
      p.boost=Math.max(0,p.boost-dt);
      for(let i=0;i<4;i++) p.cd[i]=Math.max(0,p.cd[i]-dt);
      const decay=Math.exp(-9*dt);
      shift(p.pos,p.push,1-decay);
      p.push.x*=decay;
      p.push.z*=decay;
    }
    hero.guard=fight.blocking && !hero.action && !hero.stun;
    chainWindow = Math.max(0,chainWindow-dt);
    if (hero.stun || hero.guard) {
      chainWindow = 0;
      queuedStrike = false;
    } else if (!hero.action && (fight.attack || queuedStrike)) beginStrike();
    cpu.speed=0;
    if (fight.ai && !cpu.action && !cpu.stun) {
      delay-=dt;
      const gap=distance(pos,target);
      cpu.guard=turn%3===2 && delay>.52;
      if (!cpu.guard && gap>1.23 && delay<1.25) {
        cpu.speed=cpu.id==='goku'?1.42:1.85;
        const step=Math.min(cpu.speed*dt,gap-1.23);
        cpu.speed=dt ? step/dt : 0;
        shift(target,direction(target,pos),step);
        cpu.steps+=step;
      } else if (delay<=0 && gap<=1.45) {
        start(cpu,'combo');
        turn++;
        delay=1.5;
      }
    }
    advance(hero,cpu,dt);
    if (!fight.over) advance(cpu,hero,dt);
    constrain(pos);
    if (distance(pos,target)<SPACING) {
      const dir=direction(target,pos);
      shift(pos,dir,SPACING-distance(pos,target));
      shift(target,dir,Math.min(0,distance(pos,target)-SPACING));
    }
  }
  return fight;
}
