"""Run after npm run serve. Requires Python Playwright and Chromium."""
from playwright.sync_api import sync_playwright
from shutil import which
import os

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 800, 'height': 400}, has_touch=True)
    errors = []
    def error(msg):
        errors.append(str(msg))
        print(str(msg)[:1400])
    page.on('pageerror', error)
    page.on('console', lambda m: error(m.text) if m.type == 'error' or 'action error' in m.text else None)
    page.goto(os.getenv('ARENA_URL', 'http://127.0.0.1:8080')+'/?shot&debug&freeze2&n=10&dpr=.8')
    page.wait_for_function('window.__frames>=3', timeout=150000)
    page.wait_for_timeout(1800)
    ev=page.evaluate
    ev("""()=>{
        const d=window.d=__debug;
        window.c=d.combat;
        window.tick=n=>{for(let i=0;i<n;i++){
            d.update(window.now+=1/60,1/60);
            d.updateCamera(now,1/60);
        }};
        window.now=3;
        window.start=(id,gap=4)=>{
            d.game.p1=id;d.game.p2=id==='goku'?'garou':'goku';
            d.startPlay();
            window.p=c.F[id]; window.enemy=c.F[d.game.p2];
            enemy.ai.t=1e9;
            enemy.r.anchor.y=p.r.anchor.y-gap;
            tick(12);
        };
    }""")
    def render(name):
        ev('__render()')
        if os.getenv('SHOTS'):
            page.screenshot(path=os.path.join(os.environ['SHOTS'],name+'.jpg'))
    ev("""()=>{
      window.ko=(a,b)=>c.hit(a,b,{dmg:1e6,kind:'heavy',breakGuard:true});
      window.nextRound=()=>{tick(113);enemy.ai.t=1e9;tick(10)};
      window.wake=(id,gap)=>{start(id,gap);p.aw=p.required;c.awaken();tick(42)};
    }""")
    ev("start('goku',6.9);tick(150)")
    assert ev("p.max===15000 && enemy.max===15000 && p.aw===0 && !enemy.aw")
    ev("ko(p,enemy);tick(14)")
    print('KO',ev('[p.aw,enemy.aw,c.state.wins]'))
    assert ev("p.aw===68 && enemy.aw===52 && c.state.wins.p1===1 && c.state.round===1")
    render('roundKO')
    ev("nextRound()")
    assert ev("p.hp===p.max && enemy.hp===enemy.max && c.state.round===2 && p.aw===68 && enemy.aw===52 && p.r.anchor.y===3.45 && enemy.r.anchor.y===-3.45")
    ev("p.aw=100;c.awaken();tick(48);ko(enemy,p);nextRound()")
    print('round 3',ev('[p.aw,enemy.aw,c.state.wins]'))
    assert ev("!p.awT && !p.aw && !p.ultimate && enemy.aw===100 && c.state.round===3 && document.querySelectorAll('.wins .won').length===2")
    render('finalRound')
    ev("ko(p,enemy);tick(130)")
    assert ev("c.state.over && c.state.wins.p1===2 && document.querySelector('.bt').textContent==='VICTORY'")
    render('victory')
    page.get_by_role('button',name='Rematch').click()
    ev("tick(14)")
    assert ev("!c.state.over && !p.aw && !enemy.aw && c.state.round===1 && c.state.wins.p1===0")
    ev("ko(enemy,p);nextRound();ko(enemy,p);tick(125)")
    assert ev("c.state.over && c.state.wins.p2===2 && c.state.round===2 && document.querySelector('.bt').textContent==='DEFEAT'")
    ev("start('miku');p.aw=100;c.awaken();tick(4)")
    assert ev("p.required===140 && p.max===10000 && p.intro==null && p.aw===100")
    for who in ['goku','garou']:
        for i in range(4):
            gap=1.6 if who=='goku' and i==2 else 5
            ev('a=>wake(...a)',[who,gap])
            assert ev('p.ultimate && !p.act && p.awT>23 && p.skills!==p.info.skills')
            page.keyboard.press(str(i+1))
            ev('tick('+str(([30,53,60,110] if who=='goku' else [41,48,70,52])[i])+')')
            render(who+'Ult'+str(i+1))
            if who=='garou' and i==3:
                ev('tick(40)')
                render('gamma')
            ev('tick(248)')
            print(who,i+1,ev('[p.skills['+str(i)+'].name,enemy.max-enemy.hp,p.air,p.act?.kind,p.cd]'))
            assert ev('enemy.hp<enemy.max && !p.act && p.air===0 && !p.airManual && !p.cannon && p.visible')
        ev('tick(1260)')
        assert ev('!p.awT && !p.ultimate && !p.aw && p.skills===p.info.skills && d.fx.root.children.length===1')
    ev("wake('goku',5);enemy.blocking=true;c.skillDown(1);tick(72)")
    assert ev('enemy.hp<enemy.max && !enemy.blocking')
    ev("wake('garou',2);c.skillDown(2);tick(12)")
    assert ev("c.hit(enemy,p,{dmg:245,kind:'light'})==='countered'")
    ev('tick(125)')
    assert ev('enemy.hp<enemy.max && p.hp===p.max')
    # Pulse is already in flight when Kaioken fires. The caster must be
    # protected and the intercepted shot must be discarded on contact.
    ev("""()=>{
      d.game.p1='goku';d.game.p2='miku';d.startPlay();
      window.p=c.F.goku;window.enemy=c.F.miku;enemy.ai.t=1e9;
      tick(12);p.aw=100;c.awaken();tick(42);c.skillDown(1);tick(25);
      c.state.qaDone=false;c.qa(new URLSearchParams('cast2=1'));tick(13);
    }""")
    assert ev('enemy.act?.projectiles?.length===1')
    ev('tick(13)')
    print('interception',ev('[p.hp,enemy.hp,p.deflect,enemy.act?.kind]'))
    assert ev('p.hp===p.max && enemy.hp<enemy.max && !enemy.act?.projectiles')
    ev("start('garou');p.aw=100;c.awaken();tick(42);c.dash();tick(5)")
    assert ev("p.evade && d.fx.root.children.some(n=>n.material?.uniforms?.uC1)")
    for w,h in [(568,320),(390,844),(844,390)]:
        page.set_viewport_size(dict(width=w,height=h))
        assert ev("""()=>[...document.querySelectorAll('.wins,#round,#row button,.awk,.hp')].every(n=>{
            const r=n.getBoundingClientRect();
            return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight
        })""")
    ev("start('goku');ko(p,enemy);nextRound();ko(p,enemy);tick(126)")
    page.locator('.ba button').last.click()
    page.wait_for_function("d.game.stage==='select'")
    assert ev("!c.active && d.game.player===1 && !d.game.p1 && !d.game.p2 && d.game.hover==='goku'")
    assert not errors
    print('PASS')
