import { AdditiveBlending, Color, Mesh, TextureLoader, Vector2, Vector3 } from 'three';
import { MeshLineGeometry, MeshLineMaterial } from 'meshline';

// MeshLine keeps the imported Effekseer laser profile visible all the way
// from the animated wrist to the target, including during impact freeze.
export function createBeam(scene) {
  const texture=new TextureLoader().load('./assets/effekseer/Texture/LaserMain02.png');
  const geometry=new MeshLineGeometry();
  const start=new Vector3(), end=new Vector3();
  geometry.setPoints([start,end]);
  const layers=[2.1,1.45,.34].map(width=>{
    const material=new MeshLineMaterial({map:texture,useMap:1,lineWidth:width,
      transparent:true,blending:AdditiveBlending,depthWrite:false,
      resolution:new Vector2(innerWidth,innerHeight),color:new Color()});
    const mesh=new Mesh(geometry,material);
    mesh.frustumCulled=mesh.visible=false;
    scene.add(mesh);
    return {mesh,width};
  });
  let shot=null;
  function reset() {
    shot=null;
    for (const {mesh} of layers) mesh.visible=false;
  }
  function fire(name,pos,target,charge=0) {
    const cosmic=name==='serious';
    const direction=new Vector3(target.x-pos.x,0,target.z-pos.z).normalize();
    shot={name,direction,age:0};
    const colors=cosmic ? [0x6210ff,0xd63dff,0xffeaff] : [0x002bff,0x009aff,0xd9ffff];
    layers.forEach(({mesh,width},i)=>{
      const m=mesh.material;
      m.color.setHex(colors[i]).multiplyScalar(i===2?3.2:1.7);
      m.lineWidth=width*(cosmic?1.32:1+charge*.42);
      m.resolution.set(innerWidth,innerHeight);
    });
  }
  function update(p,hand,dt) {
    if (!shot) return;
    if (p.action?.name!==shot.name || shot.age>.41) return reset();
    shot.age+=dt;
    start.copy(hand);
    end.copy(start).addScaledVector(shot.direction,9);
    end.y=1.2;
    geometry.setPoints([start,end]);
    // LaserMain02 runs vertically. Map its bright middle across the width.
    const uv=geometry.attributes.uv;
    for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getY(i),uv.getX(i));
    uv.needsUpdate=true;
    for (const {mesh} of layers) {
      mesh.visible=true;
      mesh.material.opacity=Math.min(1,Math.max(0,(.41-shot.age)/.15));
    }
  }
  return {reset,fire,update};
}
