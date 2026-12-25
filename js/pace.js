// Frame pacing. Raw frame intervals jitter by a millisecond or two even when every frame arrives on time, and moving
// the world by a jittery step is what the eye reads as stutter. So: find the display's refresh period, snap each step to
// a whole number of refreshes, and pay back the tiny rounding error slowly.
const RATES = [1 / 240, 1 / 165, 1 / 144, 1 / 120, 1 / 100, 1 / 90, 1 / 85, 1 / 75, 1 / 72, 1 / 60, 1 / 50, 1 / 48, 1 / 30];
export class Pacer {
  constructor() { this.h = new Float32Array(48); this.n = 0; this.p = 1 / 60; this.err = 0; this.lock = 1; this.acc = 0; this.win = 0; this.miss = 0; this.late = 0; this.s = new Float32Array(48); }
  tick(raw, must) { // returns the step for this frame, or 0 when this refresh should be skipped, which never happens if it must be drawn
    if (raw > .25) { this.err = 0; this.acc = 0; return this.p * this.lock; } // came back from a pause
    this.h[this.n++ % 48] = raw; const hz = window.MAREA_HZ; // the Mac app knows the display's rate, and its engine draws at the whole fraction nearest 60
    if (hz) this.p = Math.max(1, Math.round(hz / 60)) / hz; else if (this.n % 24 === 0 && this.n >= 48) { this.s.set(this.h); this.s.sort(); const q = this.s[14]; let b = RATES[0]; for (const r of RATES) if (Math.abs(r - q) < Math.abs(b - q)) b = r; if (Math.abs(b - q) < b * .16) this.p = b; else this.p = q; }
    // A fast display that keeps missing refreshes looks worse than a steady half rate, so lock to every second one.
    if (this.p < 1 / 95) { this.win++; if (raw > this.p * 1.6) this.miss++; if (this.win >= 240) { if (this.lock === 1 && this.miss > 26) this.lock = 2; this.win = this.miss = 0; } } else if (this.p > 1 / 70) this.lock = 1;
    this.acc += raw; const want = this.p * this.lock; if (!must && this.lock > 1 && this.acc < want - this.p * .4) return 0;
    const t = this.acc; if (!must && t + this.err < -want) return 0; /* refreshes are coming faster than expected: wait, so the game never runs ahead of the clock */ this.acc = 0; const k = Math.max(1, Math.round((t + this.err) / want)); this.late = k > 1 ? 1 : 0; let dt = k * want; this.err += t - dt; /* counting refreshes from the running total, so an early callback after a late one is not taken for a missed frame */ if (Math.abs(this.err) > want * 3) this.err = 0; const fix = Math.max(-.03, Math.min(.03, this.err / want * .08)) * dt; this.err -= fix; dt += fix; return Math.min(dt, .05);
  }
}
