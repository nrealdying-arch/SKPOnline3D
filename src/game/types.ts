export type L10n = { th: string; en: string };
export type StatKey = 'str' | 'agi' | 'vit' | 'dex' | 'int' | 'luk';
export const STAT_KEYS: StatKey[] = ['str', 'agi', 'vit', 'dex', 'int', 'luk'];
export type Slot = 'weapon' | 'armor' | 'hat' | 'shoes' | 'acc';
export const SLOTS: Slot[] = ['weapon', 'armor', 'hat', 'shoes', 'acc'];
export type Rect = [number, number, number, number]; // x0, z0, x1, z1

export interface ItemDef extends Partial<Record<StatKey, number>> {
  name: L10n; icon: string; type: 'use' | 'mat' | 'equip'; price: number; slot?: Slot; lv?: number;
  atk?: number; matk?: number; def?: number; hp?: number; heal?: number; sp?: number;
}
/** ไอเทมจริงแต่ละชิ้น (uid ไม่ซ้ำ): อุปกรณ์ qty = 1 เสมอ, ของใช้/วัตถุดิบซ้อนกันได้ */
export interface Item { uid: string; id: string; qty: number; up?: number }
export interface SkillDef {
  cls: string; name: L10n; desc: L10n; icon: string; kind: 'dmg' | 'heal'; target: 'enemy' | 'aoe' | 'self';
  mult?: number; stat?: 'atk' | 'matk'; range?: number; radius?: number; pct?: number; sp: number; cd: number;
}
export interface MonsterDef {
  name: L10n; model: string; color: string; scale: number; lv: number; hp: number; atk: number; def: number; exp: number;
  coin: number[]; speed: number; aggro: number; boss?: boolean; drops: [string, number][];
}
export interface BotConfig { radius: number; hpPct: number; spPct: number; order: number[]; useSkill: boolean[] }
export interface Character {
  v: number; id: string; name: string; cls: string; lv: number; exp: number; jobLv: number; jobExp: number;
  pts: number; stats: Record<StatKey, number>; hp: number; sp: number; coin: number;
  inv: Item[]; equip: Partial<Record<Slot, Item>>; bar: (string | null)[]; x: number; z: number; bot: BotConfig;
}
export interface Derived {
  maxHp: number; maxSp: number; atk: number; matk: number; def: number; crit: number; critDmg: number; flee: number; aspd: number; speed: number; range: number;
}
export type GameEvent =
  | { t: 'dmg'; on: 'm' | 'p'; id: string; by: string; n: number; crit: boolean; miss: boolean }
  | { t: 'heal'; id: string; n: number; k: 'hp' | 'sp' }
  | { t: 'cast'; id: string; skill: string; x: number; z: number }
  | { t: 'swing'; id: string }
  | { t: 'kill'; id: string; mob: string; by: string }
  | { t: 'gain'; id: string; exp: number; coin: number; items: Item[] }
  | { t: 'level'; id: string; lv: number }
  | { t: 'dead'; id: string }
  | { t: 'note'; id: string; key: string };
export type Result = { ok: true; [k: string]: unknown } | { ok: false; err: string };
/** คำสั่งทั้งหมดที่เปลี่ยนสถานะเกม — UI/บอทเรียกผ่านชุดนี้เท่านั้น (เฟส 3 ส่งชุดเดียวกันขึ้นเซิร์ฟเวอร์) */
export type Cmd =
  | { c: 'target'; id: string | null }
  | { c: 'skill'; slot: number }
  | { c: 'use'; uid: string }
  | { c: 'equip'; uid: string }
  | { c: 'unequip'; slot: Slot }
  | { c: 'stats'; add: Partial<Record<StatKey, number>> }
  | { c: 'buy'; id: string; qty: number }
  | { c: 'sell'; uid: string; qty: number }
  | { c: 'upgrade' }
  | { c: 'respawn' }
  | { c: 'bot'; cfg: BotConfig };
