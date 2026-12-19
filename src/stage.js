import * as T from 'three';
import {noise,outExpo} from './energy.js';
import {glyph} from './music.js';

const V=T.Vector3, up=new V(0,1,0), tau=2*Math.PI;
const cyan=new T.Color(0x39c5bb).multiplyScalar(2),pink=new T.Color(0xe12885).multiplyScalar(2);
const add={transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending};
const ease=(v,a,b)=>T.MathUtils.smoothstep(v,a,b);
const disc=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
const tube=new T.CylinderGeometry(1,1,1,80,1,true).translate(0,.5,0);

// Polar equalizer, concentric grooves and branching radial cracks share a ground projection.
const vinyl=`
 vec2 p=uv2*2.-1.;
 float r=length(p), a=atan(p.y,p.x)/6.283185+.5;
 float cell=(a+clock*.05)*72.;
 float amp=.075+.13*(.5+.5*sin(floor(cell)*31.27+clock*10.));
 float bars=step(.19,fract(cell))*step(.68,r)*step(r,.68+amp);
 float line=exp(-180.*abs(r-.94))+exp(-200.*abs(r-.605));
 float groove=pow(.5+.5*cos(220.*r),8.)*smoothstep(.32,.58,r)*step(r,.65);
 float cut=abs(fract(13.*a+.16*simplex(p*9.)+.07*simplex(p*28.))-.5);
 float crack=exp(-cut*50.)*smoothstep(.12,.37,r)*(1.-smoothstep(.5,.98,r));
 rgb=mix(mint,rose,step(.83,fract(cell/18.))*.7);
 alpha=line+.68*bars+.26*groove+power*crack*1.8;
`;
const pillar=`
 float n=fbm(vec2(uv2.x*54.,uv2.y*2.-clock*4.));
 float strand=pow(max(0.,sin(uv2.x*150.8+uv2.y*6.-clock*4.)),12.);
 rgb=mix(mint,vec3(2.4),strand);
 alpha=(.055+.45*n*n+strand*.39)*(1.-uv2.y);
`;
function sheet(geometry,fragment){
  const m=new T.ShaderMaterial({...add,uniforms:{clock:{value:0},fade:{value:1},power:{value:0}},
    vertexShader:'varying vec2 uv2;void main(){uv2=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:noise+`
    varying vec2 uv2;uniform float clock,fade,power;
    void main(){
      vec3 mint=vec3(.055,1.6,1.46),rose=vec3(1.7,.03,.58),rgb=mint;
      float alpha=0.;
      ${fragment}
      gl_FragColor=vec4(rgb,alpha*fade);
    }`});
  const mesh=new T.Mesh(geometry,m);
  mesh.show=(t,k,power=0)=>{
    mesh.visible=k>.001;
    m.uniforms.clock.value=t;m.uniforms.fade.value=k;m.uniforms.power.value=power;
  };
  return mesh;
}
function batch(geo,n){
  const m=new T.InstancedMesh(geo,new T.MeshBasicMaterial(add),n);
  m.count=0;m.frustumCulled=false;
  const obj=new T.Object3D();
  m.put=(p,q,s,c)=>{
    obj.position.copy(p);obj.quaternion.copy(q);obj.scale.copy(s);obj.updateMatrix();
    m.setMatrixAt(m.count,obj.matrix);m.setColorAt(m.count++,c);
    m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
  };
  return m;
}

// Skinned view position works with both the unlit cel material and standard shaders.
function attachRim(model){
  const intensity={value:0},seen=new Set();
  model.traverse(o=>{
    if(!o.isSkinnedMesh || seen.has(o.material))return;
    const m=o.material;seen.add(m);
    const original=m.onBeforeCompile,cache=m.customProgramCacheKey();
    m.customProgramCacheKey=()=>cache+'-diva';
    m.onBeforeCompile=(shader,renderer)=>{
      original.call(m,shader,renderer);
      shader.uniforms.diva=intensity;
      shader.vertexShader='varying vec3 eye;\n'+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n eye=mvPosition.xyz;');
      shader.fragmentShader='varying vec3 eye;uniform float diva;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 faceDir=normalize(cross(dFdx(eye),dFdy(eye)));
        float halo=pow(1.-abs(dot(faceDir,normalize(eye))),2.5);
        outgoingLight+=diva*halo*vec3(.045,1.5,1.36);
        #include <opaque_fragment>`);
    };
    m.needsUpdate=true;
  });
  return intensity;
}
function ribbon(root,sign,tail){
  const n=24,geo=new T.PlaneGeometry(1,1,1,n-1),pos=geo.attributes.position;
  const mesh=sheet(geo,`
    float edge=pow(max(0.,1.-abs(uv2.x*2.-1.)),1.5);
    rgb=mix(mint,rose,power);
    alpha=edge*smoothstep(0.,.55,uv2.y)*(.52+.35*sin(uv2.y*17.-clock*9.));
  `);
  mesh.frustumCulled=false;root.add(mesh);
  const history=[],v=new V();
  return (t,level,fade,spin)=>{
    mesh.show(t,fade,!tail && sign<0?1:0);
    if(!fade){history.length=0;return;}
    if(tail){
      tail.getWorldPosition(v);
      if(history.length && v.distanceTo(history[0])>2)history.length=0;
      history.unshift(v.clone());if(history.length>n)history.pop();
    }
    for(let i=0;i<n;i++){
      const u=i/(n-1),a=t*3.8-u*4.4+(sign<0?Math.PI:0);
      if(tail)v.copy(history[Math.min(i,history.length-1)]).sub(root.position);
      else v.set(Math.cos(a)*(.61+spin),level+.65+.66*u+.14*Math.sin(a*2),Math.sin(a)*(.61+spin));
      const w=(tail?.066:.04)*(1-u);
      pos.setXYZ(i*2,v.x-w*.36,v.y-w,v.z);
      pos.setXYZ(i*2+1,v.x+w*.36,v.y+w,v.z);
    }
    pos.needsUpdate=true;
  };
}

