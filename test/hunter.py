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
    ev("""()=>{
      window.cast=i=>{c.skillDown(i);tick(1);c.skillUp(i)};
      window.transform=(gap=2,hp=12500)=>{
        start('gon',gap);p.hp=hp;p.aw=100;c.awaken();
      };
    }""")
    ev("start('gon',4)")
    assert ev('p.r.rt.ok && p.r.c.bones.weapon_01 && p.r.c.bones.weapon_13.isBone')
    render('basegame')
    ev('transform();tick(60)')
    assert ev('p.intro && p.inv && p.max===3000 && p.hp===3000')
    render('transformation')
    ev('tick(34)')
    render('eruption')
    ev('tick(58)')
    assert ev('p.adult && p.ultimate && p.awT>23 && p.r.rt.ok && !p.r.c.bones.weapon_01')
    render('awakened')
    ev('p.awT=.05;tick(50)')
    render('burnout')
    assert ev('p.burnt && p.dead && !p.hp && c.state.wins.p2===1')
    ev('tick(78)')
    assert ev('!p.adult && !p.burnt && p.r.c.bones.weapon_01.isBone && p.hp===12500 && !p.ultimate')
    for hp in (1750,3000,3001):
        ev(f'transform(3,{hp});tick(144)')
        assert ev(f'p.hp==={min(3000,hp)} && p.max==={12500 if hp<=3000 else 3000}')
    for mode in [0,1]:
        for i in range(4):
            gap=([6,2,4,7],[7,4,4,5])[mode][i]
            ev(f'transform({gap});tick(146)' if mode else f"start('gon',{gap})")
            ev(f'cast({i});tick({[17,29,15,20,34,26,42,86][i+mode*4]})')
            render(f'nen{mode}{i}')
            ev('tick(68)')
            print(mode,i,ev('[enemy.hp,enemy.max,p.r.anchor.distanceTo(enemy.r.anchor),p.aw,p.act?.kind]'))
            assert ev('enemy.hp<enemy.max')
            if not mode and not i:
                assert ev('p.r.anchor.distanceTo(enemy.r.anchor)<1.55')
    assert ev('enemy.dead && c.state.wins.p1===1 && !p.burnt')
    ev("transform();tick(145);cast(1);tick(13);c.hit(enemy,p,{dmg:150,kind:'launch',kb:6,up:9});tick(6)")
    assert ev("p.hp<3000 && p.act.kind==='skill' && !p.air && !p.kv.length()")
    ev("start('gon',6);cast(0);tick(20);cast(2);tick(33);cast(3);tick(64)")
    print('rod route',ev('[p.chain,enemy.hp,p.aw]'))
    assert ev('p.chain===3 && enemy.hp<.84*enemy.max')
    for who,slot in [('goku',1),('garou',1),('miku',1),('gon',2)]:
        ev("id=>start(id,1.5)",who)
        ev(f"c.basic();tick(12);cast({slot});for(let n=0;n<100&&!p.act?.connected;n++)tick(1)")
        assert ev('p.act?.connected')
        ev('c.dash();tick(5)')
        assert ev('p.evade && !p.act && !p.airManual && p.visible')
        if who!='gon':
            ev("p.evade=null;p.hp-=1500;window.hp=p.hp;p.aw=p.required;c.awaken()")
            assert ev("p.hp===hp+1000 && p.max===p.info.health+1000")
    ev("start('goku',1.4);c.basic();tick(12);c.basic();tick(16);c.basic();tick(20);cast(1);tick(154)")
    pct=ev('1-enemy.hp/enemy.max')
    print('Goku combo',pct)
    assert .29<=pct<=.34
    ev("start('miku',16);cast(0);tick(5);cast(1);tick(36)")
    assert ev('p.act?.skillIdx===0 && enemy.hp===enemy.max')
    ev("tick(40)")
    assert ev('!p.act && !p.queue.length && !p.cd[1]')
    ev("start('goku',7)")
    page.keyboard.down('d')
    ev('tick(24)')
    assert ev("document.querySelector('#awk span').textContent.includes('0/100')")
    render('stride')
    page.keyboard.up('d')
    ev("""()=>{
        start('gon',2);
        let edge=0;
        while(edge<18 && d.walkable(0,edge+.1))edge+=.1;
        enemy.r.anchor.set(0,edge-.22);p.r.anchor.set(0,edge-2);
        p.r.yaw=p.r.targetYaw=0;tick(5);cast(1);tick(46);
    }""")
    assert ev("enemy.kv.y<0 && enemy.air>0 && d.walkable(...enemy.r.anchor.toArray())")
    ev("""()=>{
        d.game.p1='goku';d.game.p2='gon';d.startPlay();
        window.p=c.F.goku;window.enemy=c.F.gon;
        tick(12);enemy.aw=100;enemy.ai.t=0;
        const random=Math.random;
        try{Math.random=()=>.25;tick(2)}finally{Math.random=random}
        tick(140);enemy.ai.t=1e9;
    }""")
    print('CPU transformation',ev('[enemy.adult,enemy.hp,enemy.intro,enemy.ai.t,p.r.c.wrap.visible]'))
    assert ev('enemy.adult && enemy.hp===3000 && p.r.c.wrap.visible')
    ev("enemy.awT=.01;tick(5)")
    assert ev("enemy.burnt && c.state.wins.p1===1 && p.hp===p.max")
    assert not errors,errors
    print('PASS')
    browser.close()
