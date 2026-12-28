import { BootError, type BootCode } from '../core/load.ts';
import { t } from './i18n.ts';
const $ = (id: string) => document.getElementById(id)!;
/** หน้าโหลด: ข้อความ แถบ % และหน้าข้อผิดพลาดพร้อมปุ่มลองใหม่ (ใช้ซ้ำได้ตอนการ์ดจอหลุดกลางเกม) */
export const bootScreen = {
  say(msg: string) { $('bootMsg').textContent = msg; },
  bar(k: number) { const p = Math.round(Math.min(1, k) * 100); $('bootBar').style.width = p + '%'; $('bootBox').setAttribute('aria-valuenow', String(p)); $('bootPct').textContent = p + '%'; },
  show() { $('boot').hidden = false; },
  done() { $('boot').hidden = true; },
  fail(e: unknown) {
    const code: BootCode = e instanceof BootError ? e.code : 'crash'; console.error(e); $('boot').hidden = false; $('bootBox').hidden = $('bootPct').hidden = true; this.say(t('bf_' + code)); $('bootWhy').textContent = `${code}: ${String((e as Error)?.message ?? e).slice(0, 160)}`; $('bootWhy').hidden = false;
    const b = $('bootRetry') as HTMLButtonElement; b.hidden = false; b.textContent = t('cn_retry'); b.focus();
  },
};
