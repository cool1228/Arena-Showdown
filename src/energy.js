import * as THREE from 'three';

// Gradient noise on a triangular simplex lattice. A pair of octaves is
// sufficient for the fine breakup on moving translucent surfaces.
export const noise = `
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float corner(vec2 cell, vec2 d){
  float a=6.283185*h21(cell);
  float w=max(0.,.5-dot(d,d));
  return w*w*w*w*dot(d,vec2(cos(a),sin(a)));
}
float simplex(vec2 p){
  vec2 i=floor(p+dot(p,vec2(.3660254)));
  vec2 a=p-i+dot(i,vec2(.211324865));
  vec2 j=a.x>a.y ? vec2(1.,0.) : vec2(0.,1.);
  return 70.*(corner(i,a)+corner(i+j,a-j+.211324865)+corner(i+1.,a-.57735027));
}
float fbm(vec2 p){return .5+.34*simplex(p)+.16*simplex(p*2.13+7.);}
`;

export const outExpo = t=>t>=1 ? 1 : 1-2**(-9*t);
export const spring = t=>1-Math.exp(-7*t)*Math.cos(11*t);

// One indexed UV grid, curved into a pressure front, a cutting edge,
// a rising flame curtain or a braced, convex guard by the vertex shader.
const sheet = new THREE.PlaneGeometry(1,1,96,12);
const vertex = noise+`
uniform float clock, phase;
uniform int mode;
varying vec2 st;
varying vec3 local;
void main(){
  st=uv;
  float x=uv.x, y=uv.y, a=x*6.2831853;
  if(mode==1) a=(x-.5)*3.85+phase*1.45;
  vec2 radial=vec2(cos(a),sin(a));
  float curl=simplex(radial*3.+clock*1.8);
  vec3 p=vec3(radial*(.65+.34*y+.035*curl),.15*(1.-y)+.038*curl);
  if(mode==1) p.z+=.55*(x-.5);
  if(mode==2) p=vec3(radial*(.57+y*.54+curl*.08),y*(1.2+.49*curl));
  if(mode==3){
    float arc=(x-.5)*2.95;
    float taper=sqrt(max(.01,1.-pow(abs(2.*y-1.),2.)));
    arc*=taper;
    p=vec3(sin(arc)*.67,(y-.5)*1.34,cos(arc)*.72-.29*pow(abs(2.*y-1.),2.));
  }
  local=p;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const fragment = noise+`
uniform float clock,phase,alpha;
uniform int mode;
uniform vec3 tint;
varying vec2 st;
varying vec3 local;
void main(){
  vec2 flow=vec2(st.x*11.-clock*3.,st.y*1.8-clock*2.);
  float n=fbm(flow);
  float y=st.y+.25*(n-.5);
  float side=sin(st.x*3.14159);
  float crest=exp(-32.*abs(y-.78));
  float body=smoothstep(.06,.76,y)*(1.-smoothstep(.77,1.,y));
  float mask=smoothstep(phase*.85-.18,phase*.85+.1,n+.24*body);
  vec3 rgb=tint*(body*.52+crest)+vec3(1.15)*crest;
  if(mode==1){
    mask*=smoothstep(.02,.42,side);
    rgb*=1.45;
  }else if(mode==2){
    float heat=smoothstep(st.y*.93,st.y*.93+.16,n+.18-st.y*.32);
    rgb=mix(tint*1.6,tint.b>tint.r?vec3(2.8,3.,3.):vec3(3.,1.35,.18),heat)*(1.-st.y);
    mask=heat*smoothstep(0.,.12,st.y);
  }else if(mode==3){
    float rim=pow(1.-side,4.)+pow(abs(st.y*2.-1.),7.);
    n=fbm(local.xy*3.8+vec2(clock*.45,-clock*1.7));
    float vein=exp(-50.*abs(n-.52));
    rgb=tint*(.036+rim*.55+vein*.31)+vec3(.72)*rim*vein;
    mask=smoothstep(.13,.43,n)*smoothstep(0.,.14,side)*smoothstep(0.,.12,1.-abs(2.*st.y-1.));
  }else{
    rgb+=vec3(.95,.12,.45)*exp(-48.*abs(y-.66));
  }
  gl_FragColor=vec4(rgb,mask*alpha);
}`;

export function energySheet(mode,color,time){
  const material = new THREE.ShaderMaterial({
    uniforms:{mode:{value:mode},tint:{value:new THREE.Color(color)},clock:time,
      alpha:{value:1},phase:{value:0}},
    vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,side:THREE.DoubleSide,forceSinglePass:true
  });
  const mesh=new THREE.Mesh(sheet,material);
  mesh.frustumCulled=false;
  return mesh;
}

// A hot nucleus with a softer tail. Velocity is projected into view space
// so sideways sparks stretch and sparks approaching the camera stay round.
export function sparkMaterial(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d');
  const g=ctx.createRadialGradient(48,48,0,48,48,48);
  for(const [r,a] of [[0,1],[.16,.96],[.42,.43],[.8,.07],[1,0]])
    g.addColorStop(r,`rgba(255,255,255,${a})`);
  ctx.fillStyle=g; ctx.fillRect(0,0,96,96);
  return new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{uScale:{value:600},stamp:{value:new THREE.CanvasTexture(canvas)}},
    vertexShader:`
      attribute vec4 aCol;
      attribute float aSize;
      attribute vec3 velocity;
      uniform float uScale;
      varying vec4 colour;
      varying vec2 axis;
      varying float stretch;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vec2 v=(mat3(modelViewMatrix)*velocity).xy;
        float speed=length(v);
        axis=speed>.001?v/speed:vec2(1.,0.);
        stretch=1.+min(6.,speed*.39);
        colour=aCol;
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(aSize*uScale*stretch/max(.15,-mv.z),1.,128.);
        if(aSize<=0.)gl_Position=vec4(2.,2.,2.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D stamp;
      varying vec4 colour;
      varying vec2 axis;
      varying float stretch;
      void main(){
        vec2 p=(gl_PointCoord-.5)*vec2(1.,-1.);
        vec2 q=vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x))*stretch);
        float hot=texture2D(stamp,q+.5).a;
        gl_FragColor=vec4(colour.rgb+.48*hot*hot,colour.a*hot);
      }`
  });
}
