import type { Cmd, Result } from '../types.ts';
import type { Session } from '../systems/session.ts';
type Kid = Node | string | number | null | undefined | false;
/** สร้าง element แบบสั้น: ข้อความทั้งหมดเป็น text node จึงไม่เกิด HTML injection */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k === 'class') e.className = String(v); else if (k in e && k !== 'list') (e as any)[k] = v; else e.setAttribute(k, String(v)); }
  e.append(...kids.filter(q => q !== null && q !== undefined && q !== false).map(q => q instanceof Node ? q : String(q))); return e;
}
/** สิ่งที่หน้าต่าง UI ทุกบานใช้ร่วมกัน */
export interface Ui { s: Session; root: HTMLElement; run(c: Cmd): Promise<Result>; toast(msg: string, kind?: 'ok' | 'bad' | ''): void }
export abstract class Panel {
  ui: Ui; el: HTMLElement | null = null; static all: Panel[] = [];
  constructor(ui: Ui) { this.ui = ui; Panel.all.push(this); }
  abstract title(): string; abstract body(): Node[]; wide = false;
  get open() { return !!this.el; }
  show() { for (const p of Panel.all) p.hide(); this.el = h('section', { class: 'win' + (this.wide ? ' wide' : ''), role: 'dialog' }); this.ui.root.append(this.el); this.render(); }
  hide() { this.el?.remove(); this.el = null; }
  toggle() { this.open ? this.hide() : this.show(); }
  render() { if (!this.el) return; const top = this.el.querySelector('.body')?.scrollTop ?? 0; const b = h('div', { class: 'body' }, ...this.body()); this.el.replaceChildren(h('header', {}, h('span', {}, this.title()), h('button', { onclick: () => this.hide(), 'aria-label': 'ปิด / Close' }, '✕')), b); b.scrollTop = top; }
  /** สั่งงานแล้ววาดใหม่ */
  async act(c: Cmd) { const r = await this.ui.run(c); this.render(); return r; }
}
