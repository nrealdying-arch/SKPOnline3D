import { WORLD, type NpcDef } from '../data/index.ts';
import { Human, type Look } from './player.ts';
const LOOKS: Record<string, Look> = {
  shop: { top: '#ffb74d', top2: '#ffb74d', hat: '#ffffff', hair: '#4a3022', bottom: '#8d5a3b', tool: 'basket' },
  smith: { top: '#6f8fe8', top2: '#6f8fe8', hat: '#3f4f7a', hair: '#9a9a9a', bottom: '#3b4360', tool: 'broom' },
};
export class Npc {
  h: Human; def: NpcDef;
  constructor(def: NpcDef) { this.def = def; this.h = new Human(LOOKS[def.id] ?? { ...LOOKS.shop, top: def.color, top2: def.color }); }
  update(y: number, dt: number) { this.h.place(this.def.x, y, this.def.z, this.def.look, dt); this.h.update(dt, false, false); }
}
export const makeNpcs = () => WORLD.npcs.map(n => new Npc(n));
