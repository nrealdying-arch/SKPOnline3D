import { ITEMS, RECIPES } from '../data/index.ts';
import { checkFusion } from '../systems/fusionSystem.ts';
import { countItem, quality } from '../systems/inventory.ts';
import { SLOTS, type Item, type Slot } from '../types.ts';
import { Panel, h } from './dom.ts';
import { L, errText, fmt, t } from './i18n.ts';
import { pityBar } from './lootPanel.ts';
import { cell, detail, itemName, need, optText, outcome } from './itemView.ts';
export class FusionModal extends Panel {
  wide = true; private r = 'tierup'; private pick: string[] = []; private slot: Slot | null = null; private keep: number | null = null; private fx: HTMLElement | null = null; private made: Item | null = null; private busy = false; sound: (k: string) => void = () => {};
  title() { return `⚗️ ${t('fusion')} · 🪙 ${fmt(this.ui.s.me.ch.coin)}`; }
  show() { this.clear(); super.show(); }
  private clear() { this.pick = []; this.keep = null; this.fx = null; this.made = null; }
  body(): Node[] {
    const { ch, d } = this.ui.s.me, rec = RECIPES[this.r], out: Node[] = []; this.pick = this.pick.filter(u => ch.inv.some(i => i.uid === u)); const k = checkFusion(ch, this.r, this.pick, d.refine), redraw = () => { this.fx = null; this.made = null; this.render(); };
    out.push(h('div', { class: 'tabs' }, ...Object.keys(RECIPES).map(q => h('button', { class: 'btn' + (q === this.r ? ' on' : ''), onclick: () => { this.r = q; this.clear(); this.render(); } }, `${RECIPES[q].icon} ${L(RECIPES[q].name)}`))));
    if (this.fx) out.push(this.fx); if (this.made) out.push(detail(this.made, ch)); out.push(h('p', { class: 'mut', style: 'margin:4px 0' }, L(rec.desc)));
    if (rec.kind !== 'craft') {
      const gear = [...Object.values(ch.equip).filter(i => !!i), ...ch.inv.filter(i => ITEMS[i.id].type === 'equip')], worn = (i: Item) => Object.values(ch.equip).some(e => e?.uid === i.uid), tier = this.pick.length ? k.tier : 0;
      out.push(h('h3', {}, `${t('choose')} ${this.pick.length}/${rec.count}`, rec.kind === 'reroll' && h('span', { class: 'mut' }, ` · ${t('reroll_tip')}`)), h('div', { class: 'grid' }, ...gear.map(i => { const on = this.pick.includes(i.uid); return cell(i, on, () => { if (on) this.pick = this.pick.filter(u => u !== i.uid); else if (this.pick.length < rec.count!) this.pick.push(i.uid); if (rec.kind === 'reroll' && !this.pick.length) this.keep = null; redraw(); }, '', worn(i) || !!i.lock || (!on && tier > 0 && (i.tier ?? 1) !== tier)); })), h('p', { class: 'mut', style: 'margin:0' }, t('worn_tip')));
      if (rec.kind === 'tierup') { const auto = () => { const by = new Map<number, Item[]>(); for (const i of ch.inv) if (ITEMS[i.id].type === 'equip' && !i.lock && !i.refine && (i.tier ?? 1) < 5) by.set(i.tier!, [...(by.get(i.tier!) ?? []), i]); const g = [...by.entries()].sort((a, b) => a[0] - b[0]).find(q => q[1].length >= rec.count!); this.pick = g ? g[1].sort((a, b) => quality(a) - quality(b)).slice(0, rec.count).map(i => i.uid) : []; redraw(); if (!g) this.ui.toast(t('e_need_items'), 'bad'); };
        out.push(h('div', { class: 'tabs', style: 'margin-top:8px' }, h('button', { class: 'btn sm', onclick: auto }, t('auto_pick')), ...[null, ...SLOTS].map(s => h('button', { class: 'btn sm' + (this.slot === s ? ' on' : ''), onclick: () => { this.slot = s; redraw(); } }, s ? t(s) : t('random'))))); }
      if (rec.kind === 'reroll' && k.items[0]?.opts?.length) out.push(h('h3', {}, t('keep_one')), h('div', { class: 'tabs' }, h('button', { class: 'btn sm' + (this.keep === null ? ' on' : ''), onclick: () => { this.keep = null; redraw(); } }, t('none')), ...k.items[0].opts.map((o, i) => h('button', { class: 'btn sm' + (this.keep === i ? ' on' : ''), onclick: () => { this.keep = i; redraw(); } }, optText(o)))));
    }
    out.push(h('h3', {}, t('preview')), ...Object.entries(k.mats).map(([id, n]) => need(ITEMS[id].icon, L(ITEMS[id].name), countItem(ch.inv, id), n)), need('🪙', 'SKP Coin', ch.coin, k.coin),
      h('div', { class: 'odds' }, h('div', { class: 'big' }, h('small', {}, `${t('result')}: ${rec.kind === 'craft' ? `${L(ITEMS[rec.out!].name)} ×${rec.qty ?? 1}` : rec.kind === 'tierup' ? `${this.slot ? t(this.slot) : t('random')} Tier ${Math.min(5, k.tier + 1)}` : this.pick[0] ? itemName(k.items[0]) : '—'}`), h('b', {}, Math.round(k.rate * 100) + '%')), k.pity && k.pity.max > 0 && h('div', { class: 'row', id: 'pity', title: t('pity_tip') }, h('span', { class: 'f' }, t('pity')), pityBar(k.pity.n, k.pity.max))),
      h('div', { class: 'acts' }, h('button', { class: 'btn pri', id: 'doFuse', disabled: !!k.err || this.busy, onclick: () => this.go() }, t('do_fuse')), k.err && h('span', { class: 'mut', style: 'align-self:center' }, errText(k.err)))); return out;
  }
  private async go() {
    if (this.busy) return; this.busy = true; const r = await this.ui.run({ c: 'fuse', recipe: this.r, uids: this.pick, slot: this.slot, keep: this.keep }); this.busy = false;
    if (r.ok) { const it = r.item as Item, good = r.outcome === 'success'; this.sound(good ? 'good' : 'fail'); this.clear(); this.made = RECIPES[this.r].kind === 'craft' ? null : it; this.fx = outcome(good ? 'success' : 'down', t(good ? 'fx_fused' : 'fx_fusefail'), itemName(it)); } this.render(); this.el?.querySelector('.body')?.scrollTo(0, 0);
  }
}
