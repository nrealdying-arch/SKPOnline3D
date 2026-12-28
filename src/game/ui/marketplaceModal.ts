import { CLASSES, ITEMS } from '../data/index.ts';
import { MAX_LISTINGS, feeOf, type Listing, type MarketPage, type MarketQuery, type MarketplaceService, type SortKey } from '../services/marketplaceService.ts';
import { fairValue, newUid } from '../systems/inventory.ts';
import { SLOTS, STAT_KEYS, type Result } from '../types.ts';
import { Panel, h, type Ui } from './dom.ts';
import { L, errText, fmt, t } from './i18n.ts';
import { cell, detail, nameEl, optText, statLines } from './itemView.ts';
/** ตลาดกลาง: รู้จักแค่ MarketplaceService จึงใช้หน้าต่างเดิมได้ทั้งตลาดจำลองและตลาดบนเซิร์ฟเวอร์ */
export class MarketplaceModal extends Panel {
  wide = true; private m: MarketplaceService; private tab: 'buy' | 'sell' | 'mine' = 'buy'; private q: MarketQuery = { sort: 'new', page: 0 }; private list = h('div'); private sel: string | null = null; private price = 0; private qty = 1; private seq = 0; private busy = false; private timer = 0; private rows: Listing[] = []; private mode: MarketPage['mode'];
  constructor(ui: Ui, m: MarketplaceService) { super(ui); this.m = m; }
  setService(m: MarketplaceService) { this.m = m; if (this.open) this.refresh(); }
  title() { return `🏪 ${t('market')}${this.m.online ? '' : ` (${t('offline_market')})`} · 🪙 ${fmt(this.ui.s.me.ch.coin)}`; }
  show() { this.sel = null; super.show(); this.refresh(); }
  /** วาดเฉพาะผลลัพธ์ เพื่อไม่ให้ช่องค้นหาเสียโฟกัสระหว่างพิมพ์ */
  refresh() { if (this.tab === 'buy') void this.load(); else if (this.tab === 'mine') void this.loadMine(); }
  private go(k: 'buy' | 'sell' | 'mine') { this.tab = k; this.sel = null; this.list.replaceChildren(); this.render(); this.refresh(); }
  private async op(f: (key: string) => Promise<Result>, okMsg: string) { if (this.busy) return null; this.busy = true; let r: Result; try { r = await f(newUid()); } catch { r = { ok: false, err: 'net' }; } this.busy = false; this.ui.toast(r.ok ? okMsg : errText(r.err), r.ok ? 'ok' : 'bad'); this.sel = null; this.render(); this.refresh(); return r; }
  body(): Node[] {
    const tab = (k: 'buy' | 'sell' | 'mine') => h('button', { class: 'btn' + (this.tab === k ? ' on' : ''), onclick: () => this.go(k) }, t('mk_' + k)); return [h('div', { class: 'tabs' }, tab('buy'), tab('sell'), tab('mine')), ...(this.tab === 'buy' ? [this.filters(), this.list] : this.tab === 'mine' ? [this.list] : this.sellForm())];
  }
  private filters() {
    const set = (p: Partial<MarketQuery>, wait = 0) => { Object.assign(this.q, p, { page: 0 }); clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.load(), wait); };
    const sel = (label: string, cur: string, opts: [string, string][], f: (v: string) => void) => { const e = h('select', { 'aria-label': label, onchange: () => f(e.value) }, ...opts.map(([v, n]) => h('option', { value: v }, n))); e.value = cur; return e; };
    return h('div', { class: 'filters' }, h('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), value: this.q.text ?? '', maxLength: 40, oninput: (e: Event) => set({ text: (e.target as HTMLInputElement).value }, 220) }),
      sel(t('kind'), this.q.type ?? 'all', [['all', t('all_kind')], ...SLOTS.map(s => [s, t(s)] as [string, string]), ['mat', t('mat')], ['use', t('usable')]], v => set({ type: v })), sel(t('class'), this.q.cls ?? 'all', [['all', t('all_class')], ...Object.keys(CLASSES).filter(k => k !== 'novice').map(k => [k, L(CLASSES[k].name)] as [string, string])], v => set({ cls: v })),
      sel('Tier', String(this.q.tier ?? 0), [['0', t('all_tier')], ...[1, 2, 3, 4, 5].map(n => [String(n), 'Tier ' + n] as [string, string])], v => set({ tier: +v })), sel(t('sort'), this.q.sort!, [['new', t('s_new')], ['price', t('s_cheap')], ['-price', t('s_dear')], ['power', t('s_power')], ...STAT_KEYS.map(k => [k, `${t('s_by')} ${k.toUpperCase()}`] as [string, string])], v => set({ sort: v as SortKey })));
  }
  private async load() {
    const n = ++this.seq; try { const r = await this.m.search(this.q); if (n !== this.seq || this.tab !== 'buy') return; this.rows = r.rows; this.mode = r.mode; this.q.page = r.page; this.draw(r.total, r.pages); } catch { if (n === this.seq) this.list.replaceChildren(h('p', { class: 'mut' }, t('e_net'))); }
  }
  private draw(total: number, pages: number) {
    const c = this.ui.s.me.ch, page = this.q.page!, turn = (d: number) => () => { this.q.page = page + d; void this.load(); };
    const shut = !!this.mode && this.mode !== 'open'; this.list.replaceChildren(...(shut ? [h('div', { class: 'note', role: 'status' }, '🛠️ ' + t('mk_' + this.mode))] : []), ...this.rows.flatMap(l => { const on = l.id === this.sel, it = l.item; return [h('div', { class: 'row tap', role: 'button', tabIndex: 0, onclick: () => { this.sel = on ? null : l.id; this.draw(total, pages); }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') (e.currentTarget as HTMLElement).click(); } }, h('span', { class: 'ic' }, ITEMS[it.id].icon), h('div', { class: 'f' }, nameEl(it), it.tier ? ` T${it.tier}` : '', it.qty > 1 ? ` ×${it.qty}` : '', h('br'), h('small', {}, [...statLines(it), ...(it.opts ?? []).map(optText)].join(' · ') || l.sellerName)), h('b', { class: 'num' }, `🪙 ${fmt(l.price)}`)),
      ...(on ? [detail(it, c, h('div', { class: 'mut' }, `${t('seller')}: ${l.sellerName}${it.qty > 1 ? ` · 🪙 ${(l.price / it.qty).toFixed(1)}/${t('each')}` : ''}`), h('div', { class: 'acts' }, h('button', { class: 'btn pri', disabled: shut || c.coin < l.price || l.sellerId === c.id, onclick: () => this.op(k => this.m.buy(l.id, k), t('bought')) }, `${t('buy')} · 🪙 ${fmt(l.price)}`)))] : [])]; }),
      ...(this.rows.length ? [] : [h('p', { class: 'mut' }, t('no_result'))]), h('div', { class: 'acts pager' }, h('button', { class: 'btn sm', disabled: page < 1, 'aria-label': 'prev', onclick: turn(-1) }, '◀'), h('span', {}, `${page + 1}/${pages} · ${total} ${t('listings')}`), h('button', { class: 'btn sm', disabled: page >= pages - 1, 'aria-label': 'next', onclick: turn(1) }, '▶')));
  }
  private sellForm(): Node[] {
    const c = this.ui.s.me.ch, it = c.inv.find(i => i.uid === this.sel), out: Node[] = [h('div', { class: 'grid' }, ...Object.values(c.equip).filter(i => !!i).map(i => cell(i, false, () => {}, '🔒', true)), ...c.inv.map(i => cell(i, i.uid === this.sel, () => { this.sel = i.uid; this.qty = i.qty; this.price = Math.max(1, Math.round(fairValue(i) * i.qty * 0.95)); this.render(); }, '', !!i.lock)))];
    if (!it) return [...out, h('p', { class: 'mut' }, t('sell_tip')), h('p', { class: 'mut' }, t('worn_sell'))]; const net = h('div', { class: 'mut' }), upd = () => { const fee = feeOf(this.price || 0, this.m.feeRate()), fair = fairValue(it) * this.qty; net.textContent = `${t('fee')} ${(this.m.feeRate() * 100).toFixed(1)}% = ${fmt(fee)} · ${t('net')} 🪙 ${fmt(Math.max(0, (this.price || 0) - fee))} · ${t('fair')} ${fmt(fair)}`; };
    const pr = h('input', { type: 'number', min: 1, step: 1, value: this.price, id: 'mkPrice', oninput: () => { this.price = Math.floor(+pr.value); upd(); } }), qt = h('input', { type: 'number', min: 1, max: it.qty, step: 1, value: this.qty, oninput: () => { this.qty = Math.max(1, Math.min(it.qty, Math.floor(+qt.value) || 1)); this.price = Math.max(1, Math.round(fairValue(it) * this.qty * 0.95)); pr.value = String(this.price); upd(); } }); upd();
    return [...out, detail(it, c), h('div', { class: 'filters' }, it.qty > 1 && h('label', {}, t('qty'), qt), h('label', {}, t('total_price'), pr)), net, h('div', { class: 'acts' }, h('button', { class: 'btn pri', id: 'doSell', onclick: () => this.op(k => this.m.sell(it.uid, this.qty, this.price, k), t('listed')) }, t('list_it')))];
  }
  private async loadMine() {
    const n = ++this.seq; let L: Listing[]; try { L = await this.m.mine(); } catch { return this.list.replaceChildren(h('p', { class: 'mut' }, t('e_net'))); } if (n !== this.seq || this.tab !== 'mine') return; const sold = L.filter(l => l.status === 'SOLD'), sum = sold.reduce((a, l) => a + l.price - (l.fee ?? 0), 0);
    this.list.replaceChildren(h('div', { class: 'acts' }, h('button', { class: 'btn pri', id: 'doClaim', disabled: !sold.length, onclick: () => this.op(k => this.m.claim(k), `+${fmt(sum)} SKP Coin`) }, `${t('claim')} 🪙 ${fmt(sum)}`), h('span', { class: 'mut', style: 'align-self:center' }, `${L.length}/${MAX_LISTINGS}`)),
      ...L.map(l => h('div', { class: 'row' }, h('span', { class: 'ic' }, ITEMS[l.item.id].icon), h('div', { class: 'f' }, nameEl(l.item), l.item.qty > 1 ? ` ×${l.item.qty}` : '', h('br'), h('small', {}, `🪙 ${fmt(l.price)} · ${t(l.status === 'SOLD' ? 'st_sold' : (l.holdUntil ?? 0) > Date.now() ? 'st_held' : 'st_active')}`)), l.status === 'ACTIVE' && h('button', { class: 'btn sm', onclick: () => this.op(k => this.m.cancel(l.id, k), t('cancelled')) }, t('cancel_it')))), ...(L.length ? [] : [h('p', { class: 'mut' }, t('nothing_here'))]));
  }
}
