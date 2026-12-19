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
            page.screenshot(path=os.path.join(os.environ["SHOTS"],name+".jpg"))
    for who in ['miku','goku','garou','gon']:
        for key,axis,sign in [('w','y',-1),('s','y',1),('a','x',-1),('d','x',1)]:
            ev('id=>start(id,7)',who)
            ev('window.initial=p.r.anchor.clone()')
            page.keyboard.down(key)
            page.keyboard.press('q')
            ev('tick(1)')
            assert ev('p.inv>0 && p.dashCD===(p.id==="miku"?2.5:1.65)')
            ev('tick(14)')
            page.keyboard.up(key)
            assert ev(f'(p.r.anchor.{axis}-initial.{axis})*{sign}>3 && d.walkable(...p.r.anchor.toArray())')
            ev('tick(145)')
            assert ev('!p.dashCD')
        print(who,'dash ok')
    ev("start('miku',3);p.aw=140;window.hp=enemy.hp")
    page.keyboard.press('g')
    for i,n in enumerate([32,60,28,50]):
        ev(f'tick({n})')
        print('intro',ev('[p.intro,p.awT,p.inv,enemy.r.anchor.y,d.camera.position.toArray()]'))
        render('intro'+str(i))
    assert ev('!p.intro && p.awT>23 && enemy.hp===hp && enemy.r.anchor.y<0 && p.hp===11000')
    assert not errors
    assert ev("p.ultimate && document.querySelector('#row button').getAttribute('aria-label')==='World is Mine'")
    ev('tick(1450)')
    assert ev("!p.ultimate && !p.awT && p.skills[0].name==='Melody Pulse'")
    ev("""()=>{window.wake=(gap=4)=>{
      start('miku',gap);p.aw=140;c.awaken();tick(169);
      enemy.r.anchor.y=p.r.anchor.y-gap;enemy.kv.set(0,0);tick(2);
    }}""")
    for slot in range(1,5):
        ev('wake(4)')
        page.keyboard.press(str(slot))
        if slot==1:
            ev("tick(54)")
            assert ev("enemy.domainSlow && enemy.hp<enemy.max")
        if slot==2:
            ev('tick(29)')
        if slot==3:
            ev('tick(43)')
            render('fan')
            assert ev("c.hit(enemy,p,{kind:'light',dmg:500})==='countered'")
            ev('tick(42)')
        if slot==4:
            ev('tick(49)')
            render('wing')
            assert ev("enemy.hp===enemy.max && p.air>3")
            ev('tick(19)')
            print('laser',ev('[p.laser?.aim.toArray(),p.laser?.contact,p.laser?.beam?.origin.toArray(),p.laser?.end?.toArray()]'))
            assert ev("""()=>{
              const l=p.laser,b=l.beam;
              return l.contact && b.dir.y<-.3 && b.origin.distanceTo(p.r.micTip)<.001 &&
              b.mesh.position.distanceTo(b.origin)<.001 && b.mesh.scale.z===b.len &&
              b.origin.clone().addScaledVector(b.dir,b.len).distanceTo(l.end)<.001 &&
              l.end.distanceTo(enemy.r.c.bones.Spine2.getWorldPosition(new d.THREE.Vector3()))<.001
            }""")
        render('ult'+str(slot))
        ev('tick(290)')
        print('slot',slot,ev('[enemy.max-enemy.hp,p.act?.kind,p.air,p.bpm,enemy.domainSlow]'))
        assert ev('enemy.hp<enemy.max && !p.act && !p.air && !enemy.domainSlow')
    ev("wake();c.skillDown(2);tick(74)")
    assert ev('!p.counter && p.hp===11000')
    ev("wake();c.skillDown(3);tick(44);enemy.visible=false;tick(25)")
    assert ev('!p.laser.contact && enemy.hp===enemy.max && p.laser.aim.dot(d.camera.getWorldDirection(new d.THREE.Vector3()))>.99')
    ev("start('miku',3);tick(5)")
    assert ev("d.fx.root.children.length===1 && !p.ultimate && !p.laser")
    assert not errors
    for who in ('goku','miku','garou'):
        ev('id=>start(id,5)',who)
        page.keyboard.press('a')
        page.keyboard.press('a')
        ev('tick(2)')
        assert ev('p.r.anchor.x<-.4 && p.evade')
        ev('id=>start(id,6)',who)
        page.keyboard.down('Shift')
        page.keyboard.down('d')
        ev('tick(40)')
        page.keyboard.up('d')
        page.keyboard.up('Shift')
        assert ev('p.r.speed<=p.r.speedMax && p.r.speed>.97*p.r.speedMax')
        print(who,'speed',ev('p.r.speedMax'))
    ev("start('miku',6)")
    page.locator('.dash').tap()
    ev('tick(2)')
    assert ev('p.evade && p.inv>0')
    print('edge radii',ev("""()=>{
        const result=[];
        for(let i=0;i<8;i++){
            start('miku',5);
            const a=Math.PI*i/4, x=Math.cos(a), z=Math.sin(a);
            enemy.r.anchor.set(0,0);
            let r=1;
            while(r<30 && d.walkable((r+.2)*x,(r+.2)*z))r+=.2;
            p.r.anchor.set(x*(r-.35),z*(r-.35));
            window.__joy={x:0,y:-1};c.dash();
            for(let j=0;j<25;j++){
              tick(1);
              if(!d.walkable(...p.r.anchor.toArray())) throw Error('boundary crossed');
            }
            const before=p.r.anchor.length();
            window.__joy={x:0,y:1};tick(20);window.__joy=null;
            if(p.r.anchor.length()>before-.5)throw Error('caught on rim');
            result.push(+r.toFixed(1));
        }
        return result;
    }"""))
    ev("wake(1.6);for(let j=0;j<4;j++){enemy.r.anchor.y=p.r.anchor.y-1.6;c.basic();tick(j===2?160:48)}")
    print('M1 beats',ev('p.beats'))
    assert ev('p.beats===4')
    for gap in (1.25,7.5):
        ev('gap=>{wake(gap);c.skillDown(3);tick(67)}',gap)
        assert ev('p.laser.contact && p.laser.aim.y<0 && enemy.hp<enemy.max')
        ev("enemy.r.anchor.x+=1;tick(8)")
        assert ev('p.laser.contact && p.laser.aim.x>.09')
    ev("wake(3);c.skillDown(3);tick(47);c.hit(enemy,p,{kind:'heavy',dmg:250});tick(190)")
    assert ev('!p.laser && !p.air && !p.airManual && !p.act')
    assert not errors
    print('PASS')
