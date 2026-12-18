// Run with Node 22+ from the project root. Units are metres, Y up.
import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { writeFileSync } from 'node:fs';
globalThis.FileReader=class {
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend?.();}
};
const root=new T.Group();
root.name='Encore • Mic staff';
function material(name,color,metalness,roughness,emissive=0){
  return new T.MeshStandardMaterial({name,color,metalness,roughness,emissive,emissiveIntensity:emissive?2.2:1});
}
const pearl=material('Porcelain white',0xf6fbff,.19,.36);
const silver=material('Satin silver',0xc7d4e1,.83,.38);
const chrome=material('Polished clamp',0xb5c9dc,.94,.18);
const ink=material('Carbon grip',0x111728,.26,.58);
const cyan=material('Mint LED',0x39c5bb,.18,.26,0x39c5bb);
const pink=material('Signal pink',0xe12885,.12,.29,0xe12885);
const parts=new Map();
function add(mat,g){
  if(!parts.has(mat))parts.set(mat,[]);
  const flat=g.index?g.toNonIndexed():g;
  flat.deleteAttribute('uv');parts.get(mat).push(flat);
}
function band(mat,y,h,r,top=r){
  add(mat,new T.CylinderGeometry(top,r,h,32).translate(0,y,0));
}
band(silver,-.094,1.236,.0135);
for(const sign of [-1,1]){
  band(pearl,sign*.304,.358,.015);
  band(ink,sign*.116,.224,.016);
  for(const d of [.011,.212,.237,.455]) band(chrome,sign*d,.009,.017);
  for(const d of [.025,.223,.465]) band(cyan,sign*d,.006,.017);
  for(let i=0;i<9;i++) band(ink,sign*(.047+i*.017),.007,.0168);
}
band(cyan,0,.014,.017);
band(ink,-.567,.167,.015);
band(chrome,-.66,.045,.024,.016);
band(cyan,-.651,.008,.024);
band(pearl,-.689,.051,.022,.019);
band(chrome,.492,.031,.018,.032);
band(ink,.526,.058,.031);
for(const y of [.504,.534,.552])band(chrome,y,.011,.034);
band(cyan,.52,.009,.032);
band(pearl,.621,.142,.023,.032);
band(ink,.674,.062,.032,.036);
band(chrome,.697,.012,.038);
band(cyan,.707,.01,.039);
band(ink,.716,.01,.04);
for(let i=0;i<8;i++){
  const a=i*Math.PI/4;
  add(chrome,new T.CylinderGeometry(.005,.005,.008,6).rotateX(Math.PI/2).translate(0,.541,.032).rotateY(a));
  add(i%2?pink:cyan,new T.BoxGeometry(.004,.043,.002).translate(0,.608,.027).rotateX(.055).translate(0,.002,-.0334).rotateY(a));
}
// Interlaced metal grille over a recessed dark acoustic capsule.
const center=.754;
add(ink,new T.SphereGeometry(.043,36,24).translate(0,center,0));
for(const sign of [-1,1])for(let i=0;i<32;i++){
  const path=[];
  for(let j=0;j<=36;j++){
    const b=-.99+2.56*j/36, a=i*Math.PI/16+sign*b*.93;
    const r=.0448+.00036*sign*Math.cos(32*b*.93);
    path.push(new T.Vector3(r*Math.cos(b)*Math.sin(a),center+r*Math.sin(b),r*Math.cos(b)*Math.cos(a)));
  }
  add(silver,new T.TubeGeometry(new T.CatmullRomCurve3(path),36,.00095,4,false));
}
band(chrome,center,.005,.046);
band(silver,.799,.002,.005);
function star(mat,r,depth,z){
  const shape=new T.Shape();
  for(let i=0;i<10;i++){
    const a=-Math.PI/2+i*Math.PI/5, size=i%2?r*.49:r;
    shape[i?'lineTo':'moveTo'](size*Math.cos(a),size*Math.sin(a));
  }
  shape.closePath();
  add(mat,new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSegments:2,bevelSize:.0013,bevelThickness:.001}).translate(0,-.726,z-depth/2));
}
star(pearl,.071,.029,0);
for(const s of [-1,1]){
  star(cyan,.055,.004,s*.016);
  star(chrome,.034,.003,s*.019);
  star(cyan,.024,.003,s*.022);
}
for (const [mat,geos] of parts){
  const mesh=new T.Mesh(mergeGeometries(geos),mat);
  mesh.name=mat.name; root.add(mesh);
}
const box=new T.Box3().setFromObject(root);
const scale=1.6/(box.max.y-box.min.y);
for(const mesh of root.children)mesh.geometry.translate(0,-(box.min.y+box.max.y)/2,0).scale(scale,scale,scale);
writeFileSync('assets/encore-staff.glb',new Uint8Array(await new GLTFExporter().parseAsync(root,{binary:true})));
