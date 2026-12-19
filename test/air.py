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
    page.goto(os.getenv('ARENA_URL', 'http://127.0.0.1:8080')+'/?shot&debug&freeze2&n=10&dpr=.48')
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
    ev("""()=>{
      window.launch=()=>{c.hit(enemy,p,{kind:'launch',dmg:10,kb:0,up:5,juggle:true});tick(12)};
      window.juggle=id=>{
        start(id,1.4);
        c.hit(p,enemy,{kind:'launch',up:5,kb:0,dmg:10,juggle:true});
        const links=[];
        for(let i=0;i<240;i++){
          if(i%6===0)c.basic();
          tick(1);
          if(enemy.airHits>links.length)links.push(enemy.airHits);
          if(enemy.lying)break;
        }
        return links;
      };
    }""")
    for fighter,hp in [('goku',15000),('garou',15000),('miku',10000),('gon',12500)]:
        links=ev("id=>juggle(id)",fighter)
        print(fighter,links)
        assert links==list(range(1,9)) and ev('enemy.lying && !enemy.airHits')
        ev('id=>start(id,2)',fighter)
        assert ev('p.hp===p.max && p.max==='+str(hp))
        ev('launch();p.dashCD=1')
        page.keyboard.down('a')
        page.keyboard.press('q')
        page.keyboard.up('a')
        ev('tick(1)')
        assert ev("p.escapeCD===15 && !p.act && !p.juggle && p.evade.x<-.9 && p.inv>0")
        ev("tick(32);launch();c.dash();tick(2)")
        assert ev("!p.evade && p.act.kind==='react' && p.escapeCD>13")
    ev("tick(870);c.hit(enemy,p,{kind:'slam',kb:0,dmg:10});tick(9)")
    assert ev("!p.escapeCD && p.lying && document.querySelector('.dash').textContent==='ESCAPE'")
    ev("window.__joy={x:1,y:0};window.before=p.r.anchor.clone()")
    page.locator('.dash').tap()
    ev("tick(12)")
    assert ev('p.escapeCD>14 && !p.lying && !p.act && p.r.anchor.distanceTo(before)>2.8')
    ev("start('miku');c.dash();tick(1)")
    assert ev('p.dashCD===2.5 && !p.escapeCD')
    assert not errors,errors
    print('PASS')
