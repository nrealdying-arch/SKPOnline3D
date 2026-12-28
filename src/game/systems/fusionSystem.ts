import { ITEMS, RECIPES } from '../data/index.ts';
import type { Character, Item, Result, Slot } from '../types.ts';
import { GEAR_IDS, INV_MAX, addItem, countItem, makeGear, makeItem, quality, rollOpt, spend, stackable } from './inventory.ts';
import { countPity, pityOf, type Pity } from './refineSystem.ts';
export interface FusionCheck { pity: Pity | null; err: string | null; coin: number; rate: number; mats: Record<string, number>; items: Item[]; tier: number }
/** ตรวจวัตถุดิบก่อนหลอม: UI ใช้แสดง Preview และตัวตัดสินใช้กติกาเดียวกัน (ของที่สวมอยู่/ล็อกอยู่ใช้ไม่ได้) */
export function checkFusion(c: Character, recipe: string, uids: string[], bonus: number): FusionCheck {
  const r = Object.hasOwn(RECIPES, recipe) ? RECIPES[recipe] : undefined, items = uids.map(u => c.inv.find(q => q.uid === u)).filter(q => !!q), tier = items[0]?.tier ?? 1, out: FusionCheck = { pity: null, err: null, coin: 0, rate: 1, mats: r?.mats ?? {}, items, tier };
  if (!r) return { ...out, err: 'bad_input' }; const fail = (err: string) => ({ ...out, err }); out.coin = r.coin[Math.min(r.coin.length - 1, r.kind === 'craft' ? 0 : tier - 1)]; if (r.rate) out.rate = Math.min(1, (r.rate[tier - 1] ?? 0) + ((r.rate[tier - 1] ?? 0) < 1 ? bonus : 0));
  if (r.kind === 'tierup' && items.length && tier < 5) { out.pity = pityOf(c, 't' + tier, r.rate![tier - 1]); if (out.pity.sure) out.rate = 1; }
  if (uids.some(u => Object.values(c.equip).some(e => e?.uid === u))) return fail('equipped'); if (items.length !== uids.length || new Set(uids).size !== uids.length) return fail('no_item'); if (items.some(i => i.lock)) return fail('locked');
  if (r.kind !== 'craft') { if (items.some(i => ITEMS[i.id].type !== 'equip')) return fail('not_equip'); if (items.some(i => (i.tier ?? 1) !== tier)) return fail('same_tier'); if (r.kind === 'tierup' && items.length && tier >= 5) return fail('max'); if (items.length !== r.count) return fail('need_items'); if (r.kind === 'reroll' && !items[0].opts?.length) return fail('no_opts'); }
  else if (uids.length) return fail('bad_input');
  for (const [id, n] of Object.entries(out.mats)) if (countItem(c.inv, id) < n) return fail('no_mats'); if (c.coin < out.coin) return fail('no_coin'); return out;
}
export function fuse(c: Character, recipe: string, uids: string[], slot: Slot | null, keep: number | null, bonus: number, rng: () => number): Result {
  if (!Array.isArray(uids) || uids.length > 9) return { ok: false, err: 'bad_input' }; const k = checkFusion(c, recipe, uids, bonus); if (k.err) return { ok: false, err: k.err }; const r = RECIPES[recipe], drop = (its: Item[]) => { for (const i of its) c.inv.splice(c.inv.indexOf(i), 1); };
  if (r.kind === 'craft') { if (!c.inv.some(q => q.id === r.out && stackable(q.id)) && c.inv.length >= INV_MAX) return { ok: false, err: 'bag_full' }; c.coin -= k.coin; spend(c.inv, k.mats); const it = makeItem(r.out!, r.qty ?? 1); addItem(c.inv, it); return { ok: true, outcome: 'success', item: { ...it } }; }
  if (r.kind === 'tierup') {
    if (slot && !GEAR_IDS.some(g => ITEMS[g].slot === slot)) return { ok: false, err: 'bad_input' };
    c.coin -= k.coin; spend(c.inv, k.mats); const won = rng() < k.rate; if (k.pity) countPity(c, k.pity, won); if (!won) { const back = [...k.items].sort((a, b) => quality(b) - quality(a))[0]; drop(k.items.filter(i => i !== back)); return { ok: true, outcome: 'fail', item: back }; }
    drop(k.items); const ids = GEAR_IDS.filter(g => (!slot || ITEMS[g].slot === slot) && (!ITEMS[g].cls || ITEMS[g].cls!.includes(c.cls) || c.cls === 'novice')), it = makeGear(ids[Math.floor(rng() * ids.length)], k.tier + 1, rng); c.inv.push(it); return { ok: true, outcome: 'success', item: it };
  }
  const main = k.items[0], opts = main.opts!; if (keep !== null && !opts[keep]) return { ok: false, err: 'bad_input' };
  c.coin -= k.coin; spend(c.inv, k.mats); drop([k.items[1]]); const kept = keep !== null ? opts[keep] : null, n = Math.min(3, opts.length + (rng() < 0.12 ? 1 : 0)), next = kept ? [kept] : []; while (next.length < n) next.push(rollOpt(k.tier, rng, next.map(o => o.k))); main.opts = next; return { ok: true, outcome: 'success', item: main };
}
