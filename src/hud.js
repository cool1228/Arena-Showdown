/* In-match HUD: health bars, battleground-style skill cluster (4 skills + basic attack), awakening bar, damage numbers, KO banner. */

const I = {
  note:'<path d="M9 4L21 1V16A4 3 0 1 1 19 13V6L11 8V19A4 3 0 1 1 9 16Z"/>',
  star:'<path d="M12 1L15 8L23 9L17 14L19 22L12 18L5 22L7 14L1 9L9 8Z"/>',
  kame:    '<circle cx="6.5" cy="12" r="4.2"/><path d="M11 8.6h11v6.8H11z" opacity=".85"/><path d="M13 6h9M13 18h9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/>',
  meteor:  '<path d="M3 19 13 3l2.2 1.4L5.4 20.4zM9.5 21 18 8l2.2 1.4L12 22.2zM14 12.5 20.5 3l1.8 1.2L16 13.8z"/>',
  instant: '<path d="M12 1.5 14.8 9l7.7 3-7.7 3L12 22.5 9.2 15 1.5 12l7.7-3z"/>',
  spirit:  '<circle cx="12" cy="12" r="6.4"/><circle cx="12" cy="12" r="10.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2.6"/>',
  water:   '<path d="M12 2s6.4 7 6.4 11.2a6.4 6.4 0 0 1-12.8 0C5.6 9 12 2 12 2z"/><path d="M9 14a3 3 0 0 0 3 3" fill="none" stroke="#06121b" stroke-width="1.6" stroke-linecap="round"/>',
  fission: '<path d="M12 1l2.2 6.2L20 4l-3 6 6.2 2-6.2 2 3 6-5.8-3.2L12 23l-2.2-6.2L4 20l3-6-6.2-2L7 10 4 4l5.8 3.2z"/>',
  gate:    '<ellipse cx="12" cy="12" rx="6" ry="10" fill="none" stroke="currentColor" stroke-width="2.6"/><ellipse cx="12" cy="12" rx="2.2" ry="5"/>',
  serious: '<path d="M2 8.5h13V4l7 8-7 8v-4.5H2z"/>',
  basic:   '<path d="M6 11V7a2 2 0 0 1 4 0v-1a2 2 0 0 1 4 0v1a2 2 0 0 1 4 1v6a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-5z"/>',
  awaken:  '<path d="M13 2 5 14h6l-1 8 8-12h-6z"/>',
};
const ico = n => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${I[n] || I.basic}</svg>`;

const CSS = `
#hud{position:fixed;inset:0;z-index:4;pointer-events:none;color:var(--ink);font-family:'Rajdhani','Segoe UI',system-ui,sans-serif;letter-spacing:.03em;
  opacity:0;transition:opacity .5s;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;--bw:clamp(150px,30vw,480px)}
