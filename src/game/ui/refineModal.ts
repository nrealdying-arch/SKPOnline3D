import { ITEMS } from '../data/index.ts';
import { countItem } from '../systems/inventory.ts';
import { findGear, refineInfo } from '../systems/refineSystem.ts';
import { Panel, h } from './dom.ts';
import { L, fmt, t } from './i18n.ts';
import { pityBar } from './lootPanel.ts';
import { cell, detail, need, outcome, statLines } from './itemView.ts';
const pc = (n: number) => (n * 100).toFixed(n * 100 % 1 > 0.05 && n < 0.995 ? 1 : 0) + '%';
export class RefineModal extends Panel {
  private sel: string | null = null; private protect = false; private fx: HTMLElement | null = null; private busy = false; sound: (k: string) => void = () => {};
  title() { return `🔨 ${t('refine')} · 🪙 ${fmt(this.ui.s.me.ch.coin)}`; }
  show() { this.sel = this.ui.s.me.ch.equip.weapon?.uid ?? null; this.fx = null; super.show(); }
  body(): Node[] {
    const { ch, d } = this.ui.s.me, gear = [...Object.values(ch.equip).filter(i => !!i), ...ch.inv.filter(i => ITEMS[i.id].type === 'equip')], f = this.sel ? findGear(ch, this.sel) : null, out: Node[] = [];
    if (this.fx) out.push(this.fx);
    out.push(h('div', { class: 'grid' }, ...gear.map(i => cell(i, i.uid === this.sel, () => { this.sel = i.uid; this.fx = null; this.render(); }))));
    if (!f) return [...out, h('p', { class: 'mut' }, t('pick_gear'))];
    const it = f.it, i = refineInfo(it, d.refine, ch); out.push(detail(it, ch, f.worn && h('div', { class: 'mut' }, `✓ ${t('equipped')}`)));
    if (i.max) return [...out, h('p', {}, t('e_max'))];
    const stones = countItem(ch.inv, 'refine_stone'), tick = countItem(ch.inv, 'protect_ticket'), risk = i.down + i.brk > 0, prot = this.protect && risk && tick > 0, stay = 1 - i.rate - (prot ? 0 : i.down + i.brk);
    out.push(h('div', { class: 'odds' }, h('div', { class: 'big' }, h('small', {}, `+${i.to - 1} → +${i.to} · ${t('success')}`), h('b', {}, pc(i.rate))), h('div', { class: 'obar' }, h('i', { class: 'ok', style: `flex:${i.rate}` }), h('i', { class: 'keep', style: `flex:${stay}` }), !prot && h('i', { class: 'down', style: `flex:${i.down}` }), !prot && h('i', { class: 'brk', style: `flex:${i.brk}` })),
      h('div', { class: 'mut' }, `${t('r_keep')} ${pc(Math.max(0, stay))}`, !prot && i.down > 0 && ` · ${t('r_down')} ${pc(i.down)}`, !prot && i.brk > 0 && h('b', { class: 'no' }, ` · ${t('r_break')} ${pc(i.brk)}`), prot && h('b', { class: 'yes' }, ` · 🎫 ${t('protected')}`)), i.pity.max > 0 && h('div', { class: 'row', id: 'pity', title: t('pity_tip') }, h('span', { class: 'f' }, t('pity')), pityBar(i.pity.n, i.pity.max)), h('div', {}, `→ ${statLines({ ...it, refine: i.to }).join(' · ')}`)),
      need('🪨', L(ITEMS.refine_stone.name), stones, i.stone), need('🪙', 'SKP Coin', ch.coin, i.coin));
    if (risk) out.push(h('label', { class: 'row' }, h('span', { class: 'ic' }, '🎫'), h('span', { class: 'f' }, t('use_ticket'), h('br'), h('small', {}, `${t('have')} ${tick} · ${t('ticket_tip')}`)), h('input', { type: 'checkbox', checked: prot, disabled: !tick, onchange: () => { this.protect = !prot; this.render(); } })));
    const danger = !prot && i.brk > 0; out.push(h('div', { class: 'acts' }, h('button', { class: 'btn ' + (danger ? 'hot' : 'pri'), id: 'doRefine', disabled: this.busy || stones < i.stone || ch.coin < i.coin, onclick: () => this.go(prot) }, danger ? `${t('refine')} (${t('r_break')} ${pc(i.brk)})` : t('refine')))); return out;
  }
  private async go(protect: boolean) {
    if (this.busy || !this.sel) return; this.busy = true; const r = await this.ui.run({ c: 'refine', uid: this.sel, protect }); this.busy = false;
    if (r.ok) { const o = r.outcome as string, kind = r.saved ? 'saved' : o; this.sound(o === 'success' ? 'good' : 'fail'); this.fx = outcome(kind, t('fx_' + kind), o === 'break' ? t('fx_break2') : `+${r.from} → +${r.to}`); if (o === 'break') this.sel = null; }
    this.render(); this.el?.querySelector('.body')?.scrollTo(0, 0);
  }
}