export function createStage(scene,camera,model,cloth,staff){
  // Project the scan across the authored grille, collar and handle in pole space.
  const scan={value:new T.Vector2()};
  staff.traverse(n=>{
    if(!n.isMesh)return;
    n.material.onBeforeCompile=shader=>{
      shader.uniforms.scan=scan;
      shader.vertexShader='varying float poleY;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n poleY=position.y;');
      shader.fragmentShader='varying float poleY;uniform vec2 scan;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        float layer=.24+.76*pow(.5+.5*cos(640.*poleY-scan.x*30.),3.);
        float sweep=exp(-70.*abs(fract(scan.x*1.6)-3.*(poleY-.5)));
        outgoingLight+=vec3(.035,1.45,1.5)*scan.y*smoothstep(.48,.65,poleY)*(layer+sweep);
        #include <opaque_fragment>`);
    };
  });
  const rim=attachRim(model);
  const root=new T.Group();root.name='Virtual Diva';scene.add(root);root.visible=false;
  const floor=sheet(disc,vinyl),column=sheet(tube,pillar);
  const notes=batch(glyph(),64),pixels=batch(new T.BoxGeometry(1,1,.4),96);
  const glow=new T.PointLight(0x39f6ee,0,2.4);
  root.add(floor,column,notes,pixels,glow);
  const orbit=[1,-1].map(sign=>ribbon(root,sign));
  const tails=cloth.extra.filter(x=>x.key==='Tail' && x.index===12).map(x=>ribbon(root,1,x.bone));
  let time=0;
  function update(f,dt,ground){
    const intro=f?.intro,active=f?.awT>0 && !f.dead;
    root.visible=intro!=null || active;
    scan.value.set(time,intro!=null?ease(intro,.8,1.4):active?(f.laser?.74:.24):0);
    rim.value=active?.56:0;
    if(!root.visible)return;
    time+=dt;
    const t=intro??time,impact=intro!=null?t-1.9:-1;
    const {anchor}=f.r;
    root.position.set(anchor.x,ground+.028,anchor.y);
    floor.show(t,intro!=null?.87:.43,intro!=null?1:0);
    floor.scale.setScalar(intro!=null?.21+1.42*outExpo(Math.min(1,t/.87))+.6*ease(t,1.9,2.2):1.02+.1*Math.sin(time*8)+.16*f.r.moveW);
    column.visible=impact>=0;
    if(column.visible){
      column.scale.set(1+impact*2,18*outExpo(impact*3),1+impact*2);
      column.show(t,1-ease(impact,.13,.82));
    }
    glow.position.copy(f.r.micTip).sub(root.position);
    glow.intensity=intro!=null?ease(t,.75,1.45)*1.1:.15;
    notes.count=pixels.count=0;
    const charging=intro!=null && t>.85 && t<1.91;
    const chest=f.r.c.bones.Spine2.getWorldPosition(new V()).sub(root.position);
    for(const trail of tails)trail(time,f.air,active?1:0,0);
    for(const band of orbit)band(time,f.air,active?.76:charging?1:0,charging?1-ease(t,.9,1.9):0);
    if(active){
      for(let i=0;i<42;i++){
        const u=(time*(.48+.03*(i%5))+i*.618)%1;
        const angle=i*2.4+u*1.7,r=.45+(i%8)*.067;
        const p=new V(Math.sin(angle)*r,f.air+.12+u*2.07,Math.cos(angle)*r);
        const k=Math.sin(u*Math.PI)**2,n=i%6===0,s=(n?.155:.039)*Math.sqrt(k);
        const color=(i%5?cyan:pink).clone().multiplyScalar(.74*k);
        (n?notes:pixels).put(p,camera.quaternion,new V(s,s,s),color);
        if(i%4===2){
          pixels.put(p,camera.quaternion,new V(s*.4,s*3,s),color);
          pixels.put(p,camera.quaternion,new V(s*3,s*.4,s),color);
        }
      }
    }
    if(charging){
      for(let i=0;i<80;i++){
        const u=(i%40)/40,v=(u+t*1.35)%1,a=v*5+t*4+(i>=40?Math.PI:0);
        const r=1.7*(1-v);
        const p=new V(Math.cos(a)*r,(v-.7)*1.55,Math.sin(a)*r).add(chest);
        const s=.06*Math.sin(v*Math.PI);
        const note=i%8===0;
        (note?notes:pixels).put(p,camera.quaternion,new V(1,note?1:.41,1).multiplyScalar(s*(note?3:1)),i<40?cyan:pink);
      }
    }
  }
  return {update,reset(){root.visible=false;rim.value=scan.value.y=0;for(const tail of tails)tail(0,0,0,0);}};
}

