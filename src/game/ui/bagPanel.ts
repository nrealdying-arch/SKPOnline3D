import { ITEMS } from '../data/index.ts';
import { INV_MAX, canWear } from '../systems/inventory.ts';
import { SLOTS, type Item, type Slot } from '../types.ts';
import { Panel, h } from './dom.ts';
import { fmt, t } from './i18n.ts';
import { cell, detail } from './itemView.ts';
export class BagPanel extends Panel {
  log: () => void = () => {};
  private sel: string | null = null;
  title() { return `${t('bag')} ${this.ui.s.me.ch.inv.length}/${INV_MAX} · 🪙 ${fmt(this.ui.s.me.ch.coin)}`; }
  body() {
    const c = this.ui.s.me.ch, pick = (u: string) => () => { this.sel = u; this.render(); }, worn = Object.entries(c.equip).find(([, i]) => i?.uid === this.sel) as [Slot, Item] | undefined, it = worn?.[1] ?? c.inv.find(i => i.uid === this.sel), slot = worn?.[0], d = it && ITEMS[it.id];
    return [
      h('h3', {}, t('equipped')), h('div', { class: 'grid' }, ...SLOTS.map(s => cell(c.equip[s], !!this.sel && c.equip[s]?.uid === this.sel, c.equip[s] ? pick(c.equip[s]!.uid) : () => {}, t(s)))),
      ...(it && d ? [detail(it, c, h('div', { class: 'acts' }, slot && h('button', { class: 'btn', onclick: () => this.act({ c: 'unequip', slot }) }, t('unequip')), !slot && d.type === 'use' && h('button', { class: 'btn pri', onclick: () => this.act({ c: 'use', uid: it.uid }) }, t('use')), !slot && d.type === 'equip' && h('button', { class: 'btn pri', disabled: !!canWear(c, it), onclick: () => this.act({ c: 'equip', uid: it.uid }) }, t('equip')), h('button', { class: 'btn', onclick: () => this.act({ c: 'lock', uid: it.uid }) }, it.lock ? '🔓 ' + t('unlock') : '🔒 ' + t('lock'))))] : []),
      h('div', { class: 'acts' }, h('button', { class: 'btn sm', id: 'lootLog', onclick: () => this.log() }, `📜 ${t('lootlog')} (L)`)), h('h3', {}, t('bag')), c.inv.length ? h('div', { class: 'grid' }, ...c.inv.map(i => cell(i, i.uid === this.sel, pick(i.uid)))) : h('p', { class: 'mut' }, t('empty')),
    ];
  }
}
