import { ITEMS, WORLD } from '../data/index.ts';
import { sellPrice } from '../systems/inventory.ts';
import { UP_MAX, upgradeCost } from '../systems/simulation.ts';
import { Panel, h } from './dom.ts';
import { L, fmt, t } from './i18n.ts';
import { itemName, statLines } from './itemView.ts';
export class ShopPanel extends Panel {
  private tab: 'buy' | 'sell' = 'buy';
  title() { return `${L(WORLD.npcs[0].name)} · 🪙 ${fmt(this.ui.s.me.ch.coin)}`; }
  body() {
    const c = this.ui.s.me.ch, tab = (k: 'buy' | 'sell') => h('button', { class: 'btn' + (this.tab === k ? ' on' : ''), onclick: () => { this.tab = k; this.render(); } }, t(k));
    const rows = this.tab === 'buy'
      ? WORLD.shop.map(id => { const d = ITEMS[id], b = (q: number) => h('button', { class: 'btn sm', disabled: c.coin < d.price * q, onclick: () => this.act({ c: 'buy', id, qty: q }) }, q > 1 ? `×${q}` : `🪙 ${fmt(d.price)}`); return h('div', { class: 'row' }, h('span', { class: 'ic' }, d.icon), h('div', { class: 'f' }, L(d.name), h('br'), h('small', {}, statLines({ uid: '', id, qty: 1 }).join(' · '), d.lv && d.lv > 1 ? ` · ${t('need_lv')} ${d.lv}` : '')), b(1), d.type === 'use' && b(10)); })
      : c.inv.map(it => h('div', { class: 'row' }, h('span', { class: 'ic' }, ITEMS[it.id].icon), h('div', { class: 'f' }, itemName(it), it.qty > 1 ? ` ×${it.qty}` : '', h('br'), h('small', {}, `🪙 ${sellPrice(it)}`)), h('button', { class: 'btn sm', onclick: () => this.act({ c: 'sell', uid: it.uid, qty: 1 }) }, t('sell')), it.qty > 1 && h('button', { class: 'btn sm', onclick: () => this.act({ c: 'sell', uid: it.uid, qty: it.qty }) }, t('sellAll'))));
    return [h('div', { class: 'tabs' }, tab('buy'), tab('sell')), ...(rows.length ? rows : [h('p', { class: 'mut' }, t('empty'))])];
  }
}
export class SmithPanel extends Panel {
  title() { return L(WORLD.npcs[1].name); }
  body() {
    const c = this.ui.s.me.ch, w = c.equip.weapon; if (!w) return [h('p', {}, t('e_no_weapon'))]; const up = w.up ?? 0, cost = upgradeCost(up);
    return [h('div', { class: 'detail' }, h('h4', {}, ITEMS[w.id].icon + ' ', itemName(w)), h('div', {}, statLines(w).join(' · ')), up < UP_MAX && h('div', { class: 'mut' }, `→ ${statLines({ ...w, up: up + 1 }).join(' · ')}`)), h('div', { class: 'acts' }, h('button', { class: 'btn pri', disabled: up >= UP_MAX || c.coin < cost, onclick: () => this.act({ c: 'upgrade' }) }, up >= UP_MAX ? t('e_max') : `${t('upgrade')} · 🪙 ${fmt(cost)}`), h('span', { class: 'mut', style: 'align-self:center' }, `🪙 ${fmt(c.coin)}`))];
  }
}
