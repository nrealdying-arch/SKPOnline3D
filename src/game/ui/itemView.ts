import { CLASSES, ITEMS } from '../data/index.ts';
import { canWear, rarity, reqLv } from '../systems/inventory.ts';
import { gearStat } from '../systems/stats.ts';
import { STAT_KEYS, type Character, type Item, type Opt } from '../types.ts';
import { h } from './dom.ts';
import { L, fmt, t } from './i18n.ts';
const isGear = (it: Item) => ITEMS[it.id].type === 'equip';
export const itemName = (it: Item) => (it.refine ? `+${it.refine} ` : '') + L(ITEMS[it.id].name);
export const rareCls = (it: Item) => isGear(it) ? 'r-' + rarity(it) : '';
export const nameEl = (it: Item) => h('span', { class: rareCls(it) }, itemName(it));
export const optText = (o: Opt) => `${t('o_' + o.k)} +${o.v}${o.k === 'crit' || o.k === 'flee' || o.k === 'dropRate' ? '%' : ''}`;
/** ค่าหลักของไอเทม (รวม Tier และตีบวก แต่ไม่รวม Random Option ซึ่งแสดงแยกบรรทัด) */
export function statLines(it: Item): string[] {
  const d = ITEMS[it.id], o: string[] = []; if (d.type !== 'equip') { if (d.heal) o.push(`HP +${d.heal}`); if (d.sp) o.push(`SP +${d.sp}`); return o; }
  const g = gearStat({ ...it, opts: [] }); for (const k of ['atk', 'matk', 'def', 'hp'] as const) if (g[k]) o.push(`${t(k)} +${Math.round(g[k])}`); for (const k of STAT_KEYS) if (g.s[k]) o.push(`${k.toUpperCase()} +${g.s[k]}`); return o;
}
export const cell = (it: Item | undefined, sel: boolean, onclick: () => void, empty = '', off = false) => h('button', { class: `cell${sel ? ' sel' : ''}${off ? ' off' : ''} ${it ? rareCls(it) : ''}`, onclick, disabled: off, title: it ? itemName(it) : empty, 'aria-label': it ? itemName(it) : empty },
  it ? ITEMS[it.id].icon : '', it && it.qty > 1 && h('em', {}, it.qty), it && isGear(it) && h('em', {}, 'T' + (it.tier ?? 1)), !!it?.refine && h('u', {}, '+' + it.refine), (it?.lock || off) && h('s', {}, '🔒'), !it && h('small', {}, empty));
/** กล่องรายละเอียดกลาง: ชื่อตามสีคุณภาพ, Tier, เงื่อนไข, ค่าสถานะ, ออปชัน และผลต่างจากชิ้นที่ใส่อยู่ */
export function detail(it: Item, ch: Character, ...extra: (Node | false)[]): HTMLElement {
  const d = ITEMS[it.id], gear = isGear(it), worn = gear ? ch.equip[d.slot!] : undefined, why = gear ? canWear(ch, it) : null; let diff = '';
  if (gear && worn?.uid !== it.uid) { const a = gearStat(it), b = worn && gearStat(worn); diff = (['atk', 'matk', 'def', 'hp'] as const).map(k => [k, Math.round(a[k] - (b?.[k] ?? 0))] as const).filter(q => q[1]).map(([k, v]) => `${t(k)} ${v > 0 ? '+' : ''}${v}`).join(' · '); }
  return h('div', { class: 'detail' }, h('h4', {}, d.icon + ' ', nameEl(it), it.qty > 1 && ` ×${it.qty}`, it.lock && ' 🔒'),
    gear && h('div', { class: 'mut' }, `Tier ${it.tier ?? 1} · `, h('b', { class: rareCls(it) }, t('q_' + rarity(it))), ` · ${t(d.slot!)}`, reqLv(it) > 1 && h('span', { class: why === 'low_level' ? 'no' : '' }, ` · Lv.${reqLv(it)}+`), d.cls && h('span', { class: why === 'wrong_class' ? 'no' : '' }, ` · ${d.cls.map(k => L(CLASSES[k].name)).join(', ')}`)),
    h('div', {}, statLines(it).join(' · ') || t('mat_hint')), ...(it.opts ?? []).map(o => h('div', { class: 'opt' }, '◆ ' + optText(o))), diff && h('div', { class: 'mut' }, `${t('vs_worn')}: ${diff}`), ...extra);
}
/** แถว "มี/ต้องใช้" ของวัตถุดิบและเงิน */
export const need = (icon: string, name: string, have: number, n: number) => h('div', { class: 'row' }, h('span', { class: 'ic' }, icon), h('div', { class: 'f' }, name), h('b', { class: 'num ' + (have >= n ? 'yes' : 'no') }, `${fmt(have)} / ${fmt(n)}`));
/** ป้ายผลลัพธ์แบบเด้งสั้น ๆ */
export const outcome = (kind: string, msg: string, sub: string) => h('div', { class: 'fx ' + kind, role: 'status' }, h('b', {}, msg), h('span', {}, sub));