// A cut on each downbeat, followed by a smooth match back to the live camera.
export function directIntro(shot,f){
  const t=f.intro,base=f.r.c.wrap.position,normal=shot.pos.clone(),look=shot.look.clone(),lens=shot.fov;
  let yaw=f.r.yaw,range,height,target;
  if(t<.9){
    const u=ease(t,0,.9);
    yaw+=.8-.65*u;range=1.35-.31*u;height=.14+.11*u;target=.19+.17*u;shot.fov=42;
  }else if(t<1.9){
    const u=ease(t,.9,1.9);
    yaw+=.92-1.44*u;range=2.38-.68*u;height=1.05+.42*u;target=1.06+.19*u;shot.fov=39;
  }else{
    const u=outExpo(Math.min(1,(t-1.9)/.7));
    yaw-=.52+(Math.PI-.52)*ease(t,1.9,2.62);
    range=1.7+5.6*u;height=1.47+1.38*u;target=1.25+.66*u;shot.fov=39+19*u;
  }
  shot.pos.set(Math.sin(yaw)*range,height,Math.cos(yaw)*range).add(base);
  shot.look.copy(base);shot.look.y+=target;
  const back=ease(t,2.41,2.8);
  shot.pos.lerp(normal,back);shot.look.lerp(look,back);shot.fov=T.MathUtils.lerp(shot.fov,lens,back);
}

