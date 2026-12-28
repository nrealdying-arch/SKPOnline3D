import { CLASSES } from '../data/index.ts';
import type { Invite, NetSession } from '../network/netSession.ts';
import type { Result } from '../types.ts';
import { Panel, h, type Ui } from './dom.ts';
import { L, errText, t } from './i18n.ts';
/** หน้าต่างผู้เล่น: ปาร์ตี้, คนใกล้ ๆ และย้ายแชนแนล */
export class PartyPanel extends Panel {
  private n: NetSession; private tab: 'party' | 'near' | 'channel' = 'party'; private name = '';
  constructor(ui: Ui, n: NetSession) { super(ui); this.n = n; }
  title() { return `👥 ${t('players')} · CH ${this.n.channel}`; }
  private async go(p: Promise<Result>, ok = '') { const r = await p; if (!r.ok) this.ui.toast(errText(r.err), 'bad'); else if (ok) this.ui.toast(ok, 'ok'); this.render(); }
  /** อัปเดตสด แต่ไม่วาดทับตอนกำลังพิมพ์ชื่อ */
  live() { if (this.open && !(document.activeElement instanceof HTMLInputElement)) this.render(); }
  body(): Node[] {
    const n = this.n, p = n.party, me = n.me.id, lead = p?.leader === me, tab = (k: 'party' | 'near' | 'channel') => h('button', { class: 'btn' + (this.tab === k ? ' on' : ''), onclick: () => { this.tab = k; this.render(); } }, t('pt_' + k)), out: Node[] = [h('div', { class: 'tabs' }, tab('party'), tab('near'), tab('channel'))], invite = (name: string) => { this.name = ''; return this.go(n.partyAct({ a: 'invite', name }), t('invited')); };
    if (this.tab === 'party') {
      if (p) out.push(...p.members.map(m => h('div', { class: 'row' }, h('span', { class: 'ic' }, CLASSES[m.cls].icon), h('div', { class: 'f' }, h('b', {}, m.id === p.leader ? '👑 ' : '', m.name), ` Lv.${m.lv}`, h('br'), h('small', {}, m.on ? `HP ${m.hp}/${m.maxHp} · CH ${m.ch}` : t('away'))), ...(lead && m.id !== me ? [h('button', { class: 'btn sm', onclick: () => this.go(n.partyAct({ a: 'lead', id: m.id })) }, '👑'), h('button', { class: 'btn sm', onclick: () => this.go(n.partyAct({ a: 'kick', id: m.id })) }, t('kick'))] : []))), h('p', { class: 'mut' }, `${t(p.share.exp ? 'share_exp' : 'share_no')} · ${t('loot_' + p.share.loot)}`), h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => this.go(n.partyAct({ a: 'leave' })) }, t('leave'))));
      else out.push(h('p', { class: 'mut' }, t('party_tip')));
      if (!p || (lead && p.members.length < 5)) { const i = h('input', { value: this.name, placeholder: t('player_name'), 'aria-label': t('player_name'), maxLength: 20, oninput: () => { this.name = i.value; } }); out.push(h('form', { class: 'filters', onsubmit: (e: Event) => { e.preventDefault(); i.blur(); if (this.name.trim()) void invite(this.name.trim()); } }, i, h('button', { class: 'btn pri' }, t('invite')))); }
    } else if (this.tab === 'near') {
      const L2 = [...n.players()].sort((a, b) => Math.hypot(a.x - n.me.x, a.z - n.me.z) - Math.hypot(b.x - n.me.x, b.z - n.me.z)); const staff = n.guild?.members.find(m => m.id === me)?.rank; if (!L2.length) out.push(h('p', { class: 'mut' }, t('nobody')));
      out.push(...L2.map(q => h('div', { class: 'row' }, h('span', { class: 'ic' }, CLASSES[q.cls].icon), h('div', { class: 'f' }, h('b', {}, q.name), ` Lv.${q.lv}`, h('br'), h('small', {}, L(CLASSES[q.cls].name) + (q.guild ? ` · ${q.guild}` : ''))), h('button', { class: 'btn sm', onclick: () => invite(q.name) }, t('party')), !!staff && staff !== 'member' && !q.guild && h('button', { class: 'btn sm', onclick: () => this.go(n.guildAct({ a: 'invite', name: q.name }), t('invited')) }, t('guild')))));
    } else out.push(...n.channels.map(c => h('div', { class: 'row' }, h('div', { class: 'f' }, h('b', {}, `CH ${c.id}`), h('br'), h('small', {}, `${c.n}/${c.max}`)), c.id === n.channel ? h('b', {}, t('here')) : h('button', { class: 'btn sm', onclick: () => this.go(n.moveChannel(c.id), `CH ${c.id}`) }, t('go')))), h('p', { class: 'mut' }, t('channel_tip')));
    return out;
  }
}
/** แถบเลือดปาร์ตี้มุมซ้าย */
export class PartyHud {
  el = h('div', { id: 'party' }); private root: HTMLElement; constructor(root: HTMLElement) { this.root = root; root.append(this.el); }
  draw(n: NetSession) {
    const L2 = n.party?.members.filter(m => m.id !== n.me.id) ?? []; this.root.style.setProperty('--ph', L2.length * 40 + 'px');
    this.el.replaceChildren(...L2.map(m => { const d = Math.hypot(m.x - n.me.x, m.z - n.me.z); return h('div', { class: 'pm' + (m.on ? '' : ' off') }, h('div', {}, h('b', {}, (m.id === n.party!.leader ? '👑' : '') + m.name), h('span', {}, !m.on ? t('away') : m.ch !== n.channel ? `CH ${m.ch}` : `${Math.round(d)} m`)), h('i', { class: 'hp', style: `width:${Math.min(100, m.hp / m.maxHp * 100)}%` }), h('i', { class: 'sp', style: `width:${Math.min(100, m.sp / m.maxSp * 100)}%` })); }));
  }
}
/** การ์ดคำเชิญ ไม่บังเกม หายเองใน 30 วิ */
export function inviteCard(root: HTMLElement, n: NetSession, i: Invite, ui: Ui) {
  document.getElementById('invite')?.remove(); const answer = (yes: boolean) => async () => { el.remove(); const a = yes ? 'accept' : 'decline', r = await (i.kind === 'party' ? n.partyAct({ a, id: i.id }) : n.guildAct({ a, id: i.id })); if (!r.ok) ui.toast(errText(r.err), 'bad'); };
  const el = h('div', { id: 'invite', class: 'box', role: 'alertdialog' }, h('div', {}, h('b', {}, i.from), ` ${t(i.kind === 'party' ? 'inv_party' : 'inv_guild')} ${i.name}`), h('div', { class: 'acts' }, h('button', { class: 'btn pri', onclick: answer(true) }, t('accept')), h('button', { class: 'btn', onclick: answer(false) }, t('decline')))); root.append(el); setTimeout(() => el.remove(), 30_000);
}
