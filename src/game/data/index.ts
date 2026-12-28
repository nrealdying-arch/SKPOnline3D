import items from './items.json' with { type: 'json' };
import skills from './skills.json' with { type: 'json' };
import monsters from './monsters.json' with { type: 'json' };
import zones from './zones.json' with { type: 'json' };
import classes from './classes.json' with { type: 'json' };
import refine from './refineRules.json' with { type: 'json' };
import fusion from './fusionRecipes.json' with { type: 'json' };
import type { ClassDef, ItemDef, L10n, MonsterDef, Rect, SkillDef } from '../types.ts';
export const ITEMS = items as unknown as Record<string, ItemDef>;
export const SKILLS = skills as unknown as Record<string, SkillDef>;
export const MONSTERS = monsters as unknown as Record<string, MonsterDef>;
export const CLASSES = classes as unknown as Record<string, ClassDef>;
export interface RefineLevel { rate: number; coin: number; stone: number; down?: number; break?: number }
export const REFINE = refine as unknown as { max: number; stat: { mul: number; flat: number }; levels: RefineLevel[] };
export interface Recipe { kind: 'tierup' | 'reroll' | 'craft'; icon: string; name: L10n; desc: L10n; count?: number; coin: number[]; rate?: number[]; mats?: Record<string, number>; out?: string; qty?: number }
export const RECIPES = fusion as unknown as Record<string, Recipe>;
export interface ZoneDef { id: string; safe?: boolean; lv: [number, number]; rect: Rect; color: string; name: L10n }
export interface NpcDef { id: string; x: number; z: number; look: number; color: string; icon: string; name: L10n; role: L10n }
export const WORLD = zones as unknown as { spawn: [number, number]; zones: ZoneDef[]; outside: ZoneDef; spawns: { mob: string; n: number; rect: Rect; respawn: number }[]; npcs: NpcDef[]; shop: string[] };
