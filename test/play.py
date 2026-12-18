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
    page.wait_for_function('window.__frames>=3', timeout=90000)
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
    for who in ['goku','garou']:
        ev('id=>start(id,1.45)',who)
        page.keyboard.down('g')
        ev('tick(10)')
        assert ev('p.blocking')
        render(who+'guard')
        assert ev("c.hit(enemy,p,{dmg:345,kind:'light'})==='blocked' && p.hp===p.max")
        page.keyboard.up('g')
        ev('tick(16)')
        assert ev('!p.blocking')
        page.keyboard.press('j')
        ev('tick(12)')
        render(who+'jab')
        assert ev('enemy.hp<enemy.max')
        ev('id=>start(id,1.6)',who)
        page.locator('.guard').tap()
        ev('tick(2)')
        assert ev('!p.blocking')
        for i in range(4):
            ev('id=>start(id)',who)
            page.keyboard.press(str(i+1))
            ev('tick(18)')
            if i==0: render(who+'charge')
            if who=='garou' and i==0:
                assert ev("c.hit(enemy,p,{kind:'light',dmg:30})==='countered'")
            ev('tick('+str(([32,13,6,140] if who=='goku' else [12,39,13,87])[i])+')')
            render(who+str(i))
            if who=='goku' and i==0:
                assert ev("d.fx.root.children.some(n=>n.material?.uniforms?.uLen)")
            ev('tick(290)')
            assert ev('enemy.hp<enemy.max && d.fx.root.children.length===1')
            print(who,i+1,ev('[enemy.max-enemy.hp,p.cd,p.act?.kind,d.fx.root.children.length]'))
            assert ev('!p.act && p.cd['+str(i)+']>0 && p.visible && enemy.visible')
    ev("start('garou')")
    assert ev("c.hit(enemy,p,{dmg:300,kind:'heavy',hs:.16})==='hit' && c.state.hs===.05")
    ev('tick(2)')
    assert ev('c.state.delta===0')
    ev('tick(220)')
    assert ev('!p.lying && !p.act')
    ev("start('goku',4)")
    page.locator('.mine').tap()
    ev('tick(36)')
    render('mine')
    assert ev("enemy.hp===enemy.max && document.querySelector('.mine').disabled")
    ev('enemy.r.anchor.y=p.r.anchor.y-1; tick(2)')
    assert ev("enemy.hp<enemy.max && c.state.hs>0")
    ev("tick(165)")
    assert ev('d.fx.root.children.length===1')
    for w,h in [(568,320),(844,390),(390,844)]:
        page.set_viewport_size(dict(width=w,height=h))
        assert ev('''()=>[...document.querySelectorAll('#row button,.awk,.joy,.mine')].every(n=>{
            const r=n.getBoundingClientRect()
            return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight
        })''')
    assert not errors
    print('PASS')
