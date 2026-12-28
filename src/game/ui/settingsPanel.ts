import { local } from '../core/store.ts';
import { Panel, h, type Ui } from './dom.ts';
import { lang, t } from './i18n.ts';
export class SettingsPanel extends Panel {
  private hooks: { perf(): boolean; setPerf(v: boolean): void; relabel(): void; goOffline(): void; lobby(): void; logout: (() => void) | null; who: string };
  constructor(ui: Ui, hooks: SettingsPanel['hooks']) { super(ui); this.hooks = hooks; }
  title() { return t('settings'); }
  body(): Node[] {
    const set = (l: 'th' | 'en') => () => { lang.cur = l; local.setItem('skp-online-lang', l); this.hooks.relabel(); this.show(); };
    return [h('div', { class: 'row' }, h('div', { class: 'f' }, t('lang')), h('div', { class: 'tabs', style: 'margin:0' }, h('button', { class: 'btn sm' + (lang.cur === 'th' ? ' on' : ''), onclick: set('th') }, 'ไทย'), h('button', { class: 'btn sm' + (lang.cur === 'en' ? ' on' : ''), onclick: set('en') }, 'English'))),
      h('label', { class: 'row' }, h('span', { class: 'f' }, t('perf')), h('input', { type: 'checkbox', checked: this.hooks.perf(), onchange: (e: Event) => this.hooks.setPerf((e.target as HTMLInputElement).checked) })),
      h('h3', {}, t('controls')), h('p', { class: 'mut', style: 'margin:0' }, t('ctl')), h('h3', {}, t('ch_me')), h('p', { class: 'mut', style: 'margin:0' }, this.hooks.who), h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => this.hooks.lobby() }, t('ch_switch')), this.hooks.logout && h('button', { class: 'btn', onclick: this.hooks.logout }, t('au_logout')), this.ui.s.online && h('button', { class: 'btn', onclick: () => this.hooks.goOffline() }, t('cn_playoff')))];
  }
}
