import { CHAT_MAX, QUICK, type ChatLine, type ChatScope } from '../../../shared/protocol/index.ts';
import { local } from '../core/store.ts';
import { h } from './dom.ts';
import { quickText } from './emotePanel.ts';
import { t } from './i18n.ts';
type Tab = ChatScope | 'loot'; const TABS: Tab[] = ['zone', 'global', 'party', 'guild', 'loot'];
export class ChatBox {
  private el: HTMLElement; private log = h('div', { class: 'lines', role: 'log' }); private tabs = h('div', { class: 'ctabs' }); private input: HTMLInputElement; private form: HTMLFormElement; private btn: HTMLButtonElement; private badge = h('em', { class: 'dot', hidden: true }); private lines: (ChatLine & { tab?: Tab })[] = []; private tab: Tab = 'zone'; private unread = 0; private open: boolean; private send: (to: ChatScope, m: string) => boolean;
  constructor(root: HTMLElement, send: (to: ChatScope, m: string) => boolean) {
    this.send = send; this.open = !matchMedia('(pointer:coarse),(max-width:760px)').matches && local.getItem('skp-online-chat') !== '0'; this.input = h('input', { maxLength: CHAT_MAX, placeholder: t('chat_ph'), 'aria-label': t('chat_ph'), autocomplete: 'off', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Escape') this.input.blur(); e.stopPropagation(); } });
    this.form = h('form', { onsubmit: (e: Event) => { e.preventDefault(); const m = this.input.value.trim(); if (!m) return this.input.blur(); if (this.tab !== 'loot' && this.send(this.tab, m)) this.input.value = ''; } }, this.input, h('button', { class: 'btn sm pri' }, t('chat_send')));
    this.btn = h('button', { id: 'chatBtn', onclick: () => this.toggle(), 'aria-label': t('chat') }, '💬', this.badge); this.el = h('div', { id: 'chat', class: 'box' }, this.tabs, this.log, this.form); root.append(this.el, this.btn); this.draw(); this.setOpen(this.open);
  }
  remove() { this.el.remove(); this.btn.remove(); }
  copyFrom(o: ChatBox) { this.lines = o.lines; this.tab = o.tab; this.draw(); }
  private setOpen(v: boolean) { this.open = v; this.el.hidden = !v; local.setItem('skp-online-chat', v ? '1' : '0'); if (v) { this.unread = 0; this.badge.hidden = true; this.log.scrollTop = 1e9; } }
  toggle() { this.setOpen(!this.open); }
  focus() { this.setOpen(true); if (this.tab === 'loot') { this.tab = 'zone'; this.draw(); } this.input.focus(); }
  add(l: ChatLine) { this.lines.push(l); if (this.lines.length > 200) this.lines.shift(); if (this.shows(l)) this.put(l); if (!this.open && l.scope !== 'loot') { this.badge.hidden = false; this.badge.textContent = String(Math.min(99, ++this.unread)); } }
  private shows(l: ChatLine) { return l.scope === this.tab || l.scope === 'system' || (this.tab === 'zone' && l.scope !== 'loot'); }
  private put(l: ChatLine) { const end = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 40, d = new Date(l.at), hm = `${d.getHours()}`.padStart(2, '0') + ':' + `${d.getMinutes()}`.padStart(2, '0'); this.log.append(h('div', { class: 'c-' + l.scope }, h('time', {}, hm), l.scope !== 'system' && l.scope !== 'loot' && l.scope !== 'zone' && `[${t('ch_' + l.scope)}] `, l.from && h('b', {}, l.from + ': '), l.scope === 'system' ? sys(l.m) : l.q && Object.hasOwn(QUICK, l.q) ? quickText(l.q) : l.m)); while (this.log.children.length > 120) this.log.firstChild!.remove(); if (end) this.log.scrollTop = 1e9; }
  private draw() { this.tabs.replaceChildren(...TABS.map(k => h('button', { class: k === this.tab ? 'on' : '', onclick: () => { this.tab = k; this.draw(); } }, t('ch_' + k))), h('button', { 'aria-label': t('chat_hide'), title: t('chat_hide'), onclick: () => this.toggle() }, '—')); this.log.replaceChildren(); for (const l of this.lines) if (this.shows(l)) this.put(l); this.form.hidden = this.tab === 'loot'; this.log.scrollTop = 1e9; }
}
const sys = (m: string) => { const a = t(m); return a !== m ? a : t('e_' + m) !== 'e_' + m ? t('e_' + m) : m; };
