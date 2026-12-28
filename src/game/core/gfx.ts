import { local } from './store.ts';
export type Preset = 'low' | 'medium';
/** ค่าที่มีผลกับความลื่น: ความละเอียดภาพ ระยะโหลดอาคาร (หมอกบังขอบให้พอดี) จำนวนเอฟเฟกต์ และจำนวนป้ายชื่อ */
export interface Gfx { ratio: number; load: number; drop: number; fog: [number, number]; shots: number; fields: number; floats: number; mobs: number; labels: number }
export const GFX: Record<Preset, Gfx> = {
  low: { ratio: 1, load: 50, drop: 68, fog: [42, 70], shots: 8, fields: 2, floats: 18, mobs: 36, labels: 14 },
  medium: { ratio: 1.5, load: 72, drop: 100, fog: [52, 95], shots: 24, fields: 4, floats: 60, mobs: 48, labels: 26 },
};
const KEY = 'skp-online-gfx';
/** ครั้งแรก: เครื่องแรม 3 GB ลงไปเริ่มที่ Low นอกนั้น Medium ผู้เล่นเปลี่ยนเองได้เสมอ */
export const pickPreset = (saved: string | null, mem?: number): Preset => saved === 'low' || saved === 'medium' ? saved : (mem ?? 8) <= 3 ? 'low' : 'medium';
export const gfx = { name: pickPreset(local.getItem(KEY), (globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory), get cur() { return GFX[this.name]; }, set(p: Preset) { this.name = p; local.setItem(KEY, p); } };
/** ไม่เกิน 1.5 เสมอ ไม่ว่าจอจะละเอียดแค่ไหน */
export const pixelRatio = (dpr: number, g: Gfx) => Math.min(dpr || 1, g.ratio, 1.5);
