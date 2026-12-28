import type { NetSession } from '../network/netSession.ts';
import { session } from '../core/store.ts';
import { h } from './dom.ts';
import { t } from './i18n.ts';
/** แถบสถานะการเชื่อมต่อ: ออฟไลน์ / กำลังต่อใหม่ / ถูกตัด พร้อมปุ่มที่ทำได้จริงในแต่ละกรณี */
export class ConnectionBanner {
  private el: HTMLElement; constructor(root: HTMLElement) { this.el = h('div', { id: 'conn', role: 'status', hidden: true }); root.append(this.el); }
  private show(kind: string, text: string, ...btns: [string, () => void][]) { this.el.hidden = false; this.el.className = kind; this.el.replaceChildren(h('span', {}, text), ...btns.map(([n, f]) => h('button', { class: 'btn sm', onclick: f }, n))); }
  hide() { this.el.hidden = true; }
  offline(retry: () => Promise<boolean>) { const go = async () => { this.show('wait', t('cn_connecting')); if (!await retry()) { this.show('bad', t('cn_still')); setTimeout(() => this.offline(retry), 2500); } }; this.show('off', t('cn_offline'), [t('cn_retry'), () => void go()]); }
  solo() { if (session.getItem('skp-solo-ok')) return; this.show('off', t('cn_solo'), [t('cn_ok'), () => { session.setItem('skp-solo-ok', '1'); this.hide(); }]); }
  test() { this.show('off', t('cn_test'), [t('cn_exit'), () => { location.search = ''; }], [t('cn_ok'), () => this.hide()]); }
  otherTab() { this.show('bad', t('cn_tab'), [t('cn_here'), () => location.reload()]); }
  noSave() { this.show('bad', t('cn_nosave'), [t('cn_ok'), () => this.hide()]); }
  bind(s: NetSession, playOffline: () => void) {
    const draw = () => { if (s.status === 'online') return this.hide(); if (s.status === 'reconnecting') return this.show('wait', `${t(s.why === 'restart' ? 'cn_restart' : 'cn_lost')}${s.retry.attempt > 1 ? ` (${s.retry.attempt})` : ''}`, [t('cn_retry'), () => void s.retry.now()], ...(s.retry.attempt > 2 ? [[t('cn_playoff'), playOffline] as [string, () => void]] : [])); this.show('bad', t('kick_' + s.why), [t(s.why === 'other_session' ? 'cn_here' : s.why === 'auth' ? 'au_login' : 'cn_reload'), () => location.reload()], [t('cn_playoff'), playOffline]); };
    s.onStatus = draw; draw();
  }
}
