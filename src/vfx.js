// Official EffekseerForWebGL assets. Keep the renderer and the WASM context
// on one canvas so effects share the arena depth buffer and bloom pass.
const base = './assets/effekseer/';
const files = { impact: 'ToonHit.efkefc', surge: 'ToonWater.efkefc', aura: 'Light.efkefc', beam: 'Laser02.efk' };

export function createVFX(renderer, camera) {
  const api = window.effekseer;
  let context;
  const effects = {};
  const ready = new Promise((resolve, reject) => {
    api.initRuntime(base + 'effekseer.wasm', resolve, reject);
  }).then(async () => {
    context = api.createContext();
    context.init(renderer.getContext());
    renderer.resetState();
    await Promise.all(Object.entries(files).map(([name,file]) => new Promise((resolve,reject) => {
      const effect = context.loadEffect(base + file, name === 'beam' ? .085 : 1, () => {
        effects[name] = effect;
        resolve();
      }, (reason,path) => reject(new Error(reason + ' ' + path)));
    })));
  }).catch(error => console.error('Effekseer load failed',error));

  function spawn(name,pos,height,size,speed=1) {
    if (!effects[name]) return;
    const handle = context.play(effects[name],pos.x,height,pos.z);
    if (!handle) return;
    handle.setScale(size,size,size);
    handle.setSpeed(speed);
    return handle;
  }
  function cue(name,pos,other,amount) {
    switch(name) {
      case 'guard':
      case 'counter':
        spawn('impact',pos,1.25,.1,2)?.setAllColor(80,210,255,255);
        break;
      case 'hit':
        spawn('impact',pos,1.14,other >= 1000 ? .18 : .108,2);
        break;
      case 'beam':
      case 'serious': {
        const dx=other.x-pos.x, dz=other.z-pos.z;
        const length=Math.hypot(dx,dz) || 1;
        const origin={x:pos.x+.52*dx/length,z:pos.z+.52*dz/length};
        const beam=spawn('beam',origin,1.18,.96+(amount||0)*.24,.72);
        if (!beam) break;
        beam.setRotation(0,Math.atan2(dx,dz),0);
        beam.setTargetLocation(other.x,1.17,other.z);
        beam.setAllColor(...(name==='serious'?[240,100,255,220]:[70,205,255,220]));
        // Skip the built-in charge. Combat already handled that windup.
        beam.setFrame(33);
        break;
      }
      case 'bomb':
      case 'fission':
        spawn('surge',pos,.1,name==='bomb' ? .36 : .24,1.65)?.setAllColor(...(name==='bomb' ? [95,200,255,245] : [255,115,220,230]));
        break;
      case 'gate':
      case 'blink':
        spawn('aura',pos,.1,.18,3.5)?.setAllColor(140,155,255,225);
        break;
      case 'windup':
        spawn('aura',pos,.04,.21,2.1)?.setAllColor(...(other==='goku' ? [80,180,255,190] : [180,85,255,170]));
        break;
      case 'awake':
        spawn('aura',pos,.1,.32,1.5);
        break;
    }
  }
  return {
    ready, cue, effects,
    reset(){ context?.stopAll(); },
    update(dt){ context?.update(dt*60); },
    draw(){
      if (!context) return;
      context.setProjectionMatrix(camera.projectionMatrix.elements);
      context.setCameraMatrix(camera.matrixWorldInverse.elements);
      context.draw();
      renderer.resetState();
    }
  };
}
