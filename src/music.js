import * as T from 'three';
import {mint,pink,scale} from './idol.js';
const V=T.Vector3, up=new V(0,1,0);
const add={transparent:true,depthWrite:false,blending:T.AdditiveBlending};
const cyan=new T.Color(mint).multiplyScalar(2.8),magenta=new T.Color(pink).multiplyScalar(2.8);

// A history of the real weapon tips, with independently fading inner and outer edges.
function ribbon(root,time){
  const n=52, geo=new T.PlaneGeometry(1,1,1,n-1),p=geo.attributes.position;
  const mat=new T.ShaderMaterial({...add,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{clock:time,hot:{value:0},alpha:{value:0}},
    vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st; uniform float clock,hot,alpha;
    void main(){
      float lane=floor(st.y*36.);
      float v=.2+.7*abs(sin(lane*17.2+clock*8.));
      float bars=step(.19,fract(st.y*36.))*step(st.x,v)*step(.16,st.x);
      float blade=pow(st.x,8.)+pow(1.-st.x,16.);
      vec3 c=mix(vec3(1.,.008,.28),vec3(.008,.92,.84),smoothstep(.32,.93,st.y));
      gl_FragColor=vec4(c*(.58+1.42*blade)+.12*blade*hot,
        alpha*pow(st.y,1.6)*(.10+.26*bars+.58*blade));
    }`});
  const mesh=new T.Mesh(geo,mat); mesh.frustumCulled=mesh.visible=false;root.add(mesh);
  let life=0;
  const oldMid=new V(),oldAxis=new V(),tip=new V(),mid=new V(),line=new V();
  const rotation=new T.Quaternion(),partial=new T.Quaternion();
  return (a,b,active,hot,dt)=>{
    const first=life<=0;
    life=active?.22:Math.max(0,life-dt);
    mesh.visible=life>0;
    if(!mesh.visible)return;
    mat.uniforms.alpha.value=life/.22;mat.uniforms.hot.value=hot?1:0;
    // Reconstruct a rounded sweep between samples, even on a 30 Hz display.
    const center=a.clone().lerp(b,.5),axis=a.clone().sub(center);
    const count=first?n:Math.min(n,Math.max(1,Math.round(dt*180)));
    if(!first)rotation.setFromUnitVectors(axis.clone().normalize(),oldAxis.clone().normalize());
    p.array.copyWithin(count*6,0);
    for(let j=0;j<count;j++){
      const t=first?0:j/count;
      mid.lerpVectors(center,oldMid,t);
      line.copy(axis).applyQuaternion(partial.identity().slerp(rotation,t));
      line.setLength(T.MathUtils.lerp(axis.length(),oldAxis.length(),t));
      tip.copy(mid).add(line).toArray(p.array,6*j);
      tip.copy(mid).sub(line).toArray(p.array,6*j+3);
    }
    oldMid.copy(center);oldAxis.copy(axis);
    p.needsUpdate=true;
  };
}
export function glyph(){
  const shape=new T.Shape();
  shape.moveTo(0,0);shape.bezierCurveTo(-.8,-.07,-.57,-.65,-.07,-.4);
  shape.quadraticCurveTo(.12,-.34,.12,-.12);shape.lineTo(.12,.4);
  shape.quadraticCurveTo(.39,.33,.29,.09);shape.quadraticCurveTo(.62,.42,.02,.73);
  shape.closePath();
  return new T.ExtrudeGeometry(shape,{depth:.055,bevelEnabled:false,curveSegments:5});
}
export function createMusic(scene,fx,time,model,camera,ripple){
  const root=new T.Group();scene.add(root);root.visible=false;
  const trail=ribbon(root,time);
  const scratch=new T.Object3D();
  function pool(geometry){
    const mesh=new T.InstancedMesh(geometry,new T.MeshBasicMaterial(add),96);
    mesh.count=0;mesh.frustumCulled=false;root.add(mesh);
    return mesh;
  }
  const notes=pool(glyph()), pixels=pool(new T.BoxGeometry(1,1,.55)), bars=pool(new T.BoxGeometry(1,1,1));
  const particles=[];
  let interval=0,ghostTimer=0;
  const meshes=[];
  model.traverse(m=>{if(m.isSkinnedMesh && m.geometry.attributes.position.count>250)meshes.push(m);});
  const ghosts=Array.from({length:3},()=>{
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(new Float32Array(2200*3),3));
    const points=new T.Points(geo,new T.PointsMaterial({...add,color:cyan,size:.026}));
    root.add(points);points.visible=false;points.frustumCulled=false;
    return points;
  });
  let next=0;
  function echo(){
    const ghost=ghosts[next++%ghosts.length],pos=ghost.geometry.attributes.position;
    ghost.material.color.copy(next%2?cyan:magenta);
    const v=new V();
    for(let i=0;i<pos.count;i++){
      const mesh=meshes[i%meshes.length];
      mesh.getVertexPosition(Math.floor(Math.random()*mesh.geometry.attributes.position.count),v);
      v.applyMatrix4(mesh.matrixWorld).toArray(pos.array,3*i);
    }
    pos.needsUpdate=true;ghost.visible=true;ghost.material.opacity=.38;
  }
  function burst(point,dir,n){
    for(let i=0;i<n;i++){
      if(particles.length>=96)particles.shift();
      const velocity=new V().randomDirection().multiplyScalar(1+Math.random()*3).addScaledVector(dir,1.7);
      particles.push({p:point.clone(),v:velocity,age:0,life:.36+Math.random()*.35,note:i%3===0,color:i%2?cyan:magenta});
    }
  }
  function impact(point,hot){
    const screen=point.clone().project(camera);
    ripple.set(.5+.5*screen.x,.5+.5*screen.y,time.value);
    fx.ring(point,up,magenta,.1,hot?2.3:1.5,.39,{alpha:.52});
    fx.ring(point,camera.getWorldDirection(new V()),cyan,.16,hot?1.76:1.18,.31,{alpha:.48});
    burst(point,up,hot?27:15);
  }
  function sample(f,mic,cap,dt,fast){
    const hot=f?.encore>0, swing=f?.beatPose?.slot<5;
    root.visible=!!f;
    const end=mic.clone().lerp(cap,-.5*(scale(f||{})-1)-(hot?.62:0));
    trail(end,cap,swing,hot,dt);
    interval-=dt;ghostTimer-=dt;
    if((swing||hot) && interval<=0){
      burst(mic,up,3);
      interval=.075;
      if(hot){
        const base=new V(f.r.anchor.x,f.r.c.wrap.position.y+.02,f.r.anchor.y);
        fx.ring(base,up,new T.Color(.08,1.65,1.55),.18,.91,.46,{mode:2,alpha:.065});
        fx.emit(base.x,base.y,base.z,0,4,0,cyan,.42,.3);
      }
    }
    if(((hot && fast) || f?.barrage) && ghostTimer<=0){echo();ghostTimer=.065;}
    for(const g of ghosts)if(g.visible){g.material.opacity-=dt*2.75;g.visible=g.material.opacity>0;}
    for(const m of [notes,pixels,bars])m.count=0;
    for(let i=particles.length-1;i>=0;i--){
      const q=particles[i]; q.age+=dt;
      if(q.age>=q.life){particles.splice(i,1);continue;}
      q.p.addScaledVector(q.v,dt);q.v.multiplyScalar(Math.exp(-3.7*dt));q.v.y-=dt*1.7;
      const m=q.note?notes:pixels;
      scratch.position.copy(q.p);scratch.quaternion.copy(camera.quaternion);
      scratch.rotateZ(.43*Math.sin(i+6*q.age));
      scratch.scale.setScalar((q.note?.22:.052)*(1-q.age/q.life));
      scratch.updateMatrix();m.setMatrixAt(m.count,scratch.matrix);m.setColorAt(m.count++,q.color);
    }
    if(swing && [1,2].includes(f.beatPose.slot)){
      const rising=f.beatPose.slot===2;
      for(let i=0;i<24 && notes.count<96;i++){
        const v=(i/24+time.value*1.7)%1;
        const a=v*Math.PI*4+time.value*10;
        const radius=(rising?.55+v:.85)*scale(f);
        scratch.position.set(Math.sin(a)*radius,Math.cos(a)*radius,3*v-1.5);
        if(rising)scratch.position.set(Math.sin(a)*radius,2.7*v-.7,Math.cos(a)*radius);
        scratch.position.applyAxisAngle(up,f.r.yaw).add(f.r.c.wrap.position);
        scratch.position.y+=rising?0:.95;
        scratch.quaternion.copy(camera.quaternion);scratch.rotateZ(.32*Math.cos(a));
        scratch.scale.setScalar(.18*Math.sin(Math.PI*v));
        scratch.updateMatrix();notes.setMatrixAt(notes.count,scratch.matrix);notes.setColorAt(notes.count++,i%2?cyan:magenta);
      }
    }
    if(swing && f.beatPose.slot<4){
      const {slot,u}=f.beatPose;
      const c=new V(f.r.anchor.x,mic.y,f.r.anchor.y);
      const beam=slot===0;
      for(let j=0;j<48;j++){
        const a=j*.131+time.value*7,r=(slot===3?3.4:1.15)*scale(f);
        scratch.position.set(Math.sin(a)*r,slot===2?j*.043:0,Math.cos(a)*r);
        if(beam){
          scratch.position.set((j%2?1:-1)*(.22+u*.7),0,j*.18*u*(hot?3:1));
          scratch.position.applyAxisAngle(up,f.r.yaw).add(mic);
        } else {
          scratch.position.multiplyScalar(Math.sin(u*Math.PI));
          scratch.position.add(c);
          scratch.position.y=f.r.c.wrap.position.y+j*(slot===2?.046:0)+.14;
        }
        scratch.rotation.set(0,a,0);
        scratch.scale.set(.034,.06+.51*Math.abs(Math.sin(j*13+time.value*18))*Math.sin(u*Math.PI),.034);
        scratch.updateMatrix();bars.setMatrixAt(j,scratch.matrix);bars.setColorAt(j,j%3?cyan:magenta);
      }
      bars.count=48;
    }
    for(const m of [notes,pixels,bars])if(m.count){m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;}
  }
  function reset(){
    particles.length=0;root.visible=false;
    for(const g of ghosts)g.visible=false;
    trail(null,null,false,false,1);
  }
  return {sample,impact,burst,reset};
}
