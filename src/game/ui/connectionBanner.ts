import type { NetSession } from '../network/netSession.ts';
import { h } from './dom.ts';
import { t } from './i18n.ts';
/** แถบสถานะการเชื่อมต่อ: ออฟไลน์ / กำลังต่อใหม่ / ถูกตัด พร้อมปุ่มที่ทำได้จริงในแต่ละกรณี */
export class ConnectionBanner {
  private el: HTMLElement; constructor(root: HTMLElement) { this.el = h('div', { id: 'conn', role: 'status', hidden: true }); root.append(this.el); }
  private show(kind: string, text: string, ...btns: [string, () => void][]) { this.el.hidden = false; this.el.className = kind; this.el.replaceChildren(h('span', {}, text), ...btns.map(([n, f]) => h('button', { class: 'btn sm', onclick: f }, n))); }
  hide() { this.el.hidden = true; }
  offline(retry: () => Promise<boolean>) { const go = async () => { this.show('wait', t('cn_connecting')); if (!await retry()) { this.show('bad', t('cn_still')); setTimeout(() => this.offline(retry), 2500); } }; this.show('off', t('cn_offline'), [t('cn_retry'), () => void go()]); }
  bind(s: NetSession, playOffline: () => void) {
    const draw = () => { if (s.status === 'online') return this.hide(); if (s.status === 'reconnecting') return this.show('wait', `${t(s.why === 'restart' ? 'cn_restart' : 'cn_lost')}${s.retry.attempt > 1 ? ` (${s.retry.attempt})` : ''}`, [t('cn_retry'), () => void s.retry.now()], ...(s.retry.attempt > 2 ? [[t('cn_playoff'), playOffline] as [string, () => void]] : [])); this.show('bad', t('kick_' + s.why), [t(s.why === 'other_session' ? 'cn_here' : 'cn_reload'), () => location.reload()], [t('cn_playoff'), playOffline]); };
    s.onStatus = draw; draw();
  }
}
