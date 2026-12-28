import { ITEMS, WORLD } from '../data/index.ts';
import { makeItem, reqLv, sellPrice } from '../systems/inventory.ts';
import type { Item } from '../types.ts';
import { Panel, h } from './dom.ts';
import { L, fmt, t } from './i18n.ts';
import { nameEl, statLines } from './itemView.ts';
export class ShopPanel extends Panel {
  private tab: 'buy' | 'sell' = 'buy';
  title() { return `${L(WORLD.npcs.find(n => n.id === 'shop')!.name)} · 🪙 ${fmt(this.ui.s.me.ch.coin)}`; }
  body() {
    const c = this.ui.s.me.ch, tab = (k: 'buy' | 'sell') => h('button', { class: 'btn' + (this.tab === k ? ' on' : ''), onclick: () => { this.tab = k; this.render(); } }, t(k)), info = (it: Item) => statLines(it).join(' · ') + (reqLv(it) > 1 ? ` · ${t('need_lv')} ${reqLv(it)}` : '');
    const rows = this.tab === 'buy'
      ? WORLD.shop.map(id => { const d = ITEMS[id], b = (q: number) => h('button', { class: 'btn sm', disabled: c.coin < d.price * q, onclick: () => this.act({ c: 'buy', id, qty: q }) }, q > 1 ? `×${q}` : `🪙 ${fmt(d.price)}`); return h('div', { class: 'row' }, h('span', { class: 'ic' }, d.icon), h('div', { class: 'f' }, L(d.name), h('br'), h('small', {}, info(makeItem(id)))), b(1), d.type !== 'equip' && b(10)); })
      : c.inv.map(it => h('div', { class: 'row' }, h('span', { class: 'ic' }, ITEMS[it.id].icon), h('div', { class: 'f' }, nameEl(it), it.tier ? ` T${it.tier}` : '', it.qty > 1 ? ` ×${it.qty}` : '', h('br'), h('small', {}, `🪙 ${fmt(sellPrice(it))}`)), it.lock ? '🔒' : h('button', { class: 'btn sm', onclick: () => this.act({ c: 'sell', uid: it.uid, qty: 1 }) }, t('sell')), it.qty > 1 && !it.lock && h('button', { class: 'btn sm', onclick: () => this.act({ c: 'sell', uid: it.uid, qty: it.qty }) }, t('sellAll'))));
    return [h('div', { class: 'tabs' }, tab('buy'), tab('sell')), ...(rows.length ? rows : [h('p', { class: 'mut' }, t('empty'))])];
  }
}
