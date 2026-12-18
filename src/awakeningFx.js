import * as T from 'three';
import {noise} from './energy.js';

const V=T.Vector3,up=new V(0,1,0);
export const crimson=new T.Color(0xff1537).multiplyScalar(2.8);
export const violet=new T.Color(0xa470ff).multiplyScalar(2.1);
const shell=new T.CylinderGeometry(.9,.56,2.55,72,30,true).translate(0,1.275,0);
const lens=new T.PlaneGeometry(2,2);
const vertex=noise+`
  varying vec2 st;
  uniform float time;
  uniform bool lens;
  void main(){
    st=uv;
    vec3 p=position;
    if(!lens){
      float curl=simplex(position.xz*2.5+time*1.5);
      p.xz*=.95+.15*curl*uv.y;
      p.y*=1.+.17*curl;
    }
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const field=noise+`
  varying vec2 st; uniform float time,fade; uniform bool cosmic;
  void main(){
    vec2 flow=vec2(st.x*19.+time*.54,st.y*3.5-time*3.);
    float n=fbm(flow);
    float w=smoothstep(.0,.12,st.y)*(1.-smoothstep(.22,.94,st.y+.38*(.5-n)));
    float arc=abs(fract(st.x*7.+.13*simplex(flow*2.)+.09*simplex(flow*6.))-.5);
    float fork=exp(-arc*58.)*smoothstep(.42,.76,n);
    vec3 rgb;
    float alpha;
    if(cosmic){
      vec2 p=st*vec2(64.,41.)+vec2(time*2.,-time*4.);
      float star=step(.91,h21(floor(p)))*exp(-26.*dot(fract(p)-.5,fract(p)-.5));
      float nebula=exp(-10.*abs(n-.59));
      rgb=vec3(.012,.005,.06)+vec3(.28,.09,.74)*nebula+vec3(.65,1.3,2.8)*star*4.;
      alpha=.33+.29*nebula+star;
    }else{
      float heat=smoothstep(.22,.76,n);
      rgb=vec3(2.,.016,.06)*heat+vec3(2.8,.56,.69)*fork;
      alpha=.15+heat*.35+fork;
    }
    gl_FragColor=vec4(rgb,fade*w*alpha);
  }`;
const singularity=noise+`
  varying vec2 st; uniform float time,fade;
  void main(){
    vec2 p=2.*st-1.;
    float r=length(p);
    float a=atan(p.y,p.x);
    float n=fbm(vec2(r*6.+time,a*2.+r*11.-time*4.));
    float disk=exp(-13.*abs(length(vec2(p.x,p.y*3.))-.72));
    float ring=exp(-48.*abs(r-.41));
    vec3 glow=vec3(.43,.14,1.8)*(disk*2.+n*.65)+ring*vec3(2.,2.,3.);
    vec3 c=mix(vec3(.001,.001,.011),glow,smoothstep(.34,.41,r));
    gl_FragColor=vec4(c,(1.-smoothstep(.55,.98,r))*fade);
  }`;

function surface(cosmic,hole){
  return new T.Mesh(hole?lens:shell,new T.ShaderMaterial({
    uniforms:{time:{value:0},fade:{value:1},cosmic:{value:cosmic},lens:{value:hole}},
    vertexShader:vertex,fragmentShader:hole?singularity:field,
    transparent:true,depthWrite:false,side:hole?T.DoubleSide:T.BackSide,forceSinglePass:true,
    blending:cosmic?T.NormalBlending:T.AdditiveBlending
  }));
}

// Draw the far wall of the aura, leaving the fighter's silhouette readable.
export function awakenAura(f,fx,groundAt){
  const cosmic=f.id==='garou',color=cosmic?violet:crimson;
  const m=surface(cosmic,false);
  m.name=cosmic?'Cosmic mantle':'Kaioken mantle';
  let next=0,portals=false;
  fx.addLive(m,Infinity,(t,dt)=>{
    if(!f.awT || f.dead)return false;
    const {x,y:z}=f.r.anchor;
    const y=groundAt(f)+f.air;
    m.visible=f.visible;
    m.position.set(x,y,z);
    m.rotation.y=t*(cosmic?.7:1.6);
    m.scale.setScalar(1+.32*Math.exp(-5*t)+.045*Math.sin(12*t));
    m.material.uniforms.time.value=t;
    m.material.uniforms.fade.value=Math.min(1,f.awT*2);
    if(!m.visible)return;
    if(t>=next){
      next=t+.043;
      const a=t*39;
      fx.emit(x+.6*Math.cos(a),y+.1,z+.6*Math.sin(a),Math.sin(a),2.8,Math.cos(a),color,.62,.078);
      fx.light(new V(x,y+.83,z),color,1.65,.11,3);
    }
    const dash=f.evade;
    if(!dash){portals=false;return;}
    const dir=new V(dash.x,0,dash.z);
    if(cosmic && !portals){
      portals=true;
      fx.portal(new V(x,y+1,z),dir,1.28,.2,{c1:0x060821,c2:0x8e54ff});
    }
    for(let i=0;i<3;i++)fx.emit(x,y+.37+i*.48,z,-dir.x*10,.23,-dir.z*10,color,.23,.135);
  },()=>m.material.dispose());
}

export function blackHole(fx,camera){
  const mesh=surface(true,true);
  mesh.name='Gamma singularity';
  let done=false;
  fx.addLive(mesh,Infinity,t=>{
    if(done)return false;
    mesh.quaternion.copy(camera.quaternion);
    mesh.rotateZ(.31);
    mesh.material.uniforms.time.value=t;
  },()=>mesh.material.dispose());
  return {pos:mesh.position,set radius(r){mesh.scale.setScalar(r);},kill(){done=true;mesh.visible=false;}};
}
