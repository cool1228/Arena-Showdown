import * as THREE from 'three';

/* Runtime animation retargeter.
   Source: Quaternius Universal Animation Library clips (pre-sampled to anims.json at 30 fps, body bones only, T-pose bind, faces +Z).
   Target: a Mixamo-style skeleton (Goku = T-pose bind, Garou = A-pose bind).

   Everything is solved in "character frame" (facing +Z, up +Y) so the result is independent of where the fighter stands.
   world-delta  D = W_src(anim) · W_src(rest)⁻¹          (how the source bone turned)
   target world = D · C · W_tgt(rest)                    (C aligns the target's rest bone direction to the source's, so an A-pose rig
                                                          hangs its arms the same way the T-pose source does)
   local        = W_tgt(parent)⁻¹ · target world                                                                                   */

export const MAP = {
  pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Spine1', spine_03: 'Spine2', neck_01: 'Neck', Head: 'Head',
  clavicle_l: 'LeftShoulder', upperarm_l: 'LeftArm', lowerarm_l: 'LeftForeArm', hand_l: 'LeftHand',
  clavicle_r: 'RightShoulder', upperarm_r: 'RightArm', lowerarm_r: 'RightForeArm', hand_r: 'RightHand',
  thigh_l: 'LeftUpLeg', calf_l: 'LeftLeg', foot_l: 'LeftFoot', ball_l: 'LeftToeBase',
  thigh_r: 'RightUpLeg', calf_r: 'RightLeg', foot_r: 'RightFoot', ball_r: 'RightToeBase',
};
// which bone gives each bone its "direction" (null = inherit the parent's correction)
const DIR_CHILD = {
  pelvis: 'spine_01', spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', neck_01: 'Head', Head: null,
  clavicle_l: 'upperarm_l', upperarm_l: 'lowerarm_l', lowerarm_l: 'hand_l', hand_l: null,
  clavicle_r: 'upperarm_r', upperarm_r: 'lowerarm_r', lowerarm_r: 'hand_r', hand_r: null,
  thigh_l: 'calf_l', calf_l: 'foot_l', foot_l: 'ball_l', ball_l: null,
  thigh_r: 'calf_r', calf_r: 'foot_r', ball_r: null, foot_r: 'ball_r',
};

