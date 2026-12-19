import {noise as NOISE, volumeNoise, energySheet, sparkMaterial, spring, outExpo} from './energy.js';
import * as THREE from 'three';

/* Lightweight HDR effects kit: particle pool, glow sprites, rings, beams, orbs, portals, pooled lights.
   Colours are multiplied above 1.0 on purpose – the bloom pass (threshold 1.24) turns them into glow. */

const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  // Hand-shaped impact flare. Its unequal blades keep the silhouette legible.
  g.translate(64,64);g.fillStyle='#fff';
  for(let i=0;i<14;i++){
    g.rotate(Math.PI/7);
    const length=i%7===0?63:i%2?21:37;
    g.beginPath();g.moveTo(-3,0);g.lineTo(0,length);g.lineTo(4,0);g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

const C = (c, m = 1) => new THREE.Color(c).multiplyScalar(m);

export function createFX(scene, timeU) {
  const root = new THREE.Group(); root.name = 'fx'; scene.add(root);
  const live = [];                                           // {obj, life, age, update(age,dt), dispose}
  const _v = new THREE.Vector3();

  /* ───────── particles ───────── */
  const N = matchMedia('(any-pointer: coarse)').matches?1152:2200;
  const P = { pos: new Float32Array(N * 3), col: new Float32Array(N * 4), siz: new Float32Array(N), vel: new Float32Array(N * 3),
    age: new Float32Array(N), max: new Float32Array(N).fill(1), grav: new Float32Array(N), drag: new Float32Array(N), a0: new Float32Array(N), s0: new Float32Array(N), grow: new Float32Array(N), head: 0 };
  const geo = new THREE.BufferGeometry();
  let used=0;
  const aPos = new THREE.BufferAttribute(P.pos, 3).setUsage(THREE.DynamicDrawUsage), aCol = new THREE.BufferAttribute(P.col, 4).setUsage(THREE.DynamicDrawUsage), aSiz = new THREE.BufferAttribute(P.siz, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', aPos); geo.setAttribute('aCol', aCol); geo.setAttribute('aSize', aSiz);
  const velocity=new THREE.BufferAttribute(P.vel,3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('velocity',velocity);
  const pMat=sparkMaterial();
  const pts = new THREE.Points(geo, pMat); pts.renderOrder=7; pts.frustumCulled = false; root.add(pts);
  // Reuse the same buffers for the indigo underprint and hot spark pass.
  const ink=sparkMaterial(true);
  ink.uniforms.uScale=pMat.uniforms.uScale;
  const shadows=new THREE.Points(geo,ink);
  shadows.frustumCulled=false;shadows.renderOrder=6;
  pts.add(shadows);
  function emit(x, y, z, vx, vy, vz, color, life, size, o = {}) {
    const i = P.head; P.head = (P.head + 1) % N;used=Math.max(used,i+1);
    P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z; P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz;
    P.age[i] = 0; P.max[i] = life; P.grav[i] = o.grav || 0; P.drag[i] = o.drag || 0; P.a0[i] = (o.alpha ?? 1) * 0.75; P.s0[i] = size; P.grow[i] = o.grow || 0;
    const c = color; P.col[i * 4] = c.r; P.col[i * 4 + 1] = c.g; P.col[i * 4 + 2] = c.b; P.col[i * 4 + 3] = P.a0[i]; P.siz[i] = size;
  }
  for (let i = 0; i < N; i++) P.siz[i] = 0;
  const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
  /** spherical burst */
  function burst(p, n, speed, color, life = 0.6, size = 0.12, o = {}) {
    for (let k = 0; k < n; k++) {
      let x = rnd(), y = rnd(), z = rnd(); const l = Math.hypot(x, y, z) || 1; const s = speed * (0.35 + Math.random() * 0.65) / l;
      emit(p.x, p.y, p.z, x * s, y * s + (o.up || 0), z * s, color, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), o);
    }
  }
  /** flat ring of dust/sparks along the ground */
  function groundBurst(p, n, speed, color, life = 0.8, size = 0.2, o = {}) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.6 + Math.random() * 0.5);
      emit(p.x + Math.cos(a) * 0.3, p.y + 0.05, p.z + Math.sin(a) * 0.3, Math.cos(a) * s, 0.3 + Math.random() * (o.up ?? 1.2), Math.sin(a) * s, color, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random()), { drag: 2.2, grav: 3, ...o });
    }
  }

  /* ───────── sprites / rings / lights ───────── */
  function addLive(obj, life, update, dispose) { root.add(obj); const e = { obj, life, age: 0, update, dispose }; live.push(e); return e; }
  function sprite(p, color, size, life = 0.35, o = {}) {
    const m = new THREE.SpriteMaterial({ toneMapped:false, map: glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    const s = new THREE.Sprite(m); s.position.copy(p); s.scale.setScalar(size);
    const g = o.grow ?? 1.6, a0 = o.alpha ?? 1;
    return addLive(s, life, (age) => { const u = age / life; s.scale.setScalar(size * (1 + (g - 1) * u)); m.opacity = 0.115 * a0 * (1 - u) * (1 - u); if (o.follow) s.position.copy(o.follow()); }, () => m.dispose());
  }
  const zAxis=new THREE.Vector3(0,0,1);
  function ring(p,normal,color,r0,r1,life=.5,o={}) {
    const mode=o.mode??0;
    const mesh=energySheet(mode,color,timeU);
    mesh.position.copy(p);
    mesh.quaternion.setFromUnitVectors(zAxis,normal.clone().normalize());
    if (mode===1) mesh.rotateZ(o.roll??0);
    const u=mesh.material.uniforms;
    mesh.scale.setScalar(r0);
    u.alpha.value=o.alpha??1;
    return addLive(mesh,life,age=>{
      const t=Math.min(1,age/life);
      const size=r0+(r1-r0)*(mode===1?spring(t):outExpo(t));
      mesh.scale.set(size,size,size*(mode===2?1.25:.65));
      u.phase.value=t;
      u.alpha.value=(mode===0?.52:1)*(o.alpha??1)*(1-t)**1.6;
    },()=>mesh.material.dispose());
  }
  function slash(p,yaw,color,side=1) {
    const normal=new THREE.Vector3(.35*side,.85,.36).normalize().applyAxisAngle(new THREE.Vector3(0,1,0),yaw);
    const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    forward.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(normal,zAxis));
    const roll=Math.atan2(forward.y,forward.x)-.31*side;
    ring(p,normal,color,1.16,1.52,.225,{mode:1,roll});
    ring(p,normal,color,.87,1.17,.275,{mode:1,roll:roll-.36,alpha:.48});
  }
  function thrust(p,dir,color,length=1.8){
    const mesh=energySheet(4,color,timeU);
    mesh.position.copy(p);mesh.quaternion.setFromUnitVectors(zAxis,dir);
    mesh.scale.set(.83,.83,length);
    const u=mesh.material.uniforms;
    addLive(mesh,.19,age=>{
      const v=age/.19;u.phase.value=v;u.alpha.value=.72*(1-v)**2;
      mesh.scale.set(.83+v,.83+v,length*(1+.29*outExpo(v)));
    },()=>mesh.material.dispose());
  }
  function guard(f) {
    const mesh=energySheet(3,f.id==='garou'?0x996aff:0x40cfff,timeU);
    let weight=0;
    return addLive(mesh,Infinity,(age,dt)=>{
      weight+=((f.blocking?1:0)-weight)*(1-Math.exp(-dt*24));
      if(!f.blocking && weight<.02)return false;
      f.r.c.bones.Spine2.getWorldPosition(mesh.position);
      mesh.rotation.y=f.r.yaw;
      mesh.translateZ(.12);
      mesh.scale.setScalar(.8+.2*spring(Math.min(1,age/.23)));
      mesh.material.uniforms.alpha.value=weight;
    },()=>mesh.material.dispose());
  }
  const lightPool = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffffff, 0, 16, 1.6); l.userData.free = true; scene.add(l); return l; });
  function light(p, color, intensity, life = 0.4, dist = 14) {
    const l=lightPool.find(x=>x.userData.free) || lightPool.reduce((a,b)=>a.intensity<b.intensity?a:b);
    const token={};
    l.userData.token=token; l.userData.free=false;
    l.position.copy(p); l.color.set(color); l.distance=dist; l.intensity=intensity;
    live.push({life,age:0,update(age){
      if(l.userData.token!==token)return false;
      l.intensity=intensity*Math.exp(-6*age/life);
    },dispose(){
      if(l.userData.token===token){l.intensity=0;l.userData.free=true;}
    }});
  }

  /* ───────── beam ───────── */
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 40, 64, true); beamGeo.rotateX(Math.PI / 2); beamGeo.translate(0, 0, 0.5);   // along +Z, from 0 to 1
  function beam(o) {
    const mat = new THREE.ShaderMaterial({
      transparent:true,toneMapped:false,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,forceSinglePass:true,fog:false,
      uniforms: { uTime: timeU, uCore: { value: C(o.core || 0xffffff, 1.05) }, uEdge: { value: C(o.edge || 0x3aa8ff, 0.9) }, uA: { value: 1 }, uLen: { value: 1 }, uSeed: { value: Math.random() * 10 } },
      vertexShader:`${NOISE}
        uniform float uTime,uLen;
        varying vec3 radial;
        void main(){
          radial=position;
          vec3 p=position;
          float wave=simplex(position.xy*2.+vec2(position.z*uLen-uTime*9.,uTime));
          ${o.precise?'p.xy*=1.;':'p.xy*=.76+.10*wave+.16*exp(-position.z*45.);'}
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`${NOISE}
        varying vec3 radial;
        uniform vec3 uCore,uEdge;
        uniform float uTime,uA,uLen,uSeed;
        void main(){
          float z=radial.z*uLen;
          float helix=dot(normalize(radial.xy),vec2(cos(z*3.-uTime*16.),sin(z*3.-uTime*16.)));
          float field=fbm(radial.xy*3.+vec2(z*.85-uTime*15.,uSeed+uTime));
          float thread=smoothstep(.68,.98,helix+.22*field);
          float opacity=smoothstep(.32,.405,field+thread*.5);
          vec3 c=uEdge*(.48+field*1.45)+uCore*(thread*.46);
          gl_FragColor=vec4(c,opacity*uA*.43);
        }`
    });
    const m = new THREE.Mesh(beamGeo, mat); m.frustumCulled = false; root.add(m);
    const coreMat=mat.clone();
    coreMat.uniforms.uTime=timeU;
    coreMat.uniforms.uEdge.value.copy(mat.uniforms.uEdge.value).multiplyScalar(1.6).addScalar(1.35);
    const core=new THREE.Mesh(beamGeo,coreMat);
    core.scale.set(.37,.37,1);
    m.add(core);
    const h = { mesh: m, mat, radius: o.radius || 0.5, len: o.len || 10, alpha: 1, origin: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), dead: false,
      set(origin, dir) { this.origin.copy(origin); this.dir.copy(dir).normalize(); },
      kill() { if (this.dead) return; this.dead = true; root.remove(m); coreMat.dispose(); mat.dispose(); } };
    h.sync=()=>{
      if (h.dead) return false;
      m.position.copy(h.origin); m.lookAt(_v.copy(h.origin).add(h.dir)); m.scale.set(h.radius, h.radius, h.len); mat.uniforms.uA.value = h.alpha; mat.uniforms.uLen.value = h.len;
      coreMat.uniforms.uLen.value=h.len; coreMat.uniforms.uA.value=h.alpha;
    };
    live.push({obj:null,life:Infinity,age:0,handle:h,update:h.sync});
    return h;
  }

  /* ───────── orb (energy ball) ───────── */
  const orbGeo = new THREE.IcosahedronGeometry(1, 7);
  function orb(o) {
    const mat = new THREE.ShaderMaterial({
      transparent:true,toneMapped:false,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,forceSinglePass:true,fog:false,
      uniforms: { uTime: timeU, uCore: { value: C(o.core || 0xffffff, 1.1) }, uEdge: { value: C(o.edge || 0x4fb4ff, 1.0) }, uA: { value: 1 } },
      vertexShader: `${volumeNoise}
        varying vec3 vN,vV,vP;
        uniform float uTime;
        void main(){
          vP=position;
          float displacement=field3(position*5.+vec3(uTime*3.,-uTime*6.,uTime));
          vec4 mv=modelViewMatrix*vec4(position+normal*(.16*displacement+.32*pow(abs(displacement),4.)),1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `${NOISE} varying vec3 vN, vV, vP; uniform float uTime, uA; uniform vec3 uCore, uEdge;
        void main(){ float f = abs(dot(normalize(vN), normalize(vV)));
          float n = fbm(vP.xy*3.0 + vec2(uTime*1.8, -uTime*1.3)) * fbm(vP.zy*3.0 - uTime*1.1);
          float rim = pow(1.-f, 2.0);
          float filament=1.-smoothstep(.01,.055,abs(n-.28));
          vec3 col=mix(uEdge,uCore,pow(f,5.))*(.48+1.8*n)+uEdge*(filament+rim);
          float diffuse=max(0.,dot(normalize(vN),normalize(vec3(-.3,.8,.5))));
          col*=smoothstep(.05,.31,n+f*.36)*(.72+.36*diffuse);
          gl_FragColor = vec4(col, uA*(.36+.44*f+rim)*smoothstep(.09,.13,n)); }`,
    });
    const g = new THREE.Group(); const m = new THREE.Mesh(orbGeo, mat); g.add(m);
    const sm = new THREE.SpriteMaterial({ toneMapped:false, map: glowTex, color: C(o.edge || 0x4fb4ff, 1.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    const sp = new THREE.Sprite(sm); g.add(sp); root.add(g);
    const h = { group: g, radius: o.radius || 0.3, alpha: 1, dead: false, pos: g.position,
      kill() { if (this.dead) return; this.dead = true; root.remove(g); mat.dispose(); sm.dispose(); } };
    live.push({ obj: null, life: Infinity, age: 0, update: (age) => {
      if (h.dead) return false; const stretch=1+.13*Math.exp(-7*age)*Math.sin(age*32);
      m.scale.set(h.radius/stretch,h.radius*stretch,h.radius/stretch); sp.scale.setScalar(h.radius * 2.8 * (1 + 0.06 * Math.sin(age * 22))); mat.uniforms.uA.value = h.alpha; sm.opacity = 0.095 * h.alpha; m.rotation.y = age * 2; }, dispose() {} });
    return h;
  }

  /* ───────── portal ───────── */
  function portal(p, normal, radius, life, o = {}) {
    const mat = new THREE.ShaderMaterial({
      transparent:true,toneMapped:false,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,forceSinglePass:true,fog:false,
      uniforms: { uTime: timeU, uA: { value: 0 }, uC1: { value: C(o.c1 || 0x7a3cff, 1.0) }, uC2: { value: C(o.c2 || 0x35e0ff, 1.2) } },
      vertexShader: `varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,-.55*exp(-4.*dot(vP,vP)),1.); }`,
      fragmentShader: `${NOISE} varying vec2 vP; uniform float uTime,uA; uniform vec3 uC1,uC2;
        void main(){ float r = length(vP); if(r>1.) discard; float a = atan(vP.y,vP.x);
          float sw = fbm(vec2(a*1.6 + r*5. - uTime*2.2, r*3. - uTime*.6));
          float st = step(0.93, h21(floor(vec2(a*14.+uTime*.6, r*18.))));
          float rimm = smoothstep(.72,.97,r) * (1.-smoothstep(.97,1.,r));
          vec3 col = mix(uC1, uC2, sw) * (0.35 + sw*1.2) + st*vec3(1.4) + rimm*uC2*1.3;
          float edge = 1.-smoothstep(.75,1.,r+.12*(sw-.5));
          gl_FragColor = vec4(col, edge * uA * (0.5 + 0.4*sw)); }`,
    });
    const g = new THREE.Mesh(new THREE.PlaneGeometry(2,2,32,32), mat);
    g.position.copy(p); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().normalize());
    const h = { mesh: g, mat, radius, dead: false, closing: false, age: 0, kill() { this.closing = true; } };
    root.add(g);
    live.push({ obj: null, life: Infinity, age: 0, update: (age, dt) => {
      if (h.dead) return false;
      h.age = age; const open = Math.min(1, age / 0.28);
      const close = h.closing ? (h.ct = (h.ct || 0) + dt, Math.max(0, 1 - h.ct / 0.25)) : 1;
      if (!h.closing && age > life) h.closing = true;
      const s = radius * (1 - Math.pow(1 - open, 3)) * close; g.scale.set(s, s, s); mat.uniforms.uA.value = Math.min(1, open * close * 1.2);
      g.rotateZ(dt * 0.9);
      if (h.closing && close <= 0) { h.dead = true; root.remove(g); return false; }
    }, dispose() { g.geometry.dispose(); mat.dispose(); } });
    return h;
  }

  /* ───────── per-frame ───────── */
  function update(dt) {
    for (let k = live.length - 1; k >= 0; k--) {
      const e = live[k]; e.age += dt;
      const r = e.update ? e.update(e.age, dt) : undefined;
      if (r === false || e.age >= e.life) { if (e.obj) root.remove(e.obj); e.dispose && e.dispose(); live.splice(k, 1); }
    }
    for (let i = 0; i < used; i++) {
      if (P.siz[i] <= 0 && P.age[i] >= P.max[i]) continue;
      P.age[i] += dt; const u = P.age[i] / P.max[i];
      if (u >= 1) { P.siz[i] = 0; P.col[i * 4 + 3] = 0; continue; }
      const d = Math.exp(-P.drag[i] * dt);
      P.vel[i * 3] *= d; P.vel[i * 3 + 1] = P.vel[i * 3 + 1] * d - P.grav[i] * dt; P.vel[i * 3 + 2] *= d;
      P.pos[i * 3] += P.vel[i * 3] * dt; P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt; P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt;
      P.col[i * 4 + 3] = P.a0[i] * (1 - u) * (1 - u * 0.4); P.siz[i] = P.s0[i] * (1 + P.grow[i] * u) * (1 - u * 0.5);
    }
    flush();
  }
  function flush(){
    geo.setDrawRange(0,used);
    velocity.needsUpdate = aPos.needsUpdate = aCol.needsUpdate = aSiz.needsUpdate = true;
  }
  function clear() { used=P.head=0;geo.setDrawRange(0,0); for (const e of live) { if (e.obj) root.remove(e.obj); if (e.handle) e.handle.kill(); e.dispose && e.dispose(); } live.length = 0; root.children.slice().forEach(c => { if (c !== pts) root.remove(c); }); lightPool.forEach(l => { l.intensity = 0; l.userData.free = true; }); P.siz.fill(0); aSiz.needsUpdate=true; P.age.fill(9); P.max.fill(1); }
  function setCamera(cam, heightPx) { pMat.uniforms.uScale.value = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)); }

  return { root, addLive, flush, thrust, slash, guard, emit, burst, groundBurst, sprite, ring, light, beam, orb, portal, update, clear, setCamera, rnd, C };
}
