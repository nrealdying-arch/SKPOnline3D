import { ITEMS, LANDMARKS, MONSTERS, QUESTS, WORLD, type QuestStep } from '../data/index.ts';
import { REPEAT_PAID, questDone, questReward } from '../systems/questSystem.ts';
import type { Character, QuestEntry } from '../types.ts';
import { Panel, h, type Ui } from './dom.ts';
import { L, fmt, t } from './i18n.ts';
const zone = (k: string) => WORLD.zones.find(z => 'zone:' + z.id === k);
export const stepText = (s: QuestStep) => s.visit ? `${t('qs_visit')} ${L(LANDMARKS[s.visit].name)}` : s.do ? t('qs_' + s.do) : s.kill === '*' ? t('qs_any') : `${t('qs_kill')} ${zone(s.kill!) ? `${t('qs_in')} ${L(zone(s.kill!)!.name)}` : L(MONSTERS[s.kill!].name)}`;
/** จุดหมายของขั้นที่ยังไม่เสร็จ ใช้กับปุ่มนำทาง */
export function stepGoal(s: QuestStep): [number, number] | null {
  if (s.visit) return LANDMARKS[s.visit].at; if (s.do) { const n = WORLD.npcs.find(q => q.id === (s.do === 'refine' ? 'smith' : 'fusion'))!; return [n.x, n.z]; } if (!s.kill || s.kill === '*') return null;
  const z = zone(s.kill), sp = WORLD.spawns.find(q => z ? !MONSTERS[q.mob].boss && q.rect[0] >= z.rect[0] - 5 && q.rect[2] <= z.rect[2] + 5 && q.rect[1] >= z.rect[1] - 5 && q.rect[3] <= z.rect[3] + 5 : q.mob === s.kill); return sp ? [(sp.rect[0] + sp.rect[2]) / 2, (sp.rect[1] + sp.rect[3]) / 2] : null;
}
export const claimable = (c: Character) => (c.quest?.list ?? []).filter(e => !e.got && questDone(e)).length;
export class QuestPanel extends Panel {
  private walk: (x: number, z: number) => void; private sound: (k: string) => void; private busy = false;
  constructor(ui: Ui, walk: QuestPanel['walk'], sound: QuestPanel['sound']) { super(ui); this.walk = walk; this.sound = sound; }
  title() { return `📋 ${t('quest')}`; }
  body(): Node[] {
    const c = this.ui.s.me.ch, list = c.quest?.list ?? [], of = (k: string) => list.filter(e => QUESTS[e.id].kind === k);
    return [h('p', { class: 'mut', style: 'margin:0' }, t('q_tip')), h('h3', {}, t('q_landmark')), ...of('landmark').map(e => this.card(c, e)), h('h3', {}, t('q_daily')), ...of('daily').map(e => this.card(c, e)), h('h3', {}, t('q_repeat'), h('span', { class: 'mut' }, ` · ${t('q_paid')} ${Math.min(REPEAT_PAID, c.quest?.rep ?? 0)}/${REPEAT_PAID}`)), ...of('repeat').map(e => this.card(c, e))];
  }
  private card(c: Character, e: QuestEntry) {
    const q = QUESTS[e.id], r = questReward(c, e.id), done = questDone(e), next = q.steps.findIndex((s, i) => e.n[i] < s.n), goal = next >= 0 ? stepGoal(q.steps[next]) : null;
    return h('div', { class: 'quest' + (e.got ? ' got' : done ? ' done' : '') }, h('div', { class: 'row' }, h('span', { class: 'ic' }, q.icon), h('div', { class: 'f' }, h('b', {}, L(q.name)), ...q.steps.map((s, i) => h('div', { class: 'qs' + (e.n[i] >= s.n ? ' yes' : '') }, h('span', {}, `${e.n[i] >= s.n ? '✓' : '•'} ${stepText(s)}`), h('span', { class: 'num' }, `${e.n[i]}/${s.n}`))),
      !e.got && h('small', {}, `${t('q_reward')}: ${fmt(r.exp)} EXP${r.coin ? ` · ${fmt(r.coin)} 🪙` : ''}${r.items.map(([k, n]) => ` · ${ITEMS[k].icon} ${L(ITEMS[k].name)} ×${n}`).join('')}`)),
      e.got ? h('b', { class: 'yes' }, t('q_got')) : done ? h('button', { class: 'btn pri', 'data-claim': e.id, disabled: this.busy, onclick: () => this.claim(e.id) }, t('q_claim')) : goal && h('button', { class: 'btn sm', onclick: () => { this.hide(); this.walk(...goal); } }, t('q_go'))));
  }
  private async claim(id: string) { if (this.busy) return; this.busy = true; const r = await this.ui.run({ c: 'quest', id }); this.busy = false; if (r.ok) { this.sound('good'); this.ui.toast(`${L(QUESTS[id].name)} · +${fmt(r.exp as number)} EXP${r.coin ? ` · +${fmt(r.coin as number)} 🪙` : ''}`, 'ok'); } this.render(); }
}
