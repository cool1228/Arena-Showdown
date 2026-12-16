const icons = [
  'M2 18L15 7M6 21L19 10M2 12L9 5M13 3Q22 2 21 11Q16 14 13 3Z',
  'M3 15L10 5L14 8L18 6L22 11L16 20L7 21ZM10 5L14 12M14 8L18 14M3 15L10 14L13 18',
  'M3 17L13 3L11 10H21L10 22L13 14H3ZM2 7H6M18 18H22',
  'M12 1L15 8L22 5L18 12L23 16L15 16L12 23L9 16L1 18L6 12L2 5L9 8Z'
];
export function createHUD(back,rematch,readDirection,toggleAudio) {
  const root=document.querySelector('.vs');
  const style=document.createElement('style');
  style.textContent=`
  .vs{--gold:#ffd56c;--cyan:#7deaff;--slot:clamp(48px,16dvh,86px);--edge:#70c8e279}
  .vs button{touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;pointer-events:auto;color:white;font:700 12px/1.05 'Rajdhani',sans-serif;text-transform:uppercase}
  .vs .vsback{top:1dvh;bottom:auto;min-height:38px;width:42px;letter-spacing:0;font-size:20px;padding:0}
  .vs .sound{position:absolute;top:max(48px,12dvh);left:4%;padding:8px 11px;border:1px solid var(--edge);border-radius:6px;color:var(--cyan);background:#07111ed9;font-size:10px}
  .vs .plate i{transform-origin:left;transition:transform .18s}
  .vs .plate.r i{transform-origin:right}
  .rack{position:absolute;bottom:2dvh;left:50%;transform:translateX(-50%);width:min(52%,490px);display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
  .rack button,.actions button,.result button{position:relative;overflow:hidden;background:linear-gradient(145deg,#0c293fed,#050e1bf5);border:1px solid var(--edge);border-bottom:2px solid var(--cyan);padding:0}
  .rack .skill{display:flex;flex-direction:column;align-items:center;justify-content:center;height:var(--slot);gap:3px;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px);font-size:clamp(9px,1.35dvw,12px);text-wrap:balance}
  .skill svg{height:36%;stroke:var(--cyan);stroke-width:1.7;fill:none;filter:drop-shadow(0 0 4px #44cfff)}
  .skill small{position:absolute;left:8%;top:8%;color:var(--gold)}
  .skill output{position:absolute;inset:0;background:#04101ac9;display:grid;place-items:center;font-size:19px}
  .skill output:empty{display:none}
  .rack .awake{grid-column:1/-1;height:clamp(22px,5dvh,30px);letter-spacing:.15em;border:1px solid #ffdb7677;font-size:10px;background:linear-gradient(90deg,#b1690a var(--fill),#070f1eee var(--fill))}
  .rack .ready{box-shadow:0 0 12px #ffc44b88;border-color:var(--gold)}
  .actions{position:absolute;bottom:6%;right:3%;width:19%;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;justify-items:center;max-width:min(158px,40dvh)}
  .actions button{width:100%;aspect-ratio:1;border-radius:50%;font-size:clamp(9px,1.55dvw,14px)}
  .actions button:nth-child(2){border-bottom-color:var(--gold)}.actions button.cooling{opacity:.6}
  .vs button:active,.vs button.lit{background:#206181;border-color:white}
  .vs .stick{left:3%;width:min(18%,30dvh,146px)}
  .result{position:absolute;inset:0;background:#01051399;display:grid;place-content:center;text-align:center;gap:14px;font-size:clamp(32px,8dvh,68px);letter-spacing:.1em;color:var(--gold);pointer-events:auto}
  .result[hidden]{display:none}.result button{padding:14px 28px}
  .callout{position:absolute;top:18%;left:50%;transform:translateX(-50%);font-weight:700;letter-spacing:.12em;font-size:clamp(10px,2.7dvh,18px);text-shadow:0 2px 5px black;white-space:nowrap}
  @media(max-width:660px){.rack{gap:2px}.rack .skill{font-size:8px}.skill small{left:12%}.vs .vsback{width:30px}.vs{gap:40px}}
  @media(orientation:portrait){.rack{width:94%}.actions,.vs .stick{bottom:calc(var(--slot) + 9dvh)}.actions{width:36%}.vs{gap:44px}.vs .plate{padding:8px 5px}.vs .plate b{font-size:12px}}
  `;
  document.head.appendChild(style);
  const exit=root.querySelector('.vsback');
  exit.textContent='‹';
  exit.title='Character select (Esc)';
  exit.setAttribute('aria-label',exit.title);
  root.insertAdjacentHTML('beforeend',`
    <div class="rack"><button class="awake"></button>${icons.map((d,i)=>`
      <button class="skill"><small>${i+1}</small><svg viewBox="0 0 24 24"><path d="${d}"/></svg><span></span><output></output></button>`).join('')}</div>
    <div class="actions"><button>Dash<br>K</button><button>Smash<br>L</button><button>Guard<br>F</button><button>Strike<br>J</button></div>
    <button class="sound" aria-label="Mute combat sound" aria-pressed="false">SFX ON</button>
    <div class="callout"></div>
    <div class="result" hidden><strong></strong><button>Rematch</button><button>Character select</button></div>`);
  const sound=root.querySelector('.sound');
  sound.onclick=()=>{
    const muted=toggleAudio();
    sound.textContent=muted?'SFX OFF':'SFX ON';
    sound.setAttribute('aria-pressed',String(muted));
  };
  const slots=[...root.querySelectorAll('.skill')];
  const awake=root.querySelector('.awake');
  const result=root.querySelector('.result');
  result.children[1].onclick=rematch;
  result.children[2].onclick=back;
  const actions=root.querySelectorAll('.actions button');
  const plates=[...root.querySelectorAll('.plate')];
  const status=root.querySelector('.callout');
  let fight;
  function press(i,on) {
    if (!fight || fight.over) return;
    if(i===5 && on) fight.dash(readDirection());
    else if(i===6 && on) fight.smash();
    else if(i===7) fight.blocking=on;
    else if(i===8) fight.strike(on);
    else if(on) fight.use(i);
    else if(i===0) fight.holding=false;
  }
  [...slots,awake,...root.querySelectorAll('.actions button')].forEach((el,i)=>{
    el.onpointerdown=e=>{el.setPointerCapture(e.pointerId); press(i,true);};
    el.onlostpointercapture=el.onpointercancel=el.onpointerup=()=>press(i,false);
    el.oncontextmenu=e=>e.preventDefault();
  });
  const keys=['Digit1','Digit2','Digit3','Digit4','KeyG','KeyK','KeyL','KeyF','KeyJ'];
  for(const type of ['keydown','keyup']) addEventListener(type,e=>{
    const i=keys.indexOf(e.code);
    if(fight && i>=0 && !e.repeat && !e.ctrlKey && !e.metaKey) press(i,type==='keydown');
  });
  for (const event of ['blur','pagehide']) addEventListener(event,()=>fight?.release());
  document.addEventListener('visibilitychange',()=>fight?.release());
  function reset(next) {
    fight=next;
    result.hidden=true;
    if (!fight) return;
    const labels=fight.hero.id==='goku'?['Kamehameha','Meteor Combo','Instant Transmission','Spirit Bomb']:
      ['Water Stream','Nuclear Fission','Hyperspace Gate','Serious Punch'];
    slots.forEach((el,i)=>{
      el.querySelector('span').textContent=labels[i];
      el.title=fight.hero.data.abilities[i][1]+' · '+fight.hero.data.cooldowns[i]+'s';
    });
    draw();
  }
  function label(el,value) { if(el.textContent!==value) el.textContent=value; }
  function draw() {
    const {hero,cpu,over}=fight;
    for(const [i,p] of [hero,cpu].entries()) {
      label(plates[i].querySelector('span'),p.hp.toLocaleString('en-US')+' HP');
      plates[i].querySelector('i').style.transform='skew(-20deg) scaleX('+p.hp/p.data.health+')';
    }
    slots.forEach((el,i)=>label(el.querySelector('output'),hero.cd[i]?Math.ceil(hero.cd[i])+'s':''));
    awake.style.setProperty('--fill',(hero.boost?hero.boost*10:hero.meter)+'%');
    awake.classList.toggle('ready',hero.meter===100);
    label(awake,hero.boost?'AWAKENED · '+Math.ceil(hero.boost)+'s':hero.meter===100?'AWAKEN  [G]':'AWAKENING  ·  '+Math.floor(hero.meter)+'%');
    const a=hero.action;
    actions[0].classList.toggle('cooling',fight.dashCD>0);
    actions[0].classList.toggle('lit',a?.name==='dash');
    actions[1].classList.toggle('lit',a?.name==='smash');
    actions[2].classList.toggle('lit',hero.guard);
    actions[3].classList.toggle('lit',a?.name==='jab');
    label(status,over?'':a?.name==='beam' && fight.holding && a.charge<1?'CHARGE '+Math.round(a.charge*100)+'%':
      a?.name==='counter'?'COUNTER STANCE':hero.guard?'GUARD':cpu.guard?'ENEMY GUARD':cpu.action?.name==='combo' && cpu.action.t<.38?'INCOMING':'');
    if(over){ result.hidden=false; label(result.firstElementChild,hero.hp?'VICTORY':'DEFEAT'); }
  }
  return {reset,draw};
}
