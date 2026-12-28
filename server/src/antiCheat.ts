/** งบเวลาเดิน: รวมเวลาที่ไคลเอนต์อ้างต้องไม่เกินเวลาจริง + ส่วนเผื่อแลค ตำแหน่งจึงขยับได้ไม่เกิน maxSpeed × เวลาจริง + ส่วนเผื่อ */
export class MoveBudget {
  private left = 400; private last: number; private over = 0; private from: number; static CAP = 1500; static SLACK = 1.03; static WINDOW = 10_000; static LIMIT = 3000;
  constructor(now: number) { this.last = this.from = now; }
  /** คืน false = เกินงบ ไม่ขยับตัวละคร */
  spend(dt: number, now: number): boolean { this.left = Math.min(MoveBudget.CAP, this.left + (now - this.last) * MoveBudget.SLACK); this.last = now; if (this.left < dt) { this.over += dt; return false; } this.left -= dt; return true; }
  /** true เมื่อเร่งต่อเนื่องเกินกว่าที่แลคจะอธิบายได้ */
  suspicious(now: number): boolean { if (now - this.from < MoveBudget.WINDOW && this.over <= MoveBudget.LIMIT) return false; const bad = this.over > MoveBudget.LIMIT; this.over = 0; this.from = now; return bad; }
}
/** token bucket */
export class Bucket {
  private n: number; private last: number; private cap: number; private rate: number;
  constructor(cap: number, perSec: number, now: number) { this.cap = this.n = cap; this.rate = perSec; this.last = now; }
  take(now: number, k = 1) { this.n = Math.min(this.cap, this.n + (now - this.last) / 1000 * this.rate); this.last = now; if (this.n < k) return false; this.n -= k; return true; }
}
/** แต้มความผิด ลดลงเองนาทีละ 1 ครบ 10 จึงตัดออก (แลคหรือพลาดครั้งเดียวไม่โดน) */
export class Strikes {
  n = 0; private last: number; static MAX = 10;
  constructor(now: number) { this.last = now; }
  add(k: number, now: number) { this.n = Math.max(0, this.n - (now - this.last) / 60_000) + k; this.last = now; return this.n >= Strikes.MAX; }
}
