import * as THREE from 'three';

export function movementInput(stick, active) {
  const keys = new Set(), touch = new THREE.Vector2();
  let pointer = null;
  function release() {
    pointer = null;
    touch.set(0, 0);
    stick.firstElementChild.style.transform = '';
  }
  function reset() { release(); keys.clear(); }
  function drag(e) {
    if (pointer !== e.pointerId) return;
    const rect = stick.getBoundingClientRect(), radius = rect.width * .32;
    touch.set(e.clientX - rect.left - rect.width / 2, rect.top + rect.height / 2 - e.clientY)
      .divideScalar(radius).clampLength(0, 1);
    stick.firstElementChild.style.transform = `translate(${radius * touch.x}px,${-radius * touch.y}px)`;
    if (touch.length() < .1) touch.set(0, 0);
  }
  stick.onpointerdown = e => {
    if (pointer !== null || !active()) return;
    pointer = e.pointerId;
    stick.setPointerCapture(pointer);
    drag(e);
  };
  stick.onpointermove = drag;
  stick.onlostpointercapture = stick.onpointercancel = stick.onpointerup = e => {
    if (pointer === e.pointerId) release();
  };
  addEventListener('blur', reset);
  document.addEventListener('visibilitychange', reset);
  addEventListener('keydown', e => {
    if (!active() || e.metaKey || e.ctrlKey || e.altKey || !/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)) return;
    e.preventDefault();
    keys.add(e.code);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  const held = (key, arrow) => Number(keys.has(key) || keys.has(arrow));
  return { reset, read(out) {
    return out.set(held('KeyD','ArrowRight') - held('KeyA','ArrowLeft'),
      held('KeyW','ArrowUp') - held('KeyS','ArrowDown')).add(touch).clampLength(0, 1);
  }};
}

// World-space particles remain behind as the fighter moves away.
export function cosmicTrail(scene) {
  const count = 72, data = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(data, 3);
  geometry.setAttribute('position', positions);
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `attribute float life; varying float fade;
      void main(){
        fade=life;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=clamp(62.*life/gl_Position.w,1.,64.);
      }`,
    fragmentShader: `varying float fade;
      void main(){
        float glow=max(0.,1.-length(gl_PointCoord-.5)*2.);
        gl_FragColor=vec4(mix(vec3(.55,.12,1.),vec3(.25,1.,2.),glow),fade*glow*glow*.54);
      }`
  }));
  const life = new THREE.BufferAttribute(new Float32Array(count), 1);
  geometry.setAttribute('life', life);
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);
  let cursor = 0, credit = 0;
  return (pos, speed, dt) => {
    if (!pos) { life.array.fill(0); points.visible = false; return; }
    for (let i = 0; i < count; i++) {
      life.array[i] = Math.max(0, life.array[i] - dt * 2);
      data[i * 3 + 1] += dt * .4;
    }
    credit += speed * dt * 136;
    while (credit >= 1) {
      const angle = Math.random() * Math.PI * 2;
      positions.setXYZ(cursor, pos.x + .34 * Math.cos(angle), pos.y + .2 + Math.random() * 1.45, pos.z + .34 * Math.sin(angle));
      life.array[cursor] = 1;
      cursor = (cursor + 1) % count;
      credit--;
    }
    points.visible = life.array.some(v => v > 0);
    positions.needsUpdate = life.needsUpdate = true;
  };
}
