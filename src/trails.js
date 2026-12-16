import { AdditiveBlending, Color, Mesh, MeshBasicMaterial, Vector2, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { MeshLineGeometry, MeshLineMaterial } from 'meshline';

// Sample the animated rig itself. No duplicate mixers or generated strike paths.
export function createTrails(scene, fighter, tint) {
  const source = [];
  fighter.pivot.traverse(node=>source.push(node));
  const ghosts = Array.from({length:3},()=>{
    const root = clone(fighter.pivot);
    const material = new MeshBasicMaterial({color:tint, transparent:true,
      depthWrite:false, blending:AdditiveBlending, toneMapped:false});
    const nodes = [];
    root.traverse(node=>{
      nodes.push(node);
      if (node.isMesh) {
        node.material = material;
        node.castShadow = node.receiveShadow = false;
      }
    });
    scene.add(root);
    root.visible=false;
    return {root,material,nodes};
  });
  const hands = ['LeftHand','RightHand'].map(key=>{
    const geometry = new MeshLineGeometry();
    geometry.setPoints(new Float32Array(24),u=>u);
    const material = new MeshLineMaterial({color:new Color(tint).multiplyScalar(3),
      lineWidth:.085, resolution:new Vector2(innerWidth,innerHeight),
      transparent:true, depthWrite:false, blending:AdditiveBlending});
    const mesh = new Mesh(geometry,material);
    mesh.frustumCulled = mesh.visible = false;
    scene.add(mesh);
    return {mesh,bone:fighter.bones[key],point:new Vector3()};
  });
  let next=0, interval=0;
  function reset() {
    for (const g of ghosts) g.root.visible=false;
    for (const h of hands) h.mesh.visible=false;
    interval=0;
  }
  function update(p,dt) {
    const a=p.action;
    for (const g of ghosts) if (g.root.visible) {
      g.material.opacity=Math.max(0,g.material.opacity-dt*1.15);
      g.root.visible=g.material.opacity>0;
    }
    interval-=dt;
    if (a && (a.name==='dash' || a.name==='rush') && a.t<.19 && interval<=0) {
      const g=ghosts[next++%ghosts.length];
      g.nodes.forEach((node,i)=>{
        node.position.copy(source[i].position);
        node.quaternion.copy(source[i].quaternion);
        node.scale.copy(source[i].scale);
      });
      g.root.visible=true;
      g.material.opacity=.17;
      interval=.045;
    }
    const striking = a && ['jab','smash','combo','rush','chops','fission','serious','blink'].includes(a.name);
    for (const {mesh,bone,point} of hands) {
      if (!striking || !bone || (a.name==='blink' && a.t<.13)) { mesh.visible=false; continue; }
      bone.getWorldPosition(point);
      if (!mesh.visible) {
        mesh.material.resolution.set(innerWidth,innerHeight);
        for(let i=0;i<8;i++) mesh.geometry.advance(point);
      }
      mesh.geometry.advance(point);
      mesh.visible=true;
    }
  }
  return {reset,update};
}
