import * as THREE from 'three';

export function movementInput(stick, active) {
  const keys = new Set(), touch = new THREE.Vector2();
  let pointer = null, rect;
  function release() {
    pointer = null;
    touch.set(0, 0);
    stick.firstElementChild.style.transform = '';
  }
  function reset() { release(); keys.clear(); }
  function drag(e) {
    if (pointer !== e.pointerId) return;
    const radius = rect.width * .32;
    touch.set(e.clientX - rect.left - rect.width / 2, rect.top + rect.height / 2 - e.clientY)
      .divideScalar(radius).clampLength(0, 1);
    stick.firstElementChild.style.transform = `translate(${radius * touch.x}px,${-radius * touch.y}px)`;
    touch.setLength(Math.max(0, (touch.length() - .065) / .935));
  }
  stick.onpointerdown = e => {
    if (pointer !== null || !active()) return;
    rect = stick.getBoundingClientRect();
    if (!rect.width) return;
    pointer = e.pointerId;
    stick.setPointerCapture(pointer);
    drag(e);
  };
  stick.onpointermove = drag;
  stick.onlostpointercapture = stick.onpointercancel = stick.onpointerup = e => {
    if (pointer === e.pointerId) release();
  };
  addEventListener('blur', reset);
  addEventListener('resize', release);
  stick.oncontextmenu = e=>e.preventDefault();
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
