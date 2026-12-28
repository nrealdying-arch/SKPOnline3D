import type { Bus, Sound } from '../core/audio.ts';
import { gfx, type Preset } from '../core/gfx.ts';
import { local } from '../core/store.ts';
import { Panel, h, type Ui } from './dom.ts';
import { lang, t } from './i18n.ts';
export interface SettingsHooks { perf(): boolean; setPerf(v: boolean): void; relabel(): void; setGfx(p: Preset): void; sound: Sound; goOffline(): void; lobby(): void; logout: (() => void) | null; logoutAll: (() => Promise<void>) | null; who: string; status: string }
export class SettingsPanel extends Panel {
  private hooks: SettingsHooks; private sure = false;
  constructor(ui: Ui, hooks: SettingsHooks) { super(ui); this.hooks = hooks; }
  title() { return t('settings'); }
  show() { this.sure = false; super.show(); }
  body(): Node[] {
    const k = this.hooks, set = (l: 'th' | 'en') => () => { lang.cur = l; local.setItem('skp-online-lang', l); k.relabel(); this.show(); }, pick = (label: string, opts: [string, boolean, () => void][]) => h('div', { class: 'row' }, h('div', { class: 'f' }, label), h('div', { class: 'tabs', style: 'margin:0' }, ...opts.map(([n, on, f]) => h('button', { class: 'btn sm' + (on ? ' on' : ''), 'aria-pressed': on, onclick: f }, n))));
    const check = (id: string, label: string, on: boolean, f: (v: boolean) => void) => h('label', { class: 'row' }, h('span', { class: 'f' }, label), h('input', { type: 'checkbox', id, checked: on, onchange: (e: Event) => f((e.target as HTMLInputElement).checked) }));
    return [pick(t('lang'), [['ไทย', lang.cur === 'th', set('th')], ['English', lang.cur === 'en', set('en')]]),
      pick(t('gfx'), (['low', 'medium'] as const).map(p => [t('gfx_' + p), gfx.name === p, () => { k.setGfx(p); this.render(); }])), h('p', { class: 'mut', style: 'margin:0' }, t('gfx_tip')), check('setPerf', t('perf'), k.perf(), v => k.setPerf(v)),
      h('h3', {}, t('sound')), ...(['bgm', 'sfx', 'ui'] as Bus[]).map(b => check('snd_' + b, t('snd_' + b), k.sound.on[b], v => k.sound.set(b, v))),
      h('h3', {}, t('controls')), h('p', { class: 'mut', style: 'margin:0' }, t('ctl')), h('h3', {}, t('ch_me')), h('p', { class: 'mut', style: 'margin:0' }, k.who), h('p', { class: 'mut', id: 'srv', style: 'margin:4px 0 0' }, k.status),
      h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => k.lobby() }, t('ch_switch')), k.logout && h('button', { class: 'btn', onclick: k.logout }, t('au_logout')), k.logoutAll && h('button', { class: 'btn' + (this.sure ? ' hot' : ''), id: 'logoutAll', onclick: () => { if (!this.sure) { this.sure = true; return this.render(); } void k.logoutAll!().catch(() => { this.sure = false; this.render(); this.ui.toast(t('e_net'), 'bad'); }); } }, t(this.sure ? 'au_all_sure' : 'au_all')), this.ui.s.online && h('button', { class: 'btn', onclick: () => k.goOffline() }, t('cn_playoff')))];
  }
}
