export const CHAT_MAX = 120, NOTICE_MAX = 200, NAME_MAX = 14;
/** อีโมตและประโยคสำเร็จรูป: ส่งเฉพาะรหัสที่อยู่ในรายการ จึงไม่มีข้อความอิสระให้ต้องกรอง */
export const EMOTES: Record<string, string> = { hi: '👋', heart: '❤️', laugh: '😂', cry: '😭', ok: '👍', party: '🎉', wai: '🙏', what: '❓' };
export const QUICK: Record<string, [th: string, en: string]> = {
  hi: ['สวัสดี!', 'Hello!'], thanks: ['ขอบคุณนะ', 'Thank you!'], join: ['ไปล่ามอนด้วยกันไหม', 'Want to hunt together?'], invite: ['ชวนเข้าปาร์ตี้หน่อย', 'Please invite me to a party'], help: ['ช่วยด้วย!', 'Help!'],
  wait: ['รอแป๊บนะ', 'Wait a moment'], follow: ['ตามมาเลย', 'Follow me'], plaza: ['เจอกันที่ลานหน้าเสาธง', 'Meet at the Flagpole Plaza'], good: ['เก่งมาก!', 'Well done!'], bye: ['ไปก่อนนะ แล้วเจอกัน', 'See you later!'],
};
const BAD = ['เหี้ย', 'สัส', 'สัด', 'ควย', 'หี', 'เย็ด', 'มึง', 'กู', 'แม่ง', 'ระยำ', 'fuck', 'shit', 'bitch', 'asshole', 'cunt', 'nigger', 'faggot'];
// คำไทยสั้นบางคำเป็นส่วนหนึ่งของคำสุภาพ (เช่น "สัดส่วน", "กู้", "หีบ") จึงยกเว้นไว้
const OK_AFTER: Record<string, string> = { สัด: '(?!ส่วน)', หี: '(?!บ)', กู: '(?![้่เรลฏ])', มึง: '' };
// อังกฤษจับเฉพาะต้นคำ กันคำอย่าง Scunthorpe
const RE = new RegExp(BAD.map(w => /[a-z]/.test(w) ? `\\b${[...w].join('+[\\W_]{0,2}')}+` : (w === 'กู' || w === 'หี' || w === 'สัด' ? '(?<![\\u0E00-\\u0E7F])' : '') + w + (OK_AFTER[w] ?? '')).join('|'), 'giu');
/** ลบอักขระควบคุม ตัวกลับทิศข้อความ และตัวมองไม่เห็น แล้วยุบช่องว่าง (หน้าเว็บแสดงเป็น text node เสมอ จึงไม่มี HTML) */
export const clean = (s: string, max: number) => [...s.normalize('NFC').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ').replace(/\p{M}{4,}/gu, m => m.slice(0, 3)).replace(/\s+/g, ' ').trim()].slice(0, max).join('');
export const maskProfanity = (s: string) => s.replace(RE, m => '*'.repeat(Math.min(6, m.length)));
export const isProfane = (s: string) => maskProfanity(s) !== s;
export const cleanName = (s: string) => clean(s, NAME_MAX).replace(/[^\p{L}\p{M}\p{N} _.\-]/gu, '').trim();
