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
    session=page.context.new_cdp_session(page)
    def point(selector, finger, dx=0):
        box=page.locator(selector).bounding_box()
        return dict(id=finger,x=box['x']+box['width']*(.5+dx),y=box['y']+box['height']*.5)
    def send(kind,*fingers):
        session.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=list(fingers)))
    ev("start('garou',2)")
    for w,h in [(568,320),(844,390),(390,844),(800,400)]:
        page.set_viewport_size(dict(width=w,height=h))
        blocked=ev("""()=>[...document.querySelectorAll('#joy,#hud button')].filter(el=>{
          const r=el.getBoundingClientRect();
          return !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }).map(el=>el.id || el.className)""")
        assert not blocked,(w,h,blocked)
    stick=point('#joy',1,.34)
    guard=point('.guard',2)
    attack=point('.basic',3)
    send('Start',stick)
    ev('tick(4);dispatchEvent(new Event("resize"));tick(3)')
    assert ev('p.r.speed>1 && __joy.x>.5')
    send('Start',stick,guard)
    ev('tick(3)')
    assert ev('p.blocking && __joy.x>.5')
    send('Start',stick,guard,attack)
    ev('tick(2)')
    assert ev("!p.blocking && p.act?.kind==='basic'")
    send('Cancel')
    ev('tick(55)')
    assert ev("!p.touchGuard && !p.blocking && !__joy.x && !document.querySelector('.press')")
    send('Start',stick)
    send('Move',point('#joy',1,-.7))
    ev('tick(2)')
    assert ev('__joy.x<-.9')
    send('End')
    assert ev('!__joy.x')
    print('Touch controls passed')
    ev("""()=>{
      start('garou',2);
      let edge=0;
      while(edge<18 && d.walkable(0,edge+.1))edge+=.1;
      p.r.anchor.y=edge-.15;enemy.r.anchor.y=edge-1.5;
      c.hit(enemy,p,{kind:'launch',kb:6,up:4,dmg:150});
      for(let i=0;i<100&&!p.lying;i++)tick(1);
      window.hp=p.hp;
    }""")
    assert ev('p.lying && d.walkable(...p.r.anchor.toArray())')
    for kind in ['light','slam','launch']:
        assert ev("k=>c.hit(enemy,p,{kind:k,dmg:500,breakGuard:true})",kind)=='miss'
        ev('tick(14)')
    ev('tick(16)')
    assert ev("!p.lying && !p.act && p.inv>0 && p.hp===hp")
    page.locator('.dash').tap()
    ev('tick(4)')
    assert ev('p.evade && d.walkable(...p.r.anchor.toArray())')
    ev("start('garou',1.5);c.hit(enemy,p,{kind:'slam',kb:0,dmg:100});tick(5)")
    assert ev("p.lying && c.hit(enemy,p,{kind:'light',dmg:500})==='miss'")
    print('Corner recovery passed')
    page.locator('#mn').tap()
    page.wait_for_function("d.game.stage==='select'")
    assert ev("!c.active && d.game.hover==='goku' && !d.game.p1 && !d.game.p2 && d.game.player===1 && !document.querySelector('.taken')")
    page.locator('[data-id=garou]').tap()
    page.locator('[data-act=confirm]').tap()
    page.locator('[data-act=confirm]').tap()
    page.wait_for_function("d.game.stage==='versus'")
    assert ev("d.game.p1==='garou' && d.game.p2==='goku'")
    assert not errors,errors
    print('PASS')
