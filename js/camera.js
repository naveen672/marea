// Camera rig. Everything that follows the car runs through critically damped springs, so speed never jumps: turns ease in
// and ease out. Impacts come in as "trauma" that drives smooth noise, and changes of view blend instead of cutting.
import * as THREE from 'three';
import { groundH, near, surface } from './city.js';
const V3 = THREE.Vector3, { clamp, lerp, smoothstep } = THREE.MathUtils, ang = (a) => Math.atan2(Math.sin(a), Math.cos(a)), damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const ease = (u) => u * u * u * (u * (u * 6 - 15) + 10), sine = (u) => .5 - .5 * Math.cos(Math.PI * clamp(u, 0, 1));
export class Spring { // critically damped, exact for any step length
  constructor(w = 8, x = 0) { this.w = w; this.x = x; this.v = 0; }
  set(x) { this.x = x; this.v = 0; return x; }
  to(t, dt, w = this.w) { const d = this.x - t, e = Math.exp(-w * dt), k = (this.v + w * d) * dt; this.v = (this.v - w * k) * e; return this.x = t + (d + k) * e; }
}
export class AngSpring extends Spring { to(t, dt, w) { return super.to(this.x + ang(t - this.x), dt, w); } }
class Bounce { // underdamped, for knocks and landings
  constructor(w, z) { this.w = w; this.z = z; this.x = this.v = 0; }
  step(dt) { const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (-this.w * this.w * this.x - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; }
}
const grad = (i) => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
export const noise = (t, seed) => { const x = t + seed * 71.7, i = Math.floor(x), f = x - i, u = ease(f); return lerp(grad(i) * f, grad(i + 1) * (f - 1), u) * 2; };
const nb = [], tv2 = new V3();
export function block(o, d, L) { // distance along a ray to the first building
  let best = L; near(o.x + d.x * L / 2, o.z + d.z * L / 2, L / 2 + 1, nb);
  for (const b of nb) { if (b.t) continue; let t0 = 0, t1 = best; for (const [s, e, lo, hi] of [[o.x, d.x, b.x0 - .25, b.x1 + .25], [o.y, d.y, b.y0, b.top + .2], [o.z, d.z, b.z0 - .25, b.z1 + .25]]) { if (Math.abs(e) < 1e-6) { if (s < lo || s > hi) { t0 = 1e9; break; } } else { let a = (lo - s) / e, c = (hi - s) / e; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); } } if (t0 < t1 && t0 > .01) best = Math.min(best, t0); }
  return best;
}
// ---------------------------------------------------------------- film shots, written as poses around a moving car
// k: { x, y, z, yaw, hw, hl, ht, speed }, s: shot { side, seed, w: fixed world point }, u: 0..1 through the shot
const L = (o, k, l, up, f) => { const sn = Math.sin(k.yaw), cs = Math.cos(k.yaw); return o.set(k.x + cs * l + sn * f, k.y + up, k.z - sn * l + cs * f); };
export const SHOTS = {
  track: { name: 'Roadside', T: 3.6, dof: 1, min: 7, pose(p, t, k, s) { p.copy(s.w); L(t, k, 0, .72, .3); const d = p.distanceTo(t); return clamp(2 * Math.atan(2.5 * k.f / d) * 57.3, 9, 50); } },
  side: { name: 'Side tracking', T: 3.8, dof: .55, pose(p, t, k, s, u) { const e = sine(u); L(p, k, s.side * (k.hw + 3.3 * Math.pow(k.f, 1.9) * k.hl / 2.3), lerp(.55, .85, e), lerp(-2.6, 2.5, e)); L(t, k, 0, .62, lerp(-.5, .5, e)); return k.f > 1 ? 47 : 42; } },
  wheel: { name: 'Wheel', T: 2.8, dof: 1.25, rigid: 1, pose(p, t, k, s, u) { const e = sine(u); L(p, k, s.side * (k.hw + .95), lerp(.44, .58, e), -k.hl * lerp(1.40, 1.06, e)); L(t, k, s.side * k.hw * (k.f > 1 ? .3 : .8), .48, k.hl * (k.f > 1 ? .15 : .5)); return 50; } },
  nose: { name: 'Front low', T: 3.4, dof: .8, pose(p, t, k, s, u) { const e = sine(u); L(p, k, s.side * lerp(1.9, -.9, e), lerp(.42, .6, e), k.hl + lerp(5.4, 3.7, e) * k.f); L(t, k, 0, .62, k.hl * .3); return 38; } },
  tail: { name: 'Rear low', T: 3.2, dof: .5, pose(p, t, k, s, u) { const e = sine(u); L(p, k, s.side * lerp(1.5, .5, e), lerp(.40, .62, e), -k.hl - lerp(2.4, 3.6, e) * k.f); L(t, k, 0, .82, 5); return 50; } },
  orbit: { name: 'Orbit', T: 4.6, dof: .55, pose(p, t, k, s, u) { const a = s.side * (2.5 - u * 2.2), r = lerp(7.6, 6.3, sine(u)) * k.f * k.hl / 2.3; L(p, k, Math.sin(a) * r, lerp(1.0, 1.9, sine(u)), Math.cos(a) * r); L(t, k, 0, .62, 0); return 40; } },
  crane: { name: 'Crane', T: 4.4, dof: .15, pose(p, t, k, s, u) { const e = sine(u); L(p, k, s.side * lerp(1.2, 3.5, e), lerp(.7, 8.5, e), -lerp(6, 12, e)); L(t, k, 0, lerp(.8, .4, e), lerp(1, 7, e)); return lerp(46, 52, e); } },
  drone: { name: 'Drone', T: 4.6, dof: .1, pose(p, t, k, s, u) { const e = sine(u), a = Math.PI + s.side * lerp(.75, .15, e), r = lerp(19, 13, e); L(p, k, Math.sin(a) * r, lerp(11, 6.5, e), Math.cos(a) * r); L(t, k, 0, .5, 3.5); return 42; } },
  sky: { name: 'Helicopter', T: 3.8, dof: 0, pose(p, t, k, s, u) { const a = Math.PI + s.side * lerp(.9, .55, u); L(p, k, Math.sin(a) * 46, 40, Math.cos(a) * 46); L(t, k, 0, .5, 1); return lerp(13, 11, u); } },
};
SHOTS.air = { name: 'Low and wide', T: 4.6, dof: .1, pose(p, t, k, s) { p.copy(s.w); t.set(k.x, lerp(1.4, k.y + .7, .60), k.z); const d = p.distanceTo(t); return clamp(2 * Math.atan((2.4 + Math.max(0, k.y) * .62) / d) * 57.3, 16, 62); } };
const ORDER = ['side', 'track', 'nose', 'drone', 'wheel', 'track', 'orbit', 'tail', 'track', 'crane', 'sky'];
export class Rig {
  constructor(G) {
    this.G = G; this.head = new AngSpring(6); this.high = new Spring(11); this.look = new Spring(3.2); this.lean = new Spring(4); this.lens = new Spring(4.6, 58); this.pull = new Spring(5); this.slope = new Spring(3.4); this.side = new Spring(5); this.al = new Spring(9); this.gy = new AngSpring(6.5); this.gh = new Spring(9); this.oy = new Spring(30); this.op = new Spring(30); this.zoom = new Spring(8, 1); this.nod = new Spring(9); this.tilt = new Spring(9);
    this.kx = new Bounce(15, .32); this.ky = new Bounce(13, .30); this.kz = new Bounce(15, .32); this.kp = new Bounce(12, .34); this.wx = new Spring(16); this.wy = new Spring(12); this.wz = new Spring(16);
    this.tr = 0; this.t = 0; this.pos = new V3(); this.tgt = new V3(); this.roll = 0; this.fov = 58; this.near = .18; this.len = 5; this.b = 1; this.bT = 1; this.la = new V3(); this.f = { o: new V3(), l: new V3(), roll: 0, fov: 58 }; this.lp = new V3(); this.lt = new V3(); this.pv = 0; this.dof = 0; this.rise = 0; this.shotN = 0; this.cur = null; this.force = 0; this.rv = 0; this.cutNow = true; this.anchor = new V3();
  }
  trauma(k) { this.tr = Math.min(1, Math.max(this.tr, k)); }
  kick(x, y, z) { this.kx.v += x; this.ky.v += y; this.kz.v += z; }
  cut() { this.cutNow = true; this.b = 1; }
  // Leave the current view and glide to whatever the next mode asks for.
  // arc > 0 goes straight there but over the roof (bonnet view); otherwise it swings around the subject.
  blend(T = .8, arc = 0, turn = 0) { this.fresh = true; this.turn = turn; this.f.roll = this.lr || 0; this.f.fov = this.lf || 58; this.b = 0; this.bT = T; this.arc = arc; this.fsub = this.lsub; }
  from(o, l, fov, T) { this.f.o.copy(o); this.f.l.copy(l); this.f.fov = fov; this.f.roll = 0; this.b = 0; this.bT = T; this.arc = this.turn = 0; this.fresh = false; }
  orbit(dt, moving) { const o = this.G.orb; if (this.G.mouse.t > 1.5 && moving) { this.rc = Math.min(1, (this.rc || 0) + dt * .9); const k = 3 * this.rc; o.yaw = damp(ang(o.yaw), 0, k, dt); o.pit = damp(o.pit, 0, k, dt); } else this.rc = 0; if (Math.abs(o.yaw - this.oy.x) > Math.PI) this.oy.x += Math.round((o.yaw - this.oy.x) / (2 * Math.PI)) * 2 * Math.PI; this.oy.to(o.yaw, dt); this.op.to(o.pit, dt); }
  sense(c, dt) { // what the driver would feel
    const v = c.veh, a = dt > 1e-4 ? (v.long - this.pv) / dt : 0; this.pv = v.long; this.al.to(clamp(a, -14, 14), dt); const lat = v.o[1] * v.speed; this.side.to(clamp(lat, -14, 14), dt); this.high.to(c.y, dt, v.air > .05 ? 14 : 11); if (Math.abs(this.high.x - c.y) > 1.1) this.high.x = c.y + Math.sign(this.high.x - c.y) * 1.1;
    this.slope.to(v.air > .15 ? 0 : Math.asin(clamp(v.R[7], -.6, .6)), dt); this.gy.to(c.yaw, dt); this.gh.to(c.y, dt);
  }
  snapTo(c) { const v = c.veh; this.pv = v.long; this.al.set(0); this.side.set(0); this.high.set(c.y); this.gh.set(c.y); this.slope.set(0); this.gy.set(c.yaw); this.head.set(c.yaw); this.look.set(0); this.lean.set(0); this.pull.set(0); this.rv = 0; this.nod.set(0); this.tilt.set(0); this.G.orb.yaw = this.G.orb.pit = 0; this.oy.set(0); this.op.set(0); this.len = 99; }
  // When the city is throwing the car about, step well back, get above the water and look for the clearest side.
  wide(c, dt, top) {
    const v = c.veh, W = this.wd || (this.wd = { y: new AngSpring(2.2), h: new Spring(2.6), t: 0, p: new V3() }), p = this.pos, t = this.tgt; if (!this.wOn) { this.wOn = true; if (this.west > 0) { W.y.set(W.a = -1.45); W.h.set(c.y + 2.4); W.d = 13; this.len = 11.5; W.t = W.low = this.west; this.west = 0; this.cutNow = true; this.b = 1; } else { W.y.set(Math.atan2(p.x - c.x, p.z - c.z)); W.h.set(p.y); W.t = 0; } W.p.set(c.x, c.y, c.z); }
    if (this.G.chaos.held > 0 && this.axis) { // inside the tornado: stand in the street and watch the car circle the funnel
      const T = this.axis; if (!W.ax) { W.ax = 1; let a0 = Math.atan2(p.x - T.x, p.z - T.z), best = -1; tv2.set(T.x, 9, T.z); W.a = a0; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832, d = block(tv2, tv.set(Math.sin(a), 0, Math.cos(a)), 40), s = d - Math.abs(ang(a - a0)) * 5; if (s > best) { best = s; W.a = a; W.d = d; } } W.y.set(W.a); this.len = Math.max(12, W.d - 2); W.h.set(5); W.p.set(c.x, c.y, c.z); this.cutNow = true; this.b = 1; }
      W.p.lerp(tv.set(c.x, c.y, c.z), 1 - Math.exp(-12 * dt)); W.c = W.c || new V3(); W.c.set(T.x, 0, T.z); const r = this.len, a = W.a + Math.sin(this.t * .25) * .05; p.set(T.x + Math.sin(a) * r, W.h.to(3 + W.p.y * .22, dt), T.z + Math.cos(a) * r); t.set(lerp(T.x, W.p.x, .95), W.p.y + .5, lerp(T.z, W.p.z, .95)); this.roll = this.lean.to(0, dt); { const f = clamp(Math.atan(10 / Math.max(6, p.distanceTo(t))) * 114.6, 30, 66); this.fov = this.cutNow ? this.lens.set(f) : this.lens.to(f, dt); } this.near = .3; this.yaw = Math.atan2(t.x - p.x, t.z - p.z); this.dof = 0; this.head.set(this.yaw); return; }
    W.ax = 0; W.t -= dt; if (W.t <= 0) { W.t = .45; let best = -1; tv2.set(c.x, c.y + 5, c.z); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832, d = block(tv2, tv.set(Math.sin(a) * .93, .36, Math.cos(a) * .93), 17), s = d - Math.abs(ang(a - W.y.x)) * 1.5 - (Math.sin(a) > .3 ? 2.5 : 0); if (s > best) { best = s; W.a = a; W.d = d; } } }
    W.p.lerp(tv.set(c.x, c.y, c.z), 1 - Math.exp(-6 * dt)); const a = W.y.to(W.a, dt), r = this.len = damp(this.len, Math.min(W.low > 0 ? 12 : 15, Math.max(4, W.d - 1)), 2.4, dt); p.set(W.p.x + Math.sin(a) * r, 0, W.p.z + Math.cos(a) * r); W.low = Math.max(0, (W.low || 0) - dt); const crest = top.crest?.(p.x) || -9; p.y = W.h.to(W.low > 0 ? W.p.y * .42 + 2 : Math.max(W.p.y + 6.5, top(p.x, p.z) + 4.5, crest, groundH(p.x, p.z) + 2), dt, W.low > 0 ? 4 : 3.4); t.set(W.p.x, W.p.y + 1, W.p.z); { const d = tv.copy(p).sub(t), l = d.length(); d.divideScalar(l); const h = block(t, d, l) - .5; if (h < l - .5) p.copy(t).addScaledVector(d, Math.max(2.5, h)); } this.roll = this.lean.to(0, dt); this.fov = this.lens.to(64, dt); this.near = .3; this.yaw = Math.atan2(t.x - p.x, t.z - p.z); this.dof = 0; this.head.set(this.yaw);
  }
  chase(c, dt, far, back) {
    const G = this.G, v = c.veh, sp = v.speed, drift = smoothstep(Math.abs(v.beta), .12, .6), yr = Math.abs(v.o[1]);
    const go = sp > 4 && v.long > 0 ? Math.atan2(v.v[0], v.v[2]) : c.yaw; this.rv = v.rev && v.long < -3.2 ? this.rv + dt : v.long > .8 ? 0 : this.rv; const turned = this.rv > 1.1; if (turned !== this.was) { this.was = turned; this.slow = 1.2; } this.slow = Math.max(0, (this.slow || 0) - dt);
    const want = c.yaw + ang(go - c.yaw) * (.40 + .22 * drift) + (turned ? Math.PI : 0); if (this.cutNow) this.head.set(want); this.head.to(want, dt, this.slow ? 4.2 : 5.4 + sp * .045 + yr * 1.5);
    const y = this.head.x + this.oy.x + (back ? Math.PI : 0), zk = this.zoom.to(G.zoomK || 1, dt), port = this.aspect < 1 ? 1.12 : 1;
    const kk = Math.pow(v.K || 1, .92), D = (c.hl * 1.02 + 2.6 * kk + (v.fk || 0) * 1.5 + this.pull.to(clamp(this.al.x * .055, -.55, .75) + v.boost * .75, dt) + sp * .011) * (far ? 1.45 : 1) * zk * port, hgt = (c.ht * (v.K > 1 ? .78 : .62) + .72 * kk) * (far ? 1.5 : 1);
    const pit = clamp(.075 + this.op.x + (far ? .08 : 0) - this.slope.x * .45 + (v.air > .2 ? .05 : 0), -.18, 1.2), dx = -Math.sin(y) * Math.cos(pit), dy = Math.sin(pit), dz = -Math.cos(y) * Math.cos(pit);
    const p = this.pos, t = this.tgt; t.set(c.x, this.high.x + hgt, c.z);
    // feelers on both sides pull the camera in before a wall reaches it, so it never pops
    const hard = Math.max(1.5, block(t, tv.set(dx, dy, dz), D + .4) - .35); let soft = hard; if (kk < 1.5) for (const a of [.24, -.24, .5, -.5]) { const cs = Math.cos(a), sn = Math.sin(a); tv.set(dx * cs + dz * sn, dy, dz * cs - dx * sn); soft = Math.min(soft, Math.max(1.8, block(t, tv, D + .4) - .35 + Math.abs(a) * 6)); }
    soft = Math.min(soft, D); this.len = this.cutNow ? Math.min(hard, soft) : Math.min(damp(this.len, soft, soft < this.len ? 9 : 2.4, dt), hard);
    p.set(t.x + dx * this.len, t.y + dy * this.len, t.z + dz * this.len); p.y = Math.max(p.y, groundH(p.x, p.z) + .35);
    const lk = back ? 0 : this.look.to(clamp(this.side.x * .11, -1.25, 1.25) * (1 - drift * .5), dt), cs = Math.cos(y), sn = Math.sin(y); t.x += -dx * 4 + cs * lk; t.y += -dy * 4 - .12; t.z += -dz * 4 - sn * lk;
    this.roll = this.lean.to(clamp(-this.side.x * .0042, -.05, .05) * (back ? -1 : 1), dt); this.fov = this.lens.to(55 + 19 * Math.pow(clamp((sp - 5) / 72, 0, 1), .85) + v.boost * 8 + clamp(this.al.x, -10, 0) * .22, dt); this.near = .18; this.yaw = Math.atan2(t.x - p.x, t.z - p.z); this.dof = 0;
  }
  bonnet(c, dt, back) {
    const v = c.veh, R = v.R, up = Math.max(.98, c.ht * .80), z = c.hl * .22, p = this.pos, t = this.tgt, nod = this.nod.to(clamp(this.al.x * .0022, -.03, .03), dt), side = this.tilt.to(clamp(this.side.x * .006, -.07, .07), dt);
    p.set(v.p[0] + R[3] * (up - v.cg) + R[6] * z + R[0] * -side, v.p[1] + R[4] * (up - v.cg) + R[7] * z, v.p[2] + R[5] * (up - v.cg) + R[8] * z + R[2] * -side); const y = this.oy.x + (back ? Math.PI : 0) + this.look.to(clamp(this.side.x * .010, -.12, .12), dt);
    const fx = R[6] * Math.cos(y) + R[0] * Math.sin(y), fz = R[8] * Math.cos(y) + R[2] * Math.sin(y); t.set(p.x + fx * 10, p.y + R[7] * 7 - .7 - this.op.x * 5 + nod * 10, p.z + fz * 10); this.roll = Math.asin(clamp(R[1], -.6, .6)) * -.55; this.fov = this.lens.to(68 + v.speed * .16 + v.boost * 6, dt); this.near = .18; this.yaw = c.yaw; this.dof = 0;
  }
  foot(W, dt, back) {
    const G = this.G, o = G.orb; o.abs = (o.abs ?? W.yaw) + o.yaw; o.yaw = 0; if (G.mouse.t > 2.2 && W.v > 1.5) o.abs += ang(W.yaw - o.abs) * (1 - Math.exp(-dt * .9)); if (Math.abs(o.abs - this.oy.x) > Math.PI) this.oy.x += Math.round((o.abs - this.oy.x) / (2 * Math.PI)) * 2 * Math.PI;
    if (this.cutNow) { this.wx.set(W.x); this.wy.set(W.y); this.wz.set(W.z); this.oy.set(o.abs); this.len = 99; } this.wx.to(W.x, dt); this.wy.to(W.y, dt); this.wz.to(W.z, dt); const y = this.oy.to(o.abs, dt) + (back ? Math.PI : 0); this.op.to(o.pit, dt); G.camYaw = y;
    const pit = clamp(.16 + this.op.x, -.35, 1.2), D = 3.9 * this.zoom.to(G.zoomK || 1, dt), t = this.tgt, p = this.pos, d = tv.set(-Math.sin(y) * Math.cos(pit), Math.sin(pit), -Math.cos(y) * Math.cos(pit)); t.set(this.wx.x - Math.cos(y) * .35, this.wy.x + 1.55, this.wz.x + Math.sin(y) * .35); const h = Math.max(.6, block(t, d, D) - .18); this.len = this.cutNow ? h : Math.min(damp(this.len, h, h < this.len ? 12 : 3, dt), h);
    p.copy(t).addScaledVector(d, this.len); p.y = Math.max(p.y, groundH(p.x, p.z) + .25); this.roll = 0; this.fov = this.lens.to(60 + (W.v > 4 ? 6 : 0), dt); this.near = .1; this.yaw = y; this.dof = 0;
  }
  // ---- film director
  frameOf(c, yaw, y) { const k = this.k || (this.k = {}); k.x = c.x; k.z = c.z; k.y = y; k.yaw = yaw; k.hw = c.hw; k.hl = c.hl; k.ht = c.ht; k.speed = c.veh ? c.veh.speed : 0; k.f = this.wf || 1; return k; }
  clear(k, s, u) { const S = SHOTS[s.n]; S.pose(tp, tt, k, s, u); if (tp.y < groundH(tp.x, tp.z) + .22) return false; to.set(k.x, k.y + .8, k.z); tv.copy(tp).sub(to); const d = tv.length(); tv.divideScalar(d); return block(to, tv, d + .4) >= d + .3; }
  // other cars in the way of a shot: 0 clear view, 1 the car is hidden, 2 something is right against the lens
  traffic(p, k, list) {
    let r = 0; const dx = k.x - p.x, dz = k.z - p.z, y1 = k.y + .8; for (const q of list) { if (q.isPlayer) continue; const ex = p.x - q.x, ez = p.z - q.z; if (Math.abs(ex) + Math.abs(ez) > 70) continue; const s = Math.sin(q.yaw), c = Math.cos(q.yaw), a = ex * c - ez * s, b = ex * s + ez * c, da = dx * c - dz * s, db = dx * s + dz * c, top = (q.y || 0) + q.ht;
      if (p.y < top + .7 && Math.hypot(Math.max(0, Math.abs(a) - q.hw), Math.max(0, Math.abs(b) - q.hl)) < 1.5) return 2; let t0 = 0, t1 = 1; for (const [o, d, h] of [[a, da, q.hw], [b, db, q.hl]]) { if (Math.abs(d) < 1e-5) { if (Math.abs(o) > h) t1 = -1; continue; } const u = (-h - o) / d, v = (h - o) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); } if (t0 < t1 && Math.min(lerp(p.y, y1, t0), lerp(p.y, y1, t1)) < top) r = 1; }
    return r;
  }
  place(s, x, z, yaw) { const o = s.n === 'air' ? 19 : 5 + Math.random() * 2.4; let px = x + Math.cos(yaw) * s.side * o, pz = z - Math.sin(yaw) * s.side * o; s.w = new V3(px, groundH(px, pz) + .45 + Math.random() * Math.random() * 1.8, pz); }
  next(c, n) { // choose the next shot that has a clear view
    const k = this.frameOf(c, c.yaw, c.y), sp = k.speed; for (let i = 0; i < 14; i++) { const name = n || ORDER[(this.shotN++) % ORDER.length], S = SHOTS[name], s = { n: name, side: Math.random() < .5 ? -1 : 1, seed: Math.random() * 50, t: 0, T: S.T * (.85 + Math.random() * .3), bad: 0, free: this.force ? 1 : 0 }; if (!n && this.cur && this.cur.n === name) continue; if (!n && S.min && sp < S.min) continue; if (name === 'track' || name === 'air') { const D = clamp(sp * 1.5, 8, 46); this.place(s, c.x + Math.sin(c.yaw) * D, c.z + Math.cos(c.yaw) * D, c.yaw); } if (this.clear(k, s, .05) && (name === 'track' || name === 'air' || this.clear(k, s, .6)) && (SHOTS[name].pose(tp, tt, k, s, .05), !this.traffic(tp, k, this.G.cars.list)) || i === 13) { this.cur = s; break; } }
    this.cutNow = true;
  }
  film(c, dt, real, plan, wide = 1) { this.wf = wide * (c.veh?.K > 1.05 ? Math.pow(c.veh.K, .62) : 1); // plan: a shot chosen ahead of time by the replay editor
    if (plan) { if (this.cur !== plan) { this.cur = plan; this.cutNow = true; } } else { const s = this.cur; if (!s || !s.free && (s.t > s.T || s.bad > .16) || s.free && (s.bad > .5 || s.t >= 99) || this.want) { this.next(c, this.force ? this.force : this.want); this.want = 0; } }
    const s = this.cur, S = SHOTS[s.n]; s.t += plan ? 0 : real; if (this.cutNow) { this.gy.set(c.yaw); this.gh.set(c.y); } const k = this.frameOf(c, S.rigid ? c.yaw : this.gy.x, S.rigid ? c.y : this.gh.x), u = plan ? plan.u : s.free ? .5 - .5 * Math.cos(Math.PI * s.t / s.T) : clamp(s.t / s.T, 0, 1);
    let fov = S.pose(this.pos, this.tgt, k, s, Math.min(u, 1)); if (s.n === 'track' || s.n === 'air') { if (this.cutNow) { this.wx.set(this.tgt.x); this.wy.set(this.tgt.y); this.wz.set(this.tgt.z); } const lead = .045; this.tgt.set(this.wx.to(this.tgt.x + c.veh.v[0] * lead, dt, 26), this.wy.to(this.tgt.y, dt, 14), this.wz.to(this.tgt.z + c.veh.v[2] * lead, dt, 26)); if (this.pos.distanceTo(this.tgt) > (s.n === 'air' ? 90 : 34) && (c.x - this.pos.x) * c.veh.v[0] + (c.z - this.pos.z) * c.veh.v[2] > 0) s.t = 99; }
    this.pos.y = Math.max(this.pos.y, groundH(this.pos.x, this.pos.z) + .24); to.set(c.x, c.y + .8, c.z); tv.copy(this.pos).sub(to); const d = tv.length(); tv.divideScalar(d); const tr = plan ? 0 : this.traffic(this.pos, k, this.G.cars.list); s.bad = block(to, tv, d + .3) < d + .1 || tr === 2 ? s.bad + real : tr ? s.bad + real * .35 : 0;
    this.fov = this.cutNow ? this.lens.set(fov) : this.lens.to(fov, dt, 5); this.roll = 0; this.rise = /crane|drone|sky/.test(s.n) ? 0 : .085; this.near = .12; this.yaw = Math.atan2(this.tgt.x - this.pos.x, this.tgt.z - this.pos.z); this.dof = S.dof; this.focus = d; if (s.n === 'wheel') { L(tt, k, s.side * k.hw, .35, -k.hl * .58); this.focus = this.pos.distanceTo(tt); }
  }
  // ---- final pose: blend, knocks, noise
  commit(cam, dt, real, hand = 1) {
    const p = this.pos, t = this.tgt, a = this.anchor; this.t += real; if (this.fresh) { const q = this.fsub === this.subj ? this.la : a; this.f.o.copy(this.lp).sub(q); this.f.l.copy(this.lt).sub(q); this.fresh = false; } this.la.copy(a); this.lsub = this.subj; let roll = this.roll, fov = this.fov;
    if (this.b < 1) { this.b = Math.min(1, this.b + real / this.bT); const k = ease(this.b), f = this.f; ta.copy(p).sub(a); if (this.arc) { p.copy(f.o).lerp(ta, k).add(a); p.y += Math.sin(k * Math.PI) * 1.15 * this.arc; } else { const l0 = f.o.length(), l1 = ta.length(), h0 = Math.atan2(f.o.x, f.o.z), h1 = Math.atan2(ta.x, ta.z), e0 = Math.asin(clamp(f.o.y / l0, -1, 1)), e1 = Math.asin(clamp(ta.y / l1, -1, 1)), h = h0 + ang(h1 - h0) * k, e = lerp(e0, e1, k), l = lerp(l0, l1, k) + Math.sin(k * Math.PI) * Math.min(l0, l1) * .10; p.set(a.x + Math.sin(h) * Math.cos(e) * l, a.y + Math.sin(e) * l, a.z + Math.cos(h) * Math.cos(e) * l); } p.y = Math.max(p.y, groundH(p.x, p.z) + .3); if (this.turn) { ta.copy(t).sub(p); const y1 = Math.atan2(ta.x, ta.z), e1 = Math.asin(clamp(ta.y / ta.length(), -1, 1)); ta.copy(f.l).sub(f.o); const y0 = Math.atan2(ta.x, ta.z), e0 = Math.asin(clamp(ta.y / ta.length(), -1, 1)), y = y0 + ang(y1 - y0) * k, e = lerp(e0, e1, k); t.set(p.x + Math.sin(y) * Math.cos(e) * 10, p.y + Math.sin(e) * 10, p.z + Math.cos(y) * Math.cos(e) * 10); } else t.sub(a).sub(f.l).multiplyScalar(k).add(f.l).add(a); roll = lerp(f.roll, roll, k); fov = lerp(f.fov, fov, k); }
    this.lp.copy(p); this.lt.copy(t); this.lr = roll; this.lf = fov;
    this.tr = Math.max(0, this.tr - real * 1.25); const q = this.tr * this.tr * hand, T = this.t; p.x += this.kx.step(dt) * hand; p.y += this.ky.step(dt) * hand; p.z += this.kz.step(dt) * hand;
    const fk = clamp(fov / 58, .15, 1.3), G = this.G, sp = G.P.speed, live = G.mode === 'drive' ? 1 : 0, off = live && !G.car.veh?.air && surface(G.P.x, G.P.z) !== 'road' ? clamp(sp / 22, 0, 1) : 0, buzz = live * smoothstep(sp, 30, 78) * .0022 + off * .0042; this.bz = damp(this.bz || 0, buzz, 6, dt);
    const ry = (noise(T * .33, 1) * .0036 + noise(T * 17, 2) * q * .055 + noise(T * 9.5, 3) * this.bz) * fk, rp = (noise(T * .29, 4) * .0030 + noise(T * 19, 5) * q * .05 + noise(T * 11, 6) * this.bz * 1.3) * fk, rr = noise(T * .21, 7) * .0022 + noise(T * 13, 8) * q * .05;
    const port = this.aspect < 1 ? Math.pow(1 / this.aspect, .52) : 1; if (port > 1) fov = Math.min(104, Math.atan(Math.tan(fov * Math.PI / 360) * port) * 360 / Math.PI); if (Math.abs(cam.fov - fov) > .005 || cam.near !== this.near) { cam.fov = fov; cam.near = this.near; cam.updateProjectionMatrix(); }
    cam.position.copy(p); cam.up.set(0, 1, 0); cam.lookAt(t); cam.rotateY(ry); cam.rotateX(rp + (port > 1 ? this.rise * cam.fov * Math.PI / 180 : 0)); cam.rotateZ(rr + roll); const was = this.cutNow; this.cutNow = false; this.lrise = this.rise; this.rise = 0; return was;
  }
}
const tv = new V3(), tp = new V3(), tt = new V3(), to = new V3(), ta = new V3();
