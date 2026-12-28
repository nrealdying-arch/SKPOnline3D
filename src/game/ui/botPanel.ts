import { SKILLS } from '../data/index.ts';
import { Panel, h } from './dom.ts';
import { L, t } from './i18n.ts';
export class BotPanel extends Panel {
  title() { return t('bot'); }
  body() {
    const ch = this.ui.s.me.ch, b = ch.bot, save = () => this.act({ c: 'bot', cfg: structuredClone(b) });
    const slider = (label: string, key: 'radius' | 'hpPct' | 'spPct', min: number, max: number, unit: string) => { const out = h('b', { class: 'num' }, b[key] + unit); return h('div', { class: 'row' }, h('label', { class: 'f' }, label, h('input', { type: 'range', min, max, value: b[key], oninput: (e: Event) => { b[key] = +(e.target as HTMLInputElement).value; out.textContent = b[key] + unit; }, onchange: save })), out); };
    return [slider(t('radius'), 'radius', 6, 45, lang()), slider(t('hp_at'), 'hpPct', 0, 90, '%'), slider(t('sp_at'), 'spPct', 0, 90, '%'), h('h3', {}, t('order')),
      ...b.order.map((slot, i) => { const id = ch.bar[slot], s = id ? SKILLS[id] : undefined; return h('div', { class: 'row' }, h('b', {}, i + 1), h('span', { class: 'ic' }, s?.icon ?? '·'), h('div', { class: 'f' }, s ? L(s.name) : '—'), h('button', { class: 'btn sm', disabled: i === 0, 'aria-label': t('up'), onclick: () => { [b.order[i - 1], b.order[i]] = [b.order[i], b.order[i - 1]]; void save(); } }, '▲'), h('input', { type: 'checkbox', checked: b.useSkill[slot], 'aria-label': s ? L(s.name) : 'skill', onchange: () => { b.useSkill[slot] = !b.useSkill[slot]; void save(); } })); }),
      h('p', { class: 'mut' }, t('bot_tip'))];
  }
}
const lang = () => ' ม.';
