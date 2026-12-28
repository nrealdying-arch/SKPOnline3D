import { WORLD, type ZoneDef } from '../data/index.ts';
import type { Rect } from '../types.ts';
export const inRect = (r: Rect, x: number, z: number) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];
/** โซนแรกที่ครอบตำแหน่งนี้ (เรียงตามลำดับในไฟล์ zones.json) */
export function zoneAt(x: number, z: number): ZoneDef { return WORLD.zones.find(q => inRect(q.rect, x, z)) ?? WORLD.outside; }
