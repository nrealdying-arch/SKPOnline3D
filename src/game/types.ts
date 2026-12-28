export type L10n = { th: string; en: string };
export type StatKey = 'str' | 'agi' | 'vit' | 'dex' | 'int' | 'luk';
export const STAT_KEYS: StatKey[] = ['str', 'agi', 'vit', 'dex', 'int', 'luk'];
export type Slot = 'weapon' | 'armor' | 'hat' | 'shoes' | 'acc';
export const SLOTS: Slot[] = ['weapon', 'armor', 'hat', 'shoes', 'acc'];
export type Rect = [number, number, number, number]; // x0, z0, x1, z1

export interface ItemDef extends Partial<Record<StatKey, number>> {
  name: L10n; icon: string; type: 'use' | 'mat' | 'equip'; price: number; slot?: Slot; lv?: number;
  atk?: number; matk?: number; def?: number; hp?: number; heal?: number; sp?: number; cls?: string[];
}
export type OptKey = StatKey | 'atk' | 'matk' | 'def' | 'hp' | 'crit' | 'dropRate' | 'flee';
export interface Opt { k: OptKey; v: number }
/** ไอเทมจริงแต่ละชิ้น (uid ไม่ซ้ำ): อุปกรณ์ qty = 1 เสมอ, ของใช้/วัตถุดิบซ้อนกันได้ */
export interface Item { uid: string; id: string; qty: number; tier?: number; refine?: number; opts?: Opt[]; lock?: boolean }
export interface SkillDef {
  cls: string; job: number; name: L10n; desc: L10n; icon: string; kind: 'dmg' | 'heal' | 'buff' | 'debuff' | 'field' | 'passive' | 'status'; target: 'enemy' | 'aoe' | 'splash' | 'self' | 'party';
  hits?: number; mods?: Mods; debuff?: { atkPct?: number; defPct?: number; slow?: number }; dur?: number; drone?: number;
  /** multMax = สุ่มแรงระหว่าง mult ถึงค่านี้, perM = แรงขึ้นต่อระยะ 1 ม., stat2 = ค่าที่ใช้กับนัดที่สอง */
  multMax?: number; perM?: number; stat2?: 'atk' | 'matk';
  /** foeR = รัศมีรอบตัวที่โดนมอน, stun = วินาที, tick/ticks = สนามดาเมจทุก 1 วิ, dot = เสีย HP ต่อวินาที (สถานะผิดปกติ) */
  foeR?: number; stun?: number; taunt?: boolean; cleanse?: boolean; tick?: number; ticks?: number; dot?: number;
  mult?: number; stat?: 'atk' | 'matk'; range?: number; radius?: number; pct?: number; sp: number; cd: number;
}
export interface MonsterDef {
  name: L10n; model: string; color: string; scale: number; lv: number; hp: number; atk: number; def: number; exp: number;
  coin: number[]; gear: number; speed: number; aggro: number; boss?: boolean; ail?: { id: string; p: number; dur: number }; drops: [string, number][];
}
/** ตัวปรับค่าจากสายอาชีพ/พาสซีฟ/บัฟ (บวกสะสมกัน) */
export type Mods = Partial<Record<'atkPct' | 'matkPct' | 'defPct' | 'hpPct' | 'spPct' | 'aspdPct' | 'speedPct' | 'crit' | 'flee' | 'range' | 'dropRate' | 'coinRate' | 'refine' | 'feeCut' | 'spRegen' | 'guard' | 'healPct' | 'triage' | 'ward' | 'streak' | 'intAtk', number>>;
export interface ClassDef { name: L10n; icon: string; desc: L10n; basic: 'atk' | 'matk'; range: number; mods: Mods; auto: Partial<Record<StatKey, number>>; look: { top: string; top2: string; hat: string; bottom: string; tool: string } }
export interface BotConfig { radius: number; hpPct: number; spPct: number; order: number[]; useSkill: boolean[] }
/** ลำดับสีใน LOOKS */
export interface CharLook { top: number; hair: number; hat: number; pin: number }
export interface Character {
  look?: CharLook;
  v: number; id: string; name: string; cls: string; lv: number; exp: number; jobLv: number; jobExp: number;
  pts: number; stats: Record<StatKey, number>; hp: number; sp: number; coin: number;
  inv: Item[]; storage: Item[]; equip: Partial<Record<Slot, Item>>; bar: (string | null)[]; x: number; z: number; bot: BotConfig;
  /** จำนวนครั้งที่พลาดติดกัน: r{tier}-{ระดับที่จะขึ้น} = ตีบวก, t{tier} = หลอมเลื่อน Tier */
  pity?: Record<string, number>; quest?: QuestState;
}
/** n = ความคืบหน้าต่อขั้น, got = รับรางวัลแล้ว */
export interface QuestEntry { id: string; n: number[]; got?: boolean }
export interface QuestState { day: string; list: QuestEntry[]; /** รอบสายตรวจที่รับรางวัลแล้ววันนี้ */ rep: number }
export interface Derived {
  maxHp: number; maxSp: number; atk: number; matk: number; def: number; crit: number; critDmg: number; flee: number; aspd: number; speed: number; range: number; basic: 'atk' | 'matk'; dropRate: number; coinRate: number; refine: number; feeCut: number; spRegen: number;
  /** ลดดาเมจที่รับ, เพิ่มแรงฮีล, ฮีลคนเจ็บหนัก, กันสถานะ, แรงขึ้นเมื่อตีเป้าเดิม */
  guard: number; healPct: number; triage: number; ward: boolean; streak: number;
}
export type GameEvent =
  | { t: 'dmg'; on: 'm' | 'p'; id: string; by: string; n: number; crit: boolean; miss: boolean }
  | { t: 'heal'; id: string; n: number; k: 'hp' | 'sp' }
  | { t: 'cast'; id: string; skill: string; x: number; z: number }
  | { t: 'swing'; id: string }
  | { t: 'shot'; id: string; to: string; drone?: boolean }
  | { t: 'kill'; id: string; mob: string; by: string }
  | { t: 'gain'; id: string; exp: number; coin: number; items: Item[]; /** ชนิดมอนที่ดรอป */ from?: string }
  | { t: 'level'; id: string; lv: number }
  | { t: 'quest'; id: string; q: string; done: boolean }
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
  | { c: 'job'; cls: string; test?: boolean }
  | { c: 'bar'; slot: number; skill: string | null }
  | { c: 'lock'; uid: string }
  | { c: 'deposit'; uid: string; qty: number }
  | { c: 'withdraw'; uid: string; qty: number }
  | { c: 'refine'; uid: string; protect: boolean }
  | { c: 'fuse'; recipe: string; uids: string[]; slot?: Slot | null; keep?: number | null }
  | { c: 'quest'; id: string }
  | { c: 'respawn' }
  | { c: 'bot'; cfg: BotConfig };
