import { CLASSES, ITEMS, SKILLS } from '../data/index.ts';
import { expNeed } from '../systems/stats.ts';
import type { ZoneDef } from '../data/index.ts';
import { Panel, h, type Ui } from './dom.ts';
import { L, fmt, lang, skillTip, t } from './i18n.ts';
export interface HudHooks { bot(): void; skill(i: number): void; potion(): void; rotate(n: number): void; talk(): void }
export interface MenuItem { icon: string; key: string; label: string; panel: Panel; badge?: () => number }
/** HUD ถาวร: อัปเดตเฉพาะค่าที่เปลี่ยน ไม่สร้าง DOM ใหม่ทุกเฟรม */
export class Hud {
  root: HTMLElement; private prev = new Map<Node, string>(); map = h('canvas'); perf = h('div', { id: 'perf', hidden: true }); joy = h('div', { id: 'joy' }, h('i')); dead = h('div', { id: 'dead', hidden: true });
  private log = h('div', { id: 'log' }); private toasts = h('div', { id: 'toast', role: 'status' }); private el: Record<string, HTMLElement> = {}; private slots: { b: HTMLButtonElement; i: HTMLElement; n: HTMLElement }[] = []; private menu: MenuItem[] = []; private hooks: HudHooks; private ui!: Ui; talkBtn = h('button', { id: 'talk', class: 'btn pri', hidden: true, onclick: () => this.hooks.talk() });
  constructor(root: HTMLElement, hooks: HudHooks) { this.root = root; this.hooks = hooks; }
  build(ui: Ui, menu: MenuItem[]) {
    this.ui = ui; this.menu = menu; this.prev.clear(); this.slots = []; for (const p of Panel.all) p.hide();
    const e = this.el, g = (k: string) => { e[k + 'i'] = h('i'); e[k] = h('span'); return h('div', { class: `g ${k}` }, e[k + 'i'], e[k]); };
    e.nm = h('span', { class: 'nm' }); e.lv = h('span', { class: 'lv' }); e.job = h('span'); e.coin = h('b'); e.zone = h('div', { class: 'z' }); e.net = h('small', { id: 'net' }); e.bot = h('span'); e.botS = h('small');
    const slot = (key: string, f: () => void) => { const i = h('i'), n = h('b'), em = h('em'), ic = h('span'); const b = h('button', { class: 'slot', onclick: f }, h('kbd', { class: 'kb' }, key), ic, em, i, n); this.slots.push({ b, i, n }); return b; };
    this.root.replaceChildren(
      h('div', { id: 'info', class: 'box', onclick: () => menu[0].panel.toggle() }, h('div', { class: 'top' }, e.nm, e.lv), g('hp'), g('sp'), g('xp'), h('div', { class: 'sub' }, e.job, e.coin), e.buffs = h('div', { class: 'buffs' })),
      h('div', { id: 'mapBox', class: 'box' }, this.map, e.zone, e.net),
      h('nav', { id: 'menu' }, ...menu.map((m, i) => { const d = e['dot' + i] = h('em', { class: 'dot', hidden: true, style: 'font-style:normal' }); return h('button', { onclick: () => m.panel.toggle(), title: `${t(m.label)} (${m.key})`, 'aria-label': t(m.label) }, m.icon, h('span', {}, t(m.label)), d); }), h('button', { onclick: () => this.hooks.rotate(1), title: `${t('rot')} (Q/E)`, 'aria-label': t('rot') }, '🎥', h('span', {}, t('rot')))),
      h('div', { id: 'bar', class: 'box' }, slot('1', () => this.hooks.skill(0)), slot('2', () => this.hooks.skill(1)), slot('3', () => this.hooks.skill(2)), slot('4', () => this.hooks.potion()), e.botB = h('button', { id: 'botBtn', onclick: () => this.hooks.bot() }, e.bot, e.botS), h('button', { id: 'botCfg', onclick: () => menu.find(m => m.label === 'bot')!.panel.toggle(), 'aria-label': t('bot'), title: t('bot') }, '⚙️')),
      this.joy, this.log, this.toasts, this.perf, this.talkBtn, this.dead);
    this.dead.replaceChildren(h('div', {}, t('dead')), h('button', { class: 'btn hot', onclick: () => ui.run({ c: 'respawn' }) }, t('respawn')));
  }
  private set(n: HTMLElement, v: string) { if (this.prev.get(n) !== v) { this.prev.set(n, v); n.textContent = v; } }
  private scale(n: HTMLElement, v: string) { if (this.prev.get(n) !== v) { this.prev.set(n, v); n.style.transform = v; } }
  toast(msg: string, kind = '') { const d = h('div', { class: kind }, msg); this.toasts.append(d); while (this.toasts.children.length > 3) this.toasts.firstChild!.remove(); setTimeout(() => d.remove(), 2600); }
  line(msg: string) { const d = h('div', {}, msg); this.log.append(d); while (this.log.children.length > 6) this.log.firstChild!.remove(); setTimeout(() => d.remove(), 5000); }
  /** จุดสถานะใต้มินิแมพ: ออนไลน์พร้อม Ping หรือโหมด Static */
  net(kind: 'on' | 'wait' | 'static', text: string) { const n = this.el.net; if (n.className !== kind) n.className = kind; this.set(n, text); }
  update(bot: boolean, zone: ZoneDef, talk: string | null) {
    const { me, now } = this.ui.s, c = me.ch, e = this.el, need = expNeed(c.lv), bar = (k: string, v: number, mx: number, txt: string) => { this.scale(e[k + 'i'], `scaleX(${Math.max(0, Math.min(1, v / mx)).toFixed(3)})`); this.set(e[k], txt); };
    this.set(e.nm, c.name); this.set(e.lv, `Lv. ${c.lv}`); bar('hp', c.hp, me.d.maxHp, `HP ${fmt(c.hp)} / ${fmt(me.d.maxHp)}`); bar('sp', c.sp, me.d.maxSp, `SP ${fmt(c.sp)} / ${fmt(me.d.maxSp)}`); bar('xp', c.exp, need, `EXP ${(c.exp / need * 100).toFixed(1)}%`);
    this.buffs(Object.entries(me.buffs).filter(q => q[1] > now), now); this.set(e.job, this.jobText()); this.set(e.coin, `🪙 ${fmt(c.coin)}`);
    const z = L(zone.name) + '|' + zone.lv; if (this.prev.get(e.zone) !== z) { this.prev.set(e.zone, z); e.zone.replaceChildren(L(zone.name), zone.lv[1] ? h('small', {}, `Lv. ${zone.lv[0]}–${zone.lv[1]}`) : ''); }
    for (let i = 0; i < 4; i++) {
      const s = this.slots[i], ic = s.b.children[1] as HTMLElement, em = s.b.children[2] as HTMLElement; if (i === 3) { const p = c.inv.filter(q => ITEMS[q.id].heal), n = p.reduce((a, q) => a + q.qty, 0); this.set(ic, ITEMS[p[0]?.id ?? 'potion_s'].icon); this.set(em, String(n)); s.b.classList.toggle('no', !n); continue; }
      const id = c.bar[i], k = id ? SKILLS[id] : undefined; this.set(ic, k?.icon ?? ''); this.set(em, k ? String(k.sp) : ''); const tip = k ? skillTip(k) : ''; if (s.b.title !== tip) { s.b.title = tip; s.b.setAttribute('aria-label', tip); } const left = k ? Math.max(0, (me.cds[id!] ?? 0) - now) : 0; this.scale(s.i, `scaleY(${k ? (left / k.cd).toFixed(2) : 0})`); this.set(s.n, left > 0 ? String(Math.ceil(left)) : ''); s.b.classList.toggle('no', !k || c.sp < k.sp);
    }
    e.botB.classList.toggle('on', bot); this.set(e.bot, t(bot ? 'bot_on' : 'bot_off')); const touch = matchMedia('(pointer:coarse)').matches; this.set(e.botS, bot ? t(touch ? 'bot_tap' : 'bot_how') : touch ? '' : 'F');
    this.menu.forEach((m, i) => { const n = m.badge?.() ?? 0, d = e['dot' + i]; if (d.hidden !== !n) d.hidden = !n; this.set(d, String(n)); });
    if (this.dead.hidden === me.dead) this.dead.hidden = !me.dead; const show = !!talk && !me.dead; if (this.talkBtn.hidden === show) this.talkBtn.hidden = !show; if (talk) this.set(this.talkBtn, talk);
  }
  /** ไอคอนบัฟ/สถานะ: ชี้เมาส์หรือแตะเพื่ออ่านคำอธิบาย */
  private buffs(list: [string, number][], now: number) {
    const e = this.el.buffs, key = lang.cur + list.map(q => q[0]).join(); if (this.prev.get(e) !== key) { this.prev.set(e, key); e.replaceChildren(...list.map(([k]) => { const s = SKILLS[k], tip = `${L(s.name)}: ${L(s.desc)}`; return h('span', { class: s.kind === 'status' ? 'ail' : '', title: tip, 'aria-label': tip, onclick: (ev: Event) => { ev.stopPropagation(); this.toast(`${s.icon} ${tip}`); } }); })); }
    list.forEach(([k, u], i) => this.set(e.children[i] as HTMLElement, SKILLS[k].icon + Math.ceil(u - now)));
  }
  jobText: () => string = () => `${CLASSES[this.ui.s.me.ch.cls].icon} ${L(CLASSES[this.ui.s.me.ch.cls].name)} · Job ${this.ui.s.me.ch.jobLv}`;
  get langKey() { return lang.cur; }
}
