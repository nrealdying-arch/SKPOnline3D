import { CHAR_NAME_MAX, checkCharName, checkEmail, checkPassword, type CharSummary } from '../../../shared/protocol/account.ts';
import { session } from '../core/store.ts';
import { CLASSES, LOOKS, SKILLS, STARTERS } from '../data/index.ts';
import type { LobbyStage } from '../entities/lobbyStage.ts';
import { Auth, Refused, hasDevice, onlineConfigured } from '../network/auth.ts';
import { TEST, createLocal, deleteSlot, localSlots } from '../systems/storage.ts';
import type { CharLook } from '../types.ts';
import { ConnectionBanner } from './connectionBanner.ts';
import { h } from './dom.ts';
import { L, errText, fmt, t } from './i18n.ts';
export type Choice = { kind: 'net'; auth: Auth; id: string } | { kind: 'local'; slot: number };
/** จำตัวที่กำลังเล่นไว้ในแท็บนี้ รีเฟรชแล้วเข้าเกมต่อได้เลย */
export const AUTO = TEST ? 'skp-auto-test' : 'skp-auto', OFFLINE = 'skp-online-offline';
export const remember = (c: Choice) => session.setItem(AUTO, c.kind === 'net' ? 'net:' + c.id : 'local:' + c.slot);
/** ลิงก์จากอีเมล: อ่านครั้งเดียวแล้วลบออกจากแถบที่อยู่และประวัติทันที */
function mailLink(): { kind: 'verify' | 'reset'; token: string } | null { const m = location.hash.match(/^#(verify|reset)=([\w-]{20,100})$/); if (!m) return null; history.replaceState(null, '', location.pathname + location.search); return { kind: m[1] as 'verify', token: m[2] }; }
/** หน้าก่อนเข้าเกม: ล็อกอิน → เลือกตัวละคร → สร้างตัวละคร ทำงานเหมือนกันทั้งออนไลน์และออฟไลน์ */
export class Lobby {
  private root: HTMLElement; private box: HTMLElement; private stage: LobbyStage; private auth = new Auth(); private online: boolean; private banner: ConnectionBanner; private ok!: (c: Choice) => void; private picked = ''; private hidden = true;
  constructor(stage: LobbyStage) {
    this.stage = stage; this.online = onlineConfigured && !TEST && session.getItem(OFFLINE) !== '1'; this.box = h('section', { class: 'lb', role: 'dialog', 'aria-label': 'SKP Online 3D' });
    this.root = h('div', { id: 'lobby', hidden: true }, this.box, h('div', { class: 'turn' }, h('button', { class: 'btn', 'aria-label': t('rot') + ' ⟲', onclick: () => stage.rotate(-1) }, '⟲'), h('button', { class: 'btn', 'aria-label': t('rot') + ' ⟳', onclick: () => stage.rotate(1) }, '⟳')));
    document.body.append(this.root); this.banner = new ConnectionBanner(this.root); stage.panel = () => this.root.hidden ? null : this.box.getBoundingClientRect();
  }
  /** ready ถูกเรียกเมื่อต้องแสดงหน้านี้จริง (ถ้าเข้าเกมต่ออัตโนมัติจะไม่ถูกเรียก) */
  async run(ready: () => void, note = ''): Promise<Choice> {
    const auto = session.getItem(AUTO) ?? '', done = new Promise<Choice>(r => { this.ok = r; }), open = () => { if (this.hidden) { this.hidden = this.root.hidden = false; this.stage.start(); ready(); } };
    const link = onlineConfigured && !TEST ? mailLink() : null;
    if (link) { this.online = true; open(); try { if (link.kind === 'reset') { this.reset(link.token); return this.end(done); } let msg = '', good = false; try { await this.auth.verify(link.token); msg = t('au_verified_now'); good = true; } catch (e) { msg = this.why(e); } if (await this.auth.resume()) { this.select(good ? '' : msg); if (good) this.say(msg); } else this.sign('login', msg, good); return this.end(done); } catch (e) { console.warn('online unavailable', e); this.offline(); return this.end(done); } }
    if (this.online) try { const back = await this.auth.resume(); if (back && auto.startsWith('net:') && this.auth.rows.some(r => r.id === auto.slice(4))) return { kind: 'net', auth: this.auth, id: auto.slice(4) }; open(); if (back) this.select(note); else this.sign('login'); return this.end(done); } catch (e) { if (e instanceof Refused) { open(); this.sign('login', this.why(e)); return this.end(done); } console.warn('online unavailable', e); this.online = false; }
    const n = Number(auto.split(':')[1]); if (auto.startsWith('local:') && localSlots()[n - 1]) return { kind: 'local', slot: n }; open(); this.offline(); return this.end(done);
  }
  private async end(p: Promise<Choice>) { const c = await p; this.stage.stop(); this.root.remove(); return c; }
  private offline() { this.online = false; if (onlineConfigured && !TEST) this.banner.offline(() => this.retry()); else if (TEST) this.banner.test(); else this.banner.solo(); this.select(); }
  private async retry() { try { const back = await this.auth.resume(); session.removeItem(OFFLINE); this.online = true; this.banner.hide(); if (back) this.select(); else this.sign('login'); return true; } catch { return false; } }
  private draw(title: string, ...kids: (Node | string | false | null)[]) { this.box.replaceChildren(h('h1', {}, h('span', {}, 'SKP'), ' Online 3D'), h('h2', {}, title), h('div', { class: 'in' }, ...kids)); this.box.scrollTop = 0; }
  private why(e: unknown) { return e instanceof Refused ? e.err === 'login_locked' ? `${errText(e.err)} (${Math.ceil(e.wait / 60)} ${t('min')})` : e.err === 'suspended' && e.wait ? `${errText(e.err)} (${t('left')} ${e.wait > 172800 ? `${Math.ceil(e.wait / 86400)} ${t('days')}` : `${Math.ceil(e.wait / 3600)} ${t('hours')}`})` : errText(e.err) : errText('net'); }
  /** กันกดซ้ำระหว่างรอ และแสดงข้อผิดพลาดในหน้าเดิม */
  private busy(msg: HTMLElement, f: () => Promise<void>) { if (this.box.classList.contains('busy')) return; this.box.classList.add('busy'); msg.hidden = true; void f().catch(e => { msg.textContent = this.why(e); msg.hidden = false; if (e instanceof Refused && e.err === 'auth') this.sign('login', this.why(e)); }).finally(() => this.box.classList.remove('busy')); }
  // ---------- ล็อกอิน / สมัคร ----------
  private sign(mode: 'login' | 'reg', note = '', good = false) {
    this.stage.show({ cls: 'novice' }); const reg = mode === 'reg', guest = hasDevice(), f = (type: string, name: string, label: string, ac: string) => h('input', { type, name, required: true, autocomplete: ac, placeholder: label, 'aria-label': label, maxLength: type === 'email' ? 254 : 128 });
    const mail = f('email', 'email', t('au_email'), 'email'), pass = f('password', 'password', reg ? t('au_pass_new') : t('au_pass'), (reg ? 'new' : 'current') + '-password'), again = f('password', 'again', t('au_again'), 'new-password'), keep = h('input', { type: 'checkbox', checked: false }), bring = h('input', { type: 'checkbox', checked: true }), msg = h('p', { class: good ? 'good' : 'err', role: 'alert', hidden: !note }, note);
    const send = (e: Event) => { e.preventDefault(); msg.className = 'err'; const bad = (k: string, i: HTMLInputElement) => { msg.textContent = errText(k); msg.hidden = false; i.focus(); }, m = checkEmail(mail.value); if (!m) return bad('bad_email', mail); if (reg) { const p = checkPassword(pass.value, m); if (p) return bad(p, pass); if (again.value !== pass.value) return bad('pass_again', again); }
      this.busy(msg, async () => { if (reg) await this.auth.register(m, pass.value, keep.checked, guest && bring.checked); else await this.auth.login(m, pass.value, keep.checked); this.select(); }); };
    this.draw(t(reg ? 'au_reg' : 'au_login'), h('div', { class: 'tabs' }, h('button', { class: 'btn' + (reg ? '' : ' on'), onclick: () => this.sign('login') }, t('au_login')), h('button', { class: 'btn' + (reg ? ' on' : ''), onclick: () => this.sign('reg') }, t('au_reg'))),
      h('form', { class: 'sign', noValidate: true, onsubmit: send }, mail, pass, reg && again, h('label', {}, keep, t('au_keep')), reg && guest && h('label', {}, bring, t('au_bring')), msg, h('button', { class: 'btn pri', type: 'submit' }, t(reg ? 'au_reg' : 'au_login')), !reg && h('button', { class: 'link', id: 'forgot', type: 'button', onclick: () => this.forgot(mail.value) }, t('au_forgot'))),
      h('div', { class: 'alt' }, h('button', { class: 'btn', onclick: () => this.busy(msg, async () => { await this.auth.guest(); this.select(); }) }, t(guest ? 'au_guest_back' : 'au_guest')), h('button', { class: 'btn', onclick: () => { session.setItem(OFFLINE, '1'); this.offline(); } }, t('cn_playoff'))));
    if (!matchMedia('(pointer:coarse)').matches) mail.focus();
  }
  // ---------- ลืมรหัสผ่าน ----------
  private forgot(email = '') {
    this.stage.show({ cls: 'novice' }); const mail = h('input', { type: 'email', name: 'email', autocomplete: 'email', placeholder: t('au_email'), 'aria-label': t('au_email'), maxLength: 254, value: email }), msg = h('p', { class: 'err', role: 'alert', hidden: true });
    const send = (e: Event) => { e.preventDefault(); const m = checkEmail(mail.value); if (!m) { msg.textContent = errText('bad_email'); msg.hidden = false; return mail.focus(); } this.busy(msg, async () => { await this.auth.forgot(m); this.sign('login', t('au_sent'), true); }); };
    this.draw(t('au_forgot'), h('p', { class: 'mut' }, t('au_forgot_tip')), h('form', { class: 'sign', noValidate: true, onsubmit: send }, mail, msg, h('div', { class: 'acts' }, h('button', { class: 'btn pri', type: 'submit' }, t('au_send')), h('button', { class: 'btn', type: 'button', onclick: () => this.sign('login') }, t('back'))))); mail.focus();
  }
  private reset(token: string) {
    this.stage.show({ cls: 'novice' }); const f = (name: string, label: string) => h('input', { type: 'password', name, autocomplete: 'new-password', placeholder: label, 'aria-label': label, maxLength: 128 }), pass = f('password', t('au_pass_new')), again = f('again', t('au_again')), msg = h('p', { class: 'err', role: 'alert', hidden: true });
    const send = (e: Event) => { e.preventDefault(); const p = checkPassword(pass.value, '') ?? (again.value === pass.value ? null : 'pass_again'); if (p) { msg.textContent = errText(p); msg.hidden = false; return (p === 'pass_again' ? again : pass).focus(); } this.busy(msg, async () => { await this.auth.reset(token, pass.value); this.sign('login', t('au_reset_ok'), true); }); };
    this.draw(t('au_reset'), h('p', { class: 'mut' }, t('au_reset_tip')), h('form', { class: 'sign', noValidate: true, onsubmit: send }, pass, again, msg, h('div', { class: 'acts' }, h('button', { class: 'btn pri', type: 'submit' }, t('au_reset')), h('button', { class: 'btn', type: 'button', onclick: () => this.sign('login') }, t('back'))))); pass.focus();
  }
  // ---------- เลือกตัวละคร ----------
  private rows(): (CharSummary | null)[] { if (this.online) return Array.from({ length: Math.max(this.auth.slots, this.auth.rows.length) }, (_, i) => this.auth.rows[i] ?? null); return localSlots().map((c, i) => c && { id: String(i + 1), name: c.name, cls: c.cls, lv: c.lv, jobLv: c.jobLv, coin: c.coin, look: c.look }); }
  private select(note = '') {
    const rows = this.rows(); if (!rows.some(r => r)) return this.create(rows.indexOf(null)); const cur = rows.find(r => r?.id === this.picked) ?? rows.find(r => r)!; this.picked = cur.id; this.stage.show(cur); const on = this.online, msg = h('p', { class: 'err', role: 'alert', hidden: !note }, note);
    const play = () => this.busy(msg, async () => { if (on) { await this.auth.play(cur.id); this.ok({ kind: 'net', auth: this.auth, id: cur.id }); } else this.ok({ kind: 'local', slot: Number(cur.id) }); });
    this.draw(t('ch_pick'), on && h('p', { class: 'who' }, this.auth.email ? `✉️ ${this.auth.email}` : `👤 ${t('au_is_guest')}`, !!this.auth.email && h('span', { class: 'chip' + (this.auth.verified ? ' ok' : ' warn'), id: 'verified' }, t(this.auth.verified ? 'au_ok' : 'au_unok'))),
      on && !!this.auth.email && !this.auth.verified && h('div', { class: 'detail' }, t(this.auth.mail ? 'au_verify_tip' : 'au_mail_off'), this.auth.mail && h('div', { class: 'acts' }, h('button', { class: 'btn', id: 'sendVerify', onclick: () => this.busy(msg, async () => { await this.auth.sendVerify(); this.say(t('au_verify_sent')); }) }, t('au_verify')))),
      h('div', { class: 'slots' }, ...rows.map((r, i) => r ? h('button', { class: 'sl' + (r.id === cur.id ? ' on' : ''), 'aria-pressed': r.id === cur.id, onclick: () => { this.picked = r.id; this.select(); }, ondblclick: play }, h('span', { class: 'ic' }, CLASSES[r.cls].icon), h('span', { class: 'f' }, h('b', {}, r.name), h('small', {}, `Lv.${r.lv} · ${L(CLASSES[r.cls].name)}`)), h('small', { class: 'num' }, `🪙 ${fmt(r.coin)}`)) : h('button', { class: 'sl new', onclick: () => this.create(i) }, h('span', { class: 'ic' }, '＋'), t('ch_new')))),
      msg, h('div', { class: 'acts' }, h('button', { class: 'btn pri big', id: 'play', onclick: play }, `${t('ch_play')} ${cur.name}`), h('button', { class: 'btn', onclick: () => this.remove(cur) }, t('ch_del'))),
      on && !!this.auth.email && hasDevice() && h('div', { class: 'detail' }, t('au_link_tip'), h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => this.busy(msg, async () => { const n = await this.auth.link(); this.select(); this.say(`${t('au_linked')} (${n})`); }) }, t('au_link')))),
      on && !this.auth.email && h('div', { class: 'detail' }, t('au_guest_tip'), h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => this.sign('reg') }, t('au_reg')), h('button', { class: 'btn', onclick: () => this.sign('login') }, t('au_login')))),
      on && !!this.auth.email && h('div', { class: 'alt' }, h('button', { class: 'btn', onclick: () => this.busy(msg, async () => { await this.auth.logout(); session.removeItem(AUTO); this.sign('login'); }) }, t('au_logout')), h('button', { class: 'btn', onclick: (e: Event) => { const b = e.currentTarget as HTMLButtonElement; if (!b.classList.contains('hot')) { b.classList.add('hot'); b.textContent = t('au_all_sure'); return; } this.busy(msg, async () => { await this.auth.logoutAll(); session.removeItem(AUTO); this.sign('login', t('au_all_done'), true); }); } }, t('au_all'))), !on && !onlineConfigured && !TEST && h('p', { class: 'mut' }, t('au_later'))); document.getElementById('play')?.focus();
  }
  private say(m: string) { this.box.querySelector('.who')?.after(h('p', { class: 'good', role: 'status' }, m)); }
  private remove(r: CharSummary) {
    const i = h('input', { 'aria-label': t('ch_del_type'), autocomplete: 'off', oninput: () => { go.disabled = i.value.trim() !== r.name; } }), msg = h('p', { class: 'err', role: 'alert', hidden: true }), go = h('button', { class: 'btn hot', type: 'submit', disabled: true }, t('ch_del'));
    this.draw(`${t('ch_del')} ${r.name}`, h('p', {}, t(this.online ? 'ch_del_q_on' : 'ch_del_q')), h('form', { class: 'sign', onsubmit: (e: Event) => { e.preventDefault(); this.busy(msg, async () => { if (this.online) await this.auth.remove(r.id, r.name); else deleteSlot(Number(r.id)); this.picked = ''; this.select(); }); } }, h('label', {}, `${t('ch_del_type')} “${r.name}”`), i, msg, h('div', { class: 'acts' }, go, h('button', { class: 'btn', type: 'button', onclick: () => this.select() }, t('back'))))); i.focus();
  }
  // ---------- สร้างตัวละคร ----------
  private create(slot: number) {
    const others = this.rows().filter(r => !!r), seed = this.online && !others.length ? localSlots().find(c => !!c) : undefined, look: CharLook = { top: 0, hair: 0, hat: 0, pin: 0, ...seed?.look }; let cls = seed && STARTERS.includes(seed.cls) ? seed.cls : 'novice';
    const name = h('input', { id: 'nick', maxLength: CHAR_NAME_MAX * 2, autocomplete: 'off', value: seed?.name ?? '', placeholder: t('ch_name'), 'aria-label': t('ch_name'), oninput: () => { msg.hidden = true; } }), msg = h('p', { class: 'err', role: 'alert', hidden: true }), about = h('div', { class: 'detail' }), jobs = h('div', { class: 'jobs' }), dyes = h('div', { class: 'dyes' });
    const paint = () => {
      this.stage.show({ cls, look }); const c = CLASSES[cls], first = Object.values(SKILLS).find(s => s.cls === cls && s.job === 1);
      jobs.replaceChildren(...STARTERS.map(k => h('button', { type: 'button', class: 'btn' + (k === cls ? ' on' : ''), 'aria-pressed': k === cls, onclick: () => { cls = k; paint(); } }, `${CLASSES[k].icon} ${L(CLASSES[k].name)}`)));
      about.replaceChildren(h('b', {}, `${c.icon} ${L(c.name)}`), h('div', {}, L(c.desc)), first ? h('small', { class: 'mut' }, `${first.icon} ${L(first.name)}: ${L(first.desc)}`) : '', h('small', { class: 'mut' }, t(cls === 'novice' ? 'ch_novice' : 'ch_locked')));
      dyes.replaceChildren(...(Object.keys(LOOKS) as (keyof CharLook)[]).map(k => h('div', { class: 'dye', role: 'group', 'aria-label': t('lk_' + k) }, h('span', {}, t('lk_' + k)), h('div', {}, ...LOOKS[k].map((v, i) => { const none = v === 'none' || (k === 'pin' && !v), text = none ? t('lk_none') : v ? `${t('lk_' + k)} ${i}` : t('lk_auto'); return h('button', { type: 'button', class: 'sw' + (look[k] === i ? ' on' : '') + (none ? ' x' : v ? '' : ' a'), ...(v && !none ? { style: `background:${v}` } : {}), title: text, 'aria-label': text, 'aria-pressed': look[k] === i, onclick: () => { look[k] = i; paint(); } }, none ? '✕' : v ? '' : 'A'); })))));
    };
    const send = (e: Event) => { e.preventDefault(); const n = checkCharName(name.value), err = 'err' in n ? n.err : !this.online && others.some(r => r.name.toLowerCase() === n.name.toLowerCase()) ? 'name_taken' : ''; if (err || 'err' in n) { msg.textContent = errText(err); msg.hidden = false; name.focus(); return; }
      this.busy(msg, async () => { if (this.online) { const id = await this.auth.create(n.name, cls, look); this.picked = id; await this.auth.play(id); this.ok({ kind: 'net', auth: this.auth, id }); } else { createLocal(slot + 1, n.name, cls, look); this.ok({ kind: 'local', slot: slot + 1 }); } }); };
    this.draw(t('ch_new'), h('form', { class: 'sign', onsubmit: send }, name, h('small', { class: 'mut' }, t('ch_name_tip')), h('h3', {}, t('ch_class')), jobs, about, h('h3', {}, t('ch_look')), dyes, h('div', { class: 'foot' }, msg, h('div', { class: 'acts' }, h('button', { class: 'btn pri big', type: 'submit' }, t('ch_make')), others.length ? h('button', { class: 'btn', type: 'button', onclick: () => this.select() }, t('back')) : this.online && h('button', { class: 'btn', type: 'button', onclick: () => { const go = () => this.sign('login'); if (this.auth.email) void this.auth.logout().then(go); else go(); } }, t(this.auth.email ? 'au_logout' : 'back')))))); paint(); if (!matchMedia('(pointer:coarse)').matches) name.focus();
  }
}
