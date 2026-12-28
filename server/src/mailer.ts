import type { Config } from './config.ts';
export interface Mail { to: string; subject: string; text: string; /** กันผู้ให้บริการส่งซ้ำเมื่อเราลองใหม่ */ key: string }
/** จุดเสียบผู้ให้บริการอีเมล: เพิ่มเจ้าใหม่ = เขียนฟังก์ชันส่งหนึ่งตัวแล้วเติมใน makeMailer */
export interface Mailer { send(m: Mail): Promise<void> }
async function resend(cfg: Config, m: Mail) {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${cfg.mailKey}`, 'content-type': 'application/json', 'idempotency-key': m.key, 'user-agent': 'game-server/1.0' }, body: JSON.stringify({ from: cfg.mailFrom, to: [m.to], subject: m.subject, text: m.text }) });
  if (!r.ok) throw new Error('mail provider answered ' + r.status);   // ไม่บันทึกเนื้อหาหรือที่อยู่อีเมลลง log
}
/** null = ยังไม่ได้ตั้งค่า: เกมเล่นได้ปกติ แต่ยืนยันอีเมลและกู้รหัสผ่านยังใช้ไม่ได้ */
export function makeMailer(cfg: Config): Mailer | null {
  if (cfg.mailProvider === 'off') return null; if (cfg.mailProvider === 'console') return { send: async m => console.log(`[mail]\n${m.subject}\n${m.text}`) };
  if (!cfg.mailKey || !cfg.mailFrom || !cfg.publicUrl) throw new Error('MAIL_PROVIDER needs MAIL_API_KEY, MAIL_FROM and PUBLIC_URL'); return { send: m => resend(cfg, m) };
}
