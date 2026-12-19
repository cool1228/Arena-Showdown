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

// Smooth 3D lattice noise for displacement in object space. No texture reads.
export const volumeNoise=`
float hash3(vec3 p){
 p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);
 return fract((p.x+p.y)*p.z);
}
float slice3(vec3 p,vec2 t){
 vec4 a=vec4(hash3(p),hash3(p+vec3(1,0,0)),hash3(p+vec3(0,1,0)),hash3(p+vec3(1,1,0)));
 return mix(mix(a.x,a.y,t.x),mix(a.z,a.w,t.x),t.y);
}
float field3(vec3 p){
 vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return 2.*mix(slice3(i,f.xy),slice3(i+vec3(0,0,1),f.xy),f.z)-1.;
}`;

// Shared tessellation, unique silhouettes. Modes 0..4 are shock, blade,
// flame, guard and thrust. The two depth layers share the same deformation.
function ribbonGrid(){
  const g=new THREE.BufferGeometry(),pos=[],uv=[],idx=[];
  for(let i=0;i<=96;i++)for(let j=0;j<=8;j++){
    pos.push(i/96,j/8,0);uv.push(i/96,j/8);
    const k=i*9+j;
    if(i && j)idx.push(k-10,k-1,k,k-10,k,k-9);
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);
  return g;
}
const sheet=ribbonGrid();
const vertex=volumeNoise+`
uniform float clock,phase;
uniform int mode;
varying vec2 st;
varying vec3 viewP;
void main(){
  st=uv;
  float x=uv.x,y=uv.y,a=x*6.2831853;
  float tip=pow(max(.0001,sin(3.141593*x)),.72);
  if(mode==1)a=(x-.5)*3.93+phase*.8;
  if(mode==4)a+=y*4.8-clock*7.;
  vec2 r=vec2(cos(a),sin(a));
  vec3 N=vec3(r,0.);
  vec3 p=vec3(r*(.67+.33*y),.18*(1.-y));
  float amp=.096;
  if(mode==1){
    p=vec3(r*(1.-.31*(1.-y)*tip),.46*(x-.5)+.15*(y-.5)*tip);
    N=normalize(vec3(r,.47));amp=.046*tip;
  }else if(mode==2){
    p=vec3(r*(.56+.52*y),y*1.23);N=normalize(vec3(r,1.8));amp=.1+.44*y;
  }else if(mode==3){
    a=(x-.5)*2.95*sqrt(max(.01,1.-(2.*y-1.)*(2.*y-1.)));
    N=vec3(sin(a),0.,cos(a));
    p=N*.71+vec3(0.,(y-.5)*1.34,-.29*(2.*y-1.)*(2.*y-1.));amp=.032;
  }else if(mode==4){
    p=vec3(r*(1.-y)*(.26+.085*cos(x*31.416)),y);amp=.07*(1.-y);
  }
  float n=field3(p*6.+vec3(clock*2.,-clock,clock*4.));
  p+=N*amp*(n+.39*field3(p*19.-clock*7.));
  vec4 mv=modelViewMatrix*vec4(p,1.);
  viewP=-mv.xyz;gl_Position=projectionMatrix*mv;
}`;
const fragment=volumeNoise+`
uniform float clock,phase,alpha;
uniform int mode;
uniform bool ink;
uniform vec3 tint;
varying vec2 st;
varying vec3 viewP;
void main(){
  vec3 normalV=normalize(cross(dFdx(viewP),dFdy(viewP)));
  float rim=1.-abs(dot(normalV,normalize(viewP)));
  vec3 flow=vec3(st.x*17.-clock*5.,st.y*3.2-clock*2.,clock*2.);
  float n=field3(flow)+.32*field3(flow*2.6);
  float x=st.x,y=st.y+n*.094;
  float edge=1.-smoothstep(.018,.061,abs(y-.79));
  float thread=1.-smoothstep(.006,.029,abs(y-.39+.084*n));
  float mask=smoothstep(.08,.13,y)*(1.-smoothstep(.91,.99,y));
  float fade=smoothstep(phase*1.43-.96,phase*1.43-.87,n+.25*edge);
  vec3 rgb=tint*(.31+rim*rim*.53+thread*1.8)+edge*(vec3(3.7)+tint);
  if(mode==1){
    mask*=smoothstep(.0,.08,sin(3.14159*x));
    rgb*=.19+.81*smoothstep(.47,.54,y)+thread;
  }else if(mode==2){
    mask=smoothstep(y*1.5-.91,y*1.5-.8,n)*(1.-st.y)*smoothstep(.0,.12,st.y);
    rgb=tint*(1.1+n)+vec3(2.7)*smoothstep(.51,.59,n);
  }else if(mode==3){
    float vein=1.-smoothstep(.008,.052,abs(n));
    mask*=smoothstep(.0,.09,sin(3.14159*x));
    rgb=tint*(.045+.63*rim*rim+.38*vein)+vec3(.8)*vein*rim;
  }else if(mode==4){
    float blade=smoothstep(.18,.31,cos(x*31.416)+.6*n);
    mask=blade*smoothstep(.0,.25,y)*(1.-smoothstep(.93,1.,y));
    rgb=tint*(1.+rim)+vec3(3.)*smoothstep(.66,.9,y);
  }
  float opacity=mask*fade*alpha;
  if(opacity<.01)discard;
  gl_FragColor=ink?vec4(.006,.002,.027,opacity):vec4(rgb,opacity);
}`;

