import { autoStats } from '../systems/stats.ts';
import { STAT_KEYS, type StatKey } from '../types.ts';
import { Panel, h } from './dom.ts';
import { fmt, t } from './i18n.ts';
export class StatusWindow extends Panel {
  private add: Partial<Record<StatKey, number>> = {};
  title() { return t('status'); }
  hide() { this.add = {}; super.hide(); }
  body() {
    const { ch, d } = this.ui.s.me, used = STAT_KEYS.reduce((n, k) => n + (this.add[k] ?? 0), 0), left = ch.pts - used;
    const step = (k: StatKey, n: number) => { this.add[k] = Math.max(0, (this.add[k] ?? 0) + n); this.render(); };
    return [
      h('div', { class: 'row' }, h('div', { class: 'f' }, h('b', {}, ch.name), ` · ${t('lv')} ${ch.lv} · Job ${ch.jobLv}`), h('b', {}, `${t('points')}: ${left}`)),
      ...STAT_KEYS.map(k => h('div', { class: 'row' }, h('div', { class: 'f' }, t(k)), h('b', { class: 'num' }, ch.stats[k], this.add[k] ? ` +${this.add[k]}` : ''), h('button', { class: 'btn sm', disabled: !this.add[k], onclick: () => step(k, -1), 'aria-label': `${k} -1` }, '−'), h('button', { class: 'btn sm', disabled: left < 1, onclick: () => step(k, 1), 'aria-label': `${k} +1` }, '+'))),
      h('div', { class: 'acts' }, h('button', { class: 'btn', disabled: ch.pts < 1, onclick: () => { this.add = autoStats(ch); this.render(); } }, t('auto')), h('button', { class: 'btn', disabled: !used, onclick: () => { this.add = {}; this.render(); } }, t('reset')), h('button', { class: 'btn pri', disabled: !used, onclick: async () => { const add = this.add; this.add = {}; await this.act({ c: 'stats', add }); } }, t('confirm'))),
      h('div', { class: 'detail two num' }, ...([['atk', fmt(d.atk)], ['matk', fmt(d.matk)], ['def', fmt(d.def)], ['crit', (d.crit * 100).toFixed(1) + '%'], ['flee', (d.flee * 100).toFixed(1) + '%'], ['aspd', d.aspd.toFixed(2)], ['hp', fmt(d.maxHp)], ['sp', fmt(d.maxSp)], ['o_dropRate', '×' + d.dropRate.toFixed(2)], ['coin_rate', '×' + d.coinRate.toFixed(2)]] as const).map(([k, v]) => h('div', {}, h('span', {}, t(k)), h('b', {}, v)))),
    ];
  }
}
