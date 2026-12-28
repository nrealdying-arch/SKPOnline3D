import items from './items.json' with { type: 'json' };
import skills from './skills.json' with { type: 'json' };
import monsters from './monsters.json' with { type: 'json' };
import zones from './zones.json' with { type: 'json' };
import type { ItemDef, L10n, MonsterDef, Rect, SkillDef } from '../types.ts';
export const ITEMS = items as unknown as Record<string, ItemDef>;
export const SKILLS = skills as unknown as Record<string, SkillDef>;
export const MONSTERS = monsters as unknown as Record<string, MonsterDef>;
export interface ZoneDef { id: string; safe?: boolean; lv: [number, number]; rect: Rect; color: string; name: L10n }
export interface NpcDef { id: string; x: number; z: number; look: number; color: string; icon: string; name: L10n; role: L10n }
export const WORLD = zones as unknown as { spawn: [number, number]; zones: ZoneDef[]; outside: ZoneDef; spawns: { mob: string; n: number; rect: Rect; respawn: number }[]; npcs: NpcDef[]; shop: string[] };
