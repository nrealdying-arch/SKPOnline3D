import { ITEMS } from '../data/index.ts';
import { INV_MAX } from '../systems/inventory.ts';
import { SLOTS, type Item, type Slot } from '../types.ts';
import { Panel, h } from './dom.ts';
import { fmt, t } from './i18n.ts';
import { cell, itemName, statLines } from './itemView.ts';
export class BagPanel extends Panel {
  private sel: string | null = null;
  title() { return `${t('bag')} ${this.ui.s.me.ch.inv.length}/${INV_MAX} · 🪙 ${fmt(this.ui.s.me.ch.coin)}`; }
  body() {
    const c = this.ui.s.me.ch, pick = (u: string) => () => { this.sel = u; this.render(); }, worn = Object.entries(c.equip).find(([, i]) => i?.uid === this.sel) as [Slot, Item] | undefined, it = worn?.[1] ?? c.inv.find(i => i.uid === this.sel);
    return [
      h('h3', {}, t('equipped')), h('div', { class: 'grid' }, ...SLOTS.map(s => cell(c.equip[s], c.equip[s]?.uid === this.sel && !!this.sel, c.equip[s] ? pick(c.equip[s]!.uid) : () => {}, t(s)))),
      h('h3', {}, t('bag')), c.inv.length ? h('div', { class: 'grid' }, ...c.inv.map(i => cell(i, i.uid === this.sel, pick(i.uid)))) : h('p', { class: 'mut' }, t('empty')),
      ...(it ? [this.detail(it, worn?.[0])] : []),
    ];
  }
  private detail(it: Item, slot?: Slot) {
    const d = ITEMS[it.id], low = (d.lv ?? 1) > this.ui.s.me.ch.lv;
    return h('div', { class: 'detail' }, h('h4', {}, d.icon + ' ', itemName(it)), h('div', {}, statLines(it).join(' · ')), low && h('div', { class: 'mut' }, `${t('need_lv')} ${d.lv}`),
      h('div', { class: 'acts' }, slot && h('button', { class: 'btn', onclick: () => this.act({ c: 'unequip', slot }) }, t('unequip')), !slot && d.type === 'use' && h('button', { class: 'btn pri', onclick: () => this.act({ c: 'use', uid: it.uid }) }, t('use')), !slot && d.type === 'equip' && h('button', { class: 'btn pri', disabled: low, onclick: () => this.act({ c: 'equip', uid: it.uid }) }, t('equip'))));
  }
}
