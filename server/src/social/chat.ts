import { CHAT_MAX, clean, maskProfanity } from '../../../shared/protocol/chat.ts';
import type { ChatLine, ChatScope } from '../../../shared/protocol/messages.ts';
import { Bucket } from '../antiCheat.ts';
/** จำกัดความถี่ + กันพิมพ์ซ้ำ + ปิดเสียงชั่วคราวเมื่อสแปมต่อเนื่อง (ปิดเฉพาะแชท ไม่กระทบการเล่น) */
export class ChatGate {
  private any: Bucket; private emo: Bucket; private world: Bucket; private lastText = ''; private lastAt = 0; private bad = 0; private muted = 0;
  constructor(now: number) { this.any = new Bucket(5, 0.8, now); this.emo = new Bucket(3, 0.4, now); this.world = new Bucket(2, 0.15, now); }
  emote(now: number) { return now >= this.muted && this.emo.take(now); }
  check(scope: ChatScope, raw: string, now: number): { ok: true; m: string } | { ok: false; err: string } {
    if (now < this.muted) return { ok: false, err: 'chat_muted' }; const m = maskProfanity(clean(raw, CHAT_MAX)); if (!m) return { ok: false, err: 'bad_input' };
    const dup = m === this.lastText && now - this.lastAt < 8000; if (dup || !this.any.take(now) || (scope === 'global' && !this.world.take(now))) { if (++this.bad >= 6) { this.bad = 0; this.muted = now + 30_000; return { ok: false, err: 'chat_muted' }; } return { ok: false, err: 'chat_slow' }; }
    this.bad = Math.max(0, this.bad - 1); this.lastText = m; this.lastAt = now; return { ok: true, m };
  }
}
export const line = (scope: ChatLine['scope'], m: string, from?: { id: string; name: string }, q?: string): ChatLine => ({ scope, m, at: Date.now(), ...(q ? { q } : {}), ...(from ? { from: from.name, id: from.id } : {}) });