// Fluted concert canopy with alternating raised ribs.
const shell=new T.PlaneGeometry(1,1,96,16);
for(let i=0;i<shell.attributes.uv.count;i++){
  const u=shell.attributes.uv.getX(i),v=shell.attributes.uv.getY(i);
  const angle=u*tau,rad=(1-v**3)**.62*(.973+.027*Math.cos(24*angle));
  shell.attributes.position.setXYZ(i,rad*Math.cos(angle),v,rad*Math.sin(angle));
}
const screen=new T.PlaneGeometry(2,2);
const concert=`
 float band=uv2.y*19.+clock*2.;
 float rail=pow(.5+.5*cos(band*6.283),22.);
 float grid=pow(.5+.5*cos(uv2.x*301.593),24.);
 float bars=step(.18,fract(uv2.x*96.))*step(uv2.y,.09+.07*sin(floor(uv2.x*96.)*14.+clock*9.));
 rgb=mix(mint,rose,smoothstep(.1,.9,uv2.y));
 alpha=(.02+.26*rail+.21*grid+.5*bars)*(1.-smoothstep(.8,1.,uv2.y));
`;
const fold=`
 vec2 p=vec2(uv2.x*2.-1.,uv2.y);
 float a=atan(p.x,p.y),r=length(p);
 float rib=pow(.5+.5*cos(a*38.),18.);
 float wood=step(.75,rib);
 float border=step(.91,r)+step(.73,r)*step(r,.76);
 float crease=.55+.36*fract(a*6.048);
 float petals=pow(.5+.5*cos(31.*a),5.)*exp(-70.*abs(r-.835));
 rgb=mix(vec3(.06,.012,.13),rose*.48,crease*r);
 rgb=mix(rgb,mint*.8,clamp(wood+border,0.,1.))+petals*rose;
 alpha=step(abs(a),1.22)*(1.-smoothstep(.965,.99,r))*max(wood,step(.32,r));
`;
const wing=`
 float x=uv2.x,y=uv2.y;
 float h=.22+pow(x,.8)*.75;
 float c=floor(x*19.);
 float amp=.15+.35*x+.22*sin(c*.41+clock*5.);
 float feather=step(.2,fract(x*19.))*smoothstep(.01,.08,h-y)*(1.-smoothstep(amp,amp+.09,h-y));
 float crest=exp(-110.*abs(y-h+.05*sin(x*15.+clock*6.)));
 rgb=mix(mint,rose,x*.58);
 alpha=(feather*.65+crest)*smoothstep(.0,.14,x)*(1.-smoothstep(.85,1.,x));
`;
const char=`
 vec2 p=uv2*2.-1.;float r=length(p);
 float n=simplex(p*9.);
 float crack=abs(fract(atan(p.y,p.x)*2.22+n*.15)-.5);
 rgb=mix(vec3(.015,.012,.024),mint,exp(-crack*38.)+exp(-60.*abs(r-.78+.09*n)));
 alpha=(1.-smoothstep(.59,1.,r+.12*n));
`;
function leaf(petal){
  const s=new T.Shape();
  if(petal){
    s.moveTo(0,-.55);s.bezierCurveTo(-.76,.05,-.38,.77,0,.35);
    s.bezierCurveTo(.38,.77,.76,.05,0,-.55);
  }else{
    s.moveTo(-.05,-.6);s.lineTo(-.08,.04);s.lineTo(-.19,.52);
    s.lineTo(-.04,.41);s.lineTo(.03,.65);s.lineTo(.07,.31);
    s.lineTo(.21,.52);s.lineTo(.08,.06);s.lineTo(.05,-.6);
  }
  const g=new T.ShapeGeometry(s);
  const colors=[];
  for(let i=0;i<g.attributes.position.count;i++){
    const y=g.attributes.position.getY(i);
    colors.push(...(petal?[1.8,.17+y*.2,.72]:y<0?[1.5,2,1.6]:[.08,1.9,.49]));
  }
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));return g;
}

