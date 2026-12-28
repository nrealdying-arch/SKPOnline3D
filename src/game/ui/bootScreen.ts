import { BootError, type BootCode } from '../core/load.ts';
import { t } from './i18n.ts';
const $ = (id: string) => document.getElementById(id)!;
/** หน้าโหลด: ข้อความ แถบ % และหน้าข้อผิดพลาดพร้อมปุ่มลองใหม่ (ใช้ซ้ำได้ตอนการ์ดจอหลุดกลางเกม) */
export const bootScreen = {
  say(msg: string) { $('bootMsg').textContent = msg; },
  bar(k: number) { const p = Math.round(Math.min(1, k) * 100); $('bootBar').style.width = p + '%'; $('bootBox').setAttribute('aria-valuenow', String(p)); $('bootPct').textContent = p + '%'; },
  ask() { return new Promise<string>(ok => { this.say(t('boot')); const f = $('start') as HTMLFormElement, n = $('nick') as HTMLInputElement; f.hidden = false; $('bootBox').hidden = $('bootPct').hidden = true; n.focus(); f.onsubmit = e => { e.preventDefault(); f.hidden = true; $('bootBox').hidden = false; ok(n.value.trim().slice(0, 14) || 'นักเรียนใหม่'); }; }); },
  done() { $('boot').hidden = true; },
  fail(e: unknown) {
    const code: BootCode = e instanceof BootError ? e.code : 'crash'; console.error(e); $('boot').hidden = false; $('start').hidden = $('bootBox').hidden = $('bootPct').hidden = true; this.say(t('bf_' + code)); $('bootWhy').textContent = `${code}: ${String((e as Error)?.message ?? e).slice(0, 160)}`; $('bootWhy').hidden = false;
    const b = $('bootRetry') as HTMLButtonElement; b.hidden = false; b.textContent = t('cn_retry'); b.focus();
  },
};