body.combatHidden #ui.versus .joy{display:none}
#hud.on{opacity:1}
#hud *{box-sizing:border-box}
/* health */
.hp{position:absolute;top:max(10px,env(safe-area-inset-top));width:var(--bw)}
.hp.l{left:max(14px,env(safe-area-inset-left))}.hp.r{right:max(14px,env(safe-area-inset-right));text-align:right}
.hp .who{display:flex;align-items:baseline;gap:10px;font-weight:700;font-size:clamp(15px,2.3vh,22px);letter-spacing:.1em;text-transform:uppercase;text-shadow:0 2px 8px #000}
.hp.r .who{flex-direction:row-reverse}
.hp .who em{font-style:normal;font-size:11px;letter-spacing:.3em;color:var(--c)}
.hp .bar{position:relative;height:clamp(12px,2.4vh,20px);margin-top:3px;background:rgba(4,14,22,.72);border:1px solid color-mix(in srgb,var(--c) 50%,transparent);
  transform:skewX(-14deg);overflow:hidden;box-shadow:0 0 18px rgba(0,0,0,.5)}
.hp.r .bar{transform:skewX(14deg)}
.hp .chip,.hp .fill{position:absolute;top:0;bottom:0;left:0;width:100%;transform-origin:left;transition:transform .12s linear}
.hp.r .chip,.hp.r .fill{left:auto;right:0;transform-origin:right}
.hp .fill{background:linear-gradient(180deg,color-mix(in srgb,var(--c) 90%,#fff),var(--c) 55%,color-mix(in srgb,var(--c) 60%,#000))}
.hp .chip{background:rgba(255,255,255,.82);transition:transform .7s .35s cubic-bezier(.3,0,.2,1)}
.hp .bar::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 calc(10% - 1px),rgba(0,0,0,.45) calc(10% - 1px) 10%)}
.hp .num{margin-top:2px;font-size:12px;letter-spacing:.14em;color:var(--dim);font-variant-numeric:tabular-nums}
.hp.low .fill{animation:lowp .5s infinite alternate}
@keyframes lowp{to{filter:brightness(1.6)}}
#round{position:absolute;top:calc(max(10px,env(safe-area-inset-top)) + 31px);left:50%;transform:translateX(-50%);font-weight:700;font-size:clamp(10px,1.7dvh,15px);letter-spacing:.12em;white-space:nowrap;color:#fff;text-shadow:0 1px 4px #000}
.hp .wins{display:flex;margin-inline-start:auto;gap:6px;align-self:center;padding:2px 4px}
.hp.r .wins{margin-inline-start:0;margin-inline-end:auto;flex-direction:row-reverse}
.wins i{height:10px;width:10px;transform:rotate(45deg);background:#071524;border:1px solid var(--c)}
.wins .won{background:#ffdf71;box-shadow:0 0 9px #ffb628;border-color:white}
#hud .hp .who{gap:5px;align-items:center}
.hp .who b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media(max-width:560px){#hud{--bw:36dvw}#hud .hp .who{font-size:12px}#hud .hp .who em{display:none}#hud .wins i{width:7px;height:7px}#hud .ban .bt{font-size:14dvw}#hud .ban button{padding:10px;font-size:13px}#hud .ban .bs{text-align:center;letter-spacing:.14em}}
.hp.hit .bar{animation:hpshake .22s}
@keyframes hpshake{25%{translate:-3px 0}75%{translate:3px 0}}

/* action cluster */
.act{position:absolute;right:max(18px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:flex-end;gap:10px;pointer-events:none}
.awk{position:relative;width:100%;height:clamp(22px,3.6vh,30px);pointer-events:auto;cursor:pointer;background:rgba(4,14,22,.75);border:1px solid rgba(255,200,61,.35);transform:skewX(-14deg);overflow:hidden;
  font:inherit;color:inherit;padding:0;touch-action:manipulation}
.awk .f{position:absolute;inset:0;width:100%;transform-origin:left;transform:scaleX(0);transition:transform .15s linear;background:linear-gradient(90deg,#c88a12,#ffd34d 60%,#fff2b0)}
.awk .tk{position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 calc(25% - 1px),rgba(0,0,0,.5) calc(25% - 1px) 25%)}
.awk span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;transform:skewX(14deg);font-size:12px;font-weight:700;letter-spacing:.28em;text-transform:uppercase;text-shadow:0 1px 4px #000;white-space:nowrap}
.awk.ready{border-color:#ffe08a;animation:awkp .8s infinite alternate;box-shadow:0 0 22px rgba(255,200,61,.6)}
@keyframes awkp{to{box-shadow:0 0 40px rgba(255,200,61,.95);filter:brightness(1.25)}}
.awk.active .f{background:linear-gradient(90deg,#ff9d00,#ffe64d,#fff)}
.awk.active{border-color:#fff2b0;box-shadow:0 0 26px rgba(255,220,90,.7)}
.row{display:flex;align-items:flex-end;gap:clamp(8px,1.4vw,16px);pointer-events:none}
.sk{position:relative;width:var(--sz);height:var(--sz);pointer-events:auto;cursor:pointer;touch-action:none;padding:0;color:var(--ink);font:inherit;
  background:linear-gradient(160deg,rgba(14,42,60,.88),rgba(5,18,28,.9));border:1.5px solid rgba(95,227,255,.55);transform:skewX(-8deg);
  box-shadow:0 6px 18px rgba(0,0,0,.5),inset 0 0 18px rgba(95,227,255,.12);overflow:hidden;transition:transform .12s,box-shadow .2s,border-color .2s}
#hud{--sz:clamp(54px,9.2vh,76px)}
.sk svg{position:absolute;left:50%;top:50%;width:52%;height:52%;transform:translate(-50%,-50%) skewX(8deg);filter:drop-shadow(0 0 6px rgba(95,227,255,.6))}
.sk .kc{position:absolute;right:5px;top:3px;transform:skewX(8deg);font-size:10px;font-weight:700;color:var(--dim);border:0;padding:0}
.sk .nm{position:absolute;left:0;right:0;bottom:2px;transform:skewX(8deg);text-align:center;font-size:9px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);white-space:nowrap;overflow:hidden}
.sk .cdv{position:absolute;inset:0;background:rgba(2,8,14,.78);transform-origin:bottom;transform:scaleY(0)}
.sk .cdt{position:absolute;inset:0;display:grid;place-items:center;transform:skewX(8deg);font-size:calc(var(--sz)*.36);font-weight:700;text-shadow:0 2px 6px #000;opacity:0}
.sk.cd{border-color:rgba(255,255,255,.18)}.sk.cd svg{opacity:.35;filter:none}.sk.cd .cdt{opacity:1}
.sk.ready{animation:rdy 2.4s infinite}
@keyframes rdy{0%,100%{box-shadow:0 6px 18px rgba(0,0,0,.5),inset 0 0 18px rgba(95,227,255,.12)}50%{box-shadow:0 6px 18px rgba(0,0,0,.5),0 0 22px rgba(95,227,255,.55),inset 0 0 22px rgba(95,227,255,.28)}}
.sk.press,.sk:active:not(.cd){transform:skewX(-8deg) scale(.93);border-color:var(--gold)}
.sk.pop{animation:pop .35s}
@keyframes pop{30%{transform:skewX(-8deg) scale(1.14);border-color:#fff;box-shadow:0 0 34px rgba(95,227,255,.95)}}
.sk.hold{border-color:var(--gold);box-shadow:0 0 30px rgba(255,200,61,.65)}
.sk .chg{position:absolute;left:0;right:0;bottom:0;height:100%;background:linear-gradient(0deg,rgba(255,200,61,.55),rgba(255,200,61,0));transform-origin:bottom;transform:scaleY(0)}
.sk.basic{width:calc(var(--sz)*1.22);height:calc(var(--sz)*1.22);border-radius:50%;transform:none;border-color:var(--gold);margin-left:clamp(4px,1vw,12px);
  background:radial-gradient(circle at 35% 30%,rgba(255,200,61,.3),rgba(40,22,4,.9) 70%)}
.sk.basic svg{transform:translate(-50%,-50%);color:#ffe08a}
.sk.basic.press,.sk.basic:active{transform:scale(.92)}
.mn{position:absolute;left:50%;transform:translateX(-50%) skewX(-10deg);top:max(10px,env(safe-area-inset-top));pointer-events:auto;cursor:pointer;font:700 11px 'Rajdhani',sans-serif;letter-spacing:.24em;text-transform:uppercase;color:var(--dim);background:rgba(4,14,22,.6);border:1px solid rgba(95,227,255,.3);padding:5px 14px}
.mn:hover{color:var(--ink);border-color:var(--cy)}
/* floaters / flash / banner */
.fl{position:absolute;font-weight:700;font-size:clamp(20px,3.4vh,34px);text-shadow:0 0 10px rgba(0,0,0,.9),0 2px 0 #000;pointer-events:none;animation:fl .9s cubic-bezier(.2,.8,.3,1) forwards;font-variant-numeric:tabular-nums;white-space:nowrap}
.fl.big{font-size:clamp(28px,5.2vh,52px);color:#ffd34d}.fl.me{color:#ff6a5e}.fl.txt{font-size:clamp(16px,2.6vh,26px);letter-spacing:.3em;color:#9be8ff;text-transform:uppercase}
@keyframes fl{0%{opacity:0;transform:translate(-50%,0) scale(.6)}15%{opacity:1;transform:translate(-50%,-14px) scale(1.2)}100%{opacity:0;transform:translate(-50%,-70px) scale(.9)}}
.flash{position:absolute;inset:0;opacity:0;transition:opacity .25s;background:#fff}
.ban{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:8px;opacity:0;pointer-events:none;transition:opacity .5s;background:radial-gradient(ellipse at center,rgba(2,9,16,.55),rgba(2,9,16,.85))}
body.roundEnded #ui.versus .joy,body.roundEnded #hud .act,body.roundEnded #bpm{visibility:hidden}
.ban.burnout{align-content:start;padding-top:13dvh;background:linear-gradient(#030614a8,transparent 57%)}
.ban.burnout .bt{font-size:min(11dvh,11dvw);letter-spacing:.08em}
.ban.on{opacity:1}.ban.on .bt{animation:bt .8s cubic-bezier(.2,1.2,.3,1)}
.ban .bt{font-size:clamp(54px,16vh,150px);font-weight:700;letter-spacing:.14em;font-style:italic;line-height:1;text-shadow:0 0 40px var(--bc,#5fe3ff);color:#fff;transform:skewX(-8deg)}
.ban .bs{font-size:clamp(14px,2.4vh,22px);letter-spacing:.3em;color:var(--dim);text-transform:uppercase}
.ban .ba{display:flex;gap:14px;margin-top:14px;pointer-events:auto}
.ban button{font:700 clamp(14px,2.2vh,18px) 'Rajdhani',sans-serif;letter-spacing:.2em;text-transform:uppercase;color:var(--ink);padding:10px 26px;cursor:pointer;
  background:rgba(7,28,42,.8);border:1.5px solid var(--cy);transform:skewX(-8deg)}
.ban button:hover,.ban button:focus-visible{background:var(--cy);color:#06121b;outline:0}
@keyframes bt{0%{opacity:0;transform:skewX(-8deg) scale(1.8)}100%{opacity:1;transform:skewX(-8deg) scale(1)}}
.kdbg{position:absolute;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);font-size:11px;letter-spacing:.22em;color:var(--dim);text-transform:uppercase;white-space:nowrap}
@media (pointer:coarse){.kdbg,.sk .kc{display:none}}
@media (max-height:620px){
  #hud{--sz:clamp(46px,14vh,58px)}
  .act{gap:6px;right:max(12px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom))}
  .awk{height:20px}.awk span{font-size:10px}
  .sk .nm{display:none}
  .hp .num{display:none}.hp .who{font-size:14px}
}
@media (max-width:640px) and (orientation:portrait){
  .act{left:10px;right:10px;align-items:stretch}.row{justify-content:space-between}
}
#bpm{position:absolute;top:clamp(52px,12dvh,96px);left:4%;width:clamp(130px,23dvw,260px);font:700 12px Rajdhani,sans-serif;letter-spacing:.1em;color:#80fff7;background:linear-gradient(110deg,#040d1eee,#151026af);padding:5px 9px;border-left:2px solid #39c5bb}
#bpm.cpu{left:auto;right:4%}#bpm.hot{color:white;box-shadow:0 0 14px #e12885aa}
#bpm i{height:5px;display:block;margin-top:3px;background:linear-gradient(90deg,#39c5bb,#7cf9ff,#e12885) left/var(--fill) 100% no-repeat;mask:repeating-linear-gradient(90deg,black 0 9%,transparent 9% 10%)}
.act .awk span{letter-spacing:.12em}
#hud .act.ultimate .sk:not(.basic):not(.guard) .nm{display:block;font-size:clamp(7px,1dvw,9px);color:#fff;letter-spacing:.04em}
#hud .act.ultimate .sk:not(.basic):not(.guard) svg{top:43%;height:46%}
.act .tools{display:flex;width:100%;gap:9px;align-items:center}
.tools .awk{width:auto;flex:1;min-height:26px}
.tools .dash,.tools .mine{min-height:32px;width:23%;pointer-events:auto;touch-action:none;cursor:pointer;transform:skewX(-12deg);border:1px solid var(--cy);background:#091726ee;color:#abf6ff;font:700 11px Rajdhani,sans-serif;letter-spacing:.08em}
.tools .dash:disabled,.tools .mine:disabled{color:#a2afbd;border-color:#647890}
.act .guard{border-color:#79dcff;font-weight:700;letter-spacing:.06em;font-size:clamp(9px,1.4dvw,12px);touch-action:none}
.guard.press{background:#195879;box-shadow:inset 0 0 18px #5adfff66}
@media(orientation:landscape) and (max-width:760px){
 #hud{--sz:min(8.6dvw,15dvh)}.row{gap:1dvw}.act{bottom:3dvh}
}
@media(orientation:portrait){#hud{--sz:13dvw}.row{gap:1dvw}.sk.basic{margin-left:0}}
@media (prefers-reduced-motion:reduce){#hud *{animation-duration:.01s!important}}
`;

export function createHud(cb = {}) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const root = document.createElement('div'); root.id = 'hud';
  root.innerHTML = `
    <div class="hp l" id="hpl" style="--c:var(--p1)"><div class="who"><em>P1</em><b></b><span class="wins"><i></i><i></i></span></div><div class="bar"><div class="chip"></div><div class="fill"></div></div><div class="num"></div></div>
    <div class="hp r" id="hpr" style="--c:var(--p2)"><div class="who"><em>P2</em><b></b><span class="wins"><i></i><i></i></span></div><div class="bar"><div class="chip"></div><div class="fill"></div></div><div class="num"></div></div>
    <div id="bpm" hidden><span></span><i></i></div>
    <div class="act" id="act">
      <div class="tools"><button class="awk" id="awk" aria-label="Awakening"><div class="f"></div><div class="tk"></div><span>Awakening</span></button><button class="dash" aria-label="Dash">DASH · Q</button><button class="mine" aria-label="Plant mine">MINE · M</button></div>
      <div class="row" id="row"></div>
    </div>
    <div id="round"></div><button class="mn" id="mn" aria-label="Menu">Menu</button>
    <div class="flash" id="flash"></div>
    <div class="ban" id="ban"><div class="bt"></div><div class="bs"></div><div class="ba"></div></div>`;
  document.body.appendChild(root);
  const $ = s => root.querySelector(s);
  const S = { sk: [], basic: null, cache: [] };
  const hp = { p1: { el: $('#hpl') }, p2: { el: $('#hpr') } };
  for (const k of ['p1', 'p2']) { const e = hp[k].el; Object.assign(hp[k], { fill: e.querySelector('.fill'), chip: e.querySelector('.chip'), num: e.querySelector('.num'), name: e.querySelector('b'), last: 1 }); }
  const mine=root.querySelector('.mine');
  const dash=root.querySelector('.dash');
  dash.onpointerdown=e=>{e.preventDefault();cb.onDash();};
  mine.onclick=()=>cb.onMine();
  const awk = $('#awk'), awkF = awk.querySelector('.f'), awkS = awk.querySelector('span');
  let awkMode = '';

  $('#mn').addEventListener('click', () => cb.onMenu && cb.onMenu());
  awk.addEventListener('pointerdown', e => { e.preventDefault(); cb.onAwaken && cb.onAwaken(); });

  function build(skills) {
    const row = $('#row'); row.innerHTML = ''; S.sk = []; S.cache = [];
    skills.forEach((s, i) => {
      const b = document.createElement('button'); b.className = 'sk ready'; b.setAttribute('aria-label', s.name);
      b.innerHTML = `${ico(s.icon)}<span class="kc">${i + 1}</span><span class="nm">${s.short || s.name}</span><div class="chg"></div><div class="cdv"></div><div class="cdt"></div>`;
      const down = e => { e.preventDefault(); b.setPointerCapture && b.setPointerCapture(e.pointerId); b.classList.add('press'); cb.onSkillDown && cb.onSkillDown(i); };
      const up = e => { b.classList.remove('press'); cb.onSkillUp && cb.onSkillUp(i); };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', e => e.preventDefault());
      row.appendChild(b);
      S.sk.push({ el: b, cdv: b.querySelector('.cdv'), cdt: b.querySelector('.cdt'), chg: b.querySelector('.chg') });
      S.cache.push({ f: -1, t: '', hold: false });
    });
    const guard=document.createElement('button');
    guard.className='sk guard'; guard.innerHTML='GUARD<br>B';
    guard.onpointerdown=e=>{
      e.preventDefault();guard.setPointerCapture(e.pointerId);
      guard.classList.add('press');cb.onGuard(true);
    };
    guard.onpointercancel=guard.onlostpointercapture=guard.onpointerup=()=>{
      guard.classList.remove('press');cb.onGuard(false);
    };
    guard.oncontextmenu=e=>e.preventDefault();
    row.appendChild(guard);
    const bb = document.createElement('button'); bb.className = 'sk basic'; bb.setAttribute('aria-label', 'Attack');
    bb.innerHTML = `${ico('basic')}<span class="kc" style="right:50%;transform:translateX(50%);top:6px">J</span>`;
    bb.addEventListener('pointerdown', e => { e.preventDefault(); bb.classList.add('press'); cb.onBasic && cb.onBasic(); });
    const bu = () => bb.classList.remove('press'); bb.addEventListener('pointerup', bu); bb.addEventListener('pointercancel', bu);
    bb.addEventListener('contextmenu', e => e.preventDefault());
    row.appendChild(bb); S.basic = bb;
  }

  const api = {
    /** p1/p2: {id,name,epithet,color}; skills: the local player's skill list */
    setup(p1, p2, skills) {
      for (const [k, p] of [['p1', p1], ['p2', p2]]) { hp[k].name.textContent = p.name; hp[k].el.style.setProperty('--c', k === 'p1' ? 'var(--p1)' : 'var(--p2)'); hp[k].last = 1; this.setHP(k, 1, 1, true); }
      awkMode=null;S.hunter=p1.id==='gon';S.required=p1.required;this.awakenKey=p1.id==='miku'?'G':'F';this.setMine(0); this.setSkills(skills,false); this.setAwaken(0, 'charging'); this.clearBanner();
    },
    round(number,wins){
      $('#round').textContent=number===3?'FINAL':'ROUND '+number;
      for(const side of ['p1','p2']){
        const row=hp[side].el.querySelector('.wins');
        row.setAttribute('aria-label',wins[side]+' rounds won');
        [...row.children].forEach((pip,i)=>pip.classList.toggle('won',i<wins[side]));
      }
    },
    show(on) { document.body.classList.toggle('combatHidden',!on); root.classList.toggle('on', !!on); },
    dash(seconds){
      const label=seconds>0?seconds.toFixed(1):'DASH · Q';
      if(dash.textContent!==label){dash.textContent=label;dash.disabled=seconds>0;}
    },
    setSkills(skills,active){$('#act').classList.toggle('ultimate',active);build(skills);},
    bpm(f){
      const box=$('#bpm');
      box.hidden=!f;
      if(!f)return;
      box.classList.toggle('cpu',!f.human);
      box.classList.toggle('hot',f.encore>0);
      const text=f.encore>0?'ENCORE · '+f.encore.toFixed(1)+'s':'BPM  '+f.bpm+' / 10';
      if(box.firstChild.textContent!==text){
        box.firstChild.textContent=text;
        box.style.setProperty('--fill',(f.encore?f.encore/8:f.bpm/10)*100+'%');
      }
    },
    setMine(seconds){
      const text=seconds>0?'MINE '+Math.ceil(seconds)+'s':'MINE · M';
      if(mine.textContent!==text){mine.textContent=text; mine.disabled=seconds>0;}
    },
    setHP(side, cur, max, silent) {
      const h = hp[side], f = Math.max(0, cur / max);
      if(!silent && h.last===f)return;
      h.fill.style.transform = `scaleX(${f})`; h.chip.style.transform = `scaleX(${f < h.last || silent ? Math.max(f, silent ? f : h.last) : f})`;
      if (silent) h.chip.style.transform = `scaleX(${f})`; else requestAnimationFrame(() => { h.chip.style.transform = `scaleX(${f})`; });
      h.num.textContent = `${Math.ceil(Math.max(0, cur)).toLocaleString('en-US')} / ${max.toLocaleString('en-US')}`;
      h.el.classList.toggle('low', f < 0.25);
      if (!silent && f < h.last) { h.el.classList.remove('hit'); void h.el.offsetWidth; h.el.classList.add('hit'); }
      h.last = f;
    },
    setAwaken(frac, mode, remaining=0) {
      awkF.style.transform = `scaleX(${Math.min(1, Math.max(0, frac))})`;
      const points=Math.floor(frac*S.required);
      if (mode !== awkMode || (mode==='charging' && S.points!==points) || (mode==='active' && Math.ceil(remaining)!==S.seconds)) {
        S.points=points;S.seconds=Math.ceil(remaining);
        awkMode = mode; awk.classList.toggle('ready', mode === 'ready'); awk.classList.toggle('active', mode === 'active');
        awkS.textContent = mode === 'ready' ? 'Awaken · '+this.awakenKey : mode === 'active' ? (S.hunter?'Burnout in ':'Awakened · ')+S.seconds+'s' : 'ULT · '+points+'/'+S.required;
      }
    },
    /** per frame: [{rem,total,hold}] */
    setCooldowns(list) {
      list.forEach((c, i) => {
        const s = S.sk[i], k = S.cache[i]; if (!s) return;
        const f = c.rem > 0 ? c.rem / c.total : 0, t = c.rem > 0 ? String(Math.ceil(c.rem)) : '';
        if (Math.abs(f - k.f) > 0.003) { s.cdv.style.transform = `scaleY(${f})`; k.f = f; }
        if (t !== k.t) { s.cdt.textContent = t; s.el.classList.toggle('cd', !!t); s.el.classList.toggle('ready', !t); if (!t && k.t) this.pop(i); k.t = t; }
        const h = c.hold || 0; if (h !== k.hold) { s.chg.style.transform = `scaleY(${h})`; s.el.classList.toggle('hold', h > 0); k.hold = h; }
      });
    },
    pop(i) { const e = S.sk[i] && S.sk[i].el; if (!e) return; e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); },
    floatText(x, y, text, cls = '') {
      const e = document.createElement('div'); e.className = 'fl ' + cls; e.textContent = text; e.style.left = x + 'px'; e.style.top = y + 'px';
      root.appendChild(e); setTimeout(() => e.remove(), 950);
    },
    flash(color = '#fff', a = 0.5) {
      const f = $('#flash'); f.style.background = color; f.style.transition = 'none'; f.style.opacity = a * 0.55; void f.offsetWidth; f.style.transition = 'opacity .35s'; f.style.opacity = 0;
    },
    banner(title, sub, actions = [], color) {
      document.body.classList.add('roundEnded');
      const b = $('#ban'); b.style.setProperty('--bc', color || '#5fe3ff');
      b.classList.toggle('burnout',title==='BURNOUT');
      b.querySelector('.bt').textContent = title; b.querySelector('.bs').textContent = sub || '';
      const a = b.querySelector('.ba'); a.innerHTML = '';
      actions.forEach(x => { const btn = document.createElement('button'); btn.textContent = x.label; btn.addEventListener('click', x.run); a.appendChild(btn); });
      b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); b.style.pointerEvents = actions.length ? 'auto' : 'none';
    },
    clearBanner() { document.body.classList.remove('roundEnded');const b = $('#ban');b.querySelector('.ba').replaceChildren(); b.classList.remove('on'); b.style.pointerEvents = 'none'; },
  };
  return api;
}
