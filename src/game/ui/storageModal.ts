import { INV_MAX, STORE_MAX } from '../systems/inventory.ts';
import { Panel, h } from './dom.ts';
import { t } from './i18n.ts';
import { cell, detail } from './itemView.ts';
export class StorageModal extends Panel {
  wide = true; private sel: string | null = null;
  title() { return `📦 ${t('storage')}`; }
  body() {
    const c = this.ui.s.me.ch, pick = (u: string) => () => { this.sel = u; this.render(); }, inBag = c.inv.find(i => i.uid === this.sel), it = inBag ?? c.storage.find(i => i.uid === this.sel), cmd = inBag ? 'deposit' as const : 'withdraw' as const;
    const col = (name: string, L: typeof c.inv, max: number) => h('div', {}, h('h3', {}, `${name} ${L.length}/${max}`), L.length ? h('div', { class: 'grid' }, ...L.map(i => cell(i, i.uid === this.sel, pick(i.uid)))) : h('p', { class: 'mut' }, t('nothing_here')));
    return [...(it ? [detail(it, c, h('div', { class: 'acts' }, h('button', { class: 'btn pri', onclick: () => this.act({ c: cmd, uid: it.uid, qty: it.qty }) }, t(cmd) + (it.qty > 1 ? ` ×${it.qty}` : '')), it.qty > 1 && h('button', { class: 'btn', onclick: () => this.act({ c: cmd, uid: it.uid, qty: 1 }) }, `${t(cmd)} ×1`)))] : [h('p', { class: 'mut', style: 'margin:0' }, t('store_tip'))]), h('div', { class: 'cols' }, col(t('bag'), c.inv, INV_MAX), col(t('storage'), c.storage, STORE_MAX))];
  }
}
