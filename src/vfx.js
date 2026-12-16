import { createBeam } from './beam.js';
import { PointLight, Vector3 } from 'three';
// Official EffekseerForWebGL assets. Keep the renderer and the WASM context
// on one canvas so effects share the arena depth buffer and bloom pass.
const base = './assets/effekseer/';
const files = { impact: 'ToonHit.efkefc', surge: 'ToonWater.efkefc', aura: 'Light.efkefc', spin: 'Simple_Ribbon_Sword.efk' };

export function createVFX(renderer, camera, scene) {
  // Keep one light in the shader layout even between hits.
  const flash = new PointLight(0xffffff,0,3.8,2);
  scene.add(flash);
  function illuminate(pos,color,power) {
    flash.position.set(pos.x,1.28,pos.z);
    flash.color.setHex(color);
    flash.intensity=power;
  }
  function dust(pos,size) {
    const ring=spawn('impact',pos,.055,size*.72,2.4);
    ring?.setScale(size*.82,size*.15,size*.82);
    ring?.setAllColor(230,156,98,140);
  }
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
      const effect = context.loadEffect(base + file, 1, () => {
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
  const beam=createBeam(scene);
  const hand=new Vector3();
  const otherHand=new Vector3();
  let glow,spin;
  function swirl(pos,height,cosmic) {
    spin?.stop();
    spin=spawn('spin',pos,height,.23,2.1);
    spin?.setAllColor(...(cosmic?[210,95,255,220]:[70,215,255,220]));
  }
  function charge(p,bones,dt) {
    const a=p.action;
    const cosmic=p.id==='garou';
    (cosmic ? bones.RightHand : bones.LeftHand).getWorldPosition(hand);
    if (!cosmic) hand.lerp(bones.RightHand.getWorldPosition(otherHand),.5);
    beam.update(p,hand,dt);
    if (spin?.exists && a?.name==='dash') spin.setLocation(p.pos.x,.88,p.pos.z);
    if (!a || (a.name!=='beam' && a.name!=='serious') || a.t>=(cosmic?.96:.46)) {
      glow?.stop();
      glow=null;
      return;
    }
    if (!glow?.exists) glow=spawn('aura',hand,hand.y,.06,1.8);
    glow?.setLocation(hand.x,hand.y,hand.z);
    const power=cosmic?a.t/.96:a.charge;
    const size=.055+power*.04;
    glow?.setScale(size,size,size);
    glow?.setAllColor(...(cosmic?[216,66,255,215]:[65,186,255,215]));
    illuminate(hand,cosmic?0xb334ff:0x41bcff,1.1+2*power);
    flash.position.y=hand.y;
  }
  function cue(name,pos,other,amount) {
    switch(name) {
      case 'dash':
        illuminate(pos,other==='goku'?0x56cfff:0xbe68ff,5);
        swirl(pos,.88,other==='garou');
        dust(pos,.145);
        break;
      case 'land':
        dust(pos,.19);
        break;
      case 'guard':
      case 'counter':
        illuminate(pos,0x69dfff,3);
        spawn('impact',pos,1.25,.1,2)?.setAllColor(80,210,255,255);
        break;
      case 'hit':
        illuminate(pos,0xffcd78,amount ? 10 : 4);
        if (amount) dust(pos,.23);
        spawn('impact',pos,1.14,amount ? .18 : .108,2);
        break;
      case 'beam':
      case 'serious':
        beam.fire(name,pos,other,amount);
        break;
      case 'bomb':
      case 'fission':
        swirl(pos,.64,name==='fission');
        spawn('surge',pos,.1,name==='bomb' ? .36 : .24,1.65)?.setAllColor(...(name==='bomb' ? [95,200,255,245] : [255,115,220,230]));
        break;
      case 'gate':
      case 'blink':
        illuminate(pos,0x8daaff,5);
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
    ready, cue, charge, effects,
    reset(){ beam.reset(); spin=glow=null; flash.intensity=0; context?.stopAll(); },
    update(dt){ flash.intensity*=Math.exp(-19*dt); context?.update(dt*60); },
    draw(){
      if (!context) return;
      context.setProjectionMatrix(camera.projectionMatrix.elements);
      context.setCameraMatrix(camera.matrixWorldInverse.elements);
      context.draw();
      renderer.resetState();
    }
  };
}