export class Retargeter {
  /**
   * @param data   parsed anims.json
   * @param c      character {wrap, bones}
   * @param restOf (bone)=>Quaternion  bind-pose local rotation
   * @param native model's forward angle in wrap space (radians)
   */
  constructor(data, c, restOf, native) {
    this.data = data; this.c = c; this.native = native;
    const n = data.bones.length;
    this.n = n;
    this.names = data.bones;
    this.parent = data.parent;
    this.tb = this.names.map(k => c.bones[MAP[k]]);
    this.ok = this.tb.every(Boolean);
    if (!this.ok) { console.warn('retarget: missing bones', this.names.filter((k, i) => !this.tb[i])); return; }

    const rootQ = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
    // ---- source rest (character frame)
    this.sRestW = []; const sPos = [];
    this.names.forEach((k, i) => {
      const p = this.parent[i], q = new THREE.Quaternion().fromArray(data.rest[i]);
      const pq = p < 0 ? rootQ : this.sRestW[p];
      this.sRestW[i] = pq.clone().multiply(q);
      const lp = new THREE.Vector3().fromArray(data.restPos[i]).applyQuaternion(pq);
      sPos[i] = (p < 0 ? new THREE.Vector3() : sPos[p].clone()).add(lp);
    });
    this.sRestInv = this.sRestW.map(q => q.clone().invert());
    this.rootQ = rootQ;
    this.sHipsY = sPos[0].y;

    // ---- target rest (wrap space → character frame)
    const wrap = c.wrap; wrap.updateMatrixWorld(true);
    const saved = this.tb.map(b => b.quaternion.clone()), savedHipsPos = this.tb[0].position.clone();
    this.tb.forEach((b, i) => b.quaternion.copy(restOf(b)));
    wrap.updateMatrixWorld(true);
    const wInv = wrap.matrixWorld.clone().invert();
    const wq = new THREE.Quaternion(); wrap.getWorldQuaternion(wq); const wqInv = wq.clone().invert();
    const ry = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), native);   // char-frame → wrap-space
    this.ry = ry; this.ryInv = ry.clone().invert();
    const tPos = [];
    this.tRestW = this.tb.map((b, i) => {
      const q = new THREE.Quaternion(); b.getWorldQuaternion(q);
      const p = new THREE.Vector3(); b.getWorldPosition(p); tPos[i] = p.applyMatrix4(wInv).applyQuaternion(this.ryInv);
      return this.ryInv.clone().multiply(wqInv).multiply(q);                      // char frame
    });
    // hips parent in wrap space (constant)
    const hp = this.tb[0].parent; hp.updateWorldMatrix(true, false);
    const hpq = new THREE.Quaternion(); hp.getWorldQuaternion(hpq);
    this.hipsParentW = wqInv.clone().multiply(hpq);                                // wrap space
    this.hipsParentWInv = this.hipsParentW.clone().invert();
    this.hipsRestPos = this.tb[0].position.clone();
    this.hipsParentScale = new THREE.Vector3(); hp.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), this.hipsParentScale);
    this.hipsParentScale.divideScalar(wrap.scale.x);                              // scale of the armature itself (wrap scale excluded)
    // hips height in wrap-space units (for scaling the vertical motion)
    this.tHipsY = tPos[0].y - Math.min(...this.tb.map((b, i) => tPos[i].y));
    this.k = this.tHipsY / (this.sHipsY - 0.0);                                    // source hips ≈ sHipsY above the floor
    this.tb.forEach((b, i) => b.quaternion.copy(saved[i])); this.tb[0].position.copy(savedHipsPos);
    wrap.updateMatrixWorld(true);

    // ---- rest-direction correction
    const C = new Array(n);
    this.names.forEach((k, i) => {
      const ch = DIR_CHILD[k];
      if (ch) {
        const j = this.names.indexOf(ch);
        const ds = sPos[j].clone().sub(sPos[i]).normalize(), dt = tPos[j].clone().sub(tPos[i]).normalize();
        C[i] = new THREE.Quaternion().setFromUnitVectors(dt, ds);
      } else C[i] = null;
    });
    this.names.forEach((k, i) => { if (!C[i]) C[i] = this.parent[i] >= 0 && C[this.parent[i]] ? C[this.parent[i]].clone() : new THREE.Quaternion(); });
    this.tRestCorr = this.tRestW.map((q, i) => C[i].clone().multiply(q));
    this.sW = this.names.map(() => new THREE.Quaternion());
    this.tW = this.names.map(() => new THREE.Quaternion());
    this._a = new THREE.Quaternion(); this._b = new THREE.Quaternion(); this._l = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this.twWrap = this.names.map(() => new THREE.Quaternion());
  }

  clip(name) { return this.data.clips[name]; }
  dur(name) { return this.data.clips[name].dur; }

  /** Writes the retargeted pose (blended by `w` over whatever the bones hold now). opts.skip = Set of target bone keys to leave alone. */
  apply(name, time, w = 1, opts = {}) {
    if (!this.ok || w <= 0) return;
    const cl = this.data.clips[name]; if (!cl) return;
    const n = this.n, q = cl.q;
    let fi = time * cl.fps;
    if (opts.loop) fi = ((fi % (cl.n - 1)) + (cl.n - 1)) % (cl.n - 1); else fi = Math.min(Math.max(fi, 0), cl.n - 1);
    const f0 = Math.floor(fi), f1 = Math.min(f0 + 1, cl.n - 1), u = fi - f0;
    const skip = opts.skip, a = this._a, b = this._b;
    for (let i = 0; i < n; i++) {
      const o0 = (f0 * n + i) * 4, o1 = (f1 * n + i) * 4;
      a.set(q[o0], q[o0 + 1], q[o0 + 2], q[o0 + 3]); b.set(q[o1], q[o1 + 1], q[o1 + 2], q[o1 + 3]);
      a.slerp(b, u);
      const p = this.parent[i];
      // source world
      const sw = this.sW[i]; sw.copy(p < 0 ? this.rootQ : this.sW[p]).multiply(a);
      // delta in char frame, applied to corrected target rest
      const tw = this.tW[i];
      tw.copy(sw).multiply(this.sRestInv[i]).multiply(this.tRestCorr[i]);
      // → wrap space, then local
      const twWrap = this._l.copy(this.ry).multiply(tw);
      const parentW = p < 0 ? this.hipsParentW : this.twWrap[p];
      this.twWrap[i].copy(twWrap);
      const bone = this.tb[i];
      if (skip && skip.has(MAP[this.names[i]])) continue;
      const local = a.copy(parentW).invert().multiply(twWrap);
      if (w >= 1) bone.quaternion.copy(local); else bone.quaternion.slerp(local, w);
    }
    // pelvis translation (vertical bob / crouch / lunge), scaled to the target's proportions
    if (opts.hips !== false) {
      const pp = cl.p, o0 = f0 * 3, o1 = f1 * 3, rp = this.data.restPos[0];
      const v = this._v.set(
        (pp[o0] + (pp[o1] - pp[o0]) * u) - rp[0], (pp[o0 + 1] + (pp[o1 + 1] - pp[o0 + 1]) * u) - rp[1], (pp[o0 + 2] + (pp[o1 + 2] - pp[o0 + 2]) * u) - rp[2]);
      v.applyQuaternion(this.rootQ).multiplyScalar(this.k * (opts.hipsScale ?? 1));       // char-frame delta, target scale
      v.applyQuaternion(this.ry);                                                         // wrap space
      v.applyQuaternion(this.hipsParentWInv).divide(this.hipsParentScale);                 // armature-local units
      const hb = this.tb[0];
      this._v2 = this._v2 || new THREE.Vector3();
      this._v2.copy(this.hipsRestPos).add(v);
      if (w >= 1) hb.position.copy(this._v2); else hb.position.lerp(this._v2, w);
    }
    this.tb[0].updateMatrixWorld(true);
  }
}
