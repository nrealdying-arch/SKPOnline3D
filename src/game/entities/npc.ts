import { WORLD, type NpcDef } from '../data/index.ts';
import { Human, type Look } from './player.ts';
const LOOKS: Record<string, Look> = {
  shop: { top: '#ffb74d', top2: '#ffb74d', hat: '#ffffff', hair: '#4a3022', bottom: '#8d5a3b', tool: 'basket' },
  class: { top: '#c06fe0', top2: '#c06fe0', hat: '#3d2a55', hair: '#2b2130', bottom: '#4a3560', tool: 'pen' },
  storage: { top: '#6fc28a', top2: '#6fc28a', hat: '#2f6b46', hair: '#3a2419', bottom: '#2f4a3a', tool: 'none' },
  fusion: { top: '#ffffff', top2: '#f4f7fb', hat: '#ef7f5a', hair: '#54341f', bottom: '#4a5568', tool: 'none' },
  market: { top: '#4aa9d8', top2: '#ffd257', hat: '#1f5f86', hair: '#20242e', bottom: '#27406e', tool: 'basket' },
  board: { top: '#ff86b6', top2: '#59b9f2', hat: 'none', hair: '#2b1a14', bottom: '#27406e', tool: 'tablet' },
  smith: { top: '#6f8fe8', top2: '#6f8fe8', hat: '#3f4f7a', hair: '#9a9a9a', bottom: '#3b4360', tool: 'broom' },
};
export class Npc {
  h: Human; def: NpcDef;
  constructor(def: NpcDef) { this.def = def; this.h = new Human(LOOKS[def.id] ?? { ...LOOKS.shop, top: def.color, top2: def.color }); }
  update(y: number, dt: number) { this.h.place(this.def.x, y, this.def.z, this.def.look, dt); this.h.update(dt, false, false); }
}
export const makeNpcs = () => WORLD.npcs.map(n => new Npc(n));
