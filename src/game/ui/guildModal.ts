import type { NetSession } from '../network/netSession.ts';
import type { Result } from '../types.ts';
import { Panel, h, type Ui } from './dom.ts';
import { errText, fmt, t } from './i18n.ts';
export class GuildModal extends Panel {
  private n: NetSession; private text = ''; private edit = false;
  constructor(ui: Ui, n: NetSession) { super(ui); this.n = n; }
  title() { const g = this.n.guild; return g ? `🛡️ ${g.name} · Lv.${g.lv}` : `🛡️ ${t('guild')}`; }
  live() { if (this.open && !(document.activeElement instanceof HTMLInputElement)) this.render(); }
  private async go(p: Promise<Result>, ok = '') { const r = await p; if (!r.ok) this.ui.toast(errText(r.err), 'bad'); else { this.text = ''; this.edit = false; if (ok) this.ui.toast(ok, 'ok'); } this.render(); }
  private form(ph: string, btn: string, max: number, f: (v: string) => void) { const i = h('input', { value: this.text, placeholder: ph, 'aria-label': ph, maxLength: max, oninput: () => { this.text = i.value; } }); return h('form', { class: 'filters', onsubmit: (e: Event) => { e.preventDefault(); i.blur(); f(this.text.trim()); } }, i, h('button', { class: 'btn pri' }, btn)); }
  body(): Node[] {
    const n = this.n, g = n.guild, me = n.me.id; if (!g) return [h('p', {}, t('guild_tip')), this.form(t('guild_name'), `${t('create')} · 🪙 5,000`, 14, v => v && void this.go(n.guildAct({ a: 'create', name: v })))];
    const my = g.members.find(m => m.id === me)?.rank, staff = my === 'leader' || my === 'officer';
    return [h('div', { class: 'detail' }, h('b', {}, '📌 ' + t('notice')), h('div', {}, g.notice || t('no_notice')), staff && !this.edit && h('button', { class: 'btn sm', onclick: () => { this.edit = true; this.text = g.notice; this.render(); } }, t('edit'))), ...(this.edit ? [this.form(t('notice'), t('confirm'), 200, v => void this.go(n.guildAct({ a: 'notice', text: v })))] : []),
      h('div', { class: 'mut' }, `EXP ${fmt(g.exp)} / ${fmt(g.need)} · ${t('members')} ${g.members.length}/${g.cap}`), h('div', { class: 'obar' }, h('i', { class: 'ok', style: `width:${Math.min(100, g.exp / g.need * 100)}%` })),
      ...g.members.map(m => h('div', { class: 'row' + (m.on ? '' : ' dim') }, h('span', { class: 'ic' }, { leader: '👑', officer: '⭐', member: '🎒' }[m.rank]), h('div', { class: 'f' }, h('b', {}, m.name), ` Lv.${m.lv}`, h('br'), h('small', {}, `${t('rk_' + m.rank)} · ${t(m.on ? 'on' : 'off')}`)),
        ...(my === 'leader' && m.id !== me ? [h('button', { class: 'btn sm', onclick: () => this.go(n.guildAct({ a: 'rank', id: m.id, rank: m.rank === 'officer' ? 'member' : 'officer' })) }, m.rank === 'officer' ? '⬇' : '⭐'), h('button', { class: 'btn sm', 'aria-label': t('give_lead'), title: t('give_lead'), onclick: () => { if (confirm(`${t('give_lead')}: ${m.name}?`)) void this.go(n.guildAct({ a: 'lead', id: m.id })); } }, '👑')] : []), m.id !== me && (my === 'leader' || (my === 'officer' && m.rank === 'member')) && h('button', { class: 'btn sm', onclick: () => { if (confirm(`${t('kick')} ${m.name}?`)) void this.go(n.guildAct({ a: 'kick', id: m.id })); } }, t('kick')))),
      ...(staff && !this.edit ? [this.form(t('player_name'), t('invite'), 20, v => v && void this.go(n.guildAct({ a: 'invite', name: v }), t('invited')))] : []), h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => { if (confirm(t('leave_guild_q'))) void this.go(n.guildAct({ a: 'leave' })); } }, t('leave')))];
  }
}
