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
    page.on('pageerror',lambda e:error(e.stack))
    page.on('console', lambda m: error(m.text) if m.type == 'error' or "action error" in m.text or "missing bones" in m.text else None)
    page.goto(os.getenv('ARENA_URL', 'http://127.0.0.1:8080')+'/?shot&screen=select&hover=miku&debug&freeze2&n=10&dpr=.8')
    page.wait_for_function('window.__frames>=3', timeout=120000)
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
    ev('tick(40)')
    render('portrait')
    page.set_viewport_size(dict(width=568,height=320))
    assert ev('''[...document.querySelectorAll('.panel .ab')].filter(n=>{
        const box=n.getBoundingClientRect()
        return box.width && box.bottom<document.querySelector('.strip').getBoundingClientRect().top
    }).length===4''')
    page.set_viewport_size(dict(width=800,height=400))
    page.keyboard.press('Enter')
    page.keyboard.press('Enter')
    page.wait_for_function("d.game.stage==='versus'")
    assert ev("d.game.p1==='miku' && d.staff.visible && c.F.miku.max===10000")
    ev("start('miku',2)")
    print('ready',ev('[p.hp,p.r.rt.ok,d.staff.position.toArray()]'))
    render('idol')

    ev("d.game.stage='versus';start('miku',3)")
    for i in [1,2,3,4]:
        page.keyboard.press(str(i))
        ev('tick(4)')
    for n in range(4):
        ev('tick(30)')
        print('link',ev('[p.act?.skillIdx,p.bpm,p.queue,p.chain,enemy.hp]'))
        render('step'+str(n))
    ev('tick(100)')
    assert ev('p.bpm===5 && p.chain===4 && !p.act')
    print('chain result',ev('[p.chain,p.bpm,enemy.hp,enemy.air]'))
    ev("start('miku',1.6);p.bpm=9")
    page.keyboard.press('1')
    ev('tick(20)')
    print('overdrive',ev('[p.encore,p.bpm,p.cd]'))
    assert ev('p.encore>7 && p.bpm===10 && p.cd.every(n=>!n)')
    for key in '22131':
        page.keyboard.press(key)
        ev('tick(4)')
    render('overdrive')
    ev('tick(120)')
    print('unlimited',ev('[p.chain,p.bpm,enemy.hp]'))
    assert ev("p.chain>=6 && p.encore>0")
    ev('tick(400)')
    assert ev('p.bpm===0 && !p.encore')
    ev("start('miku',1.5);p.bpm=7;c.hit(enemy,p,{kind:'heavy',dmg:200});tick(10)")
    assert ev("p.bpm===4")
    ev("start('miku',1.5);enemy.blocking=true;c.skillDown(3);tick(32)")
    print('block',ev('[p.bpm,enemy.hp,enemy.blocking]'))
    assert ev("p.bpm===1 && enemy.hp===enemy.max")
    ev("start('miku',1.5);enemy.lying=true;enemy.inv=2;c.skillDown(3);tick(33)")
    assert ev("!enemy.air && enemy.lying && !p.bpm && enemy.hp===enemy.max")
    ev("start('miku',2);c.basic();tick(5);c.skillDown(2);tick(2)")
    assert ev('p.act.skillIdx===2')
    ev("d.game.p1='garou';d.game.p2='miku';d.startPlay();tick(90)")
    assert ev("d.staff.visible && !c.F.miku.human && !d.goku.wrap.visible")
    ev("start('miku',6);p.bpm=5;window.__joy={x:0,y:1};tick(2);__joy.y=0;tick(2);__joy.y=1;tick(2)")
    assert ev('p.evade && p.r.speed>p.r.speedMax')
    ev("__joy.y=0;c.skillDown(0);tick(11)")
    assert ev('d.fx.root.children.filter(n=>n.material?.uniforms?.uLen).length===3')
    render('spread')
    ev("tick(42)")
    assert ev('p.bpm===6')
    ev("start('miku',2);p.bpm=8;c.guard(true);tick(2);c.hit(enemy,p,{kind:'heavy',breakGuard:true,dmg:1})")
    assert ev('!p.blocking && p.bpm===5')
    ev("start('miku',5);p.bpm=10;p.encore=8;enemy.armor=true;c.skillDown(0);tick(15)")
    assert ev('!enemy.armor && enemy.hp<enemy.max')
    render('laser')
    assert not errors
    print('PASS')
