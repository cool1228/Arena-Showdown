import {bindPress,resetPointers} from './pointers.js';
import { ROSTER, ELEMENTS, LOCKED_BEFORE, LOCKED_AFTER } from './roster.js';

const ICONS = {
  flame: '<path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z"/>',
  bolt:  '<path d="M13 2 5 14h6l-1 8 8-12h-6z"/>',
  frost: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  wind:  '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  star:  '<path d="m12 2 2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z"/>',
  void:  '<path d="M20 14a8 8 0 1 1-9-11 6.5 6.5 0 0 0 9 11z"/>',
  fist:  '<path d="M6 11V7a2 2 0 0 1 4 0v-1a2 2 0 0 1 4 0v1a2 2 0 0 1 4 1v6a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-5z"/>',
  guard: '<path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z"/>',
  ring:  '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="2.6"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[n]}</svg>`;
const BUST = '<svg viewBox="0 0 60 76" aria-hidden="true"><circle cx="30" cy="24" r="13"/><path d="M4 76c1-20 11-30 26-30s25 10 26 30z"/></svg>';

const CSS = `
:root{--cy:#5fe3ff;--gold:#ffc83d;--ink:#e9f7ff;--dim:rgba(233,247,255,.55);--p1:#5fe3ff;--p2:#ff7a52;--panel:rgba(7,20,31,.62)}
#ui{position:fixed;inset:0;z-index:3;pointer-events:none;color:var(--ink);font-family:'Rajdhani','Segoe UI',system-ui,sans-serif;letter-spacing:.02em;
  opacity:0;transition:opacity .9s .4s ease}
#ui.on{opacity:1}
#ui *{box-sizing:border-box}
#ui .shade{position:absolute;inset:0;transition:opacity .6s;
  background:radial-gradient(ellipse 55% 60% at 50% 48%,rgba(2,9,16,.05),rgba(2,9,16,.5) 100%),linear-gradient(90deg,rgba(2,9,16,.88) 0%,rgba(2,9,16,.35) 24%,rgba(2,9,16,0) 40%,rgba(2,9,16,0) 62%,rgba(2,9,16,.45) 76%,rgba(2,9,16,.9) 100%),
             linear-gradient(0deg,rgba(2,9,16,.92) 0%,rgba(2,9,16,.4) 22%,rgba(2,9,16,0) 40%),
             linear-gradient(180deg,rgba(2,9,16,.55),rgba(2,9,16,0) 22%)}
#ui .select{position:absolute;inset:0;transition:opacity .45s,transform .45s}
#ui.versus .select,#ui.versus .shade{opacity:0;pointer-events:none}
#ui.versus .select{transform:scale(1.03)}
#ui #vsl,#ui #vsr{display:none!important}

/* P label + team */
.plabel{position:absolute;left:clamp(18px,4vw,64px);top:clamp(10px,3.5vh,40px)}
.plabel b{display:block;font:300 clamp(56px,11vh,132px)/1 'Rajdhani',sans-serif;color:transparent;-webkit-text-stroke:2px color-mix(in srgb,var(--pc) 70%,transparent);
  text-shadow:0 0 28px color-mix(in srgb,var(--pc) 35%,transparent);transition:all .4s}
.plabel i{display:block;margin-top:4px;font-style:normal;font-size:13px;letter-spacing:.34em;text-transform:uppercase;color:var(--dim)}
.team{position:absolute;left:clamp(18px,4vw,64px);top:clamp(130px,29vh,300px);width:min(250px,22vw)}
.team .bar{height:34px;line-height:34px;padding:0 14px;font-size:16px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;
  background:linear-gradient(90deg,rgba(95,227,255,.16),rgba(95,227,255,.02));border:1px solid rgba(95,227,255,.26);border-left:3px solid var(--pc)}
.dias{display:flex;gap:clamp(22px,3.2vw,46px);margin:clamp(24px,5vh,50px) 0 0 18px}
.dia{position:relative;width:clamp(48px,6.6vw,78px);aspect-ratio:1;transform:rotate(45deg);border:2px solid rgba(95,227,255,.3);
  background:rgba(10,32,46,.55);overflow:hidden;transition:border-color .35s,box-shadow .35s}
.dia img{position:absolute;left:50%;top:50%;width:150%;height:150%;object-fit:cover;object-position:50% 20%;transform:translate(-50%,-50%) rotate(-45deg);opacity:0;transition:opacity .4s}
.dia.on{border-color:var(--pc);box-shadow:0 0 22px color-mix(in srgb,var(--pc) 55%,transparent),inset 0 0 18px color-mix(in srgb,var(--pc) 35%,transparent)}
.dia.on img{opacity:1}
.dia-l{position:absolute;margin-top:calc(clamp(48px,6.6vw,78px)*1.0);font-size:14px;font-weight:600;color:var(--dim)}
.dlabels{display:flex;gap:clamp(22px,3.2vw,46px);margin:clamp(30px,5vw,58px) 0 0 14px;font-size:clamp(13px,1.5vw,18px);font-weight:600;letter-spacing:.08em}
.dlabels span{width:clamp(48px,6.6vw,78px);text-align:center;color:var(--dim)}
.dlabels span:first-child{color:var(--ink)}

/* stats */
.panel{position:absolute;right:clamp(14px,3.4vw,56px);top:clamp(24px,9vh,92px);width:clamp(270px,27vw,400px);
  background:var(--panel);backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px) saturate(1.2);
  border:1px solid rgba(95,227,255,.28);clip-path:polygon(0 0,calc(100% - 18px) 0,100% 18px,100% 100%,18px 100%,0 calc(100% - 18px));
  transition:opacity .22s,transform .22s}
.panel.swap{opacity:0;transform:translateX(16px)}
.panel .head{padding:14px 18px 10px;border-bottom:1px solid rgba(95,227,255,.2)}
.panel .nm{font:600 clamp(24px,3.2vh,32px)/1.05 'Rajdhani',sans-serif;letter-spacing:.04em}
.panel .ep{font-size:13px;letter-spacing:.24em;text-transform:uppercase;color:var(--ac);margin-top:2px}
.lv{display:flex;align-items:center;gap:10px;margin-top:8px;font-size:15px;color:var(--dim)}
.lv b{color:var(--ink);font-size:18px;font-weight:600}.lv .xp{flex:1;height:3px;background:rgba(255,255,255,.12)}.lv .xp i{display:block;width:6%;height:100%;background:var(--cy)}
.row2{display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid rgba(95,227,255,.16)}
.stat{padding:9px 16px;display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-size:14px;color:var(--dim);text-transform:uppercase;letter-spacing:.08em;white-space:nowrap}
.stat+.stat{border-left:1px solid rgba(95,227,255,.16)}
.stat b{font-size:22px;color:var(--ink);letter-spacing:.02em;font-variant-numeric:tabular-nums}
.sec{padding:6px 18px;font-size:13px;font-weight:600;letter-spacing:.2em;text-transform:uppercase;color:var(--cy);background:rgba(95,227,255,.08);border-bottom:1px solid rgba(95,227,255,.16)}
.ab{display:flex;align-items:center;gap:10px;padding:7px 18px;border-bottom:1px solid rgba(95,227,255,.1);font-size:17px;font-weight:500;
  opacity:0;transform:translateX(10px);animation:in .4s forwards}
.kc{font-size:10px;font-weight:700;padding:1px 5px;border:1px solid rgba(255,255,255,.4);border-radius:3px;color:var(--dim);letter-spacing:.05em}
.btn{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;font-size:12px;font-weight:700;color:#06121b}
.btn.X{background:#5aa8ff}.btn.Y{background:#ffd34d}.btn.B{background:#ff6a5e}.btn.A{background:#58e28a}
.res{display:grid;grid-template-columns:repeat(var(--n),1fr);border-bottom:1px solid rgba(95,227,255,.14)}
.res div{display:flex;align-items:center;justify-content:center;gap:8px;padding:8px 4px;font-size:17px;font-weight:600;font-variant-numeric:tabular-nums;position:relative}
.res div+div{border-left:1px solid rgba(95,227,255,.12)}
.res svg{width:18px;height:18px;color:var(--ac)}
.res div::after{content:"";position:absolute;left:12%;right:12%;bottom:0;height:2px;background:linear-gradient(90deg,var(--ac) calc(var(--v)*1%),transparent 0);opacity:.7}
.res.el{grid-template-columns:repeat(3,1fr)}
.res.el div{border-top:0}
@keyframes in{to{opacity:1;transform:none}}

/* roster */
.strip{position:absolute;left:0;right:0;bottom:clamp(52px,9vh,84px);height:clamp(96px,17vh,142px);overflow:hidden;
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 14%,#000 86%,transparent);mask-image:linear-gradient(90deg,transparent,#000 14%,#000 86%,transparent)}
.rail{position:absolute;left:50%;top:0;height:100%;display:flex;align-items:center;gap:10px;transition:transform .55s cubic-bezier(.2,.8,.2,1)}
.tile{position:relative;flex:0 0 auto;height:78%;aspect-ratio:.78;transform:skewX(-8deg) scale(.92);transition:transform .35s cubic-bezier(.2,.9,.3,1.2),filter .3s,opacity .3s;
  border:2px solid rgba(255,255,255,.14);background:linear-gradient(160deg,#17384a,#0a1b27);cursor:pointer;pointer-events:auto;overflow:hidden}
.tile .in{position:absolute;inset:-4px;transform:skewX(8deg) scale(1.12)}
.tile img{width:100%;height:100%;object-fit:cover;object-position:50% 18%;display:block}
.tile.lock{cursor:default;opacity:.5}
.tile.lock .in{display:grid;place-items:center}
.tile.lock svg{width:58%;fill:rgba(255,255,255,.07)}
.tile.lock::after{content:"?";position:absolute;inset:0;display:grid;place-items:center;font:700 26px 'Rajdhani';color:rgba(255,255,255,.22);transform:skewX(8deg)}
.tile.taken{filter:grayscale(.9) brightness(.55)}
.tile .tag{position:absolute;left:6px;bottom:6px;transform:skewX(8deg);font-size:12px;font-weight:700;padding:1px 7px;color:#05121b;background:var(--p1)}
.tile.sel{transform:skewX(-8deg) scale(1.16);border-color:var(--gold);z-index:2;box-shadow:0 0 0 1px rgba(255,200,61,.35),0 0 30px rgba(255,200,61,.45),0 12px 30px rgba(0,0,0,.5)}
.tile:not(.lock):not(.sel):hover{transform:skewX(-8deg) scale(1);border-color:rgba(255,255,255,.5)}
.tname{position:absolute;left:50%;bottom:calc(clamp(52px,9vh,84px) + clamp(96px,17vh,142px) + 6px);transform:translateX(-50%);
  font-weight:600;letter-spacing:.3em;text-transform:uppercase;font-size:13px;color:var(--gold);text-shadow:0 0 12px rgba(255,200,61,.5);transition:opacity .2s}

/* prompts */
.prompts{position:absolute;left:0;right:0;bottom:clamp(14px,3vh,28px);display:flex;justify-content:center;gap:clamp(14px,3vw,38px);font-size:15px;font-weight:600;letter-spacing:.08em}
.prompts button{all:unset;touch-action:manipulation;cursor:pointer;pointer-events:auto;display:flex;align-items:center;gap:8px;color:var(--ink);opacity:.85;transition:opacity .2s,transform .2s}
.prompts button:hover{opacity:1;transform:translateY(-1px)}
.prompts button:focus-visible{outline:2px solid var(--cy);outline-offset:4px}
.prompts small{font-size:11px;color:var(--dim);letter-spacing:.1em}

/* versus plates */
.vs{position:absolute;inset:0;opacity:0;transition:opacity .8s .5s;pointer-events:none}
#ui.versus .vs{opacity:1;transition:opacity .18s}
.plate{position:absolute;bottom:clamp(26px,6vh,64px);display:flex;flex-direction:column;gap:2px;min-width:clamp(150px,18vw,260px);padding:10px 22px 12px;
  background:linear-gradient(90deg,rgba(4,14,22,.82),rgba(4,14,22,.25));border-top:2px solid var(--c)}
.plate.l{left:clamp(14px,4vw,64px);clip-path:polygon(0 0,100% 0,calc(100% - 16px) 100%,0 100%)}
.plate.r{right:clamp(14px,4vw,64px);text-align:right;align-items:flex-end;background:linear-gradient(270deg,rgba(4,14,22,.82),rgba(4,14,22,.25));clip-path:polygon(16px 0,100% 0,100% 100%,0 100%)}
.plate em{font-style:normal;font-size:12px;font-weight:700;letter-spacing:.3em;color:var(--c)}
.plate b{font:600 clamp(20px,3vh,30px)/1.1 'Rajdhani';letter-spacing:.06em}
.plate span{font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:var(--dim)}
.vsback{position:absolute;left:50%;transform:translateX(-50%);bottom:clamp(10px,2.4vh,22px);font-size:12px;letter-spacing:.2em;color:var(--dim);pointer-events:auto;cursor:pointer;background:none;border:0;font-family:inherit;text-transform:uppercase}
.vsback:hover{color:var(--ink)}

/* wipe */
.wipe{position:fixed;inset:-5%;z-index:5;pointer-events:none;background:linear-gradient(100deg,#03101a 0 92%,var(--cy) 92% 93%,#03101a 93%);transform:translateX(-115%) skewX(-14deg);transition:transform .5s cubic-bezier(.7,0,.3,1)}
.wipe.in{transform:translateX(0) skewX(-14deg)}
.wipe.out{transform:translateX(115%) skewX(-14deg)}
.wipe.snap{transition:none}

@media (max-width:820px) and (orientation:portrait){
  .team{display:none}
  .panel{top:auto;right:10px;left:10px;width:auto;bottom:calc(clamp(96px,17vh,142px) + clamp(52px,9vh,84px) + 30px);transform-origin:bottom}
  .panel .hide-s{display:none}
  .plabel b{font-size:54px}
  .tname{display:none}
  .prompts{gap:14px;font-size:13px}
}
@media (max-height:620px) and (orientation:landscape){
  .team,.tname,.plabel i{display:none}
  .plabel{left:max(12px,env(safe-area-inset-left));top:6px}
  .plabel b{font-size:40px;-webkit-text-stroke-width:1.5px}
  .panel{top:6px;right:max(10px,env(safe-area-inset-right));width:clamp(250px,36vw,320px)}
  .panel .head{padding:6px 12px 4px}.panel .nm{font-size:20px}.panel .ep{font-size:10px}
  .lv{margin-top:3px;font-size:12px}.lv b{font-size:14px}
  .stat{padding:4px 10px;font-size:11px}.stat b{font-size:16px}
  .sec{padding:3px 12px;font-size:10px}
  .ab{padding:2px 9px;font-size:13px;gap:6px}
  .panel .hide-s,.panel .res{display:none}
  .strip{bottom:34px;height:clamp(64px,24vh,92px)}
  .prompts{bottom:1px;font-size:11px;gap:10px}.prompts button{min-height:30px;padding:0 3px}.prompts small{display:none}
  .btn{width:16px;height:16px;font-size:10px}
  .plate{bottom:10px;min-width:130px;padding:6px 16px 8px}.plate b{font-size:18px}
  .vsback{display:none}
}
@media (max-height:365px) and (orientation:landscape){
  .panel .lv,.panel .sec{display:none}
  .panel .ab{padding-block:1px}
  .panel{width:clamp(224px,39dvw,280px)}
}
.joy{display:none;position:absolute;left:max(28px,env(safe-area-inset-left));bottom:28px;width:128px;height:128px;border-radius:50%;
  background:rgba(8,24,36,.35);border:1.5px solid rgba(95,227,255,.4);pointer-events:auto;touch-action:none}
.joy i{pointer-events:none;position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px;border-radius:50%;background:rgba(95,227,255,.4);border:1.5px solid var(--cy)}
.hint{position:absolute;left:50%;transform:translateX(-50%);bottom:clamp(30px,5.2vh,46px);font-size:12px;letter-spacing:.2em;color:var(--dim);text-transform:uppercase;white-space:nowrap}
@media (max-width:1180px){.hint{display:none}}
@media (any-pointer:coarse), (pointer:coarse){#ui.versus .joy{display:block}.hint{display:none}.vsback{display:none}}
@media (orientation:portrait){.joy{bottom:calc(14dvw + 80px + env(safe-area-inset-bottom));left:5dvw}}
@media (orientation:landscape) and (max-width:640px){.joy{width:20dvw;height:20dvw;left:3dvw}}
@media (prefers-reduced-motion:reduce){#ui *,.wipe{transition-duration:.01s!important;animation-duration:.01s!important}}
`;

export function createUI({ portraits }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  const root = document.createElement('div'); root.id = 'ui';
  const slots = [...Array(LOCKED_BEFORE).fill(null), ...ROSTER, ...Array(LOCKED_AFTER).fill(null)];
  root.innerHTML = `
    <div class="shade"></div>
    <div class="select" id="sel">
      <div class="plabel"><b id="plab">P1</b><i id="psub">Choose your fighter</i></div>
      <div class="team"><div class="bar">Team</div>
        <div class="dias"><div class="dia" id="d1"><img alt=""></div><div class="dia"></div><div class="dia"></div></div>
        <div class="dlabels"><span>1st</span><span>2nd</span><span>3rd</span></div></div>
      <div class="panel" id="panel"></div>
      <div class="tname" id="tname"></div>
      <div class="strip"><div class="rail" id="rail">${slots.map((c, i) => c
        ? `<div class="tile" data-id="${c.id}" role="button" tabindex="-1" aria-label="${c.name}"><div class="in"><img src="${portraits[c.id] || ''}" alt="${c.name}"></div></div>`
        : `<div class="tile lock" aria-hidden="true"><div class="in">${BUST}</div></div>`).join('')}</div></div>
      <div class="prompts">
        <button data-act="confirm"><span class="btn A">A</span>Confirm <small>Enter</small></button>
        <button data-act="back"><span class="btn B">B</span>Back <small>Esc</small></button>
        <button data-act="random"><span class="btn X">X</span>Random <small>R</small></button>
        <button data-act="prev"><span class="kc">◀</span><span class="kc">▶</span>Select</button>
      </div>
    </div>
    <div class="vs" inert>
      <div class="plate l" id="vsl" style="--c:var(--p1)"><em>P1</em><b></b><span></span></div>
      <div class="plate r" id="vsr" style="--c:var(--p2)"><em>P2</em><b></b><span></span></div>
      <div class="hint">WASD move (shift-lock) · 1-4 skills · J attack · F awaken · Esc menu</div>
      <div class="joy" id="joy"><i id="joyk"></i></div>
      <button class="vsback" id="vsback">Esc · Character select</button>
    </div>`;
  document.body.appendChild(root);
  const wipeEl = document.createElement('div'); wipeEl.className = 'wipe'; document.body.appendChild(wipeEl);

  const $ = s => root.querySelector(s);
  const tiles = [...root.querySelectorAll('.tile')];
  const tileOf = id => tiles.find(t => t.dataset.id === id);
  const byId = id => ROSTER.find(c => c.id === id);
  const api = { onHover() {}, onConfirm() {}, onBack() {}, onVersusBack() {} };
  const S = { player: 1, hover: ROSTER[0].id, taken: null, busy: false, mode: 'select' };

  function countUp(el, to, ms = 650) {
    const t0 = performance.now(); el.textContent = '0';
    const step = now => { const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e).toLocaleString('en-US'); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function renderPanel(c) {
    const p = $('#panel');
    p.style.setProperty('--ac', c.color);
    const resI = ['fist', 'guard', 'ring'];
    p.innerHTML = `
      <div class="head"><div class="nm">${c.name}</div><div class="ep">${c.epithet}</div>
        <div class="lv">Lvl <b>${c.level}</b><span class="xp"><i></i></span>Next</div></div>
      <div class="row2"><div class="stat">Health<b data-n="${c.health}">0</b></div><div class="stat">ATK<b data-n="${c.atk}">0</b></div></div>
      <div class="sec">Abilities</div>
      ${c.abilities.map(([b, n], i) => `<div class="ab" style="animation-delay:${.08 + i * .07}s"><span class="kc">RT</span>+<span class="btn ${b}">${b}</span><span>${n}</span></div>`).join('')}
      <div class="sec hide-s">Physical resistances</div>
      <div class="res hide-s" style="--n:3">${c.resist.map((v, i) => `<div style="--v:${Math.min(100, (v - 60) * 1.4)}">${icon(resI[i])}${v}</div>`).join('')}</div>
      <div class="sec hide-s">Elemental types</div>
      <div class="res el hide-s">${c.elements.map((v, i) => `<div style="--v:${Math.min(100, (v - 60) * 1.4)}">${icon(ELEMENTS[i])}${v}</div>`).join('')}</div>`;
    p.querySelectorAll('[data-n]').forEach(el => countUp(el, +el.dataset.n));
  }
  function centerRail() {
    const t = tileOf(S.hover); if (!t) return;
    const rail = $('#rail');
    rail.style.transform = `translateX(${-(t.offsetLeft + t.offsetWidth / 2)}px)`;
  }
  let panelTimer;
  function setHover(id, silent) {
    if (!byId(id)) return;
    const changed = id !== S.hover;
    S.hover = id;
    tiles.forEach(t => t.classList.toggle('sel', t.dataset.id === id));
    centerRail();
    const c = byId(id);
    $('#tname').textContent = c.name;
    const d1 = $('#d1'); d1.classList.add('on'); d1.querySelector('img').src = portraits[id] || '';
    const p = $('#panel');
    if (changed || !p.innerHTML) { clearTimeout(panelTimer); p.classList.add('swap'); panelTimer=setTimeout(() => { renderPanel(c); p.classList.remove('swap'); }, changed ? 190 : 0); }
    if (changed && !silent) api.onHover(id);
  }
  function setPlayer(n, takenId) {
    S.player = n; S.taken = takenId || null;
    root.style.setProperty('--pc', n === 1 ? 'var(--p1)' : 'var(--p2)');
    $('#plab').textContent = 'P' + n;
    $('#psub').textContent = n === 1 ? 'Choose your fighter' : 'Choose your opponent';
    tiles.forEach(t => {
      t.classList.toggle('taken', t.dataset.id === S.taken);
      const old = t.querySelector('.tag'); if (old) old.remove();
      if (t.dataset.id === S.taken) { const g = document.createElement('span'); g.className = 'tag'; g.textContent = 'P1'; t.appendChild(g); }
    });
    $('#d1').querySelector('img').src = portraits[S.hover] || '';
  }
  const available = () => ROSTER.filter(c => c.id !== S.taken).map(c => c.id);
  function step(dir) {
    const ids = ROSTER.map(c => c.id); let i = ids.indexOf(S.hover);
    for (let k = 0; k < ids.length; k++) { i = (i + dir + ids.length) % ids.length; if (ids[i] !== S.taken) { setHover(ids[i]); return; } }
  }
  function confirm() { if (S.busy || S.mode !== 'select' || S.hover === S.taken) return; api.onConfirm(S.hover); }
  function back() { if (S.busy) return; if (S.mode === 'versus') api.onVersusBack(); else api.onBack(); }
  function random() { const a = available(); setHover(a[Math.floor(Math.random() * a.length)]); }

  root.querySelectorAll('.prompts button').forEach(b => b.addEventListener('click', () => {
    if(S.busy || S.mode!=='select')return;
    const a = b.dataset.act; a === 'confirm' ? confirm() : a === 'back' ? back() : a === 'random' ? random() : step(1);
  }));
  tiles.forEach(t => { if (t.dataset.id) t.addEventListener('click', () => {
    if (S.busy || t.classList.contains('taken')) return;
    if (S.hover === t.dataset.id) confirm(); else setHover(t.dataset.id);
  }); });
  $('#vsback').addEventListener('click', back);
  const pad=$('#joy'),knob=$('#joyk');
  const joy=window.__joy={x:0,y:0};
  function steer(e){
    const r=pad.getBoundingClientRect(),radius=r.width/2;
    if(!radius)return;
    const dx=e.clientX-r.left-radius,dy=e.clientY-r.top-r.height/2;
    const d=Math.hypot(dx,dy),length=Math.min(radius,d);
    const gain=Math.max(0,(length/radius-.09)/.91)/(d||1);
    joy.x=dx*gain;joy.y=-dy*gain;
    knob.style.transform=`translate(${joy.x*radius*.66}px,${-joy.y*radius*.66}px)`;
  }
  bindPress(pad,steer,()=>{joy.x=joy.y=0;knob.style.transform='';},steer);
  // Browser toolbar resizes must not discard the finger currently steering.
  screen.orientation?.addEventListener?.('change',()=>resetPointers());
  addEventListener('keydown', e => {
    if(S.busy)return;
    if (e.repeat && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const k = e.key;
    if (S.mode === 'select') {
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') step(-1);
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') step(1);
      else if (k === 'Enter' || k === ' ') { e.preventDefault(); confirm(); }
      else if (k === 'r' || k === 'R') random();
    }
    if (k === 'Escape' || k === 'Backspace') back();
  });
  addEventListener('resize', centerRail);

  return Object.assign(api, {
    show() { requestAnimationFrame(() => { root.classList.add('on'); centerRail(); }); },
    setHover, setPlayer, state: S,
    mode(m) {
      resetPointers();
      $('#sel').inert=m!=='select';
      $('.vs').inert=m!=='versus';
      S.mode = m; root.classList.toggle('versus', m === 'versus'); if (m === 'select') setTimeout(centerRail, 30); },
    showVersus(p1, p2) {
      const a = byId(p1), b = byId(p2);
      $('#vsl b').textContent = a.name; $('#vsl span').textContent = a.epithet;
      $('#vsr b').textContent = b.name; $('#vsr span').textContent = b.epithet;
    },
    /** slash-wipe transition; `mid` runs while the screen is fully covered */
    wipe(mid) {
      if(S.busy)return;
      S.busy = true; wipeEl.className = 'wipe snap'; void wipeEl.offsetWidth;
      wipeEl.className = 'wipe in';
      setTimeout(() => { mid(); wipeEl.className = 'wipe in snap'; void wipeEl.offsetWidth; wipeEl.className = 'wipe out'; S.busy=false; setTimeout(() => { if(!S.busy)wipeEl.className = 'wipe snap'; }, 560); }, 540);
    },
  });
}
