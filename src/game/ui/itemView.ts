import { ITEMS } from '../data/index.ts';
import { UP_ATK } from '../systems/stats.ts';
import { STAT_KEYS, type Item } from '../types.ts';
import { h } from './dom.ts';
import { L, t } from './i18n.ts';
export const itemName = (it: Item) => L(ITEMS[it.id].name) + (it.up ? ` +${it.up}` : '');
export function statLines(it: Item): string[] {
  const d = ITEMS[it.id], o: string[] = []; for (const k of ['atk', 'matk'] as const) if (d[k]) o.push(`${t(k)} +${d[k]! + (it.up ?? 0) * UP_ATK}`); if (d.def) o.push(`${t('def')} +${d.def}`); if (d.hp) o.push(`HP +${d.hp}`); for (const k of STAT_KEYS) if (d[k]) o.push(`${k.toUpperCase()} +${d[k]}`); if (d.heal) o.push(`HP +${d.heal}`); if (d.sp) o.push(`SP +${d.sp}`); return o;
}
export const cell = (it: Item | undefined, sel: boolean, onclick: () => void, empty = '') => h('button', { class: 'cell' + (sel ? ' sel' : ''), onclick, title: it ? itemName(it) : empty, 'aria-label': it ? itemName(it) : empty }, it ? ITEMS[it.id].icon : '', it && it.qty > 1 && h('em', {}, it.qty), it?.up && h('u', {}, '+' + it.up), !it && h('small', {}, empty));