export function energySheet(mode,color,time){
  const material=new THREE.ShaderMaterial({
    uniforms:{mode:{value:mode},tint:{value:new THREE.Color(color)},clock:time,
      alpha:{value:1},phase:{value:0},ink:{value:false}},
    vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,toneMapped:false,
    blending:THREE.AdditiveBlending,side:THREE.DoubleSide,forceSinglePass:true
  });
  const mesh=new THREE.Mesh(sheet,material);
  mesh.frustumCulled=false;
  if(mode===1 || mode===4){
    const black=material.clone();
    black.uniforms={...material.uniforms,ink:{value:true}};
    black.blending=THREE.NormalBlending;
    const core=new THREE.Mesh(sheet,black);
    core.frustumCulled=false;core.renderOrder=4;mesh.renderOrder=5;
    mesh.add(core);
    material.addEventListener('dispose',()=>black.dispose());
  }
  return mesh;
}

// Project particle velocity into the screen, with a spearhead and tapered tail.
export function sparkMaterial(ink=false){
  return new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,blending:ink?THREE.NormalBlending:THREE.AdditiveBlending,
    uniforms:{uScale:{value:600}},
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
        axis=speed>.001?v/speed:vec2(.8,.6);
        stretch=2.3+min(5.4,speed*.48);
        colour=aCol;
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(aSize*uScale*stretch/max(.15,-mv.z),2.,96.);
        if(aSize<=0.)gl_Position=vec4(2.,2.,2.,1.);
      }`,
    fragmentShader:`
      varying vec4 colour;
      varying vec2 axis;
      varying float stretch;
      void main(){
        vec2 p=(gl_PointCoord-.5)*vec2(1.,-1.);
        float x=dot(p,axis)+.5;
        float w=max(.0,min(x*.46,(1.-x)*1.72))*${ink?'1.6':'1.'};
        float y=abs(dot(p,vec2(-axis.y,axis.x)))*stretch;
        float a=1.-smoothstep(w*.72,w+.016,y);
        if(a<.01 || w<=.0)discard;
        gl_FragColor=vec4(${ink?'vec3(.003,.001,.019)':'colour.rgb*1.55+vec3(2.6)*smoothstep(.55,.8,x)'},colour.a*a);
      }`
  });
}
