import { session } from '../core/store.ts';
import { ITEMS, MONSTERS, RECIPES, REFINE } from '../data/index.ts';
import { pityMax } from '../systems/refineSystem.ts';
import type { Item } from '../types.ts';
import { Panel, h } from './dom.ts';
import { L, t } from './i18n.ts';
import { nameEl, optText } from './itemView.ts';
interface Row { at: number; from?: string; it: Item }
const KEY = 'skp-loot', MAX = 80;
/** คำอธิบายสั้นของของที่ได้: จำนวน Tier และ Random Option ครบทุกบรรทัด */
export const lootTail = (i: Item) => `${i.qty > 1 ? ` ×${i.qty}` : ''}${ITEMS[i.id].type === 'equip' ? ` T${i.tier ?? 1}${(i.opts ?? []).map(o => ' · ' + optText(o)).join('')}` : ''}`;
/** บันทึกการดรอปของแท็บนี้ + ตัวนับการันตีทุกตัวที่กำลังสะสม (ตัวเลขชุดเดียวกับที่ตัวตัดสินใช้) */
export class LootPanel extends Panel {
  private rows: Row[] = (() => { try { const v = JSON.parse(session.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter(r => r?.it && Object.hasOwn(ITEMS, r.it.id)) : []; } catch { return []; } })(); private gear = false;
  title() { return `📜 ${t('lootlog')}`; }
  add(items: Item[], from?: string) { if (!items.length) return; for (const it of items) this.rows.unshift({ at: Date.now(), from, it }); this.rows.length = Math.min(this.rows.length, MAX); session.setItem(KEY, JSON.stringify(this.rows)); if (this.open) this.render(); }
  body(): Node[] {
    const p = Object.entries(this.ui.s.me.ch.pity ?? {}), show = this.rows.filter(r => !this.gear || ITEMS[r.it.id].type === 'equip');
    const line = ([k, n]: [string, number]) => { const m = k.match(/^r(\d)-(\d+)$/), max = pityMax(m ? REFINE.levels[+m[2] - 1].rate : RECIPES.tierup.rate![+k[1] - 1]); return h('div', { class: 'row' }, h('span', { class: 'f' }, m ? `🔨 ${t('refine')} T${m[1]} → +${m[2]}` : `⚗️ ${L(RECIPES.tierup.name)} T${k[1]} → T${+k[1] + 1}`), pityBar(n, max)); };
    return [h('h3', { style: 'margin-top:0' }, t('pity')), h('p', { class: 'mut', style: 'margin:0' }, t('pity_tip')), ...(p.length ? p.map(line) : [h('p', { class: 'mut' }, t('pity_none'))]), h('h3', {}, t('lootlog')), h('div', { class: 'tabs' }, ...[false, true].map(g => h('button', { class: 'btn sm' + (this.gear === g ? ' on' : ''), onclick: () => { this.gear = g; this.render(); } }, t(g ? 'loot_gear' : 'loot_all')))),
      ...(show.length ? show.map(r => h('div', { class: 'row' }, h('span', { class: 'ic' }, ITEMS[r.it.id].icon), h('div', { class: 'f' }, nameEl(r.it), r.it.qty > 1 && ` ×${r.it.qty}`, ITEMS[r.it.id].type === 'equip' && ` · Tier ${r.it.tier ?? 1}`, ...(r.it.opts ?? []).map(o => h('div', { class: 'opt' }, '◆ ' + optText(o))), h('div', {}, h('small', {}, `${new Date(r.at).toTimeString().slice(0, 5)}${r.from && Object.hasOwn(MONSTERS, r.from) ? ' · ' + L(MONSTERS[r.from].name) : ''}`))))) : [h('p', { class: 'mut' }, t('loot_none'))])];
  }
}
export const pityBar = (n: number, max: number) => h('span', { class: 'pity' + (n >= max ? ' sure' : '') }, h('i', {}, h('b', { style: `width:${Math.min(100, n / max * 100)}%` })), h('span', { class: 'num' }, n >= max ? t('pity_sure') : `${n}/${max}`));
