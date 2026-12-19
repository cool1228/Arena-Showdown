"""Open the packaged game directly, with external requests disabled."""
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
    requests=[]
    page.on("request",lambda req: requests.append(req.url) if req.url.startswith("http") else None)
    page.route("**/*",lambda r: r.continue_() if r.request.is_navigation_request() or not r.request.url.startswith("http") else r.abort())
    page.goto(os.getenv('ARENA_URL','http://127.0.0.1:8080')+'/dist/Arena-Showdown.html'+"?shot&debug&freeze2&n=10&dpr=.85",timeout=150000)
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
    for name in ('goku','miku','garou','gon'):
        ev('id=>start(id,1.4)',name)
        event=ev("""()=>{
          c.basic();let stretched=false;
          for(let i=0;i<30;i++){
            tick(1);
            if(p.smear>0)stretched=true;
            if(enemy.hp<enemy.max){
              const layers=d.fx.root.children.filter(m=>m.material?.uniforms?.mode?.value===1);
              return [i,stretched,p.smear,p.drive,p.act.contactFrame,layers.length,
                layers[0]?.children[0]?.material.blending===d.THREE.NormalBlending];
            }
          }
        }""")
        print(name,event)
        assert event and event[1] and not event[2] and abs(abs(event[3])-1)<1e-6 and event[4] and event[5]>=2 and event[6]
        render(name+'Impact')
        ev('tick(65)')
        assert ev('!p.smear && !p.drive && !p.act && d.fx.root.children.length===1')
        ev('c.dash();tick(1)')
        assert ev('p.r.c.wrap.scale.y < p.r.c.wrap.scale.x*.85')
        ev('tick(60)')
        assert ev('Math.abs(p.r.c.wrap.scale.x-p.r.c.wrap.scale.y)<.001')
    for name,slot in [('goku',1),('garou',1),('gon',2),('miku',1)]:
        result=ev('''([id,slot])=>{
          start(id,1.5);c.skillDown(slot);
          let count=0;
          for(let i=0;i<183;i++){
            const before=enemy.hp;
            tick(1);
            if(enemy.hp<before){
              if(!p.act?.contactFrame || p.smear || p.strikeFX)return false;
              count++;
            }
          }
          return count;
        }''',[name,slot])
        print('special contacts',name,result)
        assert result
    assert requests==[page.url],requests
    assert not errors,errors
    print('PASS offline')
