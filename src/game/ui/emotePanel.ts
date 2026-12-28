import { EMOTES, QUICK, type ChatScope } from '../../../shared/protocol/index.ts';
import { Panel, h, type Ui } from './dom.ts';
import { lang, t } from './i18n.ts';
export const quickText = (q: string) => QUICK[q][lang.cur === 'th' ? 0 : 1];
/** อีโมตและประโยคสำเร็จรูป แตะครั้งเดียวส่งแล้วปิด ใช้ได้โดยไม่ต้องพิมพ์ */
export class EmotePanel extends Panel {
  private to: ChatScope = 'zone'; private emote: (e: string) => void; private quick: (to: ChatScope, q: string) => void;
  constructor(ui: Ui, emote: EmotePanel['emote'], quick: EmotePanel['quick']) { super(ui); this.emote = emote; this.quick = quick; }
  title() { return `😊 ${t('emote')}`; }
  body(): Node[] {
    return [h('div', { class: 'emos' }, ...Object.entries(EMOTES).map(([k, v], i) => h('button', { class: 'btn', 'aria-label': `${t('emote')} ${i + 1}`, onclick: () => { this.hide(); this.emote(k); } }, v))), h('h3', {}, t('quick')),
      this.ui.s.online && h('div', { class: 'tabs' }, ...(['zone', 'party', 'guild'] as const).map(k => h('button', { class: 'btn sm' + (this.to === k ? ' on' : ''), onclick: () => { this.to = k; this.render(); } }, t('ch_' + k)))), h('div', { class: 'quicks' }, ...Object.keys(QUICK).map(k => h('button', { class: 'btn', onclick: () => { this.hide(); this.quick(this.to, k); } }, quickText(k))))].filter(n => !!n);
  }
}