export function concertEffects(fx,camera){
  function live(mesh,life,step){
    let done=false;
    fx.addLive(mesh,life,age=>done?false:step(age,age/life),()=>{
      mesh.material.dispose();if(mesh.isInstancedMesh)mesh.dispose();
    });
    return ()=>{done=true;mesh.visible=false;};
  }
  const petals=leaf(true),leeks=leaf(false);
  function scatter(point,petal,dir){
    const batchMesh=batch(petal?petals:leeks,petal?84:5);
    batchMesh.material.vertexColors=true;
    const seeds=Array.from({length:petal?84:5},(_,i)=>new V().randomDirection().multiplyScalar(petal?1+Math.random()*3:.7));
    const q=new T.Quaternion(),v=new V(),s=new V();
    live(batchMesh,petal?1.13:.24,(t,u)=>{
      batchMesh.count=0;
      seeds.forEach((offset,i)=>{
        v.copy(point).addScaledVector(offset,petal?outExpo(u):Math.sin(u*Math.PI));
        if(petal)v.y+=Math.sin(u*4+i)*.21-u*u*1.9;
        else v.addScaledVector(dir,u);
        q.copy(camera.quaternion).multiply(new T.Quaternion().setFromAxisAngle(new V(0,0,1),i*2+t*9));
        batchMesh.put(v,q,s.setScalar((petal?.18:.54)*Math.sin(u*Math.PI)**.5),new T.Color(1,1,1));
      });
    });
  }
  return {
    scatter,
    domain(p,r){
      const dome=sheet(shell,concert),base=sheet(disc,vinyl);
      for(const mesh of [dome,base]){mesh.position.copy(p);mesh.show(0,0);}
      return [dome,base].map(mesh=>live(mesh,3.1,(t,u)=>{
        const size=r*outExpo(t*2);
        mesh.scale.set(size,.78*size,size);mesh.show(t,(mesh===base?.48:.73)*(1-ease(u,.81,1)));
      }));
    },
    spot(p){
      const mesh=sheet(tube,pillar);mesh.position.copy(p);
      live(mesh,.41,(t,u)=>{mesh.scale.set(.66+u,8,.66+u);mesh.show(t,1-u);});
    },
    fan(f){
      const mesh=sheet(screen,fold);
      mesh.material.blending=T.NormalBlending;
      mesh.renderOrder=6;
      return live(mesh,1.35,(t,u)=>{
        mesh.position.copy(f.r.micTip);mesh.quaternion.copy(camera.quaternion);
        mesh.rotateZ(.66);mesh.translateY(.41);
        mesh.scale.set(.86*outExpo(t*6),.41,1);mesh.show(t,.91*(1-u**8));
      });
    },
    wings(f){
      return [-1,1].map(sign=>{
        const m=sheet(screen,wing);
        return live(m,3,(t,u)=>{
          const a=f.r.yaw,span=sign*1.47*outExpo(t*2);
          m.scale.set(span,1.3,1);m.rotation.set(0,a,.14*sign*Math.sin(t*7),'YXZ');
          m.position.copy(f.r.c.wrap.position).add(new V(Math.cos(a)*span-.26*Math.sin(a),1.55,-Math.sin(a)*span-.26*Math.cos(a)));
          m.show(t,.48);
        });
      });
    },
    scorch(p){
      const m=sheet(disc,char);m.position.copy(p);m.material.blending=T.NormalBlending;
      m.material.polygonOffset=true;m.material.polygonOffsetFactor=-2;
      live(m,5,(t,u)=>{m.scale.setScalar(2.12*outExpo(t*5));m.show(t,1-ease(u,.45,1));});
    }
  };
}
